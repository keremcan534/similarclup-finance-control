// Launch reset of the book (owners, 4 Dec 2026): the app's live database is started over for launch (the app repo's
// server/api/reset-data.mjs, run by its "Veritabanını sıfırla" workflow), and the book drops what the app fed it in
// the test period with it, so the dashboard, earnings, obligations and commission totals start at zero.
//
//   node server/tools/reset-app-data.ts --check                (read only: what would change, and whether it may run)
//   node server/tools/reset-app-data.ts --confirm SIFIRLA      (stop the panel first: docker compose stop finance)
//
// What goes: every coin and diamond movement, the app's purchases, refunds and payouts, commissions worked out from
// them, statements (hakediş) with their lines, payments and adjustments, alerts, the app's usage minutes and import
// logs.
// What is archived, not deleted: the agencies, BDs and streamers the app's accounts made (the app no longer has those
// accounts). They stay at their numbers as passive rows cut off from the app (app id cleared; code and user id
// prefixed ARSIV-<id>: / arsiv-<id>:), so a rule, contract, audit entry or approval that names one by number still
// names the same party, never a new one, and neither the roster sync nor a gift can bring one back.
// What stays: panel users (with two-step verification) and their sessions, roles, settings, rates and valuations,
// taxes, channels and their fees, commission rules, periods, contracts, costs, tariffs, invoices, expenses and their
// payments, cash, budgets, alert rules, integrations (keys), and the audit chain, which only gets one more entry.
// A party typed by hand stays; one the app made stays active too when a contract or a panel login points at it.
//
// Numbers are never handed out again: SQLite gives a plain INTEGER PRIMARY KEY table max(id)+1, so an emptied table
// would start again at 1 and an old audit entry or approval would point at a new row. The emptied tables are rebuilt
// with AUTOINCREMENT (same columns, rows, indexes, guards) and their counter set to the last number used before.
//
// It refuses (and changes nothing) while an active or pending commission rule pays a party it would archive (a fixed
// beneficiary or a period rule's party list): that rule would go on paying a streamer, agency or BD the app no longer
// has. Staff retire or replace the rule first, or give the party a contract to keep it. Rules that only filter on such
// a party, and drafts, are listed, not refused (no new event names that party).
//
// First a full copy of the database goes to data/backups/sifirlama-oncesi-<time>.db (checked: opens, integrity, audit
// chain, and holds exactly the rows about to go); restore it with npm run restore. Then one transaction: the keys of
// the removed events go into archived_event_keys (a late retry from the app is answered "duplicate", never booked
// again; the app keeps its ids going, so new events never reuse one), the rows go, the parties are archived, one audit
// entry is written. It all happens or nothing does.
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

/** Ownership predicates of the parties (no table prefix). Archived rows no longer match (app id cleared, marked id). */
const KEPT_PUBLISHER = "id IN (SELECT party_id FROM contracts WHERE party_type = 'publisher')";
const PUBLISHER_GOES = `NOT (${KEPT_PUBLISHER}) AND external_id NOT LIKE 'arsiv-%'`;
const AGENCY_GOES =
  "app_id IS NOT NULL AND id NOT IN (SELECT party_id FROM contracts WHERE party_type = 'agency') AND id NOT IN (SELECT agency_id FROM users WHERE agency_id IS NOT NULL)" +
  ` AND id NOT IN (SELECT agency_id FROM publishers WHERE agency_id IS NOT NULL AND ${KEPT_PUBLISHER})`;
const BD_GOES =
  "app_id IS NOT NULL AND id NOT IN (SELECT party_id FROM contracts WHERE party_type = 'bd')" +
  ` AND id NOT IN (SELECT bd_id FROM agencies WHERE bd_id IS NOT NULL AND NOT (${AGENCY_GOES}))`;
const FINANCIAL_GOES = "type <> 'expense_payment'";
const USAGE_GOES = "source = 'api'";

/** Tables where only the app-fed rows go (or, for the parties, are archived): the condition, with why. */
export const PART: Record<string, { where: string; why: string }> = {
  financial_transactions: { where: FINANCIAL_GOES, why: 'app purchases, refunds, payouts go; expense and invoice payments typed by hand stay' },
  service_usage_records: { where: USAGE_GOES, why: 'usage the app sent goes; usage typed by hand stays' },
  import_batches: { where: "kind = 'api'", why: 'the app feed’s import log goes; manual and CSV imports stay' },
  publishers: { where: PUBLISHER_GOES, why: 'streamers are app accounts, all deleted by the app reset: archived (passive, kept at their number); one with a contract stays' },
  agencies: { where: AGENCY_GOES, why: 'agencies the app made are archived; hand-made ones and those a contract, login or kept streamer points at stay' },
  business_developers: { where: BD_GOES, why: 'BDs the app made are archived; hand-made ones and those a contract or kept agency points at stay' },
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

/** Delete order: rows pointing at others go first. These tables are also rebuilt with AUTOINCREMENT. */
const DELETED = [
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
];
/** Archived in place (passive, cut off from the app), never deleted: rules, contracts and audit entries name them by number. */
export const PARTY_TABLES = { publisher: 'publishers', agency: 'agencies', bd: 'business_developers' } as const;
type PartyType = keyof typeof PARTY_TABLES;
const ORDER = [...DELETED, ...Object.values(PARTY_TABLES)];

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

/** How many rows each table loses (deleted tables) or has archived (party tables). */
export function plan(db: Db): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of ORDER) out[t] = db.value<number>(`SELECT COUNT(*) FROM ${q(t)} WHERE ${whereOf(t)}`) ?? 0;
  return out;
}

/** The parties about to be archived, by type. Worked out once, before any of them changes (the BD rule reads agencies). */
export function partiesToArchive(db: Db): Record<PartyType, number[]> {
  const ids = (t: string) => db.all<{ id: number }>(`SELECT id FROM ${q(t)} WHERE ${whereOf(t)} ORDER BY id`).map((r) => r.id);
  return { publisher: ids('publishers'), agency: ids('agencies'), bd: ids('business_developers') };
}

export type RuleHit = { rule: string; version: number; status: string; party: string; field: string };
const PARTY_TR: Record<PartyType, string> = { publisher: 'yayıncı', agency: 'ajans', bd: 'BD' };

/**
 * Commission rule versions that name a party about to be archived. `paying`: an active or pending version, still in
 * force or to come, that pays it (fixed beneficiary, period rule's party list): the reset refuses while one exists.
 * `filtering`: one that only narrows on it, or a draft: listed for staff, harmless (no new event names that party).
 */
export function ruleHits(db: Db, parties: Record<PartyType, number[]>, nowIso: string): { paying: RuleHit[]; filtering: RuleHit[] } {
  const paying: RuleHit[] = [];
  const filtering: RuleHit[] = [];
  const has = (type: unknown, id: unknown) => typeof type === 'string' && type in parties && parties[type as PartyType].includes(Number(id));
  const rows = db.all<{ code: string; version: number; status: string; config: string; valid_to: string | null }>(
    `SELECT r.code, v.version, v.status, v.config, v.valid_to FROM commission_rule_versions v JOIN commission_rules r ON r.id = v.rule_id
      WHERE v.status IN ('draft', 'pending_approval', 'active') ORDER BY r.code, v.version`,
  );
  for (const r of rows) {
    let cfg: any;
    try {
      cfg = JSON.parse(r.config);
    } catch {
      continue;
    }
    const live = r.status !== 'draft' && (r.valid_to === null || r.valid_to > nowIso);
    const hit = (to: RuleHit[], type: PartyType, id: number, field: string) => to.push({ rule: r.code, version: r.version, status: r.status, party: `${PARTY_TR[type]} #${id}`, field });
    const b = cfg?.beneficiary;
    if (b && !b.from && has(b.type, b.id)) hit(live ? paying : filtering, b.type, Number(b.id), 'beneficiary.id');
    if (Array.isArray(cfg?.party_ids) && typeof cfg.party_type === 'string')
      for (const id of cfg.party_ids) if (has(cfg.party_type, id)) hit(live ? paying : filtering, cfg.party_type, Number(id), 'party_ids');
    for (const [field, type] of [['agency_ids', 'agency'], ['publisher_ids', 'publisher']] as const)
      for (const id of Array.isArray(cfg?.filters?.[field]) ? cfg.filters[field] : []) if (has(type, id)) hit(filtering, type, Number(id), `filters.${field}`);
  }
  return { paying, filtering };
}

const hitText = (h: RuleHit) => `${h.rule} v${h.version} (${h.party}, ${h.field})`;

/** Read-only checks before anything is copied or changed. Throws a Turkish sentence that says what to do. */
export function preflight(db: Db, nowIso: string) {
  const { missing, unknown } = unclassified(db);
  if (missing.length) throw new Error(`KEEP, PART ya da WIPE listesinde olmayan tablo (server/tools/reset-app-data.ts): ${missing.join(', ')}`);
  if (unknown.length) throw new Error(`Listede olup veritabanında olmayan tablo: ${unknown.join(', ')}`);
  const parties = partiesToArchive(db);
  const hits = ruleHits(db, parties, nowIso);
  if (hits.paying.length)
    throw new Error(
      `Etkin ya da onay bekleyen komisyon kuralı arşivlenecek bir tarafa ödeme yapıyor: ${hits.paying.map(hitText).join('; ')}. ` +
        'Önce bu kuralı Komisyon kuralları sayfasında yeni sürümle değiştirin ya da emekliye ayırın; tarafı tutmak istiyorsanız ona sözleşme ekleyin. Hiçbir şey silinmedi.',
    );
  return { plan: plan(db), parties, hits };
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

/**
 * Rebuilds a table with `id INTEGER PRIMARY KEY AUTOINCREMENT` (same columns, rows and indexes; its triggers are
 * recreated by the caller) and sets its counter to at least `floor`, so no number up to it is handed out again.
 * Inside the caller's transaction, with foreign keys off (checked by the caller before COMMIT).
 */
function neverReuseIds(db: Db, t: string, floor: number) {
  const sql = db.value<string>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", t)!;
  if (!/\bAUTOINCREMENT\b/i.test(sql)) {
    const tmp = `${t}__sifirlama`;
    const re = new RegExp(`^(\\s*CREATE TABLE\\s+"?)${t}("?\\s*\\(\\s*id INTEGER PRIMARY KEY)(\\s*[,\\n])`, 'i');
    if (!re.test(sql)) throw new Error(`${t} tablosunun numara sütunu beklenen biçimde değil (id INTEGER PRIMARY KEY); sıfırlama yapılmadı.`);
    const indexes = db.all<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL", t).map((r) => r.sql);
    db.raw.exec(sql.replace(re, `$1${tmp}$2 AUTOINCREMENT$3`));
    db.raw.exec(`INSERT INTO ${q(tmp)} SELECT * FROM ${q(t)}`);
    db.raw.exec(`DROP TABLE ${q(t)}`);
    // Legacy rename: the other tables' foreign keys already say this name; nothing in the schema is rewritten.
    db.raw.exec('PRAGMA legacy_alter_table = ON');
    try {
      db.raw.exec(`ALTER TABLE ${q(tmp)} RENAME TO ${q(t)}`);
    } finally {
      db.raw.exec('PRAGMA legacy_alter_table = OFF');
    }
    for (const i of indexes) db.raw.exec(i);
    db.run('DELETE FROM sqlite_sequence WHERE name = ?', tmp);
  }
  const seq = Math.max(floor, db.value<number>(`SELECT MAX(id) FROM ${q(t)}`) ?? 0, db.value<number>('SELECT seq FROM sqlite_sequence WHERE name = ?', t) ?? 0);
  db.run('DELETE FROM sqlite_sequence WHERE name = ?', t);
  db.run('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)', t, seq);
}

export type ResetResult = {
  archive: string;
  removed: Record<string, number>;
  archivedParties: Record<PartyType, number[]>;
  archivedKeys: number;
  approvalsCancelled: number;
  keptAppParties: Record<string, number>;
  ruleNotes: RuleHit[];
};

/** Archives, then empties the app-fed rows in one transaction. Throws (and changes nothing) on any problem. */
export function resetAppData(db: Db, opts: { backupDir: string; now?: () => Date }): ResetResult {
  const now = opts.now ?? (() => new Date());
  const started = now();
  preflight(db, started.toISOString());

  const archive = archiveCopy(db, opts.backupDir, started);
  const copy = openDb(archive);
  let archived: Record<string, number>;
  try {
    archived = plan(copy);
  } finally {
    copy.close();
  }

  const at = now().toISOString();
  const ctx: Ctx = { db, user: RESET_USER, integration: null, now };
  // Foreign keys are checked as a whole before COMMIT (PRAGMA foreign_key_check) instead of row by row: the rebuild
  // drops and recreates tables others point at. The pragma can't change inside a transaction, so it is set around it.
  db.raw.exec('PRAGMA foreign_keys = OFF');
  try {
    return db.tx(() => {
      const removed = plan(db);
      // Something wrote between the copy and now: the copy wouldn't hold everything removed.
      if (JSON.stringify(removed) !== JSON.stringify(archived)) throw new Error('Arşiv kopyasından sonra yeni kayıt geldi; panel durdurulup yeniden çalıştırılmalı. Hiçbir şey silinmedi.');
      const parties = partiesToArchive(db);
      const hits = ruleHits(db, parties, at);
      if (hits.paying.length) throw new Error(`Etkin komisyon kuralı arşivlenecek bir tarafa ödeme yapıyor: ${hits.paying.map(hitText).join('; ')}. Hiçbir şey silinmedi.`);
      const lastIds: Record<string, number | null> = {};
      for (const t of DELETED) lastIds[t] = db.value<number>(`SELECT MAX(id) FROM ${q(t)}`) ?? null;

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
      for (const t of DELETED) db.raw.exec(`DELETE FROM ${q(t)} WHERE ${whereOf(t)}`);
      for (const t of DELETED) neverReuseIds(db, t, lastIds[t] ?? 0);
      // Parties: passive, cut off from the app, at the same number.
      const list = (ids: number[]) => JSON.stringify(ids);
      db.run(
        "UPDATE publishers SET status = 'passive', external_id = 'arsiv-' || id || ':' || external_id WHERE id IN (SELECT value FROM json_each(?))",
        list(parties.publisher),
      );
      db.run("UPDATE agencies SET status = 'passive', code = 'ARSIV-' || id || ':' || code, app_id = NULL WHERE id IN (SELECT value FROM json_each(?))", list(parties.agency));
      db.run(
        "UPDATE business_developers SET status = 'passive', code = 'ARSIV-' || id || ':' || code, app_id = NULL WHERE id IN (SELECT value FROM json_each(?))",
        list(parties.bd),
      );
      for (const g of guards) db.raw.exec(g.sql);

      const broken = db.all<{ table: string; rowid: number; parent: string }>('PRAGMA foreign_key_check');
      if (broken.length)
        throw new Error(
          `FOREIGN KEY: kalan kayıtlar silinecek satırlara bağlı (${broken
            .slice(0, 10)
            .map((b) => `${b.table} #${b.rowid} → ${b.parent}`)
            .join(', ')}). Hiçbir şey silinmedi.`,
        );

      const approvalsCancelled = db.run(
        `UPDATE approvals SET status = 'cancelled', decided_at = ?, decision_note = 'Açılış sıfırlaması: kayıt arşivlendi'
          WHERE status = 'pending' AND entity IN (${ORDER.map(() => '?').join(',')})`,
        at,
        ...ORDER,
      ).changes;
      const keptAppParties = {
        agencies: db.value<number>('SELECT COUNT(*) FROM agencies WHERE app_id IS NOT NULL') ?? 0,
        business_developers: db.value<number>('SELECT COUNT(*) FROM business_developers WHERE app_id IS NOT NULL') ?? 0,
        publishers: db.value<number>("SELECT COUNT(*) FROM publishers WHERE external_id NOT LIKE 'arsiv-%'") ?? 0,
      };
      audit(
        ctx,
        'app_data.reset',
        'database',
        null,
        { removed, last_ids: lastIds },
        {
          archive: file,
          archived_keys: archivedKeys,
          archived_parties: parties,
          approvals_cancelled: approvalsCancelled,
          kept_app_parties: keptAppParties,
          rules_naming_archived_parties: hits.filtering.map(hitText),
        },
        'Açılış: test döneminin uygulamadan gelen kayıtları arşivlendi ve silindi (uygulama veritabanı sıfırlandı). Bu girişten önceki denetim kayıtlarının gösterdiği silinmiş satırlar arşiv kopyasındadır; numaralar yeniden verilmez. Uygulamanın açtığı ajans, BD ve yayıncılar aynı numarayla pasif kaldı.',
      );
      return { archive, removed, archivedParties: parties, archivedKeys, approvalsCancelled, keptAppParties, ruleNotes: hits.filtering };
    });
  } finally {
    db.raw.exec('PRAGMA foreign_keys = ON');
  }
}

// Run by hand (or by the app repo's reset workflow): node server/tools/reset-app-data.ts --confirm SIFIRLA | --check
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(import.meta.filename)) {
  const check = process.argv.includes('--check');
  const at = process.argv.indexOf('--confirm');
  if (!check && (at < 0 || process.argv[at + 1] !== 'SIFIRLA')) {
    console.error('Test döneminin uygulama kayıtları (jeton, elmas, satın alma, hakediş, komisyon) silinir. Çalıştırmak için: node server/tools/reset-app-data.ts --confirm SIFIRLA (yalnız denetlemek için: --check)');
    process.exit(2);
  }
  const { config } = await import('../config.ts');
  const cfg = config();
  const db = openDb(cfg.dbPath);
  const notes = (hits: RuleHit[]) => {
    if (hits.length) console.log(`Arşivlenen tarafları anan komisyon kuralları (ödeme yapmıyor, gözden geçirin): ${hits.map(hitText).join('; ')}.`);
  };
  try {
    if (check) {
      const p = preflight(db, new Date().toISOString());
      console.log(
        `Denetim tamam, hiçbir şey değişmedi. Silinecek: ${p.plan.wallet_transactions} jeton/elmas hareketi, ${p.plan.financial_transactions} para kaydı, ${p.plan.payout_statements} hakediş; arşivlenecek: ${p.parties.publisher.length} yayıncı, ${p.parties.agency.length} ajans, ${p.parties.bd.length} BD.`,
      );
      notes(p.hits.filtering);
    } else {
      const r = resetAppData(db, { backupDir: join(cfg.dataDir, 'backups') });
      const total = DELETED.reduce((a, t) => a + (r.removed[t] ?? 0), 0);
      console.log(`Arşiv: ${r.archive}`);
      console.log(
        `Silinen: ${r.removed.wallet_transactions} jeton/elmas hareketi, ${r.removed.financial_transactions} para kaydı, ${r.removed.payout_statements} hakediş, ${r.removed.commission_allocations} komisyon satırı; toplam ${total} satır.`,
      );
      console.log(
        `Pasif yapılıp uygulamadan ayrılan (numarası korunur): ${r.archivedParties.publisher.length} yayıncı, ${r.archivedParties.agency.length} ajans, ${r.archivedParties.bd.length} BD.`,
      );
      console.log(`Saklanan olay anahtarı: ${r.archivedKeys} (geç gelen eski olay "duplicate" alır). İptal edilen onay isteği: ${r.approvalsCancelled}.`);
      const kept = r.keptAppParties;
      if (kept.agencies || kept.business_developers)
        console.log(`Sözleşmesi ya da panel girişi olduğu için etkin kalan: ${kept.agencies} uygulama ajansı, ${kept.business_developers} uygulama BD'si, ${kept.publishers} yayıncı.`);
      notes(r.ruleNotes);
    }
  } catch (e) {
    console.error(`Sıfırlama yapılmadı, panel olduğu gibi duruyor: ${(e as Error).message}`);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
