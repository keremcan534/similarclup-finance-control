// Uygulama › Aileler (web/pages/app-families.js)'s words and rules, apart from the page so the panel's tests read them.
// The app's family-admin.mjs (Aile Faz 1) answers the list, the overview and a family's detail (members, history, a
// handover waiting for an answer); staff change a family's status, rewrite or clear what it wrote, take its cover off,
// or name its leader. The checks here are the app's (its STATUSES, EDITABLE and text()), so a change the page lets
// through isn't refused there for a reason the page could have said, and the body sent is what the app reads.
// Aile Faz 2: the family's chat as staff read it (deleted lines too) and a line deleted with a reason.
// People are shown by their 12-digit ID, never by the account's internal id.

/** The five ranks, highest first (the app's family-rules.mjs FAMILY_RANKS). */
export const RANKS = [
  ['reis', 'Aile Reisi'],
  ['yardimci', 'Reis Yardımcısı'],
  ['yonetici', 'Aile Yöneticisi'],
  ['kidemli', 'Kıdemli Üye'],
  ['uye', 'Aile Üyesi'],
];
export const rankText = (r) => RANKS.find(([k]) => k === r)?.[1] ?? r ?? '—';

/** [status, name, badge tone, what it means] (the app's family-admin.mjs STATUSES). */
export const STATUSES = [
  ['active', 'Açık', 'ok', 'Aile her zamanki gibi: listelerde görünür, üye alır.'],
  ['restricted', 'Kısıtlı', 'warn', 'Listelerde görünmez, yeni üye alamaz.'],
  ['suspended', 'Askıda', 'bad', 'Listelerde görünmez, yeni üye alamaz; sohbet ve değişiklikler kapalı.'],
];
export const statusOf = (s) => STATUSES.find(([k]) => k === s) ?? [s, s ?? '—', '', ''];
export const statusText = (s) => statusOf(s)[1];

/** Who may come in (the app's family-rules.mjs JOIN_MODES). */
export const ACCESS = { open: 'Herkese açık', approve: 'Başvuruyla', invite: 'Yalnız davetle', closed: 'Geçici kapalı' };
export const accessText = (a) => ACCESS[a] ?? a ?? '—';

/** Who sees a history row in the app: [name, badge tone]. */
export const SCOPES = { social: ['Üyeler görür', 'info'], manage: ['Yöneticiler görür', 'warn'], staff: ['Yalnız yönetim', ''] };
export const scopeOf = (s) => SCOPES[s] ?? [s ?? '—', ''];

/** The history's kinds in plain words; an unknown kind shows as it is. */
export const LOG_KINDS = {
  joined: 'katıldı',
  left: 'ayrıldı',
  removed: 'çıkarıldı',
  kicked: 'çıkarıldı (gerekçeli)',
  rank: 'rütbe değişti',
  leader: 'reis değişti',
  leader_acting: 'vekil reis (hesap silindi)',
  transfer_offered: 'devir teklifi',
  transfer_declined: 'devir reddedildi',
  transfer_cancelled: 'devir geri alındı',
  disband_started: 'dağıtma başladı',
  disband_cancelled: 'dağıtmadan vazgeçildi',
  closed: 'aile kapandı',
  profile: 'profil değişti',
  status: 'durum değişti',
  staff_edit: 'yönetim düzeltti',
  created: 'kuruldu',
  link: 'davet bağlantısı',
  request_declined: 'başvuru reddedildi',
  // The chat (Aile Faz 2): a manager's delete and mute in the app, a delete by staff here.
  chat_deleted: 'sohbetten mesaj silindi',
  staff_chat_deleted: 'yönetim sohbetten sildi',
  muted: 'sohbette susturuldu',
  unmuted: 'susturma kalktı',
  // A member's room linked to the family or taken out of it (the app's family-rooms.mjs).
  room_linked: 'oda bağlandı',
  room_unlinked: 'oda çıkarıldı',
};
/** How a room is linked (the app's family-rooms.mjs KIND_NAME), as the history's sentence says it. */
const ROOM_AS = { genel: 'aile odası', uyeler: 'yalnız üyelere açık oda', etkinlik: 'etkinlik odası' };
/** "“Gece Sohbeti” odasını" / "bir odayı" (older rows have no title); never the room's internal id. */
const roomName = (title) => (title ? `“${title}” odasını` : 'bir odayı');
export const kindText = (k) => LOG_KINDS[k] ?? k;

/** A family's fields as the history and the edit form name them. */
export const FIELDS = {
  name: 'ad',
  tag: 'etiket',
  slogan: 'slogan',
  description: 'açıklama',
  announcement: 'duyuru',
  cover: 'kapak',
  category: 'kategori',
  language: 'dil',
  country: 'ülke',
  interests: 'ilgi alanları',
  emblem: 'arma',
  color: 'renk',
  theme: 'tema',
  join_mode: 'katılım',
  join_min_level: 'en düşük seviye',
  join_min_days: 'hesap yaşı',
  join_language: 'katılma dili',
  join_country: 'katılma ülkesi',
};
const JOINED_VIA = { join: 'kendisi katıldı', request: 'başvurusu kabul edildi', invite: 'davetle', link: 'davet bağlantısıyla', found: 'aileyi kurdu', staff: 'yönetim kurdu' };
const CLOSED = { disbanded: 'reis dağıttı', empty: 'üyesi kalmadı' };
export const closedText = (r) => CLOSED[r] ?? r ?? '';

/** The emblem's and the shield color's names (the app's family-rules.mjs FAMILY_EMBLEMS, FAMILY_COLORS). */
export const EMBLEMS = { cadir: 'Çadır', tac: 'Taç', kupa: 'Kupa', kilic: 'Kılıç', kalp: 'Kalp', mikrofon: 'Mikrofon', sohbet: 'Sohbet', simsek: 'Şimşek', elmas: 'Elmas', hediye: 'Hediye', grup: 'Grup', yildiz: 'Yıldız' };
export const COLORS = { turkuaz: 'Turkuaz', pembe: 'Pembe', mavi: 'Mavi', turuncu: 'Turuncu', yesil: 'Yeşil', altin: 'Altın', kirmizi: 'Kırmızı', gece: 'Gece' };

/**
 * "29.11.2026 17:05" from an ISO time, in Türkiye's time (UTC+3, the app's own): the status form's end time is typed
 * in the browser's clock, so the page and the form show the same hour.
 */
export function when(v) {
  if (!v) return '—';
  const t = Date.parse(v);
  const s = Number.isFinite(t) ? new Date(t + 3 * 3_600_000).toISOString() : String(v);
  return `${s.slice(0, 10).split('-').reverse().join('.')} ${s.slice(11, 16)}`;
}
/** Whole days since an ISO time; null for none. */
export const daysSince = (iso, now = Date.now()) => (iso ? Math.floor((now - Date.parse(iso)) / 864e5) : null);
/** "az önce", "5 saat önce", "3 gün önce"; "—" for never. */
export function agoText(iso, now = Date.now()) {
  if (!iso) return '—';
  const h = Math.floor((now - Date.parse(iso)) / 3_600_000);
  if (h < 1) return 'az önce';
  if (h < 24) return `${h} saat önce`;
  return `${Math.floor(h / 24)} gün önce`;
}
/** A person as staff see them: name and 12-digit ID. */
export const personText = (p) => (p ? `${p.name ?? '—'}${p.no ? ` (ID ${p.no})` : ''}` : '—');

/** The family's own conditions for joining, in plain words. */
export function conditionsText(c) {
  const parts = [
    c?.minLevel ? `en az Lv.${c.minLevel}` : '',
    c?.minDays ? `hesap en az ${c.minDays} günlük` : '',
    c?.language ? `dil: ${c.language}` : '',
    c?.country ? `ülke: ${c.country}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'koşul yok';
}

/** The leader unseen this many days is a problem (the app's list: issue=1). */
export const UNSEEN_DAYS = 15;

/** A family row's warnings: [{ key, label, tone, title }] (leader issue, a disband under way, the leader long unseen). */
export function warnings(f, now = Date.now()) {
  const out = [];
  if (f.leaderIssue === 'acting') out.push({ key: 'acting', label: 'Vekil reis', tone: 'warn', title: 'Reisin hesabı silindi; aileyi şimdilik bir üye yönetiyor. Reis ata ile çözülür.' });
  else if (f.leaderIssue) out.push({ key: 'issue', label: 'Liderlik sorunu', tone: 'warn', title: String(f.leaderIssue) });
  if (f.disbandAt) out.push({ key: 'disband', label: `Dağılıyor: ${when(f.disbandAt)}`, tone: 'bad', title: 'Reis aileyi dağıtmaya karar verdi; bu zamanda kapanır (reis vazgeçebilir).' });
  const days = daysSince(f.leader?.seenAt, now);
  if (days !== null && days >= UNSEEN_DAYS) out.push({ key: 'unseen', label: `Reis ${days} gündür görünmedi`, tone: 'warn', title: `Son görülme: ${when(f.leader.seenAt)}` });
  return out;
}

/** What a history row says beyond its kind, in plain words (never an account's internal id). */
export function logDetail(e) {
  const d = e?.detail && typeof e.detail === 'object' ? e.detail : {};
  switch (e?.kind) {
    case 'joined':
      return JOINED_VIA[d.via] ?? '';
    case 'left':
      return d.closed ? `aile kapandı (${closedText(d.closed)})` : '';
    case 'rank':
      return d.from || d.to ? `${rankText(d.from)} → ${rankText(d.to)}` : '';
    case 'leader':
      return d.staff ? 'yönetim atadı' : 'devirle';
    case 'kicked':
    case 'staff_chat_deleted':
      return d.reason ? `Gerekçe: ${d.reason}` : '';
    case 'room_linked':
      return `${e.actor?.name ?? 'Bir üye'}, ${roomName(d.title)} ${ROOM_AS[d.kind] ?? ROOM_AS.genel} olarak bağladı`;
    case 'room_unlinked':
      return `${e.actor?.name ?? 'Bir üye'}, ${roomName(d.title)} aileden çıkardı`;
    case 'muted':
      return [Number.isFinite(d.hours) ? `${d.hours} saat` : '', d.reason ? `Gerekçe: ${d.reason}` : ''].filter(Boolean).join(' · ');
    case 'closed':
      return [closedText(d.reason), Number.isFinite(d.members) ? `${d.members} üye` : ''].filter(Boolean).join(' · ');
    case 'disband_started':
      return d.at ? `${when(d.at)} kapanacak` : '';
    case 'profile':
      return Array.isArray(d.fields) ? d.fields.map((x) => FIELDS[x] ?? x).join(', ') : '';
    case 'staff_edit':
      return d.field ? FIELDS[d.field] ?? d.field : '';
    case 'status': {
      if (d.ended) return `${statusText(d.to)} (süresi doldu, kendiliğinden)`;
      const parts = [d.from ? `${statusText(d.from)} → ${statusText(d.to)}` : statusText(d.to)];
      if (d.reason) parts.push(`Gerekçe: ${d.reason}`);
      if (d.until) parts.push(`bitiş ${when(d.until)}`);
      return parts.join(' · ');
    }
    case 'created':
      return d.staff ? 'yönetim kurdu (ücretsiz)' : Number.isFinite(d.price) ? `${d.price.toLocaleString('tr-TR')} jetonla` : '';
    default:
      return '';
  }
}

/** The list's query (GET /api/app/families): search, status, only the ones with a problem, the page. */
export function listQuery({ q = '', status = '', issue = false } = {}, offset = 0) {
  const p = new URLSearchParams();
  if (q.trim()) p.set('q', q.trim());
  if (STATUSES.some(([k]) => k === status)) p.set('status', status);
  if (issue) p.set('issue', '1');
  if (offset > 0) p.set('offset', String(offset));
  const s = p.toString();
  return `/api/app/families${s ? `?${s}` : ''}`;
}
/** The rows loaded so far and the next page's, without the ones already there (a family made meanwhile moves the pages). */
export const appendRows = (rows, more) => [...rows, ...more.filter((f) => !rows.some((r) => r.id === f.id))];

/** The overview's cards: [label, value, sub, tone, the list's filter a click opens (or null)]. */
export function overviewCards(o) {
  const n = (v) => Number(v ?? 0).toLocaleString('tr-TR');
  const one = (v) => Number(v ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return [
    ['Toplam aile', n(o.total), 'açık aileler', '', {}],
    ['Aktif aile (7 gün)', n(o.active), 'son 7 günde üyesi görünen', '', null],
    ['Yeni aile (7 gün)', n(o.newWeek), '', '', null],
    ['Ailedeki kişi', n(o.members), `ortalama ${one(o.averageSize)} üye`, '', null],
    ['Günlük / haftalık aktif kişi', `${n(o.seenDay)} / ${n(o.seenWeek)}`, 'ailedekilerden uygulamada görünen', '', null],
    ['Ayrılma oranı (hafta)', `%${one(o.leaveRate)}`, `${n(o.leftWeek)} kişi ayrıldı ya da çıkarıldı`, '', null],
    ['Kısıtlı / askıda', `${n(o.restricted)} / ${n(o.suspended)}`, '', o.restricted || o.suspended ? 'warn' : '', o.restricted || !o.suspended ? { status: 'restricted' } : { status: 'suspended' }],
    ['Bekleyen dağıtma', n(o.disbanding), 'reisi dağıtmaya karar veren', o.disbanding ? 'warn' : '', { issue: true }],
    ['Liderlik sorunu', n(o.leaderIssues), 'vekil reisle yönetilen', o.leaderIssues ? 'warn' : '', { issue: true }],
    ['Açık aile odası', n(o.openRooms), 'reislerin şu an açık odası', '', null],
  ];
}

const tooLong = (s, min, max, name) => (s.length < min || s.length > max ? `${name} ${min}–${max} karakter olmalı` : null);

/**
 * POST /api/app/families/status's body: { id, status, reason, until? } from the form ({ status, reason, until: an ISO
 * time or '' }); { error } when the app would refuse it. Back to Açık needs no reason and ends any end time.
 */
export function statusBody(id, { status, reason = '', until = '' }, now = Date.now()) {
  if (!STATUSES.some(([k]) => k === status)) return { error: 'Durumu seçin' };
  if (status === 'active') return { id, status };
  const r = String(reason).trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  if (!until) return { id, status, reason: r };
  const t = Date.parse(until);
  if (!Number.isFinite(t) || t <= now) return { error: 'Bitiş zamanı ileride olmalı' };
  return { id, status, reason: r, until: new Date(t).toISOString() };
}

/** What staff may rewrite or clear (the app's family-admin.mjs EDITABLE): [field, name, min, max]; cover only comes off. */
export const EDITABLE = [
  ['name', 'Aile adı', 2, 24],
  ['tag', 'Aile etiketi', 0, 8],
  ['slogan', 'Slogan', 0, 60],
  ['description', 'Açıklama', 0, 300],
  ['announcement', 'Duyuru', 0, 200],
  ['cover', 'Kapak', 0, 0],
];
/** The form's value for a field: what the family has now. */
export const editValue = (family, field) => (field === 'cover' ? '' : String(family?.[field] ?? ''));

/**
 * POST /api/app/families/edit's body: { id, field, value } (cover: { id, field }); { error } when the app would refuse
 * it, or when the text is what the family has now (`was`).
 */
export function editBody(id, field, value = '', was) {
  const f = EDITABLE.find(([k]) => k === field);
  if (!f) return { error: 'Düzeltilecek alanı seçin' };
  if (field === 'cover') return { id, field };
  const v = String(value).trim();
  const bad = tooLong(v, f[2], f[3], field === 'name' ? 'Aile adı' : 'Yeni değer');
  if (bad) return { error: bad };
  if (field === 'tag' && v && !/^[\p{L}\p{N}]+$/u.test(v)) return { error: 'Aile etiketi yalnızca harf ve rakam olabilir' };
  if (was !== undefined && v === String(was ?? '').trim()) return { error: 'Yeni değer şimdikiyle aynı: değiştirin ya da silip boş bırakın' };
  return { id, field, value: v };
}
/** The toast after an edit. */
export const editDone = (field, value) => (field === 'cover' ? 'Kapak kaldırıldı' : `${EDITABLE.find(([k]) => k === field)?.[1] ?? field} ${value ? 'düzeltildi' : 'temizlendi'}`);

/** POST /api/app/families/leader's body from the typed ID (the 12-digit one on the profile; a special ID too). */
export function leaderBody(id, text) {
  const no = String(text ?? '').trim().replace(/^ID\s*:?\s*/i, '').replace(/[\s.-]/g, '');
  if (!/^\d{1,12}$/.test(no)) return { error: 'Yeni reisin profilindeki ID’yi yazın (yalnızca rakamlar)' };
  return { id, user: no };
}

// ---- Sohbet (the app's family-admin.mjs GET /api/admin/families/chat, POST …/chat/delete; Aile Faz 2) ----------------
/** A page of the chat, newest first, 100 at a time; `before`: the oldest line shown, for the older ones. */
export function chatQuery(id, before) {
  const p = new URLSearchParams({ id: String(id) });
  if (before) p.set('before', String(before));
  return `/api/app/families/chat?${p}`;
}
/** The oldest line's id (ids are numbers in strings), null for none: the next page's `before`. */
export const oldestLine = (lines) => lines.reduce((min, m) => (min === null || Number(m.id) < Number(min) ? m.id : min), null);

/** A line's kind as a label; words (and Aile Asistanı's or the system's lines, named as their author) have none. */
export const CHAT_KINDS = { announcement: 'Duyuru', image: 'Fotoğraf', voice: 'Sesli mesaj', room: 'Oda', gift: 'Hediye' };
export const chatKindText = (k) => CHAT_KINDS[k] ?? (!k || ['text', 'assistant', 'system'].includes(k) ? '' : k);
/** Who wrote a line: name and 12-digit ID; a line with no author is Aile Asistanı's or the system's (the app's rule). */
export const chatAuthor = (m) => (m?.author ? personText(m.author) : m?.kind === 'assistant' ? 'Aile Asistanı' : 'Sistem');
/** "🎤 Sesli mesaj (12 sn)". */
export const voiceText = (ms) => `🎤 Sesli mesaj${Number.isFinite(ms) && ms > 0 ? ` (${Math.max(1, Math.round(ms / 1000))} sn)` : ''}`;
/** The words the app writes for a photo or a voice note sent without any (family-chat.mjs PLACEHOLDER): not repeated. */
const PLACEHOLDER = { image: '📷 Fotoğraf', voice: '🎤 Sesli mesaj' };
/**
 * An app file as this panel opens it: server/app-admin.ts localFiles turns the app's full addresses into
 * /api/app/media/f/…; a bare /api/media/f/… path goes the same way. Anything else but an http(s) address: none.
 */
export function mediaSrc(url) {
  if (typeof url !== 'string') return null;
  if (url.startsWith('/api/media/f/')) return `/api/app${url.slice('/api'.length)}`;
  return url.startsWith('/api/app/') || /^https?:\/\//.test(url) ? url : null;
}
/** "Silindi · 29.11.2026 17:05 · Ayşe (ID 104829301457)"; deleted by who wrote it: "kendisi". '' for a line still there. */
export function deletedText(m) {
  const d = m?.deleted;
  if (!d) return '';
  const by = !d.by ? '' : m.author?.no && d.by.no === m.author.no ? 'kendisi' : personText(d.by);
  return ['Silindi', when(d.at), by].filter(Boolean).join(' · ');
}
/** A line as staff read it: its time, author, kind, words, pin, whether and by whom it was deleted, its photo or voice note. */
export function chatLine(m) {
  const src = mediaSrc(m?.media?.url);
  return {
    time: when(m?.at),
    author: chatAuthor(m),
    kind: chatKindText(m?.kind),
    text: m?.text && m.text !== PLACEHOLDER[m.kind] ? String(m.text) : '',
    pinned: !!m?.pinned,
    deleted: deletedText(m),
    image: m?.kind === 'image' ? src : null,
    voice: m?.kind === 'voice' ? { src, label: voiceText(m.media?.ms) } : null,
  };
}
/** "Sil" shows to Şikâyetler's staff (`may`) on a line not deleted yet. */
export const mayDeleteLine = (m, may) => !!may && !!m && !m.deleted;
/** POST /api/app/families/chat/delete's body: { id, message, reason } (3–300 characters, as the app checks); or { error }. */
export function chatDeleteBody(id, message, reason) {
  const r = String(reason ?? '').trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  return { id, message, reason: r };
}
