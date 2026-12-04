// Jeton Noktası pages (web/pages/app-economy.js AppJeton, web/pages/app-jeton-load.js) and their wording
// (web/jeton-figures.js): the period figures the app's GET /api/admin/jeton/summary gives, the 0 TL wholesale warning
// (free coins: finance books them as a promotion), and taking a wrong wholesale back. The real pages, run in Node.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { openPage, textOf } from './page-render.ts';
import { APP_ROUTES } from '../server/app-admin.ts';

const fig: any = await import('../web/jeton-figures.js' as string);
const num = (v: number) => new Intl.NumberFormat('tr-TR').format(v);
const tl = (v: number) => `${Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const asked: string[] = [];
const sums = (x: Record<string, any> = {}) => ({
  sold: { count: 0, coins: 0 },
  loads: { count: 0, coins: 0, tl: 0 },
  loadsBack: { count: 0, coins: 0, tl: 0 },
  diamondBuys: { count: 0, diamonds: 0, tl: 0 },
  wholesale: { count: 0, coins: 0, tl: 0 },
  wholesaleBack: { count: 0, coins: 0, tl: 0 },
  ...x,
});
const SUMMARY = {
  from: '2026-12-01',
  to: '2026-12-04',
  banks: [
    { id: 'b1', name: 'Merkez Bayi', publicNo: '104829301457', active: true, coins: 120_000, diamonds: 3000, ...sums({ sold: { count: 3, coins: 9000 }, loads: { count: 2, coins: 5000, tl: 250.5 }, loadsBack: { count: 1, coins: 1000, tl: 50.1 }, diamondBuys: { count: 1, diamonds: 3000, tl: 29.88 }, wholesale: { count: 1, coins: 100_000, tl: 2000 } }) },
    { id: 'b2', name: 'Eski Bayi', publicNo: null, active: false, coins: 50, diamonds: 0, ...sums({ sold: { count: 1, coins: 1000 } }) },
  ],
  total: { coins: 120_000, diamonds: 3000, ...sums({ sold: { count: 4, coins: 10_000 }, loads: { count: 2, coins: 5000, tl: 250.5 }, loadsBack: { count: 1, coins: 1000, tl: 50.1 }, diamondBuys: { count: 1, diamonds: 3000, tl: 29.88 }, wholesale: { count: 1, coins: 100_000, tl: 2000 } }) },
};
globalThis.fetch = (async (path: any) => {
  asked.push(String(path));
  const body = String(path).startsWith('/api/app/jeton/summary') ? SUMMARY : {};
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

test('0 TL üretim: onay ve form jetonların ücretsiz sayıldığını söyler; fiyatlı üretimde uyarı yok', () => {
  assert.match(fig.freeWholesaleNote(0), /ücretsiz verilmiş sayılır/);
  assert.match(fig.freeWholesaleNote('0'), /promosyon/);
  assert.equal(fig.freeWholesaleNote(0.01), '');
  const free = fig.wholesaleConfirm(5000, 0, 'Merkez Bayi', { num, tl });
  assert.match(free, /^5\.000 jeton, 0,00 TL fiyatla Merkez Bayi hesabına üretilecek\. Fiyat 0 TL: bu jetonlar ücretsiz verilmiş sayılır\./);
  assert.match(free, /Onaylıyor musun\?$/);
  assert.equal(fig.wholesaleConfirm(5000, 100, 'Merkez Bayi', { num, tl }), '5.000 jeton, 100,00 TL fiyatla Merkez Bayi hesabına üretilecek. Onaylıyor musun?');
  assert.match(fig.wholesaleReverseText({ id: 7, coins: 10_000, unsold: 6000 }, { num }), /#7: 10\.000 jeton üretilmişti, 6\.000 jetonu hâlâ hesapta/);
});

test('özet kartları: satış, yükleme (geri alınan düşülür), elmas, stok ve bugünkü bakiye', () => {
  const cards = fig.summaryCards(SUMMARY.total, { num, tl });
  assert.deepEqual(
    cards.map((c: any) => [c.label, c.value]),
    [
      ['Kullanıcıya satılan jeton', '10.000'],
      ['Yönetim yüklemesi', '4.000'],
      ['Yayıncılardan alınan elmas', '3.000'],
      ['Alınan stok (üretim)', '100.000'],
      ['Bankalardaki jeton (bugün)', '120.000'],
    ],
  );
  // A load taken back: its share of the TL too, and what the banks kept (net).
  assert.match(cards[1].sub, /250,50 TL alındı · 1\.000 jeton \(50,10 TL\) geri alındı · net 200,40 TL/);
  // An older app server sends no loadsBack.tl: the coins only, no made-up TL.
  const older = fig.summaryCards({ ...SUMMARY.total, loadsBack: { count: 1, coins: 1000 } }, { num, tl });
  assert.match(older[1].sub, /250,50 TL alındı · 1\.000 jeton geri alındı$/);
  assert.match(cards[2].sub, /29,88 TL ödenecek/);
});

test('Jeton Noktası sayfası dönemin rakamlarını uygulamadan ister; kartlar ve banka banka tablo', async () => {
  const { AppJeton } = await import('../web/pages/app-economy.js' as string);
  const page = openPage(AppJeton);
  const table = await page.find('banka tablosu', (x) => x.type === 'table' && textOf(x).includes('Merkez Bayi'));
  const asks = asked.filter((p) => p.startsWith('/api/app/jeton/summary'));
  assert.match(asks[0], /^\/api\/app\/jeton\/summary\?from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/);
  const text = textOf(table);
  for (const s of ['9.000', '250,50 TL', '50,10 TL geri · net 200,40 TL', '29,88 TL', '120.000 jeton', 'Eski Bayi', 'Kapalı']) assert.ok(text.includes(s), s);
  page.close();
});

test('rotalar: özet salt okunur (Jeton Noktası sayfasının yetkisiyle), üretimi geri alma yalnız Süper yönetici', () => {
  const perm = (m: string, p: string) => APP_ROUTES.find(([mm, pp]) => mm === m && pp === p)?.[2];
  assert.deepEqual(perm('GET', '/api/admin/jeton/summary'), ['app.jeton', 'app.jeton_load']);
  assert.equal(perm('POST', '/api/admin/jeton/wholesale/reverse'), 'app.jeton_load');
});
