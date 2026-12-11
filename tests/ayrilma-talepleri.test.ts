// Ajans merkezi › Ayrılma talepleri (owners, 10 Dec 2026; the app's agency-leave.mjs): its own two permissions, a tab
// next to Transferler, the leave rule in words and the transfer switch. The real page, run without a browser.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { PERMISSIONS } from '../server/context.ts';
import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf, type Drawn } from './page-render.ts';

const groups: any = await import('../web/perm-groups.js' as string);
const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const calls: { method: string; path: string; body?: any }[] = [];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const LEAVE = { id: '33333333-3333-4333-8333-333333333333', status: 'awaiting_payment', outcome: null, fee: 120000, note: 'Başka ajansa geçeceğim', createdAt: '2026-12-09T10:00:00.000Z', decidedAt: '2026-12-09T12:00:00.000Z', paidAt: null, streamer: { name: 'Yayıncı Deniz', publicNo: '104829301457' }, agency: { name: 'Eski Ajans', code: 'ESK1' } };
const VALUES = { leave_policy: { enabled: true, cooldown_hours: 48, decision_days: 7 }, transfer_policy: { enabled: false, decision_days: 7, require_center: false, free_below_diamonds: 50000, fee_rate: 0.1, fee_payer: 'to_agency', fee_account: 'from_agency', agency_fee_rate: 0.1, owner_choice: true } };
globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
  const p = String(path);
  calls.push({ method: o.method ?? 'GET', path: p, body: o.body ? JSON.parse(String(o.body)) : undefined });
  const body = p.startsWith('/api/app/agency/settings') ? { values: VALUES, defaults: VALUES, history: [] }
    : p.startsWith('/api/app/agency/leaves/act') ? { leave: LEAVE }
    : p.startsWith('/api/app/agency/leaves') ? { leaves: [LEAVE] }
    : p.startsWith('/api/app/agency/overview') ? { usd: {}, transfers_waiting: 0 }
    : p.startsWith('/api/app/agency/tree') ? { nodes: [], poolCap: 0.4, topRate: 0.3 } : {};
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, location: { hash: '' }, confirm: () => true });
const lib: any = await import('../web/lib.js' as string);
const have = (...keys: string[]) => (lib.App.value = { meta: { reporting_currency: 'TRY' }, can: (k: string) => keys.includes(k), user: { scope: 'platform' } });
const button = (label: string) => (x: Drawn) => x.type === 'button' && textOf(x) === label;

test('izin listesi ve yetki ağacı: görme iki yetkiden biriyle, müdahale yalnız _manage ile (kritik)', () => {
  const route = (m: string, p: string) => APP_ROUTES.find(([a, b]) => a === m && b === p)?.[2];
  assert.deepEqual(route('GET', '/api/admin/agency/leaves'), ['app.agency_leaves', 'app.agency_leaves_manage']);
  assert.equal(route('POST', '/api/admin/agency/leaves/act'), 'app.agency_leaves_manage');
  const agencies = groups.PERM_TREE.flatMap((m: any) => m.subs).find((s: any) => s.name === 'Ajanslar' || s.title === 'Ajanslar' || s.label === 'Ajanslar');
  assert.ok(agencies, 'Ajanslar kategorisi');
  assert.ok(agencies.keys.includes('app.agency_leaves') && agencies.keys.includes('app.agency_leaves_manage'));
  assert.equal(groups.isCritical(PERMISSIONS['app.agency_leaves_manage']), true);
  assert.equal(groups.isCritical(PERMISSIONS['app.agency_leaves']), false);
  assert.equal(PERMISSIONS['app.agency_leaves'], 'Ajans merkezi › Ayrılma talepleri: talepleri görme');
});

test('sekme yalnız iki yetkiden biri olana görünür; satırda ID var, UUID yok; müdahale düğmeleri yalnız _manage ile', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  have('app.agencies');
  let page = openPage(AppAgencies);
  await page.find('Transferler sekmesi', button('Transferler'));
  assert.ok(!page.all().some(button('Ayrılma talepleri')), 'yetkisiz: sekme yok');
  page.close();

  have('app.agency_leaves');
  page = openPage(AppAgencies);
  (await page.find('Ayrılma talepleri sekmesi', button('Ayrılma talepleri'))).props.onClick();
  const table = await page.find('talep tablosu', (x) => x.type === 'table' && textOf(x).includes('Yayıncı Deniz'));
  const t = textOf(table);
  assert.ok(t.includes('104829301457') && t.includes('Eski Ajans') && t.includes('ESK1') && t.includes('120.000 elmas'), t);
  assert.ok(!UUID.test(t), 'UUID görünmez');
  assert.ok(!page.all().some((x) => ['Ücreti düşür', 'Ücretsiz ayır', 'Kapat'].includes(textOf(x)) && x.type === 'button'), 'yalnız görme: düğme yok');
  page.close();

  have('app.agency_leaves_manage');
  page = openPage(AppAgencies);
  (await page.find('Ayrılma talepleri sekmesi', button('Ayrılma talepleri'))).props.onClick();
  await page.find('Ücreti düşür', button('Ücreti düşür'));
  await page.find('Ücretsiz ayır', button('Ücretsiz ayır'));
  await page.find('Kapat', button('Kapat'));
  // Yönetim kararı süzgeci attention=1 ile okur.
  (await page.find('Yönetim kararı', button('Yönetim kararı'))).props.onClick();
  for (let i = 0; i < 200 && !calls.some((c) => c.path.includes('attention=1')); i++, page.all()) await new Promise((r) => setTimeout(r, 5));
  assert.ok(calls.some((c) => c.path.startsWith('/api/app/agency/leaves') && c.path.includes('attention=1')));
  page.close();
});

test('Ücretsiz ayır: gerekçe dolmadan pasif, doluysa uygulamaya gider', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  have('app.agency_leaves_manage');
  const page = openPage(AppAgencies);
  (await page.find('Ayrılma talepleri sekmesi', button('Ayrılma talepleri'))).props.onClick();
  (await page.find('Ücretsiz ayır', button('Ücretsiz ayır'))).props.onClick();
  const ok = () => page.all().find((x) => x.type === 'button' && textOf(x) === 'Onayla')!;
  assert.ok(ok().props.disabled, 'gerekçesiz pasif');
  assert.ok(textOf(page.all().find((x) => x.type === 'p' && textOf(x).includes('Yayıncı Deniz'))!).includes('ücretsiz'), 'yayıncı adı ve işlem yazılı');
  const reason = page.all().find((x) => x.type === 'textarea' || x.type === 'input' && x.props.id === 'leave_reason')!;
  reason.props.onInput({ target: { value: 'Ajans yanıt vermedi' } });
  assert.ok(!ok().props.disabled);
  await ok().props.onClick();
  for (let i = 0; i < 200 && !calls.some((c) => c.path === '/api/app/agency/leaves/act'); i++) await new Promise((r) => setTimeout(r, 5));
  const sent = calls.find((c) => c.path === '/api/app/agency/leaves/act')!;
  assert.deepEqual(sent.body, { leaveId: LEAVE.id, action: 'free', reason: 'Ajans yanıt vermedi' });
  page.close();
});

test('kural metinleri: ayrılma kuralı sözle, transfer kapalıyken "Transfer kapalı"', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  have('app.agencies', 'app.agency_ledger');
  const page = openPage(AppAgencies);
  (await page.find('Ağ kuralları sekmesi', button('Ağ kuralları'))).props.onClick();
  const rules = await page.find('kural tablosu', (x) => x.type === 'table' && textOf(x).includes('Transfer kapalı'));
  assert.ok(textOf(rules).includes('48 saatte 1 talep, 7 gün içinde karar verilmezse ücretsiz ayrılır'), textOf(rules));
  page.close();
  const p2 = openPage(AppAgencies);
  (await p2.find('Transferler sekmesi', button('Transferler'))).props.onClick();
  await p2.find('transfer kuralı', (x) => x.type === 'p' && textOf(x) === 'Kural: Transfer kapalı.');
  p2.close();
  // A policy without the key is off, as in the app.
  VALUES.transfer_policy = { ...VALUES.transfer_policy } as any;
  delete (VALUES.transfer_policy as any).enabled;
  const p3 = openPage(AppAgencies);
  (await p3.find('Transferler sekmesi', button('Transferler'))).props.onClick();
  await p3.find('transfer kuralı', (x) => x.type === 'p' && textOf(x) === 'Kural: Transfer kapalı.');
  p3.close();
});

test('yalnız ayrılma yetkisi olan rol: sayfa açık, tek sekme, başka uç çağrılmaz', async () => {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  const app: any = await import('../web/app.js' as string).catch(() => null);
  if (app) assert.deepEqual(app.PAGES.find((x: any) => x[0] === 'app-agencies')[2], ['app.agencies', 'app.agency_leaves', 'app.agency_leaves_manage']);
  have('app.agency_leaves');
  calls.length = 0;
  const page = openPage(AppAgencies);
  await page.find('talep tablosu', (x) => x.type === 'table' && textOf(x).includes('Yayıncı Deniz'));
  const tabs = page.all().filter((x) => x.type === 'button' && ['Özet', 'Ajanslar', 'Transferler', 'Ayrılma talepleri'].includes(textOf(x)));
  assert.deepEqual(tabs.map(textOf), ['Ayrılma talepleri']);
  assert.ok(calls.every((c) => c.path.startsWith('/api/app/agency/leaves')), calls.map((c) => c.path).join());
  page.close();
});

async function openAct(action: string) {
  const { AppAgencies } = await import('../web/pages/app-agencies.js' as string);
  have('app.agency_leaves_manage');
  const page = openPage(AppAgencies);
  (await page.find('Ayrılma talepleri sekmesi', button('Ayrılma talepleri'))).props.onClick();
  (await page.find(action, button(action))).props.onClick();
  const ok = () => page.all().find((x) => x.type === 'button' && textOf(x) === 'Onayla')!;
  const put = (id: string, value: string) => page.all().find((x) => x.props.id === id)!.props.onInput({ target: { value } });
  return { page, ok, put };
}

test('Ücreti düşür: yeni ücret tam sayı, 1 veya daha çok ve şimdikinden az olmalı', async () => {
  const { page, ok, put } = await openAct('Ücreti düşür');
  put('leave_reason', 'Yayıncı itiraz etti');
  for (const bad of ['', '0', '1.5', '120000', '130000']) {
    put('leave_fee', bad);
    assert.ok(ok().props.disabled, `ücret ${bad} pasif`);
  }
  put('leave_fee', '50000');
  assert.ok(!ok().props.disabled);
  calls.length = 0;
  const press = ok().props.onClick;
  await Promise.all([press(), press()]);
  for (let i = 0; i < 200 && !calls.some((c) => c.path === '/api/app/agency/leaves/act'); i++, page.all()) await new Promise((r) => setTimeout(r, 5));
  const sent = calls.filter((c) => c.path === '/api/app/agency/leaves/act');
  assert.equal(sent.length, 1, 'çift tıklama tek istek');
  assert.deepEqual(sent[0].body, { leaveId: LEAVE.id, action: 'lower', reason: 'Yayıncı itiraz etti', fee: 50000 });
  page.close();
});

test('Kapat: gerekçeyle talebi kapatır', async () => {
  const { page, ok, put } = await openAct('Kapat');
  assert.ok(ok().props.disabled);
  put('leave_reason', 'Yayıncı vazgeçti');
  calls.length = 0;
  await ok().props.onClick();
  for (let i = 0; i < 200 && !calls.some((c) => c.path === '/api/app/agency/leaves/act'); i++, page.all()) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(calls.find((c) => c.path === '/api/app/agency/leaves/act')!.body, { leaveId: LEAVE.id, action: 'close', reason: 'Yayıncı vazgeçti' });
  page.close();
});
