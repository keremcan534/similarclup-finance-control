// Para › Coins Bank (web mağaza): the app's web coin store (cix server/api/web-store-admin.mjs, docs/WEB_MAGAZA.md).
// Sales and refunds (real and test money apart), orders and one order's whole history, the money actions that need a
// second person, reviews of coins already spent, packages and prices, the store's settings and limits, the package
// links for WhatsApp, and the webhook and audit records. The app decides everything: this page only shows and asks.
// Every change asks for a fresh proof of who you are (Kimliğimi doğrula: password and code, auth.ts stepUp) and the
// app asks a confirmation of anything that loosens a safeguard (web/coins-bank.js sendWith).
import { Button, Card, Kpi, Loading, MiniChart, Modal, Page, Table, Tabs, act, dateTimeTr, get, html, num, post, qs, toast, useApi, useApp, useEffect, usePrompt, useState } from '../lib.js';
import {
  ACTION_STATE_TR,
  CLOSED_TR,
  FAIL_TR,
  FLAG_TR,
  HOLD_TR,
  HOOK_TR,
  LIMIT_TR,
  PROVIDER_TR,
  REVIEW_TR,
  STATUS_TONE,
  STATUS_TR,
  changesOf,
  formOf,
  kurusIn,
  kurusOut,
  saveCsv,
  sendWith,
  tl,
  waShare,
} from '../coins-bank.js';

const TABS = [
  ['ozet', 'Özet'],
  ['siparisler', 'Siparişler'],
  ['onaylar', 'Onay bekleyenler'],
  ['incelemeler', 'İncelemeler'],
  ['paketler', 'Paketler'],
  ['ayarlar', 'Ayarlar'],
  ['baglantilar', 'Bağlantılar'],
  ['kayitlar', 'Kayıtlar'],
];
const statusBadge = (s) => html`<span class=${`badge ${STATUS_TONE[s] ?? 'muted'}`}>${STATUS_TR[s] ?? s}</span>`;
const testBadge = (sandbox) => (sandbox ? html`<span class="badge muted" title="Test sağlayıcısı: oyun parası, ödeme yapılamaz">test</span>` : null);

export function AppCoinsBank() {
  const { can } = useApp();
  const [tab, setTab] = useState('ozet');
  const [order, setOrder] = useState(null);
  const [ask, prompt] = usePrompt();
  const rights = { manage: can('app.store_manage'), money: can('app.store_money') };

  // The app wants a proof of who you are from the last 10 minutes: the password and the phone's code, on this session.
  const stepUp = async () => {
    const v = await ask('Kimliğinizi doğrulayın', {
      text: 'Coins Bank’ta değişiklik yapmak için son 10 dakika içinde parolanızı ve doğrulama kodunuzu girmiş olmanız gerekir.',
      fields: [
        { name: 'password', label: 'Parola', type: 'password', required: true },
        { name: 'code', label: 'Doğrulama kodu (telefondaki uygulama)', type: 'text', hint: 'İki adımlı doğrulama kuruluysa' },
      ],
      ok: 'Doğrula',
    });
    if (!v) return false;
    return !!(await act(() => post('/api/auth/step-up', { password: v.password, ...(v.code ? { code: String(v.code).trim() } : {}) })));
  };
  const confirmIt = async (message) => !!(await ask('Onay gerekiyor', { text: `${message}. Değişiklik gerekçesiyle birlikte kayda geçer.`, fields: [], ok: 'Onaylıyorum' }));
  /** Sends a change (`call(extra)`), with the step-up and the confirmation the app may ask for; null when stopped. */
  const send = (call) => act(() => sendWith(call, { stepUp, confirmIt }));
  const tools = { ask, send, rights, open: setOrder };

  return html`<${Page}
    title="Coins Bank (web mağaza)"
    subtitle="Web mağazasının satışları, siparişleri, paketleri ve ayarları. Ödeme sağlayıcının sayfasında yapılır; jeton yalnız sağlayıcı ödemeyi doğrulayınca yüklenir. İade, ters ibraz ve elle yükleme iki kişiyle yapılır: biri ister, başka biri onaylar. Her değişiklik için kimliğinizi yeniden doğrularsınız."
  >
    ${prompt}
    <${Tabs} tabs=${TABS} value=${tab} onChange=${setTab} />
    ${tab === 'ozet' && html`<${Summary} ...${tools} go=${setTab} />`}
    ${tab === 'siparisler' && html`<${Orders} ...${tools} />`}
    ${tab === 'onaylar' && html`<${Actions} ...${tools} />`}
    ${tab === 'incelemeler' && html`<${Reviews} ...${tools} />`}
    ${tab === 'paketler' && html`<${Packages} ...${tools} />`}
    ${tab === 'ayarlar' && html`<${Settings} ...${tools} />`}
    ${tab === 'baglantilar' && html`<${Links} />`}
    ${tab === 'kayitlar' && html`<${Records} ...${tools} />`}
    ${order && html`<${OrderView} no=${order} onClose=${() => setOrder(null)} ...${tools} />`}
  </${Page}>`;
}

// --- Özet ---------------------------------------------------------------------------------------------------------
function Summary({ ask, send, go }) {
  const d = useApi('/api/app/store/summary');
  const stop = async (on) => {
    const v = await ask(on ? 'Acil durdur' : 'Acil durdurmayı kaldır', {
      text: on
        ? 'Mağaza hemen yeni sipariş almaz; bu arada gelen ödemeler yüklenmez, incelemeye bekletilir.'
        : 'Mağaza yeniden sipariş alır. Yalnız Süper yönetici kaldırabilir; bekletilen ödemeler kendiliğinden yüklenmez.',
      label: 'Neden',
    });
    if (!v) return;
    const r = await send((extra) => post('/api/app/store/emergency', { on, reason: v.reason, ...extra }));
    if (r) (toast(on ? 'Mağaza acil durduruldu' : 'Acil durdurma kaldırıldı'), d.reload());
  };
  return html`<${Loading} state=${d}>${(x) => {
    const st = x.store;
    const p = x.periods;
    const c = x.counts;
    return html`
      <${Card}
        title="Mağazanın durumu"
        actions=${st.emergencyStop
          ? html`<${Button} kind="primary" onClick=${() => stop(false)}>Acil durdurmayı kaldır</${Button}>`
          : html`<${Button} kind="danger" onClick=${() => stop(true)}>Acil durdur</${Button}>`}
      >
        <p>
          ${st.open ? html`<span class="badge ok">Satışta</span>` : html`<span class="badge bad">Kapalı</span>`}
          ${' '}${st.open ? (st.sandbox ? 'Test sağlayıcısıyla (oyun parası; gerçek ödeme alınmaz)' : 'Gerçek ödeme alınıyor') : (CLOSED_TR[st.reason] ?? st.reason)}
        </p>
        ${st.emergencyStop && html`<p class="muted">Acil durdurma açık: yeni sipariş yok, gelen ödemeler bekletiliyor.</p>`}
      </${Card}>
      <div class="kpis">
        <${Kpi} label="Bugün satış (gerçek)" value=${tl(p.today.real.grossKurus)} sub=${`${num(p.today.real.sales)} sipariş · ${num(p.today.real.coins)} jeton`} />
        <${Kpi} label="7 gün net (gerçek)" value=${tl(p.week.real.netKurus)} sub=${`${num(p.week.real.sales)} satış · ${num(p.week.real.refunds)} iade`} />
        <${Kpi} label="30 gün net (gerçek)" value=${tl(p.month.real.netKurus)} sub=${`İade ${tl(p.month.real.refundedKurus)} · ters ibraz ${num(p.month.real.chargebacks)}`} />
        <${Kpi} label="30 gün test satışı" value=${num(p.month.test.sales)} sub=${`${tl(p.month.test.grossKurus)} (oyun parası)`} />
      </div>
      <div class="kpis">
        <${Kpi} label="Ödeme bekleyen" value=${num(c.pending)} onClick=${() => go('siparisler')} />
        <${Kpi} label="Bekletilen ödeme" value=${num(c.held)} tone=${c.held ? 'warn' : ''} onClick=${() => go('siparisler')} />
        <${Kpi} label="İkinci onay bekleyen" value=${num(c.pendingActions)} tone=${c.pendingActions ? 'warn' : ''} onClick=${() => go('onaylar')} />
        <${Kpi} label="Açık inceleme" value=${num(c.openReviews)} tone=${c.openReviews ? 'warn' : ''} onClick=${() => go('incelemeler')} />
        <${Kpi} label="Reddedilen bildirim (24 saat)" value=${num(c.rejectedWebhooks24h)} tone=${c.rejectedWebhooks24h ? 'bad' : ''} onClick=${() => go('kayitlar')} />
        <${Kpi} label="Riskli sipariş (7 gün)" value=${num(c.riskyOrders7d)} onClick=${() => go('siparisler')} />
      </div>
      <${Card} title="Son 30 gün (yüklenen satışlar)">
        <${MiniChart}
          series=${x.series.map((s) => ({ date: s.day, real: s.realKurus, test: s.testKurus }))}
          keys=${[
            { key: 'real', label: 'Gerçek', cur: 'TRY' },
            { key: 'test', label: 'Test', cur: 'TRY' },
          ]}
        />
      </${Card}>`;
  }}</${Loading}>`;
}

// --- Siparişler ---------------------------------------------------------------------------------------------------
function Orders({ ask, send, open }) {
  const [f, setF] = useState({ status: '', sandbox: '', q: '' });
  const [before, setBefore] = useState(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const [person, setPerson] = useState(null);
  const d = useApi(`/api/app/store/orders${qs({ ...f, before })}`);
  const set = (k, v) => (setBefore(null), setF((x) => ({ ...x, [k]: v })));
  const csv = async () => {
    if (!range.from || !range.to) return toast('Rapor için başlangıç ve bitiş tarihi seçin', 'error');
    const r = await send(() => get(`/api/app/store/orders-csv${qs({ ...range, status: f.status, sandbox: f.sandbox })}`));
    if (r) saveCsv(r.filename, r.csv);
  };
  const findPerson = async () => {
    const v = await ask('Kişinin web alımları', { fields: [{ name: 'no', label: 'Kişinin 12 haneli ID’si', type: 'text', required: true }], ok: 'Göster' });
    if (!v) return;
    const r = await act(() => get(`/api/app/store/user?no=${encodeURIComponent(String(v.no).replace(/\s/g, ''))}`));
    if (r) setPerson(r);
  };
  return html`
    <${Card}
      title="Siparişler"
      actions=${html`<${Button} onClick=${findPerson}>Kişiye göre</${Button}>`}
    >
      <div class="row gap wrap">
        <label class="field"><span>Durum</span>
          <select value=${f.status} onChange=${(e) => set('status', e.target.value)}>
            <option value="">Hepsi</option>
            <option value="open">Açık (bekleyen, bekletilen)</option>
            <option value="suspicious">Şüpheli (bekletilen, riskli, ters ibraz)</option>
            ${Object.entries(STATUS_TR).map(([k, v]) => html`<option value=${k}>${v}</option>`)}
          </select></label>
        <label class="field"><span>Para</span>
          <select value=${f.sandbox} onChange=${(e) => set('sandbox', e.target.value)}>
            <option value="">Hepsi</option><option value="real">Gerçek</option><option value="test">Test</option>
          </select></label>
        <label class="field"><span>Sipariş no, kişi ID’si ya da ödeme no</span>
          <input value=${f.q} onChange=${(e) => set('q', e.target.value.trim())} placeholder="SC-… / 12 haneli ID / ödeme no" /></label>
      </div>
      <${Loading} state=${d}>${(x) => html`
        <${Table}
          dense
          empty="Sipariş yok"
          onRow=${(o) => open(o.no)}
          columns=${[
            { key: 'no', label: 'Sipariş', render: (o) => html`<span class="num">${o.no}</span>` },
            { key: 'at', label: 'Tarih', render: (o) => dateTimeTr(o.createdAt) },
            { key: 'u', label: 'Kişi', render: (o) => (o.user ? `${o.user.name}${o.user.publicNo ? ` (${o.user.publicNo})` : ''}` : o.userId) },
            { key: 'c', label: 'Jeton', align: 'right', render: (o) => num(o.coins + o.bonusCoins) },
            { key: 'p', label: 'Tutar', align: 'right', render: (o) => tl(o.priceKurus) },
            { key: 's', label: 'Durum', render: (o) => html`${statusBadge(o.status)} ${testBadge(o.sandbox)}` },
            { key: 'r', label: 'Risk', align: 'right', render: (o) => (o.riskScore ? html`<span title=${(o.riskFlags ?? []).map((k) => FLAG_TR[k] ?? k).join(', ')}>${o.riskScore}</span>` : '0') },
          ]}
          rows=${x.orders}
        />
        <div class="row gap end">
          ${before && html`<${Button} onClick=${() => setBefore(null)}>En yeniler</${Button}>`}
          ${x.next && html`<${Button} onClick=${() => setBefore(x.next)}>Daha eskiler</${Button}>`}
        </div>`}
      </${Loading}>
    </${Card}>
    <${Card} title="Rapor (CSV)">
      <div class="row gap wrap">
        <label class="field"><span>Başlangıç</span><input type="date" value=${range.from} onChange=${(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></label>
        <label class="field"><span>Bitiş</span><input type="date" value=${range.to} onChange=${(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></label>
        <${Button} kind="primary" onClick=${csv}>CSV indir</${Button}>
      </div>
      <p class="muted">Seçili durum ve para süzgeciyle; en çok bir yıl. Kişi adları içerir: kimliğinizi yeniden doğrularsınız.</p>
    </${Card}>
    ${person && html`<${Modal} title=${`${person.account.name} (ID ${person.account.publicNo ?? '—'})`} wide onClose=${() => setPerson(null)}>
      <p>Hesap ${dateTimeTr(person.account.createdAt)} açıldı · bakiye ${num(person.account.coins)} jeton${person.account.deleted ? ' · silinmiş' : ''}</p>
      <${Table} dense empty="Web alımı yok" columns=${[
        { key: 't', label: 'Para', render: (t) => (t.sandbox ? 'Test' : 'Gerçek') },
        { key: 's', label: 'Satış', align: 'right', render: (t) => num(t.sales) },
        { key: 'g', label: 'Tutar', align: 'right', render: (t) => tl(t.grossKurus) },
        { key: 'r', label: 'İade', align: 'right', render: (t) => tl(t.refundedKurus) },
        { key: 'c', label: 'Ters ibraz', align: 'right', render: (t) => num(t.chargebacks) },
      ]} rows=${person.totals} />
      <${Table} dense onRow=${(o) => (setPerson(null), open(o.no))} columns=${[
        { key: 'no', label: 'Sipariş', render: (o) => o.no },
        { key: 'at', label: 'Tarih', render: (o) => dateTimeTr(o.createdAt) },
        { key: 'p', label: 'Tutar', align: 'right', render: (o) => tl(o.priceKurus) },
        { key: 's', label: 'Durum', render: (o) => statusBadge(o.status) },
      ]} rows=${person.orders} />
    </${Modal}>`}`;
}

/** One order: everything the app knows of it, and the money actions its state allows. */
function OrderView({ no, onClose, ask, send, rights }) {
  const d = useApi(`/api/app/store/order?no=${encodeURIComponent(no)}`);
  const request = async (a, x) => {
    const recover = a.kind === 'recover';
    const open = (x.reviews ?? []).filter((r) => r.status === 'open' && r.coinsMissing > 0);
    if (recover && !open.length) return toast('Bu siparişte geri alınacak harcanmış jeton kaydı yok', 'error');
    const v = await ask(a.label, {
      text: `${no}: ${num(x.order.coins + x.order.bonusCoins)} jeton, ${tl(x.order.priceKurus)}. İstek başka bir yetkili onaylayınca yapılır (iki kişi kuralı).`,
      fields: [
        ...(recover
          ? [
              { name: 'reviewId', label: 'İnceleme', type: 'select', required: true, options: open.map((r) => [r.id, `#${r.id} · ${REVIEW_TR[r.kind] ?? r.kind} · ${num(r.coinsMissing)} jeton eksik`]), def: open[0].id },
              { name: 'amount', label: 'Geri alınacak jeton', type: 'number', required: true, def: String(open[0].coinsMissing) },
            ]
          : []),
        { name: 'reason', label: 'Gerekçe', type: 'textarea', required: true, wide: true },
        { name: 'evidence', label: 'Kanıt (sağlayıcı kaydı, dekont, talep no)', type: 'text', wide: true },
      ],
      ok: 'İste',
    });
    if (!v) return;
    const body = { orderNo: no, kind: a.kind, reason: v.reason, ...(v.evidence ? { evidence: v.evidence } : {}), ...(recover ? { reviewId: Number(v.reviewId), amount: Number(v.amount) } : {}) };
    const r = await send(() => post('/api/app/store/actions/request', body));
    if (!r) return;
    toast(r.action.status === 'pending' ? 'İstek kaydedildi: başka bir yetkili onaylayınca yapılır' : `${ACTION_STATE_TR[r.action.status] ?? r.action.status}${r.action.result?.error ? `: ${r.action.result.error}` : ''}`, r.action.status === 'failed' ? 'error' : 'ok');
    d.reload();
  };
  const reconcile = async () => {
    const r = await send(() => post('/api/app/store/reconcile', { orderNo: no }));
    if (r) (toast(`Sağlayıcıya soruldu: ${STATUS_TR[r.order.status] ?? r.order.status}`), d.reload());
  };
  return html`<${Modal} title=${`Sipariş ${no}`} wide onClose=${onClose}>
    <${Loading} state=${d}>${(x) => {
      const o = x.order;
      return html`
        <p>${statusBadge(o.status)} ${testBadge(o.sandbox)} ${o.holdReason && html`<span class="muted">Bekletme: ${HOLD_TR[o.holdReason] ?? o.holdReason}</span>`} ${o.failReason && html`<span class="muted">Neden: ${FAIL_TR[o.failReason] ?? o.failReason}</span>`}</p>
        <div class="cols2">
          <dl class="kv">
            <dt>Kişi</dt><dd>${o.user ? `${o.user.name} (ID ${o.user.publicNo ?? '—'})` : o.userId}</dd>
            <dt>Paket</dt><dd>${o.package} · ${num(o.coins)} jeton${o.bonusCoins ? ` + ${num(o.bonusCoins)} ek` : ''}</dd>
            <dt>Fiyat</dt><dd>${tl(o.priceKurus)} ${o.currency}</dd>
            <dt>Ödenen (sağlayıcıya göre)</dt><dd>${o.paidKurus === null ? '—' : `${tl(o.paidKurus)} ${o.paidCurrency ?? ''}`}</dd>
            ${o.refundKurus !== null && html`<dt>İade</dt><dd>${tl(o.refundKurus)}</dd>`}
            <dt>Sağlayıcı</dt><dd>${o.provider}${o.paymentId ? ` · ödeme no ${o.paymentId}` : ''}</dd>
          </dl>
          <dl class="kv">
            <dt>Açıldı</dt><dd>${dateTimeTr(o.createdAt)}</dd>
            <dt>Yüklendi</dt><dd>${dateTimeTr(o.creditedAt)}</dd>
            <dt>Kapandı</dt><dd>${dateTimeTr(o.closedAt)}</dd>
            <dt>Risk</dt><dd>${o.riskScore}${o.riskFlags?.length ? ` · ${o.riskFlags.map((k) => FLAG_TR[k] ?? k).join(', ')}` : ''}</dd>
            <dt>Onaylanan sözleşme</dt><dd>${o.consentVersion ?? '—'}</dd>
            <dt>Adres</dt><dd>${o.ip ?? '—'}</dd>
          </dl>
        </div>
        <div class="row gap wrap">
          ${rights.money && x.possibleActions.map((a) => html`<${Button} kind=${a.kind === 'release' || a.kind === 'credit' ? 'primary' : 'danger'} onClick=${() => request(a, x)}>${a.label}</${Button}>`)}
          ${rights.money && ['created', 'pending', 'failed', 'expired'].includes(o.status) && html`<${Button} onClick=${reconcile}>Sağlayıcıya sor</${Button}>`}
          ${!rights.money && html`<span class="muted">Para işlemleri için “Coins Bank para işlemleri” yetkisi gerekir.</span>`}
        </div>
        <h3>Geçmiş</h3>
        <${Table} dense columns=${[
          { key: 'at', label: 'Ne zaman', render: (e) => dateTimeTr(e.at) },
          { key: 's', label: 'Kaynak', render: (e) => e.source },
          { key: 'ft', label: 'Durum', render: (e) => `${STATUS_TR[e.from] ?? e.from ?? '—'} → ${STATUS_TR[e.to] ?? e.to}` },
          { key: 'a', label: 'Kim', render: (e) => e.actorName ?? '—' },
          { key: 'd', label: 'Ayrıntı', render: (e) => html`<code class="small">${JSON.stringify(e.detail)}</code>` },
        ]} rows=${x.events} />
        <h3>Sağlayıcı bildirimleri</h3>
        <${Table} dense empty="Bildirim yok" columns=${[
          { key: 'at', label: 'Ne zaman', render: (w) => dateTimeTr(w.at) },
          { key: 'o', label: 'Sonuç', render: (w) => HOOK_TR[w.outcome] ?? w.outcome },
          { key: 'e', label: 'Bildirim no', render: (w) => w.eventId ?? '—' },
          { key: 's', label: 'Söylenen', render: (w) => (w.summary ? `${w.summary.status ?? ''} ${w.summary.amountKurus !== null && w.summary.amountKurus !== undefined ? tl(w.summary.amountKurus) : ''}` : '—') },
          { key: 'x', label: 'Hata', render: (w) => w.error ?? '' },
        ]} rows=${x.webhooks} />
        <h3>Personel işlemleri</h3>
        <${Table} dense empty="İşlem yok" columns=${[
          { key: 'at', label: 'İstendi', render: (a) => dateTimeTr(a.createdAt) },
          { key: 'k', label: 'İşlem', render: (a) => a.label },
          { key: 'r', label: 'İsteyen', render: (a) => a.requestedByName ?? a.requestedBy },
          { key: 's', label: 'Durum', render: (a) => ACTION_STATE_TR[a.status] ?? a.status },
          { key: 'd', label: 'Onaylayan', render: (a) => a.decidedByName ?? '—' },
          { key: 'g', label: 'Gerekçe', render: (a) => a.reason },
        ]} rows=${x.actions} />
        ${x.reviews.length > 0 && html`<h3>İncelemeler</h3>
        <${Table} dense columns=${[
          { key: 'k', label: 'Tür', render: (r) => REVIEW_TR[r.kind] ?? r.kind },
          { key: 'r', label: 'Geri alınan', align: 'right', render: (r) => num(r.coinsRecovered) },
          { key: 'm', label: 'Harcanmış (eksik)', align: 'right', render: (r) => num(r.coinsMissing) },
          { key: 's', label: 'Durum', render: (r) => (r.status === 'open' ? 'Açık' : `Kapandı: ${r.note}`) },
        ]} rows=${x.reviews} />`}
        <h3>Kayıt defteri</h3>
        <${Table} dense empty="Kayıt yok" columns=${[
          { key: 'at', label: 'Ne zaman', render: (l) => dateTimeTr(l.at) },
          { key: 'a', label: 'Miktar', align: 'right', render: (l) => `${l.amount > 0 ? '+' : ''}${num(l.amount)} ${l.currency === 'coin' ? 'jeton' : l.currency}` },
          { key: 'r', label: 'Açıklama', render: (l) => l.reason },
          { key: 'f', label: 'Ref', render: (l) => html`<code class="small">${l.ref}</code>` },
        ]} rows=${x.ledger} />`;
    }}</${Loading}>
  </${Modal}>`;
}

// --- Onay bekleyenler ---------------------------------------------------------------------------------------------
function Actions({ ask, send, rights, open }) {
  const [status, setStatus] = useState('pending');
  const d = useApi(`/api/app/store/actions${qs({ status })}`);
  const decide = async (a, approve) => {
    const v = await ask(approve ? `${a.label}: onayla` : `${a.label}: reddet`, {
      text: `${a.orderNo} · isteyen ${a.requestedByName ?? a.requestedBy} · gerekçe: ${a.reason}${a.amount ? ` · ${num(a.amount)} jeton` : ''}. Kendi isteğinizi onaylayamazsınız.`,
      label: 'Not',
      required: !approve,
      ok: approve ? 'Onayla ve yap' : 'Reddet',
    });
    if (!v) return;
    const r = await send(() => post('/api/app/store/actions/decide', { id: Number(a.id), approve, ...(v.reason ? { note: v.reason } : {}) }));
    if (r) (toast(`${ACTION_STATE_TR[r.action.status] ?? r.action.status}${r.action.result?.error ? `: ${r.action.result.error}` : ''}`, r.action.status === 'failed' ? 'error' : 'ok'), d.reload());
  };
  const withdraw = async (a) => {
    const r = await send(() => post('/api/app/store/actions/withdraw', { id: Number(a.id) }));
    if (r) (toast('İstek geri çekildi'), d.reload());
  };
  return html`<${Card}
    title="Para işlemleri"
    actions=${html`<select value=${status} onChange=${(e) => setStatus(e.target.value)}>
      ${Object.entries(ACTION_STATE_TR).map(([k, v]) => html`<option value=${k}>${v}</option>`)}
      <option value="">Hepsi</option>
    </select>`}
  >
    <p class="muted">İade, ters ibraz, bekletilen ödemeyi yükleme ve harcanmış jetonu geri alma: biri ister, başka bir yetkili onaylar; onaylanınca uygulama hemen yapar.</p>
    <${Loading} state=${d}>${(x) => html`<${Table} dense empty="Bekleyen istek yok" columns=${[
      { key: 'at', label: 'İstendi', render: (a) => dateTimeTr(a.createdAt) },
      { key: 'o', label: 'Sipariş', render: (a) => html`<button class="btn link" onClick=${() => open(a.orderNo)}>${a.orderNo}</button>` },
      { key: 'k', label: 'İşlem', render: (a) => `${a.label}${a.amount ? ` (${num(a.amount)} jeton)` : ''}` },
      { key: 'r', label: 'İsteyen', render: (a) => a.requestedByName ?? a.requestedBy },
      { key: 'g', label: 'Gerekçe', render: (a) => html`${a.reason}${a.evidence ? html`<br /><small class="muted">Kanıt: ${a.evidence}</small>` : ''}` },
      { key: 's', label: 'Durum', render: (a) => html`${ACTION_STATE_TR[a.status] ?? a.status}${a.decidedByName ? html`<br /><small class="muted">${a.decidedByName}</small>` : ''}${a.result?.error ? html`<br /><small class="muted">${a.result.error}</small>` : ''}` },
      {
        key: 'x',
        label: '',
        render: (a) =>
          a.status === 'pending' && rights.money
            ? html`<div class="row gap"><${Button} kind="primary" onClick=${() => decide(a, true)}>Onayla</${Button}><${Button} kind="danger" onClick=${() => decide(a, false)}>Reddet</${Button}><${Button} onClick=${() => withdraw(a)}>Geri çek</${Button}></div>`
            : null,
      },
    ]} rows=${x.actions} />`}</${Loading}>
  </${Card}>`;
}

// --- İncelemeler -------------------------------------------------------------------------------------------------
function Reviews({ ask, send, rights, open }) {
  const [status, setStatus] = useState('open');
  const d = useApi(`/api/app/store/reviews${qs({ status })}`);
  const resolve = async (r) => {
    const v = await ask(`İnceleme #${r.id}: kapat`, { text: 'Ne yapıldığını yazın (geri alınan jeton, kişiyle görüşme, sağlayıcıya itiraz…).', label: 'Not' });
    if (!v) return;
    const x = await send(() => post('/api/app/store/reviews/resolve', { id: Number(r.id), note: v.reason }));
    if (x) (toast('İnceleme kapatıldı'), d.reload());
  };
  return html`<${Card}
    title="İncelemeler"
    actions=${html`<select value=${status} onChange=${(e) => setStatus(e.target.value)}><option value="open">Açık</option><option value="resolved">Kapanan</option><option value="">Hepsi</option></select>`}
  >
    <p class="muted">Bir iade ya da ters ibraz jetonların bir kısmını geri alamadıysa (harcanmışsa), tutar farkı ya da bekletilen ödeme: burada. Harcanmış jetonu geri almak için siparişi açın.</p>
    <${Loading} state=${d}>${(x) => html`<${Table} dense empty="İnceleme yok" columns=${[
      { key: 'at', label: 'Açıldı', render: (r) => dateTimeTr(r.createdAt) },
      { key: 'o', label: 'Sipariş', render: (r) => html`<button class="btn link" onClick=${() => open(r.orderNo)}>${r.orderNo}</button>` },
      { key: 'k', label: 'Tür', render: (r) => REVIEW_TR[r.kind] ?? r.kind },
      { key: 'g', label: 'Geri alınan', align: 'right', render: (r) => num(r.coinsRecovered) },
      { key: 'm', label: 'Harcanmış', align: 'right', render: (r) => num(r.coinsMissing) },
      { key: 'd', label: 'Geri alınamayan elmas', align: 'right', render: (r) => num(r.unrecoveredDiamonds) },
      { key: 'n', label: 'Not', render: (r) => r.note || '' },
      { key: 'x', label: '', render: (r) => (r.status === 'open' && rights.money ? html`<${Button} onClick=${() => resolve(r)}>Kapat</${Button}>` : null) },
    ]} rows=${x.reviews} />`}</${Loading}>
  </${Card}>`;
}

// --- Paketler ----------------------------------------------------------------------------------------------------
const BADGES = [
  ['', 'Yok'],
  ['popular', 'Popüler'],
  ['best', 'En avantajlı'],
  ['new', 'Yeni'],
];
function packageFields(p) {
  return [
    ...(p ? [] : [{ name: 'code', label: 'Bağlantı kodu (/store/package/…)', type: 'text', required: true, hint: 'Küçük harf, rakam ya da tire; sonradan değişmez' }]),
    { name: 'coins', label: 'Jeton', type: 'number', required: true, def: p ? String(p.coins) : '' },
    { name: 'bonusCoins', label: 'Ek jeton', type: 'number', def: p ? String(p.bonusCoins) : '0' },
    { name: 'price', label: 'Fiyat (TL)', type: 'money', required: true, def: p ? kurusOut(p.priceKurus) : '' },
    { name: 'badge', label: 'Rozet', type: 'select', options: BADGES, def: p?.badge ?? '', hint: 'Doğru olmayan bir iddia yazmayın (ör. “en çok satan”)' },
    { name: 'sort', label: 'Sıra', type: 'number', def: p ? String(p.sort) : '0' },
    { name: 'titleTr', label: 'Başlık (Türkçe)', type: 'text', def: p?.titleTr ?? '' },
    { name: 'titleEn', label: 'Başlık (İngilizce)', type: 'text', def: p?.titleEn ?? '' },
    { name: 'active', label: 'Satışta', type: 'checkbox', def: p?.active ?? false },
    { name: 'reason', label: 'Gerekçe', type: 'textarea', required: true, wide: true },
  ];
}
function Packages({ ask, send, rights }) {
  const d = useApi('/api/app/store/packages');
  const save = async (p) => {
    const v = await ask(p ? `${num(p.coins)} jeton paketini düzenle` : 'Yeni paket', {
      text: 'Satışa açmak ya da daha ucuza satmak Süper yöneticinin işidir ve onay ister. Fiyatı değişen paketi açık siparişler eski fiyatıyla tamamlar; yeni siparişler yeni fiyatı görür.',
      fields: packageFields(p),
      ok: 'Kaydet',
    });
    if (!v) return;
    const price = kurusIn(v.price);
    if (!Number.isFinite(price)) return toast('Fiyatı TL olarak yazın (ör. 100 ya da 99,90)', 'error');
    const next = { coins: Number(v.coins), bonusCoins: Number(v.bonusCoins || 0), priceKurus: price, badge: v.badge || null, sort: Number(v.sort || 0), titleTr: v.titleTr ?? '', titleEn: v.titleEn ?? '', active: !!v.active };
    const pkg = p ? Object.fromEntries(Object.entries(next).filter(([k, x]) => x !== (k === 'badge' ? (p.badge ?? null) : p[k]))) : { code: String(v.code).trim(), ...next };
    if (p && !Object.keys(pkg).length) return toast('Değişiklik yok');
    const r = await send((extra) => post('/api/app/store/packages', { action: p ? 'update' : 'create', ...(p ? { id: Number(p.id) } : {}), package: pkg, reason: v.reason, ...extra }));
    if (r) (toast('Paket kaydedildi'), d.reload());
  };
  const retire = async (p) => {
    const v = await ask(`${num(p.coins)} jeton paketini kaldır`, { text: 'Paket satıştan kalkar ve listeden çıkar; bağlantısı “paket yok” der. Geri getirilemez, yeni paket eklenir.', label: 'Gerekçe' });
    if (!v) return;
    const r = await send((extra) => post('/api/app/store/packages', { action: 'retire', id: Number(p.id), reason: v.reason, ...extra }));
    if (r) (toast('Paket kaldırıldı'), d.reload());
  };
  return html`<${Card} title="Paketler" actions=${rights.manage && html`<${Button} kind="primary" onClick=${() => save(null)}>Yeni paket</${Button}>`}>
    <p class="muted">Fiyatı uygulama belirler; mağaza sayfası ve sipariş bu tablodaki fiyatı kullanır. Tek sipariş limitinin üstündeki paket satılamaz (Ayarlar).</p>
    <${Loading} state=${d}>${(x) => html`<${Table} dense columns=${[
      { key: 'code', label: 'Kod', render: (p) => p.code },
      { key: 'c', label: 'Jeton', align: 'right', render: (p) => `${num(p.coins)}${p.bonusCoins ? ` + ${num(p.bonusCoins)}` : ''}` },
      { key: 'p', label: 'Fiyat', align: 'right', render: (p) => tl(p.priceKurus) },
      { key: 'a', label: 'Durum', render: (p) => (p.retiredAt ? html`<span class="badge muted">Kaldırıldı</span>` : p.active ? html`<span class="badge ok">Satışta</span>` : html`<span class="badge muted">Kapalı</span>`) },
      { key: 'b', label: 'Rozet', render: (p) => BADGES.find(([k]) => k === (p.badge ?? ''))?.[1] ?? p.badge },
      { key: 's', label: 'Sıra', align: 'right', render: (p) => p.sort },
      { key: 'u', label: 'Son değişiklik', render: (p) => `${dateTimeTr(p.updatedAt)}${p.updatedByName ? ` · ${p.updatedByName}` : ''}` },
      { key: 'x', label: '', render: (p) => (rights.manage && !p.retiredAt ? html`<div class="row gap"><${Button} onClick=${() => save(p)}>Düzenle</${Button}><${Button} kind="danger" onClick=${() => retire(p)}>Kaldır</${Button}></div>` : null) },
    ]} rows=${x.packages} />`}</${Loading}>
  </${Card}>`;
}

// --- Ayarlar -----------------------------------------------------------------------------------------------------
const COMPANY_TR = { name: 'Şirket unvanı', address: 'Adres', taxOffice: 'Vergi dairesi', taxNo: 'Vergi no', mersis: 'MERSİS no', email: 'E-posta', phone: 'Telefon', kep: 'KEP adresi', etbis: 'ETBİS kayıt no' };
const TEXTS_TR = { providerName: 'Ödeme kuruluşunun adı (sayfada)', paymentNoteTr: 'Ödeme notu (Türkçe)', paymentNoteEn: 'Ödeme notu (İngilizce)', bankNoteTr: 'Banka notu (Türkçe)', bankNoteEn: 'Banka notu (İngilizce)' };
function Settings({ ask, send, rights }) {
  const d = useApi('/api/app/store/settings');
  const hist = useApi('/api/app/store/settings-history');
  const [form, setForm] = useState(null);
  useEffect(() => {
    if (d.data) setForm(formOf(d.data.settings));
  }, [d.data]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async (changes, title) => {
    const v = await ask(title, { text: 'Limitleri yükseltmek, yaşı ya da riski gevşetmek ve mağazayı açmak Süper yöneticinin işidir ve onay ister.', label: 'Gerekçe' });
    if (!v) return;
    const r = await send((extra) => post('/api/app/store/settings', { changes, reason: v.reason, baseV: d.data.v, ...extra }));
    if (r) (toast(`Kaydedildi: ${r.changed.join(', ')}`), d.reload(), hist.reload());
  };
  const saveForm = async () => {
    let changes;
    try {
      changes = changesOf(d.data.settings, form);
    } catch (e) {
      return toast(e.message, 'error');
    }
    if (!Object.keys(changes).length) return toast('Değişiklik yok');
    await save(changes, 'Ayarları kaydet');
  };
  const input = (key, label, { type = 'text', hint } = {}) =>
    type === 'checkbox'
      ? html`<label class="field inline"><span>${label}</span><input type="checkbox" checked=${!!form[key]} disabled=${!rights.manage} onChange=${(e) => set(key, e.target.checked)} />${hint && html`<small class="muted">${hint}</small>`}</label>`
      : html`<label class="field"><span>${label}</span><input value=${form[key] ?? ''} disabled=${!rights.manage} inputmode=${type === 'number' ? 'decimal' : undefined} onInput=${(e) => set(key, e.target.value)} />${hint && html`<small class="muted">${hint}</small>`}</label>`;
  return html`<${Loading} state=${d}>${(x) => {
    if (!form) return html`<div class="empty">Yükleniyor…</div>`;
    const s = x.settings;
    return html`
      <${Card}
        title="Satış"
        actions=${rights.manage && (s.enabled ? html`<${Button} kind="danger" onClick=${() => save({ enabled: false }, 'Mağazayı kapat')}>Mağazayı kapat</${Button}>` : html`<${Button} kind="primary" onClick=${() => save({ enabled: true }, 'Mağazayı aç')}>Mağazayı aç</${Button}>`)}
      >
        <p>${x.store.open ? html`<span class="badge ok">Satışta</span>` : html`<span class="badge bad">Kapalı</span> ${CLOSED_TR[x.store.reason] ?? x.store.reason}`}</p>
        <p class="muted">
          ${x.server.playMoney ? 'Bu sunucu test sunucusu (oyun parası): yalnız test sağlayıcısı çalışır, gerçek ödeme alınamaz.' : 'Gerçek para sunucusu: yalnız sahiplerin onayladığı sağlayıcı (STORE_PROVIDERS_APPROVED) ödeme alabilir.'}
          ${x.server.storeDisabled ? ' Sunucuda kapalı (STORE_DISABLED=1).' : ''}
          ${x.server.base ? ` Adres: ${x.server.base}/store` : ' Mağazanın adresi ayarlı değil.'}
        </p>
        <${Table} dense empty="Bu sunucuda ödeme sağlayıcısı yok" columns=${[
          { key: 'n', label: 'Sağlayıcı', render: (p) => `${p.label}${p.sandbox ? ' (test)' : ''}` },
          { key: 'a', label: 'Seçili', render: (p) => (p.active ? 'Evet' : '') },
          { key: 'u', label: 'Ödeme alabilir', render: (p) => (p.usable ? html`<span class="badge ok">Evet</span>` : html`<span class="badge muted">Hayır</span> ${PROVIDER_TR[p.blockedWhy] ?? p.blockedWhy}`) },
        ]} rows=${x.providers} />
      </${Card}>
      <${Card} title="Ödeme sağlayıcısı">
        <div class="form"><div class="grid2">
          <label class="field"><span>Kullanılan sağlayıcı</span>
            <select value=${form.provider} disabled=${!rights.manage} onChange=${(e) => set('provider', e.target.value)}>
              ${x.providers.map((p) => html`<option value=${p.name}>${p.label}${p.sandbox ? ' (test)' : ''}${p.usable ? '' : ` — ${PROVIDER_TR[p.blockedWhy] ?? p.blockedWhy}`}</option>`)}
            </select>
            <small class="muted">Ödeme alamayan sağlayıcı seçilirse mağaza kapalı kalır. Gerçek sağlayıcıyı sahiplerin onayı (sunucuda STORE_PROVIDERS_APPROVED) açar; panel açamaz.</small>
          </label>
        </div></div>
      </${Card}>
      <${Card} title="Limitler ve risk">
        <div class="form"><div class="grid2">
          ${Object.keys(s.limits).map((k) => input(`limits.${k}`, LIMIT_TR[k] ?? k, { type: 'number' }))}
          ${input('risk.holdScore', 'İncelemeye alma puanı', { type: 'number', hint: 'Bu puanda ödenen sipariş yüklenmez, bekletilir' })}
          ${input('risk.blockScore', 'Engelleme puanı', { type: 'number', hint: 'Bu puanda sipariş hiç açılmaz' })}
          ${input('minAge', 'En düşük yaş', { type: 'number' })}
          ${input('requireBirthDate', 'Doğum tarihi şart', { type: 'checkbox' })}
          ${input('countries', 'İzinli ülkeler', { hint: 'İki harfli kodlar, virgülle (TR, DE…)' })}
          ${input('orderTtlMin', 'Ödeme süresi (dakika)', { type: 'number' })}
          ${input('twoPerson', 'Para işlemleri iki kişiyle', { type: 'checkbox', hint: 'Kapatmak yalnız Süper yönetici; önerilmez' })}
        </div></div>
      </${Card}>
      <${Card} title="Şirket ve yasal metinler">
        <div class="form"><div class="grid2">
          ${Object.keys(s.company).map((k) => input(`company.${k}`, COMPANY_TR[k] ?? k))}
          ${Object.keys(s.texts).map((k) => input(`texts.${k}`, TEXTS_TR[k] ?? k, { hint: k === 'providerName' ? 'Sağlayıcıyla sözleşme imzalanınca; o zamana kadar boş kalsın' : undefined }))}
          ${input('legal.version', 'Sözleşme sürümü (YYYY-AA-GG)', { hint: 'Metin değişince yeni tarih: kişiler yeni sürümü onaylar' })}
          ${input('legal.approved', 'Avukat onayladı', { type: 'checkbox', hint: 'Yalnız kayıt: sayfalarda taslak uyarısı yok' })}
        </div></div>
      </${Card}>
      <${Card} title="WhatsApp">
        <div class="form"><div class="grid2">
          ${input('whatsapp.links', 'Paket sayfalarında WhatsApp paylaşma bağlantısı', { type: 'checkbox' })}
          ${input('whatsapp.catalog', 'WhatsApp kataloğu (Meta onayından sonra)', { type: 'checkbox' })}
          ${input('whatsapp.number', 'WhatsApp numarası', { hint: 'Ülke koduyla, yalnız rakam (905…)' })}
        </div></div>
        <p class="muted">Uygulamadan web mağazasına bağlantı verilmez (Google Play ve App Store kuralları); bu panelden de açılamaz.</p>
      </${Card}>
      ${rights.manage && html`<div class="row gap end"><${Button} onClick=${() => setForm(formOf(s))}>Geri al</${Button}><${Button} kind="primary" onClick=${saveForm}>Değişiklikleri kaydet</${Button}></div>`}
      <${Card} title="Ayar geçmişi">
        <${Loading} state=${hist}>${(h) => html`<${Table} dense empty="Henüz değişiklik yok" columns=${[
          { key: 'at', label: 'Ne zaman', render: (r) => dateTimeTr(r.at) },
          { key: 'a', label: 'Kim', render: (r) => r.actorName ?? r.actor ?? '—' },
          { key: 'r', label: 'Gerekçe', render: (r) => r.reason },
          { key: 'c', label: 'Önce → sonra', render: (r) => html`<code class="small">${JSON.stringify(r.before)} → ${JSON.stringify(r.after)}</code>` },
        ]} rows=${h.rows} />`}</${Loading}>
      </${Card}>`;
  }}</${Loading}>`;
}

// --- Bağlantılar -------------------------------------------------------------------------------------------------
function Links() {
  const d = useApi('/api/app/store/links');
  const copy = (text) => act(() => navigator.clipboard.writeText(text), 'Kopyalandı');
  return html`<${Loading} state=${d}>${(x) => html`<${Card} title="Paket bağlantıları">
    ${!x.base && html`<p class="muted">Mağazanın adresi ayarlı değil (sunucuda STORE_PUBLIC_URL ya da PUBLIC_URL).</p>`}
    <p class="muted">Her paketin kendi bağlantısı var; WhatsApp’ta paylaşılınca paketin resmi ve fiyatı görünür. Kapalı paketin bağlantısı “paket yok” der. WhatsApp kataloğu ve ticari yönlendirme Meta’nın onayından sonra açılır.</p>
    <${Table} dense columns=${[
      { key: 'c', label: 'Paket', render: (l) => `${num(l.coins)} jeton · ${tl(l.priceKurus)}` },
      { key: 'a', label: 'Durum', render: (l) => (l.active ? html`<span class="badge ok">Satışta</span>` : html`<span class="badge muted">Kapalı</span>`) },
      { key: 'u', label: 'Bağlantı', render: (l) => (l.url ? html`<code class="small">${l.url}</code>` : '—') },
      {
        key: 'x',
        label: '',
        render: (l) =>
          l.url &&
          html`<div class="row gap"><${Button} onClick=${() => copy(l.url)}>Kopyala</${Button}>${x.whatsapp.links && html`<${Button} onClick=${() => copy(waShare(l))}>WhatsApp metni</${Button}>`}</div>`,
      },
    ]} rows=${x.links} />
  </${Card}>`}</${Loading}>`;
}

// --- Kayıtlar ----------------------------------------------------------------------------------------------------
function Records({ open }) {
  const [outcome, setOutcome] = useState('');
  const hooks = useApi(`/api/app/store/webhooks${qs({ outcome })}`);
  const audit = useApi('/api/app/store/audit');
  return html`
    <${Card}
      title="Sağlayıcı bildirimleri"
      actions=${html`<select value=${outcome} onChange=${(e) => setOutcome(e.target.value)}>
        <option value="">Hepsi</option>
        ${Object.entries(HOOK_TR).filter(([k]) => k !== 'duplicate').map(([k, v]) => html`<option value=${k}>${v}</option>`)}
      </select>`}
    >
      <p class="muted">İmzası tutmayan ya da eski (tekrar gönderilmiş) bildirim reddedilir ve burada görünür; aynı bildirimin kopyaları hiçbir şey yapmaz.</p>
      <${Loading} state=${hooks}>${(x) => html`<${Table} dense empty="Bildirim yok" columns=${[
        { key: 'at', label: 'Ne zaman', render: (w) => dateTimeTr(w.at ?? w.receivedAt) },
        { key: 'p', label: 'Sağlayıcı', render: (w) => w.provider },
        { key: 'o', label: 'Sonuç', render: (w) => HOOK_TR[w.outcome] ?? w.outcome },
        { key: 'n', label: 'Sipariş', render: (w) => (w.orderNo ? html`<button class="btn link" onClick=${() => open(w.orderNo)}>${w.orderNo}</button>` : '—') },
        { key: 'e', label: 'Hata', render: (w) => w.error ?? '' },
        { key: 'i', label: 'Adres', render: (w) => w.ip ?? '' },
      ]} rows=${x.webhooks} />`}</${Loading}>
    </${Card}>
    <${Card} title="Denetim kaydı">
      <${Loading} state=${audit}>${(x) => html`<${Table} dense empty="Kayıt yok" columns=${[
        { key: 'at', label: 'Ne zaman', render: (r) => dateTimeTr(r.at) },
        { key: 'a', label: 'Kim', render: (r) => r.detail?.panelUser?.name ?? r.actorName ?? r.actor ?? '—' },
        { key: 'w', label: 'Ne', render: (r) => r.action },
        { key: 'd', label: 'Ayrıntı', render: (r) => html`<code class="small">${JSON.stringify(r.detail)}</code>` },
      ]} rows=${x.rows} />`}</${Loading}>
    </${Card}>`;
}
