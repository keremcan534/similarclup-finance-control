// Ajans merkezi › Ağ kuralları (owners, 7 Dec 2026): its own tab, next to Defter. Every rule is written in words, so the
// long Haftalık ajans seviyeleri value no longer pushes the page off screen. The real page, run without a browser.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { openPage, textOf, type Drawn } from './page-render.ts';

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const LEVELS = {
  min_active: 20,
  active_usd: 10,
  new_weeks: 4,
  new_level: 'l0',
  levels: [
    { key: 'l0', name: 'Başlangıç', rate: 0.5, from: 0, shown: true },
    { key: 'l1', name: 'Gümüş', rate: 0.55, from: 1_500_000, shown: true },
  ],
};
const VALUES = { weekly_levels: LEVELS, referral_policy: { pct: 0.05, free_weeks: 1, weeks: 4 }, bd_policy: { rate: 0, basis: 'pool' }, assistant_policy: { max: 1 }, parent_sees_subs: true, pool_cap: 0.4, transfer_policy: { enabled: true, decision_days: 7, require_center: false, free_below_diamonds: 50000, fee_rate: 0.1, fee_payer: 'to_agency', fee_account: 'from_agency', agency_fee_rate: 0.1, owner_choice: true } };
globalThis.fetch = (async (path: any) => {
  const p = String(path);
  const body = p.startsWith('/api/app/agency/settings')
    ? { values: VALUES, defaults: VALUES, history: [{ created_at: '2026-12-05T10:00:00.000Z', key: 'weekly_levels', value: LEVELS, reason: 'Sahiplerin tablosu', set_by: 'Merkez' }] }
    : p.startsWith('/api/app/agency/tree') ? { nodes: [], poolCap: 0.4, topRate: 0.3 } : {};
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, location: { hash: '' }, confirm: () => true });
const lib: any = await import('../web/lib.js' as string);
lib.App.value = { meta: { reporting_currency: 'TRY' }, can: () => true, user: { scope: 'platform' } };
const button = (label: string) => (x: Drawn) => x.type === 'button' && textOf(x) === label;

test('Ağ kuralları: kendi sekmesi; her kural sözle, uzun değer sayfayı taşırmaz', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  const page = openPage(AppAgencies);
  await page.find('Defter sekmesi', button('Defter'));
  (await page.find('Ağ kuralları sekmesi', button('Ağ kuralları'))).props.onClick();
  const rules = await page.find('kural tablosu', (x) => x.type === 'table' && textOf(x).includes('Haftalık ajans seviyeleri'));
  const t = textOf(rules);
  assert.ok(t.includes('50.000 elmasın altındaysa ücretsiz, üstündeyse %10 ücret; ücreti yeni ajans öder, yayıncının eski ajansına gider'), 'transfer kuralı sözle');
  for (const s of ['Başlangıç %50 (0+ elmas) · Gümüş %55 (1.500.000+ elmas)', 'en az 20 aktif yayıncı', 'ilk 4 hafta Başlangıç', 'İlk 1 hafta komisyonsuz, sonraki 4 hafta', 'BD komisyon almaz', 'Ajans başına en fazla 1 asistan']) assert.ok(t.includes(s), s);
  assert.ok(!t.includes('"levels"'), 'seviyeler ham değer olarak yazılmaz');
  assert.ok(!t.includes('Toplam ajans komisyon sınırı'), 'emekli kural görünmez');
  assert.ok(!t.includes('Kaldırılan kural'), 'üst ajansın görme kuralı yok');
  // Every value sits in a wrapping cell.
  const values = page.all().filter((x) => x.type === 'small' && x.props.class === 'rule-value');
  assert.ok(values.length >= 6);
  const history = await page.find('son değişiklikler', (x) => x.type === 'table' && textOf(x).includes('Sahiplerin tablosu'));
  assert.ok(textOf(history).includes('Başlangıç %50') && !textOf(history).includes('"levels"'));
  // Değiştir opens the rule's editor.
  (await page.find('Değiştir', button('Değiştir'))).props.onClick();
  page.close();
});
