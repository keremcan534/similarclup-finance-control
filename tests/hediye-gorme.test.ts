// Hediyeler, seeing only (owners, 10 Dec 2026): app.gifts_view lists the gifts, mark kinds and bond looks and plays
// their videos; every change stays with app.gifts.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { APP_ROUTES, GIFT_SEE } from '../server/app-admin.ts';
import { PERMISSIONS } from '../server/context.ts';

const perm = (m: string, p: string) => APP_ROUTES.find(([x, y]) => x === m && y === p)?.[2];

test('hediye görme yetkisi: listeler ve dosyalar açık, değişiklik tam yetkide', () => {
  assert.match((PERMISSIONS as any)['app.gifts_view'], /oynatma ve önizleme/);
  for (const p of ['/api/admin/gifts', '/api/admin/mark-kinds', '/api/admin/bond-looks']) assert.deepEqual(perm('GET', p), GIFT_SEE, p);
  assert.deepEqual(GIFT_SEE, ['app.gifts', 'app.gifts_view']);
  const changes = APP_ROUTES.filter(([m, p]) => m !== 'GET' && /^\/api\/admin\/(gifts|mark-kinds|bond-looks)/.test(p) && !p.endsWith('/fetch'));
  assert.ok(changes.length >= 8);
  for (const [, p, need] of changes) assert.equal(need, 'app.gifts', p);
});
