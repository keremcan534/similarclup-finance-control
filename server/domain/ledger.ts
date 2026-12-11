// Ledger: every money and virtual-unit movement enters here as an event with an idempotency key.
// Rows are append-only (DB triggers); corrections are new rows that reference the original.
// Fees, taxes and valuations are resolved at the event date and frozen on the row.

import { createHash } from 'node:crypto';

import type { Db, Row } from '../db.ts';
import { actorId, audit, currency, setting, trDay, type Ctx } from '../context.ts';
import { HttpError, bad, conflict, datetime, int, notFound, oneOf, reqStr, str } from '../lib/http.ts';
import { dec, divRound, fromMinor, mul, parseMinor, pctOf, toMinor } from '../lib/money.ts';
import { AGENCY_SIDE, applyCommissions, moveCommissions, reverseCommissions } from './commission.ts';
import { bookingDate, channelFeeVersion, convertMinor, taxConfig, unitValuation } from './rates.ts';

export const EVENT_TYPES = ['purchase', 'refund', 'chargeback', 'gift', 'gift_reversal', 'call', 'game', 'bonus_grant', 'promotion', 'usage', 'publisher', 'coin_spend', 'payout', 'publisher_bonus', 'commission_reversal', 'agency_move', 'coin_transfer'] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export type EventResult = { key: string; status: 'created' | 'duplicate' | 'error'; ids?: number[]; error?: string; details?: unknown };

const payloadHash = (e: unknown) => createHash('sha256').update(JSON.stringify(e)).digest('hex').slice(0, 32);

function existing(db: Db, table: 'financial_transactions' | 'wallet_transactions', key: string, hash: string): Row | null {
  const r = db.get(`SELECT id, meta FROM ${table} WHERE idempotency_key = ?`, key);
  if (!r) return null;
  const prev = JSON.parse(r.meta).payload_hash;
  if (prev && prev !== hash) throw conflict(`"${key}" anahtarı farklı içerikle daha önce kullanılmış`);
  return r;
}

/**
 * A key the launch reset archived (server/tools/reset-app-data.ts): the event was booked before the reset, so a late
 * retry is a duplicate, never a new booking. Same content check as a live row.
 */
function archivedKey(db: Db, key: string, hash: string): boolean {
  const r = db.get<{ payload_hash: string | null }>('SELECT payload_hash FROM archived_event_keys WHERE key = ?', key);
  if (!r) return false;
  if (r.payload_hash && r.payload_hash !== hash) throw conflict(`"${key}" anahtarı farklı içerikle daha önce kullanılmış`);
  return true;
}

/** Finds or creates the publisher for a Similar Club user id; unknown ids become "unmapped". */
export function publisherFor(ctx: Ctx, ref: string): Row {
  const { db } = ctx;
  const p = db.get('SELECT * FROM publishers WHERE external_id = ?', ref);
  if (p) return p;
  const id = db.run("INSERT INTO publishers (external_id, name, status) VALUES (?, ?, 'unmapped')", ref, `Eşleşmemiş ${ref}`).id;
  audit(ctx, 'publisher.auto_create', 'publishers', id, null, { external_id: ref, status: 'unmapped' }, 'Entegrasyon olayında bilinmeyen yayıncı');
  return db.get('SELECT * FROM publishers WHERE id = ?', id)!;
}

/**
 * The agency for the app's agency id (agencies.app_id, kept by the roster sync, app-sync.ts). One the panel doesn't know
 * yet is opened under that id, so a gift made before the next hourly sync still pays its agency; the sync then gives
 * it its code, name and BD.
 */
export function agencyForApp(ctx: Ctx, ref: string): Row {
  const { db } = ctx;
  const a = db.get('SELECT * FROM agencies WHERE app_id = ?', ref);
  if (a) return a;
  const id = db.run("INSERT INTO agencies (code, name, app_id, status) VALUES (?, ?, ?, 'active')", placeholderAgencyCode(ref), `Eşleşmemiş ajans ${ref}`.slice(0, 200), ref).id;
  audit(ctx, 'agency.auto_create', 'agencies', id, null, { app_id: ref }, 'Entegrasyon olayında bilinmeyen ajans');
  return db.get('SELECT * FROM agencies WHERE id = ?', id)!;
}
export const placeholderAgencyCode = (ref: string) => `APP-${ref}`.slice(0, 40);

/**
 * The agency of a gift or call: the app's own (agency_ref, its agency id at the time; null = no agency) when the
 * event carries it, else the publisher's agency from the last roster sync (older app versions).
 */
function earningAgency(ctx: Ctx, e: any, pub: Row): number | null {
  if (!Object.hasOwn(e, 'agency_ref')) return pub.agency_id ?? null;
  if (e.agency_ref === null || e.agency_ref === '') return null;
  return agencyForApp(ctx, reqStr(e.agency_ref, 'agency_ref', 100)).id;
}

/** play_money: true marks a gift or call paid with test coins: it earns nobody anything. */
function playMoney(e: any): boolean {
  if (e.play_money === undefined || e.play_money === null || e.play_money === false) return false;
  if (e.play_money !== true) throw bad('play_money true ya da false olmalı');
  return true;
}

/**
 * commission: false marks a gift the app pays no agency commission on (a gift from Çantam, the bag: nobody paid coins
 * for it). Absent (older app versions) or true: a gift like any other.
 */
function commissionOff(e: any): boolean {
  if (e.commission === undefined || e.commission === null || e.commission === true) return false;
  if (e.commission !== false) throw bad('commission true ya da false olmalı');
  return true;
}

/** Whether the channel gives its commission back on a refund: the fee version says so, else stores do. */
function refundReturnsFee(db: Db, orig: Row): boolean {
  const v = orig.fee_version_id ? db.get('SELECT refund_returns_fee FROM channel_fee_versions WHERE id = ?', orig.fee_version_id) : null;
  if (v && v.refund_returns_fee !== null) return v.refund_returns_fee === 1;
  return db.value<string>('SELECT kind FROM payment_channels WHERE id = ?', orig.channel_id) === 'store';
}

type Base = { key: string; occurred_at: string; booked_on: string; source: string; source_ref: string | null; hash: string; created_by: number | null };

function insertFinancial(db: Db, b: Base, f: Row): number {
  return db.run(
    `INSERT INTO financial_transactions (idempotency_key, type, occurred_at, booked_on, user_ref, publisher_id, agency_id, channel_id, product_ref,
       currency, amount_minor, tax_minor, fee_minor, net_minor, fee_version_id, tax_config_id, units, reverses_id, source, source_ref, meta, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    f.key ?? b.key,
    f.type,
    b.occurred_at,
    b.booked_on,
    f.user_ref ?? null,
    f.publisher_id ?? null,
    f.agency_id ?? null,
    f.channel_id ?? null,
    f.product_ref ?? null,
    f.currency,
    f.amount_minor,
    f.tax_minor ?? 0n,
    f.fee_minor ?? 0n,
    f.net_minor,
    f.fee_version_id ?? null,
    f.tax_config_id ?? null,
    f.units ?? 0,
    f.reverses_id ?? null,
    b.source,
    b.source_ref,
    JSON.stringify({ ...(f.meta ?? {}), payload_hash: b.hash }),
    b.created_by,
  ).id;
}

/** Inserts a wallet row; the monetary value is frozen from the valuation in force at the event date. */
function insertWallet(db: Db, b: Base, w: Row): number {
  let valueCurrency: string | null = w.value_currency ?? null;
  let valueMinor: bigint | null = w.value_minor ?? null;
  let valuationId: number | null = w.valuation_id ?? null;
  if (valueMinor === null) {
    const val = unitValuation(db, w.unit, 'revenue', b.occurred_at);
    if (val) {
      const c = currency(db, val.currency);
      valueCurrency = val.currency;
      valueMinor = toMinor(mul(dec(BigInt(w.units)), val.value), c.decimals);
      valuationId = val.id;
    }
  }
  return db.run(
    `INSERT INTO wallet_transactions (idempotency_key, type, occurred_at, booked_on, user_ref, publisher_id, agency_id, unit, units, item_ref, event_ref,
       quantity, value_currency, value_minor, valuation_id, reverses_id, financial_tx_id, source, source_ref, meta, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    w.key,
    w.type,
    b.occurred_at,
    b.booked_on,
    w.user_ref ?? null,
    w.publisher_id ?? null,
    w.agency_id ?? null,
    w.unit,
    w.units,
    w.item_ref ?? null,
    w.event_ref ?? null,
    w.quantity ?? null,
    valueCurrency,
    valueMinor,
    valuationId,
    w.reverses_id ?? null,
    w.financial_tx_id ?? null,
    b.source,
    b.source_ref,
    JSON.stringify({ ...(w.meta ?? {}), payload_hash: b.hash }),
    b.created_by,
  ).id;
}

const coins = (v: unknown, field: string) => int(v, field, { required: true, min: 0 }) as number;

// ---- event handlers --------------------------------------------------------------------
function purchase(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const ch = db.get('SELECT * FROM payment_channels WHERE code = ?', reqStr(e.channel, 'channel'));
  if (!ch) throw bad(`Tanımsız ödeme kanalı: ${e.channel}`);
  const cur = currency(db, reqStr(e.currency, 'currency'));
  if (cur.kind !== 'fiat') throw bad('Satın alma para birimi gerçek para olmalı');
  const gross = parseMinor(reqStr(e.amount, 'amount'), cur.decimals);
  if (gross <= 0n) throw bad('amount pozitif olmalı');

  const tax = taxConfig(db, [`purchase:${ch.code}`, 'purchase'], b.occurred_at);
  let taxMinor = 0n;
  if (tax) {
    const p = dec(tax.percent);
    taxMinor = tax.inclusive ? divRound(gross * p, 100n * 10n ** 12n + p) : toMinor(pctOf(fromMinor(gross, cur.decimals), p), cur.decimals);
  }
  const fee = channelFeeVersion(db, ch.id, b.occurred_at);
  let feeMinor = 0n;
  if (fee) {
    feeMinor = toMinor(pctOf(fromMinor(gross, cur.decimals), dec(fee.percent)), cur.decimals);
    if (fee.fixed_fee_minor) feeMinor += convertMinor(db, fee.fixed_fee_minor, fee.currency, cur.code, b.occurred_at);
  }
  const units = int(e.coins, 'coins', { min: 0 }) ?? 0;
  const id = insertFinancial(db, b, {
    type: 'purchase',
    user_ref: str(e.user_ref, 'user_ref', { max: 100 }),
    channel_id: ch.id,
    product_ref: str(e.product_ref, 'product_ref', { max: 100 }),
    currency: cur.code,
    amount_minor: gross,
    tax_minor: taxMinor,
    fee_minor: feeMinor,
    net_minor: gross - taxMinor - feeMinor,
    fee_version_id: fee?.id ?? null,
    tax_config_id: tax?.id ?? null,
    units,
    meta: fee ? {} : { warning: 'Kanal kesinti tarifesi tanımlı değil — kesinti 0 kabul edilmedi, kontrol edin' },
  });
  const ids = [id];
  if (units > 0)
    ids.push(
      insertWallet(db, b, {
        key: `${b.key}:coins`,
        type: 'coin_credit',
        user_ref: e.user_ref ?? null,
        unit: setting(db, 'coin_unit'),
        units,
        value_currency: cur.code,
        value_minor: gross,
        financial_tx_id: id,
      }),
    );
  applyCommissions(db, 'financial', id);
  return ids;
}

function refund(ctx: Ctx, e: any, b: Base, type: 'refund' | 'chargeback'): number[] {
  const { db } = ctx;
  const orig = db.get("SELECT * FROM financial_transactions WHERE idempotency_key = ? AND type = 'purchase'", reqStr(e.original_key, 'original_key'));
  if (!orig) throw bad(`İade edilecek satın alma bulunamadı: ${e.original_key}`);
  const cur = currency(db, orig.currency);
  const refunded = -BigInt(db.value<number>("SELECT COALESCE(SUM(amount_minor),0) FROM financial_transactions WHERE reverses_id = ? AND type IN ('refund','chargeback')", orig.id) ?? 0);
  const left = BigInt(orig.amount_minor) - refunded;
  const amount = e.amount === undefined || e.amount === null || e.amount === '' ? left : parseMinor(e.amount, cur.decimals);
  if (amount <= 0n) throw bad('İade tutarı pozitif olmalı');
  if (amount > left) throw bad(`İade tutarı kalan tutarı aşıyor (kalan ${fromMinor(left, cur.decimals)})`);
  // Coins the app actually took back (all of the purchase's lots: pack, first-purchase gift, extra, campaign); coins
  // already spent stay spent. Older app versions don't say: the pack's coins in proportion, as before.
  const recovered = e.coins_recovered === undefined || e.coins_recovered === null ? null : (int(e.coins_recovered, 'coins_recovered', { min: 0 }) as number);
  const tax = divRound(BigInt(orig.tax_minor) * amount, BigInt(orig.amount_minor));
  const fv = orig.channel_id ? channelFeeVersion(db, orig.channel_id, b.occurred_at) : null;
  const feeField = type === 'refund' ? 'refund_fee_minor' : 'chargeback_fee_minor';
  const fixedFee = fv && fv[feeField] ? convertMinor(db, fv[feeField], fv.currency, cur.code, b.occurred_at) : 0n;
  // The store's own commission on the sale comes back with a refund when the channel gives it back (Google Play,
  // App Store), in proportion; the last refund takes what is left so the parts add up to the original fee.
  let returned = 0n;
  if (type === 'refund' && BigInt(orig.fee_minor) > 0n && refundReturnsFee(db, orig)) {
    const before = BigInt(db.value<number>("SELECT COALESCE(SUM(json_extract(meta, '$.fee_returned_minor')), 0) FROM financial_transactions WHERE reverses_id = ? AND type = 'refund'", orig.id) ?? 0);
    const rest = BigInt(orig.fee_minor) - before;
    returned = amount === left ? rest : divRound(BigInt(orig.fee_minor) * amount, BigInt(orig.amount_minor));
    if (returned > rest) returned = rest;
  }
  const fee = fixedFee - returned;
  const id = insertFinancial(db, b, {
    type,
    user_ref: orig.user_ref,
    channel_id: orig.channel_id,
    product_ref: orig.product_ref,
    currency: cur.code,
    amount_minor: -amount,
    tax_minor: -tax,
    fee_minor: fee,
    net_minor: -amount + tax - fee,
    fee_version_id: fv?.id ?? null,
    reverses_id: orig.id,
    meta: { reason: str(e.reason, 'reason', { max: 500 }), ...(returned ? { fee_returned_minor: Number(returned) } : {}), ...(recovered !== null ? { coins_recovered: recovered } : {}) },
  });
  const ids = [id];
  if (orig.units || recovered) {
    const back = recovered ?? Number(divRound(BigInt(orig.units) * amount, BigInt(orig.amount_minor), 'half_up'));
    const credit = db.get("SELECT id FROM wallet_transactions WHERE financial_tx_id = ? AND type = 'coin_credit'", orig.id);
    if (back > 0)
      ids.push(
        insertWallet(db, b, {
          key: `${b.key}:coins`,
          type: 'reversal',
          user_ref: orig.user_ref,
          unit: setting(db, 'coin_unit'),
          units: -back,
          value_currency: cur.code,
          value_minor: -amount,
          reverses_id: credit?.id ?? null,
          financial_tx_id: id,
          meta: { reason: type },
        }),
      );
  }
  reverseCommissions(db, 'financial', orig.id, db.get('SELECT * FROM financial_transactions WHERE id = ?', id) as any, amount, BigInt(orig.amount_minor));
  return ids;
}

function gift(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const ref = reqStr(e.publisher_ref, 'publisher_ref', 100);
  const n = coins(e.coins, 'coins');
  if (n <= 0) throw bad('coins pozitif olmalı');
  const unit = setting(db, 'coin_unit');
  const play = playMoney(e);
  const off = commissionOff(e);
  const common = { item_ref: str(e.gift_ref, 'gift_ref', { max: 100 }), event_ref: str(e.event_ref, 'event_ref', { max: 100 }) };
  // A play-money gift: the sender's coins are spent, but the receiver, their agency and BD earn nothing from it.
  if (play) return [insertWallet(db, b, { key: `${b.key}:send`, type: 'gift_send', user_ref: str(e.sender_ref, 'sender_ref', { max: 100 }), unit, units: -n, ...common, meta: { room_ref: e.room_ref ?? null, play_money: true, publisher_ref: ref } })];
  const pub = publisherFor(ctx, ref);
  const agency = earningAgency(ctx, e, pub);
  // A bag gift (commission: false): the publisher earns as on any gift, the agency and BD don't (commission.ts calculate
  // reads no_commission from the row, so a retried calculation leaves them out too). The agency stays on the row for reports.
  const meta = { room_ref: e.room_ref ?? null, ...(off && { no_commission: true }) };
  const send = insertWallet(db, b, { key: `${b.key}:send`, type: 'gift_send', user_ref: str(e.sender_ref, 'sender_ref', { max: 100 }), unit, units: -n, ...common, meta });
  const recv = insertWallet(db, b, { key: `${b.key}:recv`, type: 'gift_receive', publisher_id: pub.id, agency_id: agency, unit, units: n, ...common, meta });
  applyCommissions(db, 'wallet', recv);
  return [send, recv];
}

/**
 * Part or all of a gift (or paid call minute) taken back from its receiver, as the app does with locked diamonds when
 * the coins that paid for it are refunded: the receiver's earning and its commissions go back in proportion.
 */
function giftReversal(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const k = reqStr(e.original_key, 'original_key', 200);
  const orig = db.get("SELECT * FROM wallet_transactions WHERE idempotency_key IN (?, ?) AND type IN ('gift_receive','call_earning')", `${k}:recv`, `${k}:earn`);
  if (!orig) throw bad(`Geri alınacak hediye bulunamadı: ${k}`);
  const n = coins(e.coins, 'coins');
  if (n <= 0) throw bad('coins pozitif olmalı');
  const prior = db.get("SELECT COALESCE(SUM(units), 0) AS units, COALESCE(SUM(value_minor), 0) AS value FROM wallet_transactions WHERE reverses_id = ? AND type = 'reversal'", orig.id)!;
  const left = Number(orig.units) + Number(prior.units);
  if (n > left) throw bad(`Geri alınan jeton hediyenin kalanını aşıyor (kalan ${left})`);
  // In proportion; the last part takes what is left of the value so the parts add up to the gift.
  const value = orig.value_minor === null ? null : n === left ? -(BigInt(orig.value_minor) + BigInt(prior.value)) : -divRound(BigInt(orig.value_minor) * BigInt(n), BigInt(orig.units));
  const id = insertWallet(db, b, {
    key: b.key,
    type: 'reversal',
    publisher_id: orig.publisher_id,
    agency_id: orig.agency_id,
    unit: orig.unit,
    units: -n,
    item_ref: orig.item_ref,
    event_ref: orig.event_ref,
    quantity: orig.quantity,
    value_currency: orig.value_currency,
    value_minor: value,
    reverses_id: orig.id,
    meta: { reason: str(e.reason, 'reason', { max: 500 }), reversal_of_type: orig.type },
  });
  reverseCommissions(db, 'wallet', orig.id, db.get('SELECT * FROM wallet_transactions WHERE id = ?', id) as any, BigInt(n), BigInt(orig.units));
  return [id];
}

/**
 * The agency and BD shares of part of a gift (or paid call minute) the app took back, while the publisher keeps the
 * earning: a store refund whose diamonds the app could no longer take (they had unlocked, or were spent) still takes
 * the agency's commission on them back. A wallet row of 0 units (no earning or value moves; reverses_id stays empty, so
 * the gift can still be reversed by hand) whose meta names the gift and the coins; its key is the event's.
 */
function commissionReversal(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const k = reqStr(e.original_key, 'original_key', 200);
  const orig = db.get("SELECT * FROM wallet_transactions WHERE idempotency_key IN (?, ?) AND type IN ('gift_receive','call_earning')", `${k}:recv`, `${k}:earn`);
  if (!orig) throw bad(`Komisyonu geri alınacak hediye bulunamadı: ${k}`);
  const n = coins(e.coins, 'coins');
  if (n <= 0) throw bad('coins pozitif olmalı');
  const left = coinsLeft(db, orig);
  if (n > left) throw bad(`Komisyonu geri alınan jeton hediyenin kalanını aşıyor (kalan ${left})`);
  return [takeCommissionBack(db, b, b.key, orig, n, str(e.reason, 'reason', { max: 500 }))];
}

/** A gift's coins whose agency side is still on it: less those taken back with the earning and those reversed here. */
function coinsLeft(db: Db, orig: Row): number {
  const reversed = -Number(db.value<number>("SELECT COALESCE(SUM(units), 0) FROM wallet_transactions WHERE reverses_id = ? AND type = 'reversal'", orig.id) ?? 0);
  const before = Number(db.value<number>("SELECT COALESCE(SUM(json_extract(meta, '$.coins')), 0) FROM wallet_transactions WHERE type = 'commission_reversal' AND json_extract(meta, '$.original_id') = ?", orig.id) ?? 0);
  return Number(orig.units) - reversed - before;
}

/** The commission_reversal row of `n` coins of gift `orig` (key `key`) with its agency and BD allocations reversed. */
function takeCommissionBack(db: Db, b: Base, key: string, orig: Row, n: number, reason: string | null): number {
  const id = insertWallet(db, b, {
    key,
    type: 'commission_reversal',
    publisher_id: orig.publisher_id,
    agency_id: orig.agency_id,
    unit: orig.unit,
    units: 0,
    item_ref: orig.item_ref,
    event_ref: orig.event_ref,
    value_currency: orig.value_currency,
    value_minor: 0n,
    meta: { reason, original_id: orig.id, original_type: orig.type, coins: n },
  });
  reverseCommissions(db, 'wallet', orig.id, db.get('SELECT * FROM wallet_transactions WHERE id = ?', id) as any, BigInt(n), BigInt(orig.units), (o) => AGENCY_SIDE.includes(o.beneficiary_type));
  return id;
}

/**
 * A publisher the app brought back to her earlier agency (its agency-admin.mjs reclaim): the agency and BD shares of
 * her gifts and paid minutes booked to agency `from_agency_ref` since `since` move to agency `agency_ref`. Per earning:
 * a commission_reversal row (the old agency's shares come back, as for a late refund) and a commission_move row of 0
 * units under the new agency, with the shares the rules give that agency on the same coins. Her earning stays.
 */
/**
 * Coins changing hands with no money in it: a Jeton Noktası loading a user's coins (the app's jeton.mjs; the coins were
 * sold to the Jeton Noktası first, the purchase it sent then). Two coin_transfer rows, out of from_ref and into
 * user_ref, at no value: no revenue, no commission, only each one's coin balance (Bakiyeler, the negative balance
 * alert) follows the coins.
 */
function coinTransfer(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const n = coins(e.coins, 'coins');
  if (n <= 0) throw bad('coins 0 olamaz');
  const from = reqStr(e.from_ref, 'from_ref', 100);
  const to = reqStr(e.user_ref, 'user_ref', 100);
  if (from === to) throw bad('Jeton aynı kişiye aktarılamaz');
  const unit = setting(db, 'coin_unit');
  const via = str(e.channel_ref, 'channel_ref', { max: 100 });
  const row = (key: string, user: string, units: number) =>
    insertWallet(db, b, { key, type: 'coin_transfer', user_ref: user, unit, units, item_ref: via, value_currency: null, value_minor: 0n, meta: { from_ref: from, to_ref: to } });
  return [row(`${b.key}:out`, from, -n), row(`${b.key}:in`, to, n)];
}

function agencyMove(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const pub = publisherFor(ctx, reqStr(e.publisher_ref, 'publisher_ref', 100));
  const from = agencyForApp(ctx, reqStr(e.from_agency_ref, 'from_agency_ref', 100));
  const to = agencyForApp(ctx, reqStr(e.agency_ref, 'agency_ref', 100));
  if (from.id === to.id) throw bad('Ajans aynı');
  const since = datetime(e.since, 'since');
  const rows = db.all(
    `SELECT * FROM wallet_transactions WHERE type IN ('gift_receive','call_earning') AND publisher_id = ? AND agency_id = ? AND occurred_at >= ?
        AND COALESCE(json_extract(meta, '$.no_commission'), 0) <> 1 ORDER BY id`,
    pub.id,
    from.id,
    since,
  );
  // The move itself (0 units, under the agency she went back to): its key answers a resend, even when nothing moved.
  const ids: number[] = [
    insertWallet(db, b, { key: `${b.key}:move`, type: 'agency_move', publisher_id: pub.id, agency_id: to.id, unit: setting(db, 'coin_unit'), units: 0, value_minor: 0n, value_currency: null, meta: { from_agency_id: from.id, since } }),
  ];
  for (const orig of rows) {
    const n = coinsLeft(db, orig);
    if (n <= 0) continue;
    ids.push(takeCommissionBack(db, b, `${b.key}:r${orig.id}`, orig, n, 'agency_move'));
    const id = insertWallet(db, b, {
      key: `${b.key}:m${orig.id}`,
      type: 'commission_move',
      publisher_id: orig.publisher_id,
      agency_id: to.id,
      unit: orig.unit,
      units: 0,
      item_ref: orig.item_ref,
      event_ref: orig.event_ref,
      value_currency: orig.value_currency,
      value_minor: 0n,
      meta: { original_id: orig.id, original_type: orig.type, coins: n, from_agency_id: from.id },
    });
    moveCommissions(db, orig as any, db.get('SELECT * FROM wallet_transactions WHERE id = ?', id) as any, to.id, BigInt(n));
    ids.push(id);
  }
  return ids;
}

function call(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const ref = reqStr(e.publisher_ref, 'publisher_ref', 100);
  const n = coins(e.coins, 'coins');
  const minutes = reqStr(e.minutes, 'minutes', 20);
  dec(minutes);
  const unit = setting(db, 'coin_unit');
  const kind = e.kind === 'video' ? 'video' : 'voice';
  const play = playMoney(e);
  const charge = insertWallet(db, b, { key: `${b.key}:charge`, type: 'call_charge', user_ref: str(e.user_ref, 'user_ref', { max: 100 }), unit, units: -n, quantity: minutes, item_ref: kind, ...(play ? { meta: { play_money: true, publisher_ref: ref } } : {}) });
  if (play) return [charge];
  const pub = publisherFor(ctx, ref);
  const earn = insertWallet(db, b, { key: `${b.key}:earn`, type: 'call_earning', publisher_id: pub.id, agency_id: earningAgency(ctx, e, pub), unit, units: n, quantity: minutes, item_ref: kind });
  applyCommissions(db, 'wallet', earn);
  return [charge, earn];
}

/**
 * Money the app paid out: a host's withdrawal ("withdrawal-<id>") or an agency's commission payout
 * ("agency-payout-<id>"). Booked as a payout of that party, so the paid cards, the party's pending amount and its next
 * statement see it (a statement takes it as an "Uygulamada ödenen" line).
 */
function payout(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const type = e.beneficiary_type;
  if (type !== 'publisher' && type !== 'agency') throw bad('beneficiary_type publisher ya da agency olmalı');
  const ref = reqStr(e.party_ref, 'party_ref', 100);
  const cur = currency(db, reqStr(e.currency, 'currency'));
  if (cur.kind !== 'fiat') throw bad('Ödeme para birimi gerçek para olmalı');
  const amount = parseMinor(reqStr(e.amount, 'amount'), cur.decimals);
  if (amount <= 0n) throw bad('amount pozitif olmalı');
  const diamonds = int(e.diamonds, 'diamonds', { min: 0 }) ?? null;
  const party = type === 'publisher' ? publisherFor(ctx, ref) : agencyForApp(ctx, ref);
  return [
    insertFinancial(db, b, {
      type: 'payout',
      publisher_id: type === 'publisher' ? party.id : null,
      agency_id: type === 'agency' ? party.id : null,
      currency: cur.code,
      amount_minor: -amount,
      net_minor: -amount,
      meta: { origin: 'app', party_type: type, party_id: party.id, party_ref: ref, diamonds },
    }),
  ];
}

function game(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const unit = setting(db, 'coin_unit');
  const ref = reqStr(e.game_ref, 'game_ref', 100);
  const user = str(e.user_ref, 'user_ref', { max: 100 });
  const ids = [insertWallet(db, b, { key: `${b.key}:entry`, type: 'game_entry', user_ref: user, unit, units: -coins(e.entry_coins, 'entry_coins'), item_ref: ref })];
  const payout = int(e.payout_coins, 'payout_coins', { min: 0 }) ?? 0;
  if (payout > 0) ids.push(insertWallet(db, b, { key: `${b.key}:result`, type: 'game_result', user_ref: user, unit, units: payout, item_ref: ref }));
  for (const id of ids) applyCommissions(db, 'wallet', id);
  return ids;
}

function grant(ctx: Ctx, e: any, b: Base, type: 'bonus_grant' | 'promotion' | 'coin_spend'): number[] {
  const { db } = ctx;
  const n = coins(e.coins, 'coins');
  const user = str(e.user_ref, 'user_ref', { max: 100 });
  // A game bet given back (the app's bonus_grant oyun_bahis_iadesi) names its stake: the coin_spend (or a game event's
  // entry) it reverses, so the game's revenue, coins and uses are net of it (reports.ts catalogCosts, catalogReport).
  // Without original_key (older app versions) it is a plain grant, as before.
  let stake: Row | undefined;
  if (e.original_key !== undefined && e.original_key !== null) {
    if (type !== 'bonus_grant') throw bad('original_key yalnız bonus_grant (geri verilen oyun bahsi) için gönderilir');
    const k = reqStr(e.original_key, 'original_key', 200);
    stake = db.get("SELECT * FROM wallet_transactions WHERE idempotency_key IN (?, ?) AND type IN ('coin_spend','game_entry')", k, `${k}:entry`);
    if (!stake) throw bad(`Geri verilen bahis bulunamadı: ${k}`);
    if (user !== null && stake.user_ref !== null && stake.user_ref !== user) throw bad(`Geri verilen bahis (${k}) başka bir kullanıcının`);
    const given = Number(db.value<number>("SELECT COALESCE(SUM(units), 0) FROM wallet_transactions WHERE reverses_id = ? AND type = 'bonus_grant'", stake.id) ?? 0);
    const left = -Number(stake.units) - given;
    if (n > left) throw bad(`Geri verilen jeton bahsin kalanını aşıyor (kalan ${left})`);
  }
  const id = insertWallet(db, b, {
    key: b.key,
    type,
    user_ref: user,
    unit: setting(db, 'coin_unit'),
    units: type === 'coin_spend' ? -n : n,
    item_ref: str(e.item_ref ?? e.campaign_ref, 'campaign_ref', { max: 100 }),
    ...(stake && { reverses_id: stake.id, meta: { original_key: stake.idempotency_key } }),
  });
  applyCommissions(db, 'wallet', id);
  return [id];
}

export const PUBLISHER_BONUS_KINDS = ['host_bonus', 'assistant_share'] as const;

/**
 * Diamonds the app gives a publisher outside a gift: the weekly host bonus (kind host_bonus) and an agency assistant's
 * share of the agency's commission (assistant_share); reversal: true, what the app took back of them. A publisher_earning
 * row of the diamond unit, valued at the diamond's payout value ("Ödeme karşılığı") of its day: the commission engine
 * books it to the publisher (the system rule UYG_YAYINCI_BONUSU, migration 020; the gift rules don't take
 * publisher_earning, so no agency or BD commission), a take-back as the same booking negative. agency_ref as on a gift:
 * the agency it came through, kept for the agency's reports.
 */
function publisherBonus(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const ref = reqStr(e.publisher_ref, 'publisher_ref', 100);
  const n = int(e.diamonds, 'diamonds', { required: true, min: 1 }) as number;
  const kind = oneOf(e.kind, 'kind', PUBLISHER_BONUS_KINDS);
  if (e.reversal !== undefined && e.reversal !== null && typeof e.reversal !== 'boolean') throw bad('reversal true ya da false olmalı');
  const back = e.reversal === true;
  const unit = setting(db, 'diamond_unit');
  const val = unitValuation(db, unit, 'payout', b.occurred_at);
  if (!val)
    throw bad(
      `Elmasın ödeme karşılığı ${trDay(b.occurred_at)} tarihi için tanımlı değil: Panel ayarları › Jeton/elmas değeri'nde ${unit} için bu tarihten önce başlayan bir "Ödeme/ekonomik maliyet karşılığı" girin. Uygulama olayı sonra yeniden gönderir.`,
    );
  const value = toMinor(mul(dec(BigInt(n)), val.value), currency(db, val.currency).decimals);
  const pub = publisherFor(ctx, ref);
  const id = insertWallet(db, b, {
    key: b.key,
    type: 'publisher_earning',
    publisher_id: pub.id,
    agency_id: earningAgency(ctx, e, pub),
    unit,
    units: back ? -n : n,
    item_ref: kind,
    value_currency: val.currency,
    value_minor: back ? -value : value,
    valuation_id: val.id,
    meta: back ? { reversal: true } : {},
  });
  applyCommissions(db, 'wallet', id);
  return [id];
}

function usage(ctx: Ctx, e: any, b: Base): number[] {
  const { db } = ctx;
  const p = db.get('SELECT id FROM service_providers WHERE code = ?', reqStr(e.provider_code, 'provider_code', 100));
  if (!p) throw bad(`Tanımsız servis sağlayıcı: ${e.provider_code}`);
  const period = reqStr(e.period ?? b.occurred_at.slice(0, 7), 'period', 7);
  if (!/^\d{4}-\d{2}$/.test(period)) throw bad('period YYYY-AA olmalı');
  const qty = reqStr(e.quantity, 'quantity', 30);
  if (dec(qty) < 0n) throw bad('quantity negatif olamaz');
  const prev = db.get('SELECT id FROM service_usage_records WHERE idempotency_key = ?', b.key);
  if (prev) return [prev.id];
  return [
    db.run(
      'INSERT INTO service_usage_records (idempotency_key, provider_id, service, period, usage_date, quantity, source, note, created_by) VALUES (?,?,?,?,?,?,?,?,?)',
      b.key,
      p.id,
      reqStr(e.service, 'service', 100),
      period,
      b.occurred_at.slice(0, 10),
      qty,
      b.source,
      str(e.note, 'note', { max: 500 }),
      b.created_by,
    ).id,
  ];
}

function publisherEvent(ctx: Ctx, e: any): number[] {
  const { db } = ctx;
  const ext = reqStr(e.external_id, 'external_id', 100);
  const agency = e.agency_code ? db.get('SELECT id FROM agencies WHERE code = ?', String(e.agency_code)) : null;
  if (e.agency_code && !agency) throw bad(`Tanımsız ajans kodu: ${e.agency_code}`);
  const before = db.get('SELECT * FROM publishers WHERE external_id = ?', ext);
  const name = str(e.name, 'name', { max: 200 }) ?? before?.name ?? ext;
  if (before) {
    db.run("UPDATE publishers SET name = ?, agency_id = ?, status = CASE WHEN status = 'unmapped' THEN 'active' ELSE status END WHERE id = ?", name, agency?.id ?? before.agency_id, before.id);
    audit(ctx, 'publisher.sync', 'publishers', before.id, before, db.get('SELECT * FROM publishers WHERE id = ?', before.id));
    return [before.id];
  }
  const id = db.run('INSERT INTO publishers (external_id, name, agency_id) VALUES (?,?,?)', ext, name, agency?.id ?? null).id;
  audit(ctx, 'publisher.sync', 'publishers', id, null, { external_id: ext, name, agency_id: agency?.id ?? null });
  return [id];
}

/** Processes one event atomically. Duplicate keys return the original ids instead of creating new rows. */
export function ingestEvent(ctx: Ctx, e: any, source: string, sourceRef: string | null = null): EventResult {
  const key = typeof e?.idempotency_key === 'string' ? e.idempotency_key.trim() : '';
  try {
    if (!key || key.length > 200) throw bad('idempotency_key zorunlu (en fazla 200 karakter)');
    const type = e.type as EventType;
    if (!EVENT_TYPES.includes(type)) throw bad(`Bilinmeyen olay türü: ${e.type}`);
    const hash = payloadHash(e);
    const { db } = ctx;
    if (type === 'publisher') return { key, status: 'created', ids: db.tx(() => publisherEvent(ctx, e)) };
    const table = ['purchase', 'refund', 'chargeback', 'payout'].includes(type) ? 'financial_transactions' : 'wallet_transactions';
    const probeKey = { gift: `${key}:send`, call: `${key}:charge`, game: `${key}:entry`, agency_move: `${key}:move`, coin_transfer: `${key}:in` }[type as string] ?? key;
    if (type !== 'usage') {
      const dup = existing(db, table, probeKey, hash);
      if (dup) return { key, status: 'duplicate', ids: [dup.id] };
    } else if (db.get('SELECT 1 FROM service_usage_records WHERE idempotency_key = ?', key)) return { key, status: 'duplicate' };
    if (archivedKey(db, probeKey, hash)) return { key, status: 'duplicate', ids: [] };
    const occurred = datetime(e.occurred_at ?? ctx.now().toISOString(), 'occurred_at');
    if (new Date(occurred).getTime() > ctx.now().getTime() + 5 * 60_000) throw bad('occurred_at gelecekte olamaz');
    const b: Base = { key, occurred_at: occurred, booked_on: bookingDate(db, occurred), source, source_ref: sourceRef, hash, created_by: actorId(ctx) };
    const ids = db.tx(() => {
      switch (type) {
        case 'purchase':
          return purchase(ctx, e, b);
        case 'refund':
        case 'chargeback':
          return refund(ctx, e, b, type);
        case 'gift':
          return gift(ctx, e, b);
        case 'gift_reversal':
          return giftReversal(ctx, e, b);
        case 'commission_reversal':
          return commissionReversal(ctx, e, b);
        case 'agency_move':
          return agencyMove(ctx, e, b);
        case 'coin_transfer':
          return coinTransfer(ctx, e, b);
        case 'payout':
          return payout(ctx, e, b);
        case 'call':
          return call(ctx, e, b);
        case 'game':
          return game(ctx, e, b);
        case 'bonus_grant':
        case 'promotion':
        case 'coin_spend':
          return grant(ctx, e, b, type);
        case 'publisher_bonus':
          return publisherBonus(ctx, e, b);
        case 'usage':
          return usage(ctx, e, b);
      }
      throw bad('Desteklenmeyen olay');
    });
    return { key, status: 'created', ids };
  } catch (err) {
    if (err instanceof HttpError) return { key, status: 'error', error: err.message, details: err.details };
    throw err;
  }
}

/**
 * Keys the app's feed (its finance-sync.mjs) makes: `ledger-<id>`, `purchase-<id>`, `refund-…`, `withdrawal-<id>`,
 * `agency-payout-<id>`, `agency-reclaim-<id>`, `vip-…`, `usage-…`, and any key with ':' (the app's derived keys and the panel's own
 * `reverse:<key>`). A key staff take first by hand or by CSV would make the app's real event a conflict, refused for
 * good, with the staff figure in the books instead (the same hole as a pre-used server ref in the app).
 */
const APP_KEY = /^(ledger|purchase|refund|withdrawal|agency-payout|agency-reclaim|vip|usage)-|:/i;

/** The integration connection the app's feed sends with (bootstrap.ts makes it; codes are unique). */
export const APP_INTEGRATION = 'similarclub';

/**
 * Refuses an app-shaped key on an event the app did not send: staff entries (manual, CSV) and any other integration
 * (a payment provider's or a test connection's key must not take the app's keys first either). A publisher row (no
 * money) is exempt.
 */
export function assertStaffKey(e: any, by: 'staff' | 'integration' = 'staff') {
  const k = typeof e?.idempotency_key === 'string' ? e.idempotency_key.trim() : '';
  if (e?.type !== 'publisher' && APP_KEY.test(k))
    throw bad(
      by === 'staff'
        ? `"${k}" anahtarı uygulamanın kayıtlarına ayrılmıştır; elle girişte "manuel-" ile başlayan ve ":" içermeyen bir anahtar kullanın`
        : `"${k}" anahtarı Similar Club uygulamasının kayıtlarına ayrılmıştır; bu entegrasyon kendi önekiyle başlayan ve ":" içermeyen bir anahtar göndermeli`,
    );
}

/**
 * Ingests a batch. guard: events entered by hand or CSV ('staff') or sent by an integration other than the app's
 * ('integration'), whose app-shaped keys are refused row by row (assertStaffKey); false for the app's own feed.
 */
export function ingestEvents(ctx: Ctx, events: unknown[], source: string, integrationId: number | null, kind = 'events', guard: false | 'staff' | 'integration' = false) {
  if (!Array.isArray(events)) throw bad('events bir dizi olmalı');
  if (events.length > 5000) throw bad('Tek seferde en fazla 5000 olay gönderilebilir');
  const one = (e: any): EventResult => {
    if (guard)
      try {
        assertStaffKey(e, guard);
      } catch (err) {
        if (err instanceof HttpError) return { key: typeof e?.idempotency_key === 'string' ? e.idempotency_key.trim() : '', status: 'error', error: err.message };
        throw err;
      }
    return ingestEvent(ctx, e, source);
  };
  const results = events.map(one);
  const ok = results.filter((r) => r.status === 'created').length;
  const dup = results.filter((r) => r.status === 'duplicate').length;
  const errors = results.map((r, i) => ({ ...r, row: i + 1 })).filter((r) => r.status === 'error');
  const batch = ctx.db.run(
    'INSERT INTO import_batches (integration_id, kind, rows_total, rows_ok, rows_duplicate, rows_error, errors, created_by) VALUES (?,?,?,?,?,?,?,?)',
    integrationId,
    kind,
    results.length,
    ok,
    dup,
    errors.length,
    JSON.stringify(errors.slice(0, 200).map((e) => ({ row: e.row, key: e.key, error: e.error, details: e.details }))),
    actorId(ctx),
  ).id;
  if (integrationId)
    ctx.db.run(
      "UPDATE integration_connections SET last_sync_at = ?, status = CASE WHEN status = 'disabled' THEN status ELSE 'connected' END, last_error = ? WHERE id = ?",
      ctx.now().toISOString(),
      errors.length ? `${errors.length} satır hatalı (parti #${batch})` : null,
      integrationId,
    );
  return { batch_id: batch, total: results.length, created: ok, duplicate: dup, errors: errors.length, results };
}

/** Full reversal of a ledger row (manual correction). The original stays; a mirror row is added. */
export function reverseTransaction(ctx: Ctx, kind: 'financial' | 'wallet', id: number, reason: string) {
  const { db } = ctx;
  const table = kind === 'financial' ? 'financial_transactions' : 'wallet_transactions';
  const t = db.get(`SELECT * FROM ${table} WHERE id = ?`, id);
  if (!t) throw notFound('İşlem');
  if (t.reverses_id) throw bad('Ters kayıt yeniden ters çevrilemez');
  // Purchases may already be partly refunded; the refund path reverses only what is left.
  if (kind === 'financial' && t.type === 'purchase') {
    const r = ingestEvent(ctx, { type: 'refund', idempotency_key: `reverse:${t.idempotency_key}`, original_key: t.idempotency_key, reason, occurred_at: ctx.now().toISOString() }, 'manual');
    if (r.status === 'error') throw bad(r.error!);
    audit(ctx, 'ledger.reverse', table, id, t, { reversal_ids: r.ids }, reason);
    return r;
  }
  if (db.get(`SELECT 1 FROM ${table} WHERE reverses_id = ?`, id)) throw conflict('Bu işlem için zaten ters kayıt var');
  // A publisher's earning the app took back (publisher_bonus, reversal) is booked as a reversal already.
  // A late refund's agency/BD take-back holds no allocations of its own (they sit on the gift as 'reversal'), so a
  // mirror row would restore nothing while looking done.
  if (kind === 'wallet' && t.type === 'commission_reversal') throw conflict('Komisyon geri alma kaydı ters çevrilemez; gerekirse hakedişe düzeltme kaydı girin.');
  if (kind === 'wallet' && (t.type === 'commission_move' || t.type === 'agency_move')) throw conflict('Ajans taşıma kaydı ters çevrilemez; gerekirse hakedişe düzeltme kaydı girin.');
  if (kind === 'wallet' && t.type === 'publisher_earning' && Number(t.units) < 0) throw conflict('Bu, uygulamanın geri aldığı kazanç; ters çevrilemez. Gerekirse hakedişe düzeltme kaydı girin.');
  const now = ctx.now().toISOString();
  const b: Base = { key: `reverse:${t.idempotency_key}`, occurred_at: now, booked_on: bookingDate(db, now), source: 'manual', source_ref: null, hash: '', created_by: actorId(ctx) };
  const newId = db.tx(() => {
    const rid =
      kind === 'financial'
        ? insertFinancial(db, b, {
            type: 'adjustment',
            user_ref: t.user_ref,
            publisher_id: t.publisher_id,
            agency_id: t.agency_id,
            channel_id: t.channel_id,
            currency: t.currency,
            amount_minor: -BigInt(t.amount_minor),
            tax_minor: -BigInt(t.tax_minor),
            fee_minor: -BigInt(t.fee_minor),
            net_minor: -BigInt(t.net_minor),
            reverses_id: t.id,
            meta: { reason, reversal_of_type: t.type },
          })
        : insertWallet(db, b, {
            key: b.key,
            type: 'reversal',
            user_ref: t.user_ref,
            publisher_id: t.publisher_id,
            agency_id: t.agency_id,
            unit: t.unit,
            units: -t.units,
            item_ref: t.item_ref,
            event_ref: t.event_ref,
            quantity: t.quantity,
            value_currency: t.value_currency,
            value_minor: t.value_minor === null ? null : -BigInt(t.value_minor),
            reverses_id: t.id,
            meta: { reason, reversal_of_type: t.type },
          });
    const row = db.get(`SELECT * FROM ${table} WHERE id = ?`, rid) as any;
    reverseCommissions(db, kind, t.id, row, 1n, 1n);
    return rid;
  });
  audit(ctx, 'ledger.reverse', table, id, t, { reversal_id: newId }, reason);
  return { key: b.key, status: 'created', ids: [newId] };
}
