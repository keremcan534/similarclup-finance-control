import { Button, Card, DateRange, Loading, Page, Table, Tabs, dateTr, decMoney, downloadUrl, html, money, monthStart, num, qs, today, useApi, useApp, useState } from '../lib.js';

const TABS = [
  ['pnl', 'Gelir-gider ve nakit'],
  ['agencies', 'Ajans katkısı'],
  ['bds', 'BD performansı'],
  ['publishers', 'Yayıncı hakediş ve katkı'],
  ['unit', 'Birim ekonomi'],
  ['catalog', 'Oyun ve hediye'],
  ['gifts', 'Hediye hacmi'],
];

// Right after a tab change the previous tab's report is still the loaded data; it is not drawn with this tab's layout
// (the P&L threw on the unit report's data and the page stopped drawing).
const FITS = { pnl: (d) => !!d.revenue, agencies: (d) => Array.isArray(d.rows), bds: (d) => Array.isArray(d.rows), publishers: (d) => Array.isArray(d.rows), unit: (d) => 'active_users' in d, catalog: (d) => Array.isArray(d.items), gifts: (d) => Array.isArray(d.days) };

export function Reports({ query }) {
  const { can, meta, user } = useApp();
  const agencyUser = user.scope === 'agency';
  const tabs = agencyUser ? TABS.filter(([k]) => ['agencies', 'publishers'].includes(k)) : TABS;
  const [tab, setTab] = useState(query.get('tab') ?? tabs[0][0]);
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const s = useApi(`/api/reports/${tab}${qs(range)}`);
  const cur = meta.reporting_currency;
  return html`<${Page}
    title="Raporlar"
    subtitle="Her rapor aynı defterden üretilir; bir gelir veya gider yalnız bir kalemde sayılır. Kur eksikse ilgili tutar toplama alınmaz ve belirtilir."
    actions=${html`<${DateRange} value=${range} onChange=${setRange} />${can('reports.export') && html`<${Button} onClick=${() => downloadUrl(`/api/reports/${tab}${qs({ ...range, format: 'csv' })}`)}>CSV indir</${Button}>`}`}
  >
    <${Tabs} tabs=${tabs} value=${tab} onChange=${setTab} />
    <${Loading} state=${s.data && !FITS[tab](s.data) ? { ...s, data: null, loading: true } : s}>${(d) => {
      switch (tab) {
        case 'pnl':
          return html`<${Pnl} d=${d} />`;
        case 'agencies':
          return html`<${Table} columns=${[
            { key: 'name', label: 'Ajans' }, { key: 'publishers', label: 'Yayıncı', align: 'right' }, { key: 'active_publishers', label: 'Aktif', align: 'right' },
            { key: 'revenue', label: 'Hediye değeri (brüt)', money: cur }, { key: 'agency_commission', label: 'Ajans komisyonu', money: cur }, { key: 'publisher_share', label: 'Yayıncı payı', money: cur },
            { key: 'bd_share', label: 'BD payı', money: cur }, { key: 'other_share', label: 'Diğer', money: cur }, { key: 'net_contribution', label: 'Katkı (brüt jeton değeriyle)', money: cur },
            { key: 'app_rate', label: 'Uygulamadaki oran', align: 'right', render: (r) => (r.app_rate === null || r.app_rate === undefined ? '—' : `%${num(r.app_rate * 100, 1)}`) },
          ]} rows=${d.rows} /><p class="muted">Gelir, alınan hediyelerin jeton değeridir (1 jeton = Panel ayarlarındaki değer): KDV ve mağaza kesintisi içindedir, bedava jetonla (ilk alım hediyesi, ödül, çevirme) gönderilenler de sayılır. Bu yüzden katkı brüt jeton değeriyle hesaplanır, şirkete kalan net para değildir. Komisyonlar panelin kurallarından gelir; uygulamanın ajansa ödediği oran (elmas üzerinden) yanında gösterilir.</p>${gaps(d.gaps)}`;
        case 'bds':
        case 'publishers':
          return html`<${Table} columns=${[
            ...(tab === 'publishers' ? [{ key: 'external_id', label: 'Similar Club id' }, { key: 'status', label: 'Durum', render: (r) => (r.status === 'unmapped' ? 'Ajanssız' : r.status === 'passive' ? 'Pasif' : 'Aktif') }] : [{ key: 'code', label: 'Kod' }]),
            { key: 'name', label: 'Ad' },
            { key: 'eligible_revenue', label: 'Uygun gelir', align: 'right', render: (r) => decMoney(r.eligible_revenue, r.currency) },
            { key: 'commission_total', label: 'Komisyon', align: 'right', render: (r) => decMoney(r.commission_total, r.currency) },
            ...(tab === 'bds' ? [{ key: 'agency_count', label: 'Ajans', align: 'right' }, { key: 'new_agencies', label: 'Yeni ajans', align: 'right' }, { key: 'active_publishers', label: 'Aktif yayıncı', align: 'right' }] : [{ key: 'gift_coins', label: 'Hediye jetonu', align: 'right', render: (r) => num(r.gift_coins) }, { key: 'call_minutes', label: 'Arama dk', align: 'right', render: (r) => num(r.call_minutes) }]),
            { key: 'total_minor', label: 'Dönem hakedişi', money: 'currency' },
            { key: 'paid_minor', label: 'Ödenen (dönemde, uygulama dahil)', money: 'currency' },
            { key: 'pending_minor', label: 'Bekleyen (dönemin onaylı hakedişleri)', money: 'currency' },
          ]} rows=${d.rows} />`;
        case 'unit':
          return html`<div class="grid cols2"><${Card} title="Birim ekonomi"><dl class="kv">
            <dt>Aktif kullanıcı</dt><dd>${num(d.active_users)}</dd>
            <dt>Ödeme yapan kullanıcı</dt><dd>${num(d.paying_users)} (${d.paying_ratio ?? '—'}%) · ilk kez ${num(d.new_paying_users)}</dd>
            <dt>Jeton Noktası toptan alıcı</dt><dd>${num(d.wholesale_buyers)}</dd>
            <dt>Aktif kullanıcı başına net gelir</dt><dd>${dm(d.net_revenue_per_active_user)}</dd>
            <dt>Ödeme yapan başına gelir (ARPPU, toptan hariç)</dt><dd>${dm(d.arppu)}</dd>
            <dt>Aktif kullanıcı başına toplam maliyet</dt><dd>${dm(d.cost_per_active_user)}</dd>
            <dt>Aktif kullanıcı başına servis maliyeti</dt><dd>${dm(d.service_cost_per_active_user)}</dd>
            <dt>Sesli dakika / saatlik maliyet</dt><dd>${num(d.voice_minutes)} dk · ${dm(d.voice_cost_per_hour)}</dd>
            <dt>· Sesli oda (konuşan + dinleyen)</dt><dd>${num(d.room_minutes)} dk · ${dm(d.room_cost_per_hour)}</dd>
            <dt>· Bire bir sesli görüşme</dt><dd>${num(d.voice_call_minutes)} dk · ${dm(d.voice_call_cost_per_hour)}</dd>
            <dt>Görüntülü dakika / saatlik maliyet</dt><dd>${num(d.video_minutes)} dk · ${dm(d.video_cost_per_hour)}</dd>
            <dt>Kullanıcı kazanım gideri</dt><dd>${money(d.acquisition_cost, cur)} · yeni ödeyen başına ${dm(d.acquisition_cost_per_new_payer)}</dd>
          </dl></${Card}><${Card} title="Yöntem"><p class="muted">Aktif kullanıcı: dönemde jeton alan, harcayan, hediye ya da arama kazancı alan farklı hesap. Ödeme yapan: dönemde mağazadan alım yapan ve alımı tamamen iade edilmemiş kişi; Jeton Noktası'nın toptan alımı ayrı sayılır, ARPPU'ya girmez. Yeni ödeyen: ilk alımı bu dönemde olan. Saatlik ses/video maliyeti, ilgili kategorideki servis maliyetinin uygulamanın gönderdiği dakikaya bölünmesidir (oda: konuşan + dinleyen; arama: sesli ve görüntülü görüşme; kayıt yoksa arama olaylarının dakikası kullanılır). Veri yoksa "—" gösterilir.</p>${gaps(d.gaps)}</${Card}></div>`;
        case 'catalog':
          return html`<${Table} columns=${[
            { key: 'name', label: 'Öğe', render: (r) => (r.registered === false ? html`${r.name} <span class="muted">(kayıtsız uygulama kodu)</span>` : r.name) },
            { key: 'kind', label: 'Tür' }, { key: 'uses', label: 'Kullanım', align: 'right' },
            { key: 'test_uses', label: 'Test jetonuyla', align: 'right', render: (r) => num(r.test_uses ?? 0) },
            { key: 'revenue', label: 'Gelir', money: cur }, { key: 'commissions', label: 'Pay', money: cur }, { key: 'total', label: 'Maliyet', money: cur }, { key: 'net_contribution', label: 'Katkı (brüt jeton değeriyle)', money: cur },
          ]} rows=${d.items} /><p class="muted">Kullanım ve gelir gerçek jetonla gönderilenlerdir; test jetonuyla gönderilenler ayrı sütunda sayılır, kullanım başı maliyete girmez. Burada kayıtlı olmayan uygulama hediyeleri kod adıyla, maliyetsiz listelenir.</p>`;
        case 'gifts':
          return html`<${Gifts} d=${d} />`;
      }
    }}</${Loading}>
  </${Page}>`;
  function dm(v) {
    return v === null ? '—' : decMoney(v, cur);
  }
}

/** Raporlar › Hediye hacmi: the period's totals, gifts day by day and the top gifts by the app's gift code. */
function Gifts({ d }) {
  const c = d.currency;
  const t = d.totals;
  return html`<div class="grid cols2">
    <${Card} title="Dönemin hediyeleri">
      <dl class="kv">
        <dt>Gönderilen hediye</dt><dd>${num(t.count)}</dd>
        <dt>Harcanan jeton</dt><dd>${num(t.coins)}</dd>
        <dt>Kazanılan elmas (1 jeton = 1 elmas, geri alınanlar düşülür)</dt><dd>${num(t.diamonds)}</dd>
        <dt>Jeton değeriyle tutar</dt><dd>${money(t.value, c)}</dd>
        <dt>Gönderen / alan kişi</dt><dd>${num(t.senders)} / ${num(t.receivers)}</dd>
        <dt>· Çantam'dan (ajans payı yok)</dt><dd>${num(t.bag_count)} hediye · ${num(t.bag_coins)} jeton</dd>
      </dl>
      <h3>Test jetonuyla (ayrı, toplamlara girmez)</h3>
      <dl class="kv"><dt>Hediye</dt><dd>${num(t.test_count)}</dd><dt>Jeton</dt><dd>${num(t.test_coins)}</dd></dl>
      <p class="muted">Tutar, Panel ayarları › Jeton/elmas değeri'ndeki gelir değeriyle hesaplanır: şirkete kalan net para değildir. Ücretli mesaj ve Özel albüm bu rapora girmez.</p>
      ${gaps(d.gaps)}
    </${Card}>
    <${Card} title="Günlere göre">
      <${Table} dense columns=${[
        { key: 'date', label: 'Gün', render: (r) => dateTr(r.date) },
        { key: 'count', label: 'Hediye', align: 'right', render: (r) => num(r.count) },
        { key: 'coins', label: 'Jeton', align: 'right', render: (r) => num(r.coins) },
        { key: 'diamonds', label: 'Elmas', align: 'right', render: (r) => num(r.diamonds) },
        { key: 'value', label: 'Tutar', money: c },
        { key: 'test_count', label: 'Test jetonuyla', align: 'right', render: (r) => (r.test_count ? `${num(r.test_count)} (${num(r.test_coins)} jeton)` : '—') },
      ]} rows=${d.days.map((x) => ({ ...x, id: x.date }))} />
    </${Card}>
  </div>
  <${Card} title="En çok gönderilen hediyeler (uygulamadaki hediye koduyla)">
    <${Table} columns=${[
      { key: 'name', label: 'Hediye', render: (r) => (r.registered ? html`${r.name} <span class="muted">${r.code}</span>` : r.code) },
      { key: 'count', label: 'Adet', align: 'right', render: (r) => num(r.count) },
      { key: 'coins', label: 'Jeton', align: 'right', render: (r) => num(r.coins) },
      { key: 'diamonds', label: 'Elmas', align: 'right', render: (r) => num(r.diamonds) },
      { key: 'value', label: 'Tutar', money: c },
      { key: 'senders', label: 'Gönderen', align: 'right', render: (r) => num(r.senders) },
      { key: 'receivers', label: 'Alan', align: 'right', render: (r) => num(r.receivers) },
      { key: 'test_count', label: 'Test jetonuyla', align: 'right', render: (r) => num(r.test_count) },
    ]} rows=${d.top.map((x) => ({ ...x, id: x.code }))} />
  </${Card}>`;
}

function gaps(g) {
  return g?.length ? html`<div class="note warn">Kur eksikliği nedeniyle toplama alınmayan ${g.length} kalem var (${[...new Set(g.map((x) => x.currency))].join(', ')}).</div>` : '';
}

function Pnl({ d }) {
  const c = d.currency;
  const L = (label, v, strong) => html`<tr><td>${strong ? html`<strong>${label}</strong>` : label}</td><td class="r num">${strong ? html`<strong>${money(v, c)}</strong>` : money(v, c)}</td></tr>`;
  const neg = (v) => -BigInt(v);
  return html`<div class="grid cols2">
    <${Card} title="Gelir tablosu (tahakkuk esaslı)">
      <div class="table-wrap"><table>
        ${L('Brüt satış', d.revenue.gross_sales)}
        ${L('İade ve ters ibraz', d.revenue.refunds)}
        ${L('Vergi', neg(d.revenue.taxes))}
        ${L('Ödeme kanalı kesintisi', neg(d.revenue.channel_fees))}
        ${L('Net tahsilat (net gelir)', d.revenue.net_collected, true)}
        ${Object.entries(d.commissions.by_beneficiary).map(([k, v]) => L(`Komisyon · ${({ agency: 'ajans', bd: 'BD', publisher: 'yayıncı', other: 'diğer', provider: 'sağlayıcı' })[k] ?? k}`, neg(v)))}
        ${Object.entries(d.payroll.by_kind).map(([k, v]) => L(`Hakediş · ${({ salary: 'sabit maaş', min_guarantee_topup: 'garanti tamamlaması', bonus: 'bonus/prim', deduction: 'kesinti', adjustment: 'düzeltme' })[k] ?? k}`, neg(v)))}
        ${Object.entries(d.services.by_category).map(([k, v]) => L(`Servis · ${k}`, neg(v)))}
        ${L('Oyun, hediye, emoji, PK', neg(d.catalog.total))}
        ${Object.entries(d.expenses.by_category).map(([k, v]) => L(`Gider · ${k}`, neg(v)))}
        ${L('Net işletme sonucu', d.totals.operating_result, true)}
      </table></div>
      ${BigInt(d.services.estimated) > 0n && html`<p class="muted">Servis maliyetlerinin ${money(d.services.estimated, c)} kadarı faturayla doğrulanmamış tahmindir.</p>`}
      ${gaps(d.data_quality.fx_gaps)}
    </${Card}>
    <${Card} title="Nakit akışı ve yükümlülükler">
      <div class="table-wrap"><table>
        ${L('Mevcut nakit', d.totals.cash ?? 0)}
        ${L('Ay sonuna kadar gelecek kanal tahsilatı', d.pending_collections)}
        ${L('Onaylı ödenmemiş hakedişler', neg(d.obligations.approved_unpaid))}
        ${L('Vadesi gelen giderler', neg(d.obligations.expenses_due))}
        ${L('Vadesi gelen faturalar', neg(d.obligations.invoices_due))}
        ${L('Tahmini ay sonu nakit', d.totals.month_end_cash_forecast ?? 0, true)}
      </table></div>
      ${d.totals.cash === null && html`<div class="note warn">Nakit bakiyesi girilmediği için nakit tahmini hesaplanamaz.</div>`}
      ${BigInt(d.pending_collections_after_month ?? 0) !== 0n && html`<p class="muted">Ay sonundan sonra gelecek kanal tahsilatı: ${money(d.pending_collections_after_month, c)} (tahmine katılmadı). Hesaplanmış ama onaylanmamış hakedişler ve hakedişe girmemiş tahakkuklar da tahmine katılmaz.</p>`}
      <h3>Hakedişe henüz girmemiş tahakkuklar</h3>
      <dl class="kv">${Object.entries(d.obligations.unstated_commissions).map(([k, v]) => html`<dt>${({ agency: 'Ajans', bd: 'BD', publisher: 'Yayıncı' })[k]}</dt><dd>${money(v, c)}</dd>`)}</dl>
      ${Object.values(d.obligations.app_payouts_unstated ?? {}).some((v) => BigInt(v) !== 0n) && html`<h3>Uygulamada ödenen, hakedişe girmemiş</h3>
      <dl class="kv">${Object.entries(d.obligations.app_payouts_unstated).filter(([, v]) => BigInt(v) !== 0n).map(([k, v]) => html`<dt>${({ agency: 'Ajans', bd: 'BD', publisher: 'Yayıncı' })[k]}</dt><dd>${money(v, c)}</dd>`)}</dl>`}
      <h3>Dönemde gerçekleşen çıkışlar</h3>
      <dl class="kv"><dt>Hakediş ve uygulama ödemeleri</dt><dd>${money(d.totals.commissions_paid, c)}</dd><dt>Toplam ödenen</dt><dd>${money(d.totals.expense_paid, c)}</dd></dl>
      <p class="muted">İşletme sonucu tahakkuk esaslıdır: yayıncı ve ajans maliyeti panelin komisyon kurallarından gelir, uygulamada yapılan ödeme ayrıca gider yazılmaz.</p>
    </${Card}>
  </div>`;
}
