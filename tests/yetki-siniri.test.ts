// Who may hand out what (owners, Dec 2026): a person with users.manage (e.g. the Operasyon yöneticisi once the owners
// give it) opens accounts and roles only within their own powers. They cannot assign a wider role (the Süper yönetici
// above all), add a power they lack to any role, edit their own role, or edit someone whose role is wider. The Süper
// yönetici still does everything. server/routes.ts "users & roles", web/pages/admin.js Users/RoleEditor.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';

import { createApp } from '../server/app.ts';
import { PASSWORD, fixture, setup } from './helpers.ts';

const env = setup();
const f = fixture(env.db);
const roleId = (key: string) => env.db.value<number>('SELECT id FROM roles WHERE key = ?', key)!;
const permsOf = (key: string): string[] => JSON.parse(env.db.value<string>('SELECT permissions FROM roles WHERE key = ?', key)!);
// The owners' case: users.manage added to the Operasyon yöneticisi role.
env.db.run('UPDATE roles SET permissions = ? WHERE key = ?', JSON.stringify([...permsOf('operations_manager'), 'users.manage']), 'operations_manager');
env.as('operations_manager', 'ops@test.local');
env.as('finance_manager', 'fin@test.local');
env.as('moderator', 'mod@test.local');
// An agency-wide manager who may manage users of their own agency.
env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('agency_boss', 'Ajans patronu', 'agency', ?)", JSON.stringify(['parties.view', 'reports.view', 'users.manage']));
env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('agency_viewer', 'Ajans izleyici', 'agency', ?)", JSON.stringify(['reports.view']));
env.as('agency_boss', 'boss@test.local', f.agency);
env.as('agency_viewer', 'other-agency@test.local', f.agency2);

const dataDir = mkdtempSync(join(tmpdir(), 'fc-yetki-'));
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

async function call(method: string, path: string, body: unknown, h: Record<string, string>) {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...h }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}
async function loginAs(email: string) {
  const r = await call('POST', '/api/auth/login', { email, password: PASSWORD }, {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { authorization: `Bearer ${r.json.token}` };
}
const userId = (email: string) => env.db.value<number>('SELECT id FROM users WHERE email = ?', email)!;
let n = 0;
const newUser = (role: string, extra: object = {}) => ({ email: `yeni${++n}@test.local`, name: `Yeni ${n}`, password: 'gecici-parola-123', role_id: roleId(role), ...extra });

test('operasyon yöneticisi kendi içindeki rolleri atar; üst rolü ve Süper yöneticiyi atayamaz', async () => {
  const ops = await loginAs('ops@test.local');
  assert.equal((await call('POST', '/api/users', newUser('moderator'), ops)).status, 200);
  assert.equal((await call('POST', '/api/users', newUser('read_only'), ops)).status, 200);
  for (const role of ['super_admin', 'finance_manager', 'agency_manager']) {
    const r = await call('POST', '/api/users', newUser(role, { agency_id: f.agency }), ops);
    assert.equal(r.status, 403, role);
    assert.match(r.json.error, /Bu rolü atama yetkin yok/);
  }
  // Nor raise someone already there.
  const mod = userId('mod@test.local');
  const up = await call('PUT', `/api/users/${mod}`, { role_id: roleId('super_admin') }, ops);
  assert.equal(up.status, 403);
  assert.match(up.json.error, /Bu rolü atama yetkin yok/);
  assert.equal(env.db.value('SELECT role_id FROM users WHERE id = ?', mod), roleId('moderator'));
  // A role within their powers is fine.
  assert.equal((await call('PUT', `/api/users/${mod}`, { role_id: roleId('read_only') }, ops)).status, 200);
});

test('kendinden geniş rolü olan kişiyi düzenleyemez (parola, 2FA, durum dahil)', async () => {
  const ops = await loginAs('ops@test.local');
  for (const email of ['admin@test.local', 'fin@test.local']) {
    for (const body of [{ password: 'baska-parola-12345' }, { reset_mfa: true }, { active: false }, { name: 'X' }]) {
      const r = await call('PUT', `/api/users/${userId(email)}`, body, ops);
      assert.equal(r.status, 403, `${email} ${JSON.stringify(body)}`);
      assert.match(r.json.error, /Bu kişiyi düzenleme yetkin yok/);
    }
  }
  assert.equal(env.db.value('SELECT active FROM users WHERE id = ?', userId('fin@test.local')), 1);
});

test('rol: sende olmayan yetkiyi ekleyemez, kendi rolünü ve geniş rolü düzenleyemez', async () => {
  const ops = await loginAs('ops@test.local');
  // A new role: only their own powers.
  const mine = await call('POST', '/api/roles', { key: 'ops_yardimci', name: 'Ops yardımcı', permissions: ['dashboard.view', 'app.support'] }, ops);
  assert.equal(mine.status, 200);
  const more = await call('POST', '/api/roles', { key: 'ops_kasa', name: 'Ops kasa', permissions: ['dashboard.view', 'ledger.write'] }, ops);
  assert.equal(more.status, 403);
  assert.match(more.json.error, /Sende olmayan yetkiyi role ekleyemezsin/);
  // Editing a role within theirs: adding a power they lack is refused, one they have is fine.
  const mod = roleId('moderator');
  assert.equal((await call('PUT', `/api/roles/${mod}`, { permissions: [...permsOf('moderator'), 'app.jeton_load'] }, ops)).status, 403);
  assert.equal((await call('PUT', `/api/roles/${mod}`, { permissions: [...permsOf('moderator'), 'app.events'] }, ops)).status, 200);
  assert.ok(permsOf('moderator').includes('app.events') && !permsOf('moderator').includes('app.jeton_load'));
  // Their own role: no change at all (the escalation the owners asked about).
  const own = await call('PUT', `/api/roles/${roleId('operations_manager')}`, { permissions: [...permsOf('operations_manager'), 'ledger.write'] }, ops);
  assert.equal(own.status, 403);
  assert.match(own.json.error, /Kendi rolünü düzenleyemezsin/);
  assert.ok(!permsOf('operations_manager').includes('ledger.write'));
  // A wider role: not even to take powers away.
  const fin = await call('PUT', `/api/roles/${roleId('finance_manager')}`, { permissions: ['dashboard.view'] }, ops);
  assert.equal(fin.status, 403);
  assert.match(fin.json.error, /Bu rolü düzenleme yetkin yok/);
  assert.ok(permsOf('finance_manager').length > 1);
  assert.equal((await call('PUT', `/api/roles/${roleId('super_admin')}`, { name: 'Ben' }, ops)).status, 400);
});

test('liste: atanabilir ve düzenlenebilir olanlar işaretli (panel kilitleri)', async () => {
  const ops = await loginAs('ops@test.local');
  const d = (await call('GET', '/api/users', undefined, ops)).json;
  const role = (k: string) => d.roles.find((r: any) => r.key === k);
  const row = (e: string) => d.rows.find((u: any) => u.email === e);
  assert.equal(role('moderator').can_assign, true);
  assert.equal(role('moderator').can_edit, true);
  assert.equal(role('super_admin').can_assign, false);
  assert.equal(role('finance_manager').can_assign, false);
  assert.equal(role('operations_manager').can_assign, false);
  assert.equal(role('operations_manager').can_edit, false);
  assert.equal(row('admin@test.local').can_edit, false);
  assert.equal(row('fin@test.local').can_edit, false);
  assert.equal(row('mod@test.local').can_edit, true);
  assert.equal(row('ops@test.local').can_edit, true, 'kendi adı ve parolası');
});

test('alt seviye: eşit rol yok; kendi altına rol açıp kendi yetkilerinden verebilir', async () => {
  const ops = await loginAs('ops@test.local');
  const all = permsOf('operations_manager');
  // A role equal to theirs (same powers under another name) is not below them.
  const eq = await call('POST', '/api/roles', { key: 'ops_ikiz', name: 'Ops ikiz', permissions: all }, ops);
  assert.equal(eq.status, 403);
  assert.match(eq.json.error, /alt seviyede olmalı/);
  // One power fewer is below: they may open it, give it to someone, and give it more of their own powers later.
  const sub = all.filter((p) => p !== 'users.manage');
  const made = await call('POST', '/api/roles', { key: 'ops_ekip', name: 'Ops ekibi', permissions: ['dashboard.view'] }, ops);
  assert.equal(made.status, 200);
  assert.equal((await call('PUT', `/api/roles/${made.json.id}`, { permissions: sub }, ops)).status, 200);
  assert.equal((await call('PUT', `/api/roles/${made.json.id}`, { permissions: all }, ops)).status, 403);
  assert.equal((await call('POST', '/api/users', newUser('ops_ekip'), ops)).status, 200);
  // The same role kept to one agency is below too.
  assert.equal((await call('POST', '/api/roles', { key: 'ops_ajans', name: 'Ops ajans', scope: 'agency', permissions: all }, ops)).status, 200);
  // Another Operasyon yöneticisi is their equal: not theirs to give or to edit; their own name is.
  env.as('operations_manager', 'ops2@test.local');
  assert.equal((await call('POST', '/api/users', newUser('operations_manager'), ops)).status, 403);
  assert.equal((await call('PUT', `/api/users/${userId('ops2@test.local')}`, { name: 'X' }, ops)).status, 403);
  assert.equal((await call('PUT', `/api/users/${userId('ops@test.local')}`, { name: 'Operasyon' }, ops)).status, 200);
  assert.equal((await call('PUT', `/api/users/${userId('ops@test.local')}`, { role_id: roleId('super_admin') }, ops)).status, 400);
});

test('ajans kapsamlı yönetici yalnız kendi ajansında, ajans rolleriyle çalışır', async () => {
  const boss = await loginAs('boss@test.local');
  const r = await call('POST', '/api/users', newUser('agency_viewer', { agency_id: f.agency2 }), boss);
  assert.equal(r.status, 200);
  assert.equal(env.db.value('SELECT agency_id FROM users WHERE id = ?', r.json.id), f.agency);
  assert.equal((await call('POST', '/api/users', newUser('read_only'), boss)).status, 403);
  assert.equal((await call('PUT', `/api/users/${userId('other-agency@test.local')}`, { name: 'X' }, boss)).status, 403);
  const plat = await call('POST', '/api/roles', { key: 'boss_plat', name: 'Platform', scope: 'platform', permissions: ['reports.view'] }, boss);
  assert.equal(plat.status, 403);
  assert.equal((await call('POST', '/api/roles', { key: 'boss_ag', name: 'Ajans rapor', scope: 'agency', permissions: ['reports.view'] }, boss)).status, 200);
});

test('Süper yönetici her şeyi yapabilir', async () => {
  const admin = await loginAs('admin@test.local');
  assert.equal((await call('POST', '/api/users', newUser('super_admin'), admin)).status, 200);
  assert.equal((await call('PUT', `/api/users/${userId('fin@test.local')}`, { name: 'Finans' }, admin)).status, 200);
  assert.equal((await call('PUT', `/api/roles/${roleId('finance_manager')}`, { permissions: [...permsOf('finance_manager'), 'app.jeton_load'] }, admin)).status, 200);
  assert.equal((await call('POST', '/api/roles', { key: 'her_sey', name: 'Her şey', permissions: ['ledger.write', 'app.jeton_load'] }, admin)).status, 200);
  const d = (await call('GET', '/api/users', undefined, admin)).json;
  assert.ok(d.roles.every((r: any) => r.can_assign));
  assert.ok(d.rows.every((u: any) => u.can_edit));
});
