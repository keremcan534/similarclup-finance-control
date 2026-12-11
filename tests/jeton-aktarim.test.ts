// coin_transfer (the app's Jeton Noktası loading a user's coins, jeton.mjs): coins change hands with no money in it.
// Two rows at no value: out of the Jeton Noktası, into the user; no revenue, no commission. Before it the panel saw only
// the user's spends and raised "jeton bakiyesi negatif" for coins she had really been loaded (12 Dec 2026).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluateAlerts } from '../server/domain/alerts.ts';
import { ingestEvent } from '../server/domain/ledger.ts';
import { fixture, setup } from './helpers.ts';

const ok = (r: { status: string; error?: string }) => assert.equal(r.status, 'created', r.error);
const transfer = (x: object = {}) => ({ type: 'coin_transfer', idempotency_key: 'ledger-7', occurred_at: '2026-10-12T09:00:00Z', from_ref: 'point', user_ref: 'u1', coins: 3000, channel_ref: 'jeton_noktasi', ...x });
const balance = (db: any, ref: string) => Number(db.value('SELECT COALESCE(SUM(units), 0) FROM wallet_transactions WHERE user_ref = ?', ref));

test('Jeton Noktası aktarımı: jeton Noktadan kişiye geçer, değeri ve komisyonu yok; negatif bakiye uyarısı çıkmaz', () => {
  const { db, ctx } = setup();
  fixture(db);
  ok(ingestEvent(ctx, { type: 'promotion', idempotency_key: 'ledger-1', occurred_at: '2026-10-11T09:00:00Z', user_ref: 'point', coins: 3000, campaign_ref: 'toptan_ucretsiz' }, 'api'));
  ok(ingestEvent(ctx, { type: 'bonus_grant', idempotency_key: 'ledger-2', occurred_at: '2026-10-11T09:00:00Z', user_ref: 'u1', coins: 100, campaign_ref: 'hos_geldin' }, 'api'));
  ok(ingestEvent(ctx, { type: 'coin_spend', idempotency_key: 'ledger-3', occurred_at: '2026-10-13T09:00:00Z', user_ref: 'u1', coins: 544, item_ref: 'x' }, 'api'));
  const r = ingestEvent(ctx, transfer(), 'api');
  ok(r);
  assert.equal(r.ids!.length, 2);
  assert.equal(balance(db, 'u1'), 2556);
  assert.equal(balance(db, 'point'), 0);
  const rows = db.all("SELECT units, value_minor, item_ref FROM wallet_transactions WHERE type = 'coin_transfer' ORDER BY id");
  assert.deepEqual(rows.map((x: any) => [Number(x.units), Number(x.value_minor), x.item_ref]), [[-3000, 0, 'jeton_noktasi'], [3000, 0, 'jeton_noktasi']]);
  const ids = r.ids!.join(',');
  assert.equal(Number(db.value(`SELECT COUNT(*) FROM commission_allocations WHERE tx_kind = 'wallet' AND tx_id IN (${ids})`)), 0);
  evaluateAlerts(ctx, '2026-10-15');
  assert.equal(Number(db.value("SELECT COUNT(*) FROM alerts WHERE kind = 'inconsistent_balance' AND message LIKE '%negatif%'")), 0);
  // A resend is a duplicate; the same key with other content is refused.
  assert.equal(ingestEvent(ctx, transfer(), 'api').status, 'duplicate');
  assert.equal(ingestEvent(ctx, transfer({ coins: 10 }), 'api').status, 'error');
});

test('Jeton Noktası aktarımı: aynı kişiye, 0 jeton ya da eksik taraf reddedilir', () => {
  const { ctx } = setup();
  for (const x of [{ user_ref: 'point' }, { coins: 0 }, { from_ref: undefined }, { user_ref: undefined }]) assert.equal(ingestEvent(ctx, transfer({ ...x, idempotency_key: `ledger-${JSON.stringify(x)}` }), 'api').status, 'error');
});
