// The launch reset of the book (server/tools/reset-app-data.ts): the app's test period goes (archived first), what
// staff typed by hand stays, the audit chain only grows, and a late retry of an archived event is a duplicate.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { verifyAuditChain } from '../server/context.ts';
import { payExpense } from '../server/domain/costs.ts';
import { ingestEvent } from '../server/domain/ledger.ts';
import { addAdjustment, approveStatement, calculateStatement, recordPayout } from '../server/domain/statements.ts';
import { openDb, type Db } from '../server/db.ts';
import { KEEP, PART, WIPE, resetAppData, tablesOf, unclassified } from '../server/tools/reset-app-data.ts';
import { fixture, giftRule, rule, setup } from './helpers.ts';

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'fc-reset-'));
  dirs.push(d);
  return d;
};
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const ok = (r: { status: string; error?: string }) => assert.equal(r.status, 'created', r.error);
const count = (db: Db, t: string, where = '1') => db.value<number>(`SELECT COUNT(*) FROM ${t} WHERE ${where}`) ?? 0;
const triggers = (db: Db) => db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name").map((r) => r.name);

const GIFT = { type: 'gift', idempotency_key: 'ledger-11', occurred_at: '2026-10-10T10:00:00Z', sender_ref: 'buyer1', publisher_ref: 'u100', gift_ref: 'ROSE', coins: 1000 };
const USAGE = { type: 'usage', idempotency_key: 'usage-room_speaker-2026-10-10', occurred_at: '2026-10-10T20:59:00Z', provider_code: 'livekit', service: 'room_speaker', quantity: '120' };

/** A test period: app parties, purchases, gifts, a paid statement, an adjustment, usage, and hand-typed costs. */
function testPeriod() {
  const env = setup('2026-11-02T09:00:00.000Z');
  const { db, ctx, as } = env;
  const f = fixture(db);
  rule(ctx, 'PUB', giftRule({ type: 'publisher', from: 'tx_publisher' }, { type: 'percent', percent: '40' }), 'publisher');
  rule(ctx, 'AJANS', giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '10' }));
  // The app's roster: a BD, its agency, a streamer there; one app agency a panel login belongs to, one with a contract.
  const appBd = db.run("INSERT INTO business_developers (code, name, app_id) VALUES ('BD-7', 'App BD', 'bd-app-1')").id;
  const appAgency = db.run("INSERT INTO agencies (code, name, bd_id, app_id) VALUES ('APPAG1', 'App Ajans', ?, 'ag-app-1')", appBd).id;
  const loginAgency = db.run("INSERT INTO agencies (code, name, app_id) VALUES ('APPAG2', 'Girişli Ajans', 'ag-app-2')").id;
  const contractBd = db.run("INSERT INTO business_developers (code, name, app_id) VALUES ('BD-8', 'Sözleşmeli ajansın BD', 'bd-app-2')").id;
  const contractAgency = db.run("INSERT INTO agencies (code, name, bd_id, app_id) VALUES ('APPAG3', 'Sözleşmeli Ajans', ?, 'ag-app-3')", contractBd).id;
  db.run("INSERT INTO contracts (party_type, party_id, kind, currency, fixed_salary_minor, starts_on) VALUES ('agency', ?, 'maaşlı', 'TRY', 100000, '2026-10-01')", contractAgency);
  db.run("INSERT INTO publishers (external_id, name, agency_id, synced_at) VALUES ('u300', 'App Yayıncı', ?, '2026-10-01')", appAgency);
  as('agency_manager', 'ajans@test.local', loginAgency);
  db.run("UPDATE users SET mfa_secret = 'SECRET' WHERE email = 'admin@test.local'");

  ok(ingestEvent(ctx, { type: 'purchase', idempotency_key: 'purchase-1', occurred_at: '2026-10-09T10:00:00Z', user_ref: 'buyer1', channel: 'google', amount: '120.00', currency: 'TRY', coins: 1000 }, 'api'));
  ok(ingestEvent(ctx, GIFT, 'api'));
  ok(ingestEvent(ctx, { ...GIFT, idempotency_key: 'ledger-12', publisher_ref: 'u300', agency_ref: 'ag-app-1' }, 'api'));
  db.run("INSERT INTO service_providers (code, name, category) VALUES ('livekit', 'LiveKit', 'Ses')");
  ok(ingestEvent(ctx, USAGE, 'api'));
  ok(ingestEvent(ctx, { ...USAGE, idempotency_key: 'elle-1', quantity: '5' }, 'manual'));

  const s = calculateStatement(ctx, 'publisher', f.pub, '2026-10-01', '2026-10-31');
  approveStatement(as('finance_manager', 'fm@test.local'), s.id);
  recordPayout(as('finance_manager', 'fm@test.local'), s.id, { amount_minor: 1000n, paid_on: '2026-11-02', method: 'havale', reference: null, idempotency_key: 'pay-1' });
  addAdjustment(ctx, { party_type: 'publisher', party_id: f.pub, amount_minor: -500n, currency: 'TRY', kind: 'deduction', reason: 'test', booked_on: '2026-11-01' });

  // Staff's own: a paid expense (its payment is a financial row) and an alert rule with an open alert.
  const cat = db.value<number>('SELECT id FROM expense_categories LIMIT 1')!;
  const exp = db.run("INSERT INTO expense_records (category_id, description, nature, currency, amount_minor, tx_date, accrual_date) VALUES (?, 'Sunucu kirası', 'fixed', 'TRY', 50000, '2026-10-01', '2026-10-01')", cat).id;
  payExpense(ctx, exp, '2026-10-05');
  db.run("INSERT INTO alerts (kind, severity, message, dedupe_key) VALUES ('test', 'warning', 'test uyarısı', 'k1')");
  return { ...env, f, appAgency, appBd, loginAgency, contractAgency, contractBd, exp };
}

test('her tablo KEEP, PART ya da WIPE listesinde; listeler örtüşmüyor', () => {
  const { db } = setup();
  assert.deepEqual(unclassified(db), { missing: [], unknown: [] });
  const all = [...Object.keys(KEEP), ...Object.keys(PART), ...Object.keys(WIPE)];
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, tablesOf(db).length);
});

test('sıfırlama: test dönemi arşivlenip silinir, elle girilenler ve denetim zinciri kalır', () => {
  const env = testPeriod();
  const { db, f } = env;
  const before = {
    users: db.all('SELECT * FROM users ORDER BY id'),
    roles: db.all('SELECT * FROM roles ORDER BY id'),
    settings: db.all('SELECT * FROM settings ORDER BY key'),
    rules: db.all('SELECT * FROM commission_rule_versions ORDER BY id'),
    contracts: db.all('SELECT * FROM contracts ORDER BY id'),
    expenses: db.all('SELECT * FROM expense_records ORDER BY id'),
    integrations: db.all('SELECT * FROM integration_connections ORDER BY id'),
    audit: count(db, 'audit_logs'),
    triggers: triggers(db),
    wallet: count(db, 'wallet_transactions'),
  };
  assert.ok(before.wallet > 0);
  const dir = tmp();
  const r = resetAppData(db, { backupDir: dir, now: () => new Date('2026-12-04T10:00:00.000Z') });

  // Gone: the app's test period and what was worked out from it.
  for (const t of Object.keys(WIPE)) assert.equal(count(db, t), 0, t);
  assert.deepEqual(db.all('SELECT type FROM financial_transactions').map((x) => x.type), ['expense_payment']);
  assert.deepEqual(db.all('SELECT idempotency_key FROM service_usage_records').map((x) => x.idempotency_key), ['elle-1']);
  assert.equal(count(db, 'import_batches', "kind = 'api'"), 0);
  assert.equal(r.removed.wallet_transactions, before.wallet);
  // Parties: the app's are archived at their number (passive, cut off from the app) unless a contract or a login
  // points at them; hand-made agencies and BDs stay as they were.
  const agencies = db.all<{ id: number; code: string; status: string; app_id: string | null }>('SELECT id, code, status, app_id FROM agencies ORDER BY id');
  assert.deepEqual(
    agencies.map((x) => [x.code, x.status, x.app_id]),
    [
      ['AG1', 'active', null],
      ['AG2', 'active', null],
      [`ARSIV-${env.appAgency}:APPAG1`, 'passive', null],
      ['APPAG2', 'active', 'ag-app-2'],
      ['APPAG3', 'active', 'ag-app-3'],
    ],
  );
  assert.deepEqual(
    db.all<{ code: string; status: string }>('SELECT code, status FROM business_developers ORDER BY id').map((x) => [x.code, x.status]),
    [
      ['BD1', 'active'],
      [`ARSIV-${env.appBd}:BD-7`, 'passive'],
      ['BD-8', 'active'],
    ],
  );
  assert.equal(count(db, 'publishers', "status = 'passive' AND external_id LIKE 'arsiv-%'"), count(db, 'publishers'));
  assert.equal(db.value('SELECT external_id FROM publishers WHERE id = ?', f.pub), `arsiv-${f.pub}:u100`);
  assert.deepEqual(r.archivedParties, { publisher: [f.pub, f.pub2, db.value<number>("SELECT id FROM publishers WHERE external_id LIKE '%:u300'")!], agency: [env.appAgency], bd: [env.appBd] });
  assert.equal(count(db, 'agencies', `id = ${f.agency}`), 1);
  // The emptied tables never hand out a number again; foreign keys are back on.
  for (const t of Object.keys(WIPE)) assert.match(db.value<string>("SELECT sql FROM sqlite_master WHERE name = ?", t)!, /id INTEGER PRIMARY KEY AUTOINCREMENT/, t);
  assert.equal(db.value('PRAGMA foreign_keys'), 1);
  assert.deepEqual(db.all('PRAGMA foreign_key_check'), []);

  // Kept as they were.
  assert.deepEqual(db.all('SELECT * FROM users ORDER BY id'), before.users);
  assert.equal(db.value("SELECT mfa_secret FROM users WHERE email = 'admin@test.local'"), 'SECRET');
  assert.deepEqual(db.all('SELECT * FROM roles ORDER BY id'), before.roles);
  assert.deepEqual(db.all('SELECT * FROM settings ORDER BY key'), before.settings);
  assert.deepEqual(db.all('SELECT * FROM commission_rule_versions ORDER BY id'), before.rules);
  assert.deepEqual(db.all('SELECT * FROM contracts ORDER BY id'), before.contracts);
  assert.deepEqual(db.all('SELECT * FROM expense_records ORDER BY id'), before.expenses);
  assert.deepEqual(db.all('SELECT * FROM integration_connections ORDER BY id'), before.integrations);

  // The audit chain: one more entry, still intact.
  assert.equal(count(db, 'audit_logs'), before.audit + 1);
  assert.ok(verifyAuditChain(db).ok);
  const last = db.get('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 1')!;
  assert.equal(last.action, 'app_data.reset');
  assert.match(last.actor, /Açılış sıfırlaması/);
  assert.equal(JSON.parse(last.before).removed.wallet_transactions, before.wallet);
  assert.deepEqual(JSON.parse(last.after).archived_parties.agency, [env.appAgency]);
  assert.doesNotMatch(last.reason, /numaralar arşivdeki satırlardır/);
  assert.equal(JSON.parse(last.after).archive, r.archive.split('/').pop());

  // The append-only guards are back.
  assert.deepEqual(triggers(db), before.triggers);
  assert.throws(() => db.run('DELETE FROM financial_transactions'), /silinemez/);
  assert.throws(() => db.run('DELETE FROM archived_event_keys'), /silinemez/);

  // The archive is under the backups folder and holds every removed row.
  assert.ok(r.archive.startsWith(dir) && existsSync(r.archive));
  assert.match(r.archive, /sifirlama-oncesi-2026-12-04T10-00-00-000Z\.db$/);
  const copy = openDb(r.archive);
  assert.equal(count(copy, 'wallet_transactions'), before.wallet);
  assert.equal(count(copy, 'payout_statements'), 1);
  assert.ok(verifyAuditChain(copy).ok);
  copy.close();
});

test('sıfırlamadan sonra eski olayın geç tekrarı "duplicate" alır, yenisi işlenir', () => {
  const { db, ctx } = testPeriod();
  resetAppData(db, { backupDir: tmp() });
  const late = ingestEvent(ctx, GIFT, 'api');
  assert.equal(late.status, 'duplicate');
  assert.equal(count(db, 'wallet_transactions'), 0);
  assert.equal(ingestEvent(ctx, { type: 'purchase', idempotency_key: 'purchase-1', occurred_at: '2026-10-09T10:00:00Z', user_ref: 'buyer1', channel: 'google', amount: '120.00', currency: 'TRY', coins: 1000 }, 'api').status, 'duplicate');
  assert.equal(ingestEvent(ctx, USAGE, 'api').status, 'duplicate');
  // The same key with other content is refused, as before the reset.
  const changed = ingestEvent(ctx, { ...GIFT, coins: 5 }, 'api');
  assert.equal(changed.status, 'error');
  assert.match(changed.error!, /farklı içerikle/);
  assert.equal(count(db, 'financial_transactions', "type <> 'expense_payment'"), 0);
  // A new event (the app's ids go on) is booked.
  ok(ingestEvent(ctx, { ...GIFT, idempotency_key: 'ledger-500', occurred_at: '2026-11-01T11:00:00Z' }, 'api'));
  assert.ok(count(db, 'wallet_transactions') > 0);
});

test('ikinci kez çalışınca yalnız yeni kayıtlar gider, eski anahtarlar korunur', () => {
  const { db, ctx } = testPeriod();
  const first = resetAppData(db, { backupDir: tmp(), now: () => new Date('2026-12-04T10:00:00.000Z') });
  const keys = count(db, 'archived_event_keys');
  assert.equal(keys, first.archivedKeys);
  const second = resetAppData(db, { backupDir: tmp(), now: () => new Date('2026-12-04T10:05:00.000Z') });
  assert.equal(second.archivedKeys, 0);
  assert.ok(Object.values(second.removed).every((n) => n === 0));
  assert.equal(count(db, 'archived_event_keys'), keys);
  assert.equal(db.value("SELECT archive_file FROM archived_event_keys WHERE key = 'ledger-11:send'"), first.archive.split('/').pop());
  assert.equal(ingestEvent(ctx, GIFT, 'api').status, 'duplicate');
  assert.ok(verifyAuditChain(db).ok);
});

test('listede olmayan tablo varsa hiçbir şey silinmez', () => {
  const { db } = testPeriod();
  db.raw.exec('CREATE TABLE yeni_tablo (id INTEGER PRIMARY KEY)');
  const wallet = count(db, 'wallet_transactions');
  const dir = tmp();
  assert.throws(() => resetAppData(db, { backupDir: dir }), /yeni_tablo/);
  assert.equal(count(db, 'wallet_transactions'), wallet);
  assert.deepEqual(readdirSync(dir), []);
});

test('işlem ortasında hata olursa her şey geri alınır, korumalar yerinde kalır', () => {
  const { db } = testPeriod();
  // A kept row (an expense payment) pointing at a removed one: the delete fails on the foreign key.
  const purchase = db.value<number>("SELECT id FROM financial_transactions WHERE type = 'purchase'")!;
  db.run("INSERT INTO financial_transactions (idempotency_key, type, occurred_at, booked_on, currency, amount_minor, net_minor, source, reverses_id) VALUES ('expense:x', 'expense_payment', '2026-10-05T00:00:00Z', '2026-10-05', 'TRY', -1, -1, 'manual', ?)", purchase);
  const snapshot = { wallet: count(db, 'wallet_transactions'), ft: count(db, 'financial_transactions'), audit: count(db, 'audit_logs'), keys: count(db, 'archived_event_keys'), triggers: triggers(db) };
  assert.throws(() => resetAppData(db, { backupDir: tmp() }), /FOREIGN KEY/);
  assert.deepEqual({ wallet: count(db, 'wallet_transactions'), ft: count(db, 'financial_transactions'), audit: count(db, 'audit_logs'), keys: count(db, 'archived_event_keys'), triggers: triggers(db) }, snapshot);
  assert.throws(() => db.run('DELETE FROM wallet_transactions'), /silinemez/);
  // The rebuild and the party archive are rolled back too; foreign keys are on again.
  assert.doesNotMatch(db.value<string>("SELECT sql FROM sqlite_master WHERE name = 'wallet_transactions'")!, /AUTOINCREMENT/);
  assert.equal(count(db, 'agencies', "code LIKE 'ARSIV-%'"), 0);
  assert.equal(db.value('PRAGMA foreign_keys'), 1);
});

test('arşiv kopyasından sonra yeni kayıt gelirse silmez (panel açık kalmış)', () => {
  const { db, ctx } = testPeriod();
  let calls = 0;
  // now() is read once for the copy's name and again inside; an event slips in between, as from a running panel.
  const now = () => {
    if (++calls === 2) ingestEvent(ctx, { ...GIFT, idempotency_key: 'ledger-99' }, 'api');
    return new Date('2026-12-04T10:00:00.000Z');
  };
  const wallet = count(db, 'wallet_transactions');
  assert.throws(() => resetAppData(db, { backupDir: tmp(), now }), /yeni kayıt geldi/);
  assert.ok(count(db, 'wallet_transactions') > wallet);
  assert.equal(count(db, 'archived_event_keys'), 0);
});

test('komut satırı: SIFIRLA onayı olmadan çalışmaz; onayla yedek alır ve siler', () => {
  const dir = tmp();
  const dbPath = join(dir, 'finance.db');
  const { db, ctx } = setup();
  fixture(db);
  ok(ingestEvent(ctx, GIFT, 'api'));
  db.raw.exec(`VACUUM INTO '${dbPath}'`);
  db.close();
  const tool = join(import.meta.dirname, '..', 'server', 'tools', 'reset-app-data.ts');
  const env = { ...process.env, FC_DATA_DIR: dir, FC_DB_FILE: 'finance.db', FC_APP_API_URL: '', FC_APP_API_KEY: '' };
  const checked = spawnSync(process.execPath, [tool, '--check'], { env, encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /Denetim tamam, hiçbir şey değişmedi\. Silinecek: 2 jeton\/elmas hareketi/);
  assert.equal(existsSync(join(dir, 'backups')), false);
  const refused = spawnSync(process.execPath, [tool], { env, encoding: 'utf8' });
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /--confirm SIFIRLA/);
  const wrong = spawnSync(process.execPath, [tool, '--confirm', 'evet'], { env, encoding: 'utf8' });
  assert.equal(wrong.status, 2);
  const live = openDb(dbPath);
  assert.equal(count(live, 'wallet_transactions'), 2);
  live.close();
  const run = spawnSync(process.execPath, [tool, '--confirm', 'SIFIRLA'], { env, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Silinen: 2 jeton\/elmas hareketi/);
  assert.equal(readdirSync(join(dir, 'backups')).filter((f) => f.startsWith('sifirlama-oncesi-')).length, 1);
  const done = openDb(dbPath);
  assert.equal(count(done, 'wallet_transactions'), 0);
  assert.equal(count(done, 'archived_event_keys'), 2);
  done.close();
});

test('sıfırlamadan sonra numaralar yeniden verilmez: yeni taraf, hareket, para kaydı ve hakediş eskilerin üstünden başlar', () => {
  const env = testPeriod();
  const { db, ctx, f } = env;
  const maxOf = (t: string) => db.value<number>(`SELECT MAX(id) FROM ${t}`)!;
  const tops = { agencies: maxOf('agencies'), publishers: maxOf('publishers'), business_developers: maxOf('business_developers') };
  resetAppData(db, { backupDir: tmp(), now: () => new Date('2026-12-04T10:00:00.000Z') });
  const lastIds = JSON.parse(db.value<string>("SELECT before FROM audit_logs WHERE action = 'app_data.reset'")!).last_ids;
  for (const t of ['wallet_transactions', 'financial_transactions', 'payout_statements', 'commission_allocations', 'statement_lines']) assert.ok(lastIds[t] > 0, t);

  env.setNow('2026-12-05T12:00:00.000Z');
  // The app after launch: the same agency code under a new app id, a new streamer, the old ones' refs again.
  const newBd = db.run("INSERT INTO business_developers (code, name, app_id) VALUES ('BD-7', 'Yeni BD', 'bd-app-9')").id;
  const newAgency = db.run("INSERT INTO agencies (code, name, app_id) VALUES ('APPAG1', 'Yeni Ajans', 'ag-app-9')").id;
  assert.ok(newBd > tops.business_developers && newAgency > tops.agencies);
  ok(ingestEvent(ctx, { type: 'purchase', idempotency_key: 'purchase-900', occurred_at: '2026-12-05T10:00:00Z', user_ref: 'buyer9', channel: 'google', amount: '120.00', currency: 'TRY', coins: 1000 }, 'api'));
  // u300 and ag-app-1 were archived: a new event naming them opens new parties, never the archived ones.
  ok(ingestEvent(ctx, { ...GIFT, idempotency_key: 'ledger-900', occurred_at: '2026-12-05T11:00:00Z', publisher_ref: 'u300', agency_ref: 'ag-app-1' }, 'api'));
  const pub = db.value<number>("SELECT id FROM publishers WHERE external_id = 'u300'")!;
  const placeholder = db.value<number>("SELECT id FROM agencies WHERE app_id = 'ag-app-1'")!;
  assert.ok(pub > tops.publishers, `yayıncı #${pub}`);
  assert.ok(placeholder > tops.agencies && placeholder !== env.appAgency, `ajans #${placeholder}`);
  assert.equal(db.value('SELECT status FROM agencies WHERE id = ?', env.appAgency), 'passive');
  assert.ok(db.value<number>('SELECT MIN(id) FROM wallet_transactions')! > lastIds.wallet_transactions);
  assert.ok(db.value<number>("SELECT MIN(id) FROM financial_transactions WHERE type <> 'expense_payment'")! > lastIds.financial_transactions);
  assert.ok(db.value<number>('SELECT MIN(id) FROM commission_allocations')! > lastIds.commission_allocations);
  db.run("UPDATE publishers SET status = 'active' WHERE id = ?", pub);
  const s = calculateStatement(ctx, 'publisher', pub, '2026-12-01', '2026-12-31');
  assert.ok(s.id > lastIds.payout_statements, `hakediş #${s.id}`);
  assert.ok(db.value<number>('SELECT MIN(id) FROM statement_lines')! > lastIds.statement_lines);
  // The old party numbers still name the archived rows; the guards hold.
  assert.equal(db.value('SELECT external_id FROM publishers WHERE id = ?', f.pub), `arsiv-${f.pub}:u100`);
  assert.throws(() => db.run('DELETE FROM wallet_transactions'), /silinemez/);
  assert.ok(verifyAuditChain(db).ok);
});

test('etkin kural arşivlenecek tarafa ödüyorsa sıfırlama hiçbir şeyi değiştirmez; yalnız süzen kural listelenir', () => {
  const env = testPeriod();
  const { db, ctx } = env;
  const paying = rule(ctx, 'BD-PRIM', giftRule({ type: 'bd', id: env.appBd }, { type: 'percent', percent: '2' }), 'bd');
  rule(ctx, 'AJ-SUZ', giftRule({ type: 'agency', from: 'tx_agency' }, { type: 'percent', percent: '1' }, { filters: { agency_ids: [env.appAgency] } }));
  const snapshot = { wallet: count(db, 'wallet_transactions'), audit: count(db, 'audit_logs'), agencies: db.all('SELECT * FROM agencies ORDER BY id') };
  const dir = tmp();
  assert.throws(() => resetAppData(db, { backupDir: dir }), /BD-PRIM v1 \(BD #\d+, beneficiary\.id\)/);
  assert.deepEqual({ wallet: count(db, 'wallet_transactions'), audit: count(db, 'audit_logs'), agencies: db.all('SELECT * FROM agencies ORDER BY id') }, snapshot);
  assert.deepEqual(readdirSync(dir), []);
  // Staff retire it (a past version stays as it was): the reset goes through and lists the filtering rule.
  db.run("UPDATE commission_rule_versions SET status = 'retired', valid_to = '2026-12-01T00:00:00.000Z' WHERE id = ?", paying.vid);
  const r = resetAppData(db, { backupDir: dir, now: () => new Date('2026-12-04T10:00:00.000Z') });
  assert.deepEqual(
    r.ruleNotes.map((h) => [h.rule, h.field]),
    [['AJ-SUZ', 'filters.agency_ids']],
  );
  assert.match(JSON.parse(db.value<string>("SELECT after FROM audit_logs WHERE action = 'app_data.reset'")!).rules_naming_archived_parties[0], /AJ-SUZ v1/);
});
