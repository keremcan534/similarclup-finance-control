// A page that edits something with a stored picture (Banner Yönetimi, Açılış Ekranı, API oyunları): the app's file
// addresses reach a page as this panel's own (app-admin.ts localFiles, /api/app/media/f/…), and the app takes only its
// own back. So a save that doesn't touch the picture leaves it out, and the app keeps the one it has. The real pages,
// this panel's real server, and a stand-in app that checks addresses as the real one does.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.ts';
import { PASSWORD, setup } from './helpers.ts';
import { openPage, textOf, within } from './page-render.ts';

const KEY = 'panel-key-0123456789abcdef0123456789abcdef';
// Where the app keeps its files, and where phones (and this panel) get them: the app's core.mjs storedFiles, servedFiles.
const STORED = 'https://depo.test/';
const SERVED = 'https://uygulama.test/api/media/f/';
const WHO = '11111111-2222-3333-4444-555555555555';
const PICTURE = `${STORED}notice/${WHO}/eski.png`;
const POSTER = `${STORED}intro/${WHO}/afis.png`;
const ICON = `${STORED}shopframe/${WHO}/ikon.png`;
const STAGE = `${STORED}roombgart/${WHO}/sahne.jpg`;
const uploaded = (kind: string) => `${STORED}${kind}/${WHO}/yeni.png`;

type Row = Record<string, any>;
let rows: Record<'banner' | 'screen' | 'game' | 'roombg', Row>;
let bodies: Row[] = [];

/** The app's photoOf (team.mjs) and pictureOf (intro-screens.mjs): none, or an address in its own storage. */
function pictureOf(v: unknown, kind: string) {
  if (v === null || v === '') return null;
  const dir = `${STORED}${kind}/`;
  if (typeof v !== 'string' || !v.startsWith(dir) || !/^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/.test(v.slice(dir.length))) throw new Error('Geçersiz görsel');
  return v;
}
/** The picture's part of the app's fieldsOf: what isn't sent stays as it is. */
function pictured(prev: Row, b: Row, kind: string): Row {
  const imageUrl = b.imageUrl === undefined ? prev.imageUrl : pictureOf(b.imageUrl, kind);
  let art = b.art === undefined ? prev.art : b.art;
  if (b.imageUrl !== undefined && imageUrl) art = null;
  if (!imageUrl && !art) throw new Error('Bir görsel yükleyin');
  return { ...prev, ...b, imageUrl, art };
}
/** The app's room-bgs.mjs update: a picture only from its own storage (roombgart); what isn't sent stays. */
function roomBgSaved(prev: Row, b: Row): Row {
  const { id: _id, art, ...rest } = b;
  if (art !== undefined && art !== null) pictureOf(art, 'roombgart');
  return { ...prev, ...rest, ...(art !== undefined ? { art: art ? { url: art, w: 1080, h: 1920 } : null } : {}) };
}
/** The app's iconError (API oyunları): none, or an https address. */
function gameSaved(prev: Row, b: Row): Row {
  if (b.icon && !(URL.canParse(b.icon) && b.icon.startsWith('https://'))) throw new Error('İkon adresi geçerli bir adres değil');
  return { ...prev, ...b };
}

const fakeApp = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (req.method === 'PUT') return res.writeHead(200).end();
  // Addresses as phones get them on the way out, as they are stored on the way in (the app's filesOut, filesIn).
  const json = (status: number, data: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data).replaceAll(STORED, SERVED));
  const b = JSON.parse(Buffer.concat(chunks).toString('utf8').replaceAll(SERVED, STORED) || '{}');
  if (path === '/api/media/upload-url') return json(200, { uploadUrl: `http://${req.headers.host}/bucket/x`, headers: {}, publicUrl: uploaded(b.kind), expiresIn: 600 });
  if (req.method === 'GET') {
    if (path === '/api/admin/banners') return json(200, { banners: [rows.banner] });
    if (path === '/api/admin/intro-screens') return json(200, { screens: [rows.screen] });
    if (path === '/api/admin/room-bgs')
      return json(200, { items: [rows.roombg], storage: true, limits: { nameMin: 2, nameMax: 24, priceMax: 10_000_000, daysMax: 365, levelMax: 15, artBytes: 4 * 1024 * 1024, artWidthMin: 540, artWidthMax: 4096, artRatioMin: 1.3, artRatioMax: 2.45 } });
    if (path === '/api/admin/games')
      return json(200, { providers: [{ id: 'acme', name: 'Acme', status: 'off', money: false, walletUrl: '/w/acme', createdAt: '2026-11-01T00:00:00.000Z' }], games: [rows.game], categories: [{ id: 'diger', label: 'Diğer' }] });
    return json(404, { error: 'Bulunamadı' });
  }
  bodies.push(b);
  try {
    if (path === '/api/admin/banners') return json(200, { banner: (rows.banner = pictured(rows.banner, b, 'notice')) });
    if (path === '/api/admin/intro-screens') return json(200, { screen: (rows.screen = pictured(rows.screen, b, 'intro')) });
    if (path === '/api/admin/games/game') return json(200, { game: (rows.game = gameSaved(rows.game, b)) });
    if (path === '/api/admin/room-bgs/update') return json(200, { item: (rows.roombg = roomBgSaved(rows.roombg, b)) });
    return json(404, { error: 'Bulunamadı' });
  } catch (e) {
    return json(400, { error: (e as Error).message });
  }
});

const env = setup();
const dataDir = mkdtempSync(join(tmpdir(), 'fc-pictures-'));
const realFetch = globalThis.fetch;
let panel: ReturnType<typeof createApp>;
/** What the page's calls were answered (a refusal's sentence in `error`). */
let answers: { method: string; path: string; status: number; error?: string }[] = [];
let page: ReturnType<typeof openPage>;
let web: Record<'banners' | 'intro' | 'games' | 'roombgs', any>;

before(async () => {
  await new Promise<void>((r) => fakeApp.listen(0, '127.0.0.1', r));
  const appBase = `http://127.0.0.1:${(fakeApp.address() as AddressInfo).port}`;
  panel = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true, appLink: { url: appBase, key: KEY } });
  await new Promise<void>((r) => panel.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(panel.address() as AddressInfo).port}`;
  const login = await realFetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@test.local', password: PASSWORD }) });
  const { token } = (await login.json()) as { token: string };
  // The page's own calls (/api/…) go to this panel's server as the signed-in person; that server runs in this process
  // too, and its calls to the app (whole addresses) go on as they are.
  globalThis.fetch = (async (path: any, o: RequestInit = {}) => {
    if (typeof path !== 'string' || !path.startsWith('/')) return realFetch(path, o);
    const r = await realFetch(base + path, { ...o, headers: { ...(o.headers as Record<string, string>), authorization: `Bearer ${token}` } });
    const said: any = await r.clone().json().catch(() => null);
    answers.push({ method: o.method ?? 'GET', path, status: r.status, ...(said?.error ? { error: said.error } : {}) });
    return r;
  }) as typeof fetch;
  Object.assign(globalThis, {
    window: { addEventListener() {}, removeEventListener() {} },
    // app-gifts.js upload (Oda arka planı's picture) sends with XMLHttpRequest: here through the page's fetch.
    XMLHttpRequest: class {
      status = 0;
      responseText = '';
      upload = {};
      headers: Record<string, string> = {};
      onload = () => {};
      onerror = () => {};
      method = 'GET';
      url = '';
      open(method: string, url: string) {
        this.method = method;
        this.url = url;
      }
      setRequestHeader(k: string, v: string) {
        this.headers[k] = v;
      }
      send(body: unknown) {
        globalThis.fetch(this.url, { method: this.method, headers: this.headers, body: body as BodyInit }).then(
          async (r) => {
            this.status = r.status;
            this.responseText = await r.text();
            this.onload();
          },
          () => this.onerror(),
        );
      }
    },
    // A picked poster's size (Açılış Ekranı checks that it is tall).
    Image: class {
      naturalWidth = 1080;
      naturalHeight = 1920;
      onload = () => {};
      set src(_: string) {
        queueMicrotask(() => this.onload());
      }
    },
  });
  const load = (file: string) => import(new URL(`../web/${file}`, import.meta.url).href);
  (await load('lib.js')).App.value = { meta: { app_link: true }, can: () => true };
  web = { banners: await load('pages/app-banners.js'), intro: await load('pages/app-intro.js'), games: await load('pages/app-games.js'), roombgs: await load('pages/app-room-bgs.js') };
});
beforeEach(() => {
  const times = { startsAt: null, endsAt: null, enabled: false, state: 'draft' };
  rows = {
    banner: { id: '7', title: 'Eski başlık', subtitle: '', cta: '', link: null, imageUrl: PICTURE, art: null, showText: true, accent: 'mor', audience: 'all', ...times },
    screen: { id: '3', title: 'Eski başlık', eventFrom: null, eventTo: null, countdownTo: null, countdownLabel: '', link: null, imageUrl: POSTER, art: null, showText: true, seconds: 5, skipAfter: 0, perDay: 0, showing: false, ...times },
    game: { id: 'bulmaca', provider: 'acme', code: 'p1', name: 'Bulmaca', icon: ICON, category: 'diger', chance: false, status: 'off', sort: 0, orientation: 'portrait', minLevel: 0 },
    roombg: { id: 'rbg1', builtin: false, section: 'paid', name: 'Mor Sahne', price: 500, days: null, minLevel: null, sale: true, sort: 0, art: { url: STAGE, w: 1080, h: 1920 }, holders: 2, rooms: 1, updatedAt: null },
  };
  bodies = [];
  answers = [];
});
afterEach(() => page?.close());
after(() => {
  globalThis.fetch = realFetch;
  panel.close();
  fakeApp.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const button = (label: string) => page.find(label, (x) => x.type === 'button' && (x.props.title === label || textOf(x) === label));
/** Presses Kaydet and waits for the answer: { status, error } and what the app got. */
async function save(path: string) {
  const b = await button('Kaydet');
  if (b.props.type === 'submit') (await page.find('form', (x) => x.type === 'form')).props.onSubmit({ preventDefault() {} });
  else b.props.onClick({});
  for (const end = Date.now() + 5000; Date.now() < end; await new Promise((r) => setTimeout(r, 5))) {
    const a = answers.find((x) => x.method === 'POST' && x.path === path);
    if (a) return { answer: [a.status, a.error], body: bodies.at(-1)! };
  }
  throw new Error(`kaydedilmedi: ${path}`);
}
const OK = [200, undefined];

for (const kind of [
  { name: 'Banner Yönetimi', key: 'banner', path: '/api/app/banners', open: () => web.banners.AppBanners, upload: 'notice', was: PICTURE, ready: 'Ajans Başvurusu', art: 'ajans-basvurusu' },
  { name: 'Açılış Ekranı', key: 'screen', path: '/api/app/intro-screens', open: () => web.intro.AppIntro, upload: 'intro', was: POSTER, ready: 'Sahne (yazısız)', art: 'sahne' },
] as const) {
  const edit = async () => {
    page = openPage(kind.open());
    (await button('Düzenle')).props.onClick({});
    // The picture in use is drawn from this panel's server.
    const shown = within(await button('Yüklenmiş görsel')).find((x) => x.type === 'img');
    assert.equal(shown?.props.src, `/api/app/media/f/${kind.was.slice(STORED.length)}`);
  };

  test(`${kind.name}: yüklenmiş görseli olan kaydın başlığı değişir, görseli kalır`, async () => {
    await edit();
    (await page.find('başlık', (x) => x.type === 'input' && x.props.value === 'Eski başlık')).props.onInput({ target: { value: 'Yeni başlık' } });
    const r = await save(kind.path);
    assert.deepEqual(r.answer, OK);
    assert.deepEqual([rows[kind.key].title, rows[kind.key].imageUrl, rows[kind.key].art], ['Yeni başlık', kind.was, null]);
    assert.ok(!('imageUrl' in r.body) && !('art' in r.body), 'değişmeyen görsel gönderilmez');
  });

  test(`${kind.name}: düzenleme penceresinden yayına alınır, görseli kalır`, async () => {
    await edit();
    const field = await page.find('Yayında', (x) => x.type === 'div' && x.props.class === 'field' && textOf(x).startsWith('Yayında'));
    within(field).find((x) => x.type === 'input')!.props.onChange({ target: { checked: true } });
    assert.deepEqual((await save(kind.path)).answer, OK);
    assert.deepEqual([rows[kind.key].enabled, rows[kind.key].imageUrl], [true, kind.was]);
  });

  test(`${kind.name}: yeni yüklenen görsel uygulamanın adresiyle gider`, async () => {
    await edit();
    const file = new File([Buffer.alloc(500, 1)], 'yeni.png', { type: 'image/png' });
    await (await page.find('dosya', (x) => x.type === 'input' && x.props.type === 'file')).props.onChange({ target: { files: [file] } });
    const r = await save(kind.path);
    assert.deepEqual(r.answer, OK);
    assert.equal(r.body.imageUrl, uploaded(kind.upload));
    assert.deepEqual([rows[kind.key].imageUrl, rows[kind.key].art], [uploaded(kind.upload), null]);
  });

  test(`${kind.name}: hazır görsel seçilince yüklenmiş olan kalkar`, async () => {
    await edit();
    (await button(kind.ready)).props.onClick({});
    assert.deepEqual((await save(kind.path)).answer, OK);
    assert.deepEqual([rows[kind.key].imageUrl, rows[kind.key].art], [null, kind.art]);
  });
}

/** API oyunları's form, opened on the game there is: its icon field. */
async function editGame() {
  page = openPage(web.games.AppGames);
  const row = await page.find('oyun', (x) => x.type === 'li' && x.props.class === 'gtree-row' && textOf(x).includes('Bulmaca'));
  within(row).find((x) => x.type === 'button')!.props.onClick({});
  return page.find('ikon alanı', (x) => x.type === 'input' && x.props.id === 'f_icon');
}

test('API oyunları: ikonu uygulamanın bir dosyası olan oyunun adı değişir, ikonu kalır', async () => {
  await editGame();
  (await page.find('ad', (x) => x.type === 'input' && x.props.id === 'f_name')).props.onInput({ target: { value: 'Kelime' } });
  const r = await save('/api/app/games/game');
  assert.deepEqual(r.answer, OK);
  assert.deepEqual([rows.game.name, rows.game.icon], ['Kelime', ICON]);
  assert.ok(!('icon' in r.body), 'değişmeyen ikon gönderilmez');
});

test('API oyunları: yazılan ikon gider, silinen ikon kalkar', async () => {
  (await editGame()).props.onInput({ target: { value: ' https://site.test/ikon.png ' } });
  assert.deepEqual((await save('/api/app/games/game')).answer, OK);
  assert.equal(rows.game.icon, 'https://site.test/ikon.png');
  page.close();
  answers = [];
  (await editGame()).props.onInput({ target: { value: '' } });
  assert.deepEqual((await save('/api/app/games/game')).answer, OK);
  assert.equal(rows.game.icon, null);
});

/** Mağaza › Oda arka planı's form, opened on the background there is. */
async function editRoomBg() {
  page = openPage(() => web.roombgs.RoomBgs({ editing: true }));
  (await button('Düzenle')).props.onClick({});
  return page.find('ad', (x) => x.type === 'input' && x.props.value === 'Mor Sahne');
}

test('Oda arka planı: adı değişir, resmi ve süresizliği kalır; değişmeyen gönderilmez', async () => {
  (await editRoomBg()).props.onInput({ target: { type: 'text', value: 'Mor Gece' } });
  const r = await save('/api/app/room-bgs/update');
  assert.deepEqual(r.answer, OK);
  assert.deepEqual(r.body, { id: 'rbg1', name: 'Mor Gece' });
  assert.deepEqual([rows.roombg.name, rows.roombg.art.url, rows.roombg.days], ['Mor Gece', STAGE, null]);
});

test('Oda arka planı: yeni resim roombgart olarak yüklenip uygulamanın adresiyle gider', async () => {
  await editRoomBg();
  const file = new File([Buffer.alloc(500, 1)], 'yeni.jpg', { type: 'image/jpeg' });
  await (await page.find('dosya', (x) => x.type === 'input' && x.props.type === 'file')).props.onChange({ target: { files: [file] } });
  const r = await save('/api/app/room-bgs/update');
  assert.deepEqual(r.answer, OK);
  assert.equal(r.body.art, uploaded('roombgart'));
  assert.equal(rows.roombg.art.url, uploaded('roombgart'));
});

test('uygulama gönderilmeyen görseli olduğu gibi bırakır (uygulamanın deposu yanındaysa)', (t) => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const api = join(process.env.FC_APP_REPO ?? resolve(root, '..', 'cix'), 'server', 'api');
  const files = ['banners.mjs', 'intro-screens.mjs', 'game-providers.mjs'].map((f) => join(api, f));
  const missing = files.find((f) => !existsSync(f));
  if (missing) return t.skip(`uygulamanın deposu yok ya da eski: ${missing}`);
  const [banners, intro, games] = files.map((f) => readFileSync(f, 'utf8'));
  for (const code of [banners, intro]) {
    assert.match(code, /const has = \(k\) => b\[k\] !== undefined;/);
    assert.match(code, /let imageUrl = prev\?\.image_url \?\? null;\s+if \(has\('imageUrl'\)\) \{/);
    assert.match(code, /let art = prev\?\.art \?\? null;\s+if \(has\('art'\)\) \{/);
  }
  assert.match(games, /const field = \(b, key, before, col, fn, d\) => \(b\[key\] === undefined \? \(before \? before\[col\] : d\)/);
  assert.match(games, /icon: field\(b, 'icon', before, 'icon'/);
});
