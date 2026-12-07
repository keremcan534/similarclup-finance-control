// Uygulama › Takvim ve Özel Günler (web/pages/app-calendar.js)'s pure helpers, apart from the page so the panel's tests
// read them without a browser: dates in Turkey's time, the words for a date rule and a state, the bulk date import.

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const MONTHS_LONG = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi'];
const TR = 3 * 3_600_000;
const DAY = 86_400_000;

/** Turkey's calendar day of an ISO time: 'YYYY-MM-DD'. */
export const trDay = (iso) => new Date(Date.parse(iso) + TR).toISOString().slice(0, 10);
/** "29 Eki" (with the year when `year`). */
export function dayText(iso, year = false) {
  const [y, m, d] = trDay(iso).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${year ? ` ${y}` : ''}`;
}
/** A window [start, end) as its days: "29 Eki" for one day, "22 Kas – 21 Ara" for more (the end is exclusive). */
export function spanText(startIso, endIso, year = false) {
  if (!startIso || !endIso) return '—';
  const last = new Date(Date.parse(endIso) - DAY).toISOString();
  const a = dayText(startIso, year);
  const b = dayText(last, year);
  return a === b ? a : `${a} – ${b}`;
}
/** Days from now to an ISO time, rounded up (0: today or past). */
export const daysUntil = (iso, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY));

/** A date rule in words. */
export function ruleText(model, rule) {
  const days = rule?.days > 1 ? ` (${rule.days} gün)` : '';
  switch (model) {
    case 'fixed':
      return `Her yıl ${rule.day} ${MONTHS_LONG[rule.month - 1]}${days}`;
    case 'nth':
      return `Her yıl ${MONTHS_LONG[rule.month - 1]} ayının ${rule.nth === -1 ? 'son' : `${rule.nth}.`} ${WEEKDAYS[rule.weekday]} günü${days}`;
    case 'range':
      return `Her yıl ${rule.from.day} ${MONTHS_LONG[rule.from.month - 1]} – ${rule.to.day} ${MONTHS_LONG[rule.to.month - 1]}`;
    case 'yearly':
      return `Her yıl değişir; yıllık tarih kaydından${days}`;
    case 'once':
      return `Bir kez: ${rule.start.split('-').reverse().join('.')}${days}`;
    default:
      return '—';
  }
}

/** The server's states (calendar-rules.mjs stateOf) as the panel names them: [words, badge tone]. */
export const STATES = {
  active: ['Yayında', 'ok'],
  announced: ['Duyuruda', 'info'],
  upcoming: ['Planlandı', 'info'],
  ended: ['Bu yıl bitti', 'muted'],
  nodate: ['Tarih yok', 'warn'],
  draft: ['Taslak', 'muted'],
  paused: ['Duraklatıldı', 'warn'],
  archived: ['Arşiv', 'muted'],
};

/** The list's filter: which categories each choice shows. */
export const GROUPS = [
  ['all', 'Tümü', null],
  ['burc', 'Burçlar', ['burc']],
  ['ozel', 'Özel günler', ['resmi', 'milli', 'uluslararasi', 'kulturel', 'festival']],
  ['dini', 'Dinî günler', ['dini']],
  ['anma', 'Anma günleri', ['anma']],
  ['similar', 'SimilarClub ve kampanya', ['similar', 'yildonumu', 'kampanya']],
];

/** The burç symbol of an event's key ('burc-yay' → ♐), '' for others. */
export const SYMBOLS = { koc: '♈', boga: '♉', ikizler: '♊', yengec: '♋', aslan: '♌', basak: '♍', terazi: '♎', akrep: '♏', yay: '♐', oglak: '♑', kova: '♒', balik: '♓' };
export const symbolOf = (key) => (typeof key === 'string' && key.startsWith('burc-') ? (SYMBOLS[key.slice(5)] ?? '') : '');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * The bulk import's lines: "etkinlik;yıl;tarih;gün;kaynak" (gün may be empty: the event's own), ; or tab or , between.
 * Empty lines and lines starting with # are skipped. → { rows, errors } (errors: "3. satır: …").
 */
export function parseDateRows(text, verified) {
  const rows = [];
  const errors = [];
  String(text ?? '')
    .split(/\r?\n/)
    .forEach((line, i) => {
      const t = line.trim();
      if (!t || t.startsWith('#')) return;
      const parts = t.split(/ *[;\t] */).length >= 3 ? t.split(/ *[;\t] */) : t.split(/\s*,\s*/);
      const [event, year, startsOn, days, ...source] = parts;
      const where = `${i + 1}. satır`;
      const y = Number(year);
      if (!event) return errors.push(`${where}: etkinlik yok`);
      if (!Number.isInteger(y) || y < 2020 || y > 2100) return errors.push(`${where}: yıl 2020–2100 olmalı`);
      if (!DATE.test(startsOn ?? '')) return errors.push(`${where}: tarih YYYY-AA-GG olmalı`);
      const d = days === undefined || days === '' ? undefined : Number(days);
      if (d !== undefined && !(Number.isInteger(d) && d >= 1 && d <= 62)) return errors.push(`${where}: gün sayısı 1–62 olmalı`);
      const src = source.join(', ').trim();
      if (src.length < 2) return errors.push(`${where}: kaynak yazın (ör. Diyanet dinî günler tablosu)`);
      rows.push({ event, year: y, startsOn, ...(d !== undefined ? { days: d } : {}), source: src, verified: verified === true });
    });
  return { rows, errors };
}

/** The month (0–11) an event's real day falls in this time, or null without a date. */
export const monthOf = (ev) => (ev.occurrence ? Number(trDay(ev.occurrence.realStart).slice(5, 7)) - 1 : null);
