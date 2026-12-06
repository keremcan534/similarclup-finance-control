// Yaptırımlar from Kullanıcı ara (owners, 6 Dec 2026): Topluluk › Kullanıcılar › Kullanıcı ara has "Yaptırım ver" and
// "Yaptırım kaydı" next to "Askıya al" (the same flow as Şikâyet ve destek › Yaptırımlar, web/pages/app-sanctions.js),
// and every length choice has "Özel süre". The real pages, run without a browser (page-render.ts).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf, type Drawn } from './page-render.ts';

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const calls: { method: string; path: string; body?: any }[] = [];
const U = { id: '22222222-2222-4222-8222-222222222222', name: 'Ayşe', username: 'ayse', publicNo: '100000000017', role: 'user', signIn: ['google'], roomLevel: 1, room: null, createdAt: '2026-12-01T10:00:00.000Z' };
const META = {
  types: [
    { type: 'mute_all', label: 'Tamamen susturma' },
    { type: 'account_ban', label: 'Hesap banı' },
    { type: 'device_ban', label: 'Cihaz banı' },
    { type: 'mute_room_text', label: 'Odada yazı susturma' },
  ],
  reasons: [{ code: 'insult', title: 'Hakaret ve küfür' }],
  presets: { mute: [60, 1440], account_ban: [1440, 10080], device_ban: [1440] },
  policies: [],
  perms: ['sanction.view', 'sanction.mute', 'sanction.ban', 'sanction.device_ban'],
  allPerms: {},
};
const answer = (path: string): unknown => {
  if (path.startsWith('/api/app/users')) return { users: [U], total: 1, next: null, tests: 0 };
  if (path === '/api/app/sanctions/meta') return META;
  if (path.startsWith('/api/app/sanctions/user')) return { user: { ...U }, sanctions: [], devices: [{ id: 7, platform: 'android' }, { id: 9, platform: 'android' }], audit: [] };
  if (path === '/api/app/sanctions') return { sanctions: [{ id: 1, status: 'active' }] };
  if (path === '/api/app/ban') return { bannedUntil: '2027-01-20T10:00:00.000Z', permanent: false };
  return {};
};
globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
  const method = o.method ?? 'GET';
  calls.push({ method, path: String(path), body: o.body ? JSON.parse(String(o.body)) : undefined });
  return new Response(JSON.stringify(answer(String(path))), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, location: { hash: '' }, confirm: () => true });
const lib: any = await import('../web/lib.js' as string);
const as = (perms: string[]) => (lib.App.value = { meta: { reporting_currency: 'TRY' }, can: (p: string) => perms.includes(p), user: { scope: 'platform' } });

const button = (label: string) => (x: Drawn) => x.type === 'button' && textOf(x) === label;
type Page = ReturnType<typeof openPage>;
const field = (page: Page, name: string) => page.find(`alan: ${name}`, (x) => ['input', 'textarea', 'select'].includes(String(x.type)) && x.props.id === `f_${name}`);
const set = async (page: Page, name: string, value: string) => {
  const el = await field(page, name);
  (el.props.onInput ?? el.props.onChange)({ target: { value } });
};
const submit = async (page: Page, title: string) => {
  const form = await page.find(`${title} formu`, (x) => x.type === 'form' && textOf(x).includes(title));
  await form.props.onSubmit({ preventDefault() {} });
};
const sentTo = async (path: string) => {
  for (let i = 0; i < 200 && !calls.some((c) => c.path === path && c.method === 'POST'); i++) await new Promise((r) => setTimeout(r, 5));
  return calls.find((c) => c.path === path && c.method === 'POST');
};

test('Kullanıcı ara: Askıya al yanında Yaptırım ver; özel süre (3 saat) dakikaya çevrilip gider', async () => {
  calls.length = 0;
  as(['app.users', 'app.sanctions']);
  const { AppUsers } = await import('../web/pages/app-ops.js' as string);
  const page = openPage(AppUsers);
  const give = await page.find('Yaptırım ver', button('Yaptırım ver'));
  const row = page.all().find((x) => x.type === 'span' && textOf(x).startsWith('Askıya al'))!;
  assert.ok(textOf(row).startsWith('Askıya alYaptırım verYaptırım kaydı'), 'düğmeler Askıya al’ın hemen yanında');
  give.props.onClick();
  const kinds = textOf(await field(page, 'type'));
  assert.ok(kinds.includes('Hesap banı') && !kinds.includes('Odada yazı susturma'), 'odadaki susturmalar uygulamada verilir');
  await set(page, 'type', 'mute_all');
  await submit(page, 'Devam');
  const length = await field(page, 'minutes');
  for (const s of ['1 saat', '1 gün', 'Özel süre…', 'Süresiz']) assert.ok(textOf(length).includes(s), s);
  await set(page, 'minutes', 'custom');
  await set(page, 'customAmount', '3');
  await set(page, 'customUnit', 'hour');
  await set(page, 'evidenceKind', 'note');
  await set(page, 'evidence', 'Odada küfür etti');
  await submit(page, 'Uygula');
  const sent = await sentTo('/api/app/sanctions');
  assert.ok(sent, 'yaptırım gönderildi');
  assert.deepEqual(sent.body, { user: U.id, type: 'mute_all', reason: 'insult', minutes: 180, description: '', note: '', evidence: [{ kind: 'note', content: 'Odada küfür etti' }] });
  page.close();
});

test('Kullanıcı ara: cihaz banı kişinin bilinen cihazlarını getirip hepsine uygular; 10 yıldan uzun özel süre gitmez', async () => {
  calls.length = 0;
  as(['app.users', 'app.sanctions_full']);
  const { AppUsers } = await import('../web/pages/app-ops.js' as string);
  const page = openPage(AppUsers);
  (await page.find('Yaptırım ver', button('Yaptırım ver'))).props.onClick();
  await set(page, 'type', 'device_ban');
  await submit(page, 'Devam');
  await page.find('cihaz sayısı', (x) => x.type === 'p' && textOf(x).includes('bilinen 2 cihazının'));
  await set(page, 'minutes', 'custom');
  await set(page, 'customAmount', '4000');
  await set(page, 'customUnit', 'day');
  await submit(page, 'Uygula');
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(!calls.some((c) => c.path === '/api/app/sanctions' && c.method === 'POST'), '4000 gün uygulamanın sınırını aşar');
  page.close();

  const again = openPage(AppUsers);
  (await again.find('Yaptırım ver', button('Yaptırım ver'))).props.onClick();
  await set(again, 'type', 'device_ban');
  await submit(again, 'Devam');
  await set(again, 'minutes', '1440');
  await submit(again, 'Uygula');
  const sent = await sentTo('/api/app/sanctions');
  assert.equal(sent?.body.minutes, 1440);
  assert.deepEqual(sent?.body.deviceIds, [7, 9]);
  again.close();
});

test('Kullanıcı ara: yaptırım yetkisi olmayan düğmeleri görmez, yaptırım bilgisi de istenmez', async () => {
  calls.length = 0;
  as(['app.users']);
  const { AppUsers } = await import('../web/pages/app-ops.js' as string);
  const page = openPage(AppUsers);
  await page.find('Askıya al', button('Askıya al'));
  assert.ok(!page.all().some(button('Yaptırım ver')) && !page.all().some(button('Yaptırım kaydı')));
  assert.ok(!calls.some((c) => c.path.startsWith('/api/app/sanctions')));
  page.close();
});

test('Kullanıcı ara: Yaptırım kaydı kişinin kaydını açar', async () => {
  as(['app.users', 'app.sanctions']);
  const { AppUsers } = await import('../web/pages/app-ops.js' as string);
  const page = openPage(AppUsers);
  (await page.find('Yaptırım kaydı', button('Yaptırım kaydı'))).props.onClick();
  await page.find('kaydın cihazları', (x) => x.type === 'table' && textOf(x).includes('#7'));
  assert.ok(calls.some((c) => c.path === `/api/app/sanctions/user?id=${U.id}`));
  page.close();
});

test('Askıya al: özel süre gün olarak gider', async () => {
  calls.length = 0;
  as(['app.users']);
  const { AppUsers } = await import('../web/pages/app-ops.js' as string);
  const page = openPage(AppUsers);
  (await page.find('Askıya al', button('Askıya al'))).props.onClick();
  await set(page, 'days', 'custom');
  await set(page, 'customDays', '45');
  await submit(page, 'Askıya al');
  const sent = await sentTo('/api/app/ban');
  assert.deepEqual(sent?.body, { user: U.id, days: 45, reason: 'other' });
  page.close();
});

test('uç listesi: Kullanıcı ara’daki yaptırımlar Yaptırımlar sayfasının uçlarını, aynı yetkiyle kullanır', () => {
  const perm = (m: string, p: string) => APP_ROUTES.find(([x, y]) => x === m && y === p)?.[2];
  for (const [m, p] of [['GET', '/api/admin/sanctions/meta'], ['GET', '/api/admin/sanctions/user'], ['POST', '/api/admin/sanctions']]) assert.deepEqual(perm(m, p), ['app.sanctions', 'app.sanctions_full'], p);
});
