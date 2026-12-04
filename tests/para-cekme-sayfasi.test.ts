// Uygulama › Para çekme (web/pages/app-finance.js, the app's withdraw.mjs, Dec 2026): the cards from the app's summary
// (Bekleyen, Ödemede, Bu ay ödenen, Reddedilen) with a period, Daha fazla past the first page, Ödendi sent with the rate
// fixed when the request was started, and the two-person rule (the starter gets no Ödendi). The real page, run without
// a browser (page-render.ts), with the app's answers stood in for the panel's /api/app calls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf } from './page-render.ts';

const realFetch = globalThis.fetch;
const realConfirm = (globalThis as any).confirm;
const calls: { method: string; path: string; body?: any }[] = [];
const bucket = (count: number, diamonds: number, usd: number, tl: number) => ({ count, diamonds, usd, tl });
const SUMMARY = {
  from: '2026-12-01',
  to: '2026-12-04',
  payUsdTry: 50,
  playMoney: false,
  twoPerson: true,
  real: { pending: bucket(2, 30_000, 30, 1500), processing: bucket(1, 100_000, 100, 4900), requested: bucket(9, 1, 1, 1), paid: bucket(4, 400_000, 400, 19_600), rejected: bucket(3, 50_000, 50, 2500), cancelled: bucket(1, 10_000, 10, 500) },
  play: { pending: bucket(0, 0, 0, 0), processing: bucket(0, 0, 0, 0), requested: bucket(0, 0, 0, 0), paid: bucket(0, 0, 0, 0), rejected: bucket(0, 0, 0, 0), cancelled: bucket(0, 0, 0, 0) },
};
const row = (id: number, extra: Record<string, unknown>) => ({
  id,
  diamonds: 100_000,
  usd: 100,
  payUsdTry: null,
  payTl: null,
  method: 'iban',
  holder: 'Ada Yılmaz',
  account: 'DE89 3704 0044 0532 0130 00',
  status: 'pending',
  statusLabel: 'Beklemede',
  processing: true,
  createdAt: '2026-12-03T10:00:00.000Z',
  user: { id: `u${id}`, name: `Yayıncı ${id}`, phone: null, publicNo: '100000000001' },
  startable: false,
  payable: false,
  otherStaff: false,
  sameIban: [],
  sameNetwork: [],
  ...extra,
});
// The first page: one I started (the two-person rule: no Ödendi for me); the next page: one another staffer started.
const PAGE1 = { playMoney: false, payUsdTry: 50, twoPerson: true, total: 2, nextCursor: 11, rows: [row(11, { otherStaff: true, lockedUsdTry: 49, tlNow: 4900 })] };
const PAGE2 = { playMoney: false, payUsdTry: 50, twoPerson: true, total: 2, nextCursor: null, rows: [row(12, { payable: true, lockedUsdTry: 49, tlNow: 4900 })] };

// What the app answers to the summary; an older app server answers 403 (the route isn't in its PANEL_ROUTES).
let summary: () => Response;
const jsonOf = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const summaryCalls = () => calls.filter((c) => c.path.startsWith('/api/app/withdrawals/summary')).length;
// Waits for `cond`, drawing the page each time (page-render.ts runs effects only when the page is drawn).
const until = async (cond: () => boolean) => {
  for (let i = 0; i < 200 && !cond(); i++) {
    page.all();
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.ok(cond());
};

let web: any;
let page: ReturnType<typeof openPage>;
before(async () => {
  globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
    const method = o.method ?? 'GET';
    calls.push({ method, path, ...(o.body ? { body: JSON.parse(String(o.body)) } : {}) });
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
    if (path.startsWith('/api/app/withdrawals/summary')) return summary();
    if (path.startsWith('/api/app/withdrawals?') && path.includes('cursor=11')) return json(PAGE2);
    if (path.startsWith('/api/app/withdrawals?')) return json(PAGE1);
    if (path === '/api/app/withdrawals/decide') return json({ withdrawal: { id: 12, status: 'paid' } });
    return new Response(JSON.stringify({ error: 'Bulunamadı' }), { status: 404 });
  }) as typeof fetch;
  Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, confirm: () => true });
  const load = (file: string) => import(new URL(`../web/${file}`, import.meta.url).href);
  (await load('lib.js')).App.value = { meta: { app_link: true }, can: () => true };
  web = await load('pages/app-finance.js');
});
afterEach(() => {
  page?.close();
  summary = () => jsonOf(SUMMARY);
});
summary = () => jsonOf(SUMMARY);
after(() => {
  globalThis.fetch = realFetch;
  (globalThis as any).confirm = realConfirm;
});

test('para çekme: özet kartları uygulamanın özetinden, dönem seçilince yeniden okunur', async () => {
  page = openPage(web.AppWithdrawals);
  const card = (label: string) => page.find(label, (x) => x.type === 'button' && /\bkpi\b/.test(x.props.class ?? '') && textOf(x).startsWith(label));
  assert.match(textOf(await card('Bekleyen')), /2 talep/);
  assert.match(textOf(await card('Ödemede')), /1 talep.*4\.900,00 TL gönderilecek/);
  assert.match(textOf(await card('Bu ay ödenen')), /19\.600,00 TL.*4 talep/);
  assert.match(textOf(await card('Reddedilen')), /3 talep/);
  const first = calls.find((c) => c.path.startsWith('/api/app/withdrawals/summary'))!;
  assert.match(first.path, /from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/, 'bu ay');
  // Another period: the summary is read for it, and the paid card says so.
  (await page.find('Geçen ay', (x) => x.type === 'button' && textOf(x) === 'Geçen ay')).props.onClick();
  await page.find('dönem', (x) => x.type === 'button' && textOf(x).startsWith('Dönemde ödenen'));
  assert.ok(calls.filter((c) => c.path.startsWith('/api/app/withdrawals/summary')).length >= 2);
});

test('para çekme: Daha fazla sonraki sayfayı ekler; Ödendi sabit kurla gider, başlatan Ödendi göremez', async () => {
  calls.length = 0;
  page = openPage(web.AppWithdrawals);
  await page.find('başkası', (x) => x.type === 'small' && textOf(x).includes('başka bir yetkili işaretlesin'));
  assert.ok(!page.all().some((x) => x.type === 'button' && x.props.class === 'btn primary' && textOf(x) === 'Ödendi'), 'başlatan için Ödendi yok');
  assert.ok(page.all().some((x) => x.type === 'p' && textOf(x).includes('1 / 2 talep')));
  (await page.find('Daha fazla', (x) => x.type === 'button' && textOf(x) === 'Daha fazla')).props.onClick();
  const pay = await page.find('Ödendi', (x) => x.type === 'button' && x.props.class === 'btn primary' && textOf(x) === 'Ödendi');
  assert.ok(calls.some((c) => c.path === '/api/app/withdrawals?status=pending&cursor=11'));
  assert.ok(!page.all().some((x) => x.type === 'button' && textOf(x) === 'Daha fazla'), 'son sayfa');
  await pay.props.onClick();
  for (let i = 0; i < 100 && !calls.some((c) => c.path === '/api/app/withdrawals/decide'); i++) await new Promise((r) => setTimeout(r, 5));
  const sent = calls.find((c) => c.path === '/api/app/withdrawals/decide')!;
  assert.deepEqual(sent.body, { id: 12, approve: true, note: '', payUsdTry: 49 }, 'listenin kuru (50) değil, sabitlenen kur');
});

test('para çekme: Ödendi sonrası kartlar da yeniden okunur (tabloyla aynı sayılar)', async () => {
  calls.length = 0;
  page = openPage(web.AppWithdrawals);
  await page.find('Bekleyen', (x) => x.type === 'button' && /\bkpi\b/.test(x.props.class ?? '') && textOf(x).startsWith('Bekleyen'));
  (await page.find('Daha fazla', (x) => x.type === 'button' && textOf(x) === 'Daha fazla')).props.onClick();
  const pay = await page.find('Ödendi', (x) => x.type === 'button' && x.props.class === 'btn primary' && textOf(x) === 'Ödendi');
  const before = summaryCalls();
  await pay.props.onClick();
  await until(() => calls.some((c) => c.path === '/api/app/withdrawals/decide'));
  await until(() => summaryCalls() > before);
});

test('para çekme: eski uygulama sunucusu özeti vermez (403): kart da hata da yok, tablo çalışır', async () => {
  calls.length = 0;
  summary = () => jsonOf({ error: 'Bu işlem finans panelinden yapılamaz' }, 403);
  page = openPage(web.AppWithdrawals);
  await page.find('tablo', (x) => x.type === 'p' && textOf(x).includes('1 / 2 talep'));
  await until(() => summaryCalls() > 0);
  await new Promise((r) => setTimeout(r, 20));
  page.all();
  assert.ok(!page.all().some((x) => textOf(x).includes('Özet okunamadı')), 'hata satırı yok');
  assert.ok(!page.all().some((x) => x.type === 'button' && /\bkpi\b/.test(x.props.class ?? '')), 'kart yok');
});

test('para çekme: başka bir hata yazılır', async () => {
  summary = () => jsonOf({ error: 'Sunucu hatası' }, 500);
  page = openPage(web.AppWithdrawals);
  await page.find('hata', (x) => x.type === 'p' && textOf(x).includes('Özet okunamadı'));
});

test('para çekme: test parası olan sunucuda kartların üstünde açık uyarı', async () => {
  summary = () => jsonOf({ ...SUMMARY, playMoney: true, play: { ...SUMMARY.play, pending: bucket(5, 50_000, 50, 2500), requested: bucket(7, 1, 1, 1) } });
  page = openPage(web.AppWithdrawals);
  const note = await page.find('test parası', (x) => x.type === 'p' && textOf(x).includes('Bu sunucuda test parası var'));
  assert.match(textOf(note), /ödenemez.*bekleyen 5, dönemde açılan 7/);
});

test('para çekme: özet rotası para çekme yetkisiyle uygulamaya gider', () => {
  assert.ok(APP_ROUTES.some(([m, p, perm]) => m === 'GET' && p === '/api/admin/withdrawals/summary' && perm === 'app.withdrawals'));
  const src = readFileSync(new URL('../web/pages/app-finance.js', import.meta.url), 'utf8');
  assert.match(src, /w\.lockedUsdTry \?\? list\.data\?\.payUsdTry/);
});
