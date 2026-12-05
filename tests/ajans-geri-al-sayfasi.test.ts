// Ajans merkezi › Ajanslar › ajans › Yayıncıyı geri al (web/pages/app-agencies.js, the app's agency-admin.mjs reclaim,
// owners 5 Dec 2026), and Defter ve kurallar › Eski ajansına geri alınan yayıncılar. The real page, run without a
// browser (page-render.ts), with the app's answers stood in for the panel's /api/app calls.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf, type Drawn } from './page-render.ts';

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const calls: { method: string; path: string; body?: any }[] = [];
const OLD = { id: '11111111-1111-4111-8111-111111111111', name: 'Eski Ajans', code: 'ESK1', status: 'approved', level: 1, parentId: null, rate: 0.3, streamers: 4, volume30: 0, orgVolume30: 0, earned30: 0 };
const STREAMER = '22222222-2222-4222-8222-222222222222';
const ROW = { id: 1, streamer: STREAMER, streamerName: 'Yayıncı Deniz', streamerNo: '104829301457', fromName: 'Yeni Ajans', toName: 'Eski Ajans', since: '2026-11-30T21:00:00.000Z', moved: 3, diamonds: 15_000, fromAmount: '4500', toAmount: '4500', reason: 'İki ajans kanıt gönderdi', at: '2026-12-05T10:00:00.000Z' };
const answer = (path: string, method: string): unknown => {
  if (path.startsWith('/api/app/agency/tree')) return { nodes: [OLD], poolCap: 0.4, topRate: 0.3 };
  if (path.startsWith('/api/app/agency/settings')) return { values: {}, defaults: {}, history: [] };
  if (path.startsWith('/api/app/agency/reclaims')) return { reclaims: [ROW] };
  if (path.startsWith('/api/app/agency/simulate')) return { shares: [], totalRate: 0.3, pool: 0, platformKeeps: 0 };
  if (path.startsWith('/api/app/lookup')) return { user: { id: STREAMER, name: 'Yayıncı Deniz', publicNo: '104829301457' } };
  if (path === '/api/app/agency/reclaim' && method === 'POST') return { id: 1, moved: 3, diamonds: 15_000, fromAmount: '4500', toAmount: '4500' };
  return {};
};
globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
  const method = o.method ?? 'GET';
  calls.push({ method, path: String(path), body: o.body ? JSON.parse(String(o.body)) : undefined });
  return new Response(JSON.stringify(answer(String(path), method)), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, location: { hash: '' } });
const lib: any = await import('../web/lib.js' as string);
lib.App.value = { meta: { reporting_currency: 'TRY' }, can: () => true, user: { scope: 'platform' } };

const button = (label: string) => (x: Drawn) => x.type === 'button' && textOf(x) === label;
/** Types into the open form's field `name` (Field: id f_<name>). */
const type = (page: ReturnType<typeof openPage>, name: string, value: string) => {
  const el = page.all().find((x) => (x.type === 'input' || x.type === 'textarea') && x.props.id === `f_${name}`);
  assert.ok(el, `alan yok: ${name}`);
  el.props.onInput({ target: { value } });
};

test('Yayıncıyı geri al: yayıncının ID’si, gün ve kanıtla uygulamaya gider; ajans tablosu ve kayıt listesi', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  const page = openPage(AppAgencies);
  (await page.find('Ajanslar sekmesi', button('Ajanslar'))).props.onClick();
  (await page.find('ajans satırı', (x) => x.type === 'tr' && !!x.props.onClick && textOf(x).includes('Eski Ajans'))).props.onClick();
  (await page.find('Yayıncıyı geri al', button('Yayıncıyı geri al'))).props.onClick();
  const text = await page.find('açıklama', (x) => x.type === 'p' && textOf(x).startsWith('Başka bir hesapla'));
  assert.match(textOf(text), /yeni ajansın ondan aldığı komisyon \(asistan ve BD payıyla\) geri alınır/);
  assert.match(textOf(text), /Yayıncının kendi elması değişmez/);
  // The day starts at this week's Monday (Türkiye).
  const since = page.all().find((x) => x.type === 'input' && x.props.id === 'f_since')!;
  assert.match(since.props.value, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(`${since.props.value}T12:00:00Z`).getUTCDay(), 1);
  type(page, 'streamer', '104829301457');
  type(page, 'since', '2026-12-01');
  type(page, 'reason', 'İki ajans ekran görüntüsü gönderdi');
  const form = page.all().find((x) => x.type === 'form')!;
  await form.props.onSubmit({ preventDefault() {} });
  for (let i = 0; i < 200 && !calls.some((c) => c.path === '/api/app/agency/reclaim'); i++) await new Promise((r) => setTimeout(r, 5));
  const sent = calls.find((c) => c.path === '/api/app/agency/reclaim')!;
  assert.equal(sent.method, 'POST');
  const { ref, ...body } = sent.body;
  assert.deepEqual(body, { streamer: STREAMER, agencyId: OLD.id, since: '2026-12-01T00:00:00+03:00', reason: 'İki ajans ekran görüntüsü gönderdi' });
  assert.match(ref, /^fc-/);
  page.close();

  // The list on Defter ve kurallar.
  const ledger = openPage(AppAgencies);
  (await ledger.find('Defter sekmesi', button('Defter ve kurallar'))).props.onClick();
  const table = await ledger.find('geri alma tablosu', (x) => x.type === 'table' && textOf(x).includes('Yayıncı Deniz'));
  for (const s of ['ID 104829301457', 'Yeni Ajans → Eski Ajans', '3 · 15.000 elmas', '4.500 → 4.500', 'İki ajans kanıt gönderdi']) assert.ok(textOf(table).includes(s), s);
  ledger.close();
});

test('uç listesi: geri alma defter yetkisiyle, kayıtları ajans ya da defter yetkisiyle', () => {
  assert.equal(APP_ROUTES.find(([m, p]) => m === 'POST' && p === '/api/admin/agency/reclaim')?.[2], 'app.agency_ledger');
  assert.deepEqual(APP_ROUTES.find(([m, p]) => m === 'GET' && p === '/api/admin/agency/reclaims')?.[2], ['app.agencies', 'app.agency_ledger']);
});
