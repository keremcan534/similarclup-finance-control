// Rol yetkileri, menüdeki gibi (owners, 10 Dec 2026): every permission sits in exactly one main › sub category of
// web/perm-groups.js, the editor shows them grouped and its search narrows them.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ALL_PERMISSIONS, PERMISSIONS } from '../server/context.ts';
import { openPage, textOf } from './page-render.ts';

const groups: any = await import('../web/perm-groups.js' as string);

test('yetki ağacı: her yetki tam bir kez, bilinmeyen anahtar yok', () => {
  const placed = groups.PERM_TREE.flatMap((m: any) => m.subs.flatMap((s: any) => s.keys));
  assert.equal(new Set(placed).size, placed.length, 'iki kez yerleşen yetki');
  assert.deepEqual([...placed].sort(), [...ALL_PERMISSIONS].sort());
  assert.equal(groups.permText(PERMISSIONS['app.gifts_view']).startsWith('bütün hediyeleri'), true);
  assert.equal(groups.permText(PERMISSIONS['ledger.view']), PERMISSIONS['ledger.view']);
  assert.equal(groups.isCritical(PERMISSIONS['rules.activate']), true);
  assert.equal(groups.isCritical(PERMISSIONS['ledger.view']), false);
});

test('rol yetkileri ekranı: kategoriler, arama, kategoriyi topluca seçme', async () => {
  const { PermPicker } = await import('../web/pages/admin.js' as string);
  const chosen = new Set<string>(['app.gifts']);
  const changes: [string[], boolean][] = [];
  const page = openPage(() => PermPicker({ perms: PERMISSIONS, chosen, onSet: (keys: string[], on: boolean) => changes.push([keys, on]) }));
  const mains = page.all().filter((x) => x.type === 'details');
  assert.equal(mains.length, groups.PERM_TREE.length);
  const gift = mains.find((m) => textOf(m).includes('Hediye ve mağaza'))!;
  assert.ok(textOf(gift).includes('1 / 10 seçili'), textOf(gift).slice(0, 80));
  assert.ok(textOf(gift).includes('Hediyeler') && textOf(gift).includes('Mağaza'));
  // Hepsini seç: the category's every key.
  const within = (x: any): any[] => (typeof x === 'string' ? [] : [x, ...x.children.flatMap(within)]);
  within(gift).find((x) => x.type === 'button' && textOf(x) === 'Hepsini seç')!.props.onClick({ preventDefault() {} });
  assert.deepEqual(changes.at(-1), [['app.gifts_view', 'app.gifts', 'app.emojis', 'app.shop_view', 'app.shop_price', 'app.shop_publish', 'app.shop', 'app.refunds', 'app.calendar', 'app.lucky'], true]);
  // Search narrows to matches, case and Turkish letters aside.
  page.all().find((x) => x.type === 'input' && x.props.type === 'search')!.props.onInput({ target: { value: 'COİNS bank' } });
  const left = page.all().filter((x) => x.type === 'details');
  assert.equal(left.length, 1);
  assert.ok(textOf(left[0]).includes('Jeton ve ödemeler'));
  assert.equal(left[0].props.open, true);
  page.all().find((x) => x.type === 'input' && x.props.type === 'search')!.props.onInput({ target: { value: 'yokboyleyetki' } });
  assert.ok(page.all().some((x) => x.type === 'p' && textOf(x).includes('eşleşen yetki yok')));
  page.close();
});
