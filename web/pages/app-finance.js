// Uygulama › finance pages: the Similar Club app's own money work, through its admin API (server/app-admin.ts passes
// each call on as the signed-in panel user; the app checks and records every one). Para çekme and Ajans ödemeleri
// never send money: the money goes from the bank, the page records it. İadeler takes back a store purchase's coins;
// Canlı ayarlar changes what the app does at once, for everyone.
import { Badge, Button, Card, DateRange, ID_HINT, Kpi, Loading, Page, Table, Tabs, act, dateTimeTr, get, html, monthStart, num, personOf, post, showError, toast, today, useApi, useApp, useEffect, usePrompt, useState } from '../lib.js';
import { banRefused, forced, payoutBan } from '../agency-money.js';

const usd = (n) => `$${num(n, 2)}`;
const tlText = (n) => `${num(n, 2)} TL`;
/**
 * What to send in TL: a paid one's own (rate written on it); a started one at the rate fixed when it was started
 * (lockedUsdTry, the app's withdraw.mjs, Dec 2026); else now at the payout rate (Jeton değeri ve kurlar › Ödeme kuru).
 */
const tlOf = (x, rate) => (x.payTl !== null && x.payTl !== undefined ? html`${tlText(x.payTl)}<br /><small class="muted">kur ${num(x.payUsdTry, 2)}</small>` : x.tlNow !== undefined ? html`${tlText(x.tlNow)}<br /><small class="muted">kur ${num(x.lockedUsdTry ?? rate, 2)}${x.lockedUsdTry ? ' (sabit)' : ''}</small>` : '—');
/** A row of filter chips: [value, label] pairs, one on. */
export const Chips = ({ value, options, onChange }) =>
  html`<div class="row gap wrap" style="margin-bottom:10px">${options.map(([k, l]) => html`<button class=${`chip ${value === k ? 'on' : ''}`} onClick=${() => onChange(k)}>${l}</button>`)}</div>`;
const STATUS_BADGE = { pending: 'pending', ready: 'approved', paid: 'paid', rejected: 'rejected', cancelled: 'cancelled', credited: 'active', refunded: 'cancelled' };
const PURCHASE = (p) => html`<${Badge} s=${STATUS_BADGE[p.status]} label=${p.status === 'refunded' ? 'İade edildi' : 'Yüklendi'} />`;
/** A change that went through: a toast, the list read again. */
const done = (list, text) => (ok) => ok && (toast(text), list.reload());

// ---- Para çekme -----------------------------------------------------------------------------------------
const W_STATUS = [
  ['pending', 'Bekleyen'],
  ['paid', 'Ödendi'],
  ['rejected', 'Reddedildi'],
  ['cancelled', 'İptal'],
  ['all', 'Tümü'],
];
/**
 * What staff must see before paying a request (the app's withdraw.mjs, Dec 2026); `block`: the app refuses Ödemeye
 * başla without a written reason. Fields an older app doesn't send are simply missing.
 */
export function payoutWarnings(w) {
  const out = [];
  if (w.banned) out.push({ block: true, text: `Hesap banlı: ${w.banned.reason ?? 'ban'}${w.banned.until ? ` (${dateTimeTr(w.banned.until)} tarihine kadar)` : ' (süresiz)'}` });
  if (w.cashOut && w.cashOut.allowed === false) out.push({ block: true, text: `Şu an para çekemez: ${w.cashOut.why ?? w.cashOut.code}` });
  if (w.holderMatchesId === false) out.push({ text: `Hesap sahibi kimlikteki adla tutmuyor${w.idName ? ` (kimlikte: ${w.idName})` : ''}` });
  if (w.newPayoutAccount && w.status === 'pending') out.push({ text: 'Bu hesaba ilk kez ödeme' });
  if (w.unrecoveredDiamonds > 0) out.push({ text: `İade edilen satın almalardan ${num(w.unrecoveredDiamonds)} elmas geri alınamadı` });
  else if (w.refundedDiamonds > 0) out.push({ text: `İade edilen satın almalardan ${num(w.refundedDiamonds)} elmas hediye almış (geri alındı)` });
  return out;
}

/**
 * Para çekme in numbers (the app's GET /api/admin/withdrawals/summary, Dec 2026): open requests now, and the period's
 * paid and rejected ones, real money only (play money is counted apart in the app's answer). An older app server has no
 * summary (it answers 403, the route isn't in its PANEL_ROUTES, or 404): no cards, the table works as before. `tick`
 * goes up after each Ödemeye başla / Ödendi / Reddet, so the cards are read again with the list.
 */
export function WithdrawalCards({ tick = 0 } = {}) {
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const s = useApi(`/api/app/withdrawals/summary?from=${range.from}&to=${range.to}`, [tick]);
  const thisMonth = range.from === monthStart() && range.to === today();
  if (s.error && (s.error.status === 403 || s.error.status === 404)) return null;
  const r = s.data?.real;
  const play = s.data?.play;
  return html`<div style="margin:0 0 12px">
    <${DateRange} value=${range} onChange=${setRange} />
    ${s.error && html`<p class="muted">Özet okunamadı: ${s.error.message}</p>`}
    ${s.data?.playMoney &&
    html`<p class="note bad">Bu sunucuda test parası var: buradaki talepler ödenemez. Kartlar yalnız gerçek parayı sayar; test parası talepleri: bekleyen ${num(play?.pending.count ?? 0)}, dönemde açılan ${num(play?.requested.count ?? 0)}.</p>`}
    ${r &&
    html`<div class="kpis" style="margin-top:10px">
      <${Kpi} label="Bekleyen" value=${`${num(r.pending.count)} talep`} sub=${`${num(r.pending.diamonds)} elmas · ${usd(r.pending.usd)} · şimdiki kurla ${tlText(r.pending.tl)}`} note="Şu an, dönemden bağımsız" />
      <${Kpi} label="Ödemede" value=${`${num(r.processing.count)} talep`} sub=${`${num(r.processing.diamonds)} elmas · ${tlText(r.processing.tl)} gönderilecek`} note="Ödemeye alınmış, ödendi işaretlenmemiş" tone=${r.processing.count ? 'warn' : ''} />
      <${Kpi} label=${thisMonth ? 'Bu ay ödenen' : 'Dönemde ödenen'} value=${tlText(r.paid.tl)} sub=${`${num(r.paid.count)} talep · ${num(r.paid.diamonds)} elmas · ${usd(r.paid.usd)}`} />
      <${Kpi} label="Reddedilen" value=${`${num(r.rejected.count)} talep`} sub=${`${num(r.rejected.diamonds)} elmas · iptal edilen ${num(r.cancelled.count)}`} note=${`Dönemde açılan ${num(r.requested.count)} talep`} />
    </div>`}
    ${!s.data?.playMoney && play && play.requested.count + play.pending.count + play.processing.count > 0 && html`<p class="muted">Test parası talepleri (ödenemez) ayrı sayılır: dönemde ${num(play.requested.count)}, bekleyen ${num(play.pending.count)}.</p>`}
  </div>`;
}

export function AppWithdrawals() {
  const { can } = useApp();
  const [status, setStatus] = useState('pending');
  const list = useApi(`/api/app/withdrawals?status=${status}`);
  // After a change the list and the cards above it are read again together, so their numbers agree.
  const [tick, setTick] = useState(0);
  const changed = { reload: () => (list.reload(), setTick((t) => t + 1)) };
  // Daha fazla: the app answers 200 a page with nextCursor (Dec 2026); pages read later are kept here until the list
  // is read again. An older app sends no nextCursor: no button, a note when it stopped at 200.
  const [extra, setExtra] = useState({ rows: [], next: undefined, busy: false });
  useEffect(() => setExtra({ rows: [], next: undefined, busy: false }), [status, list.data]);
  const nextCursor = extra.next !== undefined ? extra.next : (list.data?.nextCursor ?? null);
  const more = async () => {
    setExtra((x) => ({ ...x, busy: true }));
    const d = await act(() => get(`/api/app/withdrawals?status=${status}&cursor=${nextCursor}`));
    setExtra((x) => (d ? { rows: [...x.rows, ...d.rows], next: d.nextCursor ?? null, busy: false } : { ...x, busy: false }));
  };
  const [ask, prompt] = usePrompt();
  // Ödemeye başla (the app's withdraw.mjs, Dec 2026): the request is locked before the money leaves the bank, so the
  // person can't cancel it and get the diamonds back meanwhile, and nobody else on staff starts it too. The app checks
  // the person again (ban, may they cash out now); past a warning it goes on only with a written reason (force).
  const start = async (w) => {
    const warn = payoutWarnings(w).filter((x) => x.block);
    if (warn.length) {
      const v = await ask('Yine de ödemeye başla', {
        text: `${warn.map((x) => x.text).join(' · ')}. Parayı yine de gönderecekseniz nedenini yazın (kayda geçer). Talep kilitlenir; ${w.user.name} artık iptal edemez.`,
        label: 'Neden',
        ok: 'Yine de ödemeye başla',
      });
      if (v) done(changed, 'Ödemeye alındı; şimdi parayı gönderin')(await act(() => post('/api/app/withdrawals/start', { id: w.id, force: true, note: v.reason })));
      return;
    }
    if (!confirm(`Talep kilitlenir: ${w.user.name} artık iptal edemez, başka bir yetkili de ödemeye alamaz. Sonra ${tlText(w.tlNow)} tutarını bankadan gönderip Ödendi'ye basın. Devam edilsin mi?`)) return;
    done(changed, 'Ödemeye alındı; şimdi parayı gönderin')(await act(() => post('/api/app/withdrawals/start', { id: w.id })));
  };
  // The TL to send at the payout rate the list was read with; the decision sends that rate back, and a rate changed
  // meanwhile is refused (nothing marked) so the new amount is seen first.
  const paid = async (w) => {
    const to = w.method === 'iban' ? 'bu IBAN’a' : 'bu hesaba';
    // The rate fixed when it was started (the app keeps it); an older app has none: the rate the list was read with.
    const rate = w.lockedUsdTry ?? list.data?.payUsdTry;
    if (!confirm(`Bu düğme para göndermez. Önce ${tlText(w.tlNow)} (${usd(w.usd)} × ödeme kuru ${num(rate, 2)}) tutarını bankanızdan ${w.holder} adına ${to} gönderin:\n\n${w.account}\n\nGönderdiyseniz devam edin; ${w.user.name} ödemenin yapıldığını görür.`)) return;
    done(changed, 'Ödendi olarak işaretlendi')(await act(() => post('/api/app/withdrawals/decide', { id: w.id, approve: true, note: '', payUsdTry: rate })));
    changed.reload();
  };
  // A request someone else on staff started may already be paid: the app refuses it (409); rejecting it anyway is a
  // second, explicit confirmation (force).
  const reject = async (w) => {
    const by = w.processingBy ? ` ${w.processingBy.name ?? 'Bir yetkili'} bu talebi ödemeye aldı: para gönderildiyse reddetmeyin.` : '';
    const v = await ask('Talebi reddet', { text: `${num(w.diamonds)} elmas ${w.user.name} hesabına geri döner. Yazdığınız neden kişiye gösterilir.${by}`, label: 'Neden', ok: 'Reddet' });
    if (!v) return;
    const body = { id: w.id, approve: false, note: v.reason };
    try {
      await post('/api/app/withdrawals/decide', body);
    } catch (e) {
      if (!(e.status === 409 && w.processing)) return showError(e);
      if (!confirm(`${e.message}\n\nPara gönderilmediğinden eminseniz yine de reddedin.`)) return;
      if (!(await act(() => post('/api/app/withdrawals/decide', { ...body, force: true })))) return;
    }
    toast('Reddedildi; elmaslar geri döndü');
    changed.reload();
  };
  return html`<${Page} title="Para çekme" subtitle="Yayıncıların elmas → para talepleri. Para bu panelden gönderilmez: önce Ödemeye başla (talep kilitlenir, kur sabitlenir, kişi iptal edemez), sonra bankadan gönderip Ödendi. Reddedilen talebin elmasları kişiye geri döner. Kişi kendi talebine karar veremez.">
    ${prompt}
    ${can('app.withdrawals') && html`<${WithdrawalCards} tick=${tick} />`}
    <${Chips} value=${status} options=${W_STATUS} onChange=${setStatus} />
    <${Loading} state=${list}>${(d) => html`
      ${d.playMoney && html`<p class="note bad">Bu sunucuda test jetonu açık: test parasından gelen talepler ödenemez, yalnız reddedilebilir.</p>`}
      ${d.twoPerson && html`<p class="muted">İki kişili onay açık: talebi ödemeye alan kişi Ödendi'ye basamaz; havaleyi başka bir yetkili onaylar (Canlı ayarlar › Para çekme sınırları; yalnız Süper yönetici kapatır).</p>`}
      ${d.total !== undefined && html`<p class="muted">${num(d.rows.length + extra.rows.length)} / ${num(d.total)} talep gösteriliyor</p>`}
      ${d.total === undefined && d.rows.length >= 200 && html`<p class="note">İlk 200 talep gösteriliyor; eskileri için uygulama sunucusunun güncellenmesi gerekiyor.</p>`}
      <${Table}
        empty=${status === 'pending' ? 'Bekleyen talep yok' : 'Bu listede talep yok'}
        columns=${[
          { key: 'createdAt', label: 'Tarih', render: (w) => dateTimeTr(w.createdAt) },
          { key: 'user', label: 'Kişi', render: (w) => html`${w.user.name}<br /><small class="muted num">${[w.user.publicNo && `ID ${w.user.publicNo}`, w.user.phone].filter(Boolean).join(' · ') || '—'}</small>` },
          { key: 'diamonds', label: 'Elmas', align: 'right', render: (w) => num(w.diamonds) },
          { key: 'usd', label: 'Tutar', align: 'right', render: (w) => usd(w.usd) },
          { key: 'tl', label: 'Gönderilecek TL', align: 'right', render: (w) => (w.status === 'pending' || w.status === 'paid' ? tlOf(w, d.payUsdTry) : '—') },
          {
            key: 'account',
            label: 'Hesap',
            // Warnings (the app's withdraw.mjs, 26 Nov 2026): other accounts with this IBAN, and from the same internet address.
            render: (w) => html`${w.holder}<br /><small class="num">${w.method === 'iban' ? 'IBAN ' : ''}${w.account}</small>${w.sameIban?.length ? html`<br /><small class="bad" style="color:#c0392b;font-weight:700">⚠ Aynı IBAN: ID ${w.sameIban.join(', ')}</small>` : ''}${w.sameNetwork?.length ? html`<br /><small style="color:#b7791f;font-weight:700">⚠ Aynı ağdan: ID ${w.sameNetwork.slice(0, 5).join(', ')}${w.sameNetwork.length > 5 ? ` +${w.sameNetwork.length - 5}` : ''}</small>` : ''}`,
          },
          {
            key: 'checks',
            label: 'Uyarılar',
            render: (w) => {
              const ws = payoutWarnings(w);
              return ws.length ? ws.map((x) => html`<small style=${`display:block;font-weight:700;color:${x.block ? '#c0392b' : '#b7791f'}`}>⚠ ${x.text}</small>`) : '—';
            },
          },
          {
            key: 'status',
            label: 'Durum',
            render: (w) =>
              html`<${Badge} s=${STATUS_BADGE[w.status]} label=${w.statusLabel} />${w.play ? html` <${Badge} s="warning" label="Test parası" />` : ''}${w.processing ? html`<br /><small class="muted">Ödemeye alındı: ${w.processingBy?.name ?? '—'}${w.processingAt ? `, ${dateTimeTr(w.processingAt)}` : ''}</small>` : ''}`,
          },
          { key: 'note', label: 'Not', render: (w) => w.note || '—' },
          {
            key: 'a',
            label: '',
            render: (w) =>
              w.status === 'pending' &&
              can('app.withdrawals') &&
              html`<span class="row gap">${w.startable && html`<${Button} kind="primary" onClick=${() => start(w)}>${payoutWarnings(w).some((x) => x.block) ? 'Yine de ödemeye başla' : 'Ödemeye başla'}</${Button}>`}${w.payable && html`<${Button} kind="primary" onClick=${() => paid(w)}>Ödendi</${Button}>`}${w.otherStaff && html`<small class="muted">Ödendi'yi başka bir yetkili işaretlesin</small>`}<${Button} kind="danger" onClick=${() => reject(w)}>Reddet</${Button}></span>`,
          },
        ]}
        rows=${[...d.rows, ...extra.rows]}
      />
      ${nextCursor !== null && html`<div class="row" style="margin-top:10px"><${Button} disabled=${extra.busy} onClick=${more}>Daha fazla</${Button}></div>`}`}</${Loading}>
  </${Page}>`;
}

// ---- Ajans ödemeleri ------------------------------------------------------------------------------------
const P_STATUS = [
  ['pending', 'Bekleyen'],
  ['ready', 'Onaylı'],
  ['paid', 'Ödendi'],
  ['rejected', 'Reddedildi'],
  ['cancelled', 'İptal'],
  ['', 'Tümü'],
];
export function AppPayouts() {
  const { can } = useApp();
  const [status, setStatus] = useState('pending');
  const list = useApi(`/api/app/agency/payouts${status ? `?status=${status}` : ''}`);
  const policy = useApi('/api/app/agency/settings');
  const twoPerson = !!policy.data?.values?.payout_policy?.two_person;
  const [ask, prompt] = usePrompt();
  // agency_payouts.amount is diamonds; currency (USD or TRY) is only the currency the agency asked for, usd what the
  // bank sends. Printing the diamonds with that currency read as 1,000× the dollars (numbers audit stats#35).
  const money = (p) => `${num(p.amount)} elmas${p.currency ? ` (istenen: ${p.currency})` : ''}`;
  const decide = (p, action, extra, text) => act(() => post('/api/app/agency/payouts/decide', { payoutId: p.id, action, ...extra })).then(done(list, text));
  // The agency's owner banned (the app's agency-admin.mjs, Dec 2026): Onayla and Ödendi are refused (account_banned)
  // unless sent with force and a written reason, as Para çekme's Ödemeye başla. `why`: the warning to show.
  const STEP = { approve: ['Yine de onayla', 'Onaylandı'], pay: ['Yine de ödendi işaretle', 'Ödendi olarak işaretlendi'] };
  const anyway = async (p, action, extra, why) => {
    const [title, text] = STEP[action];
    const v = await ask(title, { text: `${why}. Parayı yine de gönderecekseniz nedenini yazın; uygulamada kayda geçer.`, label: 'Neden', ok: title });
    if (v) decide(p, action, forced(extra, v.reason), text);
  };
  // Sent without force; the owner banned since the list was read: the same step again, with a reason.
  const send = async (p, action, extra) => {
    try {
      await post('/api/app/agency/payouts/decide', { payoutId: p.id, action, ...extra });
    } catch (e) {
      if (banRefused(e)) return anyway(p, action, extra, e.message.replace(/\.?\s*Parayı gönderme;.*$/, ''));
      return showError(e);
    }
    done(list, STEP[action][1])(true);
  };
  const approve = (p) => {
    const ban = payoutBan(p);
    if (ban) return anyway(p, 'approve', {}, ban);
    if (confirm(`${p.agency.name} için ${money(p)} · ${usd(p.usd)} ödemeye hazır olarak işaretlenir. Para bu adımda gönderilmez.`)) send(p, 'approve', {});
  };
  // The TL at the payout rate the list was read with; the decision sends that rate back (a changed rate is refused).
  const pay = async (p) => {
    const rate = list.data?.payUsdTry;
    const ban = payoutBan(p);
    const v = await ask(ban ? 'Yine de ödendi işaretle' : 'Ödendi olarak işaretle', {
      text: `${ban ? `${ban}. ` : ''}Bu düğme para göndermez. Önce ${tlText(p.tlNow)} (${usd(p.usd)} × ödeme kuru ${num(rate, 2)}) tutarını ${p.agency.name} ajansına bankadan gönderin, sonra havale dekontundaki numarayı yazın. Ajans ödemenin yapıldığını görür.`,
      fields: [
        { name: 'paymentRef', label: 'Dekont numarası', required: true, wide: true },
        ...(ban ? [{ name: 'reason', label: 'Banlı hesaba yine de ödeme nedeni (uygulamada kayda geçer)', type: 'textarea', required: true, wide: true }] : []),
      ],
      ok: ban ? 'Yine de ödendi işaretle' : 'Gönderdim, işaretle',
    });
    if (!v) return;
    const extra = { paymentRef: v.paymentRef, payUsdTry: rate };
    if (ban) decide(p, 'pay', forced(extra, v.reason), STEP.pay[1]);
    else send(p, 'pay', extra);
  };
  const stop = async (p, action) => {
    const v = await ask(action === 'reject' ? 'Ödemeyi reddet' : 'Ödemeyi iptal et', { text: 'Kazanç ajansın çekilebilir bakiyesine geri döner. Yazdığınız neden ajansa gösterilir.', label: 'Neden', ok: action === 'reject' ? 'Reddet' : 'İptal et' });
    if (v) decide(p, action, { note: v.reason }, action === 'reject' ? 'Reddedildi' : 'İptal edildi');
  };
  return html`<${Page} title="Ajans ödemeleri" subtitle="Ajansların komisyon ödeme talepleri: onay, banka havalesinden sonra ödendi işareti, ret ya da iptal. Kendi ajansının ya da kendi talebinin ödemesine kimse karar veremez.">
    ${prompt}
    <p class="note">Ajans sahibi hak edişini uygulamadan bir Jeton Noktası'na da aktarabilir. Bu aktarımlar burada hemen <b>Ödendi</b> görünür ve "Jeton Noktası" diye işaretlidir: TL'yi Jeton Noktası ajansa öder, merkez bir şey göndermez. Açıp kapatmak: Ajanslar › Ağ kuralları › Ödeme kuralları.</p>
    ${twoPerson && html`<p class="note">İki kişili onay açık: onaylayan kişi ödendi işaretleyemez. Bu panelden yapılan bütün işlemler uygulamada aynı hesaptan (Finance Control) sayılır; panelden onaylanan bir ödemenin ödendi işaretini uygulamadaki Yönetim'den başka bir yönetici yapmalıdır.</p>`}
    <${Chips} value=${status} options=${P_STATUS} onChange=${setStatus} />
    <${Loading} state=${list}>${(d) => html`<${Table}
      empty="Bu listede ödeme yok"
      columns=${[
        { key: 'requestedAt', label: 'Talep', render: (p) => html`${dateTimeTr(p.requestedAt)}<br /><small class="muted">${p.requestedBy}</small>` },
        { key: 'agency', label: 'Ajans', render: (p) => html`${p.agency.name}<br /><small class="muted">${p.agency.code}</small>` },
        { key: 'amount', label: 'Tutar', align: 'right', render: (p) => html`${money(p)}<br /><small class="muted">${usd(p.usd)}</small>` },
        { key: 'tl', label: 'Gönderilecek TL', align: 'right', render: (p) => (p.self ? html`—<br /><small class="muted">Para gönderilmez</small>` : p.bank ? html`${tlText(p.payTl)}<br /><small class="muted">Jeton Noktası öder</small>` : ['pending', 'ready', 'paid'].includes(p.status) ? tlOf(p, d.payUsdTry) : '—') },
        {
          key: 'status',
          label: 'Durum',
          render: (p) =>
            html`<${Badge} s=${STATUS_BADGE[p.status]} label=${p.statusLabel} />${p.bank ? html` <${Badge} s="active" label="Jeton Noktası" />` : ''}${p.self ? html` <${Badge} s="active" label="Sahibin hesabına" />` : ''}${p.payable === false ? html` <${Badge} s="warning" label="Test parası" />` : ''}${payoutBan(p) ? html`<small style="display:block;font-weight:700;color:#c0392b">⚠ ${payoutBan(p)}</small>` : ''}`,
        },
        { key: 'approvedBy', label: 'Onaylayan', render: (p) => (p.approvedBy ? html`${p.approvedBy}<br /><small class="muted">${dateTimeTr(p.approvedAt)}</small>` : '—') },
        { key: 'paymentRef', label: 'Dekont', render: (p) => (p.self ? html`Ajans sahibinin elmas hesabına aktarıldı<br /><small class="muted">Para, sahibin para çekme talebiyle çıkar</small>` : p.bank ? html`Jeton Noktası'na aktarıldı<br /><small class="muted">${p.bank.name ?? '—'}${p.bank.no ? html` · <span class="num">${p.bank.no}</span>` : ''}</small>` : p.paymentRef ?? '—') },
        { key: 'note', label: 'Not', render: (p) => p.note || '—' },
        {
          key: 'a',
          label: '',
          render: (p) =>
            can('app.payouts') &&
            html`<span class="row gap">
              ${p.status === 'pending' && html`<${Button} kind="primary" disabled=${p.payable === false} onClick=${() => approve(p)}>${payoutBan(p) ? 'Yine de onayla' : 'Onayla'}</${Button}><${Button} kind="danger" onClick=${() => stop(p, 'reject')}>Reddet</${Button}>`}
              ${p.status === 'ready' && html`<${Button} kind="primary" disabled=${p.payable === false} onClick=${() => pay(p)}>${payoutBan(p) ? 'Yine de ödendi' : 'Ödendi'}</${Button}><${Button} kind="danger" onClick=${() => stop(p, 'cancel')}>İptal</${Button}>`}
            </span>`,
        },
      ]}
      rows=${d.payouts}
    />`}</${Loading}>
  </${Page}>`;
}

/**
 * İade edenler (the app's refunds.mjs, 11 Dec 2026): every store purchase refunded or charged back in the last 90 days,
 * with the buyer to call. Gifts' diamonds aren't locked any more, so a refund mostly can't take them back: staff reach
 * the buyer and write what was said ("İletişime geçildi"). An older app server has no list (404/403): nothing shows.
 */
function RefundFollowUps({ canAct }) {
  const d = useApi('/api/app/purchases/refunds');
  const [ask, prompt] = usePrompt();
  if (d.error && (d.error.status === 403 || d.error.status === 404)) return null;
  const done = async (r) => {
    const v = await ask(`İletişime geçildi · ${r.user.name}`, { text: 'Kişiyle ne konuşuldu? (iade nedeni, sonuç…)', label: 'Not', ok: 'Kaydet' });
    if (!v) return;
    if (await act(() => post('/api/app/purchases/refund-contact', { purchase: r.id, note: v.reason }))) (toast('Kaydedildi'), d.reload(), window.dispatchEvent(new Event('fc-refunds')));
  };
  return html`${prompt}<${Card} title="İade edenler" actions=${d.data && d.data.open > 0 && html`<${Badge} s="pending" label=${`${num(d.data.open)} aranmadı`} />`}>
    <p class="muted">Google Play’de (ya da buradan) iade edilen her paket burada. Kişiyle iletişime geçin, sonra “İletişime geçildi” ile ne konuşulduğunu yazın. Hediye edilmiş elmaslar iadede geri alınamaz; kimde kaldığı satırda yazar.</p>
    <${Loading} state=${d}>${(x) => html`<${Table} dense empty="Son 90 günde iade yok" columns=${[
      { key: 'at', label: 'İade', render: (r) => html`${dateTimeTr(r.refundedAt)}<br /><small class="muted">${r.kind === 'chargeback' ? 'Ters ibraz' : 'İade'} · alındı ${dateTimeTr(r.createdAt)}</small>` },
      { key: 'u', label: 'Kişi', render: (r) => html`${r.user.name}<br /><small class="muted num">${r.user.publicNo ? `ID ${r.user.publicNo}` : '—'}${r.user.phone ? ` · ${r.user.phone}` : ''}</small>` },
      { key: 'p', label: 'Paket', render: (r) => html`${num(r.coins)} jeton${r.priceTl !== null ? html`<br /><small class="muted">${num(r.priceTl, 2)} TL · ${r.platform}</small>` : ''}` },
      { key: 'b', label: 'Geri alınan', align: 'right', render: (r) => `${num(r.coinsBack)} jeton` },
      { key: 'k', label: 'Geri alınamayan elmas', render: (r) => (r.unrecoveredDiamonds > 0 ? html`<strong class="num">${num(r.unrecoveredDiamonds)}</strong>${r.keptBy.map((k) => html`<br /><small class="muted">${k.name}${k.publicNo ? ` · ID ${k.publicNo}` : ''}: ${num(k.diamonds)}</small>`)}` : '—') },
      { key: 'c', label: 'Takip', render: (r) => (r.contacted ? html`<${Badge} s="approved" label="İletişime geçildi" /><br /><small class="muted">${r.contacted.by ?? '—'} · ${dateTimeTr(r.contacted.at)}</small><br /><small>${r.contacted.note}</small>` : canAct ? html`<${Button} onClick=${() => done(r)}>İletişime geçildi</${Button}>` : html`<${Badge} s="pending" label="Aranmadı" />`) },
    ]} rows=${x.refunds} />`}</${Loading}>
  </${Card}>`;
}

// ---- İadeler ve cüzdan denetimi -------------------------------------------------------------------------
export function AppRefunds() {
  const { can } = useApp();
  const [tab, setTab] = useState('purchases');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [who, setWho] = useState('');
  const [user, setUser] = useState('');
  const list = useApi(tab === 'purchases' ? `/api/app/purchases${search ? `?q=${encodeURIComponent(search)}` : ''}` : null);
  const audit = useApi(tab === 'wallet' && user ? `/api/app/wallet/audit?user=${encodeURIComponent(user)}` : null);
  const showWallet = async (e) => {
    e.preventDefault();
    const p = await act(() => personOf(who));
    if (p) setUser(p.id);
  };
  const refund = async (p) => {
    if (!confirm(`${p.user.name} · ${num(p.coins)}${p.bonus ? ` + ${num(p.bonus)}` : ''} jeton${p.priceTl ? ` · ${num(p.priceTl, 2)} TL` : ''}\n\nHarcanmamış jetonlar geri alınır, ajans komisyonu düşülür; hediye edilmiş elmaslar kişide kalır. Para iadesini mağaza yapar. Geri alınamaz.`)) return;
    try {
      const r = await post('/api/app/purchases/refund', { purchase: p.id });
      toast(`${num(r.coins)} jeton, ${num(r.diamonds)} elmas geri alındı${r.unrecoveredDiamonds ? ` (${num(r.unrecoveredDiamonds)} elmas çekildiği için alınamadı)` : ''}`);
      list.reload();
    } catch (e) {
      showError(e);
    }
  };
  const sync = async () => {
    if (!confirm('Google Play’de son 30 günde iade edilen alımlar okunur. Bulunanların harcanmamış jetonları hemen geri alınır ve İade edenler listesine düşer.')) return;
    try {
      const r = await post('/api/app/purchases/voided-sync', {});
      toast(`${num(r.checked)} iade okundu, ${num(r.refunded)} alım geri alındı${r.unknown ? `, ${num(r.unknown)} tanınmadı` : ''}`);
      list.reload();
    } catch (e) {
      showError(e);
    }
  };
  return html`<${Page} title="İadeler ve cüzdan" subtitle="Google Play iadelerinin takibi (kişiyle iletişim), mağaza alımlarının iadesi ve bir hesabın cüzdan dökümü (itirazlar için).">
    <${Tabs} tabs=${[['purchases', 'Mağaza alımları'], ['wallet', 'Cüzdan denetimi']]} value=${tab} onChange=${setTab} />
    ${tab === 'purchases' && html`
      <${RefundFollowUps} canAct=${can('app.refunds')} />
      <form class="row gap" style="margin:10px 0" onSubmit=${(e) => (e.preventDefault(), setSearch(text.trim()))}>
        <input value=${text} onInput=${(e) => setText(e.target.value)} placeholder="Alım no, mağaza sipariş no ya da kişinin ID’si" title=${ID_HINT} style="min-width:320px" />
        <button class="btn" type="submit">Ara</button>
        ${search && html`<${Button} kind="ghost" onClick=${() => (setText(''), setSearch(''))}>Temizle</${Button}>`}
      </form>
      <${Loading} state=${list}>${(d) => html`
        <${Card} title="Google Play iadeleri" actions=${can('app.refunds') && d.googleSync.enabled && html`<${Button} onClick=${sync}>Şimdi kontrol et</${Button}>`}>
          <p class="muted">${d.googleSync.enabled ? `Her ${d.googleSync.everyMin} dakikada bir kendiliğinden okunur. Son başarılı okuma: ${d.googleSync.lastOkAt ? dateTimeTr(d.googleSync.lastOkAt) : 'yok'}.` : 'Google Play bağlantısı ayarlı değil.'}${d.googleSync.lastError ? html` <span class="badge bad">${d.googleSync.lastError}</span>` : ''}</p>
        </${Card}>
        <${Table}
          empty=${search ? 'Bu aramayla alım bulunamadı' : 'Henüz alım yok'}
          columns=${[
            { key: 'createdAt', label: 'Tarih', render: (p) => html`${dateTimeTr(p.createdAt)}<br /><small class="muted">#${p.id}</small>` },
            { key: 'user', label: 'Hesap', render: (p) => html`${p.user.name}<br /><small class="muted num">${p.user.publicNo ? `ID ${p.user.publicNo}` : '—'}</small>` },
            { key: 'productId', label: 'Ürün', render: (p) => html`${p.productId}<br /><small class="muted">${p.platform}${p.sandbox ? ' · test' : ''} · ${p.transactionId}</small>` },
            { key: 'coins', label: 'Jeton', align: 'right', render: (p) => `${num(p.coins)}${p.bonus ? ` + ${num(p.bonus)}` : ''}` },
            { key: 'priceTl', label: 'Fiyat', align: 'right', render: (p) => (p.priceTl === null ? '—' : `${num(p.priceTl, 2)} TL`) },
            { key: 'status', label: 'Durum', render: PURCHASE },
            { key: 'a', label: '', render: (p) => p.status === 'credited' && can('app.refunds') && html`<${Button} kind="danger" onClick=${() => refund(p)}>İade et</${Button}>` },
          ]}
          rows=${d.purchases}
        />`}</${Loading}>`}
    ${tab === 'wallet' && html`
      <form class="row gap" style="margin:10px 0" onSubmit=${showWallet}>
        <input value=${who} onInput=${(e) => setWho(e.target.value)} placeholder="Kişinin ID’si" title=${ID_HINT} style="min-width:360px" />
        <button class="btn" type="submit">Göster</button>
      </form>
      ${user && html`<${Loading} state=${audit}>${(a) => html`
        <div class="kpis">
          <${Kpi} label="Hesap" value=${a.user.name} sub=${a.user.publicNo ? `ID ${a.user.publicNo}` : '—'} />
          <${Kpi} label="Jeton" value=${num(a.user.coins)} sub=${`partilerde ${num(a.user.coinsInLots)}${a.user.gameCents ? ` · oyun kuruşu ${num(a.user.gameCents / 100, 2)}` : ''}`} note=${a.user.gameCents ? 'Oyun kuruşu: TingU oyunlarında 1 jetonun altında kalan kazanç; yalnız oyun ekranında görünür' : undefined} />
          <${Kpi} label="Elmas" value=${num(a.user.diamonds)} sub=${`çekilebilir ${num(a.user.withdrawable)} · kilitli ${num(a.user.locked)}`} />
        </div>
        <${Card} title="Mağaza alımları"><${Table} dense empty="Alım yok" columns=${[
          { key: 'created_at', label: 'Tarih', render: (p) => dateTimeTr(p.created_at) },
          { key: 'product_id', label: 'Ürün', render: (p) => `${p.product_id} (${p.platform})` },
          { key: 'coins', label: 'Jeton', align: 'right', render: (p) => `${num(p.coins)}${p.bonus ? ` + ${num(p.bonus)}` : ''}` },
          { key: 'status', label: 'Durum', render: PURCHASE },
        ]} rows=${a.purchases} /></${Card}>
        <${Card} title="Hareketler (son)"><${Table} dense empty="Hareket yok" columns=${[
          { key: 'created_at', label: 'Tarih', render: (l) => dateTimeTr(l.created_at) },
          { key: 'currency', label: 'Birim', render: (l) => ({ coin: 'Jeton', diamond: 'Elmas', game: 'Oyun jetonu' })[l.currency] ?? l.currency },
          { key: 'amount', label: 'Tutar', align: 'right', render: (l) => num(l.amount) },
          { key: 'balance', label: 'Bakiye', align: 'right', render: (l) => num(l.balance) },
          { key: 'reason', label: 'Neden' },
        ]} rows=${a.ledger} /></${Card}>`}</${Loading}>`}`}
  </${Page}>`;
}

// ---- Sunucu durumu ----------------------------------------------------------------------------------
export function AppReports() {
  const alerts = useApi('/api/app/alerts');
  const sync = useApi('/api/app/finance-sync');
  return html`<${Page} title="Sunucu durumu" subtitle="Uygulama sunucusunun uyarıları ve bu panele veri gönderimi.">
    <${Card} title="Uyarılar"><${Loading} state=${alerts}>${(a) => html`<${Table} empty="Uyarı yok" columns=${[
      { key: 'code', label: 'Kod' },
      { key: 'message', label: 'Açıklama' },
      { key: 'value', label: 'Değer', render: (w) => JSON.stringify(w.value) },
      { key: 'threshold', label: 'Eşik', render: (w) => JSON.stringify(w.threshold) },
    ]} rows=${a.warnings} />`}</${Loading}></${Card}>
    <${Card} title="Bu panele veri gönderimi"><${Loading} state=${sync}>${(s) => html`<div class="kpis">
      <${Kpi} label="Durum" value=${s.enabled ? 'Açık' : 'Kapalı'} />
      <${Kpi} label="Geride kalan kayıt" value=${num(s.behind)} sub=${`son gönderilen #${num(s.lastId)}`} />
      <${Kpi} label="Son başarılı tur" value=${s.lastOkAt ? dateTimeTr(s.lastOkAt) : '—'} />
      <${Kpi} label="Bekleyen ret" value=${num(s.failed)} sub=${s.lastError ?? ''} />
    </div>`}</${Loading}></${Card}>
  </${Page}>`;
}
