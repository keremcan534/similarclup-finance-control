// Two contracts with the app's finance feed (its finance-sync.mjs), added 2 Dec 2026:
//  - publisher_bonus: diamonds the app gives a publisher outside a gift (the weekly host bonus, an agency assistant's
//    share) and their take-backs. The publisher's own earning, valued at the diamond's "Ödeme karşılığı", with no agency
//    or BD commission; it counts in the publisher's pending amount and statement, so a withdrawal of those diamonds no
//    longer leaves the card negative.
//  - a game bet given back (bonus_grant oyun_bahis_iadesi) names its stake (original_key): the game's revenue, coins and
//    uses in Raporlar › Katalog are net of it. Older events (no original_key) stay valid and change nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ingestEvent, reverseTransaction } from '../server/domain/ledger.ts';
import { catalogReport, summary } from '../server/domain/reports.ts';
import { buildStatement } from '../server/domain/statements.ts';
import { fixture, giftRule, rule, setup } from './helpers.ts';

const ok = (r: { status: string; error?: string }) => assert.notEqual(r.status, 'error', r.error);
const refused = (r: { status: string; error?: string }, re: RegExp) => {
  assert.equal(r.status, 'error');
  assert.match(r.error!, re);
};
const AT = '2026-10-10T10:00:00Z';

/** The fixture with the agency's app id, agency and BD rules on gifts, and the diamond's payout value (0.05 TRY). */
function world() {
  const env = setup();
  const f = fixture(env.db);
  env.db.run("UPDATE agencies SET app_id = 'ag-1' WHERE id = ?", f.agency);
  rule(env.ctx, 'AG', giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '10' }));
  rule(env.ctx, 'BD', giftRule({ type: 'bd', from: 'agency_bd' }, { type: 'percent', percent: '4' }), 'bd');
  env.db.run("INSERT INTO unit_valuations (unit, currency, value_per_unit, purpose, valid_from) VALUES ('DIAMOND', 'TRY', '0.05', 'payout', '2026-01-01')");
  return { ...env, ...f };
}
const bonus = (key: string, x: object = {}) => ({ type: 'publisher_bonus', idempotency_key: key, occurred_at: AT, publisher_ref: 'u100', agency_ref: 'ag-1', diamonds: 10_000, kind: 'host_bonus', ...x });
const allocs = (db: any) => db.all('SELECT beneficiary_type AS t, beneficiary_id AS id, direction, amount_minor AS a FROM commission_allocations ORDER BY id').map((r: any) => ({ ...r }));

test('publisher_bonus: yayıncının kendi kazancı, elmasın ödeme karşılığıyla; ajansa ve BD’ye komisyon yok', () => {
  const { db, ctx, pub, agency } = world();
  const r = ingestEvent(ctx, bonus('ledger-70'), 'api');
  ok(r);
  const w = db.get("SELECT * FROM wallet_transactions WHERE idempotency_key = 'ledger-70'")!;
  assert.deepEqual(
    [w.type, w.unit, w.units, w.publisher_id, w.agency_id, w.item_ref, w.value_currency, w.value_minor, w.user_ref],
    ['publisher_earning', 'DIAMOND', 10_000, pub, agency, 'host_bonus', 'TRY', 50_000, null],
  );
  assert.ok(w.valuation_id, 'the valuation it was frozen at');
  assert.deepEqual(allocs(db), [{ t: 'publisher', id: pub, direction: 'original', a: 50_000 }], '500,00 TL, all to the publisher');
  // Sent twice: the same row.
  assert.equal(ingestEvent(ctx, bonus('ledger-70'), 'api').status, 'duplicate');
  const s = summary(db, '2026-10-01', '2026-10-31', '2026-10-31');
  assert.equal(s.totals.pending_publisher, 50_000n);
  assert.equal(s.commissions.by_beneficiary.publisher, 50_000n);
  assert.equal(s.totals.pending_agency, 0n);
  assert.equal(s.totals.pending_bd, 0n);
  // Not money in: nobody bought or sent anything.
  assert.equal(s.totals.gross_sales, 0n);
  // An assistant's share is the same kind of earning.
  ok(ingestEvent(ctx, bonus('ledger-71', { diamonds: 3, kind: 'assistant_share' }), 'api'));
  assert.equal(db.value("SELECT item_ref FROM wallet_transactions WHERE idempotency_key = 'ledger-71'"), 'assistant_share');
  assert.deepEqual(allocs(db).at(-1), { t: 'publisher', id: pub, direction: 'original', a: 15 });
});

test('publisher_bonus geri alınması: aynı kuralla eksi kayıt; bekleyen hakediş ve hakediş satırı düşer; uygulamada ödenen bonus kartı eksiye düşürmez', () => {
  const { db, ctx, pub } = world();
  ok(ingestEvent(ctx, bonus('ledger-70'), 'api'));
  ok(ingestEvent(ctx, bonus('ledger-72', { diamonds: 4_000, reversal: true }), 'api'));
  const w = db.get("SELECT units, value_minor FROM wallet_transactions WHERE idempotency_key = 'ledger-72'")!;
  assert.deepEqual([w.units, w.value_minor], [-4_000, -20_000]);
  assert.deepEqual(allocs(db), [
    { t: 'publisher', id: pub, direction: 'original', a: 50_000 },
    { t: 'publisher', id: pub, direction: 'reversal', a: -20_000 },
  ]);
  // The 6,000 diamonds left are withdrawn in the app: 300,00 TL.
  ok(ingestEvent(ctx, { type: 'payout', idempotency_key: 'withdrawal-1', occurred_at: AT, beneficiary_type: 'publisher', party_ref: 'u100', amount: '300.00', currency: 'TRY', diamonds: 6_000 }, 'api'));
  assert.equal(summary(db, '2026-10-01', '2026-10-31', '2026-10-31').totals.pending_publisher, 0n, 'was −300,00 when the bonus never reached the panel');
  const st = buildStatement(db, 'publisher', pub, '2026-10-01', '2026-10-31');
  assert.deepEqual(
    st.lines.map((l) => [l.kind, l.amount_minor]),
    [
      ['commission', 30_000n],
      ['app_payout', -30_000n],
    ],
  );
  assert.match(st.lines[0].description, /Uygulama: yayıncı bonusu ve asistan payı/);
  // A take-back is the app's own: it is not reversed by hand here.
  const id = db.value<number>("SELECT id FROM wallet_transactions WHERE idempotency_key = 'ledger-72'")!;
  assert.throws(() => reverseTransaction(ctx, 'wallet', id, 'Deneme'), /geri aldığı kazanç/);
});

test('publisher_bonus: ajans alanı hediyedeki gibi; geçersiz olay ve tanımsız elmas değeri reddedilir (uygulama sonra yeniden dener)', () => {
  const { db, ctx, agency } = world();
  ok(ingestEvent(ctx, bonus('b1', { agency_ref: null }), 'api'));
  assert.equal(db.value("SELECT agency_id FROM wallet_transactions WHERE idempotency_key = 'b1'"), null, 'yönetim yayıncısı: ajans yok');
  const old: any = bonus('b2');
  delete old.agency_ref;
  ok(ingestEvent(ctx, old, 'api'));
  assert.equal(db.value("SELECT agency_id FROM wallet_transactions WHERE idempotency_key = 'b2'"), agency, 'alan yoksa son eşitlemedeki ajans');
  refused(ingestEvent(ctx, bonus('b3', { diamonds: 0 }), 'api'), /diamonds en az 1/);
  refused(ingestEvent(ctx, bonus('b4', { diamonds: 1.5 }), 'api'), /diamonds tam sayı/);
  refused(ingestEvent(ctx, bonus('b5', { kind: 'hediye' }), 'api'), /kind şunlardan biri olmalı: host_bonus, assistant_share/);
  refused(ingestEvent(ctx, bonus('b6', { reversal: 'evet' }), 'api'), /reversal true ya da false/);
  refused(ingestEvent(ctx, bonus('b7', { publisher_ref: '' }), 'api'), /publisher_ref/);
  // Before the diamond has a payout value on that day: refused with what to do.
  refused(ingestEvent(ctx, bonus('b8', { occurred_at: '2025-12-31T10:00:00Z' }), 'api'), /Elmasın ödeme karşılığı .*Jeton\/elmas değeri/);
  assert.equal(db.value("SELECT COUNT(*) FROM wallet_transactions WHERE idempotency_key LIKE 'b%' AND idempotency_key NOT IN ('b1','b2')"), 0);
});

test('oyun bahsi iadesi: bahsi söyleyen iade oyunun gelirinden, jetonundan ve kullanımından düşer; eskisi geçerli kalır', () => {
  const { db, ctx } = world();
  db.run("INSERT INTO catalog_items (kind, code, name, per_use_cost) VALUES ('game', 'api:bulmaca', 'Bulmaca', '0.05')");
  for (const k of ['ledger-1', 'ledger-2', 'ledger-3']) ok(ingestEvent(ctx, { type: 'coin_spend', idempotency_key: k, occurred_at: AT, user_ref: 'u1', coins: 500, item_ref: 'api:bulmaca' }, 'api'));
  const back = { type: 'bonus_grant', idempotency_key: 'ledger-4', occurred_at: AT, user_ref: 'u1', coins: 500, campaign_ref: 'oyun_bahis_iadesi', original_key: 'ledger-2' };
  ok(ingestEvent(ctx, back, 'api'));
  const row = db.get("SELECT reverses_id, item_ref, units FROM wallet_transactions WHERE idempotency_key = 'ledger-4'")!;
  assert.equal(row.reverses_id, db.value("SELECT id FROM wallet_transactions WHERE idempotency_key = 'ledger-2'"));
  assert.deepEqual([row.item_ref, row.units], ['oyun_bahis_iadesi', 500]);
  assert.equal(ingestEvent(ctx, back, 'api').status, 'duplicate');
  // An older app's rollback (no original_key): accepted as before, the game's figures untouched by it.
  ok(ingestEvent(ctx, { type: 'bonus_grant', idempotency_key: 'ledger-5', occurred_at: AT, user_ref: 'u1', coins: 500, campaign_ref: 'oyun_bahis_iadesi' }, 'api'));
  const it = catalogReport(db, '2026-10-01', '2026-10-31').items.find((x: any) => x.code === 'api:bulmaca')!;
  assert.equal(it.uses, 2, 'three rounds, one given back');
  assert.equal(it.revenue_coins, 1_000);
  assert.equal(it.revenue, 10_000n, '1.000 coins × 0,10 (was 1.500 coins: 15.000)');
  assert.equal(it.total, 10n, 'per use 0,05 × 2');
  assert.equal(it.net_contribution, 9_990n);
  // Refusals: a stake nobody sent, someone else's, more than it staked, and original_key on another event type.
  refused(ingestEvent(ctx, { ...back, idempotency_key: 'x1', original_key: 'ledger-99' }, 'api'), /Geri verilen bahis bulunamadı: ledger-99/);
  refused(ingestEvent(ctx, { ...back, idempotency_key: 'x2', original_key: 'ledger-1', user_ref: 'u2' }, 'api'), /başka bir kullanıcının/);
  refused(ingestEvent(ctx, { ...back, idempotency_key: 'x3', original_key: 'ledger-2', coins: 1 }, 'api'), /bahsin kalanını aşıyor \(kalan 0\)/);
  refused(ingestEvent(ctx, { ...back, idempotency_key: 'x4', original_key: 'ledger-3', coins: 501 }, 'api'), /bahsin kalanını aşıyor \(kalan 500\)/);
  refused(ingestEvent(ctx, { type: 'promotion', idempotency_key: 'x5', occurred_at: AT, user_ref: 'u1', coins: 1, campaign_ref: 'p', original_key: 'ledger-3' }, 'api'), /original_key yalnız/);
});
