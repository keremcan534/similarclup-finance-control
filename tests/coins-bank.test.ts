// Coins Bank (the app's web coin store, cix server/api/web-store-admin.mjs) in the panel: its routes and their
// permissions (server/app-admin.ts STORE_ROUTES), "Kimliğimi doğrula" (auth.ts stepUp, POST /api/auth/step-up) and the
// time of it sent to the app as stepUpAt, the role that gets the store's view on an existing database (023), the
// page's helpers (web/coins-bank.js: TL in and out, the settings form, step-up and confirmation) and the page itself.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';

import { APP_ROUTES, STORE_ROUTES, STORE_SEE } from '../server/app-admin.ts';
import { createApp } from '../server/app.ts';
import { PERMISSIONS } from '../server/context.ts';
import { PASSWORD, setup } from './helpers.ts';
import { openPage, textOf, within } from './page-render.ts';

const cb: any = await import('../web/coins-bank.js' as string);
const KEY = 'k'.repeat(64);

// --- The page's helpers ----------------------------------------------------------------------------------------------
test('TL: personelin yazdığı tutar kuruşa, kuruş geri yazıya; tutar olmayan NaN', () => {
  assert.equal(cb.kurusIn('100'), 10_000);
  assert.equal(cb.kurusIn('99,90'), 9990);
  assert.equal(cb.kurusIn('1.234,50'), 123_450);
  assert.equal(cb.kurusIn('1234.5'), 123_450);
  assert.equal(cb.kurusIn('2.000'), 200_000);
  assert.equal(cb.kurusIn('100.000 TL'), 10_000_000);
  for (const bad of ['', 'abc', '1,234,5', '-5', '1.2.3', '10,999']) assert.ok(Number.isNaN(cb.kurusIn(bad)), bad);
  assert.equal(cb.kurusOut(123_450), '1234,50');
  assert.equal(cb.tl(123_450), '1.234,50 TL');
  assert.equal(cb.tl(null), '—');
});

const SETTINGS = {
  enabled: false,
  emergencyStop: false,
  provider: 'mock',
  providersOff: [],
  limits: { orderMaxKurus: 1_000_000, dailyKurus: 2_000_000, monthlyKurus: 5_000_000, newAccountDays: 7, newAccountDailyKurus: 200_000, ordersPerHour: 5, openOrdersMax: 3, ipOrdersPerHour: 10, failedPerDay: 5, globalDailyKurus: 0, kycMonthlyKurus: 1_000_000 },
  risk: { holdScore: 50, blockScore: 80 },
  minAge: 18,
  requireBirthDate: true,
  countries: ['TR'],
  orderTtlMin: 30,
  twoPerson: true,
  whatsapp: { links: false, catalog: false, number: '' },
  company: { name: '', address: '', taxOffice: '', taxNo: '', mersis: '', email: '', phone: '', kep: '', etbis: '' },
  texts: { providerName: '', paymentNoteTr: '', paymentNoteEn: '', bankNoteTr: '', bankNoteEn: '' },
  legal: { version: '2026-12-08', approved: false },
  appLinks: false,
};

test('ayar formu: yalnız değişen alanlar, uygulamanın beklediği biçimde (TL kuruşa, sayılar, ülkeler); hatalı sayı Türkçe cümleyle', () => {
  const form = cb.formOf(SETTINGS);
  assert.equal(form['limits.orderMaxKurus'], '10000,00');
  assert.equal(form['limits.ordersPerHour'], '5');
  assert.equal(form.countries, 'TR');
  assert.equal(form['legal.approved'], false);
  assert.ok(!('appLinks' in form), 'uygulamadan mağazaya bağlantı panelde değiştirilemez');
  assert.deepEqual(cb.changesOf(SETTINGS, form), {});
  assert.equal(form['limits.kycMonthlyKurus'], '10000,00');
  const edited = { ...form, 'limits.kycMonthlyKurus': '0', 'limits.dailyKurus': '15.000', 'limits.ordersPerHour': '4', countries: 'tr, de', 'company.name': '  Similar Club A.Ş. ', 'legal.approved': true, 'limits.orderMaxKurus': '10.000,00' };
  assert.deepEqual(cb.changesOf(SETTINGS, edited), { limits: { kycMonthlyKurus: 0, dailyKurus: 1_500_000, ordersPerHour: 4 }, countries: ['TR', 'DE'], company: { name: 'Similar Club A.Ş.' }, legal: { approved: true } });
  assert.throws(() => cb.changesOf(SETTINGS, { ...form, 'limits.dailyKurus': 'çok' }), /Kişi başı günlük.*tutar yazın/);
  assert.throws(() => cb.changesOf(SETTINGS, { ...form, minAge: '18,5' }), /tam sayı yazın/);
  // A key the form doesn't know is never sent.
  assert.deepEqual(cb.changesOf(SETTINGS, { ...form, appLinks: true, emergencyStop: true }), {});
});

const refusal = (app_code: string, message = 'Uygulamanın cümlesi') => Object.assign(new Error(message), { details: { app_code } });

test('gönderme: uygulama kimlik doğrulaması isterse sorar ve tekrar gönderir; onay isterse onayla tekrar gönderir; vazgeçilirse null', async () => {
  const sent: any[] = [];
  let need = ['step_up_required', 'confirm_required'];
  const call = async (extra: any) => {
    sent.push(extra);
    const code = need.shift();
    if (code && !(code === 'confirm_required' && extra.confirm)) throw refusal(code, 'Bu değişiklik bir güvenlik sınırını gevşetiyor; onaylayarak tekrar gönder');
    return { ok: true };
  };
  const asked: string[] = [];
  const out = await cb.sendWith(call, { stepUp: async () => (asked.push('kimlik'), true), confirmIt: async (m: string) => (asked.push(m), true) });
  assert.deepEqual(out, { ok: true });
  assert.deepEqual(sent, [{}, {}, { confirm: true }]);
  assert.deepEqual(asked, ['kimlik', 'Bu değişiklik bir güvenlik sınırını gevşetiyor; onaylayarak tekrar gönder']);
  // Stopped at either question: nothing more is sent.
  need = ['step_up_required'];
  assert.equal(await cb.sendWith(call, { stepUp: async () => false, confirmIt: async () => true }), null);
  need = ['confirm_required'];
  sent.length = 0;
  assert.equal(await cb.sendWith(call, { stepUp: async () => true, confirmIt: async () => false }), null);
  assert.deepEqual(sent, [{}]);
  // Asked for the step-up again and again (the time didn't reach the app): it stops after two tries and shows the refusal.
  let calls = 0;
  await assert.rejects(
    cb.sendWith(async () => (calls++, Promise.reject(refusal('step_up_required', 'Kimliğini yeniden doğrula'))), { stepUp: async () => true, confirmIt: async () => true }),
    /Kimliğini yeniden doğrula/,
  );
  assert.equal(calls, 3);
  // Any other refusal comes back as it is.
  await assert.rejects(cb.sendWith(async () => Promise.reject(refusal('super_admin_required', 'Süper yönetici yapabilir')), { stepUp: async () => true, confirmIt: async () => true }), /Süper yönetici/);
});

test('WhatsApp metni: paketin jetonu, fiyatı ve bağlantısı; başka bir şey yok', () => {
  const link = cb.waShare({ coins: 2500, priceKurus: 50_000, url: 'https://ornek.test/store/package/2500' });
  assert.ok(link.startsWith('https://wa.me/?text='));
  assert.equal(decodeURIComponent(link.slice('https://wa.me/?text='.length)), 'SimilarClub jeton paketi: 2.500 jeton, 500,00 TL\nhttps://ornek.test/store/package/2500');
});

// --- Routes, permissions, step-up ------------------------------------------------------------------------------------
test('yollar: her uç kendi yetkisiyle; görmek üç yetkiden biriyle, değiştirmek yönetimle, para işlemleri para yetkisiyle', () => {
  for (const p of ['app.store', 'app.store_manage', 'app.store_money'] as const) assert.ok(p in PERMISSIONS, p);
  const of = (m: string, p: string) => STORE_ROUTES.find(([a, b]) => a === m && b === p)?.[2];
  for (const [m, p] of STORE_ROUTES) assert.ok(APP_ROUTES.some(([a, b]) => a === m && b === p), `${m} ${p} APP_ROUTES'ta`);
  for (const [m, p, perm] of STORE_ROUTES) if (m === 'GET') assert.deepEqual(perm, STORE_SEE, p);
  assert.equal(of('POST', '/api/admin/store/packages'), 'app.store_manage');
  assert.equal(of('POST', '/api/admin/store/settings'), 'app.store_manage');
  for (const p of ['/api/admin/store/actions/request', '/api/admin/store/actions/decide', '/api/admin/store/actions/withdraw', '/api/admin/store/reviews/resolve', '/api/admin/store/reconcile'])
    assert.equal(of('POST', p), 'app.store_money', p);
  // The emergency stop: anyone who sees the store can stop it (the app lets only the super admin start it again).
  assert.deepEqual(of('POST', '/api/admin/store/emergency'), STORE_SEE);
});

// The stand-in app: what the panel sent it, and its refusal when asked.
const seen: { method: string; path: string; user: any; body: string }[] = [];
let refuse: { status: number; body: Record<string, unknown> } | null = null;
const fakeApp = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const url = new URL(req.url ?? '/', 'http://x');
  let user = null;
  try {
    user = JSON.parse(Buffer.from(String(req.headers['x-panel-user']), 'base64url').toString('utf8'));
  } catch {}
  seen.push({ method: req.method ?? '', path: url.pathname + url.search, user, body: Buffer.concat(chunks).toString('utf8') });
  const json = (status: number, data: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  if (req.headers['x-panel-key'] !== KEY) return json(401, { error: 'Panel anahtarı geçersiz' });
  if (refuse) return json(refuse.status, refuse.body);
  json(200, { ok: true, path: url.pathname + url.search });
});

const env = setup();
const dataDir = mkdtempSync(join(tmpdir(), 'fc-cb-'));
let clock = new Date('2026-12-08T10:00:00.000Z');
let panel: ReturnType<typeof createApp>;
let base = '';
before(async () => {
  await new Promise<void>((r) => fakeApp.listen(0, '127.0.0.1', r));
  const appBase = `http://127.0.0.1:${(fakeApp.address() as AddressInfo).port}`;
  panel = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true, appLink: { url: appBase, key: KEY } }, () => clock);
  await new Promise<void>((r) => panel.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(panel.address() as AddressInfo).port}`;
});
after(() => {
  panel.close();
  fakeApp.close();
  rmSync(dataDir, { recursive: true, force: true });
});

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}
async function loginAs(email: string) {
  const r = await call('POST', '/api/auth/login', { email, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { authorization: `Bearer ${r.json.token}` };
}

test('kim ne yapar: finans yöneticisi görür ve acil durdurur, değiştiremez; salt okunur hiç; Süper yönetici hepsini', async () => {
  env.as('finance_manager', 'fin-cb@test.local');
  env.as('read_only', 'ro-cb@test.local');
  env.as('operations_manager', 'ops-cb@test.local');
  const [admin, fin, ro, ops] = await Promise.all(['admin@test.local', 'fin-cb@test.local', 'ro-cb@test.local', 'ops-cb@test.local'].map(loginAs));
  for (const p of ['/api/app/store/summary', '/api/app/store/orders?status=held', '/api/app/store/order?no=SC-ABCD-EFGH', '/api/app/store/settings', '/api/app/store/links']) {
    assert.equal((await call('GET', p, undefined, fin)).status, 200, `fin ${p}`);
    assert.equal(seen.at(-1)!.path, p.replace('/api/app/', '/api/admin/'));
    assert.ok(seen.at(-1)!.user.perms.includes('app.store'));
    assert.equal((await call('GET', p, undefined, ro)).status, 403, `ro ${p}`);
    assert.equal((await call('GET', p, undefined, ops)).status, 403, `ops ${p}`);
  }
  assert.equal((await call('POST', '/api/app/store/emergency', { on: true, reason: 'Şüpheli ödemeler' }, fin)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { on: true, reason: 'Şüpheli ödemeler' });
  for (const [p, b] of [
    ['/api/app/store/settings', { changes: { enabled: true }, reason: 'Açılış', baseV: 1 }],
    ['/api/app/store/packages', { action: 'update', id: 1, package: { priceKurus: 1 }, reason: 'Ucuzlat' }],
    ['/api/app/store/actions/request', { orderNo: 'SC-ABCD-EFGH', kind: 'refund', reason: 'İade' }],
    ['/api/app/store/actions/decide', { id: 1, approve: true }],
    ['/api/app/store/reconcile', { orderNo: 'SC-ABCD-EFGH' }],
  ] as const)
    assert.equal((await call('POST', p, b, fin)).status, 403, `fin ${p}`);
  const before = seen.length;
  assert.equal((await call('POST', '/api/app/store/settings', { changes: { enabled: true }, reason: 'Açılış', baseV: 1 }, ro)).status, 403);
  assert.equal(seen.length, before, 'reddedilen istek uygulamaya gitmez');
  // The super admin: every route, the body as it is; the change is in the panel's own audit log too.
  const body = { changes: { limits: { dailyKurus: 1_500_000 } }, reason: 'Günlük limit', baseV: 3, confirm: true };
  assert.equal((await call('POST', '/api/app/store/settings', body, admin)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
  assert.equal(seen.at(-1)!.user.role, 'super_admin');
  const log = env.db.get("SELECT after FROM audit_logs WHERE action = 'app.store.settings' ORDER BY id DESC LIMIT 1")!;
  assert.deepEqual(JSON.parse(log.after).body, body);
});

test('kimliğimi doğrula: giriş zamanı uygulamaya gider; yanlış parola 400 (oturum kapanmaz); doğrusu zamanı yeniler ve kayda geçer', async () => {
  clock = new Date('2026-12-08T10:00:00.000Z');
  const h = await loginAs('admin@test.local');
  await call('GET', '/api/app/store/summary', undefined, h);
  assert.equal(seen.at(-1)!.user.stepUpAt, Date.parse('2026-12-08T10:00:00.000Z'), 'giriş bir doğrulamadır');
  // 30 minutes later: still the login's time (the app asks for a new one; the panel never makes one up).
  clock = new Date('2026-12-08T10:30:00.000Z');
  await call('GET', '/api/app/store/summary', undefined, h);
  assert.equal(seen.at(-1)!.user.stepUpAt, Date.parse('2026-12-08T10:00:00.000Z'));
  const wrong = await call('POST', '/api/auth/step-up', { password: 'yanlis-parola-123' }, h);
  assert.equal(wrong.status, 400);
  assert.match(wrong.json.error, /Parola hatalı/);
  assert.equal((await call('GET', '/api/auth/me', undefined, h)).status, 200, 'oturum açık kalır');
  const ok = await call('POST', '/api/auth/step-up', { password: PASSWORD }, h);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.stepUpAt, Date.parse('2026-12-08T10:30:00.000Z'));
  await call('GET', '/api/app/store/summary', undefined, h);
  assert.equal(seen.at(-1)!.user.stepUpAt, Date.parse('2026-12-08T10:30:00.000Z'));
  assert.ok(env.db.value<number>("SELECT count(*) FROM audit_logs WHERE action = 'auth.step_up'")! >= 1);
  // Only this session: another session of the same person keeps its own time.
  clock = new Date('2026-12-08T10:31:00.000Z');
  const other = await loginAs('admin@test.local');
  clock = new Date('2026-12-08T10:45:00.000Z');
  await call('POST', '/api/auth/step-up', { password: PASSWORD }, h);
  await call('GET', '/api/app/store/summary', undefined, other);
  assert.equal(seen.at(-1)!.user.stepUpAt, Date.parse('2026-12-08T10:31:00.000Z'));
  // Signed out: no step-up at all.
  assert.equal((await call('POST', '/api/auth/step-up', { password: PASSWORD })).status, 401);
});

test('uygulamanın reddi kodu ve cümlesiyle döner (sayfa kimlik doğrulaması ya da onay sorar)', async () => {
  const h = await loginAs('admin@test.local');
  refuse = { status: 403, body: { error: 'Bu işlem için kimliğini yeniden doğrula (son 10 dakika içinde)', code: 'step_up_required' } };
  const r = await call('POST', '/api/app/store/packages', { action: 'retire', id: 1, reason: 'Kaldır' }, h);
  refuse = null;
  assert.equal(r.status, 403);
  assert.match(r.json.error, /kimliğini yeniden doğrula/);
  assert.equal(r.json.details?.app_code, 'step_up_required');
});

test('var olan veritabanı: finans yöneticisi Coins Bank’ı görmeyi bir kez alır (023); yönetim ve para yetkisi hiçbir rolde hazır değil', () => {
  const { db } = setup();
  const permsOf = (key: string): string[] => JSON.parse(db.value<string>('SELECT permissions FROM roles WHERE key = ?', key) ?? '[]');
  for (const key of ['finance_manager', 'operations_manager', 'read_only', 'moderator']) {
    const p = permsOf(key);
    assert.equal(p.includes('app.store'), key === 'finance_manager', key);
    assert.ok(!p.includes('app.store_manage') && !p.includes('app.store_money'), key);
  }
  // A database made before 023: the role without the permission, the sessions without the column; then 023 twice.
  db.run('UPDATE roles SET permissions = ? WHERE key = ?', JSON.stringify(permsOf('finance_manager').filter((p) => p !== 'app.store')), 'finance_manager');
  db.run('ALTER TABLE sessions DROP COLUMN step_up_at');
  db.run("DELETE FROM schema_migrations WHERE name = '023_coins_bank.sql'");
  assert.deepEqual(db.migrate(), ['023_coins_bank.sql']);
  assert.deepEqual(db.migrate(), []);
  assert.equal(permsOf('finance_manager').filter((p) => p === 'app.store').length, 1);
  assert.ok(permsOf('finance_manager').includes('dashboard.view'), 'rolün öncekileri kalır');
  assert.ok(db.all("SELECT name FROM pragma_table_info('sessions')").some((c: any) => c.name === 'step_up_at'));
});

// --- The page --------------------------------------------------------------------------------------------------------
const realFetch = globalThis.fetch;
test('sayfa: özet uygulamadan gelir; mağaza kapalıysa nedeni, acil durdurma düğmesi ve gerçek/test ayrı', async () => {
  const asked: string[] = [];
  const zero = { sales: 0, grossKurus: 0, coins: 0, refunds: 0, refundedKurus: 0, chargebacks: 0, failed: 0, orders: 0, netKurus: 0 };
  const SUMMARY = {
    periods: {
      today: { real: { ...zero, sales: 2, grossKurus: 120_000, coins: 6000, netKurus: 120_000 }, test: zero },
      week: { real: { ...zero, sales: 5, netKurus: 290_000, refunds: 1 }, test: zero },
      month: { real: { ...zero, netKurus: 990_000, refundedKurus: 10_000, chargebacks: 1 }, test: { ...zero, sales: 7, grossKurus: 70_000 } },
    },
    series: [{ day: '2026-12-07', realKurus: 100_000, realSales: 1, testKurus: 0, testSales: 0 }],
    counts: { pending: 1, held: 2, openReviews: 1, pendingActions: 3, rejectedWebhooks24h: 0, webhookErrors: 0, riskyOrders7d: 4 },
    store: { open: false, reason: 'no_provider', providerName: 'mock', enabled: true, emergencyStop: false, v: 4 },
  };
  globalThis.fetch = (async (path: any) => {
    asked.push(String(path));
    return new Response(JSON.stringify(String(path).startsWith('/api/app/store/summary') ? SUMMARY : {}), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    const { AppCoinsBank } = await import('../web/pages/app-coins-bank.js' as string);
    const page = openPage(AppCoinsBank);
    const card = await page.find('durum kartı', (x) => x.type === 'section' && textOf(x).includes('Mağazanın durumu'));
    assert.match(textOf(card), /Kapalı/);
    assert.match(textOf(card), /Ödeme alabilecek sağlayıcı yok/);
    assert.ok(within(card).some((x) => x.type === 'button' && textOf(x) === 'Acil durdur'));
    const all = page.all().map(textOf).join(' ');
    for (const s of ['1.200,00 TL', '2.900,00 TL', '9.900,00 TL', 'İkinci onay bekleyen', '(oyun parası)']) assert.ok(all.includes(s), s);
    assert.ok(asked.includes('/api/app/store/summary'));
    // Every tab of the page is there.
    const tabs = page.all().filter((x) => x.props?.role === 'tab').map(textOf);
    assert.deepEqual(tabs, ['Özet', 'Siparişler', 'Onay bekleyenler', 'İncelemeler', 'Paketler', 'Ayarlar', 'Bağlantılar', 'Kayıtlar']);
    page.close();
  } finally {
    globalThis.fetch = realFetch;
  }
});
