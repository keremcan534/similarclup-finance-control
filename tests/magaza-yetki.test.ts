// Mağaza in parts (owners, 7 Dec 2026): a panel user may only look (and play the videos), or change prices, or put
// items on sale; the full app.shop does everything. server/app-admin.ts holds each part to its fields; web/shop-quick.js
// is the small dialog those users get.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { APP_ROUTES, SHOP_SEE, shopFieldsAllowed } from '../server/app-admin.ts';
import { PERMISSIONS } from '../server/context.ts';
import './page-render.ts';

const ctxOf = (...perms: string[]) => ({ user: { permissions: new Set(perms) } }) as any;
const quick: any = await import('../web/shop-quick.js' as string);

test('mağaza yetkileri: görme, fiyat ve satış ayrı; adları kullanıcı yetkilerinde', () => {
  for (const p of ['app.shop_view', 'app.shop_price', 'app.shop_publish']) assert.ok((PERMISSIONS as any)[p], p);
  assert.match((PERMISSIONS as any)['app.shop_view'], /oynatma ve önizleme/);
  const perm = (m: string, p: string) => APP_ROUTES.find(([x, y]) => x === m && y === p)?.[2];
  assert.deepEqual(perm('GET', '/api/admin/shop'), SHOP_SEE);
  assert.deepEqual(perm('GET', '/api/admin/room-bgs'), SHOP_SEE);
  for (const p of ['/api/admin/shop/order', '/api/admin/room-bgs/order']) assert.deepEqual(perm('POST', p), ['app.shop', 'app.shop_publish'], p);
  for (const p of ['/api/admin/shop/update', '/api/admin/room-bgs/update']) assert.deepEqual(perm('POST', p), ['app.shop', 'app.shop_price', 'app.shop_publish'], p);
  // Adding, deleting, resetting and moving stay with the full permission.
  for (const p of ['/api/admin/shop', '/api/admin/shop/delete', '/api/admin/shop/reset', '/api/admin/shop/move', '/api/admin/room-bgs', '/api/admin/room-bgs/delete']) assert.equal(perm('POST', p), 'app.shop', p);
});

test('mağaza yetkileri: her parça yalnız kendi alanlarını değiştirir', () => {
  assert.doesNotThrow(() => shopFieldsAllowed(ctxOf('app.shop'), { id: 'x', name: 'Yeni', price: 5, art: 'a' }));
  assert.doesNotThrow(() => shopFieldsAllowed(ctxOf('app.shop_price'), { id: 'x', price: 5, days: 30, minVip: 2 }));
  assert.doesNotThrow(() => shopFieldsAllowed(ctxOf('app.shop_price'), { id: 'x', minLevel: 3 }));
  assert.throws(() => shopFieldsAllowed(ctxOf('app.shop_price'), { id: 'x', enabled: false }), /yetkiniz yok: satışta/);
  assert.doesNotThrow(() => shopFieldsAllowed(ctxOf('app.shop_publish'), { id: 'x', enabled: true, soon: false }));
  assert.doesNotThrow(() => shopFieldsAllowed(ctxOf('app.shop_publish'), { id: 'x', sale: true }));
  assert.throws(() => shopFieldsAllowed(ctxOf('app.shop_publish'), { id: 'x', price: 1 }), /yetkiniz yok: fiyat/);
  assert.throws(() => shopFieldsAllowed(ctxOf('app.shop_price', 'app.shop_publish'), { id: 'x', name: 'Başka', video: 'v' }), /ad, video/);
  assert.doesNotThrow(() => shopFieldsAllowed(ctxOf('app.shop_price', 'app.shop_publish'), { id: 'x', price: 1, enabled: true }));
});

test('hızlı pencere: yetkiye göre alanlar, yalnız değişen gönderilir', () => {
  const frame = { id: 'f1', kind: 'frame', name: 'Altın', price: 100, days: 30, minVip: 0, enabled: true, soon: false };
  const names = (fs: any[]) => fs.map((f) => f.name);
  assert.deepEqual(names(quick.quickFields(frame, { room: false, price: true, publish: false })), ['price', 'days', 'minVip']);
  assert.deepEqual(names(quick.quickFields(frame, { room: false, price: false, publish: true })), ['enabled', 'soon']);
  // A room's default seat color: no price, no sale.
  assert.deepEqual(names(quick.quickFields({ ...frame, kind: 'seat', default: true }, { room: false, price: true, publish: true })), []);
  assert.deepEqual(names(quick.quickFields({ id: 'b', name: 'Gece', section: 'free', minLevel: 2, sale: true }, { room: true, price: true, publish: true })), ['minLevel', 'sale']);
  assert.deepEqual(names(quick.quickFields({ id: 'b', name: 'Gece', section: 'paid', price: 9, days: 0, sale: false }, { room: true, price: true, publish: true })), ['price', 'days', 'sale']);
  const fields = quick.quickFields(frame, { room: false, price: true, publish: true });
  assert.deepEqual(quick.quickChanges(frame, fields, { price: '150', days: '30', minVip: '0', enabled: true, soon: false }), { price: 150 });
  assert.deepEqual(quick.quickChanges(frame, fields, { price: '100', days: '30', minVip: '0', enabled: false, soon: true }), { enabled: false, soon: true });
  const can = (...p: string[]) => (x: string) => p.includes(x);
  assert.deepEqual(quick.shopRights(can('app.shop_view')), { all: false, price: false, publish: false });
  assert.deepEqual(quick.shopRights(can('app.shop')), { all: true, price: true, publish: true });
  assert.deepEqual(quick.shopRights(can('app.shop_publish')), { all: false, price: false, publish: true });
});
