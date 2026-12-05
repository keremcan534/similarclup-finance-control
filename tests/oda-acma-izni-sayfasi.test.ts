// Oda açma izni (owners, 5 Dec 2026): Oda sıralaması › Oda açma izni (web/pages/app-room-rank.js, the app's
// room-rank.mjs): who may open a room without the Cömertlik level. The real page, run without a browser
// (page-render.ts), with the app's answers stood in for the panel's /api/app calls.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { APP_ROUTES } from '../server/app-admin.ts';
import { openPage, textOf, type Drawn } from './page-render.ts';

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));
const calls: { method: string; path: string; body?: any }[] = [];
const PERSON = '33333333-3333-4333-8333-333333333333';
const VIEW = {
  rooms: [],
  pins: [],
  openGrants: [{ user: { id: PERSON, name: 'Destek Ekibi', publicNo: '100000000055' }, note: 'Destek odası', by: 'Merkez', createdAt: '2026-12-05T09:00:00.000Z', room: 'r1' }],
  parts: [],
  rules: {},
  computedAt: null,
  presence: true,
};
const answer = (path: string): unknown => {
  if (path === '/api/app/room-rank') return VIEW;
  if (path === '/api/app/room-rank/allow') return { grant: { user: { id: 'x', name: 'Yeni Kişi', publicNo: '100000000066' }, note: 'Etkinlik' } };
  return { ok: true };
};
globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
  calls.push({ method: o.method ?? 'GET', path: String(path), body: o.body ? JSON.parse(String(o.body)) : undefined });
  return new Response(JSON.stringify(answer(String(path))), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} }, location: { hash: '' }, confirm: () => true });
const lib: any = await import('../web/lib.js' as string);
lib.App.value = { meta: { reporting_currency: 'TRY' }, can: () => true, user: { scope: 'platform' } };

const button = (label: string) => (x: Drawn) => x.type === 'button' && textOf(x) === label;
const sentTo = async (path: string) => {
  for (let i = 0; i < 200 && !calls.some((c) => c.path === path); i++) await new Promise((r) => setTimeout(r, 5));
  return calls.find((c) => c.path === path)!;
};

test('Oda açma izni: liste, ID ile izin, geri alma', async () => {
  const { AppRoomRank } = await import('../web/pages/app-room-rank.js' as string);
  const page = openPage(AppRoomRank);
  const list = await page.find('izin tablosu', (x) => x.type === 'table' && textOf(x).includes('Destek odası'));
  for (const s of ['Destek Ekibi', '100000000055', 'Açık', 'Merkez']) assert.ok(textOf(list).includes(s), s);

  (await page.find('+ İzin ver', button('+ İzin ver'))).props.onClick();
  const input = await page.find('ID alanı', (x) => x.type === 'input' && x.props.id === 'f_user');
  input.props.onInput({ target: { value: ' 100000000066 ' } });
  page.all().find((x) => x.type === 'input' && x.props.id === 'f_note')!.props.onInput({ target: { value: 'Etkinlik' } });
  await page.all().find((x) => x.type === 'form')!.props.onSubmit({ preventDefault() {} });
  assert.deepEqual((await sentTo('/api/app/room-rank/allow')).body, { user: '100000000066', note: 'Etkinlik' });

  page.all().find(button('Geri al'))!.props.onClick();
  assert.deepEqual((await sentTo('/api/app/room-rank/disallow')).body, { user: PERSON });
  page.close();
});

test('uç listesi: izin vermek ve geri almak sıralama yetkisiyle', () => {
  const perm = (m: string, p: string) => APP_ROUTES.find(([x, y]) => x === m && y === p)?.[2];
  assert.equal(perm('POST', '/api/admin/room-rank/allow'), 'app.settings');
  assert.equal(perm('POST', '/api/admin/room-rank/disallow'), 'app.settings');
});
