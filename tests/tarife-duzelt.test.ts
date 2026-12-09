// A tariff typed wrong (25.000 USD as the fixed monthly fee instead of a per-minute price) can be corrected or removed
// from the panel; before, it could only be stacked with a new version, and two versions on the same day both counted.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { createApp } from '../server/app.ts';
import { serviceCosts } from '../server/domain/costs.ts';
import { PASSWORD, setup } from './helpers.ts';

const env = setup('2026-12-09T10:00:00.000Z');
const dataDir = mkdtempSync(join(tmpdir(), 'fc-tarife-'));
let panel: ReturnType<typeof createApp>;
let base = '';
before(async () => {
  panel = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true }, () => new Date('2026-12-09T10:00:00.000Z'));
  await new Promise<void>((r) => panel.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(panel.address() as AddressInfo).port}`;
});
after(() => {
  panel.close();
  rmSync(dataDir, { recursive: true, force: true });
});
async function call(method: string, path: string, body: unknown, auth: Record<string, string>) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...auth }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

test('yanlış tarife düzeltilir, aynı güne ikinci tarife girilemez, silinen tarifenin yerine önceki geçer', async () => {
  const login = await call('POST', '/api/auth/login', { email: 'admin@test.local', password: PASSWORD }, {});
  const auth = { authorization: `Bearer ${login.json.token}` };
  const pid = env.db.run("INSERT INTO service_providers (code, name, category, active) VALUES ('oracle', 'Sunucu', 'Uygulama sunucuları', 1)").id;
  const base = { provider_id: pid, service: 'oda_konusan_dk', unit: 'dakika', currency: 'USD', included_quantity: '0', unit_price: '0', tax_percent: '0' };
  const old = await call('POST', '/api/tariffs', { ...base, unit_price: '0.0001', valid_from: '2026-11-01' }, auth);
  const wrong = await call('POST', '/api/tariffs', { ...base, fixed_monthly: '25000', valid_from: '2026-12-01' }, auth);
  assert.equal(wrong.status, 200, JSON.stringify(wrong.json));
  const dec = () => serviceCosts(env.db, '2026-12').filter((l: any) => l.service === 'oda_konusan_dk');
  assert.equal(dec().length, 1);
  assert.equal(String(dec()[0].estimated_minor), '2500000');

  const again = await call('POST', '/api/tariffs', { ...base, fixed_monthly: '25', valid_from: '2026-12-01' }, auth);
  assert.equal(again.status, 409, 'same day twice would count both');

  const fix = await call('PUT', `/api/tariffs/${wrong.json.id}`, { ...base, fixed_monthly: '25', reason: 'Sıfır fazla' }, auth);
  assert.equal(fix.status, 200, JSON.stringify(fix.json));
  assert.equal(String(dec()[0].estimated_minor), '2500');
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'tariff.update'"));

  assert.equal((await call('DELETE', `/api/tariffs/${wrong.json.id}`, {}, auth)).status, 400, 'a reason is needed');
  assert.equal((await call('DELETE', `/api/tariffs/${wrong.json.id}`, { reason: 'Yanlış girildi' }, auth)).status, 200);
  const rows = env.db.all('SELECT id, valid_to FROM cost_tariffs').map((r: any) => ({ ...r }));
  assert.deepEqual(rows, [{ id: old.json.id, valid_to: null }], 'the November tariff runs on again');
});
