// Hakediş (payout statements) for agencies, BDs and publishers.
// A statement is calculated → approved → paid. Approved statements are frozen (DB triggers);
// later corrections are payout_adjustments booked into an open period.

import type { Db, Row } from '../db.ts';
import { actorId, audit, currency, setting, today, type Ctx } from '../context.ts';
import { bad, conflict, forbidden, notFound } from '../lib/http.ts';
import { evaluate } from '../lib/formula.ts';
import { ZERO, dec, divRound, fmt, fromMinor, mul, toMinor, type Dec } from '../lib/money.ts';
import { applyMethod, type RuleConfig } from './commission.ts';
import { convertMinor, fxRate } from './rates.ts';
import { APP_PAYOUT, NOT_CARRIED, earningRows } from './reports.ts';

export type PartyType = 'agency' | 'bd' | 'publisher';
const PARTY_TABLE: Record<PartyType, string> = { agency: 'agencies', bd: 'business_developers', publisher: 'publishers' };
const EARNING_TYPES = "('gift_receive','call_earning')";
// Earnings net of the gifts taken back (manually or by a refund): revenue, targets and gift coins (stats#28).
const EARNINGS = earningRows();
const GIFTS = earningRows('', "'gift_receive'");

/** The end of a Türkiye day as an ISO instant: rule versions are dated in instants, the book in Türkiye days. */
const trDayEnd = (d: string) => new Date(`${d}T23:59:59.999+03:00`).toISOString();

export function party(db: Db, type: PartyType, id: number): Row {
  const p = db.get(`SELECT * FROM ${PARTY_TABLE[type]} WHERE id = ?`, id);
  if (!p) throw notFound(type === 'agency' ? 'Ajans' : type === 'bd' ? 'BD' : 'Yayıncı');
  return p;
}

export function activeContract(db: Db, type: PartyType, id: number, start: string, end: string): Row | undefined {
  return db.get(
    "SELECT * FROM contracts WHERE party_type = ? AND party_id = ? AND status = 'active' AND starts_on <= ? AND (ends_on IS NULL OR ends_on >= ?) ORDER BY starts_on DESC, id DESC LIMIT 1",
    type,
    id,
    end,
    start,
  );
}

const nextDay = (d: string) => {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};
const days = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000) + 1;

/** Where-clause selecting the wallet earnings attributable to a party. */
function earningScope(type: PartyType): string {
  if (type === 'publisher') return 'publisher_id = ?';
  if (type === 'agency') return 'agency_id = ?';
  return 'agency_id IN (SELECT id FROM agencies WHERE bd_id = ?)';
}

/** Sums minor amounts grouped by currency and converts them into `cur` at `at`. */
function sumConverted(db: Db, rows: Row[], cur: string, at: string): bigint {
  return rows.reduce((s, r) => s + (r.currency ? convertMinor(db, r.total ?? 0, r.currency, cur, at) : 0n), 0n);
}

/**
 * Rows the app pays no agency commission on: a bag gift (meta.no_commission) and the reversals of one (a reversal row
 * does not copy the gift's meta). Agency and BD period variables leave them out, as calculate() does for the
 * transaction rules; the publisher's keep them (the publisher earns on a bag gift as on any gift).
 */
const COMMISSIONABLE = `COALESCE(json_extract(meta, '$.no_commission'), 0) <> 1
  AND NOT (type = 'reversal' AND reverses_id IN (SELECT id FROM wallet_transactions WHERE json_extract(meta, '$.no_commission') = 1))`;

/**
 * The agency/BD side of late refunds (commission_reversal rows, 0 units and 0 value): the coins whose commission the app
 * took back, and their value at the gift's own unit value, by currency. Booked on the reversal's day, like a reversal.
 * With `kind` 'commission_move': the coins an agency move (ledger.ts agencyMove) brought in to the agency the publisher
 * went back to (its take-out of the other agency is a commission_reversal).
 */
function commissionReversals(db: Db, type: PartyType, id: number, start: string, end: string, kind: 'commission_reversal' | 'commission_move' = 'commission_reversal') {
  const rows = db.all(
    `SELECT o.value_currency AS currency, o.value_minor AS value, o.units AS units, json_extract(c.meta, '$.coins') AS coins
       FROM wallet_transactions c JOIN wallet_transactions o ON o.id = json_extract(c.meta, '$.original_id')
      WHERE c.type = '${kind}' AND COALESCE(json_extract(o.meta, '$.no_commission'), 0) <> 1
        AND c.${earningScope(type)} AND c.booked_on BETWEEN ? AND ?`,
    id,
    start,
    end,
  );
  const value = new Map<string, bigint>();
  let coins = 0;
  for (const r of rows) {
    coins += Number(r.coins);
    if (r.value === null || r.currency === null || !Number(r.units)) continue;
    value.set(r.currency, (value.get(r.currency) ?? 0n) + divRound(BigInt(r.value) * BigInt(r.coins), BigInt(r.units)));
  }
  return { coins, value: [...value].map(([currency, total]) => ({ currency, total })) };
}

/** The earnings' value attributable to a party in the period, converted into `cur`; `commissionable` for agency/BD rules. */
export function earningsValue(db: Db, type: PartyType, id: number, start: string, end: string, cur: string, commissionable: boolean): bigint {
  const gross = sumConverted(
    db,
    db.all(
      `SELECT value_currency AS currency, SUM(value_minor) AS total FROM wallet_transactions WHERE ${EARNINGS} AND ${commissionable ? COMMISSIONABLE + ' AND' : ''} ${earningScope(type)} AND booked_on BETWEEN ? AND ? GROUP BY value_currency`,
      id,
      start,
      end,
    ),
    cur,
    end,
  );
  if (!commissionable) return gross;
  return gross - sumConverted(db, commissionReversals(db, type, id, start, end).value, cur, end) + sumConverted(db, commissionReversals(db, type, id, start, end, 'commission_move').value, cur, end);
}

/**
 * Period variables for period-scope rules and for the agency/BD/publisher finance screens. For an agency or BD,
 * eligible_revenue, gift_coins and active_publishers leave out bag gifts and the part of gifts whose commission a late
 * refund took back (commission_reversal), so a period rule (AGENCY_TIER) pays no more than the app does.
 */
export function periodVariables(db: Db, type: PartyType, id: number, start: string, end: string, cur: string): Record<string, Dec> {
  const c = currency(db, cur);
  const at = end;
  const side = type !== 'publisher';
  const commission = sumConverted(
    db,
    db.all('SELECT currency, SUM(amount_minor) AS total FROM commission_allocations WHERE beneficiary_type = ? AND beneficiary_id = ? AND booked_on BETWEEN ? AND ? GROUP BY currency', type, id, start, end),
    cur,
    at,
  );
  const revenue = earningsValue(db, type, id, start, end, cur, side);
  const v: Record<string, Dec> = { commission_total: fromMinor(commission, c.decimals), eligible_revenue: fromMinor(revenue, c.decimals) };
  const n = (sql: string, ...p: any[]) => dec(db.value<number>(sql, ...p) ?? 0);
  if (type === 'agency' || type === 'bd') {
    // A publisher whose earnings an agency move brought in (commission_move) counts for the agency she went back to.
    v.active_publishers = n(`SELECT COUNT(DISTINCT publisher_id) FROM wallet_transactions WHERE (type IN ${EARNING_TYPES} OR type = 'commission_move') AND ${COMMISSIONABLE} AND ${earningScope(type)} AND booked_on BETWEEN ? AND ?`, id, start, end);
  }
  if (type === 'agency') {
    v.publisher_count = n("SELECT COUNT(*) FROM publishers WHERE agency_id = ? AND status = 'active'", id);
    const gifts = Number(db.value<number>(`SELECT COALESCE(SUM(units),0) FROM wallet_transactions WHERE ${GIFTS} AND ${COMMISSIONABLE} AND agency_id = ? AND booked_on BETWEEN ? AND ?`, id, start, end) ?? 0);
    // Only gifts' commission reversals (a call minute's is not gift coins).
    const back = Number(
      db.value<number>(
        `SELECT COALESCE(SUM(json_extract(c.meta, '$.coins')), 0) FROM wallet_transactions c JOIN wallet_transactions o ON o.id = json_extract(c.meta, '$.original_id')
          WHERE c.type = 'commission_reversal' AND o.type = 'gift_receive' AND COALESCE(json_extract(o.meta, '$.no_commission'), 0) <> 1 AND c.agency_id = ? AND c.booked_on BETWEEN ? AND ?`,
        id,
        start,
        end,
      ) ?? 0,
    );
    // Gifts an agency move brought in (commission_move rows under this agency).
    const moved = Number(
      db.value<number>(
        `SELECT COALESCE(SUM(json_extract(c.meta, '$.coins')), 0) FROM wallet_transactions c JOIN wallet_transactions o ON o.id = json_extract(c.meta, '$.original_id')
          WHERE c.type = 'commission_move' AND o.type = 'gift_receive' AND c.agency_id = ? AND c.booked_on BETWEEN ? AND ?`,
        id,
        start,
        end,
      ) ?? 0,
    );
    v.gift_coins = dec(gifts - back + moved);
  }
  if (type === 'bd') {
    v.agency_count = n("SELECT COUNT(*) FROM agencies WHERE bd_id = ? AND status = 'active'", id);
    v.new_agencies = n('SELECT COUNT(*) FROM agencies WHERE bd_id = ? AND substr(created_at,1,10) BETWEEN ? AND ?', id, start, end);
  }
  if (type === 'publisher') {
    v.gift_coins = n(`SELECT COALESCE(SUM(units),0) FROM wallet_transactions WHERE ${GIFTS} AND publisher_id = ? AND booked_on BETWEEN ? AND ?`, id, start, end);
    const mins = db.all("SELECT quantity FROM wallet_transactions WHERE type = 'call_earning' AND publisher_id = ? AND booked_on BETWEEN ? AND ?", id, start, end);
    v.call_minutes = mins.reduce((s, r) => s + (r.quantity ? dec(r.quantity) : ZERO), ZERO);
    v.active_days = n(`SELECT COUNT(DISTINCT booked_on) FROM wallet_transactions WHERE type IN ${EARNING_TYPES} AND publisher_id = ? AND booked_on BETWEEN ? AND ?`, id, start, end);
  }
  return v;
}

type Line = { kind: string; description: string; amount_minor: bigint; ref: string | null };
type Items = { allocation: number[]; adjustment: number[]; app_payout: number[] };

/** Not on a live statement other than `self` (the one being recalculated). */
const free = (kind: string, col: string) => `NOT EXISTS (SELECT 1 FROM statement_items i WHERE i.item_kind = '${kind}' AND i.item_id = ${col} AND i.statement_id <> ?)`;

/**
 * Salary or guarantee for the days [from, to], by the contract's schedule: a monthly amount is that month's share per
 * day (days / days in the month, month by month), a weekly one a seventh per day. A weekly statement of a monthly
 * contract used to pay the whole month every week (stats#25).
 */
function scheduleShare(amountMinor: bigint, schedule: string, from: string, to: string, decimals: number): bigint {
  const whole = fromMinor(amountMinor, decimals);
  if (schedule === 'weekly') return toMinor(divRound(whole * BigInt(days(from, to)), 7n), decimals);
  let sum = ZERO;
  for (let d = from; d <= to; ) {
    const [y, m] = d.split('-').map(Number);
    const monthLast = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const until = monthLast < to ? monthLast : to;
    sum += divRound(whole * BigInt(days(d, until)), BigInt(days(`${d.slice(0, 7)}-01`, monthLast)));
    d = nextDay(until);
  }
  return toMinor(sum, decimals);
}

/**
 * Builds statement lines without writing anything (also used for previews). A statement takes what no other live
 * statement holds: its period's commissions, adjustments and payouts made in the app, and those booked earlier that
 * no statement took (late arrivals into a stated period, stats#15), shown on their own lines. `self` is the statement
 * being recalculated (its own items are free for it).
 */
export function buildStatement(db: Db, type: PartyType, id: number, start: string, end: string, self = 0) {
  if (end < start) throw bad('Dönem bitişi başlangıçtan önce olamaz');
  party(db, type, id);
  const contract = activeContract(db, type, id, start, end);
  const cur = contract?.currency ?? setting(db, 'reporting_currency');
  const c = currency(db, cur);
  const lines: Line[] = [];
  const notes: string[] = [];
  const items: Items = { allocation: [], adjustment: [], app_payout: [] };

  // 1) transaction commissions, per rule, converted at period end; earlier unstated ones on their own lines
  const allocs = db.all(
    `SELECT r.code, r.name, a.currency, a.booked_on < ? AS late, SUM(a.amount_minor) AS total, COUNT(*) AS n FROM commission_allocations a
       JOIN commission_rule_versions v ON v.id = a.rule_version_id JOIN commission_rules r ON r.id = v.rule_id
      WHERE a.beneficiary_type = ? AND a.beneficiary_id = ? AND a.booked_on <= ? AND ${free('allocation', 'a.id')}
      GROUP BY r.code, a.currency, late ORDER BY late, r.code`,
    start,
    type,
    id,
    end,
    self,
  );
  for (const a of allocs) {
    const amt = convertMinor(db, a.total, a.currency, cur, end);
    const fx = a.currency === cur ? '' : ` · ${a.currency}→${cur} ${fmt(fxRate(db, a.currency, cur, end).rate, 6)}`;
    if (a.late) lines.push({ kind: 'commission', description: `${a.name} (önceki dönemlerden, hakedişe girmemiş ${a.n} kayıt${fx})`, amount_minor: amt, ref: `rule:${a.code}:late` });
    else lines.push({ kind: 'commission', description: `${a.name} (${a.n} kayıt${fx})`, amount_minor: amt, ref: `rule:${a.code}` });
  }
  items.allocation = db
    .all<{ id: number }>(`SELECT a.id FROM commission_allocations a WHERE a.beneficiary_type = ? AND a.beneficiary_id = ? AND a.booked_on <= ? AND ${free('allocation', 'a.id')}`, type, id, end, self)
    .map((r) => r.id);

  // 2) period-scope rules (targets, tiers, bonuses, deductions) valid at period end
  const vars = periodVariables(db, type, id, start, end, cur);
  const periodRules = db.all(
    `SELECT v.id, v.version, v.config, r.code, r.name FROM commission_rule_versions v JOIN commission_rules r ON r.id = v.rule_id
      WHERE v.status IN ('active','retired') AND v.valid_from <= ? AND (v.valid_to IS NULL OR v.valid_to > ?)`,
    trDayEnd(end),
    trDayEnd(end),
  );
  for (const r of periodRules) {
    const cfg = JSON.parse(r.config) as RuleConfig;
    if (cfg.scope !== 'period' || cfg.party_type !== type) continue;
    if (cfg.party_ids?.length && !cfg.party_ids.includes(id)) continue;
    if (cfg.condition && evaluate(cfg.condition, vars) === ZERO) continue;
    const rate = cfg.currency === cur ? null : fxRate(db, cfg.currency, cur, end).rate;
    const toB = (d: Dec) => (rate === null ? d : mul(d, rate));
    const base = cfg.method.type === 'fixed' ? ZERO : evaluate(cfg.measure!, vars);
    const amount = toMinor(applyMethod(cfg, base, vars, toB, {}), c.decimals, cfg.rounding);
    if (amount === 0n) continue;
    lines.push({ kind: cfg.line_kind === 'deduction' ? 'deduction' : 'bonus', description: `${r.name} v${r.version}`, amount_minor: cfg.line_kind === 'deduction' ? -amount : amount, ref: `rule:${r.code}` });
  }

  // 3) contract: fixed salary and minimum guarantee for the contract's days in the period, by its payment schedule
  if (contract) {
    const from = contract.starts_on > start ? contract.starts_on : start;
    const to = contract.ends_on && contract.ends_on < end ? contract.ends_on : end;
    const unit = contract.payment_schedule === 'weekly' ? 'haftalık' : 'aylık';
    const money = (m: number) => fmt(fromMinor(m, c.decimals), c.decimals);
    if (contract.fixed_salary_minor) {
      const sal = scheduleShare(BigInt(contract.fixed_salary_minor), contract.payment_schedule, from, to, c.decimals);
      const whole = sal === BigInt(contract.fixed_salary_minor);
      lines.push({ kind: 'salary', description: `Sabit maaş${whole ? '' : ` (${days(from, to)} gün; ${unit} ${money(contract.fixed_salary_minor)})`}`, amount_minor: sal, ref: `contract:${contract.id}` });
    }
    if (contract.min_guarantee_minor) {
      // This period's own earnings (not the earlier commissions this statement also takes).
      const earned = lines.filter((l) => ['commission', 'bonus'].includes(l.kind) && !l.ref?.endsWith(':late')).reduce((s, l) => s + l.amount_minor, 0n);
      const g = scheduleShare(BigInt(contract.min_guarantee_minor), contract.payment_schedule, from, to, c.decimals);
      const share = g === BigInt(contract.min_guarantee_minor) ? '' : `; ${days(from, to)} günün payı, ${unit} ${money(contract.min_guarantee_minor)}`;
      if (earned < g) lines.push({ kind: 'min_guarantee_topup', description: `Minimum garanti tamamlaması (garanti ${fmt(fromMinor(g, c.decimals), c.decimals)}${share})`, amount_minor: g - earned, ref: `contract:${contract.id}` });
    }
  } else notes.push('Dönemde aktif sözleşme yok: maaş ve garanti uygulanmadı, rapor para birimi kullanıldı');

  // 4) manual adjustments booked in the period (or earlier and on no statement yet)
  for (const a of db.all(`SELECT * FROM payout_adjustments j WHERE party_type = ? AND party_id = ? AND booked_on <= ? AND ${free('adjustment', 'j.id')} ORDER BY id`, type, id, end, self)) {
    lines.push({ kind: a.kind === 'deduction' ? 'deduction' : 'adjustment', description: a.booked_on < start ? `${a.reason} (önceki dönemden)` : a.reason, amount_minor: convertMinor(db, a.amount_minor, a.currency, cur, end), ref: `adjustment:${a.id}` });
    items.adjustment.push(a.id);
  }

  // 4b) money the app already paid this party (withdrawals, agency payouts): what is left to pay goes down
  if (type !== 'bd') {
    const paid = db.all(
      `SELECT id, currency, amount_minor FROM financial_transactions f WHERE ${APP_PAYOUT} AND ${type === 'publisher' ? 'publisher_id' : 'agency_id'} = ?
        AND json_extract(meta, '$.party_type') = ? AND booked_on <= ? AND ${free('app_payout', 'f.id')} ORDER BY id`,
      id,
      type,
      end,
      self,
    );
    if (paid.length) {
      const amt = paid.reduce((sum, r) => sum + convertMinor(db, r.amount_minor, r.currency, cur, end), 0n);
      lines.push({ kind: 'app_payout', description: `Uygulamada ödenen (${paid.length} ödeme)`, amount_minor: amt, ref: 'app_payout' });
      items.app_payout = paid.map((r) => r.id);
    }
  }

  // 5) negative balance of the previous statement is carried forward once
  const prev = db.get(
    "SELECT * FROM payout_statements WHERE party_type = ? AND party_id = ? AND period_end < ? AND status IN ('approved','paid') ORDER BY period_end DESC LIMIT 1",
    type,
    id,
    start,
  );
  if (prev && prev.total_minor < 0 && !db.get("SELECT 1 FROM statement_lines l JOIN payout_statements s ON s.id = l.statement_id WHERE l.ref = ? AND s.status <> 'cancelled'", `carry:${prev.id}`))
    lines.push({ kind: 'carryover', description: `Önceki dönemden devreden negatif bakiye (#${prev.id})`, amount_minor: convertMinor(db, prev.total_minor, prev.currency, cur, end), ref: `carry:${prev.id}` });

  const total = lines.reduce((s, l) => s + l.amount_minor, 0n);
  return { party_type: type, party_id: id, period_start: start, period_end: end, currency: cur, decimals: c.decimals, lines, total_minor: total, variables: Object.fromEntries(Object.entries(vars).map(([k, x]) => [k, fmt(x)])), notes, items };
}

export function calculateStatement(ctx: Ctx, type: PartyType, id: number, start: string, end: string) {
  const { db } = ctx;
  const same = db.get("SELECT id FROM payout_statements WHERE party_type = ? AND party_id = ? AND period_start = ? AND period_end = ? AND status <> 'cancelled'", type, id, start, end);
  // A statement whose dates overlap another live one of the same party would pay its salary, guarantee and period
  // rules again (a weekly and a monthly statement side by side paid the same commissions twice, stats#14).
  const overlap = db.get(
    "SELECT * FROM payout_statements WHERE party_type = ? AND party_id = ? AND status <> 'cancelled' AND period_start <= ? AND period_end >= ? AND id <> ? ORDER BY period_start LIMIT 1",
    type,
    id,
    end,
    start,
    same?.id ?? 0,
  );
  if (overlap)
    throw conflict(
      `Bu dönem, aynı tarafın ${overlap.period_start} – ${overlap.period_end} hakedişiyle (#${overlap.id}) çakışıyor. Aynı kazanç iki kez ödenmesin diye çakışan dönem hesaplanmaz: dönemi o hakedişten sonra başlatın ya da onu iptal edin.`,
    );
  const b = buildStatement(db, type, id, start, end, same?.id ?? 0);
  return db.tx(() => {
    const existing = db.get("SELECT * FROM payout_statements WHERE party_type = ? AND party_id = ? AND period_start = ? AND period_end = ? AND status <> 'cancelled'", type, id, start, end);
    let sid: number;
    if (existing) {
      if (existing.status !== 'calculated') throw conflict('Bu dönemin hakedişi onaylanmış; değişiklik için düzeltme kaydı girin');
      const before = { total_minor: existing.total_minor, lines: db.all('SELECT kind, description, amount_minor FROM statement_lines WHERE statement_id = ?', existing.id) };
      db.run('DELETE FROM statement_lines WHERE statement_id = ?', existing.id);
      db.run('DELETE FROM statement_items WHERE statement_id = ?', existing.id);
      db.run('UPDATE payout_statements SET currency = ?, total_minor = ?, calculated_at = ?, calculated_by = ? WHERE id = ?', b.currency, b.total_minor, ctx.now().toISOString(), actorId(ctx), existing.id);
      sid = existing.id;
      audit(ctx, 'statement.recalculate', 'payout_statements', sid, before, { total_minor: b.total_minor, lines: b.lines });
    } else {
      sid = db.run(
        "INSERT INTO payout_statements (party_type, party_id, period_start, period_end, currency, status, total_minor, calculated_at, calculated_by, note) VALUES (?,?,?,?,?, 'calculated', ?,?,?,?)",
        type,
        id,
        start,
        end,
        b.currency,
        b.total_minor,
        ctx.now().toISOString(),
        actorId(ctx),
        b.notes.join(' · ') || null,
      ).id;
      audit(ctx, 'statement.calculate', 'payout_statements', sid, null, { total_minor: b.total_minor, lines: b.lines });
    }
    for (const l of b.lines) db.run('INSERT INTO statement_lines (statement_id, kind, description, amount_minor, ref) VALUES (?,?,?,?,?)', sid, l.kind, l.description, l.amount_minor, l.ref);
    for (const [kind, ids] of Object.entries(b.items)) for (const itemId of ids) db.run('INSERT INTO statement_items (statement_id, item_kind, item_id) VALUES (?,?,?)', sid, kind, itemId);
    return { id: sid, ...b };
  });
}

/** Calculates every active party of a type for the period; returns per-party outcome. */
export function calculateAll(ctx: Ctx, type: PartyType, start: string, end: string) {
  const ids = ctx.db.all<{ id: number }>(`SELECT id FROM ${PARTY_TABLE[type]} WHERE status = 'active'`).map((r) => r.id);
  return ids.map((id) => {
    try {
      const s = calculateStatement(ctx, type, id, start, end);
      return { party_id: id, ok: true, statement_id: s.id, total_minor: s.total_minor };
    } catch (e: any) {
      return { party_id: id, ok: false, error: e.message };
    }
  });
}

/** Approval of a calculated statement. With dual control the calculator cannot approve their own. */
export function approveStatement(ctx: Ctx, id: number, note?: string | null) {
  const { db } = ctx;
  const s = db.get('SELECT * FROM payout_statements WHERE id = ?', id);
  if (!s) throw notFound('Hakediş');
  if (s.status !== 'calculated') throw conflict('Yalnız hesaplanmış hakediş onaylanabilir');
  if (setting(db, 'dual_control') === '1' && s.calculated_by === actorId(ctx)) throw forbidden('Görevler ayrılığı: hakedişi hesaplayan kişi onaylayamaz');
  db.run("UPDATE payout_statements SET status = 'approved', approved_by = ?, approved_at = ?, note = COALESCE(?, note) WHERE id = ?", actorId(ctx), ctx.now().toISOString(), note ?? null, id);
  audit(ctx, 'statement.approve', 'payout_statements', id, { status: 'calculated' }, { status: 'approved' }, note);
}

export function cancelStatement(ctx: Ctx, id: number, reason: string) {
  const { db } = ctx;
  const s = db.get('SELECT * FROM payout_statements WHERE id = ?', id);
  if (!s) throw notFound('Hakediş');
  if (s.paid_minor > 0) throw conflict('Ödeme yapılmış hakediş iptal edilemez');
  if (s.status === 'cancelled') return;
  db.tx(() => {
    db.run("UPDATE payout_statements SET status = 'cancelled', note = ? WHERE id = ?", reason, id);
    // What it took is free again for the next statement.
    db.run('DELETE FROM statement_items WHERE statement_id = ?', id);
  });
  audit(ctx, 'statement.cancel', 'payout_statements', id, { status: s.status }, { status: 'cancelled' }, reason);
}

export function setDispute(ctx: Ctx, id: number, amountMinor: bigint, note: string) {
  const { db } = ctx;
  const s = db.get('SELECT * FROM payout_statements WHERE id = ?', id);
  if (!s) throw notFound('Hakediş');
  if (amountMinor < 0n || amountMinor > BigInt(Math.max(0, s.total_minor))) throw bad('İtiraz tutarı 0 ile hakediş toplamı arasında olmalı');
  db.run('UPDATE payout_statements SET disputed_minor = ? WHERE id = ?', amountMinor, id);
  audit(ctx, 'statement.dispute', 'payout_statements', id, { disputed_minor: s.disputed_minor }, { disputed_minor: amountMinor }, note);
}

export function recordPayout(ctx: Ctx, id: number, p: { amount_minor: bigint; paid_on: string; method: string; reference: string | null; idempotency_key: string }) {
  const { db } = ctx;
  const dup = db.get('SELECT * FROM payouts WHERE idempotency_key = ?', p.idempotency_key);
  if (dup) {
    if (dup.statement_id !== id || BigInt(dup.amount_minor) !== p.amount_minor) throw conflict('Bu ödeme anahtarı farklı bir ödeme için kullanılmış');
    return { id: dup.id, duplicate: true };
  }
  const s = db.get('SELECT * FROM payout_statements WHERE id = ?', id);
  if (!s) throw notFound('Hakediş');
  if (s.status !== 'approved') throw conflict('Yalnız onaylı ve ödenmemiş hakedişe ödeme girilebilir');
  if (setting(db, 'dual_control') === '1' && s.approved_by === actorId(ctx) && s.calculated_by === actorId(ctx)) throw forbidden('Görevler ayrılığı');
  const open = BigInt(s.total_minor) - BigInt(s.paid_minor) - BigInt(s.disputed_minor);
  if (p.amount_minor <= 0n) throw bad('Ödeme tutarı pozitif olmalı');
  if (p.amount_minor > open) throw bad(`Ödeme açık tutarı aşıyor (itiraz hariç açık: ${fmt(fromMinor(open, currency(db, s.currency).decimals))} ${s.currency})`);
  return db.tx(() => {
    const ftId = db.run(
      `INSERT INTO financial_transactions (idempotency_key, type, occurred_at, booked_on, currency, amount_minor, net_minor, source, source_ref, meta, created_by)
       VALUES (?, 'payout', ?, ?, ?, ?, ?, 'manual', ?, ?, ?)`,
      `payout:${p.idempotency_key}`,
      p.paid_on + 'T00:00:00.000Z',
      p.paid_on,
      s.currency,
      -p.amount_minor,
      -p.amount_minor,
      `statement:${id}`,
      JSON.stringify({ party_type: s.party_type, party_id: s.party_id, method: p.method }),
      actorId(ctx),
    ).id;
    const pid = db.run(
      'INSERT INTO payouts (idempotency_key, statement_id, amount_minor, currency, paid_on, method, reference, financial_tx_id, created_by) VALUES (?,?,?,?,?,?,?,?,?)',
      p.idempotency_key,
      id,
      p.amount_minor,
      s.currency,
      p.paid_on,
      p.method,
      p.reference,
      ftId,
      actorId(ctx),
    ).id;
    const paid = BigInt(s.paid_minor) + p.amount_minor;
    db.run('UPDATE payout_statements SET paid_minor = ?, status = ? WHERE id = ?', paid, paid >= BigInt(s.total_minor) ? 'paid' : 'approved', id);
    audit(ctx, 'payout.record', 'payout_statements', id, { paid_minor: s.paid_minor }, { paid_minor: paid, payout_id: pid, amount_minor: p.amount_minor });
    return { id: pid, duplicate: false };
  });
}

export function addAdjustment(ctx: Ctx, a: { party_type: PartyType; party_id: number; amount_minor: bigint; currency: string; kind: string; reason: string; booked_on?: string | null }) {
  const { db } = ctx;
  party(db, a.party_type, a.party_id);
  const booked = a.booked_on ?? today(ctx);
  if (db.get("SELECT 1 FROM periods WHERE status = 'closed' AND starts_on <= ? AND ends_on >= ?", booked, booked)) throw conflict('Kapalı döneme düzeltme girilemez; açık bir tarih seçin');
  const id = db.run(
    'INSERT INTO payout_adjustments (party_type, party_id, booked_on, currency, amount_minor, kind, reason, created_by) VALUES (?,?,?,?,?,?,?,?)',
    a.party_type,
    a.party_id,
    booked,
    a.currency,
    a.amount_minor,
    a.kind,
    a.reason,
    actorId(ctx),
  ).id;
  audit(ctx, 'adjustment.create', 'payout_adjustments', id, null, a, a.reason);
  return { id };
}

/** Agency / BD / publisher finance summary for one period (screen 5.2). */
export function partyFinance(db: Db, type: PartyType, id: number, start: string, end: string) {
  // The preview of exactly a stated period shows that statement's own items.
  const same = db.value<number>("SELECT id FROM payout_statements WHERE party_type = ? AND party_id = ? AND period_start = ? AND period_end = ? AND status <> 'cancelled'", type, id, start, end) ?? 0;
  const b = buildStatement(db, type, id, start, end, same);
  const statements = db.all('SELECT * FROM payout_statements WHERE party_type = ? AND party_id = ? ORDER BY period_end DESC LIMIT 24', type, id);
  // Paid, pending and disputed are the selected period's (statements ending in it), not the last 24 statements'
  // (stats#31); a negative statement already carried into a later one is counted there (stats#17).
  const inRange = db.all(`SELECT * FROM payout_statements s WHERE party_type = ? AND party_id = ? AND status <> 'cancelled' AND period_end BETWEEN ? AND ? AND ${NOT_CARRIED}`, type, id, start, end);
  const sumBy = (f: (s: Row) => number) => inRange.reduce((s, x) => s + BigInt(f(x)), 0n);
  const appPaid =
    type === 'bd'
      ? 0n
      : sumConverted(
          db,
          db.all(
            `SELECT currency, SUM(-amount_minor) AS total FROM financial_transactions WHERE ${APP_PAYOUT} AND ${type === 'publisher' ? 'publisher_id' : 'agency_id'} = ? AND json_extract(meta, '$.party_type') = ? AND booked_on BETWEEN ? AND ? GROUP BY currency`,
            id,
            type,
            start,
            end,
          ),
          b.currency,
          end,
        );
  const extra: Record<string, unknown> = {};
  if (type === 'agency') {
    // Commissions to the agency's publishers and its BD, from transactions of this agency.
    const pubShare = db.all(
      `SELECT a.currency, SUM(a.amount_minor) AS total FROM commission_allocations a JOIN wallet_transactions w ON a.tx_kind = 'wallet' AND w.id = a.tx_id
        WHERE w.agency_id = ? AND a.beneficiary_type = 'publisher' AND a.booked_on BETWEEN ? AND ? GROUP BY a.currency`,
      id,
      start,
      end,
    );
    const bdShare = db.all(
      `SELECT a.currency, SUM(a.amount_minor) AS total FROM commission_allocations a JOIN wallet_transactions w ON a.tx_kind = 'wallet' AND w.id = a.tx_id
        WHERE w.agency_id = ? AND a.beneficiary_type = 'bd' AND a.booked_on BETWEEN ? AND ? GROUP BY a.currency`,
      id,
      start,
      end,
    );
    const pub = sumConverted(db, pubShare, b.currency, end);
    const bd = sumConverted(db, bdShare, b.currency, end);
    // All the agency's earnings (bag gifts included): the publisher shares subtracted below include theirs too.
    const revenue = earningsValue(db, type, id, start, end, b.currency, false);
    extra.publisher_share_minor = pub;
    extra.bd_share_minor = bd;
    extra.users_paying = db.value<number>(
      `SELECT COUNT(DISTINCT s.user_ref) FROM wallet_transactions s JOIN wallet_transactions r ON r.idempotency_key = replace(s.idempotency_key, ':send', ':recv')
        WHERE s.type = 'gift_send' AND r.agency_id = ? AND s.booked_on BETWEEN ? AND ?`,
      id,
      start,
      end,
    );
    // The agency's own cost of this period: not earlier periods' commissions, a carryover or what the app already paid.
    const own = b.lines.filter((l) => !['carryover', 'app_payout'].includes(l.kind) && !l.ref?.endsWith(':late')).reduce((s, l) => s + l.amount_minor, 0n);
    extra.net_contribution_minor = revenue - own - pub - bd;
  }
  return {
    ...b,
    items: undefined, // the ids behind the preview: not for the page
    party: party(db, type, id),
    statements,
    paid_minor: sumBy((s) => s.paid_minor) + appPaid,
    app_paid_minor: appPaid,
    pending_minor: sumBy((s) => (s.status === 'approved' ? s.total_minor - s.paid_minor : 0)),
    disputed_minor: sumBy((s) => s.disputed_minor),
    ...extra,
  };
}

/**
 * Rows of the BD and Yayıncı reports for a range. Publishers: the active ones and every other one (unmapped gift
 * receivers outside an agency, passive) with earnings, commissions or app payouts in the range (stats#31: a host
 * outside any agency who received gifts and was paid was missing).
 */
export function partyReport(db: Db, type: 'bd' | 'publisher', from: string, to: string, agencyId: number | null) {
  const ids =
    type === 'bd'
      ? db.all<{ id: number }>("SELECT id FROM business_developers WHERE status = 'active'")
      : db.all<{ id: number }>(
          `SELECT id FROM publishers WHERE (status = 'active'
             OR id IN (SELECT publisher_id FROM wallet_transactions WHERE publisher_id IS NOT NULL AND booked_on BETWEEN ? AND ?)
             OR id IN (SELECT beneficiary_id FROM commission_allocations WHERE beneficiary_type = 'publisher' AND booked_on BETWEEN ? AND ?)
             OR id IN (SELECT publisher_id FROM financial_transactions WHERE publisher_id IS NOT NULL AND booked_on BETWEEN ? AND ?))
             ${agencyId !== null ? 'AND agency_id = ?' : ''} ORDER BY status, name LIMIT 1000`,
          from,
          to,
          from,
          to,
          from,
          to,
          ...(agencyId !== null ? [agencyId] : []),
        );
  return ids.map(({ id }) => {
    const f = partyFinance(db, type, id, from, to);
    const head = type === 'bd' ? { code: f.party.code } : { external_id: f.party.external_id, status: f.party.status };
    return { id, ...head, name: f.party.name, currency: f.currency, ...f.variables, total_minor: f.total_minor, paid_minor: f.paid_minor, app_paid_minor: f.app_paid_minor, pending_minor: f.pending_minor };
  });
}

export { nextDay };
