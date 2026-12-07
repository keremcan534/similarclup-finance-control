// Yayıncı cezaları (owners, 5 Dec 2026): Ajans merkezi › Yayıncı cezaları (web/pages/app-agencies.js, the app's
// streamer-penalty.mjs), and Transferler's Tümü and the centre's own moves. The real page, run without a browser
// (page-render.ts), with the app's answers stood in for the panel's /api/app calls.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf, type Drawn } from './page-render.ts';

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const calls: { method: string; path: string; body?: any }[] = [];
const STAR = '22222222-2222-4222-8222-222222222222';
const TYPES = [
  { id: 1, name: 'Başka hesapla başka ajansa geçme', diamonds: 20_000, active: true, sort: 1 },
  { id: 6, name: 'Diğer', diamonds: 0, active: true, sort: 6 },
  { id: 7, name: 'Eski kural', diamonds: 0, active: false, sort: 7 },
];
const FINES = [
  { id: 9, streamerId: STAR, streamerName: 'Gül', streamerNo: '100000000042', streamerDebt: 1_500, agencyName: 'Gece Ajansı', typeName: TYPES[0].name, diamonds: 20_000, taken: 18_500, reason: 'İki ajans kanıt gönderdi', by: 'Merkez', at: '2026-12-05T09:00:00.000Z', cancelledAt: null, cancelReason: null },
  { id: 8, streamerId: STAR, streamerName: 'Gül', streamerNo: '100000000042', streamerDebt: 1_500, agencyName: null, typeName: 'Diğer', diamonds: 300, taken: 300, reason: 'Yanlış kesildi', by: 'Merkez', at: '2026-12-04T09:00:00.000Z', cancelledAt: '2026-12-04T10:00:00.000Z', cancelReason: 'İtiraz haklı' },
];
const MOVES = [{ id: 3, kind: 'assign', at: '2026-12-05T08:00:00.000Z', streamerName: 'Lale', streamerNo: '100000000077', from: { id: 'x', name: 'Eski Ajans' }, to: { id: 'y', name: 'Yeni Ajans' }, reason: 'Sözleşme imzalandı', by: 'Merkez' }];
const answer = (path: string, method: string): unknown => {
  if (path.startsWith('/api/app/agency/settings')) return { values: {}, defaults: {}, history: [] };
  if (path.startsWith('/api/app/agency/streamer-penalty-types') && method === 'GET') return { types: TYPES };
  if (path.startsWith('/api/app/agency/streamer-penalties')) return { penalties: FINES };
  if (path === '/api/app/agency/streamer-penalty/cancel') return { penalty: { ...FINES[0], cancelledAt: '2026-12-05T12:00:00.000Z' }, replay: false };
  if (path === '/api/app/agency/streamer-penalty') return { penalty: FINES[0], taken: 18_500, debt: 1_500, replay: false };
  if (path.startsWith('/api/app/lookup')) return { user: { id: STAR, name: 'Gül', publicNo: '100000000042' } };
  if (path.startsWith('/api/app/agency/transfers')) return { transfers: [] };
  if (path.startsWith('/api/app/agency/moves')) return { moves: MOVES };
  return {};
};
globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
  const method = o.method ?? 'GET';
  calls.push({ method, path: String(path), body: o.body ? JSON.parse(String(o.body)) : undefined });
  return new Response(JSON.stringify(answer(String(path), method)), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, location: { hash: '' }, confirm: () => true });
const lib: any = await import('../web/lib.js' as string);
lib.App.value = { meta: { reporting_currency: 'TRY' }, can: () => true, user: { scope: 'platform' } };

const button = (label: string) => (x: Drawn) => x.type === 'button' && textOf(x) === label;
const field = (page: ReturnType<typeof openPage>, name: string) => {
  const el = page.all().find((x) => ['input', 'textarea', 'select'].includes(String(x.type)) && x.props.id === `f_${name}`);
  assert.ok(el, `alan yok: ${name}`);
  return el;
};
const type = (page: ReturnType<typeof openPage>, name: string, value: string) => {
  const el = field(page, name);
  (el.props.onInput ?? el.props.onChange)({ target: { value } });
};
const sentTo = async (path: string) => {
  for (let i = 0; i < 200 && !calls.some((c) => c.path === path); i++) await new Promise((r) => setTimeout(r, 5));
  return calls.find((c) => c.path === path)!;
};

test('Yayıncı cezaları: liste, borç, türler; ceza ID ile, boş tutar türün tutarı; iptal gerekçeyle', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  const page = openPage(AppAgencies);
  (await page.find('sekme', button('Yayıncı cezaları'))).props.onClick();
  const list = await page.find('ceza tablosu', (x) => x.type === 'table' && textOf(x).includes('İki ajans kanıt gönderdi'));
  for (const s of ['Gül', '100000000042', 'Gece Ajansı', '1.500 elmas', 'hemen alınan 18.500', 'İptal edildi', 'İtiraz haklı', 'Geçerli']) assert.ok(textOf(list).includes(s), s);
  const kinds = await page.find('tür tablosu', (x) => x.type === 'table' && textOf(x).includes('Her seferinde yazılır'));
  assert.ok(textOf(kinds).includes('20.000 elmas'));

  (await page.find('Yayıncıya ceza kes', button('Yayıncıya ceza kes'))).props.onClick();
  const sel = await page.find('tür seçimi', (x) => x.type === 'select' && x.props.id === 'f_typeId');
  assert.ok(textOf(sel).includes('Başka hesapla başka ajansa geçme (20.000 elmas)'));
  assert.ok(!textOf(sel).includes('Eski kural'), 'kapalı tür seçilemez');
  type(page, 'streamer', '100000000042');
  type(page, 'reason', 'İki ajans kanıt gönderdi');
  await page.all().find((x) => x.type === 'form')!.props.onSubmit({ preventDefault() {} });
  const sent = await sentTo('/api/app/agency/streamer-penalty');
  const { ref, ...body } = sent.body;
  assert.deepEqual(body, { streamer: STAR, typeId: 1, diamonds: 20_000, reason: 'İki ajans kanıt gönderdi' });
  assert.match(ref, /^fc-/);

  // Only the standing fine can be cancelled.
  const cancels = page.all().filter(button('İptal et'));
  assert.equal(cancels.length, 1);
  cancels[0].props.onClick();
  await page.find('iptal formu', (x) => x.type === 'textarea' && x.props.id === 'f_reason');
  type(page, 'reason', 'İtiraz kabul edildi');
  await page.all().find((x) => x.type === 'form')!.props.onSubmit({ preventDefault() {} });
  assert.deepEqual((await sentTo('/api/app/agency/streamer-penalty/cancel')).body, { id: 9, reason: 'İtiraz kabul edildi' });
  page.close();
});

test('Transferler: Tümü ile açılır; merkezin taşıdığı yayıncılar ayrı listede', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  const page = openPage(AppAgencies);
  (await page.find('sekme', button('Transferler'))).props.onClick();
  const moves = await page.find('taşımalar', (x) => x.type === 'table' && textOf(x).includes('Sözleşme imzalandı'));
  for (const s of ['Lale', '100000000077', 'Eski Ajans → Yeni Ajans', 'Merkez transferi']) assert.ok(textOf(moves).includes(s), s);
  assert.ok(calls.some((c) => c.path === '/api/app/agency/transfers?status=all'), 'Tümü ile açılır');
  page.close();
});

test('uç listesi: ceza ve türler defter yetkisiyle, listeler ajans ya da defter yetkisiyle, taşımalar ajans yetkisiyle', () => {
  const perm = (m: string, p: string) => APP_ROUTES.find(([x, y]) => x === m && y === p)?.[2];
  for (const p of ['/api/admin/agency/streamer-penalty', '/api/admin/agency/streamer-penalty/cancel', '/api/admin/agency/streamer-penalty-types']) assert.equal(perm('POST', p), 'app.agency_ledger', p);
  for (const p of ['/api/admin/agency/streamer-penalties', '/api/admin/agency/streamer-penalty-types']) assert.deepEqual(perm('GET', p), ['app.agencies', 'app.agency_ledger'], p);
  assert.equal(perm('GET', '/api/admin/agency/moves'), 'app.agencies');
});
