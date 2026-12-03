// Uygulama › Aileler (web/pages/app-families.js)'s words and rules, apart from the page so the panel's tests read them.
// The app's family-admin.mjs (Aile Faz 1) answers the list, the overview and a family's detail (members, history, a
// handover waiting for an answer); staff change a family's status, rewrite or clear what it wrote, take its cover off,
// or name its leader. The checks here are the app's (its STATUSES, EDITABLE and text()), so a change the page lets
// through isn't refused there for a reason the page could have said, and the body sent is what the app reads.
// Aile Faz 2: the family's chat as staff read it (deleted lines too) and a line deleted with a reason.
// Aile Faz 3 (the app's family-score.mjs): a family's points (its level, experience and union points, every movement
// with its source), a correction by staff and a movement taken back; the task definitions of Görev merkezi.
// Aile Faz 4 (the app's family-compete.mjs): Aile Mücadelesi between two families as staff see it (status, days,
// score and its parts, a dispute and who wrote it), a result kept or voided and a challenge stopped, with a reason.
// Aile Faz 5 (the app's family-eco.mjs): the collection's pieces (the family's and the members': where each comes from,
// for how long, whether a member keeps it), a piece given to a family or to one of its members (by their 12-digit ID)
// or taken back with a reason, the pieces its members hold, and a family's Birlik Anıtı months (its points and the
// stages reached, when).
// Aile Faz 6 (the app's family-guard.mjs): the hourly scan's flags (one device, family hopping, a gift ring, task
// rewards in several families) and staff's decisions on them with a reason: hold the person's points in that family,
// release them, take back their recent points, or clear the flag; the person's appeal beside it.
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
    // Aile Faz 6: the scan's flags to look at and the people whose points are held; the card opens the Şüpheli tab (an
    // older app that doesn't count them: no card).
    ...(o.suspicious && typeof o.suspicious === 'object'
      ? [['Şüpheli: bakılacak / bekletilen', `${n(o.suspicious.open)} / ${n(o.suspicious.held)}`, 'hile taraması · Şüpheli sekmesi', o.suspicious.open || o.suspicious.held ? 'warn' : '', { suspicions: o.suspicious.open || !o.suspicious.held ? 'open' : 'held' }]]
      : []),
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

// ---- Puanlar (the app's family-score.mjs GET/POST /api/admin/families/score, …/score/reverse; Aile Faz 3) -----------
/**
 * The window's tabs: Aile always, Sohbet with Şikâyetler's permission; Puanlar and Koleksiyon ve Anıt (Aile Faz 5) with
 * Kullanıcılar' (the page's own).
 */
export function windowTabs(can) {
  const users = can('app.users');
  return [['family', 'Aile'], can('app.complaints') && ['chat', 'Sohbet'], users && ['score', 'Puanlar'], users && ['collection', 'Koleksiyon ve Anıt']].filter(Boolean);
}
/** A page of the family's score movements, newest first, 100 at a time; `before`: the oldest shown, for the older ones. */
export function scoreQuery(id, before) {
  const p = new URLSearchParams({ id: String(id) });
  if (before) p.set('before', String(before));
  return `/api/app/families/score?${p}`;
}
/** "+1.000", "−500", "—" for none: a movement's points as the table shows them. */
export function signed(n) {
  const v = Number(n ?? 0);
  if (!v) return '—';
  return `${v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString('tr-TR')}`;
}
/**
 * The family's level as the score route answers it (levelOfXp spread over the family: its `name` is the level's
 * name, the family's own name is the window's): "Lv.3", "Güçlenen Aile · 50 üye kapasite", the experience and the
 * next step, the union points, the transition's starting experience and whether the new levels are on.
 */
export function scoreSummary(f) {
  const n = (v) => Number(v ?? 0).toLocaleString('tr-TR');
  const xp = Number(f?.xp ?? 0);
  const next = f?.next === null || f?.next === undefined ? null : Number(f.next);
  return {
    level: `Lv.${f?.level ?? '—'}`,
    levelName: [f?.name ?? '', f?.capacity ? `${n(f.capacity)} üye kapasite` : ''].filter(Boolean).join(' · '),
    xp: n(xp),
    nextStep: next === null ? 'En üst seviye' : `Lv.${Number(f.level) + 1}${f.nextName ? ` ${f.nextName}` : ''}: ${n(next)} AXP · ${n(Math.max(0, next - xp))} kaldı`,
    abp: n(f?.abp),
    seeded: f?.seededAt ? `Geçiş deneyimi yazıldı: ${when(f.seededAt)}` : '',
    off: f?.on === false ? 'Yeni seviyeler kapalı — Aile ve ilişki › Aile gelişimi' : '',
  };
}
/** Who a movement is for: the member (name and 12-digit ID), or the family itself (the transition, a shared task). */
export const scoreWho = (e) => (e?.person ? personText(e.person) : 'Aile');
/** Its reason and who did it (a shared task's reward: who took it). */
export function scoreNote(e) {
  const by = e?.actor ? (e.metric === 'task' && !e.person ? `ödülü alan: ${personText(e.actor)}` : `yapan: ${personText(e.actor)}`) : '';
  return [e?.reason ? String(e.reason) : '', by].filter(Boolean).join(' · ');
}
/** "Geri alındı · 29.11.2026 18:00 · Hile"; '' for a movement still counted. */
export const reversedText = (e) => (e?.reversed ? ['Geri alındı', when(e.reversed.at), e.reversed.reason].filter(Boolean).join(' · ') : '');
/** "Geri al" shows to the page's staff (`may`) on a movement not taken back yet. */
export const mayReverse = (e, may) => !!may && !!e && !e.reversed;
/** POST /api/app/families/score/reverse's body: { event, reason } (3–300 characters, as the app checks); or { error }. */
export function reverseBody(event, reason) {
  const r = String(reason ?? '').trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  return { event: String(event), reason: r };
}

/** A whole number as staff type it ("1.000", "−500", "+20"); null for nothing typed, NaN for anything else. */
export function intOf(v) {
  const s = String(v ?? '').trim().replace(/\s/g, '').replace(/^[−–]/, '-').replace(/^\+/, '');
  if (!s) return null;
  if (!/^-?(\d{1,10}|\d{1,3}(\.\d{3}){1,3})$/.test(s)) return NaN;
  return Number(s.replace(/\./g, ''));
}
/** The app's bound for a correction (family-score.mjs): ±10.000.000. */
export const CORRECT_MAX = 10_000_000;
/** The 12-digit ID typed for a member ("1048 2930 1457", "ID: 104829301457"); '' for none, null when it isn't one. */
function memberNo(text) {
  const s = String(text ?? '').trim().replace(/^ID\s*:?\s*/i, '').replace(/[\s.-]/g, '');
  if (!s) return '';
  return /^\d{12}$/.test(s) ? s : null;
}
/**
 * POST /api/app/families/score's body from the "Puan düzelt" form ({ axp, abp, user, akp, reason }, as typed): only
 * the points written (a minus lowers), the member's 12-digit ID when given (AKP needs it), the reason; or { error }
 * when the app would refuse it.
 */
export function correctBody(id, { axp = '', abp = '', user = '', akp = '', reason = '' } = {}) {
  const body = { id: String(id) };
  for (const [k, label, v] of [['axp', 'AXP', axp], ['abp', 'ABP', abp], ['akp', 'AKP', akp]]) {
    const x = intOf(v);
    if (x === null || x === 0) continue;
    if (!Number.isSafeInteger(x) || Math.abs(x) > CORRECT_MAX) return { error: `${label} −10.000.000 ile 10.000.000 arasında tam sayı olmalı` };
    body[k] = x;
  }
  if (!body.axp && !body.abp && !body.akp) return { error: 'Değiştirilecek bir puan yazın (AXP, ABP ya da üyenin AKP’si)' };
  const no = memberNo(user);
  if (no === null) return { error: 'Üyenin profilindeki 12 haneli ID’yi yazın (yalnızca rakamlar)' };
  if (body.akp && !no) return { error: 'Katkı puanı (AKP) bir üyeye yazılır: üyenin 12 haneli ID’sini yazın' };
  if (no) body.user = no;
  const r = String(reason ?? '').trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  body.reason = r;
  return body;
}
/** The family's totals after a correction (they never go below 0, as the app keeps them). */
export const afterCorrect = (f, body) => ({ xp: Math.max(0, Number(f?.xp ?? 0) + (body?.axp ?? 0)), abp: Math.max(0, Number(f?.abp ?? 0) + (body?.abp ?? 0)) });
/** The toast after a correction: "Puan düzeltildi: AXP +500 · AKP −20". */
export const correctDone = (b) => `Puan düzeltildi: ${[['AXP', b.axp], ['ABP', b.abp], ['AKP', b.akp]].filter(([, v]) => v).map(([k, v]) => `${k} ${signed(v)}`).join(' · ')}`;

// ---- Görevler (the app's family-score.mjs GET/POST /api/admin/families/tasks; Aile Faz 3) ----------------------------
/** [scope, name, what it means] (the app's family_task_defs scope). */
export const TASK_SCOPES = [
  ['daily', 'Günlük', 'Her üyenin kendi görevi, her gün (Türkiye saati) yeniden.'],
  ['weekly', 'Haftalık', 'Her üyenin kendi görevi, her hafta (pazartesi) yeniden.'],
  ['family', 'Ortak (aile)', 'Ailenin birlikte bugünkü görevi: üyelerin toplamı ya da kaç üyenin yaptığı. Ödül yalnız birlik puanı, aileye bir kez.'],
  ['special', 'Özel dönem', 'Başlangıç ile bitiş arasında, her üyenin kendi görevi.'],
];
export const taskScopeText = (s) => TASK_SCOPES.find(([k]) => k === s)?.[1] ?? s ?? '—';
/** [metric, name, the goal's unit] (the app's TASK_METRICS); the members' ones count members, only in a shared task. */
export const TASK_METRICS = [
  ['visit', 'Aile Merkezi ziyareti', 'ziyaret'],
  ['chat', 'Geçerli sohbet mesajı', 'mesaj'],
  ['room_min', 'Aile odasında dakika', 'dakika'],
  ['peers', 'Farklı üyelerle konuşma', 'kişi'],
  ['voice_sec', 'Aile üyeleriyle konuşma (saniye)', 'saniye'],
  ['gift_coins', 'Hediye jetonu', 'jeton'],
  ['members', 'Odada kalan üye sayısı', 'üye'],
  ['members_chat', 'Sohbete yazan üye sayısı', 'üye'],
  ['members_visit', 'Merkeze uğrayan üye sayısı', 'üye'],
];
/** What each counted member must reach that day, for the members' metrics. */
const EACH_UNIT = { members: 'dakika', members_chat: 'mesaj', members_visit: 'ziyaret' };
export const countsMembers = (m) => String(m ?? '').startsWith('members');
export const taskMetricText = (m) => TASK_METRICS.find(([k]) => k === m)?.[1] ?? m ?? '—';
/** The metrics the form offers for a scope: the app's list (unknown ones by their code), the members' only in a shared task. */
export function metricOptions(metrics, scope) {
  const list = Array.isArray(metrics) && metrics.length ? metrics : TASK_METRICS.map(([k]) => k);
  return list.filter((m) => scope === 'family' || !countsMembers(m)).map((m) => [m, taskMetricText(m)]);
}
/**
 * The form after its type changes: a shared task gives no AKP (0), and a members' metric is only a shared task's
 * (another type takes the first metric it may count).
 */
export function withScope(v, scope, metrics) {
  const options = metricOptions(metrics, scope);
  return { ...v, scope, akp: scope === 'family' ? '0' : v.akp, metric: options.some(([k]) => k === v.metric) ? v.metric : options[0]?.[0] ?? '' };
}
/** "15 dakika", "10 üye (her biri en az 10 dakika)". */
export function goalText(t) {
  const unit = TASK_METRICS.find(([k]) => k === t?.metric)?.[2] ?? '';
  const goal = `${Number(t?.goal ?? 0).toLocaleString('tr-TR')}${unit ? ` ${unit}` : ''}`;
  return EACH_UNIT[t?.metric] && Number(t.each) > 1 ? `${goal} (her biri en az ${Number(t.each).toLocaleString('tr-TR')} ${EACH_UNIT[t.metric]})` : goal;
}
/** "20 AKP · 50 ABP"; "—" for none. */
export const rewardText = (t) => [t?.akp ? `${Number(t.akp).toLocaleString('tr-TR')} AKP` : '', t?.abp ? `${Number(t.abp).toLocaleString('tr-TR')} ABP` : ''].filter(Boolean).join(' · ') || '—';
/** "01.12.2026 10:00 – 08.12.2026 10:00", "… sonra", "… kadar", "süresiz". */
export function datesText(t) {
  if (t?.startsAt && t?.endsAt) return `${when(t.startsAt)} – ${when(t.endsAt)}`;
  if (t?.startsAt) return `${when(t.startsAt)} sonra`;
  if (t?.endsAt) return `${when(t.endsAt)} kadar`;
  return 'süresiz';
}
/** [label, badge tone] now: switched off, not started yet, over, or open in Görev merkezi. */
export function taskState(t, now = Date.now()) {
  if (!t?.active) return ['Kapalı', ''];
  if (t.startsAt && Date.parse(t.startsAt) > now) return ['Başlamadı', 'info'];
  if (t.endsAt && Date.parse(t.endsAt) <= now) return ['Bitti', 'warn'];
  return ['Açık', 'ok'];
}

/** The app's bounds for a task's numbers (family-score.mjs taskOf): [field, label, min, max, default]. */
const TASK_NUMBERS = [
  ['goal', 'Hedef', 1, 1_000_000, null],
  ['each', 'Kişi başı hedef', 1, 100_000, 1],
  ['akp', 'Katkı puanı ödülü (AKP)', 0, 1_000, 0],
  ['abp', 'Birlik puanı ödülü (ABP)', 0, 100_000, 0],
  ['minMembers', 'En az üye', 0, 1_000, 0],
  ['sort', 'Sıra', 0, 10_000, 0],
];
/** A new task's form. */
export const NEW_TASK = { id: '', name: '', description: '', scope: 'daily', metric: 'chat', goal: '', each: '1', akp: '20', abp: '0', minMembers: '0', startsAt: '', endsAt: '', active: true, sort: '0' };
/** A task's form: its numbers as typed text, its dates through `local` (ISO → the datetime-local value). */
export function taskForm(t, local = (iso) => iso ?? '') {
  if (!t) return { ...NEW_TASK };
  const s = (v) => (v === null || v === undefined ? '' : String(v));
  return { id: t.id, name: t.name ?? '', description: t.description ?? '', scope: t.scope, metric: t.metric, goal: s(t.goal), each: s(t.each ?? 1), akp: s(t.akp), abp: s(t.abp), minMembers: s(t.minMembers), startsAt: local(t.startsAt), endsAt: local(t.endsAt), active: t.active !== false, sort: s(t.sort) };
}
/**
 * POST /api/app/families/tasks's body from the form (its dates as datetime-local values, the browser's time, or ISO
 * times): every field (the app writes the whole task), the dates as ISO times or null; or { error } when the app
 * would refuse it. `taken`: the codes there already, when adding (the app would overwrite that task).
 */
export function taskBody(v, { taken = [] } = {}) {
  const id = String(v?.id ?? '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,32}$/.test(id)) return { error: 'Görev kodu 2–32 küçük harf, rakam, - ya da _ olmalı' };
  if (taken.includes(id)) return { error: `“${id}” kodlu bir görev var: listeden düzenleyin ya da başka bir kod yazın` };
  const name = String(v?.name ?? '').trim();
  const bad = tooLong(name, 2, 60, 'Görev adı');
  if (bad) return { error: bad };
  const description = String(v?.description ?? '').trim();
  if (description.length > 200) return { error: 'Açıklama en çok 200 karakter olmalı' };
  if (!TASK_SCOPES.some(([k]) => k === v?.scope)) return { error: 'Görevin türünü seçin' };
  const metric = String(v?.metric ?? '');
  if (!/^[a-z_]{2,24}$/.test(metric)) return { error: 'Görevin ölçüsünü seçin' };
  if (v.scope !== 'family' && countsMembers(metric)) return { error: 'Üye sayan ölçüler yalnız ortak görevde' };
  const out = { id, name, description, scope: v.scope, metric };
  for (const [k, label, min, max, d] of TASK_NUMBERS) {
    const x = intOf(v?.[k]);
    if (x === null) {
      if (d === null) return { error: `${label} yazın` };
      out[k] = d;
    } else if (!Number.isSafeInteger(x) || x < min || x > max) return { error: `${label} ${min.toLocaleString('tr-TR')}–${max.toLocaleString('tr-TR')} arasında tam sayı olmalı` };
    else out[k] = x;
  }
  // `each` counts only for the members' metrics.
  if (!countsMembers(metric)) out.each = 1;
  const iso = (x, label) => {
    if (!x) return null;
    const t = Date.parse(x);
    return Number.isFinite(t) ? new Date(t).toISOString() : { error: `${label} geçersiz` };
  };
  const startsAt = iso(v?.startsAt, 'Başlangıç');
  const endsAt = iso(v?.endsAt, 'Bitiş');
  if (startsAt?.error) return startsAt;
  if (endsAt?.error) return endsAt;
  if (v.scope === 'special' && (!startsAt || !endsAt)) return { error: 'Özel dönem görevinin başlangıcı ve bitişi olmalı' };
  if (startsAt && endsAt && endsAt <= startsAt) return { error: 'Bitiş başlangıçtan sonra olmalı' };
  if (v.scope === 'family' && out.akp) return { error: 'Ortak görev kişiye katkı puanı vermez: AKP 0 olsun, birlik puanı (ABP) yazın' };
  if (!out.akp && !out.abp) return { error: 'Görevin bir ödülü olmalı (katkı ya da birlik puanı)' };
  const { sort, ...rest } = out;
  return { ...rest, startsAt, endsAt, active: v.active !== false, sort };
}
/** The body that switches a task on or off: the task as it is (the app writes all of it), `active` flipped. */
export function toggleBody(t) {
  const { id, name, description, scope, metric, goal, each, akp, abp, minMembers, startsAt, endsAt, sort } = t;
  return { id, name, description: description ?? '', scope, metric, goal, each, akp, abp, minMembers, startsAt: startsAt ?? null, endsAt: endsAt ?? null, active: !t.active, sort };
}

// ---- Mücadeleler (the app's family-compete.mjs GET /api/admin/families/challenges, POST …/resolve, …/cancel; Aile Faz 4)
/**
 * [status, name, badge tone, what it means] as the app answers a challenge's `status`: the stored 'accepted' is
 * 'scheduled' before its first day and 'live' from it (`rawStatus` keeps the stored one).
 */
export const CHALLENGE_STATUSES = [
  ['pending', 'Davet bekliyor', 'info', 'Davet edilen aile henüz cevap vermedi (48 saatte cevaplanmazsa düşer).'],
  ['scheduled', 'Başlayacak', 'info', 'Kabul edildi; ertesi gün 00:00’da (Türkiye saati) başlar.'],
  ['live', 'Sürüyor', 'ok', 'Puanlar üyelerin bugüne kadar yaptıklarından, canlı.'],
  ['done', 'Bitti', '', 'Sonuç yazıldı, ödüller verildi; aileler itiraz süresi içinde itiraz edebilir.'],
  ['disputed', 'İtiraz edildi', 'bad', 'Ailelerden biri sonuca itiraz etti: yönetim karar verir.'],
  ['void', 'Geçersiz', 'warn', 'Yönetim geçersiz saydı: mücadelenin ödülleri geri alındı.'],
  ['declined', 'Reddedildi', '', 'Davet edilen aile kabul etmedi.'],
  ['cancelled', 'İptal', '', 'Başlamadan iptal edildi ya da yönetim durdurdu; ödül yok.'],
];
export const challengeStatusOf = (s) => CHALLENGE_STATUSES.find(([k]) => k === s) ?? [s, s ?? '—', '', ''];
/** The list's filter: [the app's stored status (its ?status=), label]; "Süren" is 'accepted' (begins tomorrow too). */
export const CHALLENGE_FILTERS = [
  ['', 'Tümü'],
  ['disputed', 'İtiraz edilen'],
  ['accepted', 'Süren'],
  ['pending', 'Bekleyen'],
  ['done', 'Biten'],
  ['void', 'Geçersiz'],
  ['cancelled', 'İptal'],
];
/** GET /api/app/families/challenges, filtered by a stored status (the app's newest 100, disputed first). */
export function challengeQuery(status = '') {
  const known = CHALLENGE_FILTERS.some(([k]) => k && k === status);
  return `/api/app/families/challenges${known ? `?status=${status}` : ''}`;
}
/** The stored status: `rawStatus`, or the shown one's ('scheduled' and 'live' are 'accepted'). */
export const rawStatusOf = (c) => c?.rawStatus ?? (c?.status === 'scheduled' || c?.status === 'live' ? 'accepted' : c?.status);

/** "2026-12-04" as "04.12.2026" (a day, no time: the app's dates are Türkiye's days). */
export const dayText = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('.') : '—');
/** A challenge's last day: its `endsOn` is the first day after it (exclusive), so the day before; null for none. */
export function lastDay(endsOn) {
  const t = Date.parse(`${String(endsOn ?? '').slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t - 864e5).toISOString().slice(0, 10) : null;
}
/** "01.12.2026 – 03.12.2026", "01.12.2026" (one day); before it is accepted: when it would start. */
export function challengeDates(c) {
  if (c?.startsOn && c?.endsOn) {
    const first = dayText(c.startsOn);
    const last = dayText(lastDay(c.endsOn));
    return first === last ? first : `${first} – ${last}`;
  }
  return c?.status === 'pending' ? 'kabul edilince ertesi gün başlar' : 'başlamadı';
}
/** "3 gün". */
export const daysText = (c) => (c?.days ? `${Number(c.days).toLocaleString('tr-TR')} gün` : '—');

/** A family side as staff read it: "Gece Kuşları [GK] · Aile ID 12". */
export const sideText = (s) => (s ? `${s.name || 'Aile'}${s.tag ? ` [${s.tag}]` : ''} · Aile ID ${s.id}` : '—');
/** Which side won ('from', 'to'), or null (a draw, not finished, or a result voided). */
export function winnerSide(c) {
  if (!c?.winner || !['done', 'disputed'].includes(c.status)) return null;
  return String(c.winner) === String(c.from?.id) ? 'from' : String(c.winner) === String(c.to?.id) ? 'to' : null;
}
/**
 * The score "from – to" ({ from, to, text, winner, note }), or null before it starts (and for one stopped or declined):
 * live while it runs, final after; the winner marked, a draw said, a voided one's result not counted.
 */
export function challengeScore(c) {
  const a = c?.from?.score;
  const b = c?.to?.score;
  if ((a === null || a === undefined) && (b === null || b === undefined)) return null;
  const n = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('tr-TR'));
  const winner = winnerSide(c);
  const finished = ['done', 'disputed'].includes(c.status);
  const note = c.status === 'live' ? 'canlı' : c.status === 'void' ? 'sonuç geçersiz' : finished && !winner ? 'berabere' : winner ? `kazanan: ${c[winner].name || 'Aile'}` : '';
  return { from: n(a), to: n(b), text: `${n(a)} – ${n(b)}`, winner, note };
}

/** A challenge score's parts (the app's challengeScoreOf): [key, name, how it is counted]. */
export const CHALLENGE_PARTS = [
  ['room', 'Oda dakikası', 'aile odasında dakika başına 1 (üye başına günde en çok 60)'],
  ['chat', 'Sohbet', 'geçerli sohbet mesajı başına 2 (üye başına günde en çok 25 mesaj)'],
  ['peers', 'Farklı üyeler', 'konuşulan farklı üye başına 3 (üye başına günde en çok 10)'],
  ['tasks', 'Görevler', 'alınan görev ödülü başına 20'],
  ['people', 'Aktif üyeler', 'mücadele günlerinde bir şey yapan her üye 30'],
  ['gifts', 'Hediye, en çok %10', '100 jeton başına 1; puanın en çok %10’u (Canlı ayarlar)'],
];
/**
 * Both sides' parts side by side, then the total: [{ key, label, how, from, to }]; [] while there are none (before it
 * starts, stopped, declined). A part the app adds later shows by its key.
 */
export function partsRows(c) {
  const a = c?.from?.parts;
  const b = c?.to?.parts;
  if (!a && !b) return [];
  const keys = [...CHALLENGE_PARTS.map(([k]) => k), ...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k, i, all) => all.indexOf(k) === i);
  const v = (p, k) => (p && p[k] !== undefined && p[k] !== null ? Number(p[k]) : null);
  const rows = keys.map((k) => {
    const part = CHALLENGE_PARTS.find(([x]) => x === k);
    return { key: k, label: part?.[1] ?? k, how: part?.[2] ?? '', from: v(a, k), to: v(b, k) };
  });
  return [...rows, { key: 'total', label: 'Toplam', how: '', from: c.from?.score ?? null, to: c.to?.score ?? null }];
}

/** "İtiraz: <text>", who wrote it (name and 12-digit ID) and when; null for none. */
export function disputeOf(c) {
  if (!c?.dispute) return null;
  return { text: String(c.dispute.text ?? ''), by: c.disputeBy ? personText(c.disputeBy) : 'bir üye', at: when(c.dispute.at) };
}
/** Until when the families may dispute a finished challenge, or that the time is over; '' when it doesn't apply. */
export function disputeWindowText(c, now = Date.now()) {
  if (c?.status !== 'done' || !c.disputeUntil) return '';
  return Date.parse(c.disputeUntil) > now ? `İtiraz süresi: ${when(c.disputeUntil)} kadar` : `İtiraz süresi doldu (${when(c.disputeUntil)})`;
}
/** Staff's decision on it, in words ('' for none); a cancel without a reason was the families' or a lapsed invite. */
export function decisionText(c) {
  const raw = rawStatusOf(c);
  const r = c?.resolveReason ? String(c.resolveReason) : '';
  if (raw === 'void') return r ? `Geçersiz sayıldı: ${r}` : 'Geçersiz sayıldı';
  if (raw === 'done' && r) return `Sonuç geçerli sayıldı: ${r}`;
  if (raw === 'disputed' && r) return `Önceki karar: sonuç geçerli (${r})`;
  if (raw === 'cancelled') return r ? `Yönetim durdurdu: ${r}` : 'Ailelerce iptal edildi ya da davet cevaplanmadı';
  return '';
}

/**
 * What staff (`may`) can do with it: keep the result or void it (finished or disputed; a finished one already kept
 * needs no second "Sonuç geçerli"), or stop it (an invite or an accepted one, started or not).
 */
export function challengeActions(c, may) {
  const raw = rawStatusOf(c);
  const ok = !!may && !!c;
  return {
    keep: ok && (raw === 'disputed' || (raw === 'done' && !c.resolveReason)),
    void: ok && (raw === 'disputed' || raw === 'done'),
    cancel: ok && (raw === 'pending' || raw === 'accepted'),
  };
}
/** POST /api/app/families/challenges/resolve's body: { id, outcome: keep|void, reason } (3–300 characters); or { error }. */
export function resolveBody(id, outcome, reason) {
  if (outcome !== 'keep' && outcome !== 'void') return { error: 'Kararı seçin: sonuç geçerli ya da geçersiz' };
  const r = String(reason ?? '').trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  return { id: String(id), outcome, reason: r };
}
/** POST /api/app/families/challenges/cancel's body: { id, reason } (3–300 characters); or { error }. */
export function stopBody(id, reason) {
  const r = String(reason ?? '').trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  return { id: String(id), reason: r };
}
/** The toast after a decision. */
export const challengeDone = (kind) => ({ keep: 'Sonuç geçerli sayıldı', void: 'Mücadele geçersiz sayıldı; ödülleri geri alındı', cancel: 'Mücadele durduruldu' })[kind] ?? 'Kaydedildi';

// ---- Koleksiyon ve Birlik Anıtı (the app's family-eco.mjs GET/POST /api/admin/families/items, …/items/grant,
// …/items/revoke, GET …/families/monument; Aile Faz 5) ------------------------------------------------------------------
/** [kind, name] (the app's KIND_NAME); the list's own `kinds` answer is read first. */
export const ITEM_KINDS = [
  ['badge', 'Rozet'],
  ['frame', 'Çerçeve'],
  ['chat_theme', 'Sohbet teması'],
  ['medal', 'Madalya'],
  ['title', 'Unvan'],
  ['cover', 'Kapak'],
  ['room_theme', 'Oda teması'],
  ['entry', 'Giriş efekti'],
  ['emoji', 'Emoji'],
];
/** A kind's name: the app's answer (`kinds`), the page's list, or the code. */
export const itemKindText = (k, kinds) => kinds?.[k] ?? ITEM_KINDS.find(([x]) => x === k)?.[1] ?? k ?? '—';
/** The kinds the form offers: the app's list when it answers one (a kind it adds later too), else the page's. */
export const kindOptions = (kinds) => (kinds && typeof kinds === 'object' && Object.keys(kinds).length ? Object.entries(kinds) : ITEM_KINDS);
/** What each holder wears (the app's SLOTS): a family its badge, frame, chat theme and medal; a member a title and medal. */
const SLOTS = { family: ['badge', 'frame', 'chat_theme', 'medal'], member: ['title', 'medal'] };
/** Whether its holder (`scope`) can wear a piece of `kind` yet; the other kinds are held, not worn. */
export const wearable = (kind, scope) => !!SLOTS[scope]?.includes(kind);
/** What a holder wears, in words: "Rozet, Çerçeve, Sohbet teması, Madalya". */
export const slotsText = (scope) => (SLOTS[scope] ?? []).map((k) => itemKindText(k)).join(', ');

/** [scope, name, what it means]. */
export const ITEM_SCOPES = [
  ['family', 'Aile', 'Ailenin parçası: ailenin profiline takılır (Aile yetkileri: profil).'],
  ['member', 'Kişi', 'Üyenin kendi parçası: üye kendisi takar.'],
];
export const itemScopeText = (s) => ITEM_SCOPES.find(([k]) => k === s)?.[1] ?? s ?? '—';

/** Aile Hazinesi's chests (the app's CHEST_TIERS): [tier, name]. Their prices in union points are Canlı ayarlar'. */
export const CHESTS = [
  [1, 'Bronz Sandık'],
  [2, 'Gümüş Sandık'],
  [3, 'Altın Sandık'],
  [4, 'Elmas Sandık'],
];
export const chestText = (t) => CHESTS.find(([k]) => k === Number(t))?.[1] ?? `${t}. sandık`;
/** Birlik Anıtı's five stages (the app's MONUMENT_STAGES): [n, name]. Their goals and rewards are Canlı ayarlar'. */
export const STAGES = [
  [1, 'Temel Taşı'],
  [2, 'Birlik Sütunları'],
  [3, 'Aile Mührü'],
  [4, 'Işık Kulesi'],
  [5, 'Birlik Anıtı'],
];
export const stageText = (n) => STAGES.find(([k]) => k === Number(n))?.[1] ?? (Number(n) ? `${n}. aşama` : 'Henüz aşama yok');

/** Where a piece comes from (the app's itemOf sources, per holder): [source, scope, name, how it is given]. */
export const ITEM_SOURCES = [
  ['level', 'family', 'Aile seviyesi', 'Aile bu seviyeye ulaşınca, dakikalık sayımda; ailede kalır.'],
  ['week', 'family', 'Haftalık sıralama', 'Haftayı bu sıraya kadar bitiren aileye, hafta kapanınca (haftanın ilk üçü ödüllendirilir).'],
  ['challenge', 'family', 'Aile Mücadelesi', 'Aile Mücadelesini kazanan aileye.'],
  ['monument', 'family', 'Birlik Anıtı', 'Ayın Birlik Anıtı’nda bu aşamayı tamamlayan aileye.'],
  ['chest', 'family', 'Aile Hazinesi', 'Hazinede bu sandığı açan aileye: her açılışta o sandığın parçalarından ailede olmayan sıradaki (Sıra küçük önce).'],
  ['staff', 'family', 'Yönetim', 'Yalnız yönetim verir: ailenin penceresi › Koleksiyon ve Anıt › Parça ver.'],
  ['member_level', 'member', 'Kişisel seviye', 'Üye ailedeki kişisel seviyesine (katkı puanıyla) ulaşınca, dakikalık sayımda.'],
  ['staff', 'member', 'Yönetim', 'Yalnız yönetim verir: ailenin penceresi › Koleksiyon ve Anıt › Üyelerin parçaları › Parça ver (üye seçilir).'],
];
/** The sources a holder's piece may have: [source, name, how]. */
export const sourceOptions = (scope) => ITEM_SOURCES.filter(([, s]) => s === scope).map(([k, , name, how]) => [k, name, how]);
const sourceOf = (source, scope) => ITEM_SOURCES.find(([k, s]) => k === source && (!scope || s === scope));
/**
 * The requirement per source: [min, max, the error]; a challenge's and staff's pieces have none (sent as 0). A week's
 * place goes up to 3: the app rewards only the week's first three, so a higher one would read the same as 3.
 */
const REQUIREMENT = {
  level: [0, 100, 'Aile seviyesi 0–100 arasında tam sayı olmalı'],
  member_level: [0, 100, 'Kişisel seviye 0–100 arasında tam sayı olmalı'],
  week: [1, 3, 'Haftalık parçanın koşulu sıradır: 1–3 (haftanın ilk üçü ödüllendirilir)'],
  monument: [1, 5, 'Anıt parçasının koşulu aşamadır (1–5)'],
  chest: [1, 4, 'Sandık parçasının koşulu sandık türüdür (1–4)'],
};
export const hasRequirement = (source) => Object.hasOwn(REQUIREMENT, source);
/** The requirement the form starts with when a source is picked. */
const FIRST_REQUIREMENT = { level: '2', member_level: '3', week: '3', monument: '1', chest: '1' };

/**
 * Where it comes from, with its requirement: "Aile seviyesi · Lv.3", "Haftalık sıralama · ilk 3", "Birlik Anıtı ·
 * 4. aşama: Işık Kulesi", "Aile Hazinesi · Altın Sandık", "Aile Mücadelesi · kazanan", "Yönetim verir".
 */
export function sourceText(x) {
  const r = Number(x?.requirement ?? 0);
  switch (x?.source) {
    case 'level':
      return `Aile seviyesi · Lv.${r}`;
    case 'member_level':
      return `Kişisel seviye · Lv.${r}`;
    case 'week':
      return r === 1 ? 'Haftalık sıralama · birinci' : `Haftalık sıralama · ilk ${r}`;
    case 'challenge':
      return 'Aile Mücadelesi · kazanan';
    case 'monument':
      return `Birlik Anıtı · ${r}. aşama: ${stageText(r)}`;
    case 'chest':
      return `Aile Hazinesi · ${chestText(r)}`;
    case 'staff':
      return 'Yönetim verir';
    default:
      return x?.source ?? '—';
  }
}
/** How long it lasts once given: "30 gün" or "Kalıcı". */
export const itemDaysText = (x) => (x?.days ? `${Number(x.days).toLocaleString('tr-TR')} gün` : 'Kalıcı');
/** A member's piece after they leave the family it came from: "kalır" or "gider"; '' for a family's. */
export const keepsText = (x) => (x?.scope === 'member' ? (x.keeps ? 'kalır' : 'gider') : '');

/** The app's 3D icons a piece's art may name (its Icon3D, the same PNGs in web/img/icons): [name, file, label]. */
export const ICON_ART = [
  ['coin', 'coin.png', 'Jeton'],
  ['diamond', 'diamond.png', 'Elmas'],
  ['gift', 'gift.png', 'Hediye'],
  ['crown', 'crown.png', 'Taç'],
  ['heart', 'heart.png', 'Kalp'],
  ['chat', 'chat.png', 'Sohbet'],
  ['envelope', 'envelope.png', 'Zarf'],
  ['bolt', 'bolt.png', 'Şimşek'],
  ['mic', 'mic.png', 'Mikrofon'],
  ['trophy', 'trophy.png', 'Kupa'],
  ['swords', 'swords.png', 'Kılıçlar'],
  ['tasks', 'tasks.png', 'Görevler'],
  ['tent', 'tent.png', 'Çadır'],
  ['briefcase', 'briefcase.png', 'Evrak çantası'],
  ['bag', 'bag.png', 'Çanta'],
  ['group', 'group.png', 'Grup'],
  ['userAdd', 'user-add.png', 'Kişi ekle'],
];
/** A piece's picture as the page draws it: { icon, label } for an icon's name; { text } for an emoji (or a word the phone prints). */
export function artOf(art) {
  const a = String(art ?? '').trim();
  const icon = ICON_ART.find(([k]) => k === a);
  return icon ? { icon: `/img/icons/${icon[1]}`, label: icon[2], text: '' } : { icon: null, label: a, text: a || '?' };
}
/**
 * The art's error ('' for none): 1–32 characters (the app's bound), an icon's name as the app spells it, or an emoji.
 * A word that isn't an icon's name would be printed as text on the phones, so the page says so before saving it.
 */
export function artError(art) {
  const a = String(art ?? '').trim();
  if (a.length < 1 || a.length > 32) return 'Görsel: uygulamanın 3B ikonlarından birinin adı ya da bir emoji';
  if (/[\p{L}\p{N}]/u.test(a) && !ICON_ART.some(([k]) => k === a)) return `“${a}” uygulamanın 3B ikonlarından biri değil: listeden seçin ya da bir emoji yazın`;
  return '';
}
const HEX = /^#[0-9A-Fa-f]{6}$/;
/** The swatch's style: the piece's two colours as the app draws them (top left to bottom right); grey for a bad colour. */
export function pieceStyle(colors, size = 36) {
  const [a, b] = Array.isArray(colors) ? colors : [];
  const bg = HEX.test(a ?? '') && HEX.test(b ?? '') ? `linear-gradient(135deg, ${a}, ${b})` : 'var(--surface-2)';
  return `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.5)}px;background:${bg}`;
}

/** A new piece's form. */
export const NEW_ITEM = { id: '', kind: 'badge', scope: 'family', name: '', description: '', art: 'trophy', colors: ['#F6BD60', '#FF5FA2'], source: 'staff', requirement: '0', days: '', keeps: false, active: true, sort: '0' };
/** A piece's form: its numbers as typed text, its colours as the colour inputs' values (#RRGGBB). */
export function itemForm(x) {
  if (!x) return { ...NEW_ITEM, colors: [...NEW_ITEM.colors] };
  const s = (v) => (v === null || v === undefined ? '' : String(v));
  const colors = Array.isArray(x.colors) && x.colors.length === 2 && x.colors.every((c) => HEX.test(c)) ? x.colors.map((c) => c.toUpperCase()) : [...NEW_ITEM.colors];
  return { id: x.id, kind: x.kind, scope: x.scope, name: x.name ?? '', description: x.description ?? '', art: x.art ?? '', colors, source: x.source, requirement: s(x.requirement ?? 0), days: s(x.days), keeps: !!x.keeps, active: x.active !== false, sort: s(x.sort ?? 0) };
}
/** The form after its source changes: the requirement that source starts with (none for a challenge's or staff's). */
export const withSource = (v, source) => (source === v.source ? { ...v } : { ...v, source, requirement: FIRST_REQUIREMENT[source] ?? '0' });
/** The form after its holder changes (a new piece only): a source the holder can't have becomes its first; a family's piece doesn't keep. */
export function withItemScope(v, scope) {
  const base = { ...v, scope, keeps: scope === 'member' ? v.keeps : false };
  return sourceOptions(scope).some(([k]) => k === v.source) ? base : withSource(base, sourceOptions(scope)[0]?.[0] ?? 'staff');
}
/**
 * POST /api/app/families/items's body from the form: every field (the app writes the whole piece), in the app's
 * order; or { error } when the app would refuse it (a description past 160, a length out of 1–365, an order out of
 * 0–10.000 too), or the piece would never reach anyone (a week's place past the first three) or show as a word.
 * `taken`: the codes there already, when adding; `was`: the piece being changed; `kinds`: the app's kinds.
 */
export function itemBody(v, { taken = [], was = null, kinds = null } = {}) {
  const id = String(v?.id ?? '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,32}$/.test(id)) return { error: 'Parça kodu 2–32 küçük harf, rakam, - ya da _ olmalı' };
  if (!was && taken.includes(id)) return { error: `“${id}” kodlu bir parça var: listeden düzenleyin ya da başka bir kod yazın` };
  const scope = v?.scope;
  if (!ITEM_SCOPES.some(([k]) => k === scope)) return { error: 'Parça ailenin ya da kişinin olmalı' };
  if (was && was.scope !== scope) return { error: 'Bir parçanın ailenin mi kişinin mi olduğu değişmez; yeni parça ekleyin' };
  const kind = String(v?.kind ?? '');
  if (!kindOptions(kinds).some(([k]) => k === kind)) return { error: 'Parçanın türünü seçin' };
  const name = String(v?.name ?? '').trim();
  const bad = tooLong(name, 2, 40, 'Ad');
  if (bad) return { error: bad };
  const description = String(v?.description ?? '').trim();
  if (description.length > 160) return { error: 'Açıklama en çok 160 karakter olmalı' };
  const art = String(v?.art ?? '').trim();
  const badArt = artError(art);
  if (badArt) return { error: badArt };
  const colors = Array.isArray(v?.colors) ? v.colors.map((c) => String(c ?? '').toUpperCase()) : [];
  if (colors.length !== 2 || !colors.every((c) => HEX.test(c))) return { error: 'İki renk seçin (#RRGGBB)' };
  const source = String(v?.source ?? '');
  if (!sourceOf(source, scope)) return { error: `Parçanın kaynağını seçin: ${sourceOptions(scope).map(([, n]) => n).join(', ')}` };
  let requirement = 0;
  if (hasRequirement(source)) {
    const [min, max, message] = REQUIREMENT[source];
    const x = intOf(v?.requirement);
    if (!Number.isSafeInteger(x) || x < min || x > max) return { error: message };
    requirement = x;
  }
  const days = intOf(v?.days);
  if (days !== null && (!Number.isSafeInteger(days) || days < 1 || days > 365)) return { error: 'Süre 1–365 gün olmalı (boş: kalıcı)' };
  const sort = intOf(v?.sort);
  if (sort !== null && (!Number.isSafeInteger(sort) || sort < 0 || sort > 10_000)) return { error: 'Sıra 0–10.000 arasında tam sayı olmalı' };
  return { id, kind, scope, name, description, art, colors, source, requirement, days, keeps: scope === 'member' && v.keeps === true, active: v.active !== false, sort: sort ?? 0 };
}
/** The body that switches a piece on or off: the piece as it is (the app writes all of it), `active` flipped. */
export function itemToggleBody(x) {
  const { id, kind, scope, name, art, colors, source } = x;
  return { id, kind, scope, name, description: x.description ?? '', art, colors, source, requirement: x.requirement ?? 0, days: x.days ?? null, keeps: !!x.keeps, active: !x.active, sort: x.sort ?? 0 };
}

// ---- A family's collection and Anıt (the window's Koleksiyon ve Anıt tab) ------------------------------------------
/** A family's Birlik Anıtı months (its newest 12) and every piece it holds or held, newest first. */
export const monumentQuery = (id) => `/api/app/families/monument?${new URLSearchParams({ id: String(id) })}`;
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
/** "Kasım 2026" from a month's first day ("2026-11-01"). */
export function monthText(season) {
  const m = /^(\d{4})-(\d{2})/.exec(String(season ?? ''));
  return m ? `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : '—';
}
/** This month's first day in Türkiye's time (the Anıt's month, the app's TZ). */
export const thisSeason = (now = Date.now()) => `${new Date(now + 3 * 3_600_000).toISOString().slice(0, 7)}-01`;
/**
 * A month of the Anıt as the window shows it: its name, whether it is still counting (this month), its points, the
 * stage reached ("4/5 · Işık Kulesi"), and each stage with when it was reached (null: not reached).
 */
export function monumentRow(s, now = Date.now()) {
  const stage = Number(s?.stage ?? 0);
  return {
    id: s?.season,
    month: monthText(s?.season),
    current: String(s?.season ?? '').slice(0, 10) === thisSeason(now),
    points: Number(s?.points ?? 0).toLocaleString('tr-TR'),
    stage,
    stageText: stage ? `${stage}/5 · ${stageText(stage)}` : 'Henüz aşama yok',
    done: stage >= 5,
    reached: STAGES.map(([n, name]) => ({ n, name, at: s?.reached?.[String(n)] ? when(s.reached[String(n)]) : null })),
  };
}

/**
 * Where a piece came from, from the app's key: a family's its level, a week, a challenge won, an Anıt stage, a chest,
 * staff; a member's their own level or staff.
 */
export function ownedSourceText(o) {
  const k = String(o?.source ?? '');
  let m;
  if (k === 'level') return 'Aile seviyesi';
  if (k === 'member_level') return 'Kişisel seviye';
  if (k === 'staff') return 'Yönetim verdi';
  if ((m = /^week:(\d{4}-\d{2}-\d{2})$/.exec(k))) return `Haftalık sıralama (${dayText(m[1])} haftası)`;
  if (/^challenge:/.test(k)) return 'Aile Mücadelesi kazandı';
  if ((m = /^chest:(\d)$/.exec(k))) return `Aile Hazinesi: ${chestText(m[1])}`;
  if ((m = /^(\d{4}-\d{2}-\d{2}):(\d)$/.exec(k))) return `Birlik Anıtı: ${monthText(m[1])}, ${m[2]}. aşama (${stageText(m[2])})`;
  const s = o?.item?.source ? sourceOf(o.item.source, o.item.scope) : null;
  return s ? s[2] : k || '—';
}
/** Whether the family holds it now: not taken back, not run out. */
export const holds = (o, now = Date.now()) => !!o && !o.revoked && (!o.until || Date.parse(o.until) > now);
/** [label, badge tone]: taken back, run out, or held. */
export function ownedState(o, now = Date.now()) {
  if (o?.revoked) return ['Geri alındı', 'bad'];
  if (!holds(o, now)) return ['Süresi doldu', 'warn'];
  return ['Ailede', 'ok'];
}
/** Until when: "28.12.2026 00:00 kadar", or "kalıcı". */
export const ownedUntilText = (o) => (o?.until ? `${when(o.until)} kadar` : 'kalıcı');
/**
 * "Geri al" shows to the page's staff (`may`) on a piece not taken back yet, one run out too: the app keeps a worn
 * piece on the family's profile after its days end, and taking it back takes it off.
 */
export const mayRevokePiece = (o, may) => !!may && !!o && !o.revoked;
/** Where the family wears it now ("Sohbet teması"), from the detail's `equipped`; '' for nowhere. */
export const wornAs = (equipped, item) => Object.entries(equipped ?? {}).filter(([, v]) => v && v.id === item).map(([k]) => itemKindText(k)).join(', ');
/** The pieces "Parça ver" offers: the family's, switched on, that it doesn't hold now (run out or taken back ones too). */
export const grantOptions = (items, owned, now = Date.now()) => (items ?? []).filter((x) => x.scope === 'family' && x.active !== false && !(owned ?? []).some((o) => o.item?.id === x.id && holds(o, now)));
/**
 * POST /api/app/families/items/grant's and …/revoke's body: { id, item, reason } (3–300 characters), and `member` (the
 * member's 12-digit ID) for a member's piece; or { error }. `member` undefined: a family's piece.
 */
export function pieceBody(id, item, reason, member) {
  const forMember = member !== undefined;
  const no = forMember ? String(member ?? '').replace(/\D/g, '') : '';
  if (forMember && no.length !== 12) return { error: 'Üyeyi seçin (12 haneli ID)' };
  if (!item) return { error: 'Bir parça seçin' };
  const r = String(reason ?? '').trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  return forMember ? { id: String(id), item: String(item), reason: r, member: no } : { id: String(id), item: String(item), reason: r };
}

// ---- The members' pieces (the monument answer's `memberOwned`) ---------------------------------------------------
/** The member as staff see them: name and 12-digit ID (the app's `person.id` is the ID on their profile, never the account's). */
export const memberWho = (o) => ({ name: o?.person?.name ?? '—', no: o?.person?.id ?? null });
/**
 * Whether the member holds it now, as the app's `valid`: not taken back, not run out, and given in this family or
 * kept from another (a piece that doesn't keep stays with the family it came from).
 */
export const memberHolds = (o, now = Date.now()) => holds(o, now) && (o.here !== false || o.item?.keeps === true);
/** [label, badge tone, what it means]: taken back, run out, left with the family it came from, or held. */
export function memberState(o, now = Date.now()) {
  if (o?.revoked) return ['Geri alındı', 'bad', 'Yönetim geri aldı'];
  if (!holds(o, now)) return ['Süresi doldu', 'warn', 'Parçanın süresi bitti'];
  if (!memberHolds(o, now)) return ['Burada geçmez', '', 'Önceki ailesinden; aileden ayrılınca kalmayan parça o ailede kaldı (üye oraya dönerse geri gelir)'];
  return ['Üyede', 'ok', 'Üyenin koleksiyonunda'];
}
/** The members "Parça ver" may give to: the ones with a 12-digit ID (the app finds a member by it). */
export const memberOptions = (members) => (members ?? []).filter((m) => /^\d{12}$/.test(String(m?.no ?? '')));
/** The pieces "Parça ver" offers a member (`no`): members' pieces, switched on, that they don't hold now. */
export const memberGrantOptions = (items, memberOwned, no, now = Date.now()) =>
  (items ?? []).filter((x) => x.scope === 'member' && x.active !== false && !(memberOwned ?? []).some((o) => o.person?.id === no && o.item?.id === x.id && memberHolds(o, now)));
/** The line under the members' pieces when the app has more than the 300 it sent ('' when not). */
export const memberOwnedMoreText = (d) => (d?.memberOwnedMore ? 'Yalnız en yeni 300 parça gösteriliyor; üyelerin daha eski parçaları var.' : '');
/** The note over the tab when the ecosystem is off in the app ('' when on, or an app that doesn't say). */
export const ecoOffText = (f) => (f?.eco === false ? 'Aile ekosistemi kapalı — Aile ve ilişki › Aile ekosistemi' : '');

// ---- Şüpheli (the app's family-guard.mjs GET /api/admin/families/suspicions, POST …/suspicions/decide,
// …/suspicions/scan; Aile Faz 6) ----------------------------------------------------------------------------------
/** What the scan flags (the app's KIND_NAME, in its order): [kind, name, when (its defaults: Aile ve ilişki › Aile güvenliği)]. */
export const SUSPICION_KINDS = [
  ['shared_device', 'Aynı cihazdan birden çok üye', 'Ailenin birkaç üyesi son 30 günde aynı telefonu kullandı (aynı evden aile de olabilir: inceleyin).'],
  ['join_hop', 'Sık aile değiştirme', 'Son 7 günde birçok kez aileye katıldı (ödül için ya da bir aileyi şişirmek için).'],
  ['gift_ring', 'Karşılıklı büyük hediye', 'Aynı ailenin iki üyesi son 7 günde birbirine her yönde büyük hediye gönderdi (puan için ayarlanmış hediye).'],
  ['reward_hop', 'Birçok ailede görev ödülü', 'Son 30 günde birkaç farklı ailede görev ödülü aldı.'],
];
/** A flag's kind in words: the app's `kindName`, the page's list, or the code. */
export const suspicionKindText = (s) => s?.kindName ?? SUSPICION_KINDS.find(([k]) => k === s?.kind)?.[1] ?? s?.kind ?? '—';
/** A flag's states (the app's family_suspicions.status): [status, name, badge tone, what it means]. */
export const SUSPICION_STATUSES = [
  ['open', 'Bakılacak', 'warn', 'Tarama buldu; yönetim henüz karar vermedi. Hiçbir şey alınmadı.'],
  ['held', 'Bekletilen', 'bad', 'Kişinin bu ailedeki yeni puanları yazılıyor ama eklenmiyor, bekliyor; kişi uygulamada görür ve itiraz yazabilir. Tarama kaydı güncellemeye devam eder.'],
  ['cleared', 'Temizlenen', 'ok', 'Sorun yok sayıldı; bekletme yok. 30 gün kapalı; tarama sonra aynı durumu hâlâ görürse yeniden açılır.'],
  ['reversed', 'Geri alınan', '', 'Kişinin son günlerdeki puanları geri alındı, bekleyenler iptal oldu. 30 gün kapalı; tarama sonra aynı durumu hâlâ görürse yeniden açılır.'],
];
/** Days a decision (cleared, points taken back) stands before the scan may open the same flag again (the app's REOPEN_DAYS). */
export const SUSPICION_REOPEN_DAYS = 30;
export const suspicionStatusOf = (status) => SUSPICION_STATUSES.find(([k]) => k === status) ?? [status, status ?? '—', '', ''];
/** The list's filter: every state, or one. */
export const SUSPICION_FILTERS = [['', 'Tümü'], ...SUSPICION_STATUSES.map(([k, name]) => [k, name])];
/**
 * GET /api/app/families/suspicions, by state and kind (the app's newest 200: held ones with an appeal first, then the
 * latest seen; `more` past them).
 */
export function suspicionQuery(status = '', kind = '') {
  const q = new URLSearchParams();
  if (SUSPICION_STATUSES.some(([k]) => k === status)) q.set('status', status);
  if (SUSPICION_KINDS.some(([k]) => k === kind)) q.set('kind', kind);
  const t = q.toString();
  return `/api/app/families/suspicions${t ? `?${t}` : ''}`;
}
/** The line under the list when the app has more than it sent ('' when not). */
export const suspicionsMoreText = (d) => (d?.more ? 'Yalnız en yeni 200 kayıt gösteriliyor; daha fazlası var: durum ya da tür süzgeciyle daraltın.' : '');

const coins = (v) => `${Number(v ?? 0).toLocaleString('tr-TR')} jeton`;
/**
 * What the scan saw, in words (the app's `detail`, per kind): "3 hesap aynı telefonda", "Son 7 günde 4 kez aileye
 * katıldı", "ID 1048… ile karşılıklı: gönderdiği 25.000 jeton, aldığı 22.400 jeton", "Son 30 günde 3 ailede görev
 * ödülü aldı". A kind the page doesn't know: its fields as they are.
 */
export function suspicionDetail(s) {
  const d = s?.detail && typeof s.detail === 'object' ? s.detail : {};
  switch (s?.kind) {
    case 'shared_device':
      return `Bu ailenin ${Number(d.accounts ?? 0).toLocaleString('tr-TR')} üyesi son 30 günde aynı telefonu kullandı`;
    case 'join_hop':
      return `Son 7 günde ${Number(d.joins ?? 0).toLocaleString('tr-TR')} kez aileye katıldı`;
    case 'gift_ring':
      return `${d.with ? `ID ${d.with}` : 'Bir üye'} ile son 7 günde karşılıklı: gönderdiği ${coins(d.sent)}, aldığı ${coins(d.received)}`;
    case 'reward_hop':
      return `Son 30 günde ${Number(d.families ?? 0).toLocaleString('tr-TR')} farklı ailede görev ödülü aldı`;
    default: {
      const parts = Object.entries(d).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
      return parts.length ? parts.join(', ') : '—';
    }
  }
}

/** A family as the list shows it: "Gece Kuşları [GK] · Aile ID 12" (no tag: the app sends null for a family without one). */
export const suspicionFamilyText = (f) => `${f?.name || 'Aile'}${f?.tag ? ` [${f.tag}]` : ''} · Aile ID ${f?.id ?? '—'}`;
/** Staff's decision in words: "Finance Control · Önder · 30.11.2026 14:05"; null when none yet. */
export const suspicionDecidedText = (s) => (s?.decided ? [s.decided.by ? personText(s.decided.by) : '', when(s.decided.at)].filter(Boolean).join(' · ') : null);

/**
 * The decisions (the app's ACTIONS: the state each leads to) with the page's words: [action, button, the state after].
 * Release only for held points; once reversed, only clear (the app's 409 otherwise).
 */
export const SUSPICION_ACTIONS = [
  ['hold', 'Beklet', 'held'],
  ['release', 'Serbest bırak', 'open'],
  ['reverse', 'Puanları geri al', 'reversed'],
  ['clear', 'Temizle', 'cleared'],
];
/** What staff may decide on a flag in its state: what the app allows and changes something (holding held points again doesn't, nor clearing a cleared flag). */
const ALLOWED = { open: ['hold', 'reverse', 'clear'], held: ['release', 'reverse', 'clear'], cleared: ['hold', 'reverse'], reversed: ['clear'] };
export const suspicionActions = (s, may) => (may ? (ALLOWED[s?.status] ?? []) : []);
/** The days "Puanları geri al" starts with (the app's own when none is sent). */
export const REVERSE_DAYS = '7';
/**
 * POST /api/app/families/suspicions/decide's body: { id, action, reason } (3–300 characters), and `days` (1–30) to take
 * back the points of; or { error } when the app would refuse it.
 */
export function decideBody(id, action, reason, days) {
  if (!SUSPICION_ACTIONS.some(([k]) => k === action)) return { error: 'Karar: beklet, serbest bırak, temizle ya da puanları geri al' };
  const r = String(reason ?? '').trim();
  const bad = tooLong(r, 3, 300, 'Gerekçe');
  if (bad) return { error: bad };
  if (action !== 'reverse') return { id: String(id), action, reason: r };
  const d = intOf(days);
  if (!Number.isSafeInteger(d) || d < 1 || d > 30) return { error: 'Geri alınacak gün sayısı 1–30 olmalı' };
  return { id: String(id), action, reason: r, days: d };
}
/**
 * The toast after a decision: how many movements a reverse took back or cancelled (`reversed`), how many waiting ones
 * a release or a clear added (`released`; none while another flag still holds the person there).
 */
export function decideDone(action, r) {
  const n = (v) => Number(v ?? 0).toLocaleString('tr-TR');
  const added = Number(r?.released ?? 0) ? `; bekleyen ${n(r.released)} puan hareketi eklendi` : '';
  if (action === 'hold') return 'Puanlar bekletiliyor';
  if (action === 'release') return `Serbest bırakıldı${added}; kayıt yeniden bakılacaklarda`;
  if (action === 'reverse') return Number(r?.reversed ?? 0) ? `${n(r.reversed)} puan hareketi geri alındı (bekleyenler iptal)` : 'Geri alınacak ya da bekleyen puan hareketi yoktu; kayıt Geri alınan oldu';
  if (action === 'clear') return `Kayıt temizlendi${added}`;
  return 'Kaydedildi';
}
/** The counts over the list: "Bakılacak 3 · Bekletilen 1". */
export const suspicionCountsText = (c) => `Bakılacak ${Number(c?.open ?? 0).toLocaleString('tr-TR')} · Bekletilen ${Number(c?.held ?? 0).toLocaleString('tr-TR')}`;
/**
 * The toast after "Şimdi tara" (the app's { found, fresh, off, counts }): the scan switched off (nothing ran), or how
 * many are new (or opened again) and how many it saw in all (the open and held ones seen again too).
 */
export function scanDone(r) {
  if (r?.off) return 'Tarama kapalı: hiçbir şey taranmadı (Aile ve ilişki › Aile güvenliği › Şüpheli etkinlik taraması)';
  const n = (v) => Number(v ?? 0).toLocaleString('tr-TR');
  const found = Number(r?.found ?? 0);
  if (!found) return `Tarama bir şey bulmadı · ${suspicionCountsText(r?.counts)}`;
  return `${n(r.fresh)} yeni · bu taramada ${n(found)} kayıt görüldü · ${suspicionCountsText(r.counts)}`;
}

// ---- Points that wait (Faz 6, the Puanlar tab: GET …/families/score's `held`) ------------------------------------
/** A movement written while the person's points are held: not in the totals yet. */
export const heldEvent = (e) => !!e?.held && !e?.reversed;
/** What "bekliyor" means, on the badge and in "Geri al". */
export const HELD_TEXT = 'Kişinin puanları Şüpheli sekmesinde bekletilirken yazıldı: toplamlara henüz eklenmedi. Serbest bırakılınca ya da kayıt temizlenince eklenir; puanları geri alınırsa iptal olur.';
