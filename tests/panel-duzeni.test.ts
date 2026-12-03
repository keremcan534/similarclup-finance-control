// The panel's order (web/topics.js, web/settings-tree.js): a page or a setting without a place, a long sentence or a lost
// old address fails here, so the menu can't turn into a pile again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './page-render.ts';

const at = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const tree: any = await import('../web/settings-tree.js' as string);
const topics: any = await import('../web/topics.js' as string);
const editor: any = await import('../web/setting-editor.js' as string);
const pages = [...at('../web/app.js').matchAll(/^ {2}\['([a-z-]+)', '/gm)].map((m) => m[1]);

test('düzen: uygulamanın her ayarının tam bir yeri var', () => {
  const keys: string[] = JSON.parse(at('./live-settings-keys.json'));
  const placed: string[] = tree.SECTIONS.flatMap(tree.keysOfSection);
  assert.deepEqual(keys.filter((k) => !placed.includes(k)), [], 'yeri olmayan ayar');
  assert.deepEqual(placed.filter((k, i) => placed.indexOf(k) !== i), [], 'iki yerde duran ayar');
  assert.equal(placed.length, keys.length);
  // A setting the app adds later is shown as "Yerleştirilecek", never hidden.
  assert.deepEqual(tree.unplaced([{ key: 'rank_users_on' }, { key: 'yepyeni' }]), [{ key: 'yepyeni' }]);
});

test('düzen: her sayfa ve her ayar bölümü menüde tam bir kez, kısa bir cümleyle', () => {
  assert.ok(pages.length > 50);
  const items: any[] = topics.TOPICS.flatMap((t: any) => topics.itemsOfTopic(t));
  const routes = items.map((x) => x.route);
  assert.deepEqual([...routes].sort(), [...pages, ...tree.SECTIONS.map((s: any) => `ayar/${s.key}`)].sort());
  assert.equal(new Set(items.map((x) => x.name)).size, items.length, 'aynı adda iki menü satırı');
  for (const x of items) assert.ok(x.name.length <= 34 && x.about && x.about.length <= 80, `${x.route}: ad ya da cümle uzun`);
  for (const t of topics.TOPICS) {
    assert.ok(t.about.length <= 80 && topics.BANDS.includes(t.band), t.key);
    for (const g of t.groups) assert.ok(g.items.length <= 5, `${t.name} › ${g.title}: bir alt başlıkta en çok 5 satır`);
  }
  for (const s of tree.SECTIONS) {
    assert.equal(topics.WHERE.get(`ayar/${s.key}`).topic.key, s.topic, s.key);
    for (const p of s.parts) for (const c of p.criteria) assert.ok(c.kind !== 'crit' || c.rows.length <= 9, `${s.name} › ${c.name}: bir kriterde en çok 9 etkileyen`);
  }
});

test('düzen: eski Canlı ayarlar adreslerinin hepsi bir yere çıkıyor', () => {
  for (const k of ['para', 'magaza', 'gorusme', 'otomatik', 'odalar', 'siralama', 'aile', 'aile-gelisim', 'baglar', 'iliski', 'oyun', 'profil', 'sistem', 'diger']) {
    assert.ok(tree.OLD_PAGES[k]?.length, k);
    for (const s of tree.OLD_PAGES[k]) assert.ok(tree.sectionOf(s), s);
  }
});

test('ayar düzenleme: yalnız değişen gider; liste ve sayı uygulamanın biçiminde', () => {
  const int = { key: 'a', type: 'int', value: 5000, effective: 5000, bounds: { min: 0, max: 9e6 } };
  const rate = { key: 'b', type: 'number', value: null, effective: 42.5, bounds: { min: 1, max: 99, decimals: 2 } };
  const start = { a: editor.draftOf(int), b: editor.draftOf(rate) };
  assert.deepEqual(start, { a: '5.000', b: '42,5' });
  const no = new Set();
  assert.deepEqual(editor.changesOf([int, rate], start, start, no), {});
  assert.deepEqual(editor.changesOf([int, rate], { a: '25.000', b: '43,25' }, start, no), { a: 25000, b: 43.25 });
  assert.deepEqual(editor.changesOf([int, rate], start, start, new Set(['a', 'b'])), { a: null }, 'varsayılan zaten varsayılansa gönderilmez');
  for (const v of ['0, 500, 1500', 'Bir\nİki\nÜç']) assert.equal(tree.joined(tree.itemsOf(v), v), v);
});

test('ayar değeri: birimi ve adıyla okunur', () => {
  const int = (key: string, effective: number, max = 100) => ({ key, type: 'int', effective, bounds: { min: 0, max } });
  assert.equal(editor.shown(int('x', 20), 20, 'puan'), '20 puan');
  assert.equal(editor.shown(int('x', 20), 20, '%'), '%20');
  assert.equal(editor.shown(int('x', 1, 1), 1), 'Açık');
  assert.equal(editor.shown(int('family_perm_kick', 2), 2, 'rütbe', 'Reis, Yardımcı'), 'Yardımcı');
});
