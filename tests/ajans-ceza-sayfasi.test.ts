// Ajans cezaları (owners, 5 Dec 2026): Ajans merkezi › Ajanslar › ajans › Ceza kes, and Defter ve kurallar › Ceza türleri
// and Kesilen cezalar (web/pages/app-agencies.js, the app's agency-admin.mjs penalty). The real page, run without a
// browser (page-render.ts), with the app's answers stood in for the panel's /api/app calls.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf, type Drawn } from './page-render.ts';

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const calls: { method: string; path: string; body?: any }[] = [];
const A = { id: '11111111-1111-4111-8111-111111111111', name: 'Gece Ajansı', code: 'GC12', status: 'approved', level: 1, parentId: null, rate: 0.3, streamers: 4, volume30: 0, orgVolume30: 0, earned30: 0 };
const TYPES = [
  { id: 1, name: 'Yayıncı ayartma / başka ajanstan çekme', diamonds: 50_000, points: 20, active: true, sort: 1 },
  { id: 6, name: 'Diğer', diamonds: 0, points: 0, active: true, sort: 6 },
  { id: 7, name: 'Eski kural', diamonds: 0, points: 0, active: false, sort: 7 },
];
const PEN = [
  { id: 4, agencyId: A.id, agencyName: 'Gece Ajansı', agencyCode: 'GC12', typeName: 'Diğer', diamonds: 700, reason: 'Yanlış kesildi', by: 'Merkez', at: '2026-12-05T10:00:00.000Z', cancelledAt: '2026-12-05T11:00:00.000Z', cancelReason: 'İtiraz haklı' },
  { id: 3, agencyId: A.id, agencyName: 'Gece Ajansı', agencyCode: 'GC12', typeName: TYPES[0].name, diamonds: 50_000, reason: 'İki ajans kanıt gönderdi', by: 'Merkez', at: '2026-12-05T09:00:00.000Z', cancelledAt: null, cancelReason: null },
];
const answer = (path: string, method: string): unknown => {
  if (path.startsWith('/api/app/agency/tree')) return { nodes: [A], poolCap: 0.4, topRate: 0.3 };
  if (path.startsWith('/api/app/agency/settings')) return { values: {}, defaults: {}, history: [] };
  if (path.startsWith('/api/app/agency/penalty-types') && method === 'GET') return { types: TYPES };
  if (path.startsWith('/api/app/agency/penalty-types')) return { type: { id: 8, name: 'Yeni', diamonds: 1000, points: 5, active: true, sort: 4 } };
  if (path.startsWith('/api/app/agency/penalties')) return { penalties: PEN };
  if (path === '/api/app/agency/penalty/cancel') return { penalty: { ...PEN[1], cancelledAt: '2026-12-05T12:00:00.000Z' }, replay: false };
  if (path === '/api/app/agency/penalty') return { penalty: PEN[1], balance: -20_000, openPayout: true, replay: false };
  if (path.startsWith('/api/app/agency/reclaims')) return { reclaims: [] };
  if (path.startsWith('/api/app/agency/simulate')) return { shares: [], totalRate: 0.3, pool: 0, platformKeeps: 0 };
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

test('Ceza kes: açık türler, boş tutar türün tutarını alır, istek kimliğiyle gider', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  const page = openPage(AppAgencies);
  (await page.find('Ajanslar sekmesi', button('Ajanslar'))).props.onClick();
  (await page.find('ajans satırı', (x) => x.type === 'tr' && !!x.props.onClick && textOf(x).includes('Gece Ajansı'))).props.onClick();
  (await page.find('Ceza kes', button('Ceza kes'))).props.onClick();
  const sel = await page.find('tür seçimi', (x) => x.type === 'select' && x.props.id === 'f_typeId');
  const opts = textOf(sel);
  assert.ok(opts.includes('Yayıncı ayartma / başka ajanstan çekme (50.000 elmas)'));
  assert.ok(!opts.includes('Eski kural'), 'kapalı tür seçilemez');
  type(page, 'reason', 'İki ajans ekran görüntüsü gönderdi');
  const form = page.all().find((x) => x.type === 'form')!;
  await form.props.onSubmit({ preventDefault() {} });
  const sent = await sentTo('/api/app/agency/penalty');
  assert.equal(sent.method, 'POST');
  const { ref, ...body } = sent.body;
  assert.deepEqual(body, { agencyId: A.id, typeId: 1, diamonds: 50_000, reason: 'İki ajans ekran görüntüsü gönderdi' });
  assert.match(ref, /^fc-/);
  page.close();
});

test('Defter ve kurallar: ceza türleri ve kesilen cezalar; iptal gerekçeyle gider', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  const page = openPage(AppAgencies);
  (await page.find('Defter sekmesi', button('Defter ve kurallar'))).props.onClick();
  const kinds = await page.find('tür tablosu', (x) => x.type === 'table' && textOf(x).includes('Her seferinde yazılır'));
  for (const s of ['50.000 elmas', 'Kapalı', 'Eski kural']) assert.ok(textOf(kinds).includes(s), s);
  const fines = await page.find('ceza tablosu', (x) => x.type === 'table' && textOf(x).includes('İki ajans kanıt gönderdi'));
  for (const s of ['Gece Ajansı', 'GC12', 'İptal edildi', 'İtiraz haklı', 'Geçerli', '50.000']) assert.ok(textOf(fines).includes(s), s);
  // Only the standing fine can be cancelled.
  const cancels = page.all().filter(button('İptal et'));
  assert.equal(cancels.length, 1);
  cancels[0].props.onClick();
  await page.find('iptal formu', (x) => x.type === 'textarea' && x.props.id === 'f_reason');
  type(page, 'reason', 'İtiraz kabul edildi');
  await page.all().find((x) => x.type === 'form')!.props.onSubmit({ preventDefault() {} });
  assert.deepEqual((await sentTo('/api/app/agency/penalty/cancel')).body, { id: 3, reason: 'İtiraz kabul edildi' });
  page.close();
});

test('uç listesi: ceza ve türler defter yetkisiyle, listeler ajans ya da defter yetkisiyle', () => {
  const perm = (m: string, p: string) => APP_ROUTES.find(([x, y]) => x === m && y === p)?.[2];
  for (const p of ['/api/admin/agency/penalty', '/api/admin/agency/penalty/cancel', '/api/admin/agency/penalty-types']) assert.equal(perm('POST', p), 'app.agency_ledger', p);
  for (const p of ['/api/admin/agency/penalties', '/api/admin/agency/penalty-types']) assert.deepEqual(perm('GET', p), ['app.agencies', 'app.agency_ledger'], p);
});
