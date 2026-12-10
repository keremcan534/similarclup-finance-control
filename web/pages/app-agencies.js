// Uygulama › Ajans merkezi: the Similar Club app's agency network from the centre's side, through its admin API
// (server/app-admin.ts passes each call on as the signed-in panel user; the app checks and records every step as the
// Finance Control account). Özet, Ajanslar (the tree with rates, tiers and 30-day figures; status, rate, tier,
// parent, a streamer's agency, transition commission, a new agency), Başvurular, Transferler, Ayrılma talepleri (a streamer's
// request to leave her agency: the centre lowers the fee, lets her go free or closes it), Performans, Rapor,
// Simülasyon, Denetim and, with its own permission, the commission ledger and the network's rules. Staff roles and
// permissions, BD assignment, operations score, violations, appeals and the background jobs stay in the app.
import { Badge, Button, Card, DateRange, Form, ID_HINT, Kpi, Loading, Modal, Page, Table, Tabs, accountOf, act, dateTimeTr, dateTr, get, html, monthStart, num, post, showError, toast, today, useApi, useApp, useEffect, usePrompt, useRef, useState } from '../lib.js';
import { Chips } from './app-finance.js';
import { intentRef } from '../intent-ref.js';
import { levelPendingText, platformFigures } from '../agency-money.js';

// The app's words (app/src/lib/agency-net.ts).
const STATUS = { draft: ['draft', 'Taslak'], pending: ['pending', 'Onay bekliyor'], approved: ['active', 'Aktif'], rejected: ['rejected', 'Reddedildi'], suspended: ['warning', 'Askıda'], closed: ['closed', 'Kapatıldı'] };
const AStatus = ({ s }) => html`<${Badge} s=${STATUS[s]?.[0] ?? 'passive'} label=${STATUS[s]?.[1] ?? s} />`;
const TRANSFER_TEXT = { streamer_move: 'Yayıncı transferi', streamer_leave: 'Ajanstan ayrılma', independence: 'Bağımsızlık', change_parent: 'Üst ajans değişikliği', sub_close: 'Alt ajans kapatma' };
const TRANSFER_STATUS = { all: ['passive', 'Tümü'], pending: ['pending', 'Onay bekliyor'], completed: ['resolved', 'Tamamlandı'], rejected: ['rejected', 'Reddedildi'], cancelled: ['cancelled', 'İptal edildi'] };
const PARTY_TEXT = { from: 'Mevcut ajans', to: 'Yeni ajans', parent: 'Üst ajans', streamer: 'Yayıncı', center: 'Merkez' };
const CHANGE_TEXT = { up: 'Seviye yükseldi', down: 'Seviye düştü', same: 'Seviye korundu', held: 'Merkez sabitledi', waiting: 'Kesinleşmesi bekleniyor' };
const FLAG_TEXT = { decline: 'Puanı hızlı düştü', low_active: 'Aktif yayıncı az', review: 'İnceleme önerilir', spike: 'Ani hacim artışı', overtaken: 'Alt ajansı geçti' };
const INCOME_TEXT = { gift: 'Hediye', lucky_gift: 'Şans hediyesi', campaign: 'Kampanya', bonus: 'Bonus', task_reward: 'Görev ödülü', refund: 'İade', other: 'Diğer', message: 'Mesaj', call: 'Arama' };

const pct = (r) => (r === null || r === undefined ? '—' : `%${(Number(r) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}`);
const dia = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 }));
const usd = (n) => `$${num(n, 2)}`;
/** A percent as people type it (25 or 25,5) as the rate the app keeps (0.255); NaN when it isn't a number. */
const rateOf = (s) => {
  const v = Number(String(s ?? '').trim().replace(',', '.'));
  return String(s ?? '').trim() && Number.isFinite(v) ? Math.round(v * 100) / 10000 : NaN;
};
/** A day picked in a date field as the start of that day in Türkiye (the app's time), or undefined: now. */
const dayStart = (d) => (d ? `${d}T00:00:00+03:00` : undefined);
const nextDay = (d) => new Date(Date.parse(`${d}T00:00:00+03:00`) + 864e5).toISOString();
/** A request id for a write the app makes once (a manual income, an adjustment): a retry is a replay, not a second row. */
// One ref per money action, the same again on a retry after a lost answer, so the app books it once (intent-ref.js).
const incomeRef = intentRef('fc-');
const adjustRef = intentRef('fc-');
const reclaimRef = intentRef('fc-');
const penaltyRef = intentRef('fc-');
const finePenaltyRef = intentRef('fc-');
/** This week's Monday in Türkiye (the app's week), as a date field's value. */
const weekMonday = () => {
  const t = new Date(Date.now() + 3 * 3600e3);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - ((t.getUTCDay() + 6) % 7))).toISOString().slice(0, 10);
};
/** The kinds of fine (Defter › Ceza türleri). */
const fetchTypes = async () => (await get('/api/app/agency/penalty-types')).types ?? [];
const short = (id) => (id ? `${String(id).slice(0, 8)}…` : '—');
const json = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export function AppAgencies() {
  const { can } = useApp();
  const [tab, setTab] = useState(can('app.agencies') ? 'overview' : 'leaves');
  // A role with only the leave permissions sees only Ayrılma talepleri (and calls nothing else).
  const centre = can('app.agencies');
  const leaves = can('app.agency_leaves') || can('app.agency_leaves_manage');
  const settings = useApi(centre || can('app.agency_ledger') ? '/api/app/agency/settings' : null);
  const tabs = !centre ? [['leaves', 'Ayrılma talepleri']] : [
    ['overview', 'Özet'],
    ['agencies', 'Ajanslar'],
    ['applications', 'Başvurular'],
    ['transfers', 'Transferler'],
    ...(leaves ? [['leaves', 'Ayrılma talepleri']] : []),
    ['fines', 'Yayıncı cezaları'],
    ['report', 'Rapor'],
    ['simulate', 'Simülasyon'],
    ['audit', 'Denetim'],
    ...(can('app.agency_ledger') ? [['ledger', 'Defter'], ['rules', 'Ağ kuralları']] : []),
  ];
  const s = settings.data?.values ?? null;
  return html`<${Page}
    title="Ajans merkezi"
    subtitle=${`Uygulamanın ajans ağı, merkezin gözünden: ağaç, başvurular, durum, haftalık seviyeler (komisyon her ajansın kendi yayıncılarının haftasından), transferler, ayrılma talepleri, yayıncı cezaları, rapor ve simülasyon${can('app.agency_ledger') ? ', komisyon defteri ve ağ kuralları' : ''}. Her adımı uygulama denetler ve ajansa bildirir; geçmiş kazançlar hiçbir değişiklikle değişmez. Personel rolleri, BD atama, ihlal ve itirazlar uygulamada.`}
  >
    <${Tabs} tabs=${tabs} value=${tab} onChange=${setTab} />
    ${tab === 'overview' && centre && html`<${Overview} onTab=${(k) => (k === 'levels' ? (location.hash = '#/app-agency-levels') : setTab(k))} />`}
    ${tab === 'agencies' && centre && html`<${Agencies} s=${s} />`}
    ${tab === 'applications' && centre && html`<${Applications} />`}
    ${tab === 'transfers' && centre && html`<${Transfers} s=${s} />`}
    ${tab === 'leaves' && leaves && html`<${Leaves} s=${s} />`}
    ${tab === 'fines' && centre && html`<${StreamerFines} />`}
    ${tab === 'report' && centre && html`<${Report} />`}
    ${tab === 'simulate' && centre && html`<${Simulate} s=${s} />`}
    ${tab === 'audit' && centre && html`<${Audit} />`}
    ${tab === 'ledger' && can('app.agency_ledger') && html`<${Ledger} settings=${settings} />`}
    ${tab === 'rules' && can('app.agency_ledger') && html`<${Rules} settings=${settings} />`}
  </${Page}>`;
}

// ---- Özet -----------------------------------------------------------------------------------------------
function Overview({ onTab }) {
  const o = useApi('/api/app/agency/overview');
  return html`<${Loading} state=${o}>${(d) => html`<div class="kpis" style="margin-top:12px">
    <${Kpi} label="Üst ajans" value=${num(d.tops)} sub=${`alt ajans ${num(d.subs)}`} onClick=${() => onTab('agencies')} />
    <${Kpi} label="Bağlı yayıncı" value=${num(d.streamers)} />
    <${Kpi} label="Onay bekleyen başvuru" value=${num(d.pending)} tone=${d.pending ? 'warn' : ''} note=${d.pending ? 'Başvurular sekmesinde' : ''} onClick=${() => onTab('applications')} />
    <${Kpi} label="Askıdaki ajans" value=${num(d.suspended)} />
    <${Kpi} label="Son 30 gün matrah" value=${`${dia(d.base30)} elmas`} sub=${usd(d.usd.base30)} onClick=${() => onTab('report')} />
    <${Kpi} label="Son 30 gün ajans komisyonu" value=${`${dia(d.commission30)} elmas`} sub=${`${usd(d.usd.commission30)} · havuz sınırı ${pct(d.poolCap)}`} note=${levelPendingText(d.levelPendingBase30)} />
    <${Kpi} label="Son 30 gün BD payı" value=${`${dia(d.bd30)} elmas`} />
    <${Kpi} label="Açık ödeme talebi" value=${num(d.payouts_open_count)} sub=${`${dia(d.payouts_open)} elmas · Ajans ödemeleri sayfasında`} />
    <${Kpi} label="Merkez onayı bekleyen transfer" value=${num(d.transfers_waiting)} tone=${d.transfers_waiting ? 'warn' : ''} note=${d.transfers_waiting ? 'Transferler sekmesinde' : ''} onClick=${() => onTab('transfers')} />
    <${Kpi} label="Açık ajans itirazı" value=${num(d.appeals_open)} sub="uygulamada karara bağlanır" />
    <${Kpi} label="Komisyonu hesaplanmamış gelir" value=${num(d.calc_pending)} />
  </div>`}</${Loading}>
  <${Assistants} />`;
}

/**
 * Ajans asistanları (owners, 22 Nov 2026: "1 ile 10 arasında rakamı seçip tüm ajanslar için aktif yapabilmeliyiz"):
 * how many assistants every agency may add, in sight on the first tab (it was one row of the network rules' JSON).
 * The same rule as there (assistant_policy, the app's agency-lib.mjs), so it needs the ledger's permission.
 */
function Assistants() {
  const { can } = useApp();
  const settings = useApi(can('app.agency_ledger') ? '/api/app/agency/settings' : null);
  const [edit, setEdit] = useState(false);
  if (!can('app.agency_ledger')) return null;
  return html`<${Card} title="Ajans asistanları">
    <${Loading} state=${settings}>${(d) => {
      const max = d.values.assistant_policy?.max ?? 1;
      return html`<div class="row gap wrap" style="align-items:center">
        <span>Her ajans en fazla <strong>${max === 0 ? 'hiç' : `${max} kişi`}</strong> asistan ekleyebilir. Bu sayı bütün ajanslar için geçerlidir.</span>
        <span style="flex:1"></span>
        <${Button} kind="primary" onClick=${() => setEdit(true)}>Değiştir</${Button}>
      </div>
      ${edit && html`<${SettingEditor} k="assistant_policy" value=${d.values.assistant_policy} onClose=${() => setEdit(false)} onSaved=${() => (setEdit(false), toast('Asistan sınırı kaydedildi'), settings.reload())} />`}`;
    }}</${Loading}>
  </${Card}>`;
}

// ---- Ajanslar -------------------------------------------------------------------------------------------
const A_STATUS = [
  ['approved', 'Aktif'],
  ['suspended', 'Askıda'],
  ['pending', 'Onay bekliyor'],
  ['all', 'Tümü'],
];

function Agencies({ s }) {
  const { can } = useApp();
  const tree = useApi('/api/app/agency/tree');
  const [status, setStatus] = useState('approved');
  const [text, setText] = useState('');
  const [open, setOpen] = useState(null);
  const [create, setCreate] = useState(false);
  const nodes = tree.data?.nodes ?? [];
  const byId = Object.fromEntries(nodes.map((a) => [a.id, a]));
  const q = text.trim().toLocaleLowerCase('tr-TR');
  const topName = (a) => (a.parentId ? byId[a.parentId]?.name ?? '' : a.name);
  const shown = nodes
    .filter((a) => (status === 'all' || a.status === status) && (!q || a.name.toLocaleLowerCase('tr-TR').includes(q) || String(a.code ?? '').toLocaleLowerCase('tr-TR') === q))
    .sort((x, y) => topName(x).localeCompare(topName(y), 'tr') || x.level - y.level || x.name.localeCompare(y.name, 'tr'));
  return html`
    <div class="row gap wrap" style="margin:12px 0">
      <${Chips} value=${status} options=${A_STATUS.map(([k, l]) => [k, `${l} (${num(k === 'all' ? nodes.length : nodes.filter((a) => a.status === k).length)})`])} onChange=${setStatus} />
      <input value=${text} onInput=${(e) => setText(e.target.value)} placeholder="Ajans adı ya da kodu" />
      ${can('app.agencies') && html`<${Button} kind="primary" onClick=${() => setCreate(true)}>Yeni ajans</${Button}>`}
    </div>
    <${Loading} state=${tree}>${(d) => html`
      <p class="muted">Havuz sınırı ${pct(d.poolCap)} · üst ajans oranı ${pct(d.topRate)}. Bir satıra tıklayınca ayrıntı ve işlemler açılır.</p>
      <${Table}
        empty="Bu listede ajans yok"
        onRow=${(a) => setOpen(a.id)}
        columns=${[
          { key: 'name', label: 'Ajans', render: (a) => html`${a.parentId ? html`<span class="muted">↳ </span>` : ''}<strong>${a.name}</strong> <small class="muted num">${a.code ?? ''}</small><br /><small class="muted">${a.parentId ? `alt ajans · ${byId[a.parentId]?.name ?? ''}` : 'üst ajans'}${a.owner ? ` · ${a.owner}` : ''}</small>` },
          { key: 'status', label: 'Durum', render: (a) => html`<${AStatus} s=${a.status} />` },
          { key: 'tier', label: 'Kademe', render: (a) => (a.parentId ? a.tierName ?? '—' : '—') },
          { key: 'rate', label: 'Oran', align: 'right', render: (a) => html`${pct(a.rate)}${a.parentId && a.parentShare ? html`<br /><small class="muted">üste ${pct(a.parentShare)}</small>` : ''}${a.upcoming ? html`<br /><small class="muted">${dateTr(a.upcoming.effectiveFrom)}: ${pct(a.upcoming.rate)}</small>` : ''}` },
          { key: 'streamers', label: 'Yayıncı', align: 'right', render: (a) => num(a.streamers) },
          { key: 'volume30', label: '30 gün hacim', align: 'right', render: (a) => html`${dia(a.volume30)}${!a.parentId && a.orgVolume30 !== a.volume30 ? html`<br /><small class="muted">ağ ${dia(a.orgVolume30)}</small>` : ''}` },
          { key: 'earned30', label: '30 gün kazanç', align: 'right', render: (a) => dia(a.earned30) },
        ]}
        rows=${shown}
      />`}</${Loading}>
    ${open && byId[open] && html`<${AgencyDetail} a=${byId[open]} nodes=${nodes} s=${s} onClose=${() => setOpen(null)} onChanged=${() => tree.reload()} />`}
    ${create && html`<${CreateAgency} nodes=${nodes} onClose=${() => setCreate(false)} onSaved=${(msg) => (setCreate(false), msg && toast(msg), tree.reload())} />`}`;
}

function AgencyDetail({ a, nodes, s, onClose, onChanged }) {
  const { can } = useApp();
  const [ask, prompt] = usePrompt();
  const [split, setSplit] = useState(null);
  const [bd, setBd] = useState(null);
  const live = a.status === 'approved' || a.status === 'suspended';
  useEffect(() => {
    if (!live) return;
    let on = true;
    post('/api/app/agency/simulate', { base: 100000, agencyId: a.id }).then((r) => on && setSplit(r), () => {});
    return () => (on = false);
  }, [a.id]);
  const tops = nodes.filter((x) => !x.parentId && x.id !== a.id && x.status === 'approved');
  const done = (text) => (r) => r && (toast(text), onChanged());
  const reason = { name: 'reason', label: 'Gerekçe (ajansa bildirilir, 3–300)', type: 'textarea', required: true, wide: true };
  const status = async (to) => {
    const title = { suspended: 'Ajansı askıya al', approved: 'Ajansı yeniden aç', closed: 'Ajansı kapat' }[to];
    const text = to === 'closed' ? 'Ajans kapanır, yayıncıları ajanstan ayrılır, bekleyen talepleri iptal olur. Alt ajansı varsa önce onlar kapatılmalı ya da taşınmalı. Para kayıtları olduğu gibi kalır.' : to === 'suspended' ? 'Askıdaki ajans yeni komisyon kazanmaz; kayıtları ve bakiyesi olduğu gibi kalır.' : 'Ajans yeniden aktif olur.';
    const v = await ask(title, { text, fields: [reason], ok: title });
    if (v) done('Ajansın durumu değişti')(await act(() => post('/api/app/agency/status', { id: a.id, status: to, reason: v.reason })));
  };
  const parent = async () => {
    const v = await ask('Üst ajansı değiştir', {
      text: 'Ajans seçilen üst ajansın altına taşınır ya da bağımsız (üst ajans) olur. Geçmiş komisyonlar değişmez.',
      fields: [{ name: 'parent', label: 'Yeni üst ajans', type: 'select', options: [['', 'Bağımsız (üst ajans yok)'], ...tops.map((t) => [t.id, `${t.name} (${t.code})`])], required: true, def: a.parentId ?? '' }, reason],
      ok: 'Taşı',
    });
    if (v) done('Ajans taşındı')(await act(() => post('/api/app/agency/parent', { id: a.id, parentId: v.parent || null, reason: v.reason })));
  };
  const assign = async (link) => {
    const v = await ask(link ? 'Yayıncıyı bu ajansa transfer et' : 'Yayıncıyı ajansından çıkar', {
      text: link ? 'Yayıncı bulunduğu ajanstan çıkıp bu ajansa geçer (merkez kararı; transfer ücreti yok). Transferler › Merkezin taşıdığı yayıncılar listesinde görünür.' : 'Yayıncı bağlı olduğu ajanstan çıkar ve ajanssız kalır.',
      fields: [{ name: 'streamer', label: 'Yayıncının ID’si', type: 'text', required: true, wide: true, hint: ID_HINT }, reason],
      ok: link ? 'Transfer et' : 'Çıkar',
    });
    if (v) done(link ? 'Yayıncı bu ajansa transfer edildi' : 'Yayıncı ajansından çıktı')(await act(async () => post('/api/app/agency/assign', { streamer: await accountOf(v.streamer), ...(link ? { agencyId: a.id } : {}), reason: v.reason })));
  };
  // Yayıncıyı geri al (owners, 5 Dec 2026): a streamer who joined another agency with another account, proven by the
  // agencies, comes back as of a day with what she earned since (the app's agency-admin.mjs reclaim).
  const reclaim = async () => {
    const v = await ask('Yayıncıyı bu ajansa geri al', {
      text: 'Başka bir hesapla yeni ajansa geçtiği kanıtlanan yayıncı, seçilen günden geçerli olarak bu ajansa döner. O günden beri yeni ajansın ondan aldığı komisyon (asistan ve BD payıyla) geri alınır, bu ajansa kendi oranıyla yazılır. Yayıncının kendi elması değişmez. En fazla 31 gün geriye gidilir; iki ajansa da bildirim gider.',
      fields: [
        { name: 'streamer', label: 'Yayıncının ID’si', type: 'text', required: true, wide: true, hint: ID_HINT },
        { name: 'since', label: 'Hangi günden beri', type: 'date', required: true, def: weekMonday() },
        { name: 'reason', label: 'Kanıt ve gerekçe (iki ajansa bildirilir, 3–300)', type: 'textarea', required: true, wide: true },
      ],
      ok: 'Geri al',
    });
    if (!v) return;
    const r = await act(async () => {
      const streamer = await accountOf(v.streamer);
      return post('/api/app/agency/reclaim', { streamer, agencyId: a.id, since: dayStart(v.since), reason: v.reason, ref: reclaimRef.for({ streamer, agencyId: a.id, since: v.since }) });
    });
    if (r) (reclaimRef.done(), toast(`Yayıncı geri alındı: ${num(r.moved)} gelir, ${dia(r.toAmount)} elmas komisyon bu ajansa yazıldı`), onChanged());
  };
  // Ajans cezaları (owners, 5 Dec 2026): a fine in diamonds, counted at once (the app's agency-admin.mjs penalty).
  const penalty = async () => {
    const types = await act(() => fetchTypes());
    const open = (types ?? []).filter((t) => t.active);
    if (!open.length) return types && showError(new Error('Açık ceza türü yok: Ajans merkezi › Defter › Ceza türleri'));
    const v = await ask('Ceza kes', {
      text: 'Ceza ajansın bakiyesinden hemen düşer; bakiye eksiye düşerse ajans, kazancı borcu kapatana kadar para çekemez. Ajansa bildirilir.',
      fields: [
        { name: 'typeId', label: 'Ceza türü', type: 'select', required: true, def: String(open[0].id), options: open.map((t) => [String(t.id), t.diamonds ? `${t.name} (${dia(t.diamonds)} elmas)` : t.name]) },
        { name: 'diamonds', label: 'Elmas (boş: türün tutarı)', type: 'number' },
        { name: 'reason', label: 'Kanıt ve gerekçe (ajansa bildirilir, 3–300)', type: 'textarea', required: true, wide: true },
      ],
      ok: 'Ceza kes',
    });
    if (!v) return;
    const t = open.find((x) => String(x.id) === String(v.typeId));
    const diamonds = String(v.diamonds ?? '').trim() ? Number(v.diamonds) : t.diamonds;
    if (!Number.isSafeInteger(diamonds) || diamonds < 1) return showError(new Error('Bu türün hazır tutarı yok: cezayı elmas olarak yazın'));
    if (!confirm(`${a.name} ajansına ${dia(diamonds)} elmas ceza kesilecek.`)) return;
    const r = await act(() => post('/api/app/agency/penalty', { agencyId: a.id, typeId: t.id, diamonds, reason: v.reason, ref: penaltyRef.for({ agencyId: a.id, typeId: t.id, diamonds }) }));
    if (!r) return;
    penaltyRef.done();
    toast(`Ceza kesildi. Ajansın bakiyesi ${dia(r.balance)} elmas${r.openPayout ? '; açık ödeme talebinden düşmez, bir sonrakinden düşer' : ''}`);
    onChanged();
  };
  const transition = async () => {
    const v = await ask('Geçiş komisyonu', {
      text: 'Bağımsızlaşan bu ajansın eski üst ajansı, belirlenen süre boyunca matrahtan bu oranda pay almaya devam eder.',
      fields: [
        { name: 'old', label: 'Eski üst ajans', type: 'select', required: true, def: tops[0]?.id ?? '', options: tops.map((t) => [t.id, `${t.name} (${t.code})`]) },
        { name: 'rate', label: 'Oran (%)', type: 'decimal', required: true },
        { name: 'start', label: 'Başlangıç günü (boş: hemen)', type: 'date' },
        { name: 'end', label: 'Bitiş günü', type: 'date', required: true },
        { name: 'scope', label: 'Kapsam', type: 'select', required: true, def: 'existing', options: [['existing', 'Yalnız mevcut yayıncılar'], ['all', 'Bütün yayıncılar']] },
        reason,
      ],
      ok: 'Kaydet',
    });
    if (!v) return;
    const r = rateOf(v.rate);
    if (!Number.isFinite(r)) return showError(new Error('Oranı yüzde olarak yazın'));
    done('Geçiş komisyonu kaydedildi')(await act(() => post('/api/app/agency/transition', { agencyId: a.id, oldParentId: v.old, rate: r, ...(v.start ? { startsAt: dayStart(v.start) } : {}), endsAt: dayStart(v.end), scope: v.scope, reason: v.reason })));
  };
  // Its own room (owners, 25 Nov 2026): linked by the room's ID; Odalar shows it under this agency's name.
  const room = async (off) => {
    if (off) {
      if (!confirm(`“${a.room?.title ?? 'Oda'}” bu ajanstan ayrılır; Odalar'da oda sahibinin kendi ajansıyla (varsa) görünür.`)) return;
      return done('Oda ajanstan ayrıldı')(await act(() => post('/api/app/agency/room', { agencyId: a.id, roomNo: null })));
    }
    const v = await ask(a.room ? 'Ajansın odasını değiştir' : 'Ajansa oda bağla', {
      text: 'Odanın ID’sini yazın (oda sahibinin ID’si). Oda, sahibi kim olursa olsun Odalar’da bu ajansın adıyla görünür; odanın sahibi değişmez. Bir oda yalnız bir ajansa bağlanır.',
      fields: [{ name: 'roomNo', label: 'Oda ID’si', type: 'text', required: true, wide: true, def: a.room?.no ?? '' }],
      ok: 'Bağla',
    });
    if (v) done('Oda ajansa bağlandı')(await act(() => post('/api/app/agency/room', { agencyId: a.id, roomNo: v.roomNo.trim() })));
  };
  // Oda oluştur (owners, 5 Dec 2026): a new room for the agency, linked at once; the person needs no Cömertlik level.
  const createRoom = async () => {
    const v = await ask('Ajansa oda oluştur', {
      text: `Yeni oda açılır ve hemen bu ajansa bağlanır. Oda, ajansın yöneticisinin${a.owner ? ` (${a.owner})` : ''} olur; başkasının olacaksa ID’sini yazın. Cömertlik seviyesi şartı aranmaz. Kişinin zaten açık odası varsa “Oda bağla” ile onu bağlayın.`,
      fields: [
        { name: 'title', label: 'Oda adı', type: 'text', wide: true, def: a.name.slice(0, 40) },
        { name: 'ownerNo', label: 'Oda sahibinin ID’si (boş: ajans yöneticisi)', type: 'text', wide: true, def: '' },
      ],
      ok: 'Oluştur',
    });
    if (v) done('Oda oluşturuldu ve ajansa bağlandı')(await act(() => post('/api/app/agency/room/create', { agencyId: a.id, title: v.title.trim(), ...(v.ownerNo?.trim() ? { ownerNo: v.ownerNo.trim() } : {}) })));
  };
  // Aile oluştur (owners, 5 Dec 2026): a free family for the agency's person, the same as Aileler › Aile oluştur.
  const createFamily = async () => {
    const v = await ask('Ajans için aile oluştur', {
      text: `Aile ücretsiz kurulur. Kurucu ailenin reisi olur: boş bırakılırsa ajansın yöneticisi${a.owner ? ` (${a.owner})` : ''}. Zaten bir ailede olan kişi için kurulamaz. Aile adı 2–24 karakter; açık ailelerde tekrar etmez.`,
      fields: [
        { name: 'name', label: 'Aile adı (2–24)', type: 'text', required: true, wide: true, def: a.name.slice(0, 24) },
        { name: 'founder', label: 'Kurucunun ID’si (boş: ajans yöneticisi)', type: 'text', wide: true, def: a.ownerNo ?? '' },
      ],
      ok: 'Aileyi kur',
    });
    if (!v) return;
    const no = (v.founder ?? '').trim() || a.ownerNo;
    if (!no) return showError(new Error('Kurucunun ID’sini yazın'));
    done('Aile kuruldu')(await act(async () => post('/api/app/families/create', { name: v.name.trim(), founder: await accountOf(no) })));
  };
  const bdReport = useApi(bd === 'open' && a.bd ? `/api/app/agency/bd-report?bd=${encodeURIComponent(a.bd)}` : null);
  return html`<${Modal} title=${a.name} wide onClose=${onClose}>
    ${prompt}
    <div class="kpis">
      <${Kpi} label="Durum" value=${STATUS[a.status]?.[1] ?? a.status} sub=${`${a.parentId ? 'alt ajans' : 'üst ajans'} · kod ${a.code ?? '—'}`} />
      <${Kpi} label="Bu haftanın oranı" value=${pct(a.rate)} sub=${a.tierName ? `geçen hafta ${a.tierName}` : 'haftalık seviyeden'} />
      <${Kpi} label="Yayıncı" value=${num(a.streamers)} sub=${a.owner ? `yönetici ${a.owner}${a.ownerNo ? ` · ID ${a.ownerNo}` : ''}` : ''} />
      <${Kpi} label="30 gün hacim" value=${`${dia(a.volume30)} elmas`} sub=${a.parentId ? '' : `ağın tamamı ${dia(a.orgVolume30)}`} />
      <${Kpi} label="30 gün kazanç" value=${`${dia(a.earned30)} elmas`} />
    </div>
    ${split && html`<${Card} title="Haftada 100.000 elmas olsa (yeterli aktif yayıncıyla)">
      <${Table} dense columns=${[
        { key: 'agency', label: 'Ajans' },
        { key: 'kind', label: 'Pay', render: (x) => (x.kind === 'direct' ? 'Doğrudan' : 'Fark (üst ajans)') },
        { key: 'rate', label: 'Oran', align: 'right', render: (x) => pct(x.rate) },
        { key: 'amount', label: 'Elmas', align: 'right', render: (x) => dia(x.amount) },
      ]} rows=${split.shares} />
      <p class="muted">Toplam ${pct(split.totalRate)} · havuz ${dia(split.pool)} elmas · platforma kalan ${dia(split.platformKeeps)} elmas</p>
    </${Card}>`}
    <${Card} title="Ajansın odası" actions=${can('app.agencies') && (a.status === 'approved' || a.status === 'suspended') && html`<div class="row gap">${a.room && html`<${Button} kind="ghost" onClick=${() => room(true)}>Ayır</${Button}>`}<${Button} onClick=${() => room(false)}>${a.room ? 'Değiştir' : 'Oda bağla'}</${Button}>${!a.room && html`<${Button} kind="primary" onClick=${createRoom}>Oda oluştur</${Button}>`}</div>`}>
      <p>${a.room ? html`<strong>${a.room.title}</strong> <span class="muted num">· Oda ID ${a.room.no ?? '—'}</span>` : html`<span class="muted">Bağlı oda yok. Odalar’da ajansın adı, sahibinin ya da yayıncılarının odalarında görünür.</span>`}</p>
    </${Card}>
    ${can('app.agencies') && (a.status === 'approved' || a.status === 'suspended') && html`<${Card} title="Aile" actions=${html`<${Button} kind="primary" onClick=${createFamily}>Aile oluştur</${Button}>`}>
      <p class="muted">Ajans için ücretsiz aile kurar; kurucu (boşsa ajansın yöneticisi) ailenin reisi olur. Aile, Aileler sayfasında yönetilir.</p>
    </${Card}>`}
    ${a.bd && html`<${Card} title="BD" actions=${bd !== 'open' && html`<${Button} onClick=${() => setBd('open')}>BD raporunu göster</${Button}>`}>
      <p>${a.bdName ?? 'BD'}${a.bdNo ? html` <span class="muted num">· ID ${a.bdNo}</span>` : ''}</p>
      ${bd === 'open' && html`<${Loading} state=${bdReport}>${(r) => html`
        <p class="muted">BD payı ${pct(r.policy?.rate)} · ${num(r.agencies.length)} ajans</p>
        <${Table} dense empty="Dönem kaydı yok" columns=${[
          { key: 'period', label: 'Dönem' },
          { key: 'amount', label: 'Elmas', align: 'right', render: (x) => dia(x.amount) },
          { key: 'usd', label: 'USD', align: 'right', render: (x) => usd(x.usd) },
        ]} rows=${r.ledger} />`}</${Loading}>`}
    </${Card}>`}
    ${can('app.agencies') &&
    html`<div class="row gap wrap" style="margin-top:12px">
      ${a.status === 'approved' && html`<${Button} kind="danger" onClick=${() => status('suspended')}>Askıya al</${Button}>`}
      ${a.status === 'suspended' && html`<${Button} kind="primary" onClick=${() => status('approved')}>Yeniden aç</${Button}>`}
      ${live && html`<${Button} kind="danger" onClick=${() => status('closed')}>Kapat</${Button}>`}
      ${a.status === 'approved' && html`<${Button} onClick=${parent}>Üst ajansı değiştir</${Button}>`}
      ${live && html`<${Button} onClick=${() => assign(true)}>Yayıncıyı bu ajansa transfer et</${Button}>`}
      ${a.status === 'approved' && can('app.agency_ledger') && html`<${Button} onClick=${reclaim}>Yayıncıyı geri al</${Button}>`}
      ${a.status !== 'closed' && can('app.agency_ledger') && html`<${Button} kind="danger" onClick=${penalty}>Ceza kes</${Button}>`}
      <${Button} kind="ghost" onClick=${() => assign(false)}>Yayıncıyı ajanstan çıkar</${Button}>
      ${!a.parentId && live && html`<${Button} kind="ghost" onClick=${transition}>Geçiş komisyonu</${Button}>`}
    </div>`}
  </${Modal}>`;
}

function CreateAgency({ nodes, onClose, onSaved }) {
  const tops = nodes.filter((x) => !x.parentId && x.status === 'approved');
  return html`<${Modal} title="Yeni ajans" onClose=${onClose}>
    <p class="muted">Merkezin kurduğu ajans hemen onaylanır. Yönetici hesabı verilirse ajansın sahibi o olur. Oda ID’si yazılırsa o oda ajansın odası olur (sonradan da ajansın penceresinden bağlanır). “Odayı da oluştur” ve “Aileyi de kur” yöneticinin ID’sine kurulur; oda için Cömertlik seviyesi şartı aranmaz.</p>
    <${Form}
      submitLabel="Kur ve onayla"
      onCancel=${onClose}
      fields=${[
        { name: 'name', label: 'Ajans adı (2–60)', required: true },
        { name: 'parentId', label: 'Üst ajans (boş: üst ajans olarak)', type: 'select', options: tops.map((t) => [t.id, `${t.name} (${t.code})`]) },
        { name: 'owner', label: 'Yöneticinin ID’si (isteğe bağlı)', hint: ID_HINT },
        { name: 'roomNo', label: 'Ajansın odası: Oda ID’si (isteğe bağlı)', hint: 'Odanın ID’si (oda sahibinin ID’si). Oda, sahibi kim olursa olsun Odalar’da bu ajansın adıyla görünür.' },
        // Owners, 7 Dec 2026: founding an agency also opens its room and family for the manager, in one step.
        { name: 'makeRoom', label: 'Odayı da oluştur (yöneticinin ID’sine, ajansın adıyla; Cömertlik şartı yok)', type: 'checkbox' },
        { name: 'makeFamily', label: 'Aileyi de kur (ücretsiz; reisi yönetici, adı ajansın adı)', type: 'checkbox' },
        { name: 'country', label: 'Ülke' },
        { name: 'region', label: 'Bölge' },
        { name: 'contactName', label: 'Yetkili adı' },
        { name: 'contactPhone', label: 'Yetkili telefonu' },
        { name: 'contactEmail', label: 'Yetkili e-postası' },
        { name: 'expectedStreamers', label: 'Beklenen yayıncı sayısı', type: 'number' },
        { name: 'description', label: 'Açıklama', type: 'textarea', wide: true },
      ]}
      onSubmit=${async (v) => {
        const { makeRoom, makeFamily, ...rest } = v;
        const body = Object.fromEntries(Object.entries(rest).filter(([, x]) => x !== ''));
        if (body.expectedStreamers !== undefined) body.expectedStreamers = Number(body.expectedStreamers);
        const ownerNo = (body.owner ?? '').trim();
        if ((makeRoom || makeFamily) && !ownerNo) return showError(new Error('Oda ya da aile için yöneticinin ID’sini yazın'));
        if (makeRoom && body.roomNo) return showError(new Error('Ya Oda ID’si yazın ya da “Odayı da oluştur”u seçin; ikisi birden olmaz'));
        const r = await act(async () => post('/api/app/agency/create', { ...body, ...(ownerNo ? { owner: await accountOf(ownerNo) } : {}) }));
        if (!r) return;
        // The agency stands; a room or family that cannot be made is said plainly and left to the agency's window.
        const made = ['Ajans kuruldu ve onaylandı'];
        const missed = [];
        if (makeRoom) {
          try {
            await post('/api/app/agency/room/create', { agencyId: r.agency.id, ownerNo });
            made.push('oda açıldı');
          } catch (e) {
            missed.push(`Oda açılamadı: ${e.message}`);
          }
        }
        if (makeFamily) {
          try {
            await post('/api/app/families/create', { name: body.name.trim().slice(0, 24), founder: await accountOf(ownerNo) });
            made.push('aile kuruldu');
          } catch (e) {
            missed.push(`Aile kurulamadı: ${e.message}`);
          }
        }
        if (missed.length) showError(new Error(`${made.join(', ')}. ${missed.join(' · ')}. Ajansın penceresinden tekrar deneyebilirsiniz.`));
        onSaved(missed.length ? null : made.join(', '));
      }}
    />
  </${Modal}>`;
}

// ---- Başvurular -----------------------------------------------------------------------------------------
function Applications() {
  const { can } = useApp();
  const list = useApi('/api/app/agency/list?status=pending');
  const [ask, prompt] = usePrompt();
  const approve = async (a) => confirm(`${a.name} onaylanır ve ajans olarak açılır${a.parent ? ` (${a.parent.name} altında)` : ''}.`) && (await act(() => post('/api/app/agency/decide', { id: a.id, approve: true, note: '' }))) && (toast('Başvuru onaylandı'), list.reload());
  const reject = async (a) => {
    const v = await ask('Başvuruyu reddet', { text: 'Gerekçe başvurana bildirilir.', label: 'Gerekçe (3–300)', ok: 'Reddet' });
    if (v && (await act(() => post('/api/app/agency/decide', { id: a.id, approve: false, note: v.reason })))) (toast('Başvuru reddedildi'), list.reload());
  };
  return html`${prompt}<${Loading} state=${list}>${(d) => html`<div style="margin-top:12px"><${Table}
    empty="Onay bekleyen ajans başvurusu yok"
    columns=${[
      { key: 'createdAt', label: 'Başvuru', render: (a) => dateTimeTr(a.createdAt) },
      { key: 'name', label: 'Ajans', render: (a) => html`<strong>${a.name}</strong> <small class="muted num">${a.code ?? ''}</small><br /><small class="muted">${a.parent ? `${a.parent.name} altında alt ajans` : 'üst ajans'}</small>` },
      { key: 'owner', label: 'Başvuran', render: (a) => html`${a.owner?.name ?? '—'}${a.contact?.name ? html`<br /><small class="muted">${a.contact.name}${a.contact.phone ? ` · ${a.contact.phone}` : ''}${a.contact.email ? ` · ${a.contact.email}` : ''}</small>` : ''}` },
      { key: 'country', label: 'Yer', render: (a) => [a.country, a.region].filter(Boolean).join(' / ') || '—' },
      { key: 'expectedStreamers', label: 'Beklenen yayıncı', align: 'right', render: (a) => num(a.expectedStreamers) },
      { key: 'description', label: 'Açıklama', render: (a) => a.description || '—' },
      { key: 'pendingWith', label: 'Kimde', render: (a) => (a.pendingWith === 'parent' ? 'Üst ajans' : 'Merkez') },
      { key: 'x', label: '', render: (a) => can('app.agencies') && html`<span class="row gap"><${Button} kind="primary" onClick=${() => approve(a)}>Onayla</${Button}><${Button} kind="danger" onClick=${() => reject(a)}>Reddet</${Button}></span>` },
    ]}
    rows=${d.agencies}
  /></div>`}</${Loading}>`;
}

// ---- Transferler ----------------------------------------------------------------------------------------
function Transfers({ s }) {
  const { can } = useApp();
  const [status, setStatus] = useState('all');
  const list = useApi(`/api/app/agency/transfers?status=${status}`);
  const moves = useApi('/api/app/agency/moves');
  const [ask, prompt] = usePrompt();
  const waiting = (t) => t.status === 'pending' && (t.needs ?? []).includes('center') && !t.approvals?.center;
  const approve = async (t) => {
    const fields = [{ name: 'mode', label: 'Ücret', type: 'select', required: true, def: '', options: [['', `Kurala göre (${t.mode === 'free' ? 'ücretsiz' : `${dia(t.fee)} elmas`})`], ['free', 'Ücretsiz'], ['paid', 'Ücretli (kurala göre ücret)']] }];
    if (t.kind === 'independence')
      fields.push(
        { name: 'rate', label: 'Geçiş komisyonu oranı (%; boş: yok)', type: 'decimal' },
        { name: 'days', label: 'Geçiş süresi (gün, 1–730)', type: 'number', def: '90' },
        { name: 'scope', label: 'Kapsam', type: 'select', required: true, def: 'existing', options: [['existing', 'Yalnız mevcut yayıncılar'], ['all', 'Bütün yayıncılar']] },
      );
    fields.push({ name: 'note', label: 'Not (isteğe bağlı)', type: 'textarea', wide: true });
    const v = await ask(`${TRANSFER_TEXT[t.kind] ?? t.kind}: merkez onayı`, { text: 'Diğer tarafların onayı da tamamsa transfer hemen gerçekleşir.', fields, ok: 'Onayla' });
    if (!v) return;
    const body = { transferId: t.id, approve: true, note: v.note ?? '', ...(v.mode ? { mode: v.mode } : {}) };
    if (t.kind === 'independence' && String(v.rate ?? '').trim()) {
      const r = rateOf(v.rate);
      if (!Number.isFinite(r)) return showError(new Error('Geçiş oranını yüzde olarak yazın'));
      body.transition = { rate: r, days: Number(v.days), scope: v.scope, incomeTypes: [] };
    }
    if (await act(() => post('/api/app/agency/transfers/decide', body))) (toast('Merkez onayı verildi'), list.reload());
  };
  const reject = async (t) => {
    const v = await ask('Transferi reddet', { text: 'Gerekçe taraflara bildirilir.', label: 'Gerekçe (3–300)', ok: 'Reddet' });
    if (v && (await act(() => post('/api/app/agency/transfers/decide', { transferId: t.id, approve: false, note: v.reason })))) (toast('Transfer reddedildi'), list.reload());
  };
  const who = (x) => (x ? x.name ?? short(x.id) : '—');
  return html`${prompt}
    <div style="margin:12px 0"><${Chips} value=${status} options=${Object.entries(TRANSFER_STATUS).map(([k, [, l]]) => [k, l])} onChange=${setStatus} /></div>
    ${s?.transfer_policy && html`<p class="muted">Kural: ${transferText(s.transfer_policy)}.</p>`}
    <${Loading} state=${list}>${(d) => html`<${Table}
      empty="Bu listede transfer yok"
      columns=${[
        { key: 'createdAt', label: 'Tarih', render: (t) => html`${dateTimeTr(t.createdAt)}${t.decidedAt ? html`<br /><small class="muted">karar ${dateTimeTr(t.decidedAt)}</small>` : ''}` },
        { key: 'kind', label: 'Tür', render: (t) => TRANSFER_TEXT[t.kind] ?? t.kind },
        { key: 'subject', label: 'Kim', render: (t) => (t.streamer ? html`${who(t.streamer)}<br /><small class="muted">yayıncı</small>` : html`${who(t.agency)}<br /><small class="muted">ajans</small>`) },
        { key: 'route', label: 'Nereden → nereye', render: (t) => `${who(t.from)} → ${t.to ? who(t.to) : t.kind === 'independence' ? 'bağımsız' : '—'}` },
        { key: 'needs', label: 'Onaylar', render: (t) => (t.needs ?? []).map((p) => html`<div>${t.approvals?.[p] ? '✓' : '…'} ${PARTY_TEXT[p] ?? p}</div>`) },
        { key: 'fee', label: 'Ücret', align: 'right', render: (t) => (t.mode === 'free' || !t.fee ? 'Ücretsiz' : `${dia(t.fee)} elmas`) },
        { key: 'reason', label: 'Gerekçe / karar', render: (t) => html`${t.reason || '—'}${t.decisionNote ? html`<br /><small class="muted">${t.decisionNote}</small>` : ''}` },
        { key: 'status', label: 'Durum', render: (t) => html`<${Badge} s=${TRANSFER_STATUS[t.status]?.[0] ?? 'pending'} label=${TRANSFER_STATUS[t.status]?.[1] ?? t.status} />` },
        { key: 'x', label: '', render: (t) => can('app.agencies') && t.status === 'pending' && html`<span class="row gap">${waiting(t) && html`<${Button} kind="primary" onClick=${() => approve(t)}>Onayla</${Button}>`}<${Button} kind="danger" onClick=${() => reject(t)}>Reddet</${Button}></span>` },
      ]}
      rows=${d.transfers}
    />`}</${Loading}>
    <${Card} title="Merkezin taşıdığı yayıncılar">
      <${Loading} state=${moves}>${(d) => html`<${Table} dense empty="Kayıt yok. Ajanslar › ajans › Yayıncıyı bu ajansa transfer et ile yapılır." columns=${[
        { key: 'at', label: 'Zaman', render: (m) => dateTimeTr(m.at) },
        { key: 'streamer', label: 'Yayıncı', render: (m) => html`${m.streamerName ?? '—'}<br /><small class="muted num">ID ${m.streamerNo ?? '—'}</small>` },
        { key: 'route', label: 'Nereden → nereye', render: (m) => `${m.from?.name ?? 'Ajanssız'} → ${m.to?.name ?? 'Ajanssız'}` },
        { key: 'kind', label: 'Tür', render: (m) => (m.kind === 'reclaim' ? 'Eski ajansına geri alındı' : 'Merkez transferi') },
        { key: 'reason', label: 'Gerekçe', render: (m) => html`${m.reason || '—'}<br /><small class="muted">${m.by ?? ''}</small>` },
      ]} rows=${d.moves} />`}</${Loading}>
    </${Card}>`;
}

// ---- Ayrılma talepleri ----------------------------------------------------------------------------------
/**
 * Ayrılma talepleri (owners, 10 Dec 2026; the app's agency-leave.mjs): a streamer asks to leave her agency, the agency
 * answers (free, or a fee in diamonds she pays) within the rule's days or she goes free. The centre sees them all and may
 * lower the fee, let her go free or close the request, each with a reason (critical: app.agency_leaves_manage).
 */
const LEAVE_STATUS = { all: ['passive', 'Tümü'], pending: ['pending', 'Karar bekliyor'], awaiting_payment: ['warning', 'Ücret bekleniyor'], completed: ['resolved', 'Tamamlandı'], withdrawn: ['cancelled', 'Vazgeçti'], cancelled: ['cancelled', 'Kapatıldı'] };
const LEAVE_OUTCOME = { free: 'Ajans ücretsiz bıraktı', paid: 'Ücret ödendi', timeout: 'Süre doldu, ücretsiz ayrıldı', admin_free: 'Merkez ücretsiz ayırdı' };
const LEAVE_ACTION = { lower: 'Ücreti düşür', free: 'Ücretsiz ayır', close: 'Kapat' };
const LEAVE_DOES = { lower: 'ücreti düşürülecek', free: 'ücretsiz ayrılacak', close: 'talebi kapatılacak (ajansında kalır)' };

function Leaves({ s }) {
  const { can } = useApp();
  const manage = can('app.agency_leaves_manage');
  const [status, setStatus] = useState('all');
  const [doing, setDoing] = useState(null);
  const q = status === 'attention' ? '?attention=1' : status === 'all' ? '' : `?status=${status}`;
  const list = useApi(`/api/app/agency/leaves${q}`);
  const open = (l) => l.status === 'pending' || l.status === 'awaiting_payment';
  return html`
    <div style="margin:12px 0"><${Chips} value=${status} options=${[...Object.entries(LEAVE_STATUS).map(([k, [, l]]) => [k, l]), ['attention', 'Yönetim kararı']]} onChange=${setStatus} /></div>
    ${status === 'attention' && html`<p class="muted">Ücret ödemesi bekleyenler ve son 30 günde süresi dolup ücretsiz ayrılanlar.</p>`}
    ${s?.leave_policy && html`<p class="muted">Kural: ${leaveText(s.leave_policy)}.</p>`}
    <${Loading} state=${list}>${(d) => html`<${Table}
      empty="Bu listede talep yok"
      columns=${[
        { key: 'createdAt', label: 'Tarih', render: (l) => html`${dateTimeTr(l.createdAt)}${l.decidedAt ? html`<br /><small class="muted">karar ${dateTimeTr(l.decidedAt)}</small>` : ''}` },
        { key: 'streamer', label: 'Yayıncı', render: (l) => html`${l.streamer?.name ?? '—'}<br /><small class="muted num">ID ${l.streamer?.publicNo ?? '—'}</small>` },
        { key: 'agency', label: 'Ajans', render: (l) => html`${l.agency?.name ?? '—'}<br /><small class="muted num">${l.agency?.code ?? ''}</small>` },
        { key: 'status', label: 'Durum', render: (l) => html`<${Badge} s=${LEAVE_STATUS[l.status]?.[0] ?? 'pending'} label=${LEAVE_STATUS[l.status]?.[1] ?? l.status} />${l.outcome ? html`<br /><small class="muted">${LEAVE_OUTCOME[l.outcome] ?? l.outcome}</small>` : ''}` },
        { key: 'fee', label: 'Ücret', align: 'right', render: (l) => (l.fee ? `${dia(l.fee)} elmas` : '—') },
        { key: 'note', label: 'Not', render: (l) => html`${l.note || '—'}` },
        { key: 'x', label: '', render: (l) => manage && open(l) && html`<span class="row gap">${l.status === 'awaiting_payment' && html`<${Button} onClick=${() => setDoing({ leave: l, action: 'lower' })}>Ücreti düşür</${Button}>`}<${Button} kind="primary" onClick=${() => setDoing({ leave: l, action: 'free' })}>Ücretsiz ayır</${Button}><${Button} kind="danger" onClick=${() => setDoing({ leave: l, action: 'close' })}>Kapat</${Button}></span>` },
      ]}
      rows=${d.leaves}
    />`}</${Loading}>
    ${doing && html`<${LeaveAct} leave=${doing.leave} action=${doing.action} onClose=${() => setDoing(null)} onDone=${() => (setDoing(null), toast('Talep güncellendi'), list.reload())} />`}`;
}

/** The centre's step on one request: a reason (3–300, required), and for lowering the new fee. The button waits for them. */
function LeaveAct({ leave, action, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [fee, setFee] = useState('');
  const [busy, setBusy] = useState(false);
  const going = useRef(false); // set at once, so a second click in the same moment is ignored
  const n = Number(fee);
  const feeOk = action !== 'lower' || (Number.isSafeInteger(n) && n >= 1 && n < leave.fee);
  const ready = reason.trim().length >= 3 && feeOk;
  const save = async () => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    const body = { leaveId: leave.id, action, reason: reason.trim(), ...(action === 'lower' ? { fee: n } : {}) };
    if (await act(() => post('/api/app/agency/leaves/act', body))) onDone();
    else (going.current = false, setBusy(false));
  };
  return html`<${Modal} title=${LEAVE_ACTION[action]} onClose=${onClose}>
    <p>${leave.streamer?.name} (ID ${leave.streamer?.publicNo}) için ${LEAVE_DOES[action]}. Yayıncıya ve ajansa bildirilir.</p>
    ${action === 'lower' && html`<label class="field"><span>Yeni ücret (elmas; şimdiki ${dia(leave.fee)}, daha az olmalı) *</span><input type="number" step="1" min="1" id="leave_fee" value=${fee} onInput=${(e) => setFee(e.target.value)} /></label>`}
    <label class="field"><span>Gerekçe (3–300) *</span><textarea id="leave_reason" rows="3" maxlength="300" value=${reason} onInput=${(e) => setReason(e.target.value)}></textarea></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind=${action === 'close' ? 'danger' : 'primary'} disabled=${!ready || busy} onClick=${save}>Onayla</${Button}></div>
  </${Modal}>`;
}

// ---- Yayıncı cezaları ------------------------------------------------------------------------------------
/**
 * Yayıncı cezaları (owners, 5 Dec 2026; the app's streamer-penalty.mjs): a fine in diamonds. What may leave of her
 * diamonds goes at once, the rest is a debt her coming diamonds pay first; she can't spend or withdraw while she owes.
 */
function StreamerFines() {
  const { can } = useApp();
  const ledger = can('app.agency_ledger');
  const types = useApi('/api/app/agency/streamer-penalty-types');
  const fines = useApi('/api/app/agency/streamer-penalties');
  const [ask, prompt] = usePrompt();
  const fine = async () => {
    const open = (types.data?.types ?? []).filter((t) => t.active);
    if (!open.length) return showError(new Error('Açık ceza türü yok: aşağıda Yeni tür'));
    const v = await ask('Yayıncıya ceza kes', {
      text: 'Ceza yayıncının çekilebilir elmasından hemen düşer; yetmeyen kısım ceza borcu olur. Gelen elmasları önce borcu kapatır, borç bitene kadar elmas çekemez ve bozduramaz. Yayıncıya ve ajansına bildirilir.',
      fields: [
        { name: 'streamer', label: 'Yayıncının ID’si', type: 'text', required: true, wide: true, hint: ID_HINT },
        { name: 'typeId', label: 'Ceza türü', type: 'select', required: true, def: String(open[0].id), options: open.map((t) => [String(t.id), t.diamonds ? `${t.name} (${dia(t.diamonds)} elmas)` : t.name]) },
        { name: 'diamonds', label: 'Elmas (boş: türün tutarı)', type: 'number' },
        { name: 'reason', label: 'Kanıt ve gerekçe (yayıncıya bildirilir, 3–300)', type: 'textarea', required: true, wide: true },
      ],
      ok: 'Ceza kes',
    });
    if (!v) return;
    const t = open.find((x) => String(x.id) === String(v.typeId));
    const diamonds = String(v.diamonds ?? '').trim() ? Number(v.diamonds) : t.diamonds;
    if (!Number.isSafeInteger(diamonds) || diamonds < 1) return showError(new Error('Bu türün hazır tutarı yok: cezayı elmas olarak yazın'));
    if (!confirm(`${v.streamer} ID’li yayıncıya ${dia(diamonds)} elmas ceza kesilecek.`)) return;
    const r = await act(async () => {
      const streamer = await accountOf(v.streamer);
      return post('/api/app/agency/streamer-penalty', { streamer, typeId: t.id, diamonds, reason: v.reason, ref: finePenaltyRef.for({ streamer, typeId: t.id, diamonds }) });
    });
    if (!r) return;
    finePenaltyRef.done();
    toast(r.debt ? `Ceza kesildi: ${dia(r.taken)} elmas alındı, yayıncının ceza borcu ${dia(r.debt)} elmas` : `Ceza kesildi: ${dia(r.taken)} elmas alındı`);
    fines.reload();
  };
  const editType = async (t) => {
    const v = await ask(t ? 'Ceza türünü değiştir' : 'Yeni ceza türü', {
      fields: [
        { name: 'name', label: 'Ad', type: 'text', required: true, wide: true, def: t?.name ?? '' },
        { name: 'diamonds', label: 'Hazır tutar, elmas (0: her seferinde yazılır)', type: 'number', required: true, def: String(t?.diamonds ?? 0) },
        { name: 'active', label: 'Durum', type: 'select', required: true, def: t && !t.active ? 'off' : 'on', options: [['on', 'Açık'], ['off', 'Kapalı']] },
      ],
      ok: 'Kaydet',
    });
    if (!v) return;
    const body = { ...(t ? { id: t.id, sort: t.sort } : { sort: (types.data?.types ?? []).length + 1 }), name: v.name.trim(), diamonds: Number(v.diamonds), active: v.active === 'on' };
    if (await act(() => post('/api/app/agency/streamer-penalty-types', body))) (toast('Ceza türü kaydedildi'), types.reload());
  };
  const cancel = async (p) => {
    const v = await ask('Cezayı iptal et', {
      text: `${p.streamerName}: bu cezadan kalan borç silinir, ödenmiş kısmı elmas olarak geri yazılır. Yayıncıya bildirilir.`,
      fields: [{ name: 'reason', label: 'Gerekçe (yayıncıya bildirilir, 3–300)', type: 'textarea', required: true, wide: true }],
      ok: 'İptal et',
    });
    if (v && (await act(() => post('/api/app/agency/streamer-penalty/cancel', { id: p.id, reason: v.reason })))) (toast('Ceza iptal edildi'), fines.reload());
  };
  return html`<div style="margin-top:12px">
    ${prompt}
    <${Card} title="Yayıncılara kesilen cezalar" actions=${ledger && html`<${Button} kind="danger" onClick=${fine}>Yayıncıya ceza kes</${Button}>`}>
      <${Loading} state=${fines}>${(d) => html`<${Table} dense empty="Ceza yok." columns=${[
        { key: 'at', label: 'Zaman', render: (x) => dateTimeTr(x.at) },
        { key: 'streamer', label: 'Yayıncı', render: (x) => html`${x.streamerName}<br /><small class="muted num">ID ${x.streamerNo ?? '—'}${x.agencyName ? ` · ${x.agencyName}` : ''}</small>` },
        { key: 'type', label: 'Tür', render: (x) => x.typeName },
        { key: 'diamonds', label: 'Elmas', align: 'right', render: (x) => html`${dia(x.diamonds)}<br /><small class="muted">hemen alınan ${dia(x.taken)}</small>` },
        { key: 'debt', label: 'Şu anki borcu', align: 'right', render: (x) => (x.streamerDebt ? `${dia(x.streamerDebt)} elmas` : 'Yok') },
        { key: 'reason', label: 'Gerekçe', render: (x) => html`${x.reason}<br /><small class="muted">${x.by ?? ''}</small>` },
        { key: 'state', label: 'Durum', render: (x) => (x.cancelledAt ? html`<${Badge} s="cancelled" label="İptal edildi" /><br /><small class="muted">${x.cancelReason}</small>` : html`<${Badge} s="active" label="Geçerli" />`) },
        { key: 'act', label: '', render: (x) => ledger && !x.cancelledAt && html`<${Button} kind="ghost" onClick=${() => cancel(x)}>İptal et</${Button}>` },
      ]} rows=${d.penalties} />`}</${Loading}>
    </${Card}>
    <${Card} title="Yayıncı ceza türleri" actions=${ledger && html`<${Button} onClick=${() => editType(null)}>Yeni tür</${Button}>`}>
      <${Loading} state=${types}>${(d) => html`<${Table} dense empty="Tür yok" columns=${[
        { key: 'name', label: 'Tür', render: (t) => html`${t.name}${t.active ? '' : html` <${Badge} s="passive" label="Kapalı" />`}` },
        { key: 'diamonds', label: 'Hazır tutar', align: 'right', render: (t) => (t.diamonds ? `${dia(t.diamonds)} elmas` : 'Her seferinde yazılır') },
        { key: 'x', label: '', render: (t) => ledger && html`<${Button} kind="ghost" onClick=${() => editType(t)}>Değiştir</${Button}>` },
      ]} rows=${d.types} />`}</${Loading}>
    </${Card}>
  </div>`;
}

// ---- Performans -----------------------------------------------------------------------------------------
/**
 * Ajans seviyeleri (the app's agency-levels.mjs): every agency's week. The week running shows what would be settled
 * now; a closed week what was. The levels themselves: Ağ kuralları › Haftalık ajans seviyeleri.
 */
/**
 * Ajans seviyeleri (the app's agency-levels.mjs): every agency's week, which level it is in and why, how many agencies
 * sit in each level, and (the week running) what the next level still needs and how far the active-streamer rule is.
 * A page of its own in the menu (AppAgencyLevels).
 */
function Levels() {
  const { can } = useApp();
  const [week, setWeek] = useState('');
  const [only, setOnly] = useState('');
  const d = useApi(`/api/app/agency/levels${week ? `?week=${week}` : ''}`);
  const run = async () => {
    if (!confirm('Geçen hafta kapanmadıysa şimdi kapatılır (uygulama bunu her Pazartesi 00:00’dan sonra kendisi yapar). Kapanmış hafta yeniden hesaplanmaz.')) return;
    const r = await act(() => post('/api/app/agency/levels/run', {}));
    if (r) (toast(`${num(r.agencies ?? 0)} ajansın haftası kapandı`), d.reload());
  };
  const REASON = { new: 'Yeni ajans (sabit)', threshold: 'Elmas eşiği', active: 'Aktif yayıncı şartı tutmadı' };
  return html`<${Loading} state=${d}>${(x) => {
    const lv = x.levels;
    const minActive = lv?.min_active ?? 0;
    const count = (key) => x.rows.filter((r) => r.levelKey === key).length;
    const rows = only ? x.rows.filter((r) => r.levelKey === only) : x.rows;
    return html`
    <div class="row gap wrap" style="margin:12px 0">
      <button class=${`chip ${x.preview ? 'on' : ''}`} onClick=${() => setWeek(x.current)}>Bu hafta (${x.currentLabel})</button>
      ${x.weeks.map((w) => html`<button class=${`chip ${!x.preview && x.week === w.week ? 'on' : ''}`} onClick=${() => setWeek(w.week)}>${w.label}</button>`)}
      ${can('app.agency_ledger') && html`<${Button} onClick=${run}>Geçen haftayı şimdi kapat</${Button}>`}
    </div>
    <p class="muted">${x.preview ? `${x.label}: hafta sürüyor; şu ana kadarki rakamlarla, şimdi bitse ne olurdu. Hiçbir şey yazılmadı.` : `${x.label}: kapandı. Seviye farkı ajansların defterine yazıldı.`} Seviye 1 ve üstü için haftada ${num(minActive)} aktif yayıncı (en az ${num(lv?.active_usd ?? 0)} USD kazanan) gerekir; yoksa ${lv?.levels[0]?.name ?? '0. seviye'}. Yeni ajans ilk ${num(lv?.new_weeks ?? 0)} hafta ${lv?.levels.find((l) => l.key === lv.new_level)?.name ?? ''}.</p>
    ${lv && html`<div class="kpis">
      ${lv.levels.map((l, i) => html`<button class=${`kpi ${only === l.key ? 'on' : ''}`} onClick=${() => setOnly(only === l.key ? '' : l.key)} title="Yalnız bu seviyedekiler">
        <span class="kpi-l">${i}. ${l.name} · ${pct(l.rate)}</span>
        <strong class="kpi-v num">${num(count(l.key))} ajans</strong>
        <small class="muted">${i === 0 ? 'eşik yok' : `${dia(l.from)}${lv.levels[i + 1] ? ` – ${dia(lv.levels[i + 1].from - 1)}` : '+'} elmas`}${l.shown ? '' : ' · uygulamada adı görünmez'}</small>
      </button>`)}
    </div>`}
    ${only && html`<p><button class="chip on" onClick=${() => setOnly('')}>Seviye süzgecini kaldır ✕</button></p>`}
    <${Table}
      empty=${only ? 'Bu seviyede ajans yok' : 'Bu hafta geliri olan ajans yok'}
      columns=${[
        { key: 'name', label: 'Ajans', render: (r) => html`<strong>${r.name}</strong><br /><small class="muted num">${r.code}</small>` },
        { key: 'base', label: 'Haftalık elmas', align: 'right', render: (r) => dia(r.base) },
        {
          key: 'active',
          label: 'Aktif yayıncı',
          align: 'right',
          render: (r) => html`<span class=${!r.isNew && r.active < minActive ? 'text-bad' : ''}>${num(r.active)} / ${num(r.minActive ?? minActive)}</span>`,
        },
        { key: 'level', label: 'Seviye', render: (r) => html`<strong>${r.levelName ?? r.levelKey}</strong> · ${pct(r.rate)}<br /><small class="muted">${REASON[r.reason] ?? r.reason}${r.reached ? ` · eşiği ${r.reached.name} (${pct(r.reached.rate)})` : ''}</small>` },
        ...(x.preview
          ? [
              {
                key: 'next',
                label: 'Sonraki seviye',
                render: (r) =>
                  r.isNew
                    ? html`<span class="muted">yeni ajans${r.newUntil ? ` · ${dateTr(r.newUntil)} tarihine kadar sabit` : ''}</span>`
                    : r.reached
                      ? html`${r.reached.name} için ${num(Math.max(0, (r.minActive ?? minActive) - r.active))} aktif yayıncı daha`
                      : r.next
                        ? html`${r.next.name} (${pct(r.next.rate)}) için <strong>${dia(r.next.left)}</strong> elmas`
                        : html`<span class="muted">en üst seviye</span>`,
              },
            ]
          : [{ key: 'adjustment', label: 'Seviye farkı', align: 'right', render: (r) => (r.adjustment === null ? '—' : `${dia(r.adjustment)} elmas`) }]),
      ]}
      rows=${rows}
    />`;
  }}</${Loading}>`;
}

/** Ajanslar › Ajans seviyeleri: the same view as Ajans merkezi's tab, as a page of its own in the menu. */
export function AppAgencyLevels() {
  return html`<${Page} title="Ajans seviyeleri" subtitle="Her ajansın haftası (Pazartesi 00:00 – Pazar 23:59:59): kendi yayıncılarının elması, aktif yayıncısı, ulaştığı seviye ve komisyon oranı. Süren haftada her ajansın bir sonraki seviyeye ne kadar kaldığı. Seviye tablosu: Ajans merkezi › Ağ kuralları › Haftalık ajans seviyeleri.">
    <${Levels} />
  </${Page}>`;
}

// ---- Rapor ----------------------------------------------------------------------------------------------
function Report() {
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const r = useApi(`/api/app/agency/report?${new URLSearchParams({ from: dayStart(range.from), to: nextDay(range.to) })}`);
  return html`
    <div style="margin:12px 0"><${DateRange} value=${range} onChange=${setRange} /></div>
    <${Loading} state=${r}>${(d) => html`
      <div class="kpis">
        <${Kpi} label="Matrah" value=${`${dia(d.totals.base)} elmas`} sub=${usd(d.totals.usd.base)} />
        <${Kpi} label="Ajans komisyonu" value=${`${dia(d.totals.commission)} elmas`} sub=${`${usd(d.totals.usd.commission)} · doğrudan ${dia(d.totals.direct)} · fark ${dia(d.totals.difference)}${d.totals.transition ? ` · geçiş ${dia(d.totals.transition)}` : ''}${d.totals.level ? ` · seviye ${dia(d.totals.level)}` : ''}`} />
        <${Kpi} label="BD payı" value=${`${dia(d.totals.bd)} elmas`} sub=${usd(d.totals.usd.bd)} />
        ${platformFigures(d.totals).map((x) => html`<${Kpi} label=${x.label} value=${`${dia(x.diamonds)} elmas`} sub=${[x.usd !== null && usd(x.usd), x.sub].filter(Boolean).join(' · ')} />`)}
        <${Kpi} label="İşlem / yayıncı" value=${`${num(d.totals.events)} / ${num(d.totals.streamers)}`} />
        ${d.activity && html`<${Kpi} label="Dönemde" value=${`${num(d.activity.newAgencies)} yeni ajans`} sub=${`${num(d.activity.newStreamers)} yeni yayıncı · ${num(d.activity.transfers)} transfer`} />
        <${Kpi} label="Ödenen ajans ödemesi" value=${`${dia(d.activity.paid)} elmas`} sub=${`açık ${dia(d.activity.openPayouts)} elmas${d.activity.bankPaid ? ` · Jeton Noktası'na aktarılan ${dia(d.activity.bankPaid)} elmas` : ''}`} />`}
      </div>
      <${Card} title="Üst ajanslar"><${Table} dense empty="Bu dönemde komisyon yok" columns=${[
        { key: 'name', label: 'Ajans' },
        { key: 'base', label: 'Matrah', align: 'right', render: (x) => dia(x.base) },
        { key: 'commission', label: 'Komisyon', align: 'right', render: (x) => dia(x.commission) },
        { key: 'subs', label: 'Alt ajans', align: 'right', render: (x) => num(x.subs) },
        { key: 'streamers', label: 'Yayıncı', align: 'right', render: (x) => num(x.streamers) },
      ]} rows=${d.byTop} /></${Card}>
      <div class="grid cols2">
        <${Card} title="Alt ajanslar"><${Table} dense empty="Alt ajans komisyonu yok" columns=${[
          { key: 'name', label: 'Ajans', render: (x) => html`${x.name}<br /><small class="muted">↳ ${x.parent ?? ''}</small>` },
          { key: 'base', label: 'Matrah', align: 'right', render: (x) => dia(x.base) },
          { key: 'own', label: 'Kendi payı', align: 'right', render: (x) => dia(x.own) },
          { key: 'toParent', label: 'Üste', align: 'right', render: (x) => dia(x.toParent) },
        ]} rows=${d.bySub} /></${Card}>
        <${Card} title="En çok kazandıran yayıncılar"><${Table} dense empty="Yayıncı yok" columns=${[
          { key: 'name', label: 'Yayıncı' },
          { key: 'base', label: 'Matrah', align: 'right', render: (x) => dia(x.base) },
          { key: 'commission', label: 'Komisyon', align: 'right', render: (x) => dia(x.commission) },
        ]} rows=${d.topStreamers} /></${Card}>
      </div>`}</${Loading}>`;
}

// ---- Simülasyon -----------------------------------------------------------------------------------------
function Simulate({ s }) {
  const [out, setOut] = useState(null);
  const lv = s?.weekly_levels;
  return html`<div style="margin-top:12px">
    <p class="muted">Bir ajansın haftasında yayıncılarının kazandığı elmas ve aktif yayıncı sayısı hangi seviyeyi ve komisyonu verir. Hiçbir şey kaydedilmez.</p>
    <${Form}
      submitLabel="Hesapla"
      fields=${[
        { name: 'base', label: 'Haftalık elmas', type: 'number', required: true, def: '300000' },
        { name: 'active', label: 'Aktif yayıncı', type: 'number', def: lv ? String(lv.min_active) : '20' },
        { name: 'isNew', label: 'Yeni ajans (ilk haftaları)', type: 'checkbox' },
      ]}
      onSubmit=${async (v) => {
        try {
          setOut(await post('/api/app/agency/simulate', { base: Number(v.base), active: Number(v.active || 0), isNew: !!v.isNew }));
        } catch (e) {
          showError(e);
        }
      }}
    />
    ${out && html`<${Card} title=${`${dia(out.base)} elmas (${usd(out.usd.base)}) · ${num(out.active)} aktif yayıncı`}>
      <p><strong>${out.level.name} · ${pct(out.level.rate)}</strong>${out.reason === 'active' ? ' (eşik tuttu ama aktif yayıncı yetmedi)' : out.reason === 'new' ? ' (yeni ajans)' : ''}</p>
      <p class="muted">Ajansa ${dia(out.pool)} elmas (${usd(out.usd.pool)}) · yayıncılar elmasının tamamını alır; komisyon platformun payından ödenir.</p>
    </${Card}>`}
  </div>`;
}

// ---- Denetim --------------------------------------------------------------------------------------------
const AUDIT_TYPES = [
  ['', 'Hepsi'],
  ['agency', 'Ajans'],
  ['streamer', 'Yayıncı'],
  ['transfer', 'Transfer'],
  ['commission', 'Komisyon'],
  ['setting', 'Ayar'],
  ['period', 'Dönem'],
  ['payout', 'Ödeme'],
  ['role', 'Rol'],
  ['user', 'Personel'],
  ['appeal', 'İtiraz'],
];
function Audit() {
  const [type, setType] = useState('');
  const [result, setResult] = useState('');
  const [target, setTarget] = useState('');
  const [find, setFind] = useState('');
  const rows = useApi(`/api/app/agency/audit?${new URLSearchParams({ ...(type ? { type } : {}), ...(result ? { result } : {}), ...(find ? { target: find } : {}) })}`);
  return html`
    <div class="row gap wrap" style="margin:12px 0">
      <select value=${type} onChange=${(e) => setType(e.target.value)}>${AUDIT_TYPES.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
      <select value=${result} onChange=${(e) => setResult(e.target.value)}><option value="">Her sonuç</option><option value="ok">Yapıldı</option><option value="denied">Reddedildi</option></select>
      <form class="row gap" onSubmit=${(e) => (e.preventDefault(), setFind(target.trim()))}>
        <input value=${target} onInput=${(e) => setTarget(e.target.value)} placeholder="Hedef kimliği" />
        <button class="btn" type="submit">Süz</button>
      </form>
    </div>
    <${Loading} state=${rows}>${(d) => html`<${Table}
      dense
      empty="Kayıt yok"
      columns=${[
        { key: 'at', label: 'Zaman', render: (x) => dateTimeTr(x.at) },
        { key: 'actor', label: 'Kim', render: (x) => x.actor?.name ?? 'Sistem' },
        { key: 'action', label: 'İşlem', render: (x) => html`<code>${x.action}</code>` },
        { key: 'target', label: 'Hedef', render: (x) => html`${x.targetType}<br /><small class="muted num">${short(x.targetId)}</small>` },
        { key: 'result', label: 'Sonuç', render: (x) => html`<${Badge} s=${x.result === 'ok' ? 'active' : 'rejected'} label=${x.result === 'ok' ? 'Yapıldı' : 'Reddedildi'} />` },
        { key: 'reason', label: 'Gerekçe', render: (x) => x.reason || '—' },
        { key: 'change', label: 'Önce → sonra', render: (x) => html`<small class="num">${json(x.before)} → ${json(x.after)}</small>` },
      ]}
      rows=${d.rows}
    />`}</${Loading}>`;
}

// ---- Komisyon defteri ve ağ kuralları -------------------------------------------------------------------
const SETTING_TEXT = {
  pool_cap: 'Toplam ajans komisyon sınırı (havuz)',
  top_rate: 'Üst ajans oranı',
  max_levels: 'Ajans katmanı',
  subagency_policy: 'Alt ajans kuralları',
  join_policy: 'Katılma kuralı',
  streamer_policy: 'Yayıncı kuralları',
  income_types: 'Komisyona giren gelir türleri',
  commission_period: 'Komisyon dönemi',
  period_close_days: 'Dönem kapanış günü',
  payout_policy: 'Ödeme kuralları',
  transfer_policy: 'Transfer kuralları',
  leave_policy: 'Ajanstan ayrılma kuralları',
  performance: 'Performans değerlendirmesi',
  weights: 'Performans ağırlıkları',
  tiers: 'Kademeler',
  parent_min_rate: 'Üst ajansın asgari payı',
  parent_zero: 'Üst ajans payını sıfırlama',
  parent_sees_sub_earnings: 'Üst ajans alt ajansın kazancını görür',
  parent_sees_subs: 'Üst ajans referans ajanslarının yayıncılarını ve rakamlarını görür',
  bd_policy: 'BD komisyonu',
  suspension_policy: 'Askıya alma kuralı',
  assistant_policy: 'Ajans asistanı',
  weekly_levels: 'Haftalık ajans seviyeleri',
  referral_policy: 'Referans ajans komisyonu',
};
/** Rules the weekly levels retired (24 Nov 2026): kept in the app for older records, no longer shown or changed here. */
const RETIRED = new Set(['pool_cap', 'top_rate', 'tiers', 'performance', 'weights', 'parent_min_rate', 'parent_zero']);

function Ledger({ settings }) {
  const tree = useApi('/api/app/agency/tree');
  const reclaims = useApi('/api/app/agency/reclaims');
  const types = useApi('/api/app/agency/penalty-types');
  const penalties = useApi('/api/app/agency/penalties');
  const [ask, prompt] = usePrompt();
  // Ceza türleri: name, default diamonds (0: typed each time), violation points, on/off.
  const editType = async (t) => {
    const v = await ask(t ? 'Ceza türünü değiştir' : 'Yeni ceza türü', {
      fields: [
        { name: 'name', label: 'Ad', type: 'text', required: true, wide: true, def: t?.name ?? '' },
        { name: 'diamonds', label: 'Hazır tutar, elmas (0: her seferinde yazılır)', type: 'number', required: true, def: String(t?.diamonds ?? 0) },
        { name: 'points', label: 'İhlal puanı (0–100, güvenilirlikten düşer)', type: 'number', required: true, def: String(t?.points ?? 0) },
        { name: 'active', label: 'Durum', type: 'select', required: true, def: t && !t.active ? 'off' : 'on', options: [['on', 'Açık'], ['off', 'Kapalı']] },
      ],
      ok: 'Kaydet',
    });
    if (!v) return;
    const body = { ...(t ? { id: t.id, sort: t.sort } : { sort: (types.data?.types ?? []).length + 1 }), name: v.name.trim(), diamonds: Number(v.diamonds), points: Number(v.points), active: v.active === 'on' };
    if (await act(() => post('/api/app/agency/penalty-types', body))) (toast('Ceza türü kaydedildi'), types.reload());
  };
  const cancelPenalty = async (p) => {
    const v = await ask('Cezayı iptal et', {
      text: `${p.agencyName}: ${dia(p.diamonds)} elmas bakiyesine geri yazılır, ihlal puanı sayılmaz. Ajansa bildirilir.`,
      fields: [{ name: 'reason', label: 'Gerekçe (ajansa bildirilir, 3–300)', type: 'textarea', required: true, wide: true }],
      ok: 'İptal et',
    });
    if (v && (await act(() => post('/api/app/agency/penalty/cancel', { id: p.id, reason: v.reason })))) (toast('Ceza iptal edildi'), penalties.reload());
  };
  const agencies = (tree.data?.nodes ?? []).filter((a) => a.status !== 'pending' && a.status !== 'draft');
  const run = async () => {
    const r = await act(() => post('/api/app/agency/commissions/run', {}));
    if (r) toast(`${num(r.checked)} gelir okundu, ${num(r.computed)} komisyon yazıldı`);
  };
  const s = settings.data?.values;
  return html`<div style="margin-top:12px">
    ${prompt}
    <p class="note warn">Bu bölümdeki kayıtlar ajansların bakiyesini ve komisyon kurallarını değiştirir; her biri gerekçesiyle ajansın denetim kaydına ve bildirimlerine geçer. Geçmiş kazançlar hiçbir ayar değişikliğiyle değişmez.</p>
    <div class="grid cols2">
      <${Card} title="Komisyon hesabı" actions=${html`<${Button} onClick=${run}>Bekleyenleri hesapla</${Button}>`}>
        <p class="muted">Komisyonu henüz yazılmamış gelirleri (en çok 2000) bugünkü zincir ve oranlarla hesaplar. Uygulama bunu kendiliğinden de yapar; elle başlatmak güvenlidir.</p>
      </${Card}>
      <${Card} title="Dönem kapat">
        <${Form}
          submitLabel="Kapat"
          fields=${[{ name: 'period', label: `Dönem (${s?.commission_period === 'week' ? 'ör. 2026-W45' : 'ör. 2026-10'})`, required: true, hint: 'Bitmemiş dönem kapatılamaz; kapanan dönemin kazancı ödeme talebine açılır' }]}
          onSubmit=${async (v, setV) => {
            if (!confirm(`${v.period} dönemi kapatılır. Bu geri alınamaz.`)) return;
            const r = await act(() => post('/api/app/agency/periods/close', { period: v.period.trim() }));
            if (r) (toast(r.replay ? 'Dönem zaten kapalıydı' : 'Dönem kapatıldı'), setV({ period: '' }));
          }}
        />
      </${Card}>
      <${Card} title="Elle gelir kaydı">
        <p class="muted">Hediye dışından gelen ve komisyona girecek gelir (kampanya, bonus, görev ödülü…); iade negatif yazılır. Yayıncının cüzdanına elmas eklemez.</p>
        <${Form}
          submitLabel="Kaydet"
          fields=${[
            { name: 'streamer', label: 'Yayıncının ID’si', required: true, wide: true, hint: ID_HINT },
            { name: 'type', label: 'Gelir türü', type: 'select', required: true, def: 'bonus', options: Object.entries(INCOME_TEXT) },
            { name: 'diamonds', label: 'Elmas (iade: eksi)', type: 'number', required: true },
          ]}
          onSubmit=${async (v, setV) => {
            const r = await act(async () => {
              const streamer = await accountOf(v.streamer);
              const diamonds = Number(v.diamonds);
              return post('/api/app/agency/income', { streamer, type: v.type, diamonds, ref: incomeRef.for({ streamer, type: v.type, diamonds }) });
            });
            if (r) (incomeRef.done(), toast(r.commission ? `Gelir kaydedildi; komisyon ${pct(r.commission.totalRate)} (${dia(r.commission.agencyAmount)} elmas ajansa)` : 'Gelir kaydedildi'), setV({ streamer: '', type: v.type, diamonds: '' }));
          }}
        />
      </${Card}>
      <${Card} title="Komisyon ters kaydı">
        <p class="muted">Bir komisyonun ajans (ve üst ajans, asistan) satırları bu dönemde eksiyle düzeltilir. Bir kez yapılabilir.</p>
        <${Form}
          submitLabel="Ters kaydı yap"
          fields=${[
            { name: 'commissionId', label: 'Komisyon numarası', type: 'number', required: true },
            { name: 'reason', label: 'Gerekçe (ajansa bildirilir)', type: 'textarea', required: true, wide: true },
          ]}
          onSubmit=${async (v, setV) => {
            if (!confirm(`#${v.commissionId} numaralı komisyon ters kaydedilir. Geri alınamaz.`)) return;
            const r = await act(() => post('/api/app/agency/commissions/reverse', { commissionId: Number(v.commissionId), reason: v.reason }));
            if (r) (toast(`${num(r.reversed)} satır ters kaydedildi (${r.period})`), setV({ commissionId: '', reason: '' }));
          }}
        />
      </${Card}>
      <${Card} title="Düzeltme kaydı">
        <p class="muted">Bir ajansın bu dönemki bakiyesine artı ya da eksi elle düzeltme.</p>
        <${Loading} state=${tree}>${() => html`<${Form}
          submitLabel="Kaydet"
          fields=${[
            { name: 'agencyId', label: 'Ajans', type: 'select', required: true, def: agencies[0]?.id ?? '', options: agencies.map((a) => [a.id, `${a.parentId ? '↳ ' : ''}${a.name} (${a.code})`]) },
            { name: 'amount', label: 'Elmas (eksi olabilir)', type: 'decimal', required: true },
            { name: 'reason', label: 'Gerekçe (ajansa bildirilir)', type: 'textarea', required: true, wide: true },
          ]}
          onSubmit=${async (v, setV) => {
            const amount = Number(String(v.amount).replace(',', '.'));
            if (!Number.isFinite(amount) || !amount) return showError(new Error('Tutar sıfırdan farklı bir sayı olmalı'));
            const r = await act(() => post('/api/app/agency/adjust', { agencyId: v.agencyId, amount, reason: v.reason, ref: adjustRef.for({ agencyId: v.agencyId, amount }) }));
            if (r) (adjustRef.done(), toast(`Düzeltme kaydedildi (${r.period})`), setV({ agencyId: v.agencyId, amount: '', reason: '' }));
          }}
        />`}</${Loading}>
      </${Card}>
    </div>
    <${Card} title="Eski ajansına geri alınan yayıncılar">
      <${Loading} state=${reclaims}>${(d) => html`<${Table} dense empty="Kayıt yok. Ajanslar › ajans › Yayıncıyı geri al ile yapılır." columns=${[
        { key: 'at', label: 'Zaman', render: (x) => dateTimeTr(x.at) },
        { key: 'streamer', label: 'Yayıncı', render: (x) => html`${x.streamerName}<br /><small class="muted num">ID ${x.streamerNo ?? '—'}</small>` },
        { key: 'from', label: 'Ajans', render: (x) => html`${x.fromName} → <strong>${x.toName}</strong>` },
        { key: 'since', label: 'Başlangıç', render: (x) => dateTr(x.since) },
        { key: 'moved', label: 'Taşınan gelir', align: 'right', render: (x) => `${num(x.moved)} · ${dia(x.diamonds)} elmas` },
        { key: 'amount', label: 'Komisyon (geri alınan → yazılan)', align: 'right', render: (x) => `${dia(x.fromAmount)} → ${dia(x.toAmount)}` },
        { key: 'reason', label: 'Gerekçe' },
      ]} rows=${d.reclaims} />`}</${Loading}>
    </${Card}>
    <${Card} title="Ceza türleri" actions=${html`<${Button} onClick=${() => editType(null)}>Yeni tür</${Button}>`}>
      <${Loading} state=${types}>${(d) => html`<${Table} dense empty="Tür yok" columns=${[
        { key: 'name', label: 'Tür', render: (t) => html`${t.name}${t.active ? '' : html` <${Badge} s="passive" label="Kapalı" />`}` },
        { key: 'diamonds', label: 'Hazır tutar', align: 'right', render: (t) => (t.diamonds ? `${dia(t.diamonds)} elmas` : 'Her seferinde yazılır') },
        { key: 'points', label: 'İhlal puanı', align: 'right', render: (t) => num(t.points) },
        { key: 'x', label: '', render: (t) => html`<${Button} kind="ghost" onClick=${() => editType(t)}>Değiştir</${Button}>` },
      ]} rows=${d.types} />`}</${Loading}>
    </${Card}>
    <${Card} title="Kesilen cezalar">
      <${Loading} state=${penalties}>${(d) => html`<${Table} dense empty="Ceza yok. Ajanslar › ajans › Ceza kes ile kesilir." columns=${[
        { key: 'at', label: 'Zaman', render: (x) => dateTimeTr(x.at) },
        { key: 'agency', label: 'Ajans', render: (x) => html`${x.agencyName}<br /><small class="muted num">${x.agencyCode ?? ''}</small>` },
        { key: 'type', label: 'Tür', render: (x) => x.typeName },
        { key: 'diamonds', label: 'Elmas', align: 'right', render: (x) => dia(x.diamonds) },
        { key: 'reason', label: 'Gerekçe', render: (x) => html`${x.reason}<br /><small class="muted">${x.by ?? ''}</small>` },
        { key: 'state', label: 'Durum', render: (x) => (x.cancelledAt ? html`<${Badge} s="cancelled" label="İptal edildi" /><br /><small class="muted">${x.cancelReason}</small>` : html`<${Badge} s="active" label="Geçerli" />`) },
        { key: 'act', label: '', render: (x) => !x.cancelledAt && html`<${Button} kind="ghost" onClick=${() => cancelPenalty(x)}>İptal et</${Button}>` },
      ]} rows=${d.penalties} />`}</${Loading}>
    </${Card}>
  </div>`;
}

/** Ağ kuralları (owners, 7 Dec 2026: its own tab, every rule in words so no long value pushes the page off screen). */
function Rules({ settings }) {
  const [edit, setEdit] = useState(null);
  return html`<div style="margin-top:12px">
    <p class="note warn">Bu kurallar ajansların komisyonunu ve haklarını belirler; her değişiklik gerekçesiyle kaydedilir. Geçmiş kazançlar hiçbir kural değişikliğiyle değişmez.</p>
    <${Card} title="Ağ kuralları">
      <${Loading} state=${settings}>${(d) => html`
        <${Table} dense columns=${[
          { key: 'k', label: 'Kural', render: ([k]) => html`<strong>${SETTING_TEXT[k] ?? k}</strong><br /><small class="muted num">${k}</small>` },
          { key: 'v', label: 'Şu an', render: ([k, v]) => html`<small class="rule-value">${ruleText(k, v)}</small>` },
          { key: 'x', label: '', render: ([k, v]) => html`<${Button} onClick=${() => setEdit({ key: k, value: v })}>Değiştir</${Button}>` },
        ]} rows=${Object.entries(d.values).filter(([k]) => !RETIRED.has(k))} />
        <h3 style="margin-top:14px">Son değişiklikler</h3>
        <${Table} dense empty="Varsayılanlar kullanılıyor" columns=${[
          { key: 'created_at', label: 'Zaman', render: (x) => dateTimeTr(x.created_at) },
          { key: 'key', label: 'Kural', render: (x) => SETTING_TEXT[x.key] ?? x.key },
          { key: 'value', label: 'Değer', render: (x) => html`<small class="rule-value">${ruleText(x.key, x.value)}</small>` },
          { key: 'reason', label: 'Gerekçe' },
          { key: 'set_by', label: 'Kim', render: (x) => x.set_by ?? '—' },
        ]} rows=${d.history.slice(0, 30)} />`}</${Loading}>
    </${Card}>
    ${edit && html`<${SettingEditor} k=${edit.key} value=${edit.value} onClose=${() => setEdit(null)} onSaved=${() => (setEdit(null), toast('Kural kaydedildi'), settings.reload())} />`}
  </div>`;
}

/** BD komisyonu in words (the app's agency-lib.mjs calcEvent; owners, 25 Nov 2026: the agencies' commission only). */
const BD_BASIS = { pool: 'getirdiği ajansların toplam komisyonu', base: 'ajanslarının yayıncılarının elması', base_plus_pool: 'yayıncı elması + ajans komisyonu' };
const bdText = (v) => (!v || !(v.rate > 0) ? 'BD komisyon almaz' : `${BD_BASIS[v.basis] ?? v.basis} üzerinden %${Math.round(v.rate * 10000) / 100} (platform öder; ajanstan kesilmez)`);

/** Haftalık ajans seviyeleri in words: each level's commission and weekly diamonds, then the rules. */
const levelsText = (v) =>
  !v?.levels?.length
    ? '—'
    : `${v.levels.map((l) => `${l.name} %${Math.round(l.rate * 10000) / 100} (${num(l.from)}+ elmas)`).join(' · ')}. Seviye 1 ve üstü için en az ${num(v.min_active)} aktif yayıncı (haftada ${num(v.active_usd)} USD); yeni ajans ilk ${num(v.new_weeks)} hafta ${v.levels.find((l) => l.key === v.new_level)?.name ?? v.new_level}.`;
/** Any agency rule in words where it has some; otherwise its value, which wraps instead of stretching the page. */
const ruleText = (k, v) =>
  k === 'weekly_levels' ? levelsText(v)
  : k === 'referral_policy' ? referralText(v)
  : k === 'bd_policy' ? bdText(v)
  : k === 'payout_policy' ? payoutText(v)
  : k === 'transfer_policy' ? transferText(v)
  : k === 'leave_policy' ? leaveText(v)
  : k === 'assistant_policy' ? `Ajans başına en fazla ${num(v?.max ?? 1)} asistan`
  : typeof v === 'boolean' ? (v ? 'Evet' : 'Hayır')
  : json(v);

/** Referans ajans komisyonu in words (the app's agency-levels.mjs payReferral). */
const referralText = (v) =>
  !v || !(v.pct > 0) || !(v.weeks > 0)
    ? 'Üst ajans referans ajanstan komisyon almaz'
    : `İlk ${v.free_weeks} hafta komisyonsuz, sonraki ${v.weeks} hafta referans ajansın haftalık komisyonunun %${Math.round(v.pct * 10000) / 100}'i (referans ajanstan kesilmez); sonra yok`;

/** Ödeme kuralları in words (the app's agency.mjs payouts/request and payouts/bank). bank_sale absent: on. */
const payoutText = (v) =>
  `Ödeme talebi en az ${num(v?.min_diamonds ?? 0)} elmas (${(v?.currencies ?? []).join(', ') || '—'}), ${v?.two_person ? 'iki kişili onay' : 'tek kişi onaylar ve öder'}; ` +
  (v?.bank_sale === false ? "Jeton Noktası'na aktarım kapalı" : "ajans sahibi hak edişi Jeton Noktası'na aktarabilir");

const FEE_PAYER = { to_agency: 'yeni ajans', streamer: 'yayıncı', none: 'kimse (ücret yok)' };
const FEE_ACCOUNT = { from_agency: 'yayıncının eski ajansına', platform: 'platforma' };
/** Transfer kuralları in words (the app's agency-ops.mjs feeRule / chargeFee and the timeout job). */
const transferText = (v) =>
  !v?.enabled ? 'Transfer kapalı' :
  `${num(v?.decision_days ?? 7)} gün içinde karar (eski ajans cevap vermezse onaylamış sayılır)` +
  (v?.require_center ? ', her transfer merkez onayı ister' : '') +
  (v?.fee_payer === 'none'
    ? '; transfer ücretsiz'
    : `; yayıncının son 30 gün kazancı ${num(v?.free_below_diamonds ?? 0)} elmasın altındaysa ücretsiz, üstündeyse %${num(Math.round((v?.fee_rate ?? 0) * 10000) / 100)} ücret; ücreti ${FEE_PAYER[v?.fee_payer] ?? v?.fee_payer} öder, ${FEE_ACCOUNT[v?.fee_account] ?? v?.fee_account} gider` +
      (v?.owner_choice ? '; eski ajans ücretsiz bırakabilir' : ''));

/** Ajanstan ayrılma kuralı in words (the app's agency-leave.mjs: one request per cooldown, the agency's days, then free). */
const leaveText = (v) =>
  v?.enabled === false
    ? 'Ajanstan ayrılma talebi kapalı'
    : `${num(v?.cooldown_hours ?? 48)} saatte 1 talep, ${num(v?.decision_days ?? 7)} gün içinde karar verilmezse ücretsiz ayrılır`;

/** Ajanstan ayrılma kuralları: picked rather than written as JSON (owners, 10 Dec 2026). */
function LeaveEditor({ value, onClose, onSaved }) {
  const [on, setOn] = useState(value?.enabled !== false);
  const [hours, setHours] = useState(String(value?.cooldown_hours ?? 48));
  const [days, setDays] = useState(String(value?.decision_days ?? 7));
  const [reason, setReason] = useState('');
  const save = async () => {
    const h = Number(hours), d = Number(days);
    if (!Number.isInteger(h) || h < 0 || h > 720) return showError(new Error('Bekleme süresi 0–720 saat olmalı'));
    if (!Number.isInteger(d) || d < 1 || d > 60) return showError(new Error('Karar süresi 1–60 gün olmalı'));
    if (reason.trim().length < 3) return showError(new Error('Gerekçe yazın'));
    const v = { enabled: on, cooldown_hours: h, decision_days: d };
    if (!confirm(`${leaveText(v)}. Kaydedilsin mi?`)) return;
    if (await act(() => post('/api/app/agency/settings', { key: 'leave_policy', value: v, reason: reason.trim() }))) onSaved();
  };
  return html`<${Modal} title="Ajanstan ayrılma kuralları" onClose=${onClose}>
    <p class="muted">Yayıncı ajansından ayrılmak için talep açar; ajans ücretsiz bırakır ya da elmas olarak ücret koyar. Süre içinde karar verilmezse yayıncı ücretsiz ayrılır. Yeni kural bundan sonra açılan taleplere uygulanır.</p>
    <label class="row gap"><input type="checkbox" checked=${on} onChange=${(e) => setOn(e.target.checked)} /> Ayrılma talebi açık</label>
    <div class="grid2" style="margin-top:8px">
      <label class="field"><span>İki talep arası bekleme (saat, 0–720)</span><input inputmode="numeric" value=${hours} onInput=${(e) => setHours(e.target.value)} /></label>
      <label class="field"><span>Ajansın karar süresi (gün, 1–60)</span><input inputmode="numeric" value=${days} onInput=${(e) => setDays(e.target.value)} /></label>
    </div>
    <label class="field" style="margin-top:10px"><span>Gerekçe (3–300) *</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" onClick=${save}>Kaydet</${Button}></div>
  </${Modal}>`;
}

/** Transfer kuralları: picked rather than written as JSON (owners, 10 Dec 2026: the fee goes to the old agency). */
function TransferEditor({ value, onClose, onSaved }) {
  const [on, setOn] = useState(value?.enabled === true);
  const [days, setDays] = useState(String(value?.decision_days ?? 7));
  const [center, setCenter] = useState(!!value?.require_center);
  const [free, setFree] = useState(String(value?.free_below_diamonds ?? 50000));
  const [rate, setRate] = useState(String(Math.round((value?.fee_rate ?? 0.1) * 10000) / 100));
  const [agencyRate, setAgencyRate] = useState(String(Math.round((value?.agency_fee_rate ?? 0.1) * 10000) / 100));
  const [payer, setPayer] = useState(value?.fee_payer ?? 'to_agency');
  const [account, setAccount] = useState(value?.fee_account ?? 'from_agency');
  const [choice, setChoice] = useState(value?.owner_choice !== false);
  const [reason, setReason] = useState('');
  const pct = (x) => Number(String(x).replace(',', '.'));
  const save = async () => {
    const d = Number(days), f = Number(free), r = pct(rate), ar = pct(agencyRate);
    if (!Number.isInteger(d) || d < 1 || d > 60) return showError(new Error('Karar süresi 1–60 gün olmalı'));
    if (!Number.isInteger(f) || f < 0) return showError(new Error('Ücretsiz sınırı tam sayı olarak yazın'));
    if (!(r >= 0 && r <= 100) || !(ar >= 0 && ar <= 100)) return showError(new Error('Oranlar 0 ile 100 arasında olmalı'));
    if (reason.trim().length < 3) return showError(new Error('Gerekçe yazın'));
    const v = { enabled: on, decision_days: d, require_center: center, free_below_diamonds: f, fee_rate: r / 100, agency_fee_rate: ar / 100, fee_payer: payer, fee_account: account, owner_choice: choice };
    if (!confirm(`${transferText(v)}. Kaydedilsin mi?`)) return;
    if (await act(() => post('/api/app/agency/settings', { key: 'transfer_policy', value: v, reason: reason.trim() }))) onSaved();
  };
  return html`<${Modal} title="Transfer kuralları" onClose=${onClose}>
    <p class="muted">Yayıncı başka ajansa geçmek isteyince eski ve yeni ajans onaylar. Ücret yayıncının son 30 gün kazandığı elmasa göre hesaplanır; yeni kural bundan sonra açılan transferlere uygulanır.</p>
    <label class="row gap" style="margin-bottom:8px"><input type="checkbox" checked=${on} onChange=${(e) => setOn(e.target.checked)} /> Transfer açık (kapalıyken yeni transfer açılmaz; ajanstan ayrılma Ayrılma talepleri ile yürür)</label>
    <div class="grid2">
      <label class="field"><span>Karar süresi (gün)</span><input inputmode="numeric" value=${days} onInput=${(e) => setDays(e.target.value)} /></label>
      <label class="field"><span>Bu kazancın altı ücretsiz (elmas, son 30 gün)</span><input inputmode="numeric" value=${free} onInput=${(e) => setFree(e.target.value)} /></label>
      <label class="field"><span>Yayıncı transfer ücreti (%)</span><input inputmode="decimal" value=${rate} onInput=${(e) => setRate(e.target.value)} /></label>
      <label class="field"><span>Ajans (üst ajans değiştirme) ücreti (%)</span><input inputmode="decimal" value=${agencyRate} onInput=${(e) => setAgencyRate(e.target.value)} /></label>
      <label class="field"><span>Ücreti kim öder</span><select value=${payer} onChange=${(e) => setPayer(e.target.value)}>${Object.entries(FEE_PAYER).map(([k, l]) => html`<option value=${k}>${l[0].toLocaleUpperCase('tr') + l.slice(1)}</option>`)}</select></label>
      <label class="field"><span>Ücret nereye gider</span><select value=${account} onChange=${(e) => setAccount(e.target.value)}><option value="from_agency">Yayıncının eski ajansına</option><option value="platform">Platforma</option></select></label>
    </div>
    <label class="row gap" style="margin-top:8px"><input type="checkbox" checked=${choice} onChange=${(e) => setChoice(e.target.checked)} /> Eski ajans onaylarken ücretsiz bırakabilir</label>
    <label class="row gap" style="margin-top:8px"><input type="checkbox" checked=${center} onChange=${(e) => setCenter(e.target.checked)} /> Her transfer merkez onayı da ister</label>
    <label class="field" style="margin-top:10px"><span>Gerekçe (3–300) *</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" onClick=${save}>Kaydet</${Button}></div>
  </${Modal}>`;
}

/** Ödeme kuralları: picked rather than written as JSON; the Jeton Noktası switch (owners, 6 Dec 2026) among them. */
function PayoutEditor({ value, onClose, onSaved }) {
  const [min, setMin] = useState(String(value?.min_diamonds ?? 10000));
  const [usdOn, setUsdOn] = useState((value?.currencies ?? ['USD', 'TRY']).includes('USD'));
  const [tryOn, setTryOn] = useState((value?.currencies ?? ['USD', 'TRY']).includes('TRY'));
  const [two, setTwo] = useState(value?.two_person !== false);
  const [bank, setBank] = useState(value?.bank_sale !== false);
  const [reason, setReason] = useState('');
  const save = async () => {
    const m = Number(min);
    if (!Number.isInteger(m) || m < 0) return showError(new Error('Alt limiti tam sayı olarak yazın'));
    if (!usdOn && !tryOn) return showError(new Error('En az bir para birimi seçin'));
    if (reason.trim().length < 3) return showError(new Error('Gerekçe yazın'));
    const v = { min_diamonds: m, currencies: [usdOn && 'USD', tryOn && 'TRY'].filter(Boolean), two_person: two, bank_sale: bank };
    if (!confirm(`${payoutText(v)}. Kaydedilsin mi?`)) return;
    if (await act(() => post('/api/app/agency/settings', { key: 'payout_policy', value: v, reason: reason.trim() }))) onSaved();
  };
  return html`<${Modal} title="Ödeme kuralları" onClose=${onClose}>
    <p class="muted">Ajansın kapanmış dönem kazancı iki yoldan ödenir: merkeze ödeme talebi (merkez onaylar, bankadan gönderir) ya da ajans sahibinin uygulamadan bir Jeton Noktası'na aktarması (elmaslar hemen Jeton Noktası'na geçer, TL'yi Jeton Noktası ajansa öder).</p>
    <label class="field"><span>Ödeme talebi alt limiti (elmas)</span><input inputmode="numeric" value=${min} onInput=${(e) => setMin(e.target.value)} /></label>
    <div class="row gap" style="margin-top:8px">
      <label class="row gap"><input type="checkbox" checked=${usdOn} onChange=${(e) => setUsdOn(e.target.checked)} /> USD</label>
      <label class="row gap"><input type="checkbox" checked=${tryOn} onChange=${(e) => setTryOn(e.target.checked)} /> TRY</label>
    </div>
    <label class="row gap" style="margin-top:8px"><input type="checkbox" checked=${two} onChange=${(e) => setTwo(e.target.checked)} /> İki kişili onay (onaylayan kişi ödendi işaretleyemez)</label>
    <label class="row gap" style="margin-top:8px"><input type="checkbox" checked=${bank} onChange=${(e) => setBank(e.target.checked)} /> Ajans sahibi hak edişi Jeton Noktası'na aktarabilir</label>
    <p class="muted" style="margin-top:4px">Jeton Noktası'na aktarımda alt sınır yayıncının bozdurmasıyla aynıdır; ödeme talebinin alt limiti uygulanmaz.</p>
    <label class="field" style="margin-top:10px"><span>Gerekçe (3–300) *</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" onClick=${save}>Kaydet</${Button}></div>
  </${Modal}>`;
}

function SettingEditor({ k, value, onClose, onSaved }) {
  if (k === 'payout_policy') return html`<${PayoutEditor} value=${value} onClose=${onClose} onSaved=${onSaved} />`;
  if (k === 'weekly_levels') return html`<${LevelsEditor} value=${value} onClose=${onClose} onSaved=${onSaved} />`;
  if (k === 'referral_policy') return html`<${ReferralEditor} value=${value} onClose=${onClose} onSaved=${onSaved} />`;
  if (k === 'bd_policy') return html`<${BdEditor} value=${value} onClose=${onClose} onSaved=${onSaved} />`;
  if (k === 'leave_policy') return html`<${LeaveEditor} value=${value} onClose=${onClose} onSaved=${onSaved} />`;
  if (k === 'transfer_policy') return html`<${TransferEditor} value=${value} onClose=${onClose} onSaved=${onSaved} />`;
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [reason, setReason] = useState('');
  // Ajans asistanı: how many assistants an agency may have at once, picked rather than written as JSON.
  const assistants = k === 'assistant_policy';
  const [max, setMax] = useState(String(value?.max ?? 1));
  const save = async () => {
    let v;
    try {
      v = assistants ? { max: Number(max) } : JSON.parse(text);
    } catch {
      return showError(new Error('Değer geçerli JSON değil'));
    }
    if (reason.trim().length < 3) return showError(new Error('Gerekçe yazın'));
    if (!confirm(`${SETTING_TEXT[k] ?? k} değişir; yeni kazançlar yeni kurala göre hesaplanır.`)) return;
    if (await act(() => post('/api/app/agency/settings', { key: k, value: v, reason: reason.trim() }))) onSaved();
  };
  return html`<${Modal} title=${SETTING_TEXT[k] ?? k} onClose=${onClose}>
    ${assistants
      ? html`<p class="muted">Bir ajans aynı anda en fazla bu kadar asistan ekleyebilir. Sınır düşürülürse var olan asistanlar kalır, yenisi eklenemez.</p>
          <label class="field"><span>Ajans başına asistan</span><select value=${max} onChange=${(e) => setMax(e.target.value)}>${(max === '0' ? [0] : []).concat(Array.from({ length: 10 }, (_, i) => i + 1)).map((n) => html`<option value=${String(n)}>${n === 0 ? 'Asistan eklenemez' : `${n} kişi`}</option>`)}</select></label>`
      : html`<p class="muted">Oranlar kesir olarak yazılır (0.25 = %25). Uygulama değeri denetler; uymayan değer nedeniyle reddedilir.</p>
          <label class="field"><span>Değer (JSON)</span><textarea rows="10" class="num" value=${text} onInput=${(e) => setText(e.target.value)}></textarea></label>`}
    <label class="field" style="margin-top:10px"><span>Gerekçe (3–300) *</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" onClick=${save}>Kaydet</${Button}></div>
  </${Modal}>`;
}

/** BD komisyonu: the rate of the agencies' total commission a BD gets (owners, 25 Nov 2026: never the streamers'). */
function BdEditor({ value, onClose, onSaved }) {
  const [rate, setRate] = useState(String(Math.round((value?.rate ?? 0.05) * 10000) / 100));
  const [reason, setReason] = useState('');
  const save = async () => {
    if (reason.trim().length < 3) return showError(new Error('Gerekçe yazın'));
    const r = rateOf(rate);
    if (!Number.isFinite(r) || r < 0 || r > 1) return showError(new Error('Oranı yüzde olarak yazın (ör. 5)'));
    const v = { rate: r, basis: 'pool' };
    if (!confirm(`${bdText(v)}. Yeni kazançlar yeni oranla hesaplanır; geçmiş kayıtlar değişmez.`)) return;
    if (await act(() => post('/api/app/agency/settings', { key: 'bd_policy', value: v, reason: reason.trim() }))) onSaved();
  };
  return html`<${Modal} title="BD komisyonu" onClose=${onClose}>
    <p class="muted">BD'nin işi uygulamaya ajans getirmek ve bu ajanslara destek olmak. BD, sorumlu olduğu ajansların (alt ajanslarıyla) toplam komisyonundan bu yüzdeyi alır; yayıncıların elmasından almaz. Platform öder, ajansın komisyonundan kesilmez. Ajansa BD bağlamak: Ajans personeli sayfası.</p>
    <label class="field"><span>Komisyon (%)</span><input inputmode="decimal" value=${rate} onInput=${(e) => setRate(e.target.value)} /></label>
    <p class="muted">Şimdi: ${bdText(value)}.</p>
    <label class="field" style="margin-top:10px"><span>Gerekçe (3–300) *</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" onClick=${save}>Kaydet</${Button}></div>
  </${Modal}>`;
}

/** Referans ajans komisyonu: the share, the weeks without it, the weeks with it. */
function ReferralEditor({ value, onClose, onSaved }) {
  const [f, setF] = useState({ pct: String(Math.round((value?.pct ?? 0) * 10000) / 100), free_weeks: String(value?.free_weeks ?? 1), weeks: String(value?.weeks ?? 4) });
  const [reason, setReason] = useState('');
  const whole = (x) => Number(String(x).replace(/[^\d]/g, '') || 0);
  const save = async () => {
    if (reason.trim().length < 3) return showError(new Error('Gerekçe yazın'));
    const v = { pct: rateOf(f.pct), free_weeks: whole(f.free_weeks), weeks: whole(f.weeks) };
    if (!Number.isFinite(v.pct)) return showError(new Error('Oranı yüzde olarak yazın (ör. 5)'));
    if (!confirm(`${referralText(v)}. Kapanmamış haftalar yeni kuralla ödenir, ödenmiş haftalar değişmez.`)) return;
    if (await act(() => post('/api/app/agency/settings', { key: 'referral_policy', value: v, reason: reason.trim() }))) onSaved();
  };
  return html`<${Modal} title="Referans ajans komisyonu" onClose=${onClose}>
    <p class="muted">Bir ajans referansıyla yeni bir ajans getirdiğinde: getirdiği hafta (Pazartesi 00:00 – Pazar 23:59:59) komisyon almaz; sonraki haftalarda referans ajansın o haftaki toplam komisyonunun bu yüzdesi her Pazartesi 00:00'da bakiyesine eklenir. Referans ajansın kendi komisyonundan bir şey kesilmez. Süre bitince üst ajans referans ajanstan komisyon almaz.</p>
    <div class="grid2">
      <label class="field"><span>Komisyon (%)</span><input inputmode="decimal" value=${f.pct} onInput=${(e) => setF({ ...f, pct: e.target.value })} /></label>
      <label class="field"><span>Komisyonsuz ilk hafta sayısı</span><input inputmode="numeric" value=${f.free_weeks} onInput=${(e) => setF({ ...f, free_weeks: e.target.value })} /></label>
      <label class="field"><span>Komisyonlu hafta sayısı</span><input inputmode="numeric" value=${f.weeks} onInput=${(e) => setF({ ...f, weeks: e.target.value })} /></label>
    </div>
    <p class="muted">Şimdi: ${referralText(value)}.</p>
    <label class="field" style="margin-top:10px"><span>Gerekçe (3–300) *</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" onClick=${save}>Kaydet</${Button}></div>
  </${Modal}>`;
}

/** Haftalık ajans seviyeleri: one row per level (name, commission %, weekly diamonds from, shown in the app), the rules. */
function LevelsEditor({ value, onClose, onSaved }) {
  const [rows, setRows] = useState(() => value.levels.map((l) => ({ ...l, rate: String(Math.round(l.rate * 10000) / 100), from: String(l.from) })));
  const [rule, setRule] = useState({ min_active: String(value.min_active), active_usd: String(value.active_usd), new_weeks: String(value.new_weeks), new_level: value.new_level });
  const [reason, setReason] = useState('');
  const setRow = (i, k, v) => setRows((l) => l.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const whole = (x) => Number(String(x).replace(/[^\d]/g, '') || 0);
  const save = async () => {
    if (reason.trim().length < 3) return showError(new Error('Gerekçe yazın'));
    const v = {
      min_active: whole(rule.min_active),
      active_usd: whole(rule.active_usd),
      new_weeks: whole(rule.new_weeks),
      new_level: rule.new_level,
      levels: rows.map((r, i) => ({ key: r.key, name: r.name.trim(), rate: rateOf(r.rate), from: i === 0 ? 0 : whole(r.from), shown: !!r.shown })),
    };
    if (v.levels.some((l) => !Number.isFinite(l.rate))) return showError(new Error('Oranları yüzde olarak yazın (ör. 35)'));
    if (!confirm('Seviyeler değişir; kapanmamış haftalar yeni tabloyla kapanır, kapanmış haftalar değişmez.')) return;
    if (await act(() => post('/api/app/agency/settings', { key: 'weekly_levels', value: v, reason: reason.trim() }))) onSaved();
  };
  return html`<${Modal} title="Haftalık ajans seviyeleri" wide onClose=${onClose}>
    <p class="muted">Ajansın komisyonu, yayıncılarının o hafta (Pazartesi 00:00 – Pazar 23:59:59) kazandığı elmasla ulaştığı seviyenin oranıdır; eşiği tamamlayamayan bir önceki seviyeyi alır. 1. seviye ve üstü için aşağıdaki kadar aktif yayıncı gerekir, yoksa ilk seviye. Üst ajans alt ajanstan seviye farkı almaz; referans ajans komisyonu ayrı kuraldır.</p>
    <table class="table dense"><thead><tr><th>#</th><th>Ad</th><th>Komisyon %</th><th>Haftalık elmas (en az)</th><th>Uygulamada görünür</th></tr></thead><tbody>
      ${rows.map(
        (r, i) => html`<tr key=${r.key}>
          <td>${i}</td>
          <td><input style="width:140px" value=${r.name} onInput=${(e) => setRow(i, 'name', e.target.value)} /></td>
          <td><input inputmode="decimal" style="width:80px" value=${r.rate} onInput=${(e) => setRow(i, 'rate', e.target.value)} /></td>
          <td>${i === 0 ? html`<span class="muted">0</span>` : html`<input inputmode="numeric" style="width:130px" value=${r.from} onInput=${(e) => setRow(i, 'from', e.target.value)} />`}</td>
          <td><input type="checkbox" checked=${!!r.shown} onChange=${(e) => setRow(i, 'shown', e.target.checked)} /></td>
        </tr>`,
      )}
    </tbody></table>
    <div class="grid2" style="margin-top:10px">
      <label class="field"><span>Aktif yayıncı şartı (seviye 1 ve üstü)</span><input inputmode="numeric" value=${rule.min_active} onInput=${(e) => setRule({ ...rule, min_active: e.target.value })} /></label>
      <label class="field"><span>Aktif yayıncı: haftada en az (USD)</span><input inputmode="numeric" value=${rule.active_usd} onInput=${(e) => setRule({ ...rule, active_usd: e.target.value })} /></label>
      <label class="field"><span>Yeni ajans süresi (hafta)</span><input inputmode="numeric" value=${rule.new_weeks} onInput=${(e) => setRule({ ...rule, new_weeks: e.target.value })} /></label>
      <label class="field"><span>Yeni ajansın seviyesi</span><select value=${rule.new_level} onChange=${(e) => setRule({ ...rule, new_level: e.target.value })}>${rows.map((r) => html`<option value=${r.key}>${r.name}</option>`)}</select></label>
    </div>
    <label class="field" style="margin-top:10px"><span>Gerekçe (3–300) *</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" onClick=${save}>Kaydet</${Button}></div>
  </${Modal}>`;
}
