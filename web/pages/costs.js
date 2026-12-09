import { Badge, Button, Card, DateRange, Form, Loading, Modal, Page, Table, Tabs, act, dateTr, del, html, minorToInput, money, monthStart, num, post, put, qs, today, useApi, useApp, usePrompt, useState } from '../lib.js';
import { CsvImport } from './ledger.js';

const fiat = (meta) => meta.currencies.filter((c) => c.kind === 'fiat').map((c) => c.code);

/** Row → form values: minor-unit money back to decimal input, 0/1 to booleans, numbers to strings. */
function toInitial(fields, row) {
  return Object.fromEntries(
    fields.map((f) => {
      if (f.type === 'money') return [f.name, minorToInput(row[f.name + '_minor'], row.currency ?? 'TRY')];
      const v = row[f.name];
      if (f.type === 'checkbox') return [f.name, !!v];
      return [f.name, v === null || v === undefined ? '' : String(v)];
    }),
  );
}

/** Generic list + create/edit for simple master-data endpoints. */
export function Crud({ api, title, columns, fields, canEdit, note, extraActions, onRow, query = '' }) {
  const s = useApi(`/api/${api}?limit=500${query}`);
  const [edit, setEdit] = useState(null);
  return html`<${Card} title=${title} actions=${html`${extraActions}${canEdit && html`<${Button} onClick=${() => setEdit({})}>Ekle</${Button}>`}`}>
    ${note && html`<div class="note">${note}</div>`}
    <${Loading} state=${s}>${(d) => html`<${Table} dense columns=${columns} rows=${d.rows} onRow=${onRow ?? (canEdit ? (r) => setEdit(r) : undefined)} />`}</${Loading}>
    ${edit && html`<${Modal} title=${edit.id ? 'Düzenle' : 'Yeni kayıt'} onClose=${() => setEdit(null)}>
      <${Form}
        fields=${fields}
        initial=${edit.id ? toInitial(fields, edit) : {}}
        onCancel=${() => setEdit(null)}
        onSubmit=${async (v) => {
          const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fields.find((f) => f.name === k)?.type === 'number' && x !== '' ? Number(x) : x === '' ? null : x]));
          if (edit.id) for (const f of fields) if (f.immutable) delete body[f.name];
          if (await act(() => (edit.id ? put(`/api/${api}/${edit.id}`, body) : post(`/api/${api}`, body)), 'Kaydedildi')) (setEdit(null), s.reload());
        }}
      />
    </${Modal}>`}
  </${Card}>`;
}

// ---- payment channels -------------------------------------------------------------------
export function Channels() {
  const { can, meta } = useApp();
  const [open, setOpen] = useState(null);
  return html`<${Page} title="Ödeme kanalları ve tahsilat maliyetleri" subtitle="Kesinti oranları sözleşmeden/sağlayıcıdan girilir; sistem hiçbir mağazanın oranını varsaymaz. Her değişiklik yeni sürümdür.">
    <${Crud}
      api="channels"
      title="Kanallar"
      canEdit=${false}
      extraActions=${can('channels.edit') && html`<${NewChannel} />`}
      onRow=${(r) => setOpen(r)}
      columns=${[{ key: 'code', label: 'Kod' }, { key: 'name', label: 'Ad' }, { key: 'kind', label: 'Tür' }, { key: 'settlement_delay_days', label: 'Ödeme gecikmesi (gün)', align: 'right' }, { key: 'active', label: 'Durum', render: (r) => html`<${Badge} s=${r.active ? 'active' : 'passive'} />` }]}
      fields=${[]}
    />
    ${open && html`<${ChannelFees} ch=${open} meta=${meta} onClose=${() => setOpen(null)} />`}
  </${Page}>`;
}

function NewChannel() {
  const [o, setO] = useState(false);
  return html`<${Button} onClick=${() => setO(true)}>Kanal ekle</${Button}>${o && html`<${Modal} title="Yeni ödeme kanalı" onClose=${() => setO(false)}>
    <${Form}
      fields=${[
        { name: 'code', label: 'Kod (örn. google, apple, iyzico)', required: true },
        { name: 'name', label: 'Ad', required: true },
        { name: 'kind', label: 'Tür', type: 'select', options: [['store', 'Uygulama mağazası'], ['card', 'Kart / ödeme kuruluşu'], ['bank', 'Banka transferi'], ['web', 'Web ödeme'], ['other', 'Diğer']], required: true },
        { name: 'settlement_delay_days', label: 'Tahsilatın hesaba geçme süresi (gün)', type: 'number', def: '0' },
        { name: 'active', label: 'Aktif', type: 'checkbox', def: true },
      ]}
      onCancel=${() => setO(false)}
      onSubmit=${async (v) => (await act(() => post('/api/channels', { ...v, settlement_delay_days: Number(v.settlement_delay_days || 0) }), 'Kanal eklendi')) && (setO(false), location.reload())}
    />
  </${Modal}>`}`;
}

function ChannelFees({ ch, meta, onClose }) {
  const { can } = useApp();
  const s = useApi(`/api/channels/${ch.id}/fees`);
  const [add, setAdd] = useState(false);
  return html`<${Modal} title=${`${ch.name} · kesinti sürümleri`} wide onClose=${onClose}>
    <${Loading} state=${s}>${(d) => html`<${Table} dense columns=${[
      { key: 'valid_from', label: 'Başlangıç', render: (r) => dateTr(r.valid_from) },
      { key: 'valid_to', label: 'Bitiş', render: (r) => (r.valid_to ? dateTr(r.valid_to) : 'süresiz') },
      { key: 'percent', label: 'Yüzde', align: 'right', render: (r) => `%${r.percent}` },
      { key: 'fixed_fee_minor', label: 'İşlem başı', money: 'currency' },
      { key: 'refund_fee_minor', label: 'İade ücreti', money: 'currency' },
      { key: 'chargeback_fee_minor', label: 'Ters ibraz', money: 'currency' },
      { key: 'refund_returns_fee', label: 'İadede kesinti döner', render: (r) => (r.refund_returns_fee === null || r.refund_returns_fee === undefined ? (ch.kind === 'store' ? 'Evet (mağaza)' : 'Hayır') : r.refund_returns_fee ? 'Evet' : 'Hayır') },
      { key: 'condition_note', label: 'Koşul / not' },
    ]} rows=${d.rows} empty="Kesinti tanımlı değil — bu kanaldan gelen satışlarda uyarı oluşur" />`}</${Loading}>
    ${can('channels.edit') && html`<div class="row end"><${Button} kind="primary" onClick=${() => setAdd(true)}>Yeni kesinti sürümü</${Button}></div>`}
    ${add && html`<${Modal} title="Yeni kesinti sürümü" onClose=${() => setAdd(false)}>
      <div class="note">Geçmiş işlemler kendi tarihindeki oranla kalır. Yeni oran yalnız bu tarihten sonraki olaylara uygulanır.</div>
      <${Form}
        fields=${[
          { name: 'percent', label: 'Yüzde kesinti (%)', type: 'decimal', required: true },
          { name: 'fixed_fee', label: 'İşlem başına sabit ücret', type: 'money' },
          { name: 'refund_fee', label: 'İade ücreti', type: 'money' },
          { name: 'chargeback_fee', label: 'Ters ibraz maliyeti', type: 'money' },
          { name: 'refund_returns_fee', label: 'İadede kanal kesintisi geri döner mi?', type: 'select', options: [['1', 'Evet (Google Play, App Store)'], ['0', 'Hayır']], hint: 'Boş: mağaza türündeki kanalda evet, diğerlerinde hayır' },
          { name: 'currency', label: 'Ücret para birimi', type: 'select', options: fiat(meta), required: true, def: meta.reporting_currency },
          { name: 'valid_from', label: 'Başlangıç', type: 'date', required: true, def: today() },
          { name: 'condition_note', label: 'Koşul notu (indirimli oran şartı vb.)', wide: true },
        ]}
        onCancel=${() => setAdd(false)}
        onSubmit=${async (v) => (await act(() => post(`/api/channels/${ch.id}/fees`, v), 'Kaydedildi')) && (setAdd(false), s.reload())}
      />
    </${Modal}>`}
  </${Modal}>`;
}

// ---- technical services ----------------------------------------------------------------
/**
 * The services the app reports on its own every day, as provider `oracle` (its finance-sync.mjs: person-minutes of
 * the voice rooms and calls). Picked from a list rather than typed (owners, 22 Nov 2026: "dakika başı 0.00015 USD
 * konuşandan ve dinleyenden nasıl gireceğim"); another service can still be typed.
 */
const APP_PROVIDER = 'oracle';
const APP_SERVICES = [
  ['oda_konusan_dk', 'Sesli oda: konuşan dakika (mikrofonu açık kişi × dakika)'],
  ['oda_dinleyen_dk', 'Sesli oda: dinleyen dakika (odada olup konuşmayan kişi × dakika)'],
  ['sesli_gorusme_dk', 'Bire bir sesli görüşme dakikası'],
  ['goruntulu_gorusme_dk', 'Görüntülü görüşme dakikası'],
];
const OTHER = '__other';
const serviceFields = [
  { name: 'service', label: 'Servis', type: 'select', options: [...APP_SERVICES, [OTHER, 'Başka bir servis (anahtarını yazın)']], required: true, def: APP_SERVICES[0][0] },
  { name: 'service_other', label: 'Servis anahtarı (örn. storage_gb)', show: (v) => v.service === OTHER },
];
const serviceOf = (v) => (v.service === OTHER ? String(v.service_other ?? '').trim() : v.service);
const serviceName = (key) => APP_SERVICES.find(([k]) => k === key)?.[1] ?? key;
const curName = (c) => ({ USD: 'ABD doları (USD)', TRY: 'Türk lirası (TL)', EUR: 'Euro (EUR)', GBP: 'Sterlin (GBP)' })[c] ?? c;
/** The amount fields of a tariff; every money label names the currency chosen at the top, so nobody types TL into a USD box. */
const tariffAmountFields = (meta) => [
  { name: 'currency', label: 'Para birimi (aşağıdaki bütün tutarlar bu para biriminde)', type: 'select', options: fiat(meta).map((c) => [c, curName(c)]), required: true, def: 'USD' },
  { name: 'unit', label: 'Kullanım birimi (dakika, GB, istek…)', required: true, def: 'dakika' },
  { name: 'fixed_monthly', label: (v) => `Sabit aylık ücret, ${v.currency || 'USD'} (kullanımdan bağımsız her ay ödenen; yoksa boş bırakın)`, type: 'money' },
  { name: 'included_quantity', label: 'Ücrete dahil kullanım (bu miktara kadar ek ücret yok)', type: 'decimal', def: '0' },
  { name: 'unit_price', label: (v) => `Birim başı fiyat, ${v.currency || 'USD'} (dahil kullanımın üstündeki her birim için)`, type: 'decimal', def: '0' },
  { name: 'tiers', label: 'Kademeler (isteğe bağlı) — satır başına "eşik;birim fiyat"', type: 'textarea', wide: true, hint: 'Kota üstü miktara dilimli uygulanır. Örn: 0;0.004 ⏎ 1000000;0.003' },
  { name: 'tax_percent', label: 'Vergi / ek ücret %', type: 'decimal', def: '0' },
  { name: 'payment_terms_days', label: 'Ödeme vadesi (gün)', type: 'number', def: '0' },
];
const tiersOf = (v) => (v.tiers ? v.tiers.split(/\n/).map((l) => l.split(/[;,\t]/)).filter((x) => x.length >= 2).map(([from, unit_price]) => ({ from: from.trim(), unit_price: unit_price.trim() })) : []);

export function Costs() {
  const { can, meta } = useApp();
  const [tab, setTab] = useState('month');
  const [period, setPeriod] = useState(today().slice(0, 7));
  const costs = useApi(tab === 'month' ? `/api/costs?period=${period}` : null);
  const providers = useApi('/api/providers?limit=500');
  const tariffs = useApi(tab === 'tariffs' ? '/api/tariffs' : null);
  const usage = useApi(tab === 'usage' ? `/api/usage?period=${period}` : null);
  const invoices = useApi(tab === 'invoices' ? '/api/invoices' : null);
  const [form, setForm] = useState(null);
  const [csv, setCsv] = useState(false);
  const [fix, setFix] = useState(null);
  const [ask, prompt] = usePrompt();
  const provOpts = (providers.data?.rows ?? []).map((p) => [String(p.id), p.name]);
  const total = (costs.data?.lines ?? []).reduce((m, l) => ((m[l.currency] = (m[l.currency] ?? 0n) + BigInt(l.amount_minor ?? 0)), m), {});
  return html`<${Page} title="Sunucu ve teknik servis maliyetleri" subtitle="Tarife × kullanım = tahmini maliyet; fatura gelince kesinleşir ve mutabakat yapılır. Verisi olmayan servis sıfır gösterilmez." actions=${html`<input type="month" value=${period} onChange=${(e) => setPeriod(e.target.value)} aria-label="Dönem" />`}>
    <${Tabs} tabs=${[['month', 'Aylık maliyet'], ['providers', 'Sağlayıcılar'], ['tariffs', 'Tarifeler'], ['usage', 'Kullanım kayıtları'], ['invoices', 'Faturalar ve mutabakat']]} value=${tab} onChange=${setTab} />
    ${tab === 'month' && html`<${Loading} state=${costs}>${(d) => html`
      <div class="kpis">${Object.entries(total).map(([c, v]) => html`<div class="kpi"><span class="kpi-l">Toplam (${c})</span><strong class="kpi-v">${money(v, c)}</strong></div>`)}</div>
      <${Table} columns=${[
        { key: 'category', label: 'Kategori' },
        { key: 'provider', label: 'Sağlayıcı' },
        { key: 'service', label: 'Servis' },
        { key: 'quantity', label: 'Kullanım', align: 'right', render: (r) => (r.quantity === null ? '—' : `${num(r.quantity)} ${r.unit}`) },
        { key: 'estimated_minor', label: 'Tahmin', money: 'currency' },
        { key: 'invoiced_minor', label: 'Fatura', money: 'currency' },
        { key: 'status', label: 'Durum', render: (r) => html`<${Badge} s=${r.status} />` },
        { key: 'note', label: 'Not' },
      ]} rows=${d.lines} empty="Bu dönem için tarife tanımlı değil" />`}</${Loading}>`}
    ${tab === 'providers' && html`<${Crud}
      api="providers"
      title="Servis sağlayıcılar"
      canEdit=${can('costs.edit')}
      columns=${[{ key: 'code', label: 'Kod' }, { key: 'name', label: 'Ad' }, { key: 'category', label: 'Kategori' }, { key: 'active', label: 'Durum', render: (r) => html`<${Badge} s=${r.active ? 'active' : 'passive'} />` }]}
      fields=${[
        { name: 'code', label: 'Kod', required: true, immutable: true },
        { name: 'name', label: 'Ad', required: true },
        { name: 'category', label: 'Kategori', type: 'select', required: true, options: ['Uygulama sunucuları', 'Veritabanı', 'Dosya ve medya depolama', 'Yedekleme', 'CDN ve veri transferi', 'Sesli oda altyapısı', 'Bire bir sesli görüşme', 'Görüntülü görüşme', 'Push bildirimleri', 'SMS ve doğrulama', 'E-posta', 'Analitik', 'Loglama ve izleme', 'Moderasyon ve güvenlik', 'Üçüncü taraf API', 'Alan adı ve sertifika', 'Lisans ve bakım'] },
        { name: 'active', label: 'Aktif', type: 'checkbox', def: true },
      ]}
    />`}
    ${tab === 'tariffs' && html`<div class="note">
      <strong>Sesli oda ve görüşme maliyeti:</strong> Uygulama her gün sesli odalarda konuşan ve dinleyen dakikaları, sesli ve görüntülü görüşme dakikalarını <strong>Oracle</strong> sağlayıcısı adına bu panele gönderir. Örneğin dakika başı 0,00015 USD için: <em>Yeni tarife sürümü</em> → Sağlayıcı: Oracle → Servis: "Sesli oda: konuşan dakika" → Para birimi USD → Kota üstü birim fiyat 0.00015. Dinleyen dakika için aynısını "Sesli oda: dinleyen dakika" ile ikinci tarife olarak girin. Ay sonunda kullanım × fiyat tahmini maliyet olur.
      ${!(providers.data?.rows ?? []).some((p) => p.code === APP_PROVIDER) && can('costs.edit') && html`<div style="margin-top:6px"><span class="bad">Oracle sağlayıcısı tanımlı değil; uygulamanın gönderdiği dakikalar şu an reddediliyor.</span> <${Button} onClick=${async () => (await act(() => post('/api/providers', { code: APP_PROVIDER, name: 'Oracle (sunucu ve sesli oda)', category: 'Sesli oda altyapısı', active: true }), 'Oracle sağlayıcısı eklendi')) && providers.reload()}>Oracle sağlayıcısını ekle</${Button}></div>`}
    </div>
    <${Card} title="Tarifeler" actions=${can('costs.edit') && html`<${Button} onClick=${() => setForm('tariff')}>Yeni tarife sürümü</${Button}>`}>
      <${Loading} state=${tariffs}>${(d) => html`<${Table} dense columns=${[
        { key: 'provider', label: 'Sağlayıcı' }, { key: 'service', label: 'Servis', render: (r) => serviceName(r.service) }, { key: 'unit', label: 'Birim' },
        { key: 'fixed_monthly_minor', label: 'Sabit aylık', money: 'currency' },
        { key: 'included_quantity', label: 'Dahil kota', align: 'right' },
        { key: 'unit_price', label: 'Kota üstü birim fiyat', align: 'right', render: (r) => (r.tiers ? 'kademeli' : `${r.unit_price} ${r.currency}`) },
        { key: 'tax_percent', label: 'Vergi %', align: 'right' },
        { key: 'valid', label: 'Geçerlilik', render: (r) => `${dateTr(r.valid_from)} → ${r.valid_to ? dateTr(r.valid_to) : 'süresiz'}` },
        { key: 'act', label: '', render: (r) => can('costs.edit') && html`<div class="row gap"><${Button} onClick=${() => setFix(r)}>Düzelt</${Button}><${Button} kind="danger" onClick=${async () => {
          const v = await ask(`Tarifeyi sil: ${r.provider} · ${serviceName(r.service)}`, { text: `${dateTr(r.valid_from)} başlangıçlı bu tarife silinir; varsa önceki tarife bu dönemi yeniden kapsar. Yanlış girilen tarifeler için.`, label: 'Neden siliyorsunuz?', ok: 'Tarifeyi sil' });
          if (v && (await act(() => del(`/api/tariffs/${r.id}`, { reason: v.reason }), 'Tarife silindi'))) tariffs.reload();
        }}>Sil</${Button}></div>` },
      ]} rows=${d.rows} />`}</${Loading}>
    </${Card}>`}
    ${tab === 'usage' && html`<${Card} title=${`Kullanım kayıtları (${period})`} actions=${can('costs.edit') && html`<${Button} onClick=${() => setForm('usage')}>Manuel kullanım gir</${Button}><${Button} onClick=${() => setCsv(true)}>CSV</${Button}>`}>
      <${Loading} state=${usage}>${(d) => html`<${Table} dense columns=${[{ key: 'provider', label: 'Sağlayıcı' }, { key: 'service', label: 'Servis' }, { key: 'quantity', label: 'Miktar', align: 'right', render: (r) => num(r.quantity, 2) }, { key: 'source', label: 'Kaynak' }, { key: 'recorded_at', label: 'Kayıt', render: (r) => dateTr(r.recorded_at) }, { key: 'note', label: 'Not' }]} rows=${d.rows} />`}</${Loading}>
    </${Card}>`}
    ${tab === 'invoices' && html`<${Card} title="Faturalar" actions=${can('costs.edit') && html`<${Button} onClick=${() => setForm('invoice')}>Fatura gir</${Button}>`}>
      <${Loading} state=${invoices}>${(d) => html`<${Table} dense columns=${[
        { key: 'provider', label: 'Sağlayıcı' }, { key: 'period', label: 'Dönem' }, { key: 'invoice_no', label: 'No' },
        { key: 'amount_minor', label: 'Tutar', money: 'currency' }, { key: 'tax_minor', label: 'Vergi', money: 'currency' },
        { key: 'due_on', label: 'Vade', render: (r) => dateTr(r.due_on) },
        { key: 'paid_on', label: 'Ödendi', render: (r) => (r.paid_on ? dateTr(r.paid_on) : can('costs.edit') ? html`<${Button} onClick=${async () => (await act(() => post(`/api/invoices/${r.id}/pay`, { paid_on: today() }), 'Ödendi olarak işaretlendi')) && invoices.reload()}>Ödendi</${Button}>` : '—') },
        { key: 'rec', label: 'Mutabakat', render: (r) => (r.reconciliation ? html`<${Badge} s=${r.reconciliation.status} /> ${r.reconciliation.status === 'difference' ? html`<span class="num">Δ ${money(r.reconciliation.difference_minor, r.currency)} (sistem ${money(r.reconciliation.system_minor, r.currency)})</span>` : ''}` : '—') },
        { key: 'act', label: '', render: (r) => can('costs.edit') && html`<${Button} onClick=${async () => (await act(() => post(`/api/invoices/${r.id}/reconcile`, {}), 'Mutabakat yenilendi')) && invoices.reload()}>Yeniden karşılaştır</${Button}>` },
      ]} rows=${d.rows} />`}</${Loading}>
    </${Card}>`}
    ${form === 'tariff' && html`<${Modal} title="Yeni tarife sürümü" onClose=${() => setForm(null)}>
      <div class="note">Aynı sağlayıcı+servis için önceki tarife bu tarihte kapanır. Yanlış girdiyseniz yenisini değil, satırdaki <strong>Düzelt</strong>'i kullanın.</div>
      <${Form} fields=${[
        { name: 'provider_id', label: 'Sağlayıcı', type: 'select', options: provOpts, required: true },
        ...serviceFields,
        ...tariffAmountFields(meta),
        { name: 'valid_from', label: 'Geçerlilik başlangıcı', type: 'date', required: true, def: monthStart() },
      ]} onCancel=${() => setForm(null)} onSubmit=${async (v) => {
        const { service_other, ...rest } = v;
        (await act(() => post('/api/tariffs', { ...rest, service: serviceOf(v), provider_id: Number(v.provider_id), tiers: tiersOf(v), payment_terms_days: Number(v.payment_terms_days || 0) }), 'Tarife kaydedildi')) && (setForm(null), tariffs.reload());
      }} />
    </${Modal}>`}
    ${fix && html`<${Modal} title=${`Tarifeyi düzelt: ${fix.provider} · ${serviceName(fix.service)}`} onClose=${() => setFix(null)}>
      <div class="note">${dateTr(fix.valid_from)} başlangıçlı tarifenin tutarları değişir; bu tarifeyi kullanan bütün aylar yeni tutarla hesaplanır. Değişiklik kayıt defterine yazılır.</div>
      <${Form} fields=${[...tariffAmountFields(meta), { name: 'reason', label: 'Neyi düzelttiniz? (isteğe bağlı)', wide: true }]}
        initial=${{ ...toInitial(tariffAmountFields(meta), fix), fixed_monthly: Number(fix.fixed_monthly_minor) ? minorToInput(fix.fixed_monthly_minor, fix.currency) : '', tiers: fix.tiers ? JSON.parse(fix.tiers).map((t) => `${t.from};${t.unit_price}`).join('\n') : '' }}
        onCancel=${() => setFix(null)} onSubmit=${async (v) => {
          (await act(() => put(`/api/tariffs/${fix.id}`, { ...v, tiers: tiersOf(v), payment_terms_days: Number(v.payment_terms_days || 0) }), 'Tarife düzeltildi')) && (setFix(null), tariffs.reload());
        }} />
    </${Modal}>`}
    ${prompt}
    ${form === 'usage' && html`<${Modal} title="Kullanım gir" onClose=${() => setForm(null)}>
      <${Form} fields=${[
        { name: 'provider_code', label: 'Sağlayıcı', type: 'select', options: (providers.data?.rows ?? []).map((p) => [p.code, p.name]), required: true },
        ...serviceFields,
        { name: 'period', label: 'Dönem (YYYY-AA)', required: true, def: period },
        { name: 'quantity', label: 'Miktar', type: 'decimal', required: true },
        { name: 'note', label: 'Not / kaynak', wide: true },
      ]} onCancel=${() => setForm(null)} onSubmit=${async (v) => {
        const { service_other, ...rest } = v;
        (await act(() => post('/api/usage', { ...rest, service: serviceOf(v), occurred_at: `${v.period}-01` }), 'Kaydedildi')) && (setForm(null), usage.reload());
      }} />
    </${Modal}>`}
    ${form === 'invoice' && html`<${Modal} title="Fatura gir" onClose=${() => setForm(null)}>
      <${Form} fields=${[
        { name: 'provider_id', label: 'Sağlayıcı', type: 'select', options: provOpts, required: true },
        { name: 'period', label: 'Dönem (YYYY-AA)', required: true, def: period },
        { name: 'invoice_no', label: 'Fatura no' },
        { name: 'currency', label: 'Para birimi', type: 'select', options: fiat(meta), required: true, def: 'USD' },
        { name: 'amount', label: 'Tutar (vergi hariç)', type: 'money', required: true },
        { name: 'tax', label: 'Vergi', type: 'money' },
        { name: 'due_on', label: 'Vade', type: 'date' },
        { name: 'attachment_ref', label: 'Belge bağlantısı / dosya yolu', wide: true },
      ]} onCancel=${() => setForm(null)} onSubmit=${async (v) => {
        const r = await act(() => post('/api/invoices', { ...v, provider_id: Number(v.provider_id) }));
        if (r) {
          act(async () => r, r.reconciliation.status === 'matched' ? 'Fatura kaydedildi; sistem tahminiyle eşleşti' : `Fatura kaydedildi; fark ${money(r.reconciliation.difference_minor, v.currency)}`);
          setForm(null);
          invoices.reload();
        }
      }} />
    </${Modal}>`}
    ${csv && html`<${CsvImport} kinds=${['usage']} onClose=${() => setCsv(false)} onDone=${() => usage.reload()} />`}
  </${Page}>`;
}

// ---- catalog: games, gifts, emoji, PK --------------------------------------------------------
export function Catalog() {
  const { can, meta } = useApp();
  const [tab, setTab] = useState('items');
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const rep = useApi(tab === 'report' ? `/api/reports/catalog${qs(range)}` : null);
  const cur = meta.reporting_currency;
  return html`<${Page} title="Oyun, hediye, emoji ve PK maliyetleri" subtitle="Tek seferlik lisans/üretim bedeli, aylık ücret ve kullanım başı maliyet (trafik, harici servis) ayrı izlenir.">
    <${Tabs} tabs=${[['items', 'Katalog'], ['pk', 'PK etkinlikleri'], ['report', 'Kârlılık']]} value=${tab} onChange=${setTab} />
    ${tab === 'items' && html`<${Crud}
      api="catalog"
      title="Oyun, hediye, emoji, animasyon"
      canEdit=${can('catalog.edit')}
      columns=${[
        { key: 'kind', label: 'Tür', render: (r) => ({ game: 'Oyun', gift: 'Hediye', emoji: 'Emoji', animation: 'Animasyon' })[r.kind] },
        { key: 'code', label: 'Kod' }, { key: 'name', label: 'Ad' }, { key: 'provider', label: 'Sağlayıcı' },
        { key: 'coin_price', label: 'Jeton fiyatı', align: 'right' },
        { key: 'license_cost_minor', label: 'Lisans', money: 'currency' },
        { key: 'production_cost_minor', label: 'Üretim', money: 'currency' },
        { key: 'monthly_fee_minor', label: 'Aylık', money: 'currency' },
        { key: 'per_use_cost', label: 'Kullanım başı', align: 'right' },
        { key: 'free', label: 'Ücretsiz', render: (r) => (r.free ? 'Evet' : '') },
      ]}
      fields=${[
        { name: 'kind', label: 'Tür', type: 'select', options: [['game', 'Oyun'], ['gift', 'Hediye'], ['emoji', 'Emoji'], ['animation', 'Animasyon']], required: true },
        { name: 'code', label: 'Kod (Similar Club öğe kodu)', required: true, immutable: true, hint: 'Oyun: API oyununun kimliği · Hediye: hediyenin kimliği (örn. g4) · Mağaza eşyası: ürün kodu' },
        { name: 'name', label: 'Ad', required: true },
        { name: 'provider', label: 'Sağlayıcı' },
        { name: 'coin_price', label: 'Jeton fiyatı', type: 'number', def: '0' },
        { name: 'currency', label: 'Maliyet para birimi', type: 'select', options: fiat(meta), required: true, def: cur },
        { name: 'license_cost', label: 'Lisans / satın alma bedeli (tek sefer)', type: 'money' },
        { name: 'production_cost', label: 'Animasyon üretim maliyeti (tek sefer)', type: 'money' },
        { name: 'monthly_fee', label: 'Aylık sabit ücret', type: 'money' },
        { name: 'per_use_cost', label: 'Kullanım başına maliyet (trafik, depolama)', type: 'decimal', def: '0' },
        { name: 'per_tx_fee', label: 'İşlem başına ücret', type: 'decimal', def: '0' },
        { name: 'revenue_share_percent', label: 'Sağlayıcı gelir payı %', type: 'decimal', def: '0' },
        { name: 'acquired_on', label: 'Edinme tarihi (tek seferlik bedelin gideri)', type: 'date' },
        { name: 'free', label: 'Ücretsiz / promosyon', type: 'checkbox' },
        { name: 'active', label: 'Aktif', type: 'checkbox', def: true },
      ]}
    />`}
    ${tab === 'pk' && html`<${Crud}
      api="pk"
      title="PK etkinlikleri"
      canEdit=${can('catalog.edit')}
      note="Etkinliğe ait hediye geliri, ledger’daki event_ref alanı bu kodla eşleşen hediyelerden hesaplanır."
      columns=${[{ key: 'code', label: 'Kod' }, { key: 'name', label: 'Ad' }, { key: 'kind', label: 'Tür', render: (r) => (r.kind === 'in_room' ? 'Oda içi' : 'Odalar arası') }, { key: 'starts_at', label: 'Başlangıç' }, { key: 'ends_at', label: 'Bitiş' }, { key: 'reward_type', label: 'Ödül' }, { key: 'reward_cost_minor', label: 'Ödül maliyeti', money: 'currency' }]}
      fields=${[
        { name: 'code', label: 'Kod', required: true, immutable: true },
        { name: 'name', label: 'Ad', required: true },
        { name: 'kind', label: 'Tür', type: 'select', options: [['in_room', 'Oda içi takım PK'], ['cross_room', 'Odalar arası takım PK']], required: true },
        { name: 'starts_at', label: 'Başlangıç (YYYY-AA-GG SS:DD)', required: true },
        { name: 'ends_at', label: 'Bitiş', required: true },
        { name: 'reward_type', label: 'Ödül türü', required: true },
        { name: 'currency', label: 'Para birimi', type: 'select', options: fiat(meta), required: true, def: cur },
        { name: 'reward_cost', label: 'Dağıtılan ödül maliyeti', type: 'money' },
        { name: 'note', label: 'Not', wide: true },
      ]}
    />`}
    ${tab === 'report' && html`<${Card} title="Kalem bazında kârlılık" actions=${html`<${DateRange} value=${range} onChange=${setRange} />`}>
      <${Loading} state=${rep}>${(d) => html`
        <${Table} dense columns=${[
          { key: 'name', label: 'Öğe' }, { key: 'kind', label: 'Tür' }, { key: 'uses', label: 'Kullanım', align: 'right' },
          { key: 'revenue', label: 'Gelir (jeton değeri)', money: cur }, { key: 'commissions', label: 'Yayıncı/ajans payı', money: cur },
          { key: 'total', label: 'Maliyet', money: cur }, { key: 'net_contribution', label: 'Net katkı', money: cur },
        ]} rows=${d.items} empty="Dönemde kullanım/maliyet yok" />
        <h3>PK etkinlikleri</h3>
        <${Table} dense columns=${[{ key: 'name', label: 'Etkinlik' }, { key: 'gift_revenue', label: 'Hediye geliri', money: cur }, { key: 'reward_cost', label: 'Ödül maliyeti', money: cur }, { key: 'result', label: 'Sonuç', money: cur }]} rows=${d.pk} empty="Dönemde PK yok" />
      `}</${Loading}>
    </${Card}>`}
  </${Page}>`;
}
