// Uygulama › Dans Pisti (web/pages/app-dance.js): its form rules (web/dance-track.js, no browser) and the page's wiring
// (routes, permission, menu, warnings). The app's dance.mjs checks every save again; what the page lets through it takes.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { APP_ROUTES } from '../server/app-admin.ts';
import { PERMISSIONS } from '../server/context.ts';

const d: any = await import(new URL('../web/dance-track.js', import.meta.url).href);

const URL_AT = 'https://uygulama.test/api/media/f/dancemusic/6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f/sarki.mp3';
const own = { id: '1', title: 'Gece Işıkları', artist: 'Similar Club', seconds: 120, bpm: 128, beatMs: 0, url: 'https://uygulama.test/api/fx/d/gece-isiklari.mp3?v=01', size: 1_680_741, enabled: true, own: true };
const added = { id: '7', title: 'Bizim Şarkı', artist: '', seconds: 96, bpm: 100.5, beatMs: 250, url: URL_AT, size: 900_000, enabled: false, own: false };
const file = { size: 3_000_000, length: 120.04 };
const typed = (extra = {}) => ({ ...d.trackForm(null), title: ' Yeni Parça ', bpm: '128', seconds: '120', rights: true, note: 'Besteciyle sözleşme', ...extra });

test('sınırlar: uygulamanınkiler; gönderilmeyen ya da bozuk olan bilinen değerde kalır', () => {
  assert.deepEqual(d.limitsOf(null), d.LIMITS);
  assert.deepEqual(d.limitsOf({ bpmMin: 100, bpmMax: 'x', tracks: -1, baska: 5 }), { ...d.LIMITS, bpmMin: 100 });
});

test('dosya: türü önce uzantıdan; ses olmayan, boş ve 20 MB’tan büyük yüklenmez', () => {
  for (const [name, type, want] of [
    ['a.mp3', '', 'audio/mpeg'],
    ['A.MP3', 'audio/x-mpeg', 'audio/mpeg'],
    ['a.m4a', 'audio/x-m4a', 'audio/mp4'],
    ['a.aac', 'audio/vnd.dlna.adts', 'audio/aac'],
    ['a.ogg', 'video/ogg', 'audio/ogg'],
    ['a.flac', 'audio/x-flac', 'audio/flac'],
    ['a.wav', 'audio/wav', 'audio/wav'],
    ['uzantisiz', 'audio/mpeg', 'audio/mpeg'],
    ['a.mp4', 'video/mp4', null],
    ['a.wma', 'audio/x-ms-wma', null],
    ['a.png', 'image/png', null],
  ] as const)
    assert.equal(d.audioType({ name, type }), want, name);
  assert.equal(d.audioType(null), null);
  assert.equal(d.fileProblem({ name: 'a.mp3', type: '', size: 20 * 1024 * 1024 }), null);
  assert.equal(d.fileProblem({ name: 'a.mp3', type: '', size: 22 * 1024 * 1024 }), 'Dosya en fazla 20 MB olabilir (bu 22 MB)');
  assert.match(d.fileProblem({ name: 'a.mp3', type: '', size: 0 }), /boş/);
  assert.match(d.fileProblem({ name: 'a.txt', type: 'text/plain', size: 10 }), /ses dosyası olmalı/);
  // The room's clock counts whole seconds: an MP3's few hundredths over or under don't count.
  assert.deepEqual([119.9, 120, 120.04, 120.8, 0, NaN, Infinity].map(d.wholeSeconds), [120, 120, 120, 120, null, null, null]);
});

test('BPM yazımı: 128, 128,5 ya da 128.50; başka bir şey değil', () => {
  assert.deepEqual(['128', ' 128,5 ', '128.50', '90'].map(d.bpmOf), [128, 128.5, 128.5, 90]);
  for (const t of ['', '128 bpm', '12e1', '-120', '128,555', null, undefined]) assert.equal(d.bpmOf(t), undefined, String(t));
  assert.equal(d.bpmText(100.5), '100,5');
  assert.equal(d.bpmOf(d.bpmText(128.25)), 128.25, 'formun yazdığı geri okunur');
  assert.equal(d.mmss(120), '2:00');
  assert.equal(d.mmss(96), '1:36');
  assert.equal(d.mmss(119.7), '2:00');
});

test('yeni şarkı: gövdesi uygulamanın okuduğu gibi; eksik ya da yanlış olan kaydetmeden söylenir', () => {
  assert.deepEqual(d.trackBody(typed({ artist: ' Ali ', beatMs: '250', enabled: true }), { file, url: URL_AT }), {
    body: { title: 'Yeni Parça', artist: 'Ali', url: URL_AT, seconds: 120, size: 3_000_000, bpm: 128, beatMs: 250, enabled: true, note: 'Besteciyle sözleşme' },
  });
  assert.equal(d.trackForm(null).enabled, false, 'yeni şarkı kapalı başlar');
  assert.equal(d.trackBody(typed({ beatMs: '' }), { file }).body.beatMs, 0);
  for (const [extra, re] of [
    [{ title: '  ' }, /adını yazın/],
    [{ title: 'x'.repeat(81) }, /en çok 80/],
    [{ artist: 'x'.repeat(81) }, /Sanatçı adı/],
    [{ bpm: '' }, /BPM’i sayı/],
    [{ bpm: '89,9' }, /90 ile 180/],
    [{ bpm: '180,5' }, /90 ile 180/],
    [{ beatMs: '-1' }, /İlk vuruş/],
    [{ beatMs: '1,5' }, /İlk vuruş/],
    [{ beatMs: '10001' }, /İlk vuruş/],
    [{ seconds: '19' }, /20 saniye ile 20 dakika/],
    [{ seconds: '' }, /Süre/],
    [{ seconds: '121' }, /Dosya 120 saniye/],
    [{ rights: false }, /hak kutusunu/],
    [{ note: ' ' }, /Hakkın nereden/],
    [{ note: 'x'.repeat(201) }, /Hakkın nereden/],
  ] as const)
    assert.match(d.trackBody(typed(extra), { file }).error ?? '', re, JSON.stringify(extra));
  assert.match(d.trackBody(typed(), {}).error, /dosyasını seçin/);
  // A length this browser couldn't read is typed; a song may end earlier than its file.
  assert.equal(d.trackBody(typed({ seconds: '600' }), { file: { size: 5, length: null } }).body.seconds, 600);
  assert.equal(d.trackBody(typed({ seconds: '90' }), { file }).body.seconds, 90);
});

test('düzenleme: dosya aynı kalınca adresi ve boyutu aynen gider, hak sorulmaz; yeni dosyada sorulur; uygulamayla gelende yalnız ad, sanatçı, açıklık', () => {
  const f = d.trackForm(added);
  assert.deepEqual([f.bpm, f.beatMs, f.seconds, f.enabled], ['100,5', '250', '96', false]);
  assert.deepEqual(d.trackBody({ ...f, title: 'Yeni Ad', enabled: true }, { t: added }), {
    body: { id: '7', title: 'Yeni Ad', artist: '', url: URL_AT, seconds: 96, size: 900_000, bpm: 100.5, beatMs: 250, enabled: true },
  });
  assert.match(d.trackBody(f, { t: added, file }).error, /hak kutusunu/);
  const next = 'https://uygulama.test/api/media/f/dancemusic/u/yeni.mp3';
  const swapped = d.trackBody({ ...f, seconds: '120', rights: true, note: 'Yeni kayıt, aynı sözleşme' }, { t: added, file, url: next }).body;
  assert.deepEqual([swapped.url, swapped.size, swapped.seconds, swapped.note], [next, 3_000_000, 120, 'Yeni kayıt, aynı sözleşme']);
  assert.deepEqual(d.trackBody({ ...d.trackForm(own), title: 'Gece', bpm: 'bozuk', enabled: false }, { t: own }), { body: { id: '1', title: 'Gece', artist: 'Similar Club', enabled: false } });
  // The list's switch: everything else as it is.
  assert.deepEqual(d.switchBody(own, false), { id: '1', title: 'Gece Işıkları', artist: 'Similar Club', enabled: false });
  assert.deepEqual(d.switchBody(added, true), { id: '7', title: 'Bizim Şarkı', artist: '', url: URL_AT, seconds: 96, size: 900_000, bpm: 100.5, beatMs: 250, enabled: true });
});

test('başa dönüş: uygulamanın şarkıları 16 vuruşluk turlara tam bölünür; bölünmeyen söylenir, yakın süre önerilir', () => {
  // The app's six (its dance.mjs READY).
  for (const [seconds, bpm] of [[120, 128], [96, 100], [112, 120], [120, 112], [96, 140], [128, 105]]) assert.equal(d.roundNote(seconds, bpm), null, `${seconds} sn ${bpm} BPM`);
  assert.equal(d.evenSeconds(123, 120), 120);
  assert.match(d.roundNote(123, 120), /Süreye 120 yazarsanız/);
  assert.match(d.roundNote(100, 128.5), /küçük bir atlama/);
  assert.doesNotMatch(d.roundNote(100, 128.5), /yazarsanız/);
  for (const [s, b] of [[NaN, 120], [0, 120], [100, undefined], [100, 12]]) assert.equal(d.roundNote(s, b), null);
});

test('uyarılar: hak ve BPM açık yazılır', () => {
  assert.match(d.RIGHTS_TEXT, /herkese açık çalma hakkı yazılı olarak şirkette/);
  assert.match(d.RIGHTS_TEXT, /Ünlü şarkılar/);
  assert.match(d.bpmWarning(d.LIMITS), /BPM tam doğru olmalı \(90–180\)/);
  assert.match(d.offQuestion(added), /hemen durur/);
  assert.match(d.removeText(added), /Geri alınamaz/);
  for (const [status, missing] of [[403, true], [404, true], [502, false], [500, false]] as const) assert.equal(d.danceMissing({ status }), missing);
});

test('sayfa: yetkisi, uygulama uçları, menüsü, yüklemesi; kaldırma nedeniyle, kapatma sorarak', () => {
  assert.ok(PERMISSIONS['app.dance']);
  const routes = APP_ROUTES.filter(([, p]) => p === '/api/admin/dance' || p.startsWith('/api/admin/dance/'));
  assert.deepEqual(routes, [
    ['GET', '/api/admin/dance', 'app.dance'],
    ['POST', '/api/admin/dance/track', 'app.dance'],
    ['POST', '/api/admin/dance/track/remove', 'app.dance'],
  ]);
  const at = (p: string) => readFileSync(new URL(`../web/${p}`, import.meta.url), 'utf8');
  assert.match(at('app.js'), /\['app-dance', 'Dans Pisti', 'app\.dance', AppDance,/);
  const page = at('pages/app-dance.js');
  for (const p of ["'/api/app/dance'", "'/api/app/dance/track'", "'/api/app/dance/track/remove'", "upload('dancemusic'", 'RIGHTS_TEXT', 'RIGHTS_BOX', 'bpmWarning(L)', 'confirm(offQuestion(t))', 'note.length < NOTE_MIN', '!t.own && html`<${Button} kind="danger"', 'src=${t.play}']) assert.ok(page.includes(p), p);
  // A song is played from this server only (the page's CSP: media-src 'self' blob:), never from the app's address.
  assert.doesNotMatch(page, /src=\$\{t\.url\}/);
  assert.match(at('pages/app-gifts.js'), /kind === 'dancemusic'\) return audioType\(file\)/);
});

test('sınırlar, ses türleri ve şarkı adı uygulamanınkiyle aynı (uygulamanın deposu yanındaysa)', (t) => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const api = join(process.env.FC_APP_REPO ?? resolve(root, '..', 'cix'), 'server', 'api');
  if (!existsSync(join(api, 'dance.mjs'))) return t.skip('uygulamanın deposunda Dans Pisti yok');
  const read = (f: string) => readFileSync(join(api, f), 'utf8');
  const limits = /limits: \{ bpmMin: BPM_MIN, bpmMax: BPM_MAX, (secondsMin.*?), tracks: TRACKS_MAX, loopBeats: LOOP_BEATS, loopBpm: LOOP_BPM \}/.exec(read('dance.mjs'))?.[1];
  assert.equal(limits, 'secondsMin: 20, secondsMax: 1200, bytes: 20 * 1024 * 1024');
  const n = (f: string, k: string) => Number(new RegExp(`const ${k} = (\\d+);`).exec(read(f))?.[1]);
  assert.deepEqual(
    [n('dance-rules.mjs', 'BPM_MIN'), n('dance-rules.mjs', 'BPM_MAX'), n('dance-rules.mjs', 'LOOP_BEATS'), n('dance-rules.mjs', 'LOOP_BPM'), n('dance.mjs', 'TRACKS_MAX')],
    [d.LIMITS.bpmMin, d.LIMITS.bpmMax, d.LIMITS.loopBeats, d.LIMITS.loopBpm, d.LIMITS.tracks],
  );
  assert.ok(read('dance.mjs').includes("text(b.title, 1, 80, 'Parça adı')"));
  const media = read('media.mjs');
  const types = [...(/const AUDIO = \{([^}]*)\}/.exec(media)?.[1] ?? '').matchAll(/'(audio\/[a-z0-9-]+)'/g)].map((m) => m[1]);
  for (const ending of ['mp3', 'm4a', 'aac', 'ogg', 'flac', 'wav']) assert.ok(types.includes(d.audioType({ name: `a.${ending}` })), ending);
  assert.ok(types.every((x) => d.audioType({ name: 'a', type: x }) === x));
  assert.match(media, /dancemusic: \{ types: Object\.keys\(AUDIO\), max: 20 \* 1024 \* 1024, admin: true \}/);
});
