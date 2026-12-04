// Jeton Noktası pages' wording and figures, kept apart from the pages (no DOM, no preact) so tests read them as they are.
// The app's jeton.mjs: POST /api/admin/jeton/wholesale (a price of 0 is allowed: free coins, a promotion in finance),
// GET /api/admin/jeton/summary (per bank and in total, for a period).

/** The warning a wholesale at 0 TL carries: those coins are given free, and finance books them as such. Empty otherwise. */
export const freeWholesaleNote = (priceTl) =>
  Number(priceTl) === 0 ? 'Fiyat 0 TL: bu jetonlar ücretsiz verilmiş sayılır. Finansa satış olarak değil, ücretsiz jeton (promosyon) olarak yazılır.' : '';

/** What "Jeton üret" asks before anything moves: how many coins, at what price, to whom; the 0 TL warning when it applies. */
export function wholesaleConfirm(coins, priceTl, who, { num, tl }) {
  const free = freeWholesaleNote(priceTl);
  return `${num(coins)} jeton, ${tl(priceTl)} fiyatla ${who} hesabına üretilecek.${free ? ` ${free}` : ''} Onaylıyor musun?`;
}

/** What "Geri al" on a wholesale says: the unsold part leaves the account, what was sold or loaded stays. */
export const wholesaleReverseText = (w, { num }) =>
  `#${w.id}: ${num(w.coins)} jeton üretilmişti, ${num(w.unsold)} jetonu hâlâ hesapta. Geri alınca bu kadarı hesaptan düşer ve finansa o üretimin payı kadar iadesi yazılır; satılmış ya da yüklenmiş olan alıcıda kalır.`;

/**
 * The TL of the loads taken back in a period (loadsBack.tl: the share of each load's TL that came back with its coins),
 * and what the banks kept (net); null when the app is older and doesn't send it.
 */
export function loadsTl(x) {
  const back = typeof x.loadsBack?.tl === 'number' ? x.loadsBack.tl : null;
  return { back, net: back === null ? null : Math.round((x.loads.tl - back) * 100) / 100 };
}

/** The KPI cards of a summary's total (the app's GET /api/admin/jeton/summary `total`). */
export function summaryCards(t, { num, tl }) {
  const { back, net } = loadsTl(t);
  const loadsBack = t.loadsBack.count ? ` · ${num(t.loadsBack.coins)} jeton${back !== null ? ` (${tl(back)})` : ''} geri alındı${net !== null ? ` · net ${tl(net)}` : ''}` : '';
  return [
    { label: 'Kullanıcıya satılan jeton', value: num(t.sold.coins), sub: `${num(t.sold.count)} satış` },
    { label: 'Yönetim yüklemesi', value: num(t.loads.coins - t.loadsBack.coins), sub: `${num(t.loads.count)} yükleme · ${tl(t.loads.tl)} alındı${loadsBack}` },
    { label: 'Yayıncılardan alınan elmas', value: num(t.diamondBuys.diamonds), sub: `${num(t.diamondBuys.count)} bozdurma · ${tl(t.diamondBuys.tl)} ödenecek` },
    { label: 'Alınan stok (üretim)', value: num(t.wholesale.coins - t.wholesaleBack.coins), sub: `${tl(t.wholesale.tl - t.wholesaleBack.tl)}${t.wholesaleBack.count ? ` · ${num(t.wholesaleBack.coins)} jeton geri alındı` : ''}` },
    { label: 'Bankalardaki jeton (bugün)', value: num(t.coins), sub: `${num(t.diamonds)} elmas` },
  ];
}
