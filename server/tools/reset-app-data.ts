// Launch reset of the book (owners, 4 Dec 2026): the app's live database is started over for launch (the app repo's
// server/api/reset-data.mjs, run by its "Veritabanını sıfırla" workflow), and the book drops what the app fed it in
// the test period with it, so the dashboard, earnings, obligations and commission totals start at zero.
//
//   node server/tools/reset-app-data.ts --confirm SIFIRLA      (stop the panel first: docker compose stop finance)
//
// What goes: every coin and diamond movement, the app's purchases, refunds and payouts, commissions worked out from
// them, statements (hakediş) with their lines, payments and adjustments, alerts, the app's usage minutes and import
// logs, and the agencies, BDs and streamers the app's accounts made (the app no longer has those accounts).
// What stays: panel users (with two-step verification) and their sessions, roles, settings, rates and valuations,
// taxes, channels and their fees, commission rules, periods, contracts, costs, tariffs, invoices, expenses and their
// payments, cash, budgets, alert rules, integrations (keys), and the audit chain, which only gets one more entry.
// A party typed by hand stays; one the app made stays too when a contract or a panel login points at it.
//
// First a full copy of the database goes to data/backups/sifirlama-oncesi-<time>.db (checked: opens, integrity, audit
// chain, and holds exactly the rows about to go); restore it with npm run restore. Then one transaction: the keys of
// the removed events go into archived_event_keys (a late retry from the app is answered "duplicate", never booked
// again; the app keeps its ids going, so new events never reuse one), the rows go, one audit entry is written. It all
// happens or nothing does.
//
// Every table is named in KEEP, PART or WIPE: tests/reset-app-data.test.ts fails on a table in none, so a new table
// is decided on, never emptied or kept by default.
import { mkdirSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { audit, verifyAuditChain, type Ctx, type User } from '../context.ts';
import { openDb, type Db } from '../db.ts';

/** Tables that stay as they are, with why. */
export const KEEP: Record<string, string> = {
  schema_migrations: 'which migrations ran',
  settings: 'system settings',
  roles: 'roles and permissions',
  users: 'panel logins (with two-step verification)',
  sessions: 'open panel sessions',
  audit_logs: 'the audit chain: appended to, never emptied',
  approvals: 'maker-checker history (pending ones on removed rows are cancelled)',
  currencies: 'currencies',
  exchange_rates: 'rates entered by staff',
  unit_valuations: 'coin and diamond values',
  tax_configurations: 'taxes',
  contracts: 'contract terms typed by hand',
  payment_channels: 'payment channels',
  channel_fee_versions: 'channel fees',
  periods: 'accounting periods (closed ones stay closed)',
  commission_rules: 'commission rules',
  commission_rule_versions: 'commission rule versions',
  service_providers: 'service providers',
  cost_tariffs: 'tariffs',
  service_invoices: 'invoices typed by hand',
  catalog_items: 'game, gift, emoji costs',
  pk_events: 'PK event costs',
  expense_categories: 'expense categories',
  expense_records: 'expenses typed by hand',
  cash_accounts: 'cash accounts',
  cash_snapshots: 'bank balances typed by hand',
  budgets: 'budgets',
  forecasts: 'saved forecasts',
  alert_rules: 'alert thresholds',
  integration_connections: 'integrations and their API keys',
  reconciliations: 'reconciliations typed by hand',
  app_sync_runs: 'roster sync log',
  archived_event_keys: 'keys of archived events, so a late retry is a duplicate',
};

/** Ownership predicates of the parties (no table prefix: used both in DELETE and in COUNT). */
const KEPT_PUBLISHER = "id IN (SELECT party_id FROM contracts WHERE party_type = 'publisher')";
const AGENCY_GOES =
  "app_id IS NOT NULL AND id NOT IN (SELECT party_id FROM contracts WHERE party_type = 'agency') AND id NOT IN (SELECT agency_id FROM users WHERE agency_id IS NOT NULL)" +
  ` AND id NOT IN (SELECT agency_id FROM publishers WHERE agency_id IS NOT NULL AND ${KEPT_PUBLISHER})`;
const BD_GOES =
  "app_id IS NOT NULL AND id NOT IN (SELECT party_id FROM contracts WHERE party_type = 'bd')" +
  ` AND id NOT IN (SELECT bd_id FROM agencies WHERE bd_id IS NOT NULL AND NOT (${AGENCY_GOES}))`;
const FINANCIAL_GOES = "type <> 'expense_payment'";
const USAGE_GOES = "source = 'api'";

/** Tables where only the app-fed rows go: the condition, with why. */
export const PART: Record<string, { where: string; why: string }> = {
  financial_transactions: { where: FINANCIAL_GOES, why: 'app purchases, refunds, payouts go; expense and invoice payments typed by hand stay' },
  service_usage_records: { where: USAGE_GOES, why: 'usage the app sent goes; usage typed by hand stays' },
  import_batches: { where: "kind = 'api'", why: 'the app feed’s import log goes; manual and CSV imports stay' },
  publishers: { where: `NOT (${KEPT_PUBLISHER})`, why: 'streamers are app accounts, all deleted by the app reset; one with a contract stays' },
  agencies: { where: AGENCY_GOES, why: 'agencies the app made go; hand-made ones and those a contract, login or kept streamer points at stay' },
  business_developers: { where: BD_GOES, why: 'BDs the app made go; hand-made ones and those a contract or kept agency points at stay' },
};

/** Tables emptied: everything in them came from the app's test period or was worked out from it. */
export const WIPE: Record<string, string> = {
  commission_allocations: 'commissions worked out from the test period',
  calculation_issues: 'calculation problems of the test period',
  statement_items: 'statement contents',
  statement_lines: 'statement lines',
  payouts: 'statement payments',
  payout_statements: 'statements (hakediş) of the test period',
  payout_adjustments: 'corrections to the test period’s statements',
  alerts: 'alerts raised by test period figures (rules stay)',
  wallet_transactions: 'every coin and diamond movement',
};

/** Delete order: rows pointing at others go first. */
const ORDER = [
  'commission_allocations',
  'calculation_issues',
  'statement_items',
  'statement_lines',
  'payouts',
  'payout_statements',
  'payout_adjustments',
  'alerts',
  'wallet_transactions',
  'financial_transactions',
  'service_usage_records',
  'import_batches',
  'publishers',
  'agencies',
  'business_developers',
];

const q = (name: string) => `"${name.replaceAll('"', '""')}"`;
const whereOf = (t: string) => PART[t]?.where ?? '1';

export function tablesOf(db: Db): string[] {
  return db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name);
}

/** Tables in no list, and listed ones the database doesn't have. */
export function unclassified(db: Db) {
  const known = new Set([...Object.keys(KEEP), ...Object.keys(PART), ...Object.keys(WIPE)]);
  const tables = tablesOf(db);
  const have = new Set(tables);
  return { missing: tables.filter((t) => !known.has(t)), unknown: [...known].filter((t) => !have.has(t)) };
}

/** How many rows each table loses. */
export function plan(db: Db): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of ORDER) out[t] = db.value<number>(`SELECT COUNT(*) FROM ${q(t)} WHERE ${whereOf(t)}`) ?? 0;
  return out;
}

/** Who the audit entry names: the server tool, never a person. */
export const RESET_USER: User = {
  id: 999_999_998,
  email: 'acilis-sifirlamasi@panel',
  name: 'Açılış sıfırlaması (sunucu aracı)',
  role_key: 'system',
  role_name: 'Sistem',
  scope: 'platform',
  agency_id: null,
  permissions: new Set(),
};

/** Full copy of the database, checked; returns its path. Not inside a transaction (VACUUM INTO can't be). */
export function archiveCopy(db: Db, dir: string, now: Date): string {
  mkdirSync(dir, { recursive: true });
  const target = resolve(dir, `sifirlama-oncesi-${now.toISOString().replace(/[:.]/g, '-')}.db`);
  db.raw.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  const copy = openDb(target);
  try {
    const integrity = copy.value<string>('PRAGMA integrity_check');
    const chain = verifyAuditChain(copy);
    if (integrity !== 'ok' || !chain.ok) throw new Error(`Arşiv kopyası doğrulanamadı: integrity=${integrity}, audit=${JSON.stringify(chain)}`);
  } finally {
    copy.close();
  }
  return target;
}

export type ResetResult = { archive: string; removed: Record<string, number>; archivedKeys: number; approvalsCancelled: number; keptAppParties: Record<string, number> };

/** Archives, then empties the app-fed rows in one transaction. Throws (and changes nothing) on any problem. */
export function resetAppData(db: Db, opts: { backupDir: string; now?: () => Date }): ResetResult {
  const now = opts.now ?? (() => new Date());
  const { missing, unknown } = unclassified(db);
  if (missing.length) throw new Error(`KEEP, PART ya da WIPE listesinde olmayan tablo (server/tools/reset-app-data.ts): ${missing.join(', ')}`);
  if (unknown.length) throw new Error(`Listede olup veritabanında olmayan tablo: ${unknown.join(', ')}`);

  const archive = archiveCopy(db, opts.backupDir, now());
  const copy = openDb(archive);
  let archived: Record<string, number>;
  try {
    archived = plan(copy);
  } finally {
    copy.close();
  }

  const at = now().toISOString();
  const ctx: Ctx = { db, user: RESET_USER, integration: null, now };
  return db.tx(() => {
    const removed = plan(db);
    // Something wrote between the copy and now: the copy wouldn't hold everything removed.
    if (JSON.stringify(removed) !== JSON.stringify(archived)) throw new Error('Arşiv kopyasından sonra yeni kayıt geldi; panel durdurulup yeniden çalıştırılmalı. Hiçbir şey silinmedi.');
    const lastIds: Record<string, number | null> = {};
    for (const t of ORDER) lastIds[t] = db.value<number>(`SELECT MAX(id) FROM ${q(t)}`) ?? null;

    let archivedKeys = 0;
    const file = archive.split(/[\\/]/).pop()!;
    archivedKeys += db.run(
      `INSERT OR IGNORE INTO archived_event_keys (key, kind, payload_hash, archived_at, archive_file)
       SELECT idempotency_key, 'financial', json_extract(meta, '$.payload_hash'), ?, ? FROM financial_transactions WHERE ${FINANCIAL_GOES}`,
      at,
      file,
    ).changes;
    archivedKeys += db.run(
      `INSERT OR IGNORE INTO archived_event_keys (key, kind, payload_hash, archived_at, archive_file)
       SELECT idempotency_key, 'wallet', json_extract(meta, '$.payload_hash'), ?, ? FROM wallet_transactions`,
      at,
      file,
    ).changes;
    archivedKeys += db.run(
      `INSERT OR IGNORE INTO archived_event_keys (key, kind, payload_hash, archived_at, archive_file)
       SELECT idempotency_key, 'usage', NULL, ?, ? FROM service_usage_records WHERE ${USAGE_GOES}`,
      at,
      file,
    ).changes;

    // The append-only guards of these tables stand down inside this transaction only: DDL is transactional in
    // SQLite, so they are back at COMMIT, or never gone after a rollback.
    const guards = db.all<{ name: string; sql: string }>(
      `SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name IN (${ORDER.map(() => '?').join(',')})`,
      ...ORDER,
    );
    for (const g of guards) db.raw.exec(`DROP TRIGGER ${q(g.name)}`);
    for (const t of ORDER) db.raw.exec(`DELETE FROM ${q(t)} WHERE ${whereOf(t)}`);
    for (const g of guards) db.raw.exec(g.sql);

    const approvalsCancelled = db.run(
      `UPDATE approvals SET status = 'cancelled', decided_at = ?, decision_note = 'Açılış sıfırlaması: kayıt arşivlendi'
        WHERE status = 'pending' AND entity IN (${ORDER.map(() => '?').join(',')})`,
      at,
      ...ORDER,
    ).changes;
    const keptAppParties = {
      agencies: db.value<number>('SELECT COUNT(*) FROM agencies WHERE app_id IS NOT NULL') ?? 0,
      business_developers: db.value<number>('SELECT COUNT(*) FROM business_developers WHERE app_id IS NOT NULL') ?? 0,
      publishers: db.value<number>('SELECT COUNT(*) FROM publishers') ?? 0,
    };
    audit(
      ctx,
      'app_data.reset',
      'database',
      null,
      { removed, last_ids: lastIds },
      { archive: file, archived_keys: archivedKeys, approvals_cancelled: approvalsCancelled, kept_app_parties: keptAppParties },
      'Açılış: test döneminin uygulamadan gelen kayıtları arşivlendi ve silindi (uygulama veritabanı sıfırlandı). Bu kayıttan önceki numaralar arşivdeki satırlardır.',
    );
    return { archive, removed, archivedKeys, approvalsCancelled, keptAppParties };
  });
}

// Run by hand (or by the app repo's reset workflow): node server/tools/reset-app-data.ts --confirm SIFIRLA
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(import.meta.filename)) {
  const at = process.argv.indexOf('--confirm');
  if (at < 0 || process.argv[at + 1] !== 'SIFIRLA') {
    console.error('Test döneminin uygulama kayıtları (jeton, elmas, satın alma, hakediş, komisyon) silinir. Çalıştırmak için: node server/tools/reset-app-data.ts --confirm SIFIRLA');
    process.exit(2);
  }
  const { config } = await import('../config.ts');
  const cfg = config();
  const db = openDb(cfg.dbPath);
  try {
    const r = resetAppData(db, { backupDir: join(cfg.dataDir, 'backups') });
    const total = Object.values(r.removed).reduce((a, b) => a + b, 0);
    console.log(`Arşiv: ${r.archive}`);
    console.log(
      `Silinen: ${r.removed.wallet_transactions} jeton/elmas hareketi, ${r.removed.financial_transactions} para kaydı, ${r.removed.payout_statements} hakediş, ${r.removed.commission_allocations} komisyon satırı, ${r.removed.publishers} yayıncı, ${r.removed.agencies} ajans, ${r.removed.business_developers} BD; toplam ${total} satır.`,
    );
    console.log(`Saklanan olay anahtarı: ${r.archivedKeys} (geç gelen eski olay "duplicate" alır). İptal edilen onay isteği: ${r.approvalsCancelled}.`);
    const kept = r.keptAppParties;
    if (kept.agencies || kept.business_developers || kept.publishers)
      console.log(`Sözleşmesi ya da panel girişi olduğu için kalan: ${kept.agencies} uygulama ajansı, ${kept.business_developers} uygulama BD'si, ${kept.publishers} yayıncı. Gerekmiyorsa Ajans hesapları sayfasından pasif yapın.`);
  } catch (e) {
    console.error(`Sıfırlama yapılmadı, panel olduğu gibi duruyor: ${(e as Error).message}`);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
