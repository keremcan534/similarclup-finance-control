// Panel security (the Dec 2026 audit, panel#1–#10 and #13): login guessing and lockout, required two-step verification
// with a first-login set-up, sessions after a reset, bodies before the session check, CSRF, who may hand out the agency
// centre's powers, a money call whose answer was lost, the person's own app accounts sent to the app, CSV formulas. The panel
// runs on a clock the tests move (a TOTP code is good for one 30-second step) behind a stand-in app API; requests
// come from 127.0.0.1 like Caddy's, with the client's address in X-Forwarded-For.
import assert from 'node:assert/strict';
import { createServer, request, type IncomingMessage } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';

import { createApp } from '../server/app.ts';
import { totp } from '../server/auth.ts';
import { PASSWORD, setup } from './helpers.ts';

const KEY = 'k'.repeat(64);
const SECRET = 'JBSWY3DPEHPK3PXP';
const ACCOUNT = '0f8fad5b-d9cb-469f-a165-70867728950e';
let clock = Date.parse('2026-10-15T12:00:00.000Z');
/** Moves the panel's clock on (a TOTP code is accepted once, so each login takes a new 30-second step). */
const tick = (seconds: number) => (clock += seconds * 1000);

// The stand-in app: records who called; drops the connection after reading a jeton load when asked (the answer lost).
type Seen = { method: string; path: string; user: any; body: string };
const seen: Seen[] = [];
let dropNext = false;
const fakeApp = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const url = new URL(req.url ?? '/', 'http://x');
  let user = null;
  try {
    user = JSON.parse(Buffer.from(String(req.headers['x-panel-user']), 'base64url').toString('utf8'));
  } catch {}
  seen.push({ method: req.method ?? '', path: url.pathname, user, body: Buffer.concat(chunks).toString('utf8') });
  if (req.headers['x-panel-key'] !== KEY) return res.writeHead(401).end('{}');
  if (dropNext && url.pathname === '/api/admin/jeton/load') {
    dropNext = false;
    return req.socket.destroy();
  }
  if (req.method === 'POST' && url.pathname === '/api/media/upload-url') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ url: 'http://127.0.0.1:9/x', method: 'PUT', publicUrl: 'http://x/y' }));
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, path: url.pathname }));
});

const env = setup();
const dataDir = mkdtempSync(join(tmpdir(), 'fc-sec-'));
let panel: ReturnType<typeof createApp>;
let base = '';
let port = 0;

before(async () => {
  await new Promise<void>((r) => fakeApp.listen(0, '127.0.0.1', r));
  const appBase = `http://127.0.0.1:${(fakeApp.address() as AddressInfo).port}`;
  panel = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, appLink: { url: appBase, key: KEY } }, () => new Date(clock));
  await new Promise<void>((r) => panel.listen(0, '127.0.0.1', r));
  port = (panel.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}`;
  enrol('admin@test.local');
});
after(() => {
  panel.close();
  fakeApp.close();
  rmSync(dataDir, { recursive: true, force: true });
});

/** The person has set up two-step verification with SECRET (as Hesabım's set-up leaves it). */
function enrol(email: string) {
  env.db.run('UPDATE users SET mfa_secret = ? WHERE email = ?', SECRET, email);
}
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}
/** A login with the right password and this step's code, from the given address. */
async function loginAs(email: string, ip = '198.51.100.1') {
  tick(30);
  const r = await call('POST', '/api/auth/login', { email, password: PASSWORD, code: totp(SECRET, clock) }, { 'x-forwarded-for': ip });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { authorization: `Bearer ${r.json.token}` };
}
/** A code that none of the three accepted steps (now, 30 s before, 30 s after) gives. */
function wrongCode() {
  const valid = new Set([-1, 0, 1].map((w) => totp(SECRET, clock + w * 30_000)));
  for (let n = 0; ; n++) {
    const c = String(n).padStart(6, '0');
    if (!valid.has(c)) return c;
  }
}

test('panel#1 2FA: yanlış kodlar hesabı her adresten kilitler, kilit bitince doğru kod bir kez geçer, denemeler denetim kaydında', async () => {
  env.as('finance_manager', 'fin1@test.local');
  enrol('fin1@test.local');
  tick(30);
  const wrong = wrongCode();
  for (let i = 1; i <= 5; i++) {
    const r = await call('POST', '/api/auth/login', { email: 'fin1@test.local', password: PASSWORD, code: wrong }, { 'x-forwarded-for': `203.0.113.${i}` });
    assert.equal(r.status, 401, `deneme ${i}`);
    assert.equal(r.json.code, 'mfa_invalid');
  }
  // The sixth, even with this step's right code and from yet another address: the account is locked.
  const locked = await call('POST', '/api/auth/login', { email: 'fin1@test.local', password: PASSWORD, code: totp(SECRET, clock) }, { 'x-forwarded-for': '203.0.113.50' });
  assert.equal(locked.status, 429, JSON.stringify(locked.json));
  assert.equal(locked.json.code, 'locked');
  const rows = env.db.all("SELECT after FROM audit_logs WHERE action = 'auth.mfa_failed' ORDER BY id").map((r) => JSON.parse(r.after));
  assert.deepEqual(rows.slice(-5).map((r) => r.ip), ['203.0.113.1', '203.0.113.2', '203.0.113.3', '203.0.113.4', '203.0.113.5']);
  assert.ok(env.db.value("SELECT COUNT(*) FROM audit_logs WHERE action = 'auth.locked'"));
  // After the lock: the right code works, and the same code a second time does not.
  tick(16 * 60);
  const code = totp(SECRET, clock);
  assert.equal((await call('POST', '/api/auth/login', { email: 'fin1@test.local', password: PASSWORD, code }, { 'x-forwarded-for': '203.0.113.60' })).status, 200);
  const again = await call('POST', '/api/auth/login', { email: 'fin1@test.local', password: PASSWORD, code }, { 'x-forwarded-for': '203.0.113.60' });
  assert.equal(again.status, 401);
  assert.equal(again.json.code, 'mfa_invalid');
});

test('panel#9 giriş kilidi: yanlış parola yalnız o adresi durdurur, gerçek kişi başka adresten girer; olmayan ad ile var olan ad aynı cevabı alır', async () => {
  env.as('operations_manager', 'ops9@test.local');
  enrol('ops9@test.local');
  const tries = async (email: string, ip: string, n: number) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push(await call('POST', '/api/auth/login', { email, password: 'yanlis-parola-123' }, { 'x-forwarded-for': ip }));
    return out.map((r) => [r.status, r.json]);
  };
  const real = await tries('ops9@test.local', '198.51.100.9', 6);
  const ghost = await tries('yok-boyle-biri@test.local', '198.51.100.9', 6);
  assert.deepEqual(real, ghost, 'var olan ve olmayan giriş adı ayırt edilemez');
  assert.deepEqual(real.slice(0, 5).map(([s]) => s), [401, 401, 401, 401, 401]);
  assert.equal(real[5][0], 429);
  // The real person, from their own address, is not locked out.
  assert.equal((await call('GET', '/api/auth/me', undefined, await loginAs('ops9@test.local', '198.51.100.10'))).status, 200);
  // The guessing address stays stopped for that login, even with the right password, until the time passes.
  tick(30);
  const blocked = await call('POST', '/api/auth/login', { email: 'ops9@test.local', password: PASSWORD, code: totp(SECRET, clock) }, { 'x-forwarded-for': '198.51.100.9' });
  assert.equal(blocked.status, 429);
  tick(16 * 60);
  await loginAs('ops9@test.local', '198.51.100.9');
  // One address guessing across many names is stopped too (20 wrong tries), whatever name it tries next.
  for (let n = 0; n < 5; n++) await tries(`kim-${n}@test.local`, '198.51.100.11', 4);
  tick(30);
  const many = await call('POST', '/api/auth/login', { email: 'ops9@test.local', password: PASSWORD, code: totp(SECRET, clock) }, { 'x-forwarded-for': '198.51.100.11' });
  assert.equal(many.status, 429);
  await loginAs('ops9@test.local', '198.51.100.12');
});

test('panel#2 2FA zorunlu: kurmamış kişi girer ama yalnız kurulumu yapabilir; kurunca aynı oturumla her yer açılır', async () => {
  env.as('finance_manager', 'yeni2@test.local');
  tick(30);
  const r = await call('POST', '/api/auth/login', { email: 'yeni2@test.local', password: PASSWORD }, { 'x-forwarded-for': '198.51.100.2' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.user.mfa_setup, true);
  const h = { authorization: `Bearer ${r.json.token}` };
  for (const [method, path] of [['GET', '/api/dashboard'], ['GET', '/api/app/withdrawals'], ['POST', '/api/agencies'], ['GET', '/api/app/media/f/gifticon/u1/x.png']] as const) {
    const no = await call(method, path, method === 'POST' ? { code: 'X', name: 'X' } : undefined, h);
    assert.equal(no.status, 403, `${method} ${path}`);
    assert.equal(no.json.code, 'mfa_enroll_required', `${method} ${path}`);
  }
  const up = await fetch(`${base}/api/app/upload?kind=gifticon`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: Buffer.alloc(10) });
  assert.equal(up.status, 403);
  assert.equal((await call('GET', '/api/auth/me', undefined, h)).json.user.mfa_setup, true);
  // The set-up: the server keeps the secret; the browser sends back only the code.
  const s = await call('POST', '/api/auth/mfa/setup', {}, h);
  assert.equal(s.status, 200);
  assert.match(s.json.secret, /^[A-Z2-7]{32}$/);
  assert.equal((await call('POST', '/api/auth/mfa/confirm', { code: wrongCode() }, h)).status, 400);
  assert.equal((await call('POST', '/api/auth/mfa/confirm', { secret: SECRET, code: totp(SECRET, clock) }, h)).status, 400, 'tarayıcının seçtiği anahtar bağlanmaz');
  assert.equal((await call('POST', '/api/auth/mfa/confirm', { code: totp(s.json.secret, clock) }, h)).status, 200);
  assert.equal((await call('GET', '/api/dashboard', undefined, h)).status, 200);
  assert.equal((await call('GET', '/api/auth/me', undefined, h)).json.user.mfa_setup, false);
  // Binding another phone later needs the password again.
  await call('POST', '/api/auth/mfa/setup', {}, h);
  const pending = env.db.value<string>("SELECT mfa_pending FROM users WHERE email = 'yeni2@test.local'")!;
  assert.equal((await call('POST', '/api/auth/mfa/confirm', { code: totp(pending, clock) }, h)).status, 400);
  tick(30);
  assert.equal((await call('POST', '/api/auth/mfa/confirm', { code: totp(pending, clock), password: PASSWORD }, h)).status, 200);
  // Hesabım's password change takes the code too (it used to answer 401 and send the person to the login screen).
  tick(30);
  const pw = await call('POST', '/api/auth/password', { current: PASSWORD, password: 'yepyeni-parola-1', code: totp(pending, clock) }, h);
  assert.equal(pw.status, 200, JSON.stringify(pw.json));
  const wrongPw = await call('POST', '/api/auth/password', { current: 'olmayan-parola-1', password: 'yepyeni-parola-2' }, await loginAsWith('yeni2@test.local', 'yepyeni-parola-1', pending));
  assert.equal(wrongPw.status, 400, 'yanlış mevcut parola oturumu kapatmaz');
});

async function loginAsWith(email: string, password: string, secret: string) {
  tick(30);
  const r = await call('POST', '/api/auth/login', { email, password, code: totp(secret, clock) }, { 'x-forwarded-for': '198.51.100.3' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { authorization: `Bearer ${r.json.token}` };
}

test('panel#2 yerel şifresiz mod 2FA istemez; ama vekilden (Caddy) gelen isteği yönetici saymaz', async () => {
  const local = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, noLogin: true }, () => new Date(clock));
  await new Promise<void>((r) => local.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(local.address() as AddressInfo).port}`;
  try {
    assert.equal((await fetch(`${url}/api/dashboard`)).status, 200);
    assert.equal((await fetch(`${url}/api/dashboard`, { headers: { 'x-forwarded-for': '203.0.113.9' } })).status, 401);
  } finally {
    local.close();
  }
});

test('panel#6 parola ya da 2FA sıfırlanınca, ya da istenince, kişinin açık oturumları kapanır', async () => {
  const id = env.as('finance_manager', 'fin6@test.local').user!.id;
  enrol('fin6@test.local');
  const admin = await loginAs('admin@test.local');
  const me = async (h: Record<string, string>) => (await call('GET', '/api/auth/me', undefined, h)).status;
  const t1 = await loginAs('fin6@test.local');
  assert.equal((await call('PUT', `/api/users/${id}`, { password: 'gecici-parola-99' }, admin)).status, 200);
  assert.equal(await me(t1), 401, 'parola sıfırlanınca eski oturum kapanır');
  const t2 = await loginAsWith('fin6@test.local', 'gecici-parola-99', SECRET);
  assert.equal((await call('PUT', `/api/users/${id}`, { reset_mfa: true }, admin)).status, 200);
  assert.equal(await me(t2), 401, '2FA sıfırlanınca eski oturum kapanır');
  assert.equal(env.db.value('SELECT mfa_secret FROM users WHERE id = ?', id), null);
  enrol('fin6@test.local');
  const t3 = await loginAsWith('fin6@test.local', 'gecici-parola-99', SECRET);
  assert.equal((await call('PUT', `/api/users/${id}`, { end_sessions: true }, admin)).status, 200);
  assert.equal(await me(t3), 401);
});

/** A request whose headers and body are written by hand (a body sent slowly, a Sec-Fetch-Site the browser would set). */
function raw(method: string, path: string, headers: Record<string, string | number>, chunks: (string | Buffer)[], end = true): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res: IncomingMessage) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        // A body never finished on purpose: let go of it, so the panel can close.
        if (!end) req.destroy();
        resolve({ status: res.statusCode ?? 0, body });
      });
    });
    req.on('error', reject);
    for (const c of chunks) req.write(c);
    if (end) req.end();
  });
}

test('panel#8 oturumsuz büyük gövde okunmadan reddedilir; girişin gövdesi küçük', async () => {
  // 5 MB announced, 64 KB sent, the rest never: the answer comes without waiting for it.
  const r = await Promise.race([
    raw('POST', '/api/rules', { 'content-type': 'application/json', 'content-length': 5 * 1024 * 1024 }, ['[' + '{},'.repeat(20_000)], false),
    new Promise<never>((_, no) => setTimeout(() => no(new Error('gövdenin tamamı bekleniyor')), 3000)),
  ]);
  assert.equal(r.status, 401);
  const big = await call('POST', '/api/auth/login', { email: 'admin@test.local', password: 'x'.repeat(100_000) });
  assert.equal(big.status, 413);
});

test('panel#10 CSRF: gövde tam olarak application/json, başka siteden gelen istek reddedilir', async () => {
  const h = await loginAs('admin@test.local');
  const json = JSON.stringify({ code: 'CS1', name: 'Csrf Ajans' });
  const plain = await raw('POST', '/api/agencies', { ...h, 'content-type': 'text/plain; application/json' }, [json]);
  assert.equal(plain.status, 415);
  const empty = await raw('POST', '/api/integrations/1/key', { ...h }, []);
  assert.equal(empty.status, 415, 'gövdesiz POST da JSON olmalı');
  for (const site of ['cross-site', 'same-site']) {
    const r = await raw('POST', '/api/agencies', { ...h, 'content-type': 'application/json', 'sec-fetch-site': site }, [json]);
    assert.equal(r.status, 403, site);
    assert.equal(JSON.parse(r.body).code, 'csrf');
  }
  assert.equal((await raw('POST', '/api/agencies', { ...h, 'content-type': 'application/json', origin: 'https://evil.example' }, [json])).status, 403);
  const up = await raw('POST', '/api/app/upload?kind=gifticon', { ...h, 'content-type': 'image/png', 'content-length': 4, 'sec-fetch-site': 'cross-site' }, [Buffer.alloc(4)]);
  assert.equal(up.status, 403);
  // The panel's own page: same origin (its Origin may be "null" under Referrer-Policy: no-referrer).
  assert.equal((await raw('POST', '/api/agencies', { ...h, 'content-type': 'application/json; charset=utf-8', 'sec-fetch-site': 'same-origin', origin: 'null' }, [json])).status, 200);
  assert.equal((await raw('POST', '/api/agencies', { ...h, 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, [JSON.stringify({ code: 'CS2', name: 'Csrf 2' })])).status, 200);
});

test('panel#3 Ajans merkezi rolleri ve merkez personeli atamak Süper yöneticinin (app.agency_roles); operasyon yöneticisi göremez', async () => {
  env.as('operations_manager', 'ops3@test.local');
  enrol('ops3@test.local');
  const ops = await loginAs('ops3@test.local');
  const admin = await loginAs('admin@test.local');
  for (const [p, b] of [
    ['/api/app/agency/staff/set', { user: ACCOUNT, roleId: 2, extra: ['agencies.ledger', 'agencies.payouts.approve'] }],
    ['/api/app/agency/roles', { name: 'Merkez kasa', scope: 'platform', permissions: ['agencies.ledger', 'agencies.payouts.approve'] }],
  ] as const) {
    const no = await call('POST', p, b, ops);
    assert.equal(no.status, 403, `ops ${p}`);
    assert.match(no.json.error, /Ajans merkezi rolleri/);
    assert.equal((await call('POST', p, b, admin)).status, 200, `admin ${p}`);
  }
  // What operations keeps: the lists, removing a person, BD, scores, appeals.
  assert.equal((await call('GET', '/api/app/agency/roles', undefined, ops)).status, 200);
  assert.equal((await call('POST', '/api/app/agency/staff/remove', { user: ACCOUNT }, ops)).status, 200);
  const fin: string[] = JSON.parse(env.db.value<string>("SELECT permissions FROM roles WHERE key = 'finance_manager'")!);
  const opsPerms: string[] = JSON.parse(env.db.value<string>("SELECT permissions FROM roles WHERE key = 'operations_manager'")!);
  assert.ok(!fin.includes('app.agency_roles') && !opsPerms.includes('app.agency_roles'));
});

test('panel#4 cevabı kaybolan para işlemi: "sonuç bilinmiyor" (504) ve denetim kaydı; uygulama kapalıysa 502', async () => {
  const admin = await loginAs('admin@test.local');
  dropNext = true;
  const body = { bank: ACCOUNT, to: ACCOUNT, coins: 1000, valueTl: 220, ref: 'yk-kayip-1' };
  const lost = await call('POST', '/api/app/jeton/load', body, admin);
  assert.equal(lost.status, 504, JSON.stringify(lost.json));
  assert.equal(lost.json.code, 'app_unknown');
  assert.match(lost.json.error, /yapılmış olabilir/);
  const row = env.db.get("SELECT after FROM audit_logs WHERE action = 'app.jeton.load' ORDER BY id DESC LIMIT 1")!;
  assert.equal(JSON.parse(row.after).result, 'unknown');
  assert.equal(JSON.parse(row.after).body.ref, 'yk-kayip-1');
  // The app's server down: nothing was sent, so nothing happened.
  const gone = createServer();
  await new Promise<void>((r) => gone.listen(0, '127.0.0.1', r));
  const closed = `http://127.0.0.1:${(gone.address() as AddressInfo).port}`;
  await new Promise<void>((r) => gone.close(() => r()));
  const down = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, appLink: { url: closed, key: KEY } }, () => new Date(clock));
  await new Promise<void>((r) => down.listen(0, '127.0.0.1', r));
  try {
    const r = await fetch(`http://127.0.0.1:${(down.address() as AddressInfo).port}/api/app/jeton/load`, { method: 'POST', headers: { ...admin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(r.status, 502);
    assert.equal(((await r.json()) as any).code, 'app_unreachable');
  } finally {
    down.close();
  }
});

test('panel#4 para formları: aynı işlem yeniden gönderilince aynı ref, işlem geçince ya da başka işlemde yeni ref', async () => {
  const { intentRef } = await import(new URL('../web/intent-ref.js', import.meta.url).href);
  const load = intentRef('yk');
  const a = load.for({ bank: 'b', to: 'u', coins: 1000 });
  assert.match(a, /^yk[A-Za-z0-9_-]{6,62}$/);
  assert.equal(load.for({ bank: 'b', to: 'u', coins: 1000 }), a, 'zaman aşımından sonra yeniden gönderme aynı ref');
  const b = load.for({ bank: 'b', to: 'u', coins: 2000 });
  assert.notEqual(b, a, 'başka miktar başka işlem');
  load.done();
  assert.notEqual(load.for({ bank: 'b', to: 'u', coins: 2000 }), b, 'geçtikten sonra aynısı bilerek yapılan yeni işlem');
  // Every money form of these pages takes its ref from intentRef, never a fresh one per press.
  for (const [file, routes] of [
    ['app-jeton-load.js', ['/api/app/jeton/wholesale', '/api/app/jeton/load']],
    ['app-economy.js', ['/api/app/economy/grant', '/api/app/jeton/wholesale']],
    ['app-agencies.js', ['/api/app/agency/income', '/api/app/agency/adjust']],
  ] as const) {
    const src = readFileSync(new URL(`../web/pages/${file}`, import.meta.url), 'utf8');
    assert.match(src, /from '\.\.\/intent-ref\.js'/, file);
    for (const r of routes) {
      const line = src.split('\n').find((l) => l.includes(`post('${r}'`));
      assert.ok(line, `${file} ${r}`);
      assert.doesNotMatch(line!, /ref: (ref|refOf)\(\)/, `${file} ${r}`);
    }
  }
});

test('panel#7 kişinin kendi uygulama hesapları panelde kayıtlı ve uygulamaya appUsers olarak gider', async () => {
  const id = env.as('finance_manager', 'fin7@test.local').user!.id;
  enrol('fin7@test.local');
  const admin = await loginAs('admin@test.local');
  assert.equal((await call('PUT', `/api/users/${id}`, { app_accounts: ['bu-bir-hesap-degil'] }, admin)).status, 400);
  assert.equal((await call('PUT', `/api/users/${id}`, { app_accounts: [ACCOUNT.toUpperCase()] }, admin)).status, 200);
  const list = await call('GET', '/api/users', undefined, admin);
  assert.deepEqual(list.json.rows.find((u: any) => u.id === id).app_accounts, [ACCOUNT]);
  const fin = await loginAs('fin7@test.local');
  assert.equal((await call('GET', '/api/app/withdrawals', undefined, fin)).status, 200);
  assert.deepEqual(seen.at(-1)!.user.appUsers, [ACCOUNT]);
  await call('GET', '/api/app/withdrawals', undefined, admin);
  assert.deepEqual(seen.at(-1)!.user.appUsers, []);
});

test('panel#13 CSV: eksi ve rakamla başlayan formül de etkisiz; düz sayı olduğu gibi', async () => {
  const { toCsv } = await import('../server/lib/csv.ts');
  const out = toCsv([{ name: "-1+cmd|' /C calc'!A0" }, { name: '\t=1+1' }, { name: '-12.5' }, { name: '=HYPERLINK("x")' }]).split('\r\n');
  assert.equal(out[1], "'-1+cmd|' /C calc'!A0");
  assert.equal(out[2], "'\t=1+1");
  assert.equal(out[3], '-12.5');
  assert.equal(out[4], '"\'=HYPERLINK(""x"")"');
});
