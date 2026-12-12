// Ajans ödemeleri and Ajans merkezi › Rapor: what the app's agency-admin.mjs answers since Dec 2026, in the pages'
// words. Pure (no page imports), so it is tested in node (tests/ajans-sayfalari.test.ts).

/** A time from the app (UTC) as Türkiye reads it (UTC+3 all year): 09.12.2026 21:30. */
const trTime = (v) => {
  const d = new Date(Date.parse(v) + 3 * 3_600_000).toISOString();
  return `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)} ${d.slice(11, 16)}`;
};
const dia = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

/**
 * The warning on an open payout that the app refuses Onayla (and Ödendi) for unless they go with force and a written
 * reason: its agency owner is banned now (the list's `banned`), or the app's security review holds it (Ödeme güvenliği,
 * Dec 2026: `underReview` and the reasons in `review`). An older app sends neither. null: nothing to warn about.
 */
export function payoutBan(p) {
  if (p?.status !== 'pending' && p?.status !== 'ready') return null;
  const out = [];
  const b = p.banned;
  if (b) out.push(`Ajans sahibinin hesabı banlı: ${b.reason || 'ban'} (${b.until ? `${trTime(b.until)} tarihine kadar` : 'süresiz'})`);
  if (p.underReview) {
    const why = (Array.isArray(p.review) ? p.review : []).map((x) => x?.text).filter(Boolean).join('; ');
    out.push(`Güvenlik incelemesi${why ? `: ${why}` : ''}`);
  }
  return out.length ? out.join(' · ') : null;
}

/** A decision's body sent anyway: the app's force with the staff member's reason (it goes into the app's audit). */
export const forced = (extra, reason) => ({ ...extra, force: true, note: String(reason ?? '').trim() });

/**
 * The app refused a decision that goes on with a written reason: the owner is banned, or the payout is under the app's
 * security review (the panel passes the app's code on as details.app_code).
 */
export const banRefused = (e) => e?.status === 409 && ['account_banned', 'under_review'].includes(e?.details?.app_code);

/**
 * The platform's cards of an agency report's totals. A newer app: platformPays (what the platform pays for the
 * range's income: the streamers' base + the agencies' commission + the BD's share) and levelPendingBase (income of weeks
 * still open, whose level top-up comes when the week closes); its platformKeeps is null (not knowable there) and is
 * not shown. An older app: platformKeeps, as before.
 */
export function platformFigures(t) {
  const out = [];
  if (t?.platformPays !== undefined && t?.platformPays !== null)
    out.push({ label: 'Platformun ödediği', diamonds: t.platformPays, usd: t.usd?.platformPays ?? null, sub: 'yayıncılara matrah + ajans komisyonu + BD payı' });
  if (t?.platformKeeps !== undefined && t?.platformKeeps !== null) out.push({ label: 'Platforma kalan', diamonds: t.platformKeeps, usd: null, sub: null });
  if (Number(t?.levelPendingBase) > 0)
    out.push({ label: 'Seviye farkı bekleyen matrah', diamonds: t.levelPendingBase, usd: null, sub: 'haftası kapanmamış gelir: ajansın seviye farkı hafta kapanınca eklenir' });
  return out;
}

/** Özet's line under the 30-day commission: the base of weeks still open (levelPendingBase30), or null for none. */
export const levelPendingText = (n) => (Number(n) > 0 ? `seviye farkı bekleyen ${dia(n)} elmas matrah (hafta kapanınca eklenir)` : null);
