// Reporting. Every figure is in the reporting currency, converted at the booking date of its rows.
// A figure that cannot be converted (missing rate) is reported in `gaps`, never silently as 0.
// Each revenue/cost source is counted in exactly one line (see docs/HESAPLAMA.md).

import type { Db, Row } from '../db.ts';
import { setting } from '../context.ts';
import { ZERO, dec, fmt, fromMinor, mul, toMinor, type Dec } from '../lib/money.ts';
import { monthEnd, monthStart, monthsBetween, serviceCosts } from './costs.ts';
import { tryConvert, unitValuation } from './rates.ts';

export type Gap = { metric: string; currency: string; date: string; amount_minor: string };

class Acc {
  db: Db;
  cur: string;
  gaps: Gap[] = [];
  constructor(db: Db, cur: string) {
    this.db = db;
    this.cur = cur;
  }
  /** Converts rows of {currency, d (date), total} and sums them. */
  sum(metric: string, rows: { currency: string; d: string; total: number }[] | Row[]): bigint {
    let s = 0n;
    for (const r of rows) {
      if (!r.total) continue;
      const v = tryConvert(this.db, r.total, r.currency, this.cur, r.d);
      if (v === null) this.gaps.push({ metric, currency: r.currency, date: r.d, amount_minor: String(r.total) });
      else s += v;
    }
    return s;
  }
}

/**
 * Wallet rows that are earnings (gift_receive, call_earning, or the `types` given) plus the reversals of such rows
 * (a gift taken back by hand or by a refund), so a reversed gift no longer counts as revenue (numbers audit stats#28).
 * `w` is the alias of wallet_transactions in the query ('' for none).
 */
export function earningRows(w = '', types = "'gift_receive','call_earning'"): string {
  const c = w ? `${w}.` : '';
  return `(${c}type IN (${types}) OR (${c}type = 'reversal' AND ${c}reverses_id IN (SELECT id FROM wallet_transactions WHERE type IN (${types}))))`;
}

/** Payouts made in the app (ingest "payout": withdrawals, agency payouts), as opposed to statement payouts. */
export const APP_PAYOUT = "type = 'payout' AND json_extract(meta, '$.origin') = 'app'";

/**
 * Accounts with money activity: users who bought, spent or got coins (user_ref) and the Similar Club accounts that
 * received gifts or call earnings (a publisher's external_id is its app user id). Receivers used to be left out
 * (numbers#3: 4 active users shown, 5 had money events).
 */
export function activeUsers(db: Db, from: string, to: string): number {
  return (
    db.value<number>(
      `SELECT COUNT(*) FROM (
         SELECT user_ref AS u FROM wallet_transactions WHERE user_ref IS NOT NULL AND booked_on BETWEEN ? AND ?
         UNION SELECT p.external_id FROM wallet_transactions w JOIN publishers p ON p.id = w.publisher_id WHERE w.type IN ('gift_receive','call_earning') AND w.booked_on BETWEEN ? AND ?)`,
      from,
      to,
      from,
      to,
    ) ?? 0
  );
}

/** Dashboard live tiles from the book: today's active accounts and the rows of both ledgers recorded since `since`. */
export function liveActivity(db: Db, day: string, since: string) {
  return {
    active_users: activeUsers(db, day, day),
    events: (db.value<number>('SELECT (SELECT COUNT(*) FROM wallet_transactions WHERE recorded_at >= ?) + (SELECT COUNT(*) FROM financial_transactions WHERE recorded_at >= ?)', since, since) ?? 0) as number,
  };
}

/** The Jeton Noktası channel (the app's wholesale coin sales to dealers). */
const WHOLESALE = 'jeton_noktasi';

const overlapDays = (aStart: string, aEnd: string, bStart: string, bEnd: string) => {
  const s = aStart > bStart ? aStart : bStart;
  const e = aEnd < bEnd ? aEnd : bEnd;
  return e < s ? 0 : Math.round((Date.parse(e) - Date.parse(s)) / 86_400_000) + 1;
};
const daysIn = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
const prorate = (amount: bigint, part: number, whole: number) => (part >= whole ? amount : (amount * BigInt(part)) / BigInt(whole));

export function revenue(db: Db, acc: Acc, from: string, to: string) {
  const q = (col: string, types: string) =>
    db.all(`SELECT currency, booked_on AS d, SUM(${col}) AS total FROM financial_transactions WHERE type IN (${types}) AND booked_on BETWEEN ? AND ? GROUP BY currency, booked_on`, from, to);
  const sales = "'purchase'";
  const back = "'refund','chargeback'";
  const gross = acc.sum('gross_sales', q('amount_minor', sales));
  const refunds = acc.sum('refunds', q('amount_minor', back));
  const tax = acc.sum('taxes', q('tax_minor', `${sales},${back}`));
  const fees = acc.sum('channel_fees', q('fee_minor', `${sales},${back}`));
  const net = acc.sum('net_collected', q('net_minor', `${sales},${back}`));
  return { gross_sales: gross, refunds, taxes: tax, channel_fees: fees, net_collected: net };
}

export function commissionTotals(db: Db, acc: Acc, from: string, to: string) {
  const rows = db.all(
    'SELECT beneficiary_type AS bt, currency, booked_on AS d, SUM(amount_minor) AS total FROM commission_allocations WHERE booked_on BETWEEN ? AND ? GROUP BY bt, currency, booked_on',
    from,
    to,
  );
  const by: Record<string, bigint> = {};
  for (const t of new Set(rows.map((r) => r.bt))) by[t] = acc.sum(`commission:${t}`, rows.filter((r) => r.bt === t));
  return { total: Object.values(by).reduce((s, x) => s + x, 0n), by_beneficiary: by };
}

/** Salary, guarantees, bonuses, deductions, adjustments from non-cancelled statements ending in range. */
export function payrollExtras(db: Db, acc: Acc, from: string, to: string) {
  // Commissions come from the book itself; a carryover and a payout already made in the app are not a cost.
  const rows = db.all(
    `SELECT l.kind, s.currency, s.period_end AS d, SUM(l.amount_minor) AS total FROM statement_lines l JOIN payout_statements s ON s.id = l.statement_id
      WHERE s.status <> 'cancelled' AND s.period_end BETWEEN ? AND ? AND l.kind NOT IN ('commission','carryover','app_payout') GROUP BY l.kind, s.currency, s.period_end`,
    from,
    to,
  );
  const by: Record<string, bigint> = {};
  for (const k of new Set(rows.map((r) => r.kind))) by[k] = acc.sum(`payroll:${k}`, rows.filter((r) => r.kind === k));
  return { total: Object.values(by).reduce((s, x) => s + x, 0n), by_kind: by };
}

export function serviceCostTotals(db: Db, acc: Acc, from: string, to: string) {
  let total = 0n;
  let estimated = 0n;
  const missing: { provider: string; service: string; period: string }[] = [];
  const byProvider: Record<string, bigint> = {};
  const byCategory: Record<string, bigint> = {};
  for (const p of monthsBetween(from, to)) {
    // serviceCosts gives the range's own cost: the usage recorded inside it, the fixed fee and invoices by days. It
    // used to price the month's usage so far and then cut that by days again (stats#18: 15,000 TL shown as 7,258).
    const s = from > monthStart(p) ? from : monthStart(p);
    const e = to < monthEnd(p) ? to : monthEnd(p);
    for (const l of serviceCosts(db, p, { from: s, to: e })) {
      if (l.amount_minor === null) {
        missing.push({ provider: l.provider, service: l.service, period: p });
        continue;
      }
      const v = acc.sum(`service:${l.provider}`, [{ currency: l.currency, d: monthEnd(p), total: Number(l.amount_minor) }]);
      total += v;
      if (l.status === 'estimated') estimated += v;
      byProvider[l.provider] = (byProvider[l.provider] ?? 0n) + v;
      byCategory[l.category] = (byCategory[l.category] ?? 0n) + v;
    }
  }
  return { total, estimated, invoiced: total - estimated, missing, by_provider: byProvider, by_category: byCategory };
}

/** A game's stakes: its rounds (the app's coin_spend named by the game's id, or a game event's entry). */
const STAKES = "type IN ('game_entry','coin_spend') AND item_ref = ?";
/**
 * Wallet rows of game `?` (bound twice): its stakes, and the bets given back that name one of them (a bonus_grant
 * reversing it, ledger.ts grant): a rollback counts against the game on its own day, as a refund does against sales.
 */
export const GAME_ROWS = `((${STAKES}) OR (type = 'bonus_grant' AND reverses_id IN (SELECT id FROM wallet_transactions WHERE ${STAKES})))`;

/** A row paid with play money (test coins): gift_send / call_charge meta.play_money, booked as nobody's earning. */
const PLAY = "COALESCE(json_extract(meta, '$.play_money'), 0)";
/** Gift events that are no gift to the owners: a paid message and an Özel albüm (the app sends them as gifts). */
const NOT_GIFT = "COALESCE(item_ref, '') NOT IN ('mesaj_ucreti', 'ozel_album')";

/** Games, gifts, emoji, animations: one-off costs on acquisition date, monthly fees prorated, per-use × uses. */
export function catalogCosts(db: Db, acc: Acc, from: string, to: string) {
  const items = db.all('SELECT * FROM catalog_items');
  const rows: { kind: string; code: string; name: string; uses: number; revenue_coins: number; test_uses: number; registered: boolean; one_off: bigint; monthly: bigint; per_use: bigint; total: bigint }[] = [];
  for (const it of items) {
    const u =
      it.kind === 'game'
        ? // The app sends a coin game's round as a coin_spend named by the game's id (its finance-sync.mjs): uses were
          // counted from game_entry alone and always came out 0 (owners, 22 Nov 2026). A round given back (rollback)
          // is no use, and its coins come off.
          db.get(
            `SELECT MAX(0, COUNT(*) FILTER (WHERE type <> 'bonus_grant') - COUNT(DISTINCT reverses_id) FILTER (WHERE type = 'bonus_grant')) AS n, COALESCE(-SUM(units),0) AS coins
               FROM wallet_transactions WHERE ${GAME_ROWS} AND booked_on BETWEEN ? AND ?`,
            it.code,
            it.code,
            from,
            to,
          )!
        : // Gifts sent with test coins (play money) earn nothing (catalogReport's revenue leaves them out): their uses are
          // counted apart and cost nothing per use, or a test server's gifts would show as uses with no revenue.
          db.get(
            `SELECT COUNT(*) FILTER (WHERE ${PLAY} = 0) AS n, COALESCE(-SUM(units) FILTER (WHERE ${PLAY} = 0), 0) AS coins, COUNT(*) FILTER (WHERE ${PLAY} <> 0) AS test_n
               FROM wallet_transactions WHERE type IN ('gift_send','coin_spend') AND item_ref = ? AND booked_on BETWEEN ? AND ?`,
            it.code,
            from,
            to,
          )!;
    const oneOff = it.acquired_on && it.acquired_on >= from && it.acquired_on <= to ? BigInt(it.license_cost_minor) + BigInt(it.production_cost_minor) : 0n;
    let monthly = 0n;
    for (const p of monthsBetween(from, to)) monthly += prorate(BigInt(it.monthly_fee_minor), overlapDays(monthStart(p), monthEnd(p), from, to), daysIn(monthStart(p), monthEnd(p)));
    const cur = acc.db.get('SELECT decimals FROM currencies WHERE code = ?', it.currency)!;
    const perUse = toMinor(mul(dec(u.n), dec(it.per_use_cost) + dec(it.per_tx_fee)), cur.decimals);
    const native = oneOff + monthly + perUse;
    const total = acc.sum(`catalog:${it.code}`, [{ currency: it.currency, d: to, total: Number(native) }]);
    const testUses = Number(u.test_n ?? 0);
    if (total || u.n || testUses) rows.push({ kind: it.kind, code: it.code, name: it.name, uses: u.n, revenue_coins: u.coins, test_uses: testUses, registered: true, one_off: oneOff, monthly, per_use: perUse, total });
  }
  // The app's gifts staff never registered here (most of them): listed by their app gift code, with no cost, so the
  // report covers every gift sent (numbers audit: only hand-registered items were shown).
  const unregistered = db.all(
    `SELECT item_ref AS code, COUNT(*) FILTER (WHERE ${PLAY} = 0) AS n, COALESCE(-SUM(units) FILTER (WHERE ${PLAY} = 0), 0) AS coins, COUNT(*) FILTER (WHERE ${PLAY} <> 0) AS test_n
       FROM wallet_transactions WHERE type = 'gift_send' AND item_ref IS NOT NULL AND ${NOT_GIFT} AND booked_on BETWEEN ? AND ?
        AND item_ref NOT IN (SELECT code FROM catalog_items) GROUP BY item_ref ORDER BY item_ref`,
    from,
    to,
  );
  for (const u of unregistered)
    rows.push({ kind: 'gift', code: u.code, name: u.code, uses: u.n, revenue_coins: u.coins, test_uses: u.test_n, registered: false, one_off: 0n, monthly: 0n, per_use: 0n, total: 0n });
  const pk = db.all('SELECT currency, ends_at AS d, SUM(reward_cost_minor) AS total FROM pk_events WHERE substr(ends_at,1,10) BETWEEN ? AND ? GROUP BY currency, substr(ends_at,1,10)', from, to);
  const pkTotal = acc.sum('pk_rewards', pk.map((r) => ({ ...r, d: String(r.d).slice(0, 10) })));
  return { total: rows.reduce((s, r) => s + r.total, 0n) + pkTotal, items: rows, pk_rewards: pkTotal };
}

/**
 * Gift volume of a range ("gönder"): gifts sent with real coins (count, coins, senders), the diamonds their receivers
 * earned (1 coin = 1 diamond in the app; net of gifts taken back) and their value at the panel's coin value (the
 * revenue valuation frozen on each row, net of reversals). Gifts paid with test coins (play money) are counted apart and
 * never in these totals; a bag gift (Çantam, no_commission) is in them and also counted apart. A paid message and an
 * Özel albüm are not gifts here (NOT_GIFT).
 */
export function giftTotals(db: Db, acc: Acc, from: string, to: string) {
  const s = db.get(
    `SELECT COUNT(*) FILTER (WHERE ${PLAY} = 0) AS count, COALESCE(-SUM(units) FILTER (WHERE ${PLAY} = 0), 0) AS coins,
            COUNT(DISTINCT user_ref) FILTER (WHERE ${PLAY} = 0) AS senders,
            COUNT(*) FILTER (WHERE ${PLAY} = 0 AND json_extract(meta, '$.no_commission') = 1) AS bag_count,
            COALESCE(-SUM(units) FILTER (WHERE ${PLAY} = 0 AND json_extract(meta, '$.no_commission') = 1), 0) AS bag_coins,
            COUNT(*) FILTER (WHERE ${PLAY} <> 0) AS test_count, COALESCE(-SUM(units) FILTER (WHERE ${PLAY} <> 0), 0) AS test_coins
       FROM wallet_transactions WHERE type = 'gift_send' AND ${NOT_GIFT} AND booked_on BETWEEN ? AND ?`,
    from,
    to,
  )!;
  const r = db.get(
    `SELECT COALESCE(SUM(units), 0) AS diamonds, COUNT(DISTINCT publisher_id) FILTER (WHERE type = 'gift_receive') AS receivers
       FROM wallet_transactions WHERE ${earningRows('', "'gift_receive'")} AND ${NOT_GIFT} AND booked_on BETWEEN ? AND ?`,
    from,
    to,
  )!;
  const value = acc.sum(
    'gift_value',
    db.all(
      `SELECT value_currency AS currency, booked_on AS d, SUM(value_minor) AS total FROM wallet_transactions
        WHERE ${earningRows('', "'gift_receive'")} AND ${NOT_GIFT} AND value_minor IS NOT NULL AND booked_on BETWEEN ? AND ? GROUP BY value_currency, booked_on`,
      from,
      to,
    ),
  );
  const n = (v: unknown) => Number(v ?? 0);
  return {
    count: n(s.count),
    coins: n(s.coins),
    senders: n(s.senders),
    receivers: n(r.receivers),
    diamonds: n(r.diamonds),
    value,
    bag_count: n(s.bag_count),
    bag_coins: n(s.bag_coins),
    test_count: n(s.test_count),
    test_coins: n(s.test_coins),
  };
}

/** Raporlar › Hediye hacmi: the range's gift totals (giftTotals), its gifts day by day and the top gifts by the app's gift code. */
export function giftReport(db: Db, from: string, to: string) {
  const cur = setting(db, 'reporting_currency');
  const acc = new Acc(db, cur);
  const totals = giftTotals(db, acc, from, to);
  const sent = db.all(
    `SELECT booked_on AS d, COUNT(*) FILTER (WHERE ${PLAY} = 0) AS count, COALESCE(-SUM(units) FILTER (WHERE ${PLAY} = 0), 0) AS coins,
            COUNT(*) FILTER (WHERE ${PLAY} <> 0) AS test_count, COALESCE(-SUM(units) FILTER (WHERE ${PLAY} <> 0), 0) AS test_coins
       FROM wallet_transactions WHERE type = 'gift_send' AND ${NOT_GIFT} AND booked_on BETWEEN ? AND ? GROUP BY booked_on`,
    from,
    to,
  );
  const earned = db.all(
    `SELECT booked_on AS d, value_currency AS currency, COALESCE(SUM(units), 0) AS diamonds, COALESCE(SUM(value_minor), 0) AS total
       FROM wallet_transactions WHERE ${earningRows('', "'gift_receive'")} AND ${NOT_GIFT} AND booked_on BETWEEN ? AND ? GROUP BY booked_on, value_currency`,
    from,
    to,
  );
  const days: { date: string; count: number; coins: number; diamonds: number; value: bigint; test_count: number; test_coins: number }[] = [];
  for (const d of [...new Set([...sent.map((x) => x.d as string), ...earned.map((x) => x.d as string)])].sort()) {
    const x = sent.find((y) => y.d === d);
    const e = earned.filter((y) => y.d === d);
    days.push({
      date: d,
      count: Number(x?.count ?? 0),
      coins: Number(x?.coins ?? 0),
      diamonds: e.reduce((a, y) => a + Number(y.diamonds), 0),
      value: acc.sum('gift_value_day', e.filter((y) => y.currency !== null)),
      test_count: Number(x?.test_count ?? 0),
      test_coins: Number(x?.test_coins ?? 0),
    });
  }
  // Top gifts by the app's gift code (every code sent, registered in catalog_items or not), by coins spent on them.
  const top = db
    .all(
      `SELECT w.item_ref AS code, MAX(c.name) AS name, COUNT(*) FILTER (WHERE ${PLAY} = 0) AS count, COALESCE(-SUM(w.units) FILTER (WHERE ${PLAY} = 0), 0) AS coins,
              COUNT(DISTINCT w.user_ref) FILTER (WHERE ${PLAY} = 0) AS senders, COUNT(*) FILTER (WHERE ${PLAY} <> 0) AS test_count
         FROM wallet_transactions w LEFT JOIN catalog_items c ON c.code = w.item_ref
        WHERE w.type = 'gift_send' AND ${NOT_GIFT} AND w.booked_on BETWEEN ? AND ?
        GROUP BY w.item_ref ORDER BY coins DESC, count DESC, code LIMIT 50`,
      from,
      to,
    )
    .map((g) => {
      const e = db.get(
        `SELECT COALESCE(SUM(units), 0) AS diamonds, COUNT(DISTINCT publisher_id) FILTER (WHERE type = 'gift_receive') AS receivers FROM wallet_transactions
          WHERE item_ref IS ? AND ${earningRows('', "'gift_receive'")} AND booked_on BETWEEN ? AND ?`,
        g.code,
        from,
        to,
      )!;
      const value = acc.sum(
        `gift_value:${g.code}`,
        db.all(
          `SELECT value_currency AS currency, booked_on AS d, SUM(value_minor) AS total FROM wallet_transactions
            WHERE item_ref IS ? AND ${earningRows('', "'gift_receive'")} AND value_minor IS NOT NULL AND booked_on BETWEEN ? AND ? GROUP BY value_currency, booked_on`,
          g.code,
          from,
          to,
        ),
      );
      return {
        code: g.code ?? '—',
        name: g.name ?? g.code ?? '—',
        registered: g.name !== null,
        count: Number(g.count),
        coins: Number(g.coins),
        senders: Number(g.senders),
        receivers: Number(e.receivers),
        diamonds: Number(e.diamonds),
        value,
        test_count: Number(g.test_count),
      };
    });
  return { currency: cur, from, to, totals, days, top, gaps: acc.gaps };
}

export function expenseTotals(db: Db, acc: Acc, from: string, to: string) {
  const rows = db.all(
    `SELECT c.name AS cat, e.currency, e.accrual_date AS d, SUM(e.amount_minor + e.tax_minor) AS total FROM expense_records e JOIN expense_categories c ON c.id = e.category_id
      WHERE e.status <> 'cancelled' AND e.accrual_date BETWEEN ? AND ? GROUP BY c.name, e.currency, e.accrual_date`,
    from,
    to,
  );
  const by: Record<string, bigint> = {};
  for (const c of new Set(rows.map((r) => r.cat))) by[c] = acc.sum(`expense:${c}`, rows.filter((r) => r.cat === c));
  return { total: Object.values(by).reduce((s, x) => s + x, 0n), by_category: by };
}

export function cashPosition(db: Db, acc: Acc, asOf: string) {
  const accounts = db.all(
    `SELECT a.id, a.name, a.currency, s.balance_minor, s.as_of FROM cash_accounts a
       LEFT JOIN cash_snapshots s ON s.id = (SELECT id FROM cash_snapshots WHERE account_id = a.id AND as_of <= ? ORDER BY as_of DESC, id DESC LIMIT 1)
      WHERE a.active = 1`,
    asOf,
  );
  let total = 0n;
  const missing: string[] = [];
  for (const a of accounts) {
    if (a.balance_minor === null) {
      missing.push(a.name);
      continue;
    }
    total += acc.sum('cash', [{ currency: a.currency, d: a.as_of, total: a.balance_minor }]);
  }
  return { total, accounts, missing, has_data: accounts.some((a) => a.balance_minor !== null) };
}

/** A negative statement already carried into a live later statement: counted there, not again (stats#17). */
export const NOT_CARRIED = `NOT (s.total_minor < 0 AND EXISTS (SELECT 1 FROM statement_lines l JOIN payout_statements c ON c.id = l.statement_id
  WHERE l.ref = 'carry:' || s.id AND c.status <> 'cancelled'))`;

/** Commission allocations of a party type that no live statement holds yet, booked up to `asOf`. */
export function unstatedAllocations(db: Db, type: string, asOf: string) {
  return db.all(
    `SELECT currency, booked_on AS d, SUM(amount_minor) AS total FROM commission_allocations a
      WHERE beneficiary_type = ? AND booked_on <= ? AND NOT EXISTS (SELECT 1 FROM statement_items i WHERE i.item_kind = 'allocation' AND i.item_id = a.id)
      GROUP BY currency, booked_on`,
    type,
    asOf,
  );
}

/** Payouts made in the app to a party type that no live statement holds yet (positive amounts). */
export function unstatedAppPayouts(db: Db, type: string, asOf: string) {
  return db.all(
    `SELECT currency, booked_on AS d, SUM(-amount_minor) AS total FROM financial_transactions f
      WHERE ${APP_PAYOUT} AND json_extract(meta, '$.party_type') = ? AND booked_on <= ? AND NOT EXISTS (SELECT 1 FROM statement_items i WHERE i.item_kind = 'app_payout' AND i.item_id = f.id)
      GROUP BY currency, booked_on`,
    type,
    asOf,
  );
}

/** Liabilities: statements not yet paid, plus accrued-but-unstated commissions, unpaid expenses and invoices. */
export function obligations(db: Db, acc: Acc, asOf: string, horizon: string) {
  const st = db.all(
    `SELECT party_type, status, currency, period_end AS d, SUM(total_minor - paid_minor) AS total FROM payout_statements s
      WHERE status IN ('calculated','approved') AND ${NOT_CARRIED} GROUP BY party_type, status, currency, period_end`,
  );
  const byParty: Record<string, { approved: bigint; calculated: bigint }> = {};
  for (const r of st) {
    byParty[r.party_type] ??= { approved: 0n, calculated: 0n };
    byParty[r.party_type][r.status as 'approved' | 'calculated'] += acc.sum(`obligation:${r.party_type}`, [r]);
  }
  // Per party, not from the type's latest statement date: what is not yet on a statement of its own beneficiary,
  // unmapped and passive parties included (stats#16), and late rows booked into an already stated period (stats#15).
  const unstated: Record<string, bigint> = {};
  const appPaid: Record<string, bigint> = {};
  for (const t of ['agency', 'bd', 'publisher']) {
    unstated[t] = acc.sum(`unstated:${t}`, unstatedAllocations(db, t, asOf));
    appPaid[t] = acc.sum(`app_paid:${t}`, unstatedAppPayouts(db, t, asOf));
  }
  const exp = acc.sum('expenses_due', db.all("SELECT currency, COALESCE(due_date, accrual_date) AS d, SUM(amount_minor + tax_minor) AS total FROM expense_records WHERE status = 'unpaid' AND COALESCE(due_date, accrual_date) <= ? GROUP BY currency, d", horizon));
  const inv = acc.sum('invoices_due', db.all('SELECT currency, COALESCE(due_on, created_at) AS d, SUM(amount_minor + tax_minor) AS total FROM service_invoices WHERE paid_on IS NULL AND COALESCE(due_on, ?) <= ? GROUP BY currency, d', horizon, horizon).map((r) => ({ ...r, d: String(r.d).slice(0, 10) })));
  const approved = Object.values(byParty).reduce((s, x) => s + x.approved, 0n);
  const pending = (t: string) => (byParty[t]?.approved ?? 0n) + (byParty[t]?.calculated ?? 0n) + unstated[t] - appPaid[t];
  return {
    by_party: byParty,
    unstated_commissions: unstated,
    app_payouts_unstated: appPaid,
    pending: { agency: pending('agency'), bd: pending('bd'), publisher: pending('publisher') },
    expenses_due: exp,
    invoices_due: inv,
    approved_unpaid: approved,
    total_due: approved + exp + inv,
  };
}

/**
 * Store money still on its way (channel settlement delay) that arrives after `asOf` and by `until` (the month end for
 * the month-end forecast; stats#19: a purchase settling in January was counted as December cash).
 */
export function pendingCollections(db: Db, acc: Acc, asOf: string, until = '9999-12-31') {
  const rows = db.all(
    `SELECT t.currency, t.booked_on AS d, SUM(t.net_minor) AS total FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id
      WHERE t.type IN ('purchase','refund','chargeback') AND c.settlement_delay_days > 0 AND date(t.booked_on, '+' || c.settlement_delay_days || ' days') > ?
        AND date(t.booked_on, '+' || c.settlement_delay_days || ' days') <= ? AND t.booked_on <= ?
      GROUP BY t.currency, t.booked_on`,
    asOf,
    until,
    asOf,
  );
  return acc.sum('pending_collections', rows);
}

/**
 * Market yüklemeleri: users' coin purchases through the stores (payment channels of kind 'store': Google Play, App
 * Store), before refunds, with how many purchases and coins. Jeton Noktası wholesale sales are not in it.
 */
export function storeSales(db: Db, acc: Acc, from: string, to: string) {
  const where = "t.type = 'purchase' AND c.kind = 'store' AND t.booked_on BETWEEN ? AND ?";
  const total = acc.sum('store_sales', db.all(`SELECT t.currency, t.booked_on AS d, SUM(t.amount_minor) AS total FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id WHERE ${where} GROUP BY t.currency, t.booked_on`, from, to));
  const n = db.get<{ count: number; coins: number }>(`SELECT COUNT(*) AS count, COALESCE(SUM(t.units), 0) AS coins FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id WHERE ${where}`, from, to);
  return { total, count: Number(n?.count ?? 0), coins: Number(n?.coins ?? 0) };
}

/**
 * Coins Bank (Jeton Noktası) sales to people: the app's coin_transfer events (item_ref jeton_noktasi), counted on the
 * selling side (units < 0). Coins only: the money came in when the Coins Bank bought its wholesale stock, so a sale is
 * never revenue a second time.
 */
export function coinsBankSales(db: Db, from: string, to: string) {
  const r = db.get<{ count: number; coins: number; buyers: number }>(
    `SELECT COUNT(*) AS count, COALESCE(-SUM(units), 0) AS coins,
            COUNT(DISTINCT json_extract(meta, '$.to_ref')) AS buyers
       FROM wallet_transactions WHERE type = 'coin_transfer' AND item_ref = 'jeton_noktasi' AND units < 0 AND booked_on BETWEEN ? AND ?`,
    from,
    to,
  );
  return { count: Number(r?.count ?? 0), coins: Number(r?.coins ?? 0), buyers: Number(r?.buyers ?? 0) };
}

export function summary(db: Db, from: string, to: string, asOf: string) {
  const cur = setting(db, 'reporting_currency');
  const acc = new Acc(db, cur);
  const rev = revenue(db, acc, from, to);
  const com = commissionTotals(db, acc, from, to);
  const pay = payrollExtras(db, acc, from, to);
  const svc = serviceCostTotals(db, acc, from, to);
  const cat = catalogCosts(db, acc, from, to);
  const exp = expenseTotals(db, acc, from, to);
  const gifts = giftTotals(db, acc, from, to);
  const store = storeSales(db, acc, from, to);
  const coinsBank = coinsBankSales(db, from, to);
  const cash = cashPosition(db, acc, asOf);
  const monthEndDay = monthEnd(asOf.slice(0, 7));
  const obl = obligations(db, acc, asOf, monthEndDay);
  const inflow = pendingCollections(db, acc, asOf, monthEndDay);
  const inflowLater = pendingCollections(db, acc, monthEndDay);
  const paidOut = acc.sum('paid_out', db.all("SELECT currency, booked_on AS d, SUM(-amount_minor) AS total FROM financial_transactions WHERE type IN ('payout','expense_payment') AND booked_on BETWEEN ? AND ? GROUP BY currency, booked_on", from, to));
  const paidCommissions = acc.sum('paid_commissions', db.all("SELECT currency, booked_on AS d, SUM(-amount_minor) AS total FROM financial_transactions WHERE type = 'payout' AND booked_on BETWEEN ? AND ? GROUP BY currency, booked_on", from, to));
  const totalExpense = com.total + pay.total + svc.total + cat.total + exp.total;
  const operating = rev.net_collected - totalExpense;
  const issues = db.value<number>("SELECT COUNT(*) FROM calculation_issues WHERE status = 'open'") ?? 0;
  const integrations = db.all("SELECT name, status, last_sync_at, last_error FROM integration_connections WHERE status <> 'disabled'");
  return {
    currency: cur,
    from,
    to,
    as_of: asOf,
    revenue: rev,
    commissions: com,
    payroll: pay,
    services: svc,
    catalog: cat,
    expenses: exp,
    gifts,
    store,
    coins_bank: coinsBank,
    totals: {
      gross_sales: rev.gross_sales,
      store_sales: store.total,
      collected: rev.gross_sales + rev.refunds,
      net_revenue: rev.net_collected,
      expense_total: totalExpense,
      expense_paid: paidOut,
      expense_accrued: totalExpense,
      commissions_paid: paidCommissions,
      pending_agency: obl.pending.agency,
      pending_bd: obl.pending.bd,
      pending_publisher: obl.pending.publisher,
      technical_services: svc.total,
      operating_result: operating,
      cash: cash.has_data ? cash.total : null,
      upcoming_obligations: obl.total_due,
      month_end_cash_forecast: cash.has_data ? cash.total + inflow - obl.total_due : null,
    },
    cash,
    obligations: obl,
    pending_collections: inflow,
    pending_collections_after_month: inflowLater,
    data_quality: {
      fx_gaps: acc.gaps,
      open_calculation_issues: issues,
      missing_usage: svc.missing,
      cash_accounts_without_balance: cash.missing,
      integrations,
      estimated_service_costs: svc.estimated,
    },
  };
}

/** Rows behind a dashboard number. */
export function drill(db: Db, metric: string, from: string, to: string, limit = 500) {
  const lim = Math.min(Math.max(limit, 1), 5000);
  switch (metric) {
    case 'coins_bank':
      return db.all(
        `SELECT occurred_at, booked_on, -units AS coins FROM wallet_transactions
          WHERE type = 'coin_transfer' AND item_ref = 'jeton_noktasi' AND units < 0 AND booked_on BETWEEN ? AND ? ORDER BY occurred_at DESC LIMIT ${lim}`,
        from,
        to,
      );
    case 'store_sales':
      return db.all(
        `SELECT t.id, t.idempotency_key, t.type, t.occurred_at, t.booked_on, t.user_ref, c.name AS channel, t.product_ref, t.units, t.currency, t.amount_minor, t.tax_minor, t.fee_minor, t.net_minor
           FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id
          WHERE t.type = 'purchase' AND c.kind = 'store' AND t.booked_on BETWEEN ? AND ? ORDER BY t.occurred_at DESC LIMIT ${lim}`,
        from,
        to,
      );
    case 'gross_sales':
    case 'collected':
    case 'net_revenue':
      return db.all(
        `SELECT t.id, t.idempotency_key, t.type, t.occurred_at, t.booked_on, t.user_ref, c.name AS channel, t.currency, t.amount_minor, t.tax_minor, t.fee_minor, t.net_minor
           FROM financial_transactions t LEFT JOIN payment_channels c ON c.id = t.channel_id
          WHERE t.type IN (${metric === 'gross_sales' ? "'purchase'" : "'purchase','refund','chargeback'"}) AND t.booked_on BETWEEN ? AND ? ORDER BY t.occurred_at DESC LIMIT ${lim}`,
        from,
        to,
      );
    case 'pending_agency':
    case 'pending_bd':
    case 'pending_publisher':
      // The commissions behind the card that are not yet on a statement (statements are on the Hakedişler page).
      return db.all(
        `SELECT a.id, a.tx_kind, a.tx_id, a.direction, r.code AS rule, v.version, a.beneficiary_type, a.beneficiary_id,
                COALESCE(ag.name, bd.name, p.name, a.beneficiary_name) AS beneficiary, a.currency, a.base_minor, a.amount_minor, a.booked_on
           FROM commission_allocations a JOIN commission_rule_versions v ON v.id = a.rule_version_id JOIN commission_rules r ON r.id = v.rule_id
           LEFT JOIN agencies ag ON a.beneficiary_type = 'agency' AND ag.id = a.beneficiary_id
           LEFT JOIN business_developers bd ON a.beneficiary_type = 'bd' AND bd.id = a.beneficiary_id
           LEFT JOIN publishers p ON a.beneficiary_type = 'publisher' AND p.id = a.beneficiary_id
          WHERE a.booked_on <= ? AND a.beneficiary_type = ? AND NOT EXISTS (SELECT 1 FROM statement_items i WHERE i.item_kind = 'allocation' AND i.item_id = a.id)
          ORDER BY a.id DESC LIMIT ${lim}`,
        to,
        metric.replace('pending_', ''),
      );
    case 'commissions':
      return db.all(
        `SELECT a.id, a.tx_kind, a.tx_id, a.direction, r.code AS rule, v.version, a.beneficiary_type, a.beneficiary_id,
                COALESCE(ag.name, bd.name, p.name, a.beneficiary_name) AS beneficiary, a.currency, a.base_minor, a.amount_minor, a.booked_on
           FROM commission_allocations a JOIN commission_rule_versions v ON v.id = a.rule_version_id JOIN commission_rules r ON r.id = v.rule_id
           LEFT JOIN agencies ag ON a.beneficiary_type = 'agency' AND ag.id = a.beneficiary_id
           LEFT JOIN business_developers bd ON a.beneficiary_type = 'bd' AND bd.id = a.beneficiary_id
           LEFT JOIN publishers p ON a.beneficiary_type = 'publisher' AND p.id = a.beneficiary_id
          WHERE a.booked_on BETWEEN ? AND ? ORDER BY a.id DESC LIMIT ${lim}`,
        from,
        to,
      );
    case 'expense_paid':
    case 'commissions_paid':
      return db.all(
        `SELECT id, idempotency_key, type, booked_on, currency, amount_minor, source_ref, meta FROM financial_transactions
          WHERE type IN (${metric === 'commissions_paid' ? "'payout'" : "'payout','expense_payment'"}) AND booked_on BETWEEN ? AND ? ORDER BY booked_on DESC LIMIT ${lim}`,
        from,
        to,
      );
    case 'expense_total':
    case 'expense_accrued':
      return db.all(
        `SELECT e.id, c.name AS category, e.vendor, e.description, e.currency, e.amount_minor, e.tax_minor, e.accrual_date, e.due_date, e.status
           FROM expense_records e JOIN expense_categories c ON c.id = e.category_id WHERE e.status <> 'cancelled' AND e.accrual_date BETWEEN ? AND ? ORDER BY e.accrual_date DESC LIMIT ${lim}`,
        from,
        to,
      );
    case 'technical_services':
      return monthsBetween(from, to).flatMap((p) => serviceCosts(db, p));
    case 'upcoming_obligations':
      return db.all("SELECT id, party_type, party_id, period_start, period_end, status, currency, total_minor, paid_minor FROM payout_statements WHERE status IN ('calculated','approved') ORDER BY period_end");
    case 'cash':
      return db.all('SELECT s.*, a.name, a.currency FROM cash_snapshots s JOIN cash_accounts a ON a.id = s.account_id ORDER BY s.as_of DESC LIMIT 100');
    case 'gifts':
      // The gift card: the range's gifts as sent (test coins and bag gifts marked) and as earned (reversals included).
      return db.all(
        `SELECT w.id, w.idempotency_key, w.type, w.booked_on, w.user_ref, p.name AS publisher, w.item_ref AS gift, w.units, w.value_currency AS currency, w.value_minor,
                CASE WHEN COALESCE(json_extract(w.meta, '$.play_money'), 0) <> 0 THEN 'test jetonu' WHEN json_extract(w.meta, '$.no_commission') = 1 THEN 'çanta' ELSE '' END AS note
           FROM wallet_transactions w LEFT JOIN publishers p ON p.id = w.publisher_id
          WHERE ${earningRows('w', "'gift_receive','gift_send'")} AND COALESCE(w.item_ref, '') NOT IN ('mesaj_ucreti', 'ozel_album') AND w.booked_on BETWEEN ? AND ?
          ORDER BY w.occurred_at DESC, w.id DESC LIMIT ${lim}`,
        from,
        to,
      );
    default:
      return [];
  }
}

/** Daily series for charts: gross sales, net revenue, commissions, expenses. */
export function dailySeries(db: Db, from: string, to: string) {
  const cur = setting(db, 'reporting_currency');
  const acc = new Acc(db, cur);
  const out: { date: string; gross: bigint; net: bigint; commissions: bigint; expenses: bigint }[] = [];
  const fin = db.all("SELECT booked_on AS d, currency, SUM(CASE WHEN type='purchase' THEN amount_minor ELSE 0 END) AS gross, SUM(net_minor) AS net FROM financial_transactions WHERE type IN ('purchase','refund','chargeback') AND booked_on BETWEEN ? AND ? GROUP BY d, currency", from, to);
  const com = db.all('SELECT booked_on AS d, currency, SUM(amount_minor) AS total FROM commission_allocations WHERE booked_on BETWEEN ? AND ? GROUP BY d, currency', from, to);
  const exp = db.all("SELECT accrual_date AS d, currency, SUM(amount_minor + tax_minor) AS total FROM expense_records WHERE status <> 'cancelled' AND accrual_date BETWEEN ? AND ? GROUP BY d, currency", from, to);
  for (let d = from; d <= to; d = new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10)) {
    out.push({
      date: d,
      gross: acc.sum('gross', fin.filter((r) => r.d === d).map((r) => ({ currency: r.currency, d, total: r.gross }))),
      net: acc.sum('net', fin.filter((r) => r.d === d).map((r) => ({ currency: r.currency, d, total: r.net }))),
      commissions: acc.sum('com', com.filter((r) => r.d === d)),
      expenses: acc.sum('exp', exp.filter((r) => r.d === d)),
    });
    if (out.length > 400) break;
  }
  return { currency: cur, series: out };
}

/** Per-agency net contribution (screen 14 "Ajans bazında net katkı"). */
export function agencyContribution(db: Db, from: string, to: string, onlyAgency: number | null = null) {
  const cur = setting(db, 'reporting_currency');
  const acc = new Acc(db, cur);
  // app_rate: the commission rate the app pays the agency (roster sync), shown next to the panel's own rules (numbers#1).
  const agencies = db.all(`SELECT id, code, name, bd_id, app_rate FROM agencies ${onlyAgency ? 'WHERE id = ?' : ''} ORDER BY name`, ...(onlyAgency ? [onlyAgency] : []));
  return {
    currency: cur,
    rows: agencies.map((a) => {
      const revenue = acc.sum(
        'agency_revenue',
        db.all(`SELECT value_currency AS currency, booked_on AS d, SUM(value_minor) AS total FROM wallet_transactions WHERE ${earningRows()} AND agency_id = ? AND booked_on BETWEEN ? AND ? GROUP BY value_currency, booked_on`, a.id, from, to),
      );
      const allocs = db.all(
        `SELECT a.beneficiary_type AS bt, a.currency, a.booked_on AS d, SUM(a.amount_minor) AS total FROM commission_allocations a JOIN wallet_transactions w ON a.tx_kind = 'wallet' AND w.id = a.tx_id
          WHERE w.agency_id = ? AND a.booked_on BETWEEN ? AND ? GROUP BY a.beneficiary_type, a.currency, a.booked_on`,
        a.id,
        from,
        to,
      );
      const share = (t: string) => acc.sum(`agency_${t}`, allocs.filter((r) => r.bt === t));
      const agency = share('agency');
      const publisher = share('publisher');
      const bd = share('bd');
      const other = acc.sum('agency_other', allocs.filter((r) => !['agency', 'publisher', 'bd'].includes(r.bt)));
      const publishers = db.value<number>("SELECT COUNT(*) FROM publishers WHERE agency_id = ? AND status = 'active'", a.id);
      const active = db.value<number>("SELECT COUNT(DISTINCT publisher_id) FROM wallet_transactions WHERE agency_id = ? AND type IN ('gift_receive','call_earning') AND booked_on BETWEEN ? AND ?", a.id, from, to);
      return { ...a, revenue, agency_commission: agency, publisher_share: publisher, bd_share: bd, other_share: other, net_contribution: revenue - agency - publisher - bd - other, publishers, active_publishers: active };
    }),
    gaps: acc.gaps,
  };
}

/** Unit economics: per active user, per paying user, per voice/video hour. */
export function unitEconomics(db: Db, from: string, to: string) {
  const s = summary(db, from, to, to);
  const acc = new Acc(db, s.currency);
  const users = activeUsers(db, from, to);
  // Payers: store and card buyers with a purchase in the range that was not refunded in full. A Jeton Noktası's
  // wholesale buy is one "payer" with a dealer's amount, so it is shown apart and left out of ARPPU (stats#27).
  const live = `t.type = 'purchase' AND t.booked_on BETWEEN ? AND ? AND c.code <> '${WHOLESALE}'
    AND t.amount_minor + COALESCE((SELECT SUM(r.amount_minor) FROM financial_transactions r WHERE r.reverses_id = t.id AND r.type IN ('refund','chargeback')), 0) > 0`;
  const payers = db.value<number>(`SELECT COUNT(DISTINCT t.user_ref) FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id WHERE ${live}`, from, to) ?? 0;
  // New payers: whose first non-wholesale purchase ever is in the range ("yeni ödeyen başına" divided by every buyer).
  const newPayers =
    db.value<number>(
      `SELECT COUNT(*) FROM (SELECT t.user_ref, MIN(t.booked_on) AS first FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id
         WHERE t.type = 'purchase' AND t.user_ref IS NOT NULL AND c.code <> '${WHOLESALE}' GROUP BY t.user_ref) WHERE first BETWEEN ? AND ?`,
      from,
      to,
    ) ?? 0;
  const storeNet = acc.sum(
    'net_retail',
    db.all(
      `SELECT t.currency, t.booked_on AS d, SUM(t.net_minor) AS total FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id
        WHERE t.type IN ('purchase','refund','chargeback') AND c.code <> '${WHOLESALE}' AND t.booked_on BETWEEN ? AND ? GROUP BY t.currency, t.booked_on`,
      from,
      to,
    ),
  );
  const wholesale = db.get(
    `SELECT COUNT(DISTINCT t.user_ref) AS buyers FROM financial_transactions t JOIN payment_channels c ON c.id = t.channel_id WHERE t.type = 'purchase' AND c.code = '${WHOLESALE}' AND t.booked_on BETWEEN ? AND ?`,
    from,
    to,
  )!;
  const minutes = (kind: string) =>
    db.all("SELECT quantity FROM wallet_transactions WHERE type = 'call_earning' AND item_ref = ? AND booked_on BETWEEN ? AND ?", kind, from, to).reduce((x, r) => x + dec(r.quantity ?? '0'), ZERO);
  // The app's usage events name its services (finance-sync.mjs USAGE_SERVICES); the older generic names still count.
  // Records are taken by their day (a record whose day is outside its month counts at that month's end).
  const usage = (services: string[]) =>
    db
      .all(
        `SELECT quantity FROM service_usage_records WHERE service IN (${services.map(() => '?').join(',')})
          AND CASE WHEN substr(COALESCE(usage_date, ''), 1, 7) = period THEN usage_date ELSE date(period || '-01', '+1 month', '-1 day') END BETWEEN ? AND ?`,
        ...services,
        from,
        to,
      )
      .reduce((x, r) => x + dec(r.quantity), ZERO);
  const roomSvc = usage(['oda_konusan_dk', 'oda_dinleyen_dk', 'voice_room_minutes']);
  const callSvc = usage(['sesli_gorusme_dk', 'voice_minutes']);
  const voiceSvc = roomSvc + callSvc;
  const videoSvc = usage(['goruntulu_gorusme_dk', 'video_minutes']);
  const costOf = (cat: string) => s.services.by_category[cat] ?? 0n;
  const dec2 = db.get('SELECT decimals FROM currencies WHERE code = ?', s.currency)!.decimals as number;
  const per = (amount: bigint, n: Dec | number) => {
    const d = typeof n === 'number' ? dec(n) : n;
    if (d === ZERO) return null;
    return fmt(fromMinor(amount, dec2) * 10n ** 12n / d, dec2);
  };
  const hours = (m: Dec) => m / 60n;
  return {
    currency: s.currency,
    active_users: users,
    paying_users: payers,
    paying_ratio: users ? Math.round((payers / users) * 10000) / 100 : null,
    net_revenue_per_active_user: per(s.revenue.net_collected, users),
    new_paying_users: newPayers,
    wholesale_buyers: wholesale.buyers as number,
    arppu: per(storeNet, payers),
    cost_per_active_user: per(s.totals.expense_total, users),
    service_cost_per_active_user: per(s.services.total, users),
    voice_minutes: fmt(voiceSvc || minutes('voice')),
    video_minutes: fmt(videoSvc || minutes('video')),
    voice_cost_per_hour: per(costOf('Sesli oda altyapısı') + costOf('Bire bir sesli görüşme'), hours(voiceSvc || minutes('voice'))),
    video_cost_per_hour: per(costOf('Görüntülü görüşme'), hours(videoSvc || minutes('video'))),
    room_minutes: fmt(roomSvc),
    room_cost_per_hour: per(costOf('Sesli oda altyapısı'), hours(roomSvc)),
    voice_call_minutes: fmt(callSvc || minutes('voice')),
    voice_call_cost_per_hour: per(costOf('Bire bir sesli görüşme'), hours(callSvc || minutes('voice'))),
    acquisition_cost: s.expenses.by_category['Kullanıcı kazanımı'] ?? 0n,
    acquisition_cost_per_new_payer: per(s.expenses.by_category['Kullanıcı kazanımı'] ?? 0n, newPayers),
    gaps: [...s.data_quality.fx_gaps, ...acc.gaps],
  };
}

/** Gift / emoji economy and game profitability in coins and money. */
export function catalogReport(db: Db, from: string, to: string) {
  const cur = setting(db, 'reporting_currency');
  const acc = new Acc(db, cur);
  const cat = catalogCosts(db, acc, from, to);
  const items = cat.items.map((i) => {
    // A game's revenue: its stakes' coin value, less the bets given back that name their stake (GAME_ROWS).
    const rev = acc.sum(
      `catalog_rev:${i.code}`,
      i.kind === 'game'
        ? db.all(
            `SELECT value_currency AS currency, booked_on AS d, SUM(-value_minor) AS total FROM wallet_transactions
              WHERE ${GAME_ROWS} AND value_minor IS NOT NULL AND booked_on BETWEEN ? AND ? GROUP BY value_currency, booked_on`,
            i.code,
            i.code,
            from,
            to,
          )
        : db.all(
            `SELECT value_currency AS currency, booked_on AS d, SUM(value_minor) AS total FROM wallet_transactions
              WHERE item_ref = ? AND ${earningRows('', "'gift_receive'")} AND value_minor IS NOT NULL AND booked_on BETWEEN ? AND ? GROUP BY value_currency, booked_on`,
            i.code,
            from,
            to,
          ),
    );
    const payouts = i.kind === 'game' ? Number(db.value<number>("SELECT COALESCE(SUM(units),0) FROM wallet_transactions WHERE type = 'game_result' AND item_ref = ? AND booked_on BETWEEN ? AND ?", i.code, from, to) ?? 0) : 0;
    const share = acc.sum(
      `catalog_share:${i.code}`,
      db.all(
        `SELECT a.currency, a.booked_on AS d, SUM(a.amount_minor) AS total FROM commission_allocations a JOIN wallet_transactions w ON a.tx_kind = 'wallet' AND w.id = a.tx_id
          WHERE w.item_ref = ? AND a.booked_on BETWEEN ? AND ? GROUP BY a.currency, a.booked_on`,
        i.code,
        from,
        to,
      ),
    );
    return { ...i, revenue: rev, payout_coins: payouts, commissions: share, net_contribution: rev - share - i.total };
  });
  const pk = db.all('SELECT * FROM pk_events WHERE substr(ends_at,1,10) BETWEEN ? AND ? ORDER BY starts_at', from, to).map((e) => {
    const gifts = acc.sum(
      `pk:${e.code}`,
      db.all(`SELECT value_currency AS currency, booked_on AS d, SUM(value_minor) AS total FROM wallet_transactions WHERE ${earningRows('', "'gift_receive'")} AND event_ref = ? AND value_minor IS NOT NULL GROUP BY value_currency, booked_on`, e.code),
    );
    const cost = acc.sum(`pk_cost:${e.code}`, [{ currency: e.currency, d: String(e.ends_at).slice(0, 10), total: e.reward_cost_minor }]);
    return { ...e, gift_revenue: gifts, reward_cost: cost, result: gifts - cost };
  });
  return { currency: cur, items, pk, gaps: acc.gaps };
}
