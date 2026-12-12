// API oyunları › TingU (web/pages/app-games.js, server/app-admin.ts): TingU's game list pasted from its Excel sheet
// turns into the app's games (every one Kapalı, its own address with the provider's query), the provider form's body
// (kind only when new, a typed key only, the IP list), and a provider's key never in this panel's audit log.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import './page-render.ts';

let games: any;
let admin: any;
before(async () => {
  const lib: any = await import(new URL('../web/lib.js', import.meta.url).href);
  lib.App.value = { meta: { app_link: true }, can: () => true };
  games = await import(new URL('../web/pages/app-games.js', import.meta.url).href);
  admin = await import(new URL('../server/app-admin.ts', import.meta.url).href);
});

const PROVIDER = 'https://h5-demo.tingu.net/?user_id={player}&token={token}&merchant=similar&game_id={game}&language={lang}&show_share=false';

test('TingU listesi: Excel’den kopyalanan satırlar oyun olur; adres sağlayıcının alanlarını taşır; başlık ve tekrar sayılmaz', () => {
  const text = [
    'Game ID\tGame Name\tType\tScreen\tRatio\tIcon\tURL',
    '20004\tZeus The Thunderer\t拉霸机\tHalf|Full\t0.9375\thttps://static.tingu.net/icons/zeus.png\thttps://h5-demo.tingu.net/zeus/index.html',
    '20005\tTeen Patti\t牌桌\tHalf|Full\t0.8333\thttps://static.tingu.net/icons/teen.png\thttps://h5-demo.tingu.net/teenpatti/index.html?x=1',
    '20001 | Dragon VS Tiger | 百人房 | Half|Full | 0.9375 | https://static.tingu.net/icons/dvt.png | https://h5-demo.tingu.net/dvt/index.html',
    '20004\tZeus The Thunderer\t拉霸机\t\t\t\thttps://h5-demo.tingu.net/zeus/index.html',
    '20099\tAdressiz\t拉霸机',
    '',
  ].join('\n');
  assert.deepEqual(games.catalogOf(text, PROVIDER), [
    { id: 'tingu-20004', code: '20004', name: 'Zeus The Thunderer', icon: 'https://static.tingu.net/icons/zeus.png', category: 'slot', launchUrl: `https://h5-demo.tingu.net/zeus/index.html?${PROVIDER.split('?')[1]}` },
    { id: 'tingu-20005', code: '20005', name: 'Teen Patti', icon: 'https://static.tingu.net/icons/teen.png', category: 'kart', launchUrl: `https://h5-demo.tingu.net/teenpatti/index.html?${PROVIDER.split('?')[1]}` },
    { id: 'tingu-20001', code: '20001', name: 'Dragon VS Tiger', icon: 'https://static.tingu.net/icons/dvt.png', category: 'masa', launchUrl: `https://h5-demo.tingu.net/dvt/index.html?${PROVIDER.split('?')[1]}` },
  ]);
  assert.deepEqual(games.catalogOf('çöp\nyazı', PROVIDER), []);
});

test('sağlayıcı formu: tür yalnız yenide; TingU anahtarı yazıldıysa gider; IP’ler satır satır', () => {
  const v = { id: ' tingu ', name: 'TingU', kind: 'tingu', launchUrl: PROVIDER, money: true, status: 'staff', secret: '  ', ipsText: '52.76.101.48\n\n 52.76.7.87, ' };
  assert.deepEqual(games.providerBody(v, true), { id: 'tingu', name: 'TingU', launchUrl: PROVIDER, money: true, status: 'staff', kind: 'tingu', ips: ['52.76.101.48', '52.76.7.87'] });
  assert.equal(games.providerBody({ ...v, secret: 'abc' }, false).secret, 'abc');
  assert.equal(games.providerBody({ ...v, secret: 'abc' }, false).kind, undefined);
  const plain = games.providerBody({ id: 'acme', name: 'Acme', launchUrl: 'https://a.test/?t={token}', money: false }, true);
  assert.deepEqual([plain.kind, plain.ips, plain.secret], ['standard', undefined, undefined]);
});

test('oyun formu: kendi adresi gider, boşsa yok; şans ve seviye alanı yok', () => {
  const body = games.gameBody({ id: 'tingu-20004', provider: 'tingu', code: '20004', name: 'Zeus', launchUrl: ' ', status: 'on' });
  assert.equal(body.launchUrl, null);
  assert.ok(!('chance' in body) && !('minLevel' in body) && !('confirm' in body));
});

test('denetim kaydı: sağlayıcı anahtarı hiç yazılmaz, yalnız verildiği', () => {
  assert.deepEqual(admin.auditBody({ id: 'tingu', secret: 'gizli-anahtar' }), { id: 'tingu', secret: '••••••••' });
  assert.deepEqual(admin.auditBody({ id: 'tingu' }), { id: 'tingu' });
  assert.equal(admin.auditBody(null), null);
});

test('TingU’nun verdiği liste: 65 oyunun hepsi okunur, her biri kendi adresi ve ikonuyla; türler kategori olur', async () => {
  const { TINGU_LIST } = await import(new URL('../web/tingu-games.js', import.meta.url).href);
  const list = games.catalogOf(TINGU_LIST, PROVIDER);
  assert.equal(list.length, 65);
  assert.equal(new Set(list.map((g: any) => g.id)).size, 65);
  for (const g of list) {
    assert.match(g.id, /^tingu-2\d{4}$/);
    assert.match(g.launchUrl, /^https:\/\/h5-demo\.tingu\.net\/[A-Za-z0-9_-]+\/index\.html\?user_id=\{player\}&token=\{token\}/);
    assert.match(g.icon, /^https:\/\/static\.tingu\.net\//);
    assert.ok(!g.name.includes('&#'), g.name);
  }
  const by = (code: string) => list.find((g: any) => g.code === code);
  assert.deepEqual([by('20004').name, by('20004').category, by('20005').category, by('20001').category], ['Zeus The Thunderer', 'slot', 'kart', 'masa']);
  assert.equal(by('20007').name, "Miner's Fortune Ⅰ");
  assert.ok(list.every((g: any) => g.category !== 'diger'), 'her türün kategorisi var');
});
