// Uygulama › Takvim ve Özel Günler (owners' "Zodiac Season Engine" and "Special Days & Calendar Event Engine", 6–7 Dec
// 2026): the 12 burç seasons and the special days on one calendar. The app keeps them (server/api/calendar.mjs, admin
// routes through app-admin.ts, permission app.calendar). Staff link existing gifts and shop items to an event and set
// it ready: from then on it runs on its dates every year by itself, and its items are sold only in its season. Here:
// what runs now, the list (filters, state, what is missing), the year by month, and the yearly dates of the days that
// move (bayramlar, kandiller: Diyanet's table, pasted in bulk).
import { Button, Card, Kpi, Loading, Modal, Page, Tabs, Table, act, html, post, useApi, useApp, useState } from '../lib.js';
import { mediaSrc } from '../family-view.js';
import { GROUPS, MONTHS_LONG, STATES, daysUntil, monthOf, parseDateRows, ruleText, spanText, symbolOf } from '../calendar-view.js';

const stateBadge = (s) => {
  const [t, k] = STATES[s] ?? [s, 'muted'];
  return html`<span class=${`badge ${k}`}>${t}</span>`;
};
const nameOf = (ev) => `${symbolOf(ev.key) ? symbolOf(ev.key) + ' ' : ''}${ev.name}`;
const KIND_TR = { gift: 'Hediye', frame: 'Çerçeve', entry: 'Giriş efekti', bubble: 'Sohbet balonu', wave: 'Ses halkası', ride: 'Binek', sticker: 'Emoji paketi' };

export function AppCalendar() {
  const { can } = useApp();
  const data = useApi('/api/app/calendar');
  const [tab, setTab] = useState('list');
  const [edit, setEdit] = useState(null);
  const editable = can('app.calendar');
  return html`<${Page}
    title="Takvim ve Özel Günler"
    subtitle="Burç sezonları ve özel günler tek takvimde. Bir etkinliğe mevcut hediye ve mağaza ürünlerini bağlayıp Hazır yaptığınızda her yıl tarihinde kendiliğinden açılır; bağlı ürünler yalnız döneminde satılır, dönem dışında raftan iner. Alınanlar sahibinde kalır. Bayram ve kandil tarihleri her yıl değişir: Diyanet tablosundan girilir, doğrulanmamış tarih yayına çıkmaz."
    actions=${editable && html`<${Button} kind="primary" onClick=${() => setEdit({})}>+ Yeni etkinlik</${Button}>`}
  >
    <${Loading} state=${data}>${(d) => html`
      ${d.on === false && html`<div class="note warn">Takvim şu an kapalı: hiçbir etkinlik açılmaz, hazır etkinliklere bağlı ürünler satılmaz, uygulamada Sezonluk “Yakında” yazar. Buradan her şeyi hazırlayabilirsiniz; açmak için Canlı ayarlar › Takvim açık / kapalı.</div>`}
      <${Summary} d=${d} />
      <${Tabs} tabs=${[['list', '☰ Etkinlikler'], ['year', '📅 Yıl'], ['dates', '🕌 Yıllık tarihler']]} value=${tab} onChange=${setTab} />
      ${tab === 'list' && html`<${EventList} d=${d} onEdit=${setEdit} />`}
      ${tab === 'year' && html`<${YearView} d=${d} onEdit=${setEdit} />`}
      ${tab === 'dates' && html`<${DatesView} d=${d} editable=${editable} reload=${data.reload} />`}
      ${edit && html`<${Editor} d=${d} ev=${edit.id ? d.events.find((e) => e.id === edit.id) : null} editable=${editable} onClose=${() => setEdit(null)} reload=${data.reload} onCreated=${(id) => setEdit({ id })} />`}
    `}</${Loading}>
  </${Page}>`;
}

function Summary({ d }) {
  const z = d.zodiac.find((x) => x.now);
  const zev = z && d.events.find((e) => e.key === `burc-${z.key}`);
  const live = d.events.filter((e) => e.state === 'active');
  const soon = d.events.filter((e) => ['upcoming', 'announced'].includes(e.state) && e.occurrence && daysUntil(e.occurrence.startsAt) <= 30);
  const missing = d.events.filter((e) => e.category === 'dini' && e.problems.some((p) => /tarih/.test(p)));
  return html`<div class="kpis">
    <${Kpi} label="Şu anki burç" value=${z ? `${z.symbol} ${z.name}` : '—'} sub=${zev?.occurrence ? `${spanText(zev.occurrence.realStart, zev.occurrence.realEnd)} · ${STATES[zev.state]?.[0] ?? ''}` : 'Taslak'} />
    <${Kpi} label="Yayında" value=${live.length} sub=${live.map((e) => e.name).slice(0, 3).join(', ') || 'Şu an açık etkinlik yok'} />
    <${Kpi} label="30 gün içinde" value=${soon.length} sub=${soon.map((e) => e.name).slice(0, 3).join(', ') || '—'} />
    <${Kpi} label="Tarihi girilmemiş dinî gün" value=${missing.length} tone=${missing.length ? 'warn' : undefined} sub="Yıllık tarihler sekmesinden girilir" />
  </div>`;
}

function EventList({ d, onEdit }) {
  const [group, setGroup] = useState('all');
  const [state, setState] = useState('');
  const cats = GROUPS.find(([k]) => k === group)?.[2];
  // Soonest first (what runs now on top); the ones without a date last.
  const when = (e) => (e.occurrence ? Date.parse(e.occurrence.startsAt) : Infinity);
  const rows = d.events.filter((e) => (!cats || cats.includes(e.category)) && (!state || e.state === state)).sort((a, b) => when(a) - when(b));
  return html`<${Card}>
    <div class="row gap wrap" style="margin-bottom:12px">
      ${GROUPS.map(([k, l]) => html`<button class=${`chip${group === k ? ' on' : ''}`} onClick=${() => setGroup(k)}>${l}</button>`)}
      <select value=${state} onChange=${(e) => setState(e.target.value)} aria-label="Durum">
        <option value="">Her durum</option>
        ${Object.entries(STATES).map(([k, [l]]) => html`<option value=${k}>${l}</option>`)}
      </select>
    </div>
    <${Table}
      rows=${rows}
      onRow=${(e) => onEdit({ id: e.id })}
      empty="Bu seçimde etkinlik yok"
      columns=${[
        { key: 'name', label: 'Etkinlik', render: (e) => html`<strong>${nameOf(e)}</strong><br /><small class="muted">${d.categories[e.category]?.label ?? e.category} · ${d.profiles[e.profile]?.label ?? e.profile}</small>` },
        { key: 'when', label: 'Tarih', render: (e) => (e.occurrence ? html`${spanText(e.occurrence.realStart, e.occurrence.realEnd, true)}${e.occurrence.startsAt !== e.occurrence.realStart || e.occurrence.endsAt !== e.occurrence.realEnd ? html`<br /><small class="muted">Etkinlik: ${spanText(e.occurrence.startsAt, e.occurrence.endsAt)}</small>` : ''}` : html`<span class="muted">${ruleText(e.model, e.rule)}</span>`) },
        { key: 'state', label: 'Durum', render: (e) => stateBadge(e.state) },
        { key: 'items', label: 'Ürünler', align: 'right', render: (e) => e.items.length || html`<span class="muted">0</span>` },
        { key: 'problems', label: 'Eksik', render: (e) => (e.problems.length ? html`<small style="color:var(--warn)">${e.problems.join(' · ')}</small>` : html`<small class="muted">—</small>`) },
      ]}
    />
  </${Card}>`;
}

function YearView({ d, onEdit }) {
  const byMonth = MONTHS_LONG.map(() => []);
  for (const e of d.events) {
    const m = monthOf(e);
    if (m !== null) byMonth[m].push(e);
  }
  return html`<div class="grid cols3">
    ${MONTHS_LONG.map(
      (name, m) => html`<${Card} title=${name}>
        ${byMonth[m].length
          ? html`<ul style="list-style:none;padding:0;margin:0">${byMonth[m]
              .sort((a, b) => Date.parse(a.occurrence.realStart) - Date.parse(b.occurrence.realStart))
              .map((e) => html`<li><button class="btn link" onClick=${() => onEdit({ id: e.id })}>${nameOf(e)}</button> <small class="muted">${spanText(e.occurrence.realStart, e.occurrence.realEnd)}</small> ${stateBadge(e.state)}</li>`)}</ul>`
          : html`<p class="muted">—</p>`}
      </${Card}>`,
    )}
  </div>
  <p class="muted">Tarihi girilmemiş günler (bayramlar, kandiller) burada görünmez; Yıllık tarihler sekmesinden girilir.</p>`;
}

const SAMPLE = `# etkinlik;yıl;tarih;gün;kaynak
ramazan-bayrami;2027;2027-03-09;3;Diyanet dinî günler tablosu
kurban-bayrami;2027;2027-05-16;4;Diyanet dinî günler tablosu`;

function DatesView({ d, editable, reload }) {
  const [text, setText] = useState('');
  const [verified, setVerified] = useState(true);
  const [busy, setBusy] = useState(false);
  const moving = d.events.filter((e) => e.model === 'yearly' || e.dates.length);
  const parsed = parseDateRows(text, verified);
  const send = async () => {
    setBusy(true);
    const r = await act(() => post('/api/app/calendar/dates', { rows: parsed.rows }), (x) => `${parsed.rows.length} tarih kaydedildi (${x.events.length} etkinlik)`);
    setBusy(false);
    if (r) {
      setText('');
      reload();
    }
  };
  return html`
    <${Card} title="Kayıtlı yıllık tarihler">
      <${Table}
        rows=${moving}
        columns=${[
          { key: 'name', label: 'Etkinlik', render: (e) => html`<strong>${e.name}</strong><br /><small class="muted">${e.key ?? e.id}</small>` },
          { key: 'dates', label: 'Yıllar', render: (e) => (e.dates.length ? e.dates.map((x) => html`<div><b>${x.year}</b>: ${x.startsOn.split('-').reverse().join('.')} (${x.days} gün) ${x.verified ? html`<span class="badge ok">Doğrulandı</span>` : html`<span class="badge warn">Doğrulanmadı</span>`} <small class="muted">${x.source}</small></div>`) : html`<span style="color:var(--warn)">Tarih yok</span>`) },
        ]}
      />
    </${Card}>
    ${editable &&
    html`<${Card} title="Toplu tarih girişi">
      <p class="muted">Her satır: <code>etkinlik;yıl;tarih;gün;kaynak</code>. Etkinlik, listedeki kısa adı (ör. ramazan-bayrami) ya da numarası. Gün boşsa etkinliğin kendi süresi. Aynı yılın kaydı varsa üzerine yazılır.</p>
      <div class="form">
        <label class="field wide"><span>Satırlar</span><textarea rows="8" placeholder=${SAMPLE} value=${text} onInput=${(e) => setText(e.target.value)}></textarea></label>
        <label class="row gap"><input type="checkbox" checked=${verified} onChange=${(e) => setVerified(e.target.checked)} /> Resmî kaynaktan kontrol ettim: doğrulandı olarak kaydet (doğrulanmamış tarih yayına çıkmaz)</label>
      </div>
      ${parsed.errors.length > 0 && html`<ul style="color:var(--warn)">${parsed.errors.map((x) => html`<li>${x}</li>`)}</ul>`}
      <div class="row gap end"><${Button} kind="primary" disabled=${busy || !parsed.rows.length || parsed.errors.length > 0} onClick=${send}>${busy ? 'Kaydediliyor…' : `${parsed.rows.length || ''} tarihi kaydet`}</${Button}></div>
    </${Card}>`}`;
}

// --- Editor ---------------------------------------------------------------------------------------------------------

const blank = (d) => ({ category: 'similar', name: '', description: '', model: 'fixed', rule: { month: 1, day: 1, days: 1 }, before: 0, after: 0, saleBefore: null, saleAfter: null, announceDays: 0, profile: d.categories.similar.profile, notify: true, priority: 0 });
const RULE_DEFAULT = { fixed: { month: 1, day: 1, days: 1 }, nth: { month: 5, weekday: 0, nth: 2, days: 1 }, range: { from: { month: 1, day: 1 }, to: { month: 1, day: 31 } }, yearly: { days: 1 }, once: { start: '', days: 1 } };
const numIn = (label, value, set, { min = 0, max = 60, hint } = {}) =>
  html`<label class="field"><span>${label}${hint ? html` <small class="muted">${hint}</small>` : ''}</span><input type="number" min=${min} max=${max} value=${value ?? ''} onInput=${(e) => set(e.target.value === '' ? null : Number(e.target.value))} /></label>`;
const monthSel = (value, set) => html`<select value=${value} onChange=${(e) => set(Number(e.target.value))}>${MONTHS_LONG.map((m, i) => html`<option value=${i + 1}>${m}</option>`)}</select>`;

function RuleFields({ f, set, locked }) {
  const r = f.rule;
  const setR = (x) => set({ rule: { ...r, ...x } });
  if (locked) return html`<p class="muted">${ruleText(f.model, r)} (burç tarihleri sabittir)</p>`;
  return html`<div class="form"><div class="grid2">
    <label class="field"><span>Tarih türü</span><select value=${f.model} onChange=${(e) => set({ model: e.target.value, rule: RULE_DEFAULT[e.target.value] })}>${Object.entries(MODELS_TR).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></label>
    ${f.model === 'fixed' && html`<label class="field"><span>Gün ve ay</span><div class="row gap"><input type="number" min="1" max="31" value=${r.day} onInput=${(e) => setR({ day: Number(e.target.value) })} style="width:80px" />${monthSel(r.month, (month) => setR({ month }))}</div></label>`}
    ${f.model === 'nth' &&
    html`<label class="field"><span>Ay, kaçıncı ve gün</span><div class="row gap">${monthSel(r.month, (month) => setR({ month }))}
      <select value=${r.nth} onChange=${(e) => setR({ nth: Number(e.target.value) })}>${[[1, '1.'], [2, '2.'], [3, '3.'], [4, '4.'], [-1, 'son']].map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select>
      <select value=${r.weekday} onChange=${(e) => setR({ weekday: Number(e.target.value) })}>${['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi'].map((w, i) => html`<option value=${i}>${w}</option>`)}</select></div></label>`}
    ${f.model === 'range' &&
    html`<label class="field"><span>Başlangıç</span><div class="row gap"><input type="number" min="1" max="31" value=${r.from.day} onInput=${(e) => setR({ from: { ...r.from, day: Number(e.target.value) } })} style="width:80px" />${monthSel(r.from.month, (month) => setR({ from: { ...r.from, month } }))}</div></label>
      <label class="field"><span>Bitiş (dahil)</span><div class="row gap"><input type="number" min="1" max="31" value=${r.to.day} onInput=${(e) => setR({ to: { ...r.to, day: Number(e.target.value) } })} style="width:80px" />${monthSel(r.to.month, (month) => setR({ to: { ...r.to, month } }))}</div></label>`}
    ${f.model === 'once' && html`<label class="field"><span>Tarih</span><input type="date" value=${r.start} onInput=${(e) => setR({ start: e.target.value })} /></label>`}
    ${f.model !== 'range' && numIn('Süre (gün)', r.days ?? 1, (days) => setR({ days }), { min: 1, max: 62 })}
  </div></div>`;
}
const MODELS_TR = { fixed: 'Her yıl aynı gün (29 Ekim)', nth: 'Ayın belirli haftası (Anneler Günü)', range: 'Her yıl aynı aralık', yearly: 'Her yıl değişen gün (bayram, kandil)', once: 'Tek seferlik' };

function Editor({ d, ev, editable, onClose, reload, onCreated }) {
  const [f, setF] = useState(() => (ev ? { ...ev } : blank(d)));
  const [busy, setBusy] = useState(false);
  const set = (x) => setF((o) => ({ ...o, ...x }));
  const locked = ev?.locked === true;
  const save = async () => {
    setBusy(true);
    const body = { name: f.name, description: f.description, before: f.before ?? 0, after: f.after ?? 0, saleBefore: f.saleBefore, saleAfter: f.saleAfter, announceDays: f.announceDays ?? 0, profile: f.profile, notify: f.notify, priority: f.priority ?? 0 };
    if (!locked) Object.assign(body, { category: f.category, model: f.model, rule: f.rule });
    const r = await act(() => post('/api/app/calendar', ev ? { id: ev.id, ...body } : body), ev ? 'Kaydedildi' : 'Etkinlik eklendi; şimdi ürünlerini bağlayın');
    setBusy(false);
    if (r) {
      reload();
      if (!ev) onCreated(r.event.id);
    }
  };
  return html`<${Modal} title=${ev ? nameOf(ev) : 'Yeni etkinlik'} onClose=${onClose} wide>
    ${ev && html`<${StatusBar} ev=${ev} editable=${editable} reload=${reload} />`}
    <fieldset disabled=${!editable} style="border:0;padding:0;margin:0">
      <div class="form"><div class="grid2">
        <label class="field"><span>Ad * (2–60)</span><input value=${f.name} maxlength="60" onInput=${(e) => set({ name: e.target.value })} /></label>
        <label class="field"><span>Kategori</span><select value=${f.category} disabled=${locked} onChange=${(e) => set({ category: e.target.value, profile: d.categories[e.target.value].profile, notify: d.profiles[d.categories[e.target.value].profile].notify })}>
          ${Object.entries(d.categories).filter(([k]) => locked || k !== 'burc').map(([k, c]) => html`<option value=${k}>${c.label}</option>`)}
        </select></label>
        <label class="field wide"><span>Açıklama (uygulamada görünür, en çok 300)</span><textarea rows="2" maxlength="300" value=${f.description} onInput=${(e) => set({ description: e.target.value })}></textarea></label>
        <label class="field"><span>İçerik profili</span><select value=${f.profile} onChange=${(e) => set({ profile: e.target.value })}>${Object.entries(d.profiles).map(([k, p]) => html`<option value=${k}>${p.label}${p.gifts ? '' : ' (hediye bağlanmaz)'}</option>`)}</select></label>
        ${numIn('Öncelik (0–100)', f.priority, (priority) => set({ priority }), { max: 100, hint: 'aynı anda birden çok etkinlikte üstte olan' })}
        <label class="row gap"><input type="checkbox" checked=${f.notify} onChange=${(e) => set({ notify: e.target.checked })} /> "Başladı" ve "son gün" bildirimleri</label>
      </div></div>
      <h3>Tarih</h3>
      <${RuleFields} f=${f} set=${set} locked=${locked} />
      <h3>Gerçek günün çevresi</h3>
      <div class="form"><div class="grid2">
        ${numIn('Etkinlik kaç gün önce başlar', f.before, (before) => set({ before }), { hint: 'Sevgililer 14 Şubat, etkinlik 7 Şubat: 7' })}
        ${numIn('Etkinlik kaç gün sonra biter', f.after, (after) => set({ after }))}
        ${numIn('Satış kaç gün önce açılır', f.saleBefore, (saleBefore) => set({ saleBefore }), { hint: 'boş: etkinlikle' })}
        ${numIn('Satış kaç gün sonra kapanır', f.saleAfter, (saleAfter) => set({ saleAfter }), { hint: 'boş: etkinlikle' })}
        ${numIn('Duyuru kaç gün önce (uygulamada "yakında")', f.announceDays, (announceDays) => set({ announceDays }), { max: 30 })}
      </div></div>
      ${ev?.occurrence && html`<p class="muted">Sıradaki: gerçek gün ${spanText(ev.occurrence.realStart, ev.occurrence.realEnd, true)} · etkinlik ${spanText(ev.occurrence.startsAt, ev.occurrence.endsAt)} · satış ${spanText(ev.occurrence.saleStartsAt, ev.occurrence.saleEndsAt)}</p>`}
      ${editable && html`<div class="row gap end"><${Button} kind="primary" disabled=${busy || f.name.trim().length < 2} onClick=${save}>${busy ? 'Kaydediliyor…' : ev ? 'Bilgileri kaydet' : 'Ekle'}</${Button}></div>`}
    </fieldset>
    ${ev && html`<${Items} d=${d} ev=${ev} editable=${editable} reload=${reload} />`}
  </${Modal}>`;
}

function StatusBar({ ev, editable, reload }) {
  const go = (status, ok) => act(() => post('/api/app/calendar/status', { id: ev.id, status }), ok).then((r) => r && reload());
  return html`<div class="row gap wrap" style="margin-bottom:12px;align-items:center">
    ${stateBadge(ev.state)}
    ${ev.problems.length > 0 && html`<small style="color:var(--warn)">Eksik: ${ev.problems.join(' · ')}</small>`}
    <span style="flex:1"></span>
    ${editable && ev.status !== 'ready' && ev.status !== 'paused' && html`<${Button} kind="primary" disabled=${ev.problems.length > 0} title=${ev.problems.join(' · ')} onClick=${() => go('ready', 'Hazır: tarihinde kendiliğinden açılır')}>Hazır yap</${Button}>`}
    ${editable && ev.status === 'ready' && html`<${Button} onClick=${() => confirm('Duraklatılırsa ürünleri dönemi içinde de satılmaz; takvim kendiliğinden açmaz. Devam?') && go('paused', 'Duraklatıldı')}>Duraklat</${Button}>`}
    ${editable && ev.status === 'paused' && html`<${Button} kind="primary" onClick=${() => go('ready', 'Devam ediyor')}>Devam et</${Button}>`}
    ${editable && ev.status !== 'draft' && html`<${Button} onClick=${() => go('draft', 'Taslağa alındı: ürünleri normal satışa döner')}>Taslağa al</${Button}>`}
    ${editable && ev.status !== 'archived' && !ev.locked && html`<${Button} kind="ghost" onClick=${() => confirm('Arşivlenen etkinlik bir daha açılmaz; ürünleri başka bir etkinliğe bağlanana dek satılmaz. Devam?') && go('archived', 'Arşivlendi')}>Arşivle</${Button}>`}
  </div>`;
}

function Items({ d, ev, editable, reload }) {
  const [list, setList] = useState(ev.items.map((x) => ({ kind: x.kind, id: x.id })));
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [busy, setBusy] = useState(false);
  const giftsOk = d.profiles[ev.profile]?.gifts !== false;
  const choice = (x) => (x.kind === 'gift' ? d.choices.gifts.find((g) => g.id === x.id) : d.choices.shop.find((s) => s.id === x.id));
  const has = new Set(list.map((x) => `${x.kind}:${x.id}`));
  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const pool = [
    ...(giftsOk ? d.choices.gifts.map((g) => ({ ...g, kind: 'gift', sub: 'gift' })) : []),
    ...d.choices.shop.map((s) => ({ ...s, sub: s.kind, kind: 'shop' })),
  ].filter((x) => !has.has(`${x.kind}:${x.id}`) && (kind === 'all' || x.sub === kind) && (!needle || x.name.toLocaleLowerCase('tr-TR').includes(needle) || x.id.includes(needle)));
  const changed = JSON.stringify(list) !== JSON.stringify(ev.items.map((x) => ({ kind: x.kind, id: x.id })));
  const move = (i, by) => setList((l) => {
    const n = [...l];
    const [x] = n.splice(i, 1);
    n.splice(Math.max(0, Math.min(n.length, i + by)), 0, x);
    return n;
  });
  const save = async () => {
    setBusy(true);
    const r = await act(() => post('/api/app/calendar/items', { id: ev.id, items: list }), 'Ürünler kaydedildi');
    setBusy(false);
    if (r) reload();
  };
  const pic = (c) => {
    const src = mediaSrc(c?.icon ?? c?.pic ?? null);
    return src ? html`<img src=${src} alt="" style="width:32px;height:32px;object-fit:contain;border-radius:6px" loading="lazy" />` : html`<span style="display:inline-block;width:32px;text-align:center">${c?.emoji ?? '🛍️'}</span>`;
  };
  const label = (x, c) => html`${pic(c)} <span><strong>${c?.name ?? x.id}</strong><br /><small class="muted">${x.kind === 'gift' ? 'Hediye' : KIND_TR[c?.kind] ?? 'Ürün'} · ${c ? `${c.price.toLocaleString('tr-TR')} jeton${c.days ? ` · ${c.days} gün` : ''}` : 'bulunamadı'}${c && !c.enabled ? ' · kendi sayfasında kapalı' : ''}</small></span>`;
  return html`<h3>Bağlı ürünler (${list.length})</h3>
    <p class="muted">Fiyat, görsel ve süre ürünün kendi sayfasında (Hediyeler, Mağaza) kalır. Hazır, duraklatılmış ya da arşivdeki bir etkinliğe bağlı ürün yalnız bağlı olduğu hazır etkinliklerden birinin satış dönemi açıkken satılır.${giftsOk ? '' : ' Bu profile hediye bağlanmaz.'}</p>
    ${list.length
      ? html`<ul style="list-style:none;padding:0;margin:0">${list.map((x, i) => html`<li class="row gap" style="align-items:center;padding:4px 0">
          ${label(x, choice(x))}<span style="flex:1"></span>
          ${editable && html`<button class="btn ghost" aria-label="Yukarı" disabled=${i === 0} onClick=${() => move(i, -1)}>↑</button><button class="btn ghost" aria-label="Aşağı" disabled=${i === list.length - 1} onClick=${() => move(i, 1)}>↓</button><button class="btn ghost" aria-label="Çıkar" onClick=${() => setList((l) => l.filter((_, k) => k !== i))}>✕</button>`}
        </li>`)}</ul>`
      : html`<p class="muted">Henüz ürün yok.</p>`}
    ${editable &&
    html`<div class="row gap wrap" style="margin:8px 0">
        <input placeholder="Ürün ara (ad ya da kod)" value=${q} onInput=${(e) => setQ(e.target.value)} />
        <select value=${kind} onChange=${(e) => setKind(e.target.value)} aria-label="Tür">
          <option value="all">Her tür</option>
          ${giftsOk && html`<option value="gift">Hediye</option>`}
          ${Object.entries(KIND_TR).filter(([k]) => k !== 'gift').map(([k, l]) => html`<option value=${k}>${l}</option>`)}
        </select>
      </div>
      <ul style="list-style:none;padding:0;margin:0" style="max-height:220px;overflow:auto;border:1px solid var(--border);border-radius:8px;padding:4px 8px">
        ${pool.slice(0, 40).map((c) => html`<li class="row gap" style="align-items:center;padding:3px 0">${label(c, c)}<span style="flex:1"></span><${Button} onClick=${() => setList((l) => [...l, { kind: c.kind, id: c.id }])}>Ekle</${Button}></li>`)}
        ${pool.length > 40 && html`<li class="muted">… ${pool.length - 40} ürün daha; aramayı daraltın</li>`}
        ${!pool.length && html`<li class="muted">Uygun ürün yok</li>`}
      </ul>
      <div class="row gap end"><${Button} kind="primary" disabled=${busy || !changed} onClick=${save}>${busy ? 'Kaydediliyor…' : 'Ürünleri kaydet'}</${Button}></div>`}`;
}
