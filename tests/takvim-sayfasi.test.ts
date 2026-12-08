// Takvim ve Özel Günler (owners' Burç Sezonları and Özel Günler specs, 6–7 Dec 2026): Hediye ve mağaza › Takvim
// (web/pages/app-calendar.js, the app's calendar.mjs). The pure helpers (web/calendar-view.js), then the real page run
// without a browser (page-render.ts), with the app's answers stood in for the panel's /api/app calls.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf, type Drawn } from './page-render.ts';

const view: any = await import('../web/calendar-view.js' as string);

test('takvim yardımcıları: gün, aralık, kural, toplu tarih', () => {
  // Turkey's day: 21:00 UTC is the next day there; the end is exclusive.
  assert.equal(view.trDay('2026-12-21T21:00:00.000Z'), '2026-12-22');
  assert.equal(view.spanText('2026-11-21T21:00:00.000Z', '2026-12-21T21:00:00.000Z'), '22 Kas – 21 Ara');
  assert.equal(view.spanText('2026-10-28T21:00:00.000Z', '2026-10-29T21:00:00.000Z', true), '29 Eki 2026');
  assert.equal(view.ruleText('fixed', { month: 10, day: 29, days: 1 }), 'Her yıl 29 Ekim');
  assert.equal(view.ruleText('nth', { month: 5, weekday: 0, nth: 2 }), 'Her yıl Mayıs ayının 2. pazar günü');
  assert.equal(view.ruleText('range', { from: { month: 12, day: 22 }, to: { month: 1, day: 19 } }), 'Her yıl 22 Aralık – 19 Ocak');
  assert.equal(view.symbolOf('burc-yay'), '♐');
  assert.equal(view.symbolOf('yilbasi'), '');
  const ok = view.parseDateRows('# başlık\nramazan-bayrami;2027;2027-03-09;3;Diyanet dinî günler tablosu\n\nkadir\t2027\t2027-03-04\t\tDiyanet', true);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.rows, [
    { event: 'ramazan-bayrami', year: 2027, startsOn: '2027-03-09', days: 3, source: 'Diyanet dinî günler tablosu', verified: true },
    { event: 'kadir', year: 2027, startsOn: '2027-03-04', source: 'Diyanet', verified: true },
  ]);
  const bad = view.parseDateRows('x;1999;2027-03-09;;Diyanet\ny;2027;9.3.2027;;Diyanet\nz;2027;2027-03-09;99;Diyanet\nw;2027;2027-03-09;1;', false);
  assert.deepEqual(bad.rows, []);
  assert.deepEqual(bad.errors.map((e: string) => e.split(':')[0]), ['1. satır', '2. satır', '3. satır', '4. satır']);
});

test('takvim uçları takvim yetkisiyle', () => {
  const mine = APP_ROUTES.filter(([, p]) => p.startsWith('/api/admin/calendar'));
  assert.equal(mine.length, 6);
  assert.ok(mine.every(([, , perm]) => perm === 'app.calendar'));
});

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const calls: { method: string; path: string; body?: any }[] = [];
const occ = (a: string, b: string) => ({ year: 2026, realStart: a, realEnd: b, startsAt: a, endsAt: b, saleStartsAt: a, saleEndsAt: b, announceAt: a });
const ev = (x: any) => ({ key: null, locked: false, description: '', before: 0, after: 0, saleBefore: null, saleAfter: null, announceDays: 0, notify: true, priority: 0, dates: [], items: [], problems: [], ...x });
const VIEW = {
  now: '2026-12-07T09:00:00.000Z',
  events: [
    ev({ id: '1', key: 'burc-yay', locked: true, category: 'burc', name: 'Yay', model: 'range', rule: { from: { month: 11, day: 22 }, to: { month: 12, day: 21 } }, profile: 'celebration', status: 'ready', state: 'active', occurrence: occ('2026-11-21T21:00:00.000Z', '2026-12-21T21:00:00.000Z'), items: [{ kind: 'gift', id: 'g6', name: 'Yay Oku' }] }),
    ev({ id: '2', key: 'ramazan-bayrami', category: 'dini', name: 'Ramazan Bayramı', model: 'yearly', rule: { days: 3 }, profile: 'religious', notify: false, status: 'draft', state: 'nodate', occurrence: null, problems: ['İçerik bağlanmadı', 'Önümüzdeki doğrulanmış tarihi yok'] }),
    ev({ id: '3', key: '10-kasim', category: 'anma', name: '10 Kasım', model: 'fixed', rule: { month: 11, day: 10, days: 1 }, profile: 'commemoration', notify: false, status: 'draft', state: 'draft', occurrence: occ('2027-11-09T21:00:00.000Z', '2027-11-10T21:00:00.000Z') }),
  ],
  categories: { burc: { label: 'Burç sezonu', profile: 'celebration' }, dini: { label: 'Dinî gün', profile: 'religious' }, anma: { label: 'Anma günü', profile: 'commemoration' }, similar: { label: 'SimilarClub etkinliği', profile: 'community' } },
  profiles: { celebration: { label: 'Kutlama', gifts: true, notify: true }, religious: { label: 'Dinî', gifts: true, notify: false }, commemoration: { label: 'Anma', gifts: false, notify: false }, community: { label: 'Topluluk', gifts: true, notify: true } },
  models: {},
  statuses: {},
  zodiac: [{ key: 'yay', name: 'Yay', symbol: '♐', now: true }],
  choices: {
    gifts: [{ id: 'g6', name: 'Yay Oku', emoji: '🏹', price: 500, cat: 'popular', enabled: true, icon: null }, { id: 'g7', name: 'Yıldız', emoji: '⭐', price: 100, cat: 'popular', enabled: true, icon: null }],
    shop: [{ id: 'fr-ay', kind: 'frame', name: 'Ay Çerçeve', price: 900, days: 7, enabled: true, pic: null }],
  },
};
globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
  calls.push({ method: o.method ?? 'GET', path: String(path), body: o.body ? JSON.parse(String(o.body)) : undefined });
  const p = String(path);
  const body = p === '/api/app/calendar' && (o.method ?? 'GET') === 'GET' ? VIEW : p === '/api/app/calendar/dates' ? { events: [VIEW.events[1]] } : { ok: true, event: VIEW.events[0] };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, location: { hash: '' }, confirm: () => true });
const lib: any = await import('../web/lib.js' as string);
lib.App.value = { meta: { reporting_currency: 'TRY' }, can: () => true, user: { scope: 'platform' } };

const button = (label: string) => (x: Drawn) => x.type === 'button' && textOf(x).trim() === label;
const sentTo = async (path: string) => {
  for (let i = 0; i < 200 && !calls.some((c) => c.path === path); i++) await new Promise((r) => setTimeout(r, 5));
  return calls.find((c) => c.path === path)!;
};

test('Takvim sayfası: liste, ürün bağlama, toplu tarih', async () => {
  const { AppCalendar } = await import('../web/pages/app-calendar.js' as string);
  const page = openPage(AppCalendar);
  const list = await page.find('etkinlik tablosu', (x) => x.type === 'table' && textOf(x).includes('Ramazan Bayramı'));
  for (const s of ['♐ Yay', 'Yayında', 'Tarih yok', 'Önümüzdeki doğrulanmış tarihi yok', 'Anma günü']) assert.ok(textOf(list).includes(s), s);
  assert.ok(textOf(page.all()[0]).includes('♐ Yay'), 'şu anki burç');

  // The anma day's editor: no gifts in its picker (only the frame), and no gift kind to filter by.
  page.all().find((x) => x.type === 'tr' && textOf(x).includes('10 Kasım'))!.props.onClick();
  await page.find('editör', (x) => x.type === 'h3' && textOf(x).startsWith('Bağlı ürünler'));
  const picker = page.all().filter((x) => x.type === 'li' && textOf(x).includes('Ekle'));
  assert.deepEqual(picker.map((x) => textOf(x).includes('Ay Çerçeve')), [true]);
  const add = page.all().filter(button('Ekle'));
  add[0].props.onClick();
  page.all().find(button('Ürünleri kaydet'))!.props.onClick();
  assert.deepEqual((await sentTo('/api/app/calendar/items')).body, { id: '3', items: [{ kind: 'shop', id: 'fr-ay' }] });
  page.close();

  // Yıllık tarihler: pasted rows go as they are.
  const p2 = openPage(AppCalendar);
  (await p2.find('sekme', (x) => x.type === 'button' && x.props.role === 'tab' && textOf(x).includes('Yıllık tarihler'))).props.onClick();
  const area = await p2.find('satırlar', (x) => x.type === 'textarea');
  area.props.onInput({ target: { value: 'ramazan-bayrami;2027;2027-03-09;3;Diyanet dinî günler tablosu' } });
  (await p2.find('kaydet', (x) => x.type === 'button' && textOf(x).includes('tarihi kaydet'))).props.onClick();
  assert.deepEqual((await sentTo('/api/app/calendar/dates')).body, { rows: [{ event: 'ramazan-bayrami', year: 2027, startsOn: '2027-03-09', days: 3, source: 'Diyanet dinî günler tablosu', verified: true }] });
  p2.close();
});

test('sezonluk yardımcıları: listelerden ayırma, gruplar, durum', async () => {
  const s: any = await import('../web/season-view.js' as string);
  const koc = { key: 'burc-koc', name: 'Koç Burcu' };
  const state = { data: { gifts: [{ id: 'a1' }, { id: 'a68', season: koc }] }, reload() {} };
  const out = s.withoutSeason(state, 'gifts');
  assert.deepEqual([out.data.gifts.map((g: any) => g.id), out.data.seasonal, typeof out.reload], [['a1'], 1, 'function']);
  assert.equal(s.withoutSeason({ data: { gifts: [{ id: 'a1' }] } }, 'gifts').data.seasonal, undefined);
  assert.equal(s.withoutSeason(null, 'gifts'), null);
  const boga = { key: 'burc-boga', name: 'Boğa Burcu' };
  const groups = s.groupsOf(
    [{ id: 'a69', season: boga }, { id: 'a68', season: koc }, { id: 'a1' }],
    [{ id: 'sb126', kind: 'bubble', season: koc }, { id: 'sf125', kind: 'frame', season: koc }],
    [{ id: '1', key: 'burc-koc' }, { id: '2', key: 'burc-boga' }],
  );
  assert.deepEqual(groups.map((g: any) => [g.season.key, g.items.map((x: any) => x.id)]), [['burc-koc', ['a68', 'sf125', 'sb126']], ['burc-boga', ['a69']]]);
  assert.deepEqual([s.stateOf({ enabled: false, soon: true }), s.stateOf({ enabled: true, soon: true }), s.stateOf({ enabled: true, soon: false })], ['off', 'soon', 'on']);
  assert.deepEqual([s.bodyOf('off'), s.bodyOf('soon'), s.bodyOf('on')], [{ enabled: false }, { enabled: true, soon: true }, { enabled: true, soon: false }]);
});

test('Sezonluk sayfası: sezonlar, fiyat, durum', async () => {
  const koc = { key: 'burc-koc', name: 'Koç Burcu' };
  const GIFTS = { gifts: [{ id: 'a68', name: 'Ateş Koçu', emoji: '♈', price: 999, enabled: false, soon: false, icon: '/api/app/media/f/gifticon/u1/koc.png', season: koc }, { id: 'a1', name: 'Gül', price: 10, enabled: true }] };
  const SHOP = { items: [{ id: 'sf125', kind: 'frame', name: 'Koç Çerçevesi', price: 299, days: 30, enabled: false, soon: false, art: { url: '/api/app/media/f/shopframe/u1/koc.png' }, season: koc }] };
  const prev = globalThis.fetch;
  globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
    calls.push({ method: o.method ?? 'GET', path: String(path), body: o.body ? JSON.parse(String(o.body)) : undefined });
    const p = String(path);
    const body = p === '/api/app/gifts' ? GIFTS : p === '/api/app/shop' ? SHOP : p === '/api/app/calendar' ? VIEW : { ok: true };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const { AppSeason } = await import('../web/pages/app-season.js' as string);
  const page = openPage(AppSeason);
  const card = await page.find('Koç kartı', (x) => x.type === 'section' && textOf(x).includes('Ateş Koçu'));
  for (const t of ['Koç Burcu', 'Ateş Koçu', 'Koç Çerçevesi', 'Çerçeve · 30 gün']) assert.ok(textOf(card).includes(t), t);
  assert.ok(!textOf(page.all()[0]).includes('Gül'), 'sezonluk olmayan burada yok');
  // The gift to Yakında, then its price.
  page.all().find((x) => x.type === 'button' && x.props.role === 'radio' && textOf(x) === 'Yakında' && !x.props.disabled)!.props.onClick();
  const sent = await sentTo('/api/app/gifts/update');
  assert.deepEqual(sent.body, { id: 'a68', enabled: true, soon: true });
  page.all().find((x) => x.type === 'input' && x.props['aria-label'] === 'Ateş Koçu fiyatı')!.props.onInput({ target: { value: '1499' } });
  page.all().find(button('Kaydet'))!.props.onClick();
  for (let i = 0; i < 200 && !calls.some((c) => c.path === '/api/app/gifts/update' && c.body.price); i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(calls.find((c) => c.path === '/api/app/gifts/update' && c.body.price)!.body, { id: 'a68', price: 1499 });
  page.close();
  globalThis.fetch = prev;
});
