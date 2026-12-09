import { createHash, createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';

import type { Db, Row } from './db.ts';
import { audit, type Ctx, type User } from './context.ts';
import { HttpError } from './lib/http.ts';

const SESSION_HOURS = 12;
/** Wrong tries before a stop: per login name and address (passwords), per account (second-factor codes). */
const MAX_FAILS = 5;
/** Wrong tries from one address, whatever the names, before that address is stopped. */
const IP_MAX_FAILS = 20;
const LOCK_MINUTES = 15;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** A password as stored (scrypt). Every password a person sets in the panel must have at least 10 characters. */
export function hashPassword(pw: string): string {
  if (pw.length < 10) throw new HttpError(400, 'Parola en az 10 karakter olmalı', 'weak_password');
  return hashAny(pw);
}

/**
 * The same without the length rule: only for the login the server's owner names in the environment
 * (FC_ADMIN_EMAIL / FC_ADMIN_PASSWORD, bootstrap.ts), which is their own choice.
 */
export function hashAny(pw: string): string {
  const salt = randomBytes(16);
  const h = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('base64')}$${h.toString('base64')}`;
}

const scryptAsync = (pw: string, salt: Buffer, len: number, N: number) =>
  new Promise<Buffer>((ok, no) => scrypt(pw, salt, len, { N, r: 8, p: 1 }, (e, key) => (e ? no(e) : ok(key))));

/** Off the event loop (the thread pool), so guessing cannot stall the panel for everyone else. */
export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, salt, hash] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64');
  const got = await scryptAsync(pw, Buffer.from(salt, 'base64'), expected.length, Number(n));
  return timingSafeEqual(expected, got);
}

// A login name nobody has is checked against this, so it takes as long as a real one (no telling which exist).
let dummy: string | null = null;
const dummyHash = () => (dummy ??= hashAny(randomBytes(16).toString('hex')));

// ---- TOTP (RFC 6238): every panel user's second factor ----------------------------------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
/** 160 bits, as RFC 4226 recommends (32 base32 characters). */
export function newTotpSecret(): string {
  return [...randomBytes(32)].map((b) => B32[b & 31]).join('');
}
function b32decode(s: string): Buffer {
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const out: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
export function totp(secret: string, at = Date.now(), step = 30): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / step)));
  const h = createHmac('sha1', b32decode(secret)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  const code = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, '0');
}
/** The 30-second step the code belongs to (now, one before or one after, for a phone's clock a little off), or null. */
export function totpStep(secret: string, code: string, at = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const now = Math.floor(at / 30_000);
  for (const w of [0, -1, 1]) if (totp(secret, (now + w) * 30_000) === code) return now + w;
  return null;
}
export const verifyTotp = (secret: string, code: string, at = Date.now()) => totpStep(secret, code, at) !== null;

// ---- wrong logins by address -------------------------------------------------------
/**
 * Wrong passwords, counted by where they come from: five for one login name from one address stop that pair, twenty
 * from one address (any names) stop the address, each for 15 minutes. Nothing here depends on whether the name is an
 * account, so the answer never tells; and a stranger guessing from elsewhere never locks the real person out (they log
 * in from their own address). Held in memory: the panel is one process, and a restart only forgets the counts. A wrong
 * second-factor code (the password was right) locks the account itself (users.locked_until).
 */
export class LoginGuard {
  private hits = new Map<string, { n: number; since: number; until: number }>();
  private readonly windowMs = LOCK_MINUTES * 60_000;

  private live(key: string, now: number) {
    const h = this.hits.get(key);
    if (!h || (h.until <= now && now - h.since > this.windowMs)) return null;
    return h;
  }
  blocked(ip: string, name: string, now: number): boolean {
    return [`ip ${ip}`, `pair ${ip} ${name}`].some((k) => (this.live(k, now)?.until ?? 0) > now);
  }
  /** Counts a wrong try; says what it just stopped ('pair', 'ip'), for the audit log. */
  fail(ip: string, name: string, now: number): 'pair' | 'ip' | null {
    if (this.hits.size > 20_000) this.prune(now);
    let stopped: 'pair' | 'ip' | null = null;
    for (const [key, max, what] of [[`pair ${ip} ${name}`, MAX_FAILS, 'pair'], [`ip ${ip}`, IP_MAX_FAILS, 'ip']] as const) {
      const h = this.live(key, now) ?? { n: 0, since: now, until: 0 };
      h.n++;
      if (h.n >= max && h.until <= now) {
        h.until = now + this.windowMs;
        h.since = now;
        h.n = 0;
        stopped ??= what;
      }
      this.hits.set(key, h);
    }
    return stopped;
  }
  /** The right password from this address: its count for this name starts again (the address's own count stays). */
  ok(ip: string, name: string) {
    this.hits.delete(`pair ${ip} ${name}`);
  }
  private prune(now: number) {
    for (const [k, h] of this.hits) if (h.until <= now && now - h.since > this.windowMs) this.hits.delete(k);
  }
}

// ---- users & sessions ----------------------------------------------------------------
export function loadUser(db: Db, id: number): User | null {
  const r = db.get(
    `SELECT u.id, u.email, u.name, u.agency_id, u.active, u.mfa_secret IS NOT NULL AS mfa, u.app_accounts,
            r.key AS role_key, r.name AS role_name, r.scope, r.permissions
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`,
    id,
  );
  if (!r || !r.active) return null;
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    role_key: r.role_key,
    role_name: r.role_name,
    scope: r.scope,
    agency_id: r.agency_id,
    permissions: new Set(JSON.parse(r.permissions)),
    mfa: !!r.mfa,
    app_accounts: JSON.parse(r.app_accounts ?? '[]'),
  };
}

/** Where a login comes from: the panel's guard and the client's address (Caddy's X-Forwarded-For, app.ts clientIp). */
export type LoginFrom = { guard?: LoginGuard; ip?: string };

/**
 * The password and, for a person with two-step verification, this step's code: checked, counted and written down.
 * Answers the user's row. Every failure for a name that is not an account, or a wrong password, is the same 401.
 */
export async function checkCredentials(ctx: Ctx, email: string, password: string, code?: string, from: LoginFrom = {}): Promise<Row> {
  const { db } = ctx;
  const now = ctx.now();
  const t = now.getTime();
  const ip = from.ip || 'local';
  const name = email.trim().toLowerCase();
  const guard = from.guard;
  if (guard?.blocked(ip, name, t)) throw new HttpError(429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.', 'too_many');
  const u = db.get('SELECT * FROM users WHERE email = ?', email);
  const right = await verifyPassword(password, u?.password_hash ?? dummyHash());
  if (!u || !u.active || !right) {
    const stopped = guard?.fail(ip, name, t);
    // Only the stop is written down (not every guess), with the account when the name is one.
    if (stopped) audit(ctx, 'auth.throttled', 'users', u?.id ?? null, null, { ip, by: stopped, ...(u ? { login: u.email } : {}) });
    throw new HttpError(401, 'E-posta veya parola hatalı', 'invalid_login');
  }
  // The password was right from here on: what follows tells this caller nothing new.
  if (u.locked_until && new Date(u.locked_until) > now) {
    throw new HttpError(429, 'Çok fazla hatalı doğrulama kodu: hesap 15 dakika kilitli. Kodları siz girmediyseniz parolanızı değiştirin ve yöneticinize haber verin.', 'locked');
  }
  if (u.mfa_secret) {
    if (!code) throw new HttpError(401, 'Doğrulama kodu gerekli', 'mfa_required');
    const step = totpStep(u.mfa_secret, code.replace(/\s/g, ''), t);
    // A code is accepted once: one at or before the last accepted step is a replay.
    if (step === null || (u.mfa_last_step !== null && step <= u.mfa_last_step)) {
      const fails = u.failed_logins + 1;
      const lock = fails >= MAX_FAILS ? new Date(t + LOCK_MINUTES * 60_000).toISOString() : null;
      db.run('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', lock ? 0 : fails, lock, u.id);
      audit(ctx, 'auth.mfa_failed', 'users', u.id, null, { ip });
      if (lock) audit(ctx, 'auth.locked', 'users', u.id, null, { ip, until: lock });
      throw new HttpError(401, 'Doğrulama kodu hatalı', 'mfa_invalid');
    }
    db.run('UPDATE users SET mfa_last_step = ? WHERE id = ?', step, u.id);
  }
  db.run('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', u.id);
  guard?.ok(ip, name);
  return u;
}

export async function login(ctx: Ctx, email: string, password: string, code?: string, from: LoginFrom = {}): Promise<{ token: string; user: User }> {
  const { db } = ctx;
  const u = await checkCredentials(ctx, email, password, code, from);
  const now = ctx.now();
  const token = randomBytes(32).toString('base64url');
  // Signing in (password and, once set up, the phone's code) is itself a proof of who they are: step_up_at (stepUp below).
  db.run('INSERT INTO sessions (token_hash, user_id, expires_at, step_up_at) VALUES (?, ?, ?, ?)', sha256(token), u.id, new Date(now.getTime() + SESSION_HOURS * 3600_000).toISOString(), now.toISOString());
  db.run('DELETE FROM sessions WHERE expires_at < ?', now.toISOString());
  return { token, user: { ...loadUser(db, u.id)!, step_up_at: now.getTime() } };
}

export function userForToken(db: Db, token: string, now: Date): User | null {
  const s = db.get('SELECT user_id, expires_at, step_up_at FROM sessions WHERE token_hash = ?', sha256(token));
  if (!s || new Date(s.expires_at) < now) return null;
  const u = loadUser(db, s.user_id);
  const at = s.step_up_at ? Date.parse(s.step_up_at) : NaN;
  return u && Number.isFinite(at) ? { ...u, step_up_at: at } : u;
}

/**
 * Proving who they are again, on this session (Coins Bank's changes ask for it: the app's web-store-admin.mjs stepUp,
 * at most STORE_STEP_UP_MIN, 10 minutes, old): the password and, once set up, the phone's code, checked and counted as
 * a login's. The time goes to the app with every request (app-admin.ts panelHeaders stepUpAt).
 */
export async function stepUp(ctx: Ctx, token: string, password: string, code?: string, from: LoginFrom = {}): Promise<number> {
  const u = ctx.user;
  if (!u || !token) throw new HttpError(401, 'Oturum açmanız gerekiyor', 'unauthenticated');
  await checkCredentials(ctx, u.email, password, code, from);
  const now = ctx.now();
  const r = ctx.db.run('UPDATE sessions SET step_up_at = ? WHERE token_hash = ? AND user_id = ?', now.toISOString(), sha256(token), u.id);
  if (!r.changes) throw new HttpError(401, 'Oturum açmanız gerekiyor', 'unauthenticated');
  audit(ctx, 'auth.step_up', 'users', u.id, null, { ip: from.ip ?? null });
  return now.getTime();
}

export function logout(db: Db, token: string) {
  db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
}

// ---- integration API keys ---------------------------------------------------------
/** Returns the plaintext key once; only its hash is stored. Format: fc_<prefix>_<secret>. */
export function newApiKey(): { key: string; prefix: string; hash: string } {
  const prefix = randomBytes(4).toString('hex');
  const key = `fc_${prefix}_${randomBytes(24).toString('base64url')}`;
  return { key, prefix, hash: sha256(key) };
}

export function integrationForKey(db: Db, key: string): { id: number; code: string } | null {
  const m = /^fc_([0-9a-f]{8})_/.exec(key);
  if (!m) return null;
  const r = db.get('SELECT id, code, key_hash, status FROM integration_connections WHERE key_prefix = ?', m[1]);
  if (!r || r.status === 'disabled' || !r.key_hash) return null;
  const a = Buffer.from(r.key_hash, 'hex');
  const b = Buffer.from(sha256(key), 'hex');
  return a.length === b.length && timingSafeEqual(a, b) ? { id: r.id, code: r.code } : null;
}
