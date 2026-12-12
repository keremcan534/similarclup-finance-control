// Point-in-time lookups: exchange rates, unit valuations, channel fees, taxes, periods.
// Every lookup takes the transaction date, so a later rate change never alters past results.

import type { Db } from '../db.ts';
import { currency, trDay } from '../context.ts';
import { HttpError } from '../lib/http.ts';
import { ONE, dec, div, fromMinor, mul, toMinor, type Dec, type RoundingMode } from '../lib/money.ts';

export class MissingRateError extends HttpError {
  constructor(from: string, to: string, at: string) {
    super(422, `${from}→${to} kuru ${trDay(at)} tarihi için tanımlı değil`, 'missing_rate', { from, to, at });
  }
}

/** Rate to multiply `from` amounts by to get `to` amounts, valid at `at`. */
export function fxRate(db: Db, from: string, to: string, at: string): { rate: Dec; id: number | null } {
  if (from === to) return { rate: ONE, id: null };
  const day = trDay(at);
  const direct = db.get('SELECT id, rate FROM exchange_rates WHERE base = ? AND quote = ? AND valid_from <= ? ORDER BY valid_from DESC, id DESC LIMIT 1', from, to, day);
  if (direct) return { rate: dec(direct.rate), id: direct.id };
  const inverse = db.get('SELECT id, rate FROM exchange_rates WHERE base = ? AND quote = ? AND valid_from <= ? ORDER BY valid_from DESC, id DESC LIMIT 1', to, from, day);
  if (inverse) return { rate: div(ONE, dec(inverse.rate)), id: inverse.id };
  throw new MissingRateError(from, to, at);
}

export function convertMinor(db: Db, minor: bigint | number, from: string, to: string, at: string, mode: RoundingMode = 'half_even'): bigint {
  if (from === to) return BigInt(minor);
  const f = currency(db, from);
  const t = currency(db, to);
  const { rate } = fxRate(db, from, to, at);
  return toMinor(mul(fromMinor(minor, f.decimals), rate), t.decimals, mode);
}

/** Like convertMinor but returns null instead of throwing, so reports can flag gaps instead of showing 0. */
export function tryConvert(db: Db, minor: bigint | number, from: string, to: string, at: string): bigint | null {
  try {
    return convertMinor(db, minor, from, to, at);
  } catch (e) {
    if (e instanceof MissingRateError) return null;
    throw e;
  }
}

export function unitValuation(db: Db, unit: string, purpose: 'revenue' | 'payout', at: string) {
  const r = db.get(
    'SELECT id, currency, value_per_unit FROM unit_valuations WHERE unit = ? AND purpose = ? AND valid_from <= ? ORDER BY valid_from DESC, id DESC LIMIT 1',
    unit,
    purpose,
    trDay(at),
  );
  return r ? { id: r.id as number, currency: r.currency as string, value: dec(r.value_per_unit) } : null;
}

export function channelFeeVersion(db: Db, channelId: number, at: string) {
  return db.get(
    `SELECT * FROM channel_fee_versions WHERE channel_id = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?)
      ORDER BY valid_from DESC, id DESC LIMIT 1`,
    channelId,
    trDay(at),
    trDay(at),
  );
}

/** Most specific tax config: "purchase:<channel>" beats "purchase". */
export function taxConfig(db: Db, appliesTo: string[], at: string) {
  for (const a of appliesTo) {
    const r = db.get(
      `SELECT * FROM tax_configurations WHERE applies_to = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?)
        ORDER BY valid_from DESC, id DESC LIMIT 1`,
      a,
      trDay(at),
      trDay(at),
    );
    if (r) return r;
  }
  return null;
}

/** Accounting date: the event date, or the first day of the next open period if its period is closed. */
export function bookingDate(db: Db, occurredAt: string): string {
  // Türkiye's day (context.ts trDay): what happens at 00:30 Türkiye time is that day's, not the day before's.
  const day = trDay(occurredAt);
  const closed = db.get("SELECT ends_on FROM periods WHERE status = 'closed' AND starts_on <= ? AND ends_on >= ?", day, day);
  if (!closed) return day;
  const lastClosed = db.value<string>("SELECT MAX(ends_on) FROM periods WHERE status = 'closed'")!;
  const next = new Date(lastClosed + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function isClosed(db: Db, day: string): boolean {
  return !!db.get("SELECT 1 FROM periods WHERE status = 'closed' AND starts_on <= ? AND ends_on >= ?", day, day);
}

/**
 * What looks wrong in a new coin/diamond value before it is saved (Panel ayarları › Jeton/elmas değeri). On 2 Dec 2026
 * "1000 elmas 1usd" went in as 1000 USD per diamond; the first assistant shares (80 diamonds) then read as 80.000 USD.
 * Warns when one unit is worth more than a sane ceiling in USD (COIN 0,05; DIAMOND 0,01, i.e. 1.000 for 50 / 10 USD),
 * or ten times more or less than the value it replaces. The caller asks staff to confirm; nothing here refuses.
 */
export function valuationWarnings(db: Db, unit: string, cur: string, value: string, purpose: string, validFrom: string): string[] {
  const out: string[] = [];
  const v = Number(value);
  const ceiling: Record<string, number> = { COIN: 0.05, DIAMOND: 0.01 };
  let usd: number | null = cur === 'USD' ? v : null;
  if (usd === null) {
    try {
      usd = (v * Number(fxRate(db, cur, 'USD', validFrom).rate)) / Number(ONE);
    } catch {
      usd = null;
    }
  }
  const per1000 = (x: number) => (x * 1000).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
  if (usd !== null && ceiling[unit] !== undefined && usd > ceiling[unit])
    out.push(`1 ${unit} = ${value} ${cur}: 1.000 ${unit} ≈ ${per1000(usd)} USD eder. "1000 birim = 1 USD" demek istediyseniz değer 0.001 olmalı.`);
  const prev = db.get('SELECT currency, value_per_unit FROM unit_valuations WHERE unit = ? AND purpose = ? ORDER BY valid_from DESC, id DESC LIMIT 1', unit, purpose);
  if (prev && prev.currency === cur && Number(prev.value_per_unit) > 0 && v > 0) {
    const r = v / Number(prev.value_per_unit);
    if (r >= 10 || r <= 0.1) out.push(`Önceki değer ${prev.value_per_unit} ${cur}; yeni değer onun ${r >= 10 ? `${Math.round(r).toLocaleString('tr-TR')} katı` : `${Math.round(1 / r).toLocaleString('tr-TR')}'de biri`}.`);
  }
  return out;
}
