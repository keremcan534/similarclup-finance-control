// Uygulama › Dans Pisti (web/pages/app-dance.js)'s rules, apart from the page so the panel's tests read them: no browser.
// The app's dance.mjs keeps the ready-made songs and checks every save itself; the page checks the same first, in the
// same words, so a save it lets through isn't refused there for a reason it could have said. A song that came with the
// app's server (`own`) keeps its file and its numbers: only its name, artist and switch are sent.

/** The app's limits when it answers none (its dance.mjs, GET /api/admin/dance → limits). */
export const LIMITS = Object.freeze({ bpmMin: 90, bpmMax: 180, secondsMin: 20, secondsMax: 1200, bytes: 20 * 1024 * 1024, tracks: 100, loopBeats: 16, loopBpm: 120 });
/** The app's limits, each number it didn't send (or sent broken) as above. */
export const limitsOf = (x) => Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, Number.isFinite(x?.[k]) && x[k] > 0 ? x[k] : v]));
/** Phones read a first beat later than this as 0 (the app's dance-core.ts beatMsOf), though its server takes up to 60 s. */
export const BEAT_MAX = 10_000;
export const NAME_MAX = 80;
export const NOTE_MIN = 3;
export const NOTE_MAX = 200;

/** Whether the app's server has no Dans Pisti yet: one from before it answers its route with 403 (not in its PANEL_ROUTES) or 404. */
export const danceMissing = (e) => e?.status === 404 || e?.status === 403;

// --- The file -----------------------------------------------------------------------------------------------------
const BY_ENDING = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav' };
/** The audio types the app stores (its media.mjs AUDIO). */
const TYPES = ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/ogg', 'audio/flac', 'audio/wav', 'audio/x-wav'];
export const ACCEPT = '.mp3,.m4a,.aac,.ogg,.flac,.wav,audio/*';
/** What a picked song is uploaded as, by its ending first (browsers name audio types each in their own way); null: the app won't take it. */
export function audioType(file) {
  const ending = (/\.([A-Za-z0-9]{1,8})$/.exec(file?.name ?? '')?.[1] ?? '').toLowerCase();
  const type = String(file?.type ?? '').toLowerCase();
  return BY_ENDING[ending] ?? (TYPES.includes(type) ? type : null);
}
const megabytes = (n) => Math.floor(n / 1024 / 1024).toLocaleString('tr-TR');
/** Why a picked file can't be uploaded, or null. */
export function fileProblem(file, L = LIMITS) {
  if (!audioType(file)) return 'Dosya ses dosyası olmalı: MP3, M4A, AAC, OGG, FLAC ya da WAV';
  if (!(file.size > 0)) return 'Dosya boş';
  if (file.size > L.bytes) return `Dosya en fazla ${megabytes(L.bytes)} MB olabilir (bu ${(file.size / 1024 / 1024).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB)`;
  return null;
}
/** The whole seconds to save for a file `length` seconds long: the room's clock counts seconds. A song that ends a hair under one counts as it. */
export const wholeSeconds = (length) => (Number.isFinite(length) && length > 0 ? Math.floor(length + 0.15) : null);

// --- The form -----------------------------------------------------------------------------------------------------
/** "1:52" */
export const mmss = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
/** "128,5" */
export const bpmText = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2, useGrouping: false }) : '');
/** A tempo as typed ("128", "128,5", "128.50"), else undefined. */
export function bpmOf(text) {
  const t = String(text ?? '').trim();
  return /^\d{1,3}(?:[.,]\d{1,2})?$/.test(t) ? Number(t.replace(',', '.')) : undefined;
}
const wholeOf = (text) => (/^\d{1,6}$/.test(String(text ?? '').trim()) ? Number(String(text).trim()) : undefined);

/** The editor's fields from a song (none: a new one, off until it was listened to). */
export const trackForm = (t) => ({
  title: t?.title ?? '',
  artist: t?.artist ?? '',
  bpm: t ? bpmText(t.bpm) : '',
  beatMs: String(t?.beatMs ?? 0),
  seconds: t ? String(t.seconds) : '',
  enabled: t ? t.enabled === true : false,
  rights: false,
  note: '',
});

/**
 * What a save sends: { body }, or { error } in plain words. `t`: the song edited (none: a new one); `file`: the file
 * picked now ({ size, length? }), its address comes with `url` (the upload's, else the song's own). A new recording
 * needs the rights box and where the right comes from: that is written into this panel's audit log with the save (`note`;
 * the app ignores the field).
 */
export function trackBody(f, { t = null, file = null, url = null, L = LIMITS } = {}) {
  const title = String(f.title ?? '').trim();
  const artist = String(f.artist ?? '').trim();
  if (!title || title.length > NAME_MAX) return { error: `Şarkının adını yazın (en çok ${NAME_MAX} harf)` };
  if (artist.length > NAME_MAX) return { error: `Sanatçı adı en çok ${NAME_MAX} harf olabilir` };
  const name = { ...(t ? { id: t.id } : {}), title, artist };
  const enabled = f.enabled === true;
  if (t?.own) return { body: { ...name, enabled } };
  if (!t && !file) return { error: 'Şarkının dosyasını seçin' };
  const bpm = bpmOf(f.bpm);
  if (bpm === undefined) return { error: 'BPM’i sayı olarak yazın (ör. 128 ya da 128,5)' };
  if (bpm < L.bpmMin || bpm > L.bpmMax) return { error: `BPM ${L.bpmMin} ile ${L.bpmMax} arası olmalı` };
  const beatMs = wholeOf(f.beatMs === '' ? '0' : f.beatMs);
  if (beatMs === undefined || beatMs > BEAT_MAX) return { error: `İlk vuruş 0 ile ${BEAT_MAX.toLocaleString('tr-TR')} milisaniye arası bir tam sayı olmalı` };
  const seconds = wholeOf(f.seconds);
  if (seconds === undefined || seconds < L.secondsMin || seconds > L.secondsMax) return { error: `Süre ${L.secondsMin} saniye ile ${Math.floor(L.secondsMax / 60)} dakika arası olmalı` };
  if (file?.length && seconds > wholeSeconds(file.length)) return { error: `Dosya ${wholeSeconds(file.length)} saniye; süre bundan uzun olamaz` };
  const note = String(f.note ?? '').trim();
  if (file) {
    if (f.rights !== true) return { error: 'Hakkı şirkette olmayan şarkı eklenemez: hak kutusunu işaretleyin' };
    if (note.length < NOTE_MIN || note.length > NOTE_MAX) return { error: `Hakkın nereden geldiğini yazın (${NOTE_MIN}–${NOTE_MAX} harf)` };
  }
  return { body: { ...name, url: url ?? t?.url ?? null, seconds, size: file?.size ?? t?.size, bpm, beatMs, enabled, ...(file ? { note } : {}) } };
}

/** A song switched on or off, everything else as it is. */
export const switchBody = (t, enabled) =>
  t.own ? { id: t.id, title: t.title, artist: t.artist ?? '', enabled } : { id: t.id, title: t.title, artist: t.artist ?? '', url: t.url, seconds: t.seconds, size: t.size, bpm: t.bpm, beatMs: t.beatMs, enabled };

// --- Round and round ------------------------------------------------------------------------------------------------
const roundsOf = (seconds, bpm, L) => (seconds * bpm) / 60 / L.loopBeats;
const even = (rounds) => Math.abs(rounds - Math.round(rounds)) < 0.005 && Math.round(rounds) > 0;
/** The longest length (whole seconds, at most `seconds`) that is a whole number of the dance's 16-beat rounds, or null. */
export function evenSeconds(seconds, bpm, L = LIMITS) {
  for (let s = Math.floor(seconds); s >= L.secondsMin; s--) if (even(roundsOf(s, bpm, L))) return s;
  return null;
}
/** A song plays round and round: what to know when it doesn't end at the end of a dance round (null: it does, or not known yet). */
export function roundNote(seconds, bpm, L = LIMITS) {
  if (!(seconds >= L.secondsMin) || !(bpm >= L.bpmMin) || even(roundsOf(seconds, bpm, L))) return null;
  const s = evenSeconds(seconds, bpm, L);
  const tip = s !== null && seconds - s <= 30 ? ` Süreye ${s} yazarsanız şarkı ${s}. saniyede başa döner ve atlama olmaz.` : '';
  return `Şarkı başa dönerken dans küçük bir atlama yapar (süre, ${L.loopBeats} vuruşluk turlara tam bölünmüyor). Kaydetmeye engel değil.${tip}`;
}

// --- The warnings -------------------------------------------------------------------------------------------------
export const RIGHTS_TITLE = 'Yalnız hakkı şirkette olan şarkılar.';
export const RIGHTS_TEXT =
  'Şarkı odalarda herkese çalınır. Bunun için her şarkının herkese açık çalma hakkı yazılı olarak şirkette olmalı. ' +
  'Şarkıyı satın almak ya da Spotify’dan, YouTube’dan indirmek bu hakkı vermez. ' +
  'Ünlü şarkılar, TikTok’ta duyulan şarkılar ve bunların başkasının söylediği ya da değiştirilmiş halleri eklenemez.';
export const bpmWarning = (L = LIMITS) =>
  `BPM tam doğru olmalı (${L.bpmMin}–${L.bpmMax}). Karakterler her adımı bu sayıya göre atar; yanlışsa dans müzikten kayar. Tahmin etmeyin, şarkıyı yapanın verdiği sayıyı yazın.`;
export const RIGHTS_BOX = 'Bu şarkının herkese açık çalma hakkı yazılı olarak şirkette.';
/** What switching a song off does, asked first. */
export const offQuestion = (t) => `“${t.title}” kapatılsın mı? Şu an çaldığı odalarda hemen durur ve Dans Pisti orada kapanır. İstediğiniz zaman yeniden açabilirsiniz.`;
export const removeText = (t) => `“${t.title}” listeden kalkar ve dosyası silinir. Çaldığı odalarda hemen durur. Geri alınamaz; yalnız bir süre gizlemek için “Kapat” yeter.`;
