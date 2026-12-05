// agency_move (the app's Yayıncıyı eski ajansına geri al, agency-admin.mjs reclaim): the agency and BD shares of a
// publisher's gifts since a day move from the agency she had joined with another account to the one she went back to.
// Per gift: the old agency's shares come back (commission_reversal), the new agency gets what the rules give it on the
// same coins (commission_move); the publisher's earning stays. Statements and period figures follow.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ingestEvent, reverseTransaction } from '../server/domain/ledger.ts';
import { calculateStatement } from '../server/domain/statements.ts';
import { fixture, giftRule, rule, setup } from './helpers.ts';

const ok = (r: { status: string; error?: string }) => assert.equal(r.status, 'created', r.error);
const refused = (r: { status: string; error?: string }, re: RegExp) => {
  assert.equal(r.status, 'error');
  assert.match(r.error!, re);
};

/** Agency 1 (app ag-1, BD1) and agency 2 (app ag-2, BD2); publisher 40 %, agency 10 %, BD 4 % of each gift's coin value. */
function world() {
  const env = setup();
  const f = fixture(env.db);
  const bd2 = env.db.run("INSERT INTO business_developers (code, name) VALUES ('BD2', 'Mert BD')").id;
  env.db.run("UPDATE agencies SET app_id = 'ag-1' WHERE id = ?", f.agency);
  env.db.run("UPDATE agencies SET app_id = 'ag-2', bd_id = ? WHERE id = ?", bd2, f.agency2);
  rule(env.ctx, 'PUB', giftRule({ type: 'publisher', from: 'tx_publisher' }, { type: 'percent', percent: '40' }), 'publisher');
  rule(env.ctx, 'AG', giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '10' }));
  rule(env.ctx, 'BD', giftRule({ type: 'bd', from: 'agency_bd' }, { type: 'percent', percent: '4' }), 'bd');
  return { ...env, ...f, bd2 };
}
const gift = (key: string, at: string, x: object = {}) => ({ type: 'gift', idempotency_key: key, occurred_at: at, sender_ref: 'u1', publisher_ref: 'u100', coins: 500, gift_ref: 'g1', room_ref: null, agency_ref: 'ag-2', ...x });
const move = (x: object = {}) => ({ type: 'agency_move', idempotency_key: 'agency-reclaim-1', occurred_at: '2026-10-12T09:00:00Z', publisher_ref: 'u100', from_agency_ref: 'ag-2', agency_ref: 'ag-1', since: '2026-10-10T00:00:00Z', ...x });
/** Each beneficiary's net share (originals and reversals) by type and id. */
const owed = (db: any) =>
  Object.fromEntries(
    db
      .all('SELECT beneficiary_type AS t, beneficiary_id AS id, SUM(amount_minor) AS a FROM commission_allocations GROUP BY 1, 2 ORDER BY 1, 2')
      .map((r: any) => [`${r.t}:${r.id}`, Number(r.a)]),
  );

test('ajans taşıma: tarihten sonraki hediyelerin ajans ve BD payı eski ajansa geçer; önceki hediye ve yayıncının payı yerinde kalır', () => {
  const { db, ctx, agency, agency2, bd, bd2, pub } = world();
  ok(ingestEvent(ctx, gift('ledger-1', '2026-10-09T12:00:00Z'), 'api')); // before the day: stays with agency 2
  ok(ingestEvent(ctx, gift('ledger-2', '2026-10-10T12:00:00Z'), 'api'));
  ok(ingestEvent(ctx, gift('ledger-3', '2026-10-11T12:00:00Z', { coins: 1000 }), 'api'));
  ok(ingestEvent(ctx, gift('ledger-4', '2026-10-11T13:00:00Z', { commission: false }), 'api')); // bag gift: no shares to move
  // A late refund already took the agency side of 200 coins of ledger-3: only its other 800 move.
  ok(ingestEvent(ctx, { type: 'commission_reversal', idempotency_key: 'refund-5-k1', occurred_at: '2026-10-11T14:00:00Z', original_key: 'ledger-3', coins: 200, reason: 'refund' }, 'api'));

  const r = ingestEvent(ctx, move(), 'api');
  ok(r);
  assert.equal(r.ids!.length, 5, 'the move, and two gifts: a take-back and a move row each');
  // Agency 2 keeps ledger-1 (5,00 TL, BD2 2,00); agency 1 gets ledger-2 (5,00) and 800 of ledger-3 (8,00), BD1 the same 4 %.
  const o = owed(db);
  assert.equal(o[`agency:${agency2}`], 500);
  assert.equal(o[`bd:${bd2}`], 200);
  assert.equal(o[`agency:${agency}`], 1300);
  assert.equal(o[`bd:${bd}`], 520);
  // The publisher's earning is untouched: 40 % of 500 + 500 + 1000 + 500 coins.
  assert.equal(o[`publisher:${pub}`], 2000 + 2000 + 4000 + 2000);
  const rows = db.all("SELECT type, agency_id, units, json_extract(meta, '$.coins') AS coins FROM wallet_transactions WHERE idempotency_key LIKE 'agency-reclaim-1:%' ORDER BY id");
  assert.equal(rows.shift()!.type, 'agency_move');
  assert.deepEqual(
    rows.map((x: any) => [x.type, x.agency_id, x.units, x.coins]),
    [
      ['commission_reversal', agency2, 0, 500],
      ['commission_move', agency, 0, 500],
      ['commission_reversal', agency2, 0, 800],
      ['commission_move', agency, 0, 800],
    ],
  );

  // Sent again: nothing more. A move row can't be reversed by hand.
  assert.equal(ingestEvent(ctx, move(), 'api').status, 'duplicate');
  assert.deepEqual(owed(db), o);
  const mv = db.get("SELECT id FROM wallet_transactions WHERE type = 'commission_move' ORDER BY id LIMIT 1")!;
  assert.throws(() => reverseTransaction(ctx, 'wallet', mv.id, 'Yanlış'), /ters çevrilemez/);
  // Another move of the same gifts finds nothing left in agency 2.
  ok(ingestEvent(ctx, move({ idempotency_key: 'agency-reclaim-2' }), 'api'));
  assert.deepEqual(owed(db), o);

  // Period figures follow the move: agency 1 counts the moved coins, agency 2 no longer does.
  const v = (type: 'agency' | 'bd', id: number) => calculateStatement(ctx, type, id, '2026-10-01', '2026-10-31').variables;
  const a1 = v('agency', agency);
  assert.deepEqual([a1.eligible_revenue, a1.gift_coins, a1.active_publishers], ['130', '1300', '1']);
  const a2 = v('agency', agency2);
  // ledger-1 (50,00) only; the bag gift is no commission revenue; the late refund's 200 coins left with the move.
  assert.deepEqual([a2.eligible_revenue, a2.gift_coins], ['50', '500']);
  assert.equal(v('bd', bd).eligible_revenue, '130');
  assert.equal(v('bd', bd2).eligible_revenue, '50');
});

test('ajans taşıma: eksik ya da yanlış alanlar reddedilir; uygulamanın anahtarı elle alınamaz', () => {
  const { ctx } = world();
  refused(ingestEvent(ctx, move({ agency_ref: 'ag-2' }), 'api'), /Ajans aynı/);
  refused(ingestEvent(ctx, move({ idempotency_key: 'agency-reclaim-3', since: 'dün' }), 'api'), /since/);
  refused(ingestEvent(ctx, move({ idempotency_key: 'agency-reclaim-4', publisher_ref: undefined }), 'api'), /publisher_ref/);
  refused(ingestEvent(ctx, move({ idempotency_key: 'agency-reclaim-5', from_agency_ref: undefined }), 'api'), /from_agency_ref/);
  // Nothing of hers in agency 2: the move is still recorded once (its key), with nothing moved.
  const r = ingestEvent(ctx, move({ idempotency_key: 'agency-reclaim-6' }), 'api');
  ok(r);
  assert.equal(r.ids!.length, 1);
  assert.equal(ingestEvent(ctx, move({ idempotency_key: 'agency-reclaim-6' }), 'api').status, 'duplicate');
});
