// Ajans ödemeleri and Ajans merkezi › Rapor against the app's Dec 2026 answers (its agency-admin.mjs), apart from the
// pages (web/agency-money.js, no browser) and in the pages' text:
//  - a payout of an agency whose owner is banned is refused (409 account_banned) unless sent with force and a note:
//    the page warns on the row and offers "Yine de onayla" / "Yine de ödendi" with a reason, as Para çekme does;
//    the same for a payout the app's security review holds (409 under_review, Ödeme güvenliği Dec 2026);
//  - the report's platformKeeps is null now (not knowable there) and platformPays and levelPendingBase are new:
//    "Platformun ödediği" and the level base still waiting are shown, "Platforma kalan" only when an older app sends it.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const m: any = await import(new URL('../web/agency-money.js', import.meta.url).href);

test('banlı ajans sahibi: satırdaki uyarı, yine de gönderilen gövde, uygulamanın ret kodu', () => {
  assert.equal(m.payoutBan({ status: 'pending', banned: null }), null);
  assert.equal(m.payoutBan({ status: 'paid', banned: { reason: 'Dolandırıcılık', until: null } }), null, 'only an open payout');
  assert.equal(m.payoutBan({ status: 'pending' }), null, 'an older app sends no ban');
  assert.equal(m.payoutBan({ status: 'pending', banned: { reason: 'Dolandırıcılık', until: null, permanent: true } }), 'Ajans sahibinin hesabı banlı: Dolandırıcılık (süresiz)');
  assert.equal(m.payoutBan({ status: 'ready', banned: { reason: 'Hakaret', until: '2026-12-09T18:30:00.000Z', permanent: false } }), 'Ajans sahibinin hesabı banlı: Hakaret (09.12.2026 21:30 tarihine kadar)');
  assert.equal(m.payoutBan({ status: 'ready', banned: { until: null } }), 'Ajans sahibinin hesabı banlı: ban (süresiz)');
  // What goes with Yine de: the app's own fields.
  assert.deepEqual(m.forced({ paymentRef: 'DEKONT-9', payUsdTry: 50.62 }, '  Mahkeme kararıyla ödenecek  '), { paymentRef: 'DEKONT-9', payUsdTry: 50.62, force: true, note: 'Mahkeme kararıyla ödenecek' });
  // The refusal as the panel passes it on (server/app-admin.ts: the app's code in details.app_code).
  assert.equal(m.banRefused({ status: 409, details: { app_code: 'account_banned' } }), true);
  assert.equal(m.banRefused({ status: 409, details: { app_code: 'rate_changed' } }), false);
  assert.equal(m.banRefused({ status: 409 }), false);
  assert.equal(m.banRefused({ status: 403, details: { app_code: 'account_banned' } }), false);
  assert.equal(m.banRefused(null), false);
});

test('güvenlik incelemesindeki ajans ödemesi: satırda uyarı ve nedenler, onay yalnız yazılı nedenle', () => {
  const review = [{ code: 'first_payout', text: 'Ajansın ilk ödemesi: 450,00 USD' }];
  assert.equal(m.payoutBan({ status: 'pending', underReview: true, review }), 'Güvenlik incelemesi: Ajansın ilk ödemesi: 450,00 USD');
  assert.equal(m.payoutBan({ status: 'pending', underReview: false, review }), null, 'incelemesi bitmiş');
  assert.equal(m.payoutBan({ status: 'paid', underReview: true, review }), null, 'only an open payout');
  assert.equal(m.payoutBan({ status: 'pending', underReview: true }), 'Güvenlik incelemesi');
  assert.equal(
    m.payoutBan({ status: 'ready', underReview: true, review, banned: { reason: 'Hakaret', until: null } }),
    'Ajans sahibinin hesabı banlı: Hakaret (süresiz) · Güvenlik incelemesi: Ajansın ilk ödemesi: 450,00 USD',
  );
  assert.equal(m.banRefused({ status: 409, details: { app_code: 'under_review' } }), true);
  assert.equal(m.banRefused({ status: 409, details: { app_code: 'payouts_paused' } }), false, 'acil durdurma yazılı nedenle de geçilmez');
});

test('ajans raporu: platformun ödediği ve bekleyen seviye matrahı; platforma kalan yalnız eski uygulama gönderirse', () => {
  const now = m.platformFigures({ base: 100_000, commission: 22_000, bd: 1_000, platformKeeps: null, platformPays: 123_000, levelPendingBase: 40_000, usd: { platformPays: 1_230 } });
  assert.deepEqual(
    now.map((x: any) => [x.label, x.diamonds, x.usd]),
    [
      ['Platformun ödediği', 123_000, 1_230],
      ['Seviye farkı bekleyen matrah', 40_000, null],
    ],
  );
  assert.match(now[0].sub, /matrah \+ ajans komisyonu \+ BD payı/);
  assert.match(now[1].sub, /hafta kapanınca/);
  // Nothing waits: no card for it.
  assert.deepEqual(m.platformFigures({ platformKeeps: null, platformPays: 5, levelPendingBase: 0, usd: {} }).map((x: any) => x.label), ['Platformun ödediği']);
  // An older app: what the platform kept, as before; nothing it doesn't send.
  assert.deepEqual(m.platformFigures({ platformKeeps: 78_000, usd: { base: 1 } }).map((x: any) => [x.label, x.diamonds]), [['Platforma kalan', 78_000]]);
  assert.equal(m.levelPendingText(0), null);
  assert.equal(m.levelPendingText(undefined), null);
  assert.equal(m.levelPendingText(12_500.5), 'seviye farkı bekleyen 12.500,5 elmas matrah (hafta kapanınca eklenir)');
});

test('sayfalar: Ajans ödemelerinde Yine de onayla / ödendi akışı, Rapor ve Özet yeni alanlarla', async () => {
  const fin = await readFile(new URL('../web/pages/app-finance.js', import.meta.url), 'utf8');
  assert.match(fin, /from '\.\.\/agency-money\.js'/);
  assert.match(fin, /'Yine de onayla'/);
  assert.match(fin, /'Yine de ödendi işaretle'/);
  assert.match(fin, /forced\(/);
  assert.match(fin, /banRefused\(e\)/);
  assert.match(fin, /payoutBan\(p\)/);
  const ag = await readFile(new URL('../web/pages/app-agencies.js', import.meta.url), 'utf8');
  assert.match(ag, /platformFigures\(d\.totals\)/);
  assert.doesNotMatch(ag, /<\$\{Kpi\} label="Platforma kalan"/, 'shown only through platformFigures (null → no card)');
  assert.match(ag, /levelPendingText\(d\.levelPendingBase30\)/);
  // The app's code reaches the page: the relay passes it on, the client keeps it.
  const relay = await readFile(new URL('../server/app-admin.ts', import.meta.url), 'utf8');
  assert.match(relay, /app_code: data\.code/);
});
