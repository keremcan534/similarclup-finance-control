// The panel's numbers against the live end-to-end run of 1 Dec 2026 (a local run: four Google Play purchases,
// gifts, a refund after spending, a host withdrawal of 490 TL) and the audit's worked examples (panel-findings.json,
// stats#… and numbers#…). Each test names the finding it pins; the expected figures are the right ones, the comments
// say what the panel showed before.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';

import { syncFromApp } from '../server/app-sync.ts';
import * as costs from '../server/domain/costs.ts';
import { requestRuleActivation } from '../server/domain/governance.ts';
import { ingestEvent, reverseTransaction } from '../server/domain/ledger.ts';
import * as reports from '../server/domain/reports.ts';
import { agencyContribution, catalogReport, summary, unitEconomics } from '../server/domain/reports.ts';
import { project, parseInputs } from '../server/domain/simulation.ts';
import * as statements from '../server/domain/statements.ts';
import { addAdjustment, approveStatement, calculateAll, calculateStatement, partyFinance, periodVariables } from '../server/domain/statements.ts';
import { fixture, giftRule, rule, setup } from './helpers.ts';

const ok = (r: { status: string; error?: string }) => assert.notEqual(r.status, 'error', r.error);
const balance = (db: any, user: string) => db.value('SELECT COALESCE(SUM(units),0) FROM wallet_transactions WHERE user_ref = ?', user);

// ---- the live run's panel set-up (panel-e2e/run-all.sh) -------------------------------------------------------------
// Channels google/apple/jeton_noktasi, Google 15 %, KDV 20 % inclusive, 1 COIN = 0.22 TRY, USD/TRY 50.62, the agency
// "Deneme Ajans" (the app's id ag-1, rate 0.5) and AJANS_HEDIYE (10 % of coin_value to tx_agency).
function e2e(now = '2026-12-02T09:00:00.000Z') {
  const env = setup(now);
  const { db, ctx } = env;
  db.run("INSERT INTO payment_channels (code, name, kind) VALUES ('google', 'Google Play', 'store'), ('apple', 'App Store', 'store'), ('jeton_noktasi', 'Jeton Noktası', 'bank')");
  db.run("INSERT INTO channel_fee_versions (channel_id, percent, currency, valid_from) VALUES (1, '15', 'TRY', '2026-01-01')");
  db.run("INSERT INTO tax_configurations (name, applies_to, percent, inclusive, valid_from) VALUES ('KDV', 'purchase', '20', 1, '2026-01-01')");
  db.run("INSERT INTO unit_valuations (unit, currency, value_per_unit, purpose, valid_from) VALUES ('COIN', 'TRY', '0.22', 'revenue', '2026-01-01')");
  db.run("INSERT INTO exchange_rates (base, quote, rate, valid_from) VALUES ('USD', 'TRY', '50.62', '2026-01-01')");
  const agency = db.run("INSERT INTO agencies (code, name, app_id, app_rate) VALUES ('DENEME', 'Deneme Ajans', 'ag-1', 0.5)").id;
  rule(ctx, 'AJANS_HEDIYE', giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '10' }));
  return { ...env, agency };
}
const AT = '2026-12-01T22:00:00Z'; // 01:00 Türkiye time on 2 Dec, as in the live run
const buy = (n: number, user: string, tl: string, coins: number, bonus = 0) => {
  const out: any[] = [{ type: 'purchase', idempotency_key: `purchase-${n}`, occurred_at: AT, user_ref: user, channel: 'google', amount: tl, currency: 'TRY', coins, product_ref: `coins_${coins}` }];
  if (bonus) out.push({ type: 'bonus_grant', idempotency_key: `purchase-${n}-bonus`, occurred_at: AT, user_ref: user, coins: bonus, campaign_ref: 'ilk_alim_hediyesi' });
  return out;
};
const giftEv = (id: number, from: string, to: string, coins: number, extra: object = {}) => ({ type: 'gift', idempotency_key: `ledger-${id}`, occurred_at: AT, sender_ref: from, publisher_ref: to, gift_ref: 'g', coins, ...extra });
const PHASE_A = [...buy(1, 'B1', '2200.00', 10000), ...buy(2, 'B1', '220.00', 1000, 1000), ...buy(3, 'B2', '1100.00', 5000, 2500), ...buy(4, 'B2', '2200.00', 10000)];

test('stats#20: mağaza iadesi, satıştaki yüzde kesintiyi de geri alır (e2e: kesinti 528,00, net gelir 2.405,33)', () => {
  const { db, ctx } = e2e();
  for (const e of PHASE_A) ok(ingestEvent(ctx, e, 'api'));
  ok(ingestEvent(ctx, { type: 'refund', idempotency_key: 'refund-4', occurred_at: AT, original_key: 'purchase-4', reason: 'Mağaza iadesi' }, 'api'));
  const s = summary(db, '2026-12-02', '2026-12-02', '2026-12-02');
  assert.equal(s.revenue.gross_sales, 572000n);
  assert.equal(s.revenue.refunds, -220000n);
  assert.equal(s.revenue.taxes, 58667n); // 953.34 − 366.67
  assert.equal(s.revenue.channel_fees, 52800n, 'the 330.00 fee of the refunded 2,200 TL purchase comes back (was 858.00)');
  assert.equal(s.totals.net_revenue, 240533n, 'was 2,075.33');
  // A channel that does not give its fee back (a version marked so) keeps it, as before.
  db.run('UPDATE channel_fee_versions SET refund_returns_fee = 0');
  ok(ingestEvent(ctx, { type: 'refund', idempotency_key: 'refund-1', occurred_at: AT, original_key: 'purchase-1' }, 'api'));
  assert.equal(db.value("SELECT fee_minor FROM financial_transactions WHERE idempotency_key = 'refund-1'"), 0);
});

test('numbers#0: iade, uygulamanın gerçekten geri aldığı jetonları düşer (e2e: B2 bakiyesi 0, −3.499 değil)', () => {
  const { db, ctx } = e2e();
  for (const e of [...buy(3, 'B2', '1100.00', 5000, 2500), ...buy(4, 'B2', '2200.00', 10000)]) ok(ingestEvent(ctx, e, 'api'));
  ok(ingestEvent(ctx, giftEv(12, 'B2', 'H2', 9999), 'api'));
  ok(ingestEvent(ctx, giftEv(13, 'B2', 'H1', 1000), 'api'));
  // The app could take back 6,501 coins; 3,499 had already become diamonds.
  ok(ingestEvent(ctx, { type: 'refund', idempotency_key: 'refund-4', occurred_at: AT, original_key: 'purchase-4', coins_recovered: 6501 }, 'api'));
  assert.equal(balance(db, 'B2'), 0, 'the panel showed −3,499');
  assert.equal(db.value("SELECT units FROM wallet_transactions WHERE idempotency_key = 'refund-4:coins'"), -6501);
});

test('stats#12: iade, alımla gelen hediye jetonlarını da (ilk alım, ek, kampanya) geri alır', () => {
  const { db, ctx } = e2e();
  for (const e of buy(2, 'B1', '220.00', 1000, 1000)) ok(ingestEvent(ctx, e, 'api'));
  // Nothing spent: the app takes back the pack and its 1,000-coin first-purchase gift.
  ok(ingestEvent(ctx, { type: 'refund', idempotency_key: 'refund-2', occurred_at: AT, original_key: 'purchase-2', coins_recovered: 2000 }, 'api'));
  assert.equal(balance(db, 'B1'), 0, 'the bonus stayed: 1,000');
  // An older app's refund (no coins_recovered): the pack's coins, as before.
  for (const e of buy(5, 'B5', '220.00', 1000, 1000)) ok(ingestEvent(ctx, e, 'api'));
  ok(ingestEvent(ctx, { type: 'refund', idempotency_key: 'refund-5', occurred_at: AT, original_key: 'purchase-5' }, 'api'));
  assert.equal(balance(db, 'B5'), 1000);
  // A refund that took back nothing writes no coin row.
  for (const e of buy(6, 'B6', '220.00', 1000)) ok(ingestEvent(ctx, e, 'api'));
  ok(ingestEvent(ctx, { type: 'refund', idempotency_key: 'refund-6', occurred_at: AT, original_key: 'purchase-6', coins_recovered: 0 }, 'api'));
  assert.equal(db.value("SELECT COUNT(*) FROM wallet_transactions WHERE idempotency_key = 'refund-6:coins'"), 0);
  for (const e of buy(7, 'B7', '220.00', 1000)) ok(ingestEvent(ctx, e, 'api'));
  assert.match(ingestEvent(ctx, { type: 'refund', idempotency_key: 'refund-7', occurred_at: AT, original_key: 'purchase-7', coins_recovered: -1 }, 'api').error ?? '', /coins_recovered/);
});

test('stats#3: iadeyle geri alınan hediye elması yayıncının gelirinden ve ajans komisyonundan düşer', () => {
  const { db, ctx, agency } = e2e();
  ok(ingestEvent(ctx, giftEv(11, 'B1', 'H1', 5000, { agency_ref: 'ag-1' }), 'api'));
  ok(ingestEvent(ctx, giftEv(13, 'B2', 'H1', 1000, { agency_ref: 'ag-1' }), 'api'));
  // The refund of B2's pack took 1,000 locked diamonds back from H1 (app: income_events −1000).
  const r = ingestEvent(ctx, { type: 'gift_reversal', idempotency_key: 'ledger-21', occurred_at: AT, original_key: 'ledger-13', coins: 1000, reason: 'İade: hediye elması geri alındı' }, 'api');
  ok(r);
  const row = agencyContribution(db, '2026-12-02', '2026-12-02').rows.find((x: any) => x.id === agency)!;
  assert.equal(row.revenue, 110000n, 'the panel kept 1,320.00');
  assert.equal(row.agency_commission, 11000n, 'the panel kept 132.00');
  const pub = db.value<number>("SELECT id FROM publishers WHERE external_id = 'H1'")!;
  assert.equal(periodVariables(db, 'publisher', pub, '2026-12-02', '2026-12-02', 'TRY').gift_coins, 5000n * 10n ** 12n);
  // Repeating is harmless; more than the gift had is refused.
  assert.equal(ingestEvent(ctx, { type: 'gift_reversal', idempotency_key: 'ledger-21', occurred_at: AT, original_key: 'ledger-13', coins: 1000, reason: 'İade: hediye elması geri alındı' }, 'api').status, 'duplicate');
  assert.match(ingestEvent(ctx, { type: 'gift_reversal', idempotency_key: 'ledger-22', occurred_at: AT, original_key: 'ledger-13', coins: 1 }, 'api').error!, /kalan/);
  assert.match(ingestEvent(ctx, { type: 'gift_reversal', idempotency_key: 'ledger-23', occurred_at: AT, original_key: 'ledger-99', coins: 1 }, 'api').error!, /bulunamadı/);
});

test('stats#4: hediyedeki ajans (agency_ref) saatlik eşitlemeyi beklemeden kullanılır (e2e: Deneme Ajans 1.430,00)', () => {
  const { db, ctx, agency } = e2e();
  // H1 joined the agency in the app at 22:03; the panel's roster hasn't run yet, so H1 is unknown here.
  for (const [id, coins] of [[11, 5000], [13, 1000], [32, 500]]) ok(ingestEvent(ctx, giftEv(id, 'B1', 'H1', coins, { agency_ref: 'ag-1' }), 'api'));
  const row = agencyContribution(db, '2026-12-02', '2026-12-02').rows.find((x: any) => x.id === agency)!;
  assert.equal(row.revenue, 143000n, 'the panel showed 0 (110.00 after the sync)');
  assert.equal(row.agency_commission, 14300n);
  // An agency the panel doesn't know yet is opened from the app's id; the roster sync fills its name later.
  ok(ingestEvent(ctx, giftEv(40, 'B1', 'H9', 1000, { agency_ref: 'ag-7' }), 'api'));
  const ag7 = db.get("SELECT * FROM agencies WHERE app_id = 'ag-7'")!;
  assert.equal(db.value("SELECT agency_id FROM wallet_transactions WHERE idempotency_key = 'ledger-40:recv'"), ag7.id);
  assert.equal(db.value("SELECT COUNT(*) FROM commission_allocations WHERE beneficiary_type = 'agency' AND beneficiary_id = ?", ag7.id), 1);
  // agency_ref null: the app says the streamer had no agency, whatever the roster still says.
  db.run("UPDATE publishers SET agency_id = ? WHERE external_id = 'H1'", agency);
  ok(ingestEvent(ctx, giftEv(41, 'B1', 'H1', 1000, { agency_ref: null }), 'api'));
  assert.equal(db.value("SELECT agency_id FROM wallet_transactions WHERE idempotency_key = 'ledger-41:recv'"), null);
  // An older app's gift (no agency_ref): the roster's agency, as before.
  ok(ingestEvent(ctx, giftEv(42, 'B1', 'H1', 1000), 'api'));
  assert.equal(db.value("SELECT agency_id FROM wallet_transactions WHERE idempotency_key = 'ledger-42:recv'"), agency);
});

test('stats#4: uygulamadan eşitleme, hediyeden açılan ajansa uygulamadaki kodunu ve adını verir (geçmişi aynı satırda kalır)', async () => {
  const { db, ctx } = e2e();
  ok(ingestEvent(ctx, giftEv(40, 'B1', 'H9', 1000, { agency_ref: 'ag-7' }), 'api'));
  const before = db.get("SELECT id, code FROM agencies WHERE app_id = 'ag-7'")!;
  assert.equal(before.code, 'APP-ag-7');
  const roster = { agencies: [{ id: 'ag-7', code: 'YILDIZ', name: 'Yıldız Ajans', status: 'approved', parentId: null, bd: null, rate: 0.4 }], bds: [], streamers: [{ id: 'H9', name: 'Yayıncı H9', publicNo: null, agencyId: 'ag-7' }] };
  const server = createServer((_req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(roster)));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    await syncFromApp(ctx, { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, key: 'k'.repeat(40) });
  } finally {
    server.close();
  }
  const after = db.get("SELECT id, code, name, app_rate FROM agencies WHERE app_id = 'ag-7'")!;
  assert.deepEqual([after.id, after.code, after.name, after.app_rate], [before.id, 'YILDIZ', 'Yıldız Ajans', 0.4]);
  assert.equal(db.value("SELECT agency_id FROM publishers WHERE external_id = 'H9'"), before.id);
});

test('play_money: test jetonuyla gönderilen hediye ve arama yayıncıya, ajansa ve BD’ye kazanç yazmaz', () => {
  const { db, ctx } = e2e();
  ok(ingestEvent(ctx, { type: 'promotion', idempotency_key: 'ledger-30', occurred_at: AT, user_ref: 'B3', coins: 2000, campaign_ref: 'test_satin_alma' }, 'api'));
  ok(ingestEvent(ctx, giftEv(32, 'B3', 'H1', 500, { agency_ref: 'ag-1', play_money: true }), 'api'));
  ok(ingestEvent(ctx, { type: 'call', idempotency_key: 'ledger-33', occurred_at: AT, user_ref: 'B3', publisher_ref: 'H1', coins: 50, minutes: '1', kind: 'voice', agency_ref: 'ag-1', play_money: true }, 'api'));
  assert.equal(balance(db, 'B3'), 1450, 'the sender still spent the coins');
  assert.equal(db.value("SELECT COUNT(*) FROM wallet_transactions WHERE type IN ('gift_receive','call_earning')"), 0);
  assert.equal(db.value('SELECT COUNT(*) FROM commission_allocations'), 0);
  assert.equal(ingestEvent(ctx, giftEv(32, 'B3', 'H1', 500, { agency_ref: 'ag-1', play_money: true }), 'api').status, 'duplicate');
});

test('stats#23: uygulamada yapılan ödeme ödenen kartlarına, bekleyen hakedişe ve hakedişe yansır (e2e: 490,00)', () => {
  const { db, ctx } = e2e();
  rule(ctx, 'YAYINCI', giftRule({ type: 'publisher', from: 'tx_publisher' }, { type: 'percent', percent: '40' }), 'publisher');
  ok(ingestEvent(ctx, giftEv(12, 'B2', 'H2', 9999), 'api')); // 2,199.78 × 40 % = 879.91
  ok(ingestEvent(ctx, giftEv(14, 'B1', 'H2', 3999), 'api')); // 879.78 × 40 % = 351.91
  const pay = { type: 'payout', idempotency_key: 'withdrawal-1', occurred_at: AT, beneficiary_type: 'publisher', party_ref: 'H2', amount: '490.00', currency: 'TRY', diamonds: 10000 };
  ok(ingestEvent(ctx, pay, 'api'));
  assert.equal(ingestEvent(ctx, pay, 'api').status, 'duplicate');
  const s = summary(db, '2026-12-02', '2026-12-02', '2026-12-02');
  assert.equal(s.totals.expense_paid, 49000n, 'the panel showed 0.00');
  assert.equal(s.totals.commissions_paid, 49000n);
  assert.equal(s.totals.pending_publisher, 123182n - 49000n, 'paid in the app is no longer owed');
  const h2 = db.value<number>("SELECT id FROM publishers WHERE external_id = 'H2'")!;
  const st = calculateStatement(ctx, 'publisher', h2, '2026-12-01', '2026-12-31');
  assert.deepEqual(st.lines.map((l) => [l.kind, l.amount_minor]), [['commission', 123182n], ['app_payout', -49000n]]);
  assert.equal(summary(db, '2026-12-02', '2026-12-02', '2026-12-02').totals.pending_publisher, 74182n, 'counted once: in the statement');
  // An agency payout from the app, to the agency the app's id names.
  ok(ingestEvent(ctx, { type: 'payout', idempotency_key: 'agency-payout-1', occurred_at: AT, beneficiary_type: 'agency', party_ref: 'ag-1', amount: '122.50', currency: 'TRY', diamonds: 2500 }, 'api'));
  assert.equal(summary(db, '2026-12-02', '2026-12-02', '2026-12-02').totals.pending_agency, -12250n);
  assert.match(ingestEvent(ctx, { ...pay, idempotency_key: 'withdrawal-2', beneficiary_type: 'bd' }, 'api').error!, /beneficiary_type/);
  assert.match(ingestEvent(ctx, { ...pay, idempotency_key: 'withdrawal-3', amount: '0' }, 'api').error!, /pozitif/);
});

// ---- hakediş -------------------------------------------------------------------------------------------------------
function book() {
  const env = setup('2026-12-02T09:00:00.000Z');
  const f = fixture(env.db); // coin 0.10 TRY
  rule(env.ctx, 'PUB', giftRule({ type: 'publisher', from: 'tx_publisher' }, { type: 'percent', percent: '40' }), 'publisher');
  const fm = env.as('finance_manager', 'fm@test.local');
  let n = 0;
  // 12,500 coins = 1,250 TL of gifts = 500 TL of publisher commission.
  const giftAt = (at: string, publisher = 'u100', coins = 12500) => ok(ingestEvent(env.ctx, { type: 'gift', idempotency_key: `g${++n}`, occurred_at: at, sender_ref: 'x', publisher_ref: publisher, gift_ref: 'ROSE', coins }, 'api'));
  return { ...env, f, fm, giftAt };
}

test('stats#14: aynı tarafın çakışan hakediş dönemi reddedilir; komisyon iki kez ödenmez', () => {
  const { db, ctx, f, giftAt } = book();
  giftAt('2026-11-03T10:00:00Z');
  assert.equal(calculateStatement(ctx, 'publisher', f.pub, '2026-11-02', '2026-11-08').total_minor, 50000n);
  assert.throws(() => calculateStatement(ctx, 'publisher', f.pub, '2026-11-01', '2026-11-30'), /çakışıyor/);
  assert.equal(summary(db, '2026-11-01', '2026-11-30', '2026-12-02').totals.pending_publisher, 50000n, 'was 1,000.00');
  // Recalculating the same period is still allowed.
  assert.equal(calculateStatement(ctx, 'publisher', f.pub, '2026-11-02', '2026-11-08').total_minor, 50000n);
});

test('stats#15: onaylanmış döneme geç gelen hediyenin komisyonu sonraki hakedişe girer ve bekleyende görünür', () => {
  const { db, ctx, f, fm, giftAt, setNow } = book();
  setNow('2026-12-01T09:00:00.000Z');
  giftAt('2026-11-10T10:00:00Z');
  const nov = calculateStatement(ctx, 'publisher', f.pub, '2026-11-01', '2026-11-30');
  approveStatement(fm, nov.id);
  // 30 Nov 23:50 Türkiye time, arriving on 2 Dec: booked on 30 Nov.
  setNow('2026-12-02T09:00:00.000Z');
  giftAt('2026-11-30T20:50:00Z');
  assert.equal(db.value("SELECT booked_on FROM wallet_transactions WHERE idempotency_key = 'g2:recv'"), '2026-11-30');
  assert.equal(summary(db, '2026-12-01', '2026-12-02', '2026-12-02').totals.pending_publisher, 100000n, 'Nov approved 500 + late 500 (was 500)');
  const dec = calculateStatement(ctx, 'publisher', f.pub, '2026-12-01', '2026-12-31');
  assert.equal(dec.total_minor, 50000n, 'the December statement pays it (was 0)');
  assert.match(dec.lines[0].description, /önceki dönem/);
  assert.equal(summary(db, '2026-12-01', '2026-12-02', '2026-12-02').totals.pending_publisher, 100000n, 'still counted once');
});

test('stats#16: hakedişi olmayan (eşleşmemiş) yayıncının komisyonu bekleyenden düşmez', () => {
  const { db, ctx, giftAt } = book();
  giftAt('2026-11-10T10:00:00Z', 'u100'); // active publisher
  giftAt('2026-11-10T10:00:00Z', 'u999'); // a gift receiver outside any agency: "Eşleşmemiş"
  calculateAll(ctx, 'publisher', '2026-11-01', '2026-11-30');
  const s = summary(db, '2026-11-01', '2026-11-30', '2026-12-02');
  assert.equal(s.commissions.by_beneficiary.publisher, 100000n);
  assert.equal(s.totals.pending_publisher, 100000n, 'was 500.00');
});

test('stats#17: devredilen negatif hakediş bekleyenden iki kez düşülmez (Ekim −500, Kasım 1.500 → 1.500)', () => {
  const { db, ctx, f, fm, giftAt } = book();
  giftAt('2026-10-10T10:00:00Z', 'u100', 5000); // 200 TL
  addAdjustment(ctx, { party_type: 'publisher', party_id: f.pub, amount_minor: -70000n, currency: 'TRY', kind: 'deduction', reason: 'Kesinti', booked_on: '2026-10-20' });
  const oct = calculateStatement(ctx, 'publisher', f.pub, '2026-10-01', '2026-10-31');
  assert.equal(oct.total_minor, -50000n);
  approveStatement(fm, oct.id);
  giftAt('2026-11-10T10:00:00Z', 'u100', 50000); // 2,000 TL
  const nov = calculateStatement(ctx, 'publisher', f.pub, '2026-11-01', '2026-11-30');
  assert.equal(nov.total_minor, 150000n);
  approveStatement(fm, nov.id);
  const s = summary(db, '2026-11-01', '2026-11-30', '2026-12-02');
  assert.equal(s.totals.pending_publisher, 150000n, 'was 1,000.00');
  assert.equal(s.obligations.approved_unpaid, 150000n);
  assert.equal(partyFinance(db, 'publisher', f.pub, '2026-10-01', '2026-11-30').pending_minor, 150000n);
});

test('stats#25: aylık maaş ve garanti haftalık hakedişte gün oranıyla bölünür (23–29 Kasım: maaş 2.333,33)', () => {
  const { db, ctx, f, giftAt } = book();
  db.run("INSERT INTO contracts (party_type, party_id, kind, currency, fixed_salary_minor, starts_on) VALUES ('agency', ?, 'maaşlı', 'TRY', 1000000, '2026-01-01')", f.agency);
  const week = calculateStatement(ctx, 'agency', f.agency, '2026-11-23', '2026-11-29');
  assert.equal(week.lines.find((l) => l.kind === 'salary')!.amount_minor, 233333n, 'was 10,000.00 every week');
  // Monthly guarantee 15,000; 2,000 earned in the week → the week's share of the guarantee is 3,500.
  db.run("INSERT INTO contracts (party_type, party_id, kind, currency, min_guarantee_minor, starts_on) VALUES ('publisher', ?, 'garanti', 'TRY', 1500000, '2026-01-01')", f.pub);
  giftAt('2026-11-24T10:00:00Z', 'u100', 50000);
  const pw = calculateStatement(ctx, 'publisher', f.pub, '2026-11-23', '2026-11-29');
  assert.equal(pw.lines.find((l) => l.kind === 'min_guarantee_topup')!.amount_minor, 150000n, 'was 13,000.00');
  // A whole month and a contract starting mid-month: as before.
  assert.equal(calculateStatement(ctx, 'agency', f.agency, '2026-10-01', '2026-10-31').lines.find((l) => l.kind === 'salary')!.amount_minor, 1000000n);
});

test('stats#31: yayıncı raporunda ödenen ve bekleyen seçili dönemindir; eşleşmemiş yayıncı da listelenir', () => {
  const { db, ctx, f, fm, giftAt, setNow } = book();
  setNow('2026-12-01T09:00:00.000Z');
  giftAt('2026-11-10T10:00:00Z');
  const nov = calculateStatement(ctx, 'publisher', f.pub, '2026-11-01', '2026-11-30');
  approveStatement(fm, nov.id);
  statements.recordPayout(fm, nov.id, { amount_minor: 50000n, paid_on: '2026-12-01', method: 'havale', reference: null, idempotency_key: 'k1' });
  setNow('2026-12-02T09:00:00.000Z');
  giftAt('2026-12-01T10:00:00Z', 'u999');
  assert.equal(partyFinance(db, 'publisher', f.pub, '2026-12-01', '2026-12-02').paid_minor, 0n, 'November’s payment is not December’s (was 500.00)');
  const rows = (statements as any).partyReport?.(db, 'publisher', '2026-12-01', '2026-12-02', null) ?? [];
  assert.ok(rows.some((r: any) => r.external_id === 'u999'), 'an unmapped gift receiver is listed');
});

// ---- raporlar ------------------------------------------------------------------------------------------------------
test('stats#18: bu ayın kullanım bazlı servis maliyeti iki kez oranlanmaz (1–15 Aralık: 15.000,00)', () => {
  const { db, ctx } = setup('2026-12-16T09:00:00.000Z');
  db.run("INSERT INTO service_providers (code, name, category) VALUES ('oracle', 'Oracle', 'Sesli oda altyapısı')");
  db.run("INSERT INTO cost_tariffs (provider_id, service, unit, currency, unit_price, valid_from) VALUES (1, 'oda_dinleyen_dk', 'dk', 'TRY', '0.01', '2026-01-01')");
  for (let d = 1; d <= 15; d++) {
    const day = `2026-12-${String(d).padStart(2, '0')}`;
    ok(ingestEvent(ctx, { type: 'usage', idempotency_key: `usage-${day}`, occurred_at: `${day}T20:59:59Z`, provider_code: 'oracle', service: 'oda_dinleyen_dk', quantity: '100000', period: '2026-12' }, 'api'));
  }
  assert.equal(summary(db, '2026-12-01', '2026-12-15', '2026-12-15').totals.technical_services, 1500000n, 'was 7,258.06');
  // The first week alone: its own usage, 7,000.00.
  assert.equal(summary(db, '2026-12-01', '2026-12-07', '2026-12-07').totals.technical_services, 700000n);
  // A fixed monthly fee is still shared by days.
  db.run("INSERT INTO cost_tariffs (provider_id, service, unit, currency, fixed_monthly_minor, valid_from) VALUES (1, 'sunucu', 'ay', 'TRY', 310000, '2026-01-01')");
  assert.equal(summary(db, '2026-12-01', '2026-12-15', '2026-12-15').totals.technical_services, 1500000n + 150000n);
});

test('stats#19: ay sonu nakit tahmini ay sonundan sonra gelecek mağaza parasını saymaz (820,00)', () => {
  const { db, ctx } = setup('2026-12-02T09:00:00.000Z');
  fixture(db); // Google: 15 %, 30 days to settle
  const acc = db.run("INSERT INTO cash_accounts (name, currency) VALUES ('Banka', 'TRY')").id;
  db.run("INSERT INTO cash_snapshots (account_id, as_of, balance_minor) VALUES (?, '2026-12-01', 0)", acc);
  for (const [k, at] of [['p1', '2026-12-01T09:00:00Z'], ['p2', '2026-12-02T09:00:00Z']])
    ok(ingestEvent(ctx, { type: 'purchase', idempotency_key: k, occurred_at: at, user_ref: 'u1', channel: 'google', amount: '1200.00', currency: 'TRY', coins: 1000 }, 'api'));
  const s = summary(db, '2026-12-01', '2026-12-02', '2026-12-02');
  assert.equal(s.totals.month_end_cash_forecast, 82000n, 'the 2 Dec purchase arrives on 1 Jan (was 1,640.00)');
});

test('stats#24 ve numbers#1: ajans katkısı brüt jeton değeriyle olduğunu söyler ve uygulamanın oranını gösterir', () => {
  const { db } = e2e();
  const row = agencyContribution(db, '2026-12-01', '2026-12-31').rows[0] as any;
  assert.equal(row.app_rate, 0.5, 'the rate the app pays the agency, next to the panel’s own rules');
  const page = readFileSync(new URL('../web/pages/reports.js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /label: 'Net katkı'/);
  assert.match(page, /brüt jeton değeri/);
  assert.match(readFileSync(new URL('../web/pages/parties.js', import.meta.url), 'utf8'), /Şirkete katkı \(brüt jeton değeriyle\)/);
});

test('stats#26: oda ve arama dakikaları uygulamanın servis adlarıyla sayılır (1.402.000 dk, saatlik 0,64)', () => {
  const { db, ctx } = setup('2026-12-02T09:00:00.000Z');
  db.run("INSERT INTO service_providers (code, name, category) VALUES ('oracle', 'Oracle', 'Sesli oda altyapısı')");
  db.run("INSERT INTO cost_tariffs (provider_id, service, unit, currency, fixed_monthly_minor, valid_from) VALUES (1, 'oda_konusan_dk', 'dk', 'TRY', 1500000, '2026-01-01')");
  for (const [svc, q] of [['oda_konusan_dk', '400000'], ['oda_dinleyen_dk', '1000000'], ['sesli_gorusme_dk', '2000'], ['goruntulu_gorusme_dk', '600']])
    ok(ingestEvent(ctx, { type: 'usage', idempotency_key: `u-${svc}`, occurred_at: '2026-11-20T20:59:59Z', provider_code: 'oracle', service: svc, quantity: q, period: '2026-11' }, 'api'));
  const u = unitEconomics(db, '2026-11-01', '2026-11-30') as any;
  assert.equal(u.voice_minutes, '1402000', 'was 0');
  assert.equal(u.voice_cost_per_hour, '0.64', 'was —');
  assert.equal(u.room_minutes, '1400000');
  assert.equal(u.video_minutes, '600');
});

test('stats#27: yeni ödeyen başına kazanım gideri ilk kez ödeyenlere bölünür; ARPPU Jeton Noktası toptanını ayırır', () => {
  const { db, ctx } = setup('2026-12-02T09:00:00.000Z');
  fixture(db);
  db.run("INSERT INTO payment_channels (code, name, kind) VALUES ('jeton_noktasi', 'Jeton Noktası', 'bank')");
  const p = (k: string, user: string, at: string, channel = 'google', amount = '120.00') => ok(ingestEvent(ctx, { type: 'purchase', idempotency_key: k, occurred_at: at, user_ref: user, channel, amount, currency: 'TRY', coins: 1000 }, 'api'));
  p('p0', 'B1', '2026-10-10T10:00:00Z'); // B1 paid before November
  p('p1', 'B1', '2026-11-10T10:00:00Z');
  p('p2', 'B2', '2026-11-10T10:00:00Z'); // the only new payer
  p('p3', 'JN1', '2026-11-10T10:00:00Z', 'jeton_noktasi', '10000.00'); // wholesale
  db.run("INSERT INTO expense_records (category_id, description, nature, currency, amount_minor, tx_date, accrual_date) VALUES ((SELECT id FROM expense_categories WHERE name = 'Kullanıcı kazanımı'), 'Reklam', 'variable', 'TRY', 100000, '2026-11-10', '2026-11-10')");
  const u = unitEconomics(db, '2026-11-01', '2026-11-30') as any;
  assert.equal(u.acquisition_cost_per_new_payer, '1000.00', 'was 333.33 (all three buyers)');
  assert.equal(u.paying_users, 2);
  assert.equal(u.arppu, '82.00', 'store net 164.00 / 2 (wholesale shown apart)');
  assert.equal(u.wholesale_buyers, 1);
});

test('stats#28: elle ters çevrilen hediye ajans gelirinden ve dönem hedefinden düşer', () => {
  const { db, ctx } = setup();
  const f = fixture(db);
  rule(ctx, 'AG', giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '10' }));
  ok(ingestEvent(ctx, { type: 'gift', idempotency_key: 'g1', occurred_at: '2026-10-10T10:00:00Z', sender_ref: 'x', publisher_ref: 'u100', gift_ref: 'ROSE', coins: 10000 }, 'api'));
  reverseTransaction(ctx, 'wallet', db.value<number>("SELECT id FROM wallet_transactions WHERE idempotency_key = 'g1:recv'")!, 'Hatalı hediye');
  const row = agencyContribution(db, '2026-10-01', '2026-10-31').rows.find((x: any) => x.id === f.agency)!;
  assert.equal(row.revenue, 0n, 'was 1,000.00');
  assert.equal(row.net_contribution, 0n);
  const v = periodVariables(db, 'agency', f.agency, '2026-10-01', '2026-10-31', 'TRY');
  assert.equal(v.eligible_revenue, 0n);
  assert.equal(v.gift_coins, 0n);
});

test('stats#29: oyunun geliri coin_spend turlarından gelir', () => {
  const { db, ctx } = setup();
  fixture(db);
  db.run("INSERT INTO catalog_items (kind, code, name, per_use_cost) VALUES ('game', 'api:bulmaca', 'Bulmaca', '0.05')");
  for (let i = 0; i < 100; i++) ok(ingestEvent(ctx, { type: 'coin_spend', idempotency_key: `s${i}`, occurred_at: '2026-10-10T10:00:00Z', user_ref: 'u1', coins: 500, item_ref: 'api:bulmaca' }, 'api'));
  const it = catalogReport(db, '2026-10-01', '2026-10-31').items.find((x: any) => x.code === 'api:bulmaca')!;
  assert.equal(it.revenue, 500000n, 'was 0');
  assert.equal(it.net_contribution, 499500n);
});

test('stats#30 ve numbers#2: kural Türkiye gece yarısında başlar; gece 00–03 arası “hemen” reddedilmez', () => {
  const { db, ctx, setNow } = e2e('2026-12-01T21:57:00.000Z'); // 00:57 Türkiye time on 2 Dec
  db.run("INSERT INTO settings (key, value) VALUES ('dual_control', '0') ON CONFLICT(key) DO UPDATE SET value = '0'");
  const draft = (code: string) => {
    const id = db.run("INSERT INTO commission_rules (code, name, category) VALUES (?, ?, 'agency')", code, code).id;
    return db.run("INSERT INTO commission_rule_versions (rule_id, version, config, valid_from, status) VALUES (?, 1, ?, '2026-12-01T00:00:00.000Z', 'draft')", id, JSON.stringify(giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '10' }, { filters: { item_refs: [code] } }))).id;
  };
  assert.equal(requestRuleActivation(ctx, draft('HEMEN'), null).status, 'executed', 'was refused as backdated');
  const from = (code: string) => db.value("SELECT valid_from FROM commission_rule_versions v JOIN commission_rules r ON r.id = v.rule_id WHERE r.code = ?", code);
  // "From 2 Dec" asked at 00:57 on 2 Dec: from now (its midnight has passed; booked gifts are not recalculated).
  requestRuleActivation(ctx, draft('YARIN'), '2026-12-02');
  assert.equal(from('YARIN'), '2026-12-01T21:57:00.000Z', 'was 2026-12-02 (03:00 Türkiye time)');
  // A later day starts at its Türkiye midnight, 21:00 UTC the day before.
  requestRuleActivation(ctx, draft('SONRA'), '2026-12-03');
  assert.equal(from('SONRA'), '2026-12-02T21:00:00.000Z');
  // A gift at 01:20 Türkiye time on 2 Dec gets the new rule: 10 % × 500 × 0.22 = 11.00.
  setNow('2026-12-01T22:30:00.000Z');
  ok(ingestEvent(ctx, { ...giftEv(50, 'B1', 'H1', 500, { agency_ref: 'ag-1' }), gift_ref: 'YARIN', occurred_at: '2026-12-01T22:20:00Z' }, 'api'));
  assert.equal(db.value("SELECT SUM(a.amount_minor) FROM commission_allocations a JOIN commission_rule_versions v ON v.id = a.rule_version_id JOIN commission_rules r ON r.id = v.rule_id WHERE r.code = 'YARIN'"), 1100);
  assert.throws(() => requestRuleActivation(ctx, draft('DUN'), '2026-12-01'), /geriye dönük/);
});

test('stats#32: ödenmiş olarak girilen fatura ödenen gidere yazılır', () => {
  const { db, ctx } = setup('2026-11-20T09:00:00.000Z');
  db.run("INSERT INTO service_providers (code, name, category) VALUES ('oracle', 'Oracle', 'Sunucu')");
  assert.equal(typeof (costs as any).createInvoice, 'function', 'invoice creation lives in costs.ts');
  (costs as any).createInvoice(ctx, { provider_id: 1, period: '2026-11', invoice_no: 'OR-1', currency: 'TRY', amount: '3000.00', paid_on: '2026-11-05' });
  assert.equal(summary(db, '2026-11-01', '2026-11-30', '2026-11-20').totals.expense_paid, 300000n);
});

test('stats#33: simülasyonda komisyon matrahı defterdeki gibi hediyeye giden jetonların brüt değeri', () => {
  const p = project(parseInputs({ users: '1000', dau_percent: '100', paying_percent: '10', arppu: '1000', refund_percent: '0', gift_percent: '80', agency_percent: '10' }));
  assert.equal(p.gross_revenue, '100000.00');
  assert.equal(p.commissions.agency, '8000.00', 'was 5,466.67 (net revenue × 80 %)');
});

test('stats#35 ve stats#40: ajans ödemesi elmasla yazılır; rapor kırılımı seviye payını da gösterir', () => {
  const fin = readFileSync(new URL('../web/pages/app-finance.js', import.meta.url), 'utf8');
  assert.doesNotMatch(fin, /p\.currency === 'diamond'/, 'agency_payouts.currency is USD or TRY, never diamond');
  assert.match(fin, /num\(p\.amount\)\} elmas/);
  assert.match(readFileSync(new URL('../web/pages/app-agencies.js', import.meta.url), 'utf8'), /seviye \$\{dia\(d\.totals\.level\)\}/);
});

test('numbers#3 ve numbers#5: aktif kullanıcı hediye alanı da sayar (e2e: 5); son 1 saat iki defteri de sayar', () => {
  const { db, ctx } = e2e();
  for (const e of PHASE_A) ok(ingestEvent(ctx, e, 'api'));
  for (const g of [giftEv(11, 'B1', 'H1', 5000), giftEv(12, 'B2', 'H2', 9999), giftEv(13, 'B2', 'H1', 1000), giftEv(14, 'B1', 'H2', 3999)]) ok(ingestEvent(ctx, g, 'api'));
  ok(ingestEvent(ctx, { type: 'bonus_grant', idempotency_key: 'ledger-22', occurred_at: AT, user_ref: 'H2', coins: 115, campaign_ref: 'elmas_cevirme' }, 'api'));
  ok(ingestEvent(ctx, { type: 'promotion', idempotency_key: 'ledger-31', occurred_at: AT, user_ref: 'B3', coins: 5000, campaign_ref: 'test_yukleme' }, 'api'));
  assert.equal(unitEconomics(db, '2026-12-02', '2026-12-02').active_users, 5, 'H1 only receives gifts (was 4)');
  const live = (reports as any).liveActivity?.(db, '2026-12-02', '0000-01-01T00:00:00.000Z');
  assert.ok(live, 'reports.liveActivity');
  assert.equal(live.active_users, 5);
  const rows = (db.value<number>('SELECT COUNT(*) FROM wallet_transactions') ?? 0) + (db.value<number>('SELECT COUNT(*) FROM financial_transactions') ?? 0);
  assert.equal(live.events, rows);
});

test('e2e senaryosu: panelin rakamları uygulamanınkiyle aynı (1 Aralık canlı koşusu, uygulama yeni alanları gönderince)', () => {
  const { db, ctx, agency } = e2e();
  const events = [
    ...PHASE_A,
    giftEv(11, 'B1', 'H1', 5000, { agency_ref: 'ag-1' }),
    giftEv(12, 'B2', 'H2', 9999, { agency_ref: null }),
    giftEv(13, 'B2', 'H1', 1000, { agency_ref: 'ag-1' }),
    giftEv(14, 'B1', 'H2', 3999, { agency_ref: null }),
    { type: 'refund', idempotency_key: 'refund-4', occurred_at: AT, original_key: 'purchase-4', reason: 'Mağaza iadesi', coins_recovered: 6501 },
    { type: 'gift_reversal', idempotency_key: 'ledger-20', occurred_at: AT, original_key: 'ledger-12', coins: 2499 },
    { type: 'gift_reversal', idempotency_key: 'ledger-21', occurred_at: AT, original_key: 'ledger-13', coins: 1000 },
    { type: 'bonus_grant', idempotency_key: 'ledger-22', occurred_at: AT, user_ref: 'H2', coins: 115, campaign_ref: 'elmas_cevirme' },
    { type: 'payout', idempotency_key: 'withdrawal-1', occurred_at: AT, beneficiary_type: 'publisher', party_ref: 'H2', amount: '490.00', currency: 'TRY', diamonds: 10000 },
    { type: 'promotion', idempotency_key: 'ledger-30', occurred_at: AT, user_ref: 'B3', coins: 2000, campaign_ref: 'test_satin_alma' },
    { type: 'promotion', idempotency_key: 'ledger-31', occurred_at: AT, user_ref: 'B3', coins: 5000, campaign_ref: 'test_yukleme' },
    giftEv(32, 'B3', 'H1', 500, { agency_ref: 'ag-1', play_money: true }),
  ];
  for (const e of events) ok(ingestEvent(ctx, e, 'api'));
  const s = summary(db, '2026-12-02', '2026-12-02', '2026-12-02');
  assert.deepEqual(
    [s.totals.gross_sales, s.revenue.refunds, s.totals.collected, s.revenue.taxes, s.revenue.channel_fees, s.totals.net_revenue, s.totals.expense_paid],
    [572000n, -220000n, 352000n, 58667n, 52800n, 240533n, 49000n],
  );
  assert.deepEqual([balance(db, 'B1'), balance(db, 'B2'), balance(db, 'H2')], [3001, 0, 115]);
  const ag = agencyContribution(db, '2026-12-02', '2026-12-02').rows.find((x: any) => x.id === agency)!;
  assert.equal(ag.revenue, 110000n, '5,000 coins net of the refund clawback, as the app counts it');
  assert.equal(s.totals.pending_agency, 11000n);
  assert.equal(unitEconomics(db, '2026-12-02', '2026-12-02').active_users, 5);
});
