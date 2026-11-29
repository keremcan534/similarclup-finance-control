// Rütbe ayrıcalıkları page (web/pages/app-ranks.js): editing the matrix, what changed, the warnings before a save, and
// the page's wiring (route, permission, menu). The app checks every save again (cix rank-privilege-rules.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { PERMISSIONS } from '../server/context.ts';

const m: any = await import(new URL('../web/rank-matrix.js', import.meta.url).href);

const t = (on: boolean, quota: number | null) => ({ on, quota });
const defs = [
  { key: 'RANK_BADGE', name: 'Rütbe rozeti', quotaType: 'none', linked: { perk: 'badge' } },
  { key: 'RANK_CHAT_BUBBLE', name: 'Özel mesaj balonu', quotaType: 'none', linked: null },
  { key: 'RANK_ROOM_TRANSLATION', name: 'Oda mesaj çevirisi', quotaType: 'daily', linked: null },
  { key: 'RANK_PREMIUM_EMOJI', name: 'Özel hareketli emojiler', quotaType: 'catalog', linked: null },
];
const doc = {
  privileges: {
    RANK_CHAT_BUBBLE: { enabled: true, tiers: [t(false, null), t(true, null), t(true, null), t(true, null), t(true, null)], params: {} },
    RANK_ROOM_TRANSLATION: { enabled: true, tiers: [t(false, 0), t(false, 0), t(true, 50), t(true, 150), t(true, 500)], params: {} },
    RANK_PREMIUM_EMOJI: { enabled: true, tiers: [t(true, 3), t(true, 6), t(true, 10), t(true, 15), t(true, null)], params: {} },
  },
};

test('matris düzenleme: kopya üstünde değişir, değişenler listelenir, anahtar sırası önemsiz', () => {
  const next = m.setTier(doc, 'RANK_ROOM_TRANSLATION', 2, { quota: 10 });
  assert.equal(doc.privileges.RANK_ROOM_TRANSLATION.tiers[2].quota, 50, 'asıl belge değişmez');
  assert.deepEqual(m.changedKeys(defs, doc, next), ['RANK_ROOM_TRANSLATION']);
  const off = m.setEnabled(next, 'RANK_CHAT_BUBBLE', false);
  assert.deepEqual(m.changedKeys(defs, doc, off), ['RANK_CHAT_BUBBLE', 'RANK_ROOM_TRANSLATION']);
  assert.equal(m.setParam(doc, 'RANK_CHAT_BUBBLE', 'x', 3).privileges.RANK_CHAT_BUBBLE.params.x, 3);
  const reordered = { privileges: { RANK_PREMIUM_EMOJI: doc.privileges.RANK_PREMIUM_EMOJI, RANK_ROOM_TRANSLATION: { params: {}, tiers: doc.privileges.RANK_ROOM_TRANSLATION.tiers, enabled: true }, RANK_CHAT_BUBBLE: doc.privileges.RANK_CHAT_BUBBLE } };
  assert.ok(m.sameDoc(doc, reordered));
});

test('kota yazımı: tam sayı; katalogda boş "tümü"; başka bir şey hatalı', () => {
  assert.equal(m.quotaOf('25', false), 25);
  assert.equal(m.quotaOf(' 7 ', false), 7);
  assert.equal(m.quotaOf('', true), null);
  assert.equal(m.quotaOf('', false), undefined);
  assert.equal(m.quotaOf('1,5', false), undefined);
  assert.equal(m.quotaOf('-3', false), undefined);
  assert.equal(m.quotaText(null), '');
  assert.equal(m.quotaText(15), '15');
});

test('kaydetmeden önce uyarılar: üst kademe alttakini içermiyor, kota azalıyor, açık kademe 0, ayrıcalık kapalı', () => {
  assert.deepEqual(m.warningsOf(defs, doc), []);
  let d = m.setTier(doc, 'RANK_CHAT_BUBBLE', 3, { on: false });
  d = m.setTier(d, 'RANK_ROOM_TRANSLATION', 4, { quota: 100 });
  d = m.setTier(d, 'RANK_PREMIUM_EMOJI', 3, { quota: null });
  d = m.setTier(d, 'RANK_PREMIUM_EMOJI', 4, { quota: 12 });
  assert.deepEqual(m.warningsOf(defs, d), [
    'Özel mesaj balonu: 4. kademede kapalı ama 2. kademede açık (üst rütbe alttakini içermiyor)',
    'Oda mesaj çevirisi: 5. kademenin kotası 4. kademeninkinden az',
    'Özel hareketli emojiler: 5. kademenin kotası 4. kademeninkinden az',
  ]);
  assert.deepEqual(m.warningsOf(defs, m.setEnabled(doc, 'RANK_ROOM_TRANSLATION', false)), ['Oda mesaj çevirisi: bütün kademelerde kapalı']);
  assert.deepEqual(m.warningsOf(defs, m.setTier(doc, 'RANK_ROOM_TRANSLATION', 3, { quota: 0 })), [
    'Oda mesaj çevirisi: 4. kademenin kotası 3. kademeninkinden az',
    'Oda mesaj çevirisi: 4. kademe açık ama kotası 0',
  ]);
});

test('sayfa: yetkisi, uygulama uçları ve menüsü', () => {
  assert.ok(PERMISSIONS['app.ranks']);
  const routes = APP_ROUTES.filter(([, p]) => p.startsWith('/api/admin/ranks/'));
  assert.equal(routes.length, 10);
  for (const [, , perm] of routes) assert.equal(perm, 'app.ranks');
  const lookup = APP_ROUTES.find(([mth, p]) => mth === 'GET' && p === '/api/admin/lookup')![2];
  assert.ok((lookup as string[]).includes('app.ranks'), 'ID ile kişi bulma');
  const nav = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  assert.match(nav, /\['app-ranks', 'Rütbe ayrıcalıkları', 'app\.ranks', AppRanks,/);
  const page = readFileSync(new URL('../web/pages/app-ranks.js', import.meta.url), 'utf8');
  for (const p of ['/api/app/ranks/privileges', '/api/app/ranks/privileges/save', '/api/app/ranks/privileges/reset', '/api/app/ranks/privileges/versions', '/api/app/ranks/user?id=', '/api/app/ranks/', '/api/app/ranks/welcome/remove', '/api/app/ranks/items', '/api/app/ranks/items/save']) assert.ok(page.includes(p), p);
  assert.doesNotMatch(page, /\$\{[^}]*\.id\}<\/small>/, 'kişi uuid ile değil ID ile gösterilir');
});
