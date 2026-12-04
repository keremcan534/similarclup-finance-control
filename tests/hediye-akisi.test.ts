// The app's gift feed and the panel's gift figures (money audit, Dec 2026):
//  - a gift from Çantam (the bag) comes with commission: false: the publisher earns as on any gift, the agency and BD
//    get nothing (the app pays no agency commission on it);
//  - commission_reversal: the part of a gift a store refund could not take back (its diamonds had unlocked) while the
//    app took the agency's commission on it back: the agency and BD shares go back, the publisher's earning stays;
//  - events staff enter by hand or CSV can't take one of the app's keys first (the app's real event would be refused);
//  - the dashboard's gift card and Raporlar › Hediye hacmi: gifts, coins, diamonds and value, test coins apart; the
//    catalog report counts test-coin gifts apart and lists app gifts nobody registered here.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

import { createApp } from '../server/app.ts';
import { calculate } from '../server/domain/commission.ts';
import { ingestEvent, ingestEvents, reverseTransaction } from '../server/domain/ledger.ts';
import { catalogReport, drill, giftReport, summary } from '../server/domain/reports.ts';
import { calculateStatement } from '../server/domain/statements.ts';
import { PASSWORD, fixture, giftRule, rule, setup } from './helpers.ts';

const AT = '2026-10-10T10:00:00Z';
const ok = (r: { status: string; error?: string }) => assert.equal(r.status, 'created', r.error);
const refused = (r: { status: string; error?: string }, re: RegExp) => {
  assert.equal(r.status, 'error');
  assert.match(r.error!, re);
};

/** Fixture + the agency's app id, and publisher 40 %, agency 10 %, BD 4 % of each gift's coin value (0.10 TRY a coin). */
function world() {
  const env = setup();
  const f = fixture(env.db);
  env.db.run("UPDATE agencies SET app_id = 'ag-1' WHERE id = ?", f.agency);
  rule(env.ctx, 'PUB', giftRule({ type: 'publisher', from: 'tx_publisher' }, { type: 'percent', percent: '40' }), 'publisher');
  rule(env.ctx, 'AG', giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '10' }));
  rule(env.ctx, 'BD', giftRule({ type: 'bd', from: 'agency_bd' }, { type: 'percent', percent: '4' }), 'bd');
  return { ...env, ...f };
}
const gift = (key: string, x: object = {}) => ({ type: 'gift', idempotency_key: key, occurred_at: AT, sender_ref: 'u1', publisher_ref: 'u100', coins: 500, gift_ref: 'g1', room_ref: null, agency_ref: 'ag-1', ...x });
/** Allocations of one wallet row (its gift_receive), as beneficiary type → amount, by direction. */
const shares = (db: any, key: string, direction = 'original') =>
  Object.fromEntries(
    db
      .all(
        `SELECT a.beneficiary_type AS t, SUM(a.amount_minor) AS a FROM commission_allocations a JOIN wallet_transactions w ON w.id = a.tx_id AND a.tx_kind = 'wallet'
          WHERE w.idempotency_key = ? AND a.direction = ? GROUP BY a.beneficiary_type ORDER BY a.beneficiary_type`,
        `${key}:recv`,
        direction,
      )
      .map((r: any) => [r.t, Number(r.a)]),
  );

test('çanta hediyesi (commission: false): yayıncı payı her hediyedeki gibi, ajans ve BD payı yok; işaretsiz hediye eskisi gibi', () => {
  const { db, ctx, agency } = world();
  ok(ingestEvent(ctx, gift('ledger-1'), 'api'));
  ok(ingestEvent(ctx, gift('ledger-2', { commission: false }), 'api'));
  // 500 coins × 0.10 = 50,00 TL: publisher 20,00, agency 5,00, BD 2,00.
  assert.deepEqual(shares(db, 'ledger-1'), { agency: 500, bd: 200, publisher: 2000 });
  assert.deepEqual(shares(db, 'ledger-2'), { publisher: 2000 });
  // The agency stays on the row (reports), with the mark that it pays no commission.
  const recv = db.get("SELECT agency_id, meta FROM wallet_transactions WHERE idempotency_key = 'ledger-2:recv'")!;
  assert.equal(recv.agency_id, agency);
  assert.equal(JSON.parse(recv.meta).no_commission, true);
  // Sent again: the same rows. commission: true is a gift like any other.
  assert.equal(ingestEvent(ctx, gift('ledger-2', { commission: false }), 'api').status, 'duplicate');
  ok(ingestEvent(ctx, gift('ledger-3', { commission: true }), 'api'));
  assert.deepEqual(shares(db, 'ledger-3'), { agency: 500, bd: 200, publisher: 2000 });
  refused(ingestEvent(ctx, gift('ledger-4', { commission: 'hayır' }), 'api'), /commission true ya da false/);
  // A calculation run again later (retryIssues, after a rule or rate was fixed) still leaves them out: the mark is on the row.
  const row = db.get("SELECT * FROM wallet_transactions WHERE idempotency_key = 'ledger-2:recv'")!;
  assert.deepEqual(calculate(db, 'wallet', row as any).allocations.map((a) => a.beneficiary_type), ['publisher']);
  // The month's pending figures: the bag gifts add the publisher's share only.
  const s = summary(db, '2026-10-01', '2026-10-31', '2026-10-31');
  assert.equal(s.totals.pending_agency, 1000n, 'two paid gifts × 5,00');
  assert.equal(s.totals.pending_bd, 400n);
});

test('commission_reversal: iadenin geri alamadığı hediye için ajans ve BD payı geri gider, yayıncının kazancı kalır', () => {
  const { db, ctx } = world();
  ok(ingestEvent(ctx, gift('ledger-10'), 'api'));
  const cr = (key: string, x: object = {}) => ({ type: 'commission_reversal', idempotency_key: key, occurred_at: AT, original_key: 'ledger-10', coins: 300, reason: 'refund', ...x });
  ok(ingestEvent(ctx, cr('refund-7-k1'), 'api'));
  // 300 of 500: agency 5,00 × 3/5 = 3,00; BD 2,00 × 3/5 = 1,20; the publisher's 20,00 stays.
  assert.deepEqual(shares(db, 'ledger-10', 'reversal'), { agency: -300, bd: -120 });
  const w = db.get("SELECT type, units, value_minor, reverses_id, meta FROM wallet_transactions WHERE idempotency_key = 'refund-7-k1'")!;
  assert.deepEqual([w.type, w.units, w.value_minor, w.reverses_id, JSON.parse(w.meta).coins], ['commission_reversal', 0, 0, null, 300]);
  // The gift's value (revenue) and the publisher's pending amount don't move.
  const s = summary(db, '2026-10-01', '2026-10-31', '2026-10-31');
  assert.equal(s.gifts.value, 5000n);
  assert.equal(s.totals.pending_publisher, 2000n);
  assert.equal(s.totals.pending_agency, 200n);
  // Sent twice: one row. More than the gift has left (200): refused. Unknown gift: refused.
  assert.equal(ingestEvent(ctx, cr('refund-7-k1'), 'api').status, 'duplicate');
  refused(ingestEvent(ctx, cr('refund-7-k2', { coins: 201 }), 'api'), /kalanını aşıyor \(kalan 200\)/);
  refused(ingestEvent(ctx, cr('refund-7-k3', { original_key: 'ledger-99' }), 'api'), /bulunamadı/);
  refused(ingestEvent(ctx, cr('refund-7-k4', { coins: 0 }), 'api'), /pozitif/);
  // The rest taken back with the earning (a locked part): agency and BD shares end at zero, never below.
  ok(ingestEvent(ctx, { type: 'gift_reversal', idempotency_key: 'ledger-11', occurred_at: AT, original_key: 'ledger-10', coins: 200, reason: 'refund' }, 'api'));
  assert.deepEqual(shares(db, 'ledger-10', 'reversal'), { agency: -500, bd: -200, publisher: -800 });
  refused(ingestEvent(ctx, cr('refund-7-k5', { coins: 1 }), 'api'), /kalan 0/);
});

test('commission_reversal sonrasında hediye elle ters çevrilebilir; ajans payı iki kez geri alınmaz', () => {
  const { db, ctx } = world();
  ok(ingestEvent(ctx, gift('ledger-20'), 'api'));
  ok(ingestEvent(ctx, { type: 'commission_reversal', idempotency_key: 'refund-8-k1', occurred_at: AT, original_key: 'ledger-20', coins: 500, reason: 'refund' }, 'api'));
  const recv = db.value<number>("SELECT id FROM wallet_transactions WHERE idempotency_key = 'ledger-20:recv'")!;
  reverseTransaction(ctx, 'wallet', recv, 'Yanlış kayıt');
  assert.deepEqual(shares(db, 'ledger-20', 'reversal'), { agency: -500, bd: -200, publisher: -2000 });
});

test('commission_reversal kaydı elle ters çevrilemez (geri alınan payları geri getirmez); hediye ve kalanı değişmez', () => {
  const { db, ctx } = world();
  ok(ingestEvent(ctx, gift('ledger-25'), 'api'));
  ok(ingestEvent(ctx, { type: 'commission_reversal', idempotency_key: 'refund-9-k1', occurred_at: AT, original_key: 'ledger-25', coins: 200, reason: 'refund' }, 'api'));
  const cr = db.value<number>("SELECT id FROM wallet_transactions WHERE idempotency_key = 'refund-9-k1'")!;
  assert.throws(() => reverseTransaction(ctx, 'wallet', cr, 'Deneme'), /Komisyon geri alma kaydı ters çevrilemez/);
  assert.equal(db.value("SELECT COUNT(*) FROM wallet_transactions WHERE idempotency_key = 'reverse:refund-9-k1'"), 0);
  assert.deepEqual(shares(db, 'ledger-25', 'reversal'), { agency: -200, bd: -80 });
  // Still capped at what is left (300).
  refused(ingestEvent(ctx, { type: 'commission_reversal', idempotency_key: 'refund-9-k2', occurred_at: AT, original_key: 'ledger-25', coins: 301, reason: 'refund' }, 'api'), /kalan 300/);
});

test('dönem kuralları: çanta hediyesi ve komisyonu geri alınan kısım ajans/BD için uygun gelire, hediye jetonuna ve aktif yayıncıya girmez; yayıncı için girer', () => {
  const { db, ctx, agency, bd, pub } = world();
  db.run("INSERT INTO publishers (external_id, name, agency_id) VALUES ('u101', 'Yayıncı Can', ?)", agency);
  ok(ingestEvent(ctx, gift('ledger-60'), 'api')); // 500 coins, 50,00 TL
  ok(ingestEvent(ctx, gift('ledger-61', { commission: false, publisher_ref: 'u101' }), 'api')); // bag gift: 50,00 TL
  ok(ingestEvent(ctx, gift('ledger-62', { commission: false }), 'api'));
  ok(ingestEvent(ctx, { type: 'gift_reversal', idempotency_key: 'ledger-63', occurred_at: AT, original_key: 'ledger-62', coins: 100, reason: 'refund' }, 'api'));
  ok(ingestEvent(ctx, { type: 'commission_reversal', idempotency_key: 'refund-11-k1', occurred_at: AT, original_key: 'ledger-60', coins: 200, reason: 'refund' }, 'api'));
  const calc = (type: 'agency' | 'bd' | 'publisher', id: number) => {
    const s = calculateStatement(ctx, type, id, '2026-10-01', '2026-10-31');
    return s.variables;
  };
  const va = calc('agency', agency);
  assert.equal(va.eligible_revenue, '30');
  assert.equal(va.gift_coins, '300');
  assert.equal(va.active_publishers, '1');
  const vb = calc('bd', bd);
  assert.equal(vb.eligible_revenue, '30');
  assert.equal(vb.active_publishers, '1');
  // The publisher (u100) keeps every gift it earned on: ledger-60 (500) and ledger-62 less the 100 taken back (400).
  const vp = calc('publisher', pub);
  assert.equal(vp.eligible_revenue, '90');
  assert.equal(vp.gift_coins, '900');
});

test('dönem kuralı (AGENCY_TIER gibi, uygun gelir üzerinden %) çanta hediyesine ve geç iadeli kısma prim ödemez', () => {
  const { ctx, agency } = world();
  rule(ctx, 'AG_TIER', { scope: 'period', party_type: 'agency', measure: 'eligible_revenue', method: { type: 'percent', percent: '10' }, currency: 'TRY', rounding: 'half_even', line_kind: 'bonus' });
  ok(ingestEvent(ctx, gift('ledger-70', { coins: 1000 }), 'api')); // 100,00 TL
  ok(ingestEvent(ctx, gift('ledger-71', { coins: 1000, commission: false }), 'api')); // bag: 100,00 TL
  ok(ingestEvent(ctx, { type: 'commission_reversal', idempotency_key: 'refund-12-k1', occurred_at: AT, original_key: 'ledger-70', coins: 400, reason: 'refund' }, 'api'));
  const s = calculateStatement(ctx, 'agency', agency, '2026-10-01', '2026-10-31');
  const bonus = s.lines.filter((l) => l.kind === 'bonus');
  // 10 % of 60,00 TL (ledger-70's 1000 coins less the 400 whose commission went back), not of 200,00.
  assert.deepEqual(bonus.map((l) => l.amount_minor), [600n]);
  // Transaction rule: 10 % of ledger-70 (10,00) less 4,00 taken back = 6,00; nothing on the bag gift.
  const tx = s.lines.filter((l) => l.kind === 'commission').reduce((x, l) => x + l.amount_minor, 0n);
  assert.equal(tx, 600n);
});

test('elle ve CSV ile girilen olay uygulamanın anahtarını önceden alamaz; uygulamanın olayı sonra yazılır', () => {
  const { ctx } = world();
  const payout = (key: string) => ({ type: 'payout', idempotency_key: key, occurred_at: AT, beneficiary_type: 'publisher', party_ref: 'u100', amount: '10.00', currency: 'TRY', diamonds: 200 });
  const out = ingestEvents(ctx, [payout('withdrawal-57'), gift('ledger-5:send'), gift('Ledger-6'), payout('manuel-odeme-1'), { type: 'usage', idempotency_key: 'usage-oda_konusan_dk-2026-10-01' }], 'manual', null, 'manual', 'staff');
  assert.deepEqual(
    out.results.map((r) => r.status),
    ['error', 'error', 'error', 'created', 'error'],
  );
  assert.match(out.results[0].error!, /uygulamanın kayıtlarına ayrılmıştır/);
  // The app's real event with that key is booked.
  ok(ingestEvent(ctx, payout('withdrawal-57'), 'api'));
  ok(ingestEvent(ctx, gift('ledger-5'), 'api'));
  // The panel's own internal keys still work: a purchase reversed by hand books its refund as reverse:<key>.
  ok(ingestEvent(ctx, { type: 'purchase', idempotency_key: 'purchase-9', occurred_at: AT, user_ref: 'u1', channel: 'google', amount: '100.00', currency: 'TRY', coins: 1000 }, 'api'));
  const id = ctx.db.value<number>("SELECT id FROM financial_transactions WHERE idempotency_key = 'purchase-9'")!;
  assert.equal(reverseTransaction(ctx, 'financial', id, 'Deneme').status, 'created');
  assert.ok(ctx.db.get("SELECT 1 FROM financial_transactions WHERE idempotency_key = 'reverse:purchase-9'"));
});

test('hediye kartı ve Hediye hacmi: adet, jeton, elmas ve tutar; test jetonu ayrı; geri alınan düşer; kayıtsız hediye kodu da listelenir', () => {
  const { db, ctx } = world();
  db.run("INSERT INTO catalog_items (kind, code, name, per_use_cost) VALUES ('gift', 'g1', 'Gül', '0.05')");
  ok(ingestEvent(ctx, gift('ledger-30'), 'api'));
  ok(ingestEvent(ctx, gift('ledger-31', { gift_ref: 'yat', coins: 2000, sender_ref: 'u2', occurred_at: '2026-10-11T10:00:00Z' }), 'api'));
  ok(ingestEvent(ctx, gift('ledger-32', { commission: false, coins: 100 }), 'api'));
  ok(ingestEvent(ctx, gift('ledger-33', { play_money: true, coins: 700 }), 'api'));
  // A paid message comes as a gift event: not a gift here.
  ok(ingestEvent(ctx, gift('ledger-34', { gift_ref: 'mesaj_ucreti', coins: 240 }), 'api'));
  // Half of the yacht taken back by a refund.
  ok(ingestEvent(ctx, { type: 'gift_reversal', idempotency_key: 'ledger-35', occurred_at: '2026-10-11T11:00:00Z', original_key: 'ledger-31', coins: 1000, reason: 'refund' }, 'api'));
  const g = summary(db, '2026-10-01', '2026-10-31', '2026-10-31').gifts;
  assert.deepEqual(g, {
    count: 3,
    coins: 2600,
    senders: 2,
    receivers: 1,
    diamonds: 1600,
    value: 16_000n,
    bag_count: 1,
    bag_coins: 100,
    test_count: 1,
    test_coins: 700,
  });
  const r = giftReport(db, '2026-10-01', '2026-10-31');
  assert.deepEqual(r.totals, g);
  assert.deepEqual(
    r.days.map((d) => [d.date, d.count, d.coins, d.diamonds, d.value, d.test_count]),
    [
      ['2026-10-10', 2, 600, 600, 6_000n, 1],
      ['2026-10-11', 1, 2000, 1000, 10_000n, 0],
    ],
  );
  assert.deepEqual(
    r.top.map((t) => [t.code, t.name, t.registered, t.count, t.coins, t.diamonds, t.value, t.test_count]),
    [
      ['yat', 'yat', false, 1, 2000, 1000, 10_000n, 0],
      ['g1', 'Gül', true, 2, 600, 600, 6_000n, 1],
    ],
  );
  // Raporlar › Oyun ve hediye: test-coin gifts apart (no per-use cost), the unregistered app gift listed.
  const cat = catalogReport(db, '2026-10-01', '2026-10-31');
  const rose = cat.items.find((i) => i.code === 'g1')!;
  assert.deepEqual([rose.uses, rose.revenue_coins, rose.test_uses, rose.per_use, rose.revenue], [2, 600, 1, 10n, 6_000n]);
  const yat = cat.items.find((i) => i.code === 'yat')!;
  assert.deepEqual([yat.registered, yat.uses, yat.total, yat.revenue], [false, 1, 0n, 10_000n]);
  assert.ok(!cat.items.some((i) => i.code === 'mesaj_ucreti'));
  // The card's rows.
  const rows = drill(db, 'gifts', '2026-10-01', '2026-10-31');
  assert.equal(rows.filter((x) => x.type === 'gift_send').length, 4);
  assert.equal(rows.find((x) => x.idempotency_key === 'ledger-33:send')!.note, 'test jetonu');
  assert.equal(rows.find((x) => x.idempotency_key === 'ledger-32:send')!.note, 'çanta');
  assert.ok(rows.some((x) => x.type === 'reversal'));
});

// ---- over HTTP: permissions and the routes staff use ----------------------------------------------------------------
const env = world();
const dataDir = mkdtempSync(join(tmpdir(), 'fc-gift-'));
const server = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true }, () => new Date('2026-10-15T12:00:00.000Z'));
let base = '';
before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
  rmSync(dataDir, { recursive: true, force: true });
});
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}
async function loginAs(email: string) {
  const r = await call('POST', '/api/auth/login', { email, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { authorization: `Bearer ${r.json.token}` };
}

test('HTTP: elle giriş, CSV ve kullanım kaydı uygulama anahtarını reddeder; salt okunur kullanıcı olay giremez', async () => {
  const h = await loginAs('admin@test.local');
  const manual = await call('POST', '/api/ledger/events', { events: [{ type: 'coin_spend', idempotency_key: 'purchase-1', user_ref: 'u1', coins: 5, occurred_at: AT }, { type: 'coin_spend', idempotency_key: 'manuel-harcama-1', user_ref: 'u1', coins: 5, occurred_at: AT }] }, h);
  assert.equal(manual.status, 200);
  assert.deepEqual(manual.json.results.map((r: any) => r.status), ['error', 'created']);
  const csv = await call('POST', '/api/import/csv', { kind: 'events', csv: 'type,idempotency_key,occurred_at,user_ref,coins\ncoin_spend,refund-3,2026-10-10T10:00:00Z,u1,5\ncoin_spend,csv-1,2026-10-10T10:00:00Z,u1,5' }, h);
  assert.equal(csv.status, 200);
  assert.deepEqual(csv.json.results.map((r: any) => r.status), ['error', 'created']);
  const usage = await call('POST', '/api/usage', { idempotency_key: 'usage-oda_konusan_dk-2026-10-01', provider_code: 'x', service: 'oda_konusan_dk', quantity: '1' }, h);
  assert.equal(usage.status, 400);
  assert.match(usage.json.error, /uygulamanın kayıtlarına ayrılmıştır/);
  env.as('read_only', 'okur@test.local');
  const ro = await loginAs('okur@test.local');
  assert.equal((await call('POST', '/api/ledger/events', { events: [] }, ro)).status, 403);
});

test('HTTP: başka bir entegrasyonun anahtarı uygulamanın anahtarlarını gönderemez; uygulamanın bağlantısı gönderir', async () => {
  const h = await loginAs('admin@test.local');
  const made = await call('POST', '/api/integrations', { code: 'odeme-saglayici', name: 'Ödeme sağlayıcı', kind: 'provider_api' }, h);
  assert.equal(made.status, 200, JSON.stringify(made.json));
  const other = (await call('POST', `/api/integrations/${made.json.id}/key`, {}, h)).json.key;
  const appId = env.db.value<number>("SELECT id FROM integration_connections WHERE code = 'similarclub'")!;
  const app = (await call('POST', `/api/integrations/${appId}/key`, {}, h)).json.key;
  const spend = (key: string) => ({ type: 'coin_spend', idempotency_key: key, user_ref: 'u1', coins: 5, occurred_at: AT });
  const r = await call('POST', '/api/ingest/events', { events: [spend('ledger-900'), spend('refund-12-k3'), spend('x:1'), spend('saglayici-1')] }, { 'x-api-key': other });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.results.map((x: any) => x.status), ['error', 'error', 'error', 'created']);
  assert.match(r.json.results[0].error, /Similar Club uygulamasının kayıtlarına ayrılmıştır/);
  assert.equal(env.db.value("SELECT COUNT(*) FROM wallet_transactions WHERE idempotency_key = 'ledger-900'"), 0);
  // The app's own connection books it afterwards.
  const mine = await call('POST', '/api/ingest/events', { events: [spend('ledger-900')] }, { 'x-api-key': app });
  assert.deepEqual(mine.json.results.map((x: any) => x.status), ['created']);
});

test('HTTP: Hediye hacmi raporu ve CSV; ajans kullanıcısı göremez; panoda hediye kartı', async () => {
  ok(ingestEvent(env.ctx, gift('ledger-40'), 'api'));
  const h = await loginAs('admin@test.local');
  const r = await call('GET', '/api/reports/gifts?from=2026-10-01&to=2026-10-31', undefined, h);
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.json.days) && r.json.top.some((t: any) => t.code === 'g1'));
  const csv = await call('GET', '/api/reports/gifts?from=2026-10-01&to=2026-10-31&format=csv', undefined, h);
  assert.equal(csv.status, 200);
  assert.match(String(csv.json), /bolum/);
  const dash = await call('GET', '/api/dashboard?from=2026-10-01&to=2026-10-31', undefined, h);
  assert.ok(dash.json.gifts.count >= 1);
  const drillRows = await call('GET', '/api/dashboard/drill?metric=gifts&from=2026-10-01&to=2026-10-31', undefined, h);
  assert.ok(drillRows.json.rows.length >= 2);
  env.as('agency_manager', 'ajans-hediye@test.local', env.agency);
  const ag = await loginAs('ajans-hediye@test.local');
  assert.equal((await call('GET', '/api/reports/gifts?from=2026-10-01&to=2026-10-31', undefined, ag)).status, 403);
});
