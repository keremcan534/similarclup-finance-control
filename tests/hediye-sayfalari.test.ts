// The gift figures as staff see them: the dashboard's gift card and Raporlar › Hediye hacmi, the real pages against
// this panel's real server (page-render.ts: no browser).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, test } from 'node:test';

import { createApp } from '../server/app.ts';
import { ingestEvent } from '../server/domain/ledger.ts';
import { PASSWORD, fixture, setup } from './helpers.ts';
import { openPage, textOf } from './page-render.ts';

const env = setup(new Date().toISOString());
fixture(env.db);
const dataDir = mkdtempSync(join(tmpdir(), 'fc-gift-pages-'));
const realFetch = globalThis.fetch;
let panel: ReturnType<typeof createApp>;
let page: ReturnType<typeof openPage>;
let web: { dashboard: any; reports: any };

before(async () => {
  const at = new Date(Date.now() - 60_000).toISOString();
  const gift = (key: string, x: object = {}) => ({ type: 'gift', idempotency_key: key, occurred_at: at, sender_ref: 'u1', publisher_ref: 'u100', coins: 500, gift_ref: 'gul', ...x });
  for (const e of [gift('ledger-1'), gift('ledger-2', { play_money: true, coins: 700 }), gift('ledger-3', { commission: false, coins: 100 })]) assert.equal(ingestEvent(env.ctx, e, 'api').status, 'created');
  panel = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true });
  await new Promise<void>((r) => panel.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(panel.address() as AddressInfo).port}`;
  const login = await realFetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@test.local', password: PASSWORD }) });
  const { token } = (await login.json()) as { token: string };
  globalThis.fetch = (async (path: any, o: RequestInit = {}) =>
    realFetch(typeof path === 'string' && path.startsWith('/') ? base + path : path, { ...o, headers: { ...(o.headers as Record<string, string>), authorization: `Bearer ${token}` } })) as typeof fetch;
  Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} } });
  const load = (file: string) => import(new URL(`../web/${file}`, import.meta.url).href);
  (await load('lib.js')).App.value = { meta: { reporting_currency: 'TRY' }, can: () => true, user: { scope: 'platform' } };
  web = { dashboard: await load('pages/dashboard.js'), reports: await load('pages/reports.js') };
});
afterEach(() => page?.close());
after(() => {
  globalThis.fetch = realFetch;
  panel.close();
  rmSync(dataDir, { recursive: true, force: true });
});

test('ana panelde hediye kartı: adet, jeton, elmas, tutar; test jetonu ve çanta ayrı yazılır', async () => {
  page = openPage(web.dashboard.Dashboard);
  const card = await page.find('hediye kartı', (x) => x.type === 'button' && textOf(x).startsWith('Hediyeler (jeton değeriyle)'));
  const text = textOf(card);
  assert.match(text, /2 hediye · 600 jeton harcandı · 600 elmas kazanıldı/);
  assert.match(text, /Test jetonuyla 1 hediye \(700 jeton\) ayrı tutulur/);
  assert.match(text, /1 tanesi Çantam'dan/);
});

test('Raporlar › Hediye hacmi: günlere göre ve hediye koduyla en çok gönderilenler', async () => {
  page = openPage(() => web.reports.Reports({ query: new URLSearchParams('tab=gifts') }));
  const top = await page.find('en çok gönderilenler', (x) => textOf(x).startsWith('En çok gönderilen hediyeler'));
  assert.match(textOf(top), /gul/);
  assert.ok(page.all().some((x) => textOf(x).startsWith('Günlere göre')));
});
