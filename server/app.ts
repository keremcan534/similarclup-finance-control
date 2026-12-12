import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { UPLOAD_TIMEOUT_MS, appFile, appUpload } from './app-admin.ts';
import { integrationForKey, loadUser, userForToken } from './auth.ts';
import type { Ctx } from './context.ts';
import type { Db } from './db.ts';
import { HttpError, cookies, readBody, send } from './lib/http.ts';
import { MoneyError } from './lib/money.ts';
import { buildRouter, type AppConfig } from './routes.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'web');
// Vendored ES modules served without a build step.
const VENDOR: Record<string, string> = {
  '/vendor/preact.mjs': 'node_modules/preact/dist/preact.module.js',
  '/vendor/hooks.mjs': 'node_modules/preact/hooks/dist/hooks.module.js',
  '/vendor/htm.mjs': 'node_modules/htm/dist/htm.module.js',
};
// .png: the seat pictures' layers (web/img, Uygulama › Mağaza › Koltuk renkleri).
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.webp': 'image/webp' };
const SECURITY_HEADERS = {
  // blob: for a picked file's preview (Uygulama › Hediyeler: an icon, a video) before it is uploaded.
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob: https://static.tingu.net; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

function serveStatic(path: string, res: ServerResponse): boolean {
  let file: string | null = null;
  if (VENDOR[path]) file = join(ROOT, VENDOR[path]);
  else {
    const rel = path === '/' || !extname(path) ? 'index.html' : normalize(path).replace(/^[/\\]+/, '');
    const full = join(WEB, rel);
    if (!full.startsWith(WEB + sep) && full !== WEB) return false;
    file = full;
  }
  if (!existsSync(file) || !statSync(file).isFile()) return false;
  // The vendored preact hooks module imports "preact"; rewrite to our served path.
  let body: string | Buffer = readFileSync(file);
  if (path === '/vendor/hooks.mjs') body = body.toString('utf8').replace(/from\s*["']preact["']/g, 'from "./preact.mjs"');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache', ...SECURITY_HEADERS });
  res.end(body);
  return true;
}

/** A JSON body's largest size unless the route says (RouteOpts.maxBody): the CSV import and the event feed take 10 MB. */
const BODY_LIMIT = 1024 * 1024;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** What a person who has not set up two-step verification yet may do: see who they are, set it up, leave. */
const SETUP_ROUTES = new Set(['GET /api/auth/me', 'POST /api/auth/logout', 'POST /api/auth/mfa/setup', 'POST /api/auth/mfa/confirm', 'POST /api/auth/password']);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * The client's address. Caddy runs on the same machine and passes it in X-Forwarded-For (it replaces what an outsider
 * sent, so its entry is the last); a request from anywhere else is taken as connected.
 */
export function clientIp(req: IncomingMessage): string {
  const peer = req.socket.remoteAddress ?? '';
  const fwd = req.headers['x-forwarded-for'];
  if (LOOPBACK.has(peer) && typeof fwd === 'string' && fwd.trim()) return fwd.split(',').at(-1)!.trim().slice(0, 64);
  return peer;
}
/** A request that came through a proxy (Caddy): never the local browser that no-login mode is for. */
const proxied = (req: IncomingMessage) => ['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'via'].some((h) => req.headers[h] !== undefined);

/**
 * A state change another site made the browser send (CSRF). Sec-Fetch-Site says it where the browser sends it; an older
 * browser's Origin is checked against the host. Origin "null" is let through: this panel's own pages send it under
 * Referrer-Policy: no-referrer, and such a request still needs the exact JSON type a form or no-cors fetch cannot set.
 */
function crossSite(req: IncomingMessage): boolean {
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string') return site !== 'same-origin' && site !== 'none';
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || origin === 'null') return false;
  const host = LOOPBACK.has(req.socket.remoteAddress ?? '') && typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : req.headers.host;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export function createApp(db: Db, cfg: AppConfig, now: () => Date = () => new Date()) {
  const router = buildRouter(cfg);
  // Every panel user uses two-step verification (owners, DENETIM Önemli 6). Off only in local no-login mode and for
  // tests of other features (mfaOptional; config.ts never sets it).
  const mfaRequired = !cfg.noLogin && !cfg.mfaOptional;

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const method = req.method ?? 'GET';
    if (!url.pathname.startsWith('/api/')) {
      if (method === 'GET' && serveStatic(url.pathname, res)) return;
      return send(res, 404, { error: 'Bulunamadı' });
    }
    const ctx: Ctx = { db, user: null, integration: null, now };
    try {
      // Who is asking comes first: the app's files and uploads (server/app-admin.ts) stream, they never read a JSON body.
      const bearer = (req.headers.authorization ?? '').startsWith('Bearer ') ? req.headers.authorization!.slice(7) : null;
      const token = bearer ?? cookies(req.headers).fc_session ?? null;
      if (token) ctx.user = userForToken(db, token, now());
      const apiKey = req.headers['x-api-key'];
      if (typeof apiKey === 'string') ctx.integration = integrationForKey(db, apiKey);
      // Local no-login mode: the browser on this computer acts as the first active super admin. A request through a
      // proxy is someone else's (Caddy forwards the internet to 127.0.0.1 too), so it gets no one.
      let local = false;
      if (cfg.noLogin && !ctx.user && typeof apiKey !== 'string' && !proxied(req)) {
        const id = db.value<number>("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.key = 'super_admin' AND u.active = 1 ORDER BY u.id LIMIT 1");
        if (id) (ctx.user = loadUser(db, id)), (local = true);
      }
      if (!SAFE_METHODS.has(method) && crossSite(req)) throw new HttpError(403, 'Bu istek başka bir siteden geldi. Paneli kendi adresinden açıp tekrar deneyin.', 'csrf');
      if (ctx.user && mfaRequired && !local && !ctx.user.mfa && !SETUP_ROUTES.has(`${method} ${url.pathname}`)) {
        throw new HttpError(403, 'Önce iki adımlı doğrulamayı kurun: telefonunuzdaki doğrulayıcı uygulamaya bu hesabı ekleyin.', 'mfa_enroll_required');
      }
      if (method === 'POST' && url.pathname === '/api/app/upload') {
        if (!ctx.user) throw new HttpError(401, 'Oturum açmanız gerekiyor', 'unauthenticated');
        return send(res, 200, await appUpload(req, ctx, cfg.appLink ?? null, url));
      }
      if ((method === 'GET' || method === 'HEAD') && (url.pathname.startsWith('/api/app/media/f/') || url.pathname.startsWith('/api/app/fx/'))) {
        return await appFile(req, res, ctx, cfg.appLink ?? null, url.pathname);
      }
      const m = router.match(method, url.pathname);
      if (!m) throw new HttpError(404, 'Uç nokta bulunamadı', 'not_found');
      // Who may send a body comes before it is read: an outsider's body is never read or parsed.
      if (!m.route.public && !ctx.user) throw new HttpError(401, 'Oturum açmanız gerekiyor', 'unauthenticated');
      if (m.route.apiKey && !ctx.integration) throw new HttpError(401, 'Geçerli X-Api-Key gerekli', 'unauthenticated');
      let body: any = {};
      if (!SAFE_METHODS.has(method)) {
        // Exactly application/json (a form or a no-cors fetch from another site cannot send it), for every POST even
        // without a body, and for any other method that has one.
        const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
        const hasBody = (req.headers['content-length'] !== undefined && req.headers['content-length'] !== '0') || req.headers['transfer-encoding'] !== undefined;
        if ((method === 'POST' || hasBody) && type !== 'application/json') throw new HttpError(415, 'İstek gövdesi application/json olmalı', 'unsupported_media');
        const raw = await readBody(req, m.route.maxBody ?? BODY_LIMIT);
        if (raw) {
          try {
            body = JSON.parse(raw);
          } catch {
            throw new HttpError(400, 'Geçersiz JSON', 'bad_json');
          }
        }
      }
      const r = { method, path: url.pathname, query: url.searchParams, params: m.params, body, headers: req.headers, ip: clientIp(req), sessionToken: token };
      const out: any = await m.route.handler(r as any, ctx);
      if (out && typeof out === 'object' && '__raw' in out)
        return send(res, 200, out.__raw, { 'content-type': out.__type, 'content-disposition': `attachment; filename="${out.__file}"` });
      const headers: Record<string, string> = {};
      if (out && typeof out === 'object' && '__cookie' in out) {
        headers['set-cookie'] = out.__cookie;
        delete out.__cookie;
      }
      send(res, 200, out ?? { ok: true }, headers);
    } catch (e: any) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message, code: e.code, details: e.details });
      if (e instanceof MoneyError) return send(res, 400, { error: e.message, code: 'invalid_number' });
      const msg = String(e?.message ?? e);
      if (/UNIQUE constraint failed/.test(msg)) return send(res, 409, { error: 'Bu kayıt zaten var (benzersiz alan çakışması)', code: 'duplicate' });
      if (/FOREIGN KEY constraint failed/.test(msg)) return send(res, 400, { error: 'İlişkili kayıt bulunamadı', code: 'foreign_key' });
      if (/değiştirilemez|silinemez|eklenemez/.test(msg)) return send(res, 409, { error: msg.replace(/^.*?: /, ''), code: 'immutable' });
      console.error(`[${new Date().toISOString()}] ${method} ${url.pathname}`, e);
      send(res, 500, { error: 'Sunucu hatası', code: 'internal' });
    }
  }

  // Node cuts a request that takes over 5 minutes (408), and the browser then sends the whole file again from the
  // start, for ever: an upload on a slow line gets its own limit (slow headers are still cut after a minute).
  return createServer({ requestTimeout: UPLOAD_TIMEOUT_MS + 60_000, headersTimeout: 60_000 }, (req, res) => {
    handle(req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) send(res, 500, { error: 'Sunucu hatası' });
    });
  });
}
