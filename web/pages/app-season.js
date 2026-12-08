// Hediye ve mağaza › Sezonluk (owner, 8 Dec 2026: "sezonluk diye bir ana yer aç"): the gifts, frames, chat bubbles and
// other shop items linked to a calendar event (a burç season, a special day; Takvim ve Özel Günler links them), each
// event's together, as the app's Sezonluk shelf and tab show them. Here: their picture, price and state (Kapalı: nobody
// sees it; Yakında: seen greyed, not sold; Satışta), one by one or a whole season at once. Hediyeler and Mağaza
// ürünleri leave them out (web/season-view.js). The app keeps them (custom-gifts.mjs, shop-items.mjs, `season`).
import { Button, Card, Kpi, Loading, Page, act, html, num, post, toast, useApi, useApp, useState } from '../lib.js';
import { mediaSrc } from '../family-view.js';
import { GROUPS, STATES, spanText, symbolOf } from '../calendar-view.js';
import { STATE_TEXT, bodyOf, groupsOf, stateOf } from '../season-view.js';

const KIND_TR = { gift: 'Hediye', frame: 'Çerçeve', bubble: 'Sohbet balonu', entry: 'Giriş efekti', wave: 'Ses dalgası', ride: 'Binek' };
const kindOf = (x) => (x.type === 'gift' ? 'gift' : x.kind);
const picOf = (x) => mediaSrc(x.type === 'gift' ? x.icon : (x.art?.url ?? x.icon?.url ?? null));

export function AppSeason() {
  const { can } = useApp();
  const gifts = useApi('/api/app/gifts');
  const shop = useApi('/api/app/shop');
  const cal = useApi(can('app.calendar') ? '/api/app/calendar' : null);
  const [group, setGroup] = useState('all');
  const reload = () => {
    gifts.reload();
    shop.reload();
  };
  const both = gifts.data && shop.data ? { data: { gifts: gifts.data.gifts, items: shop.data.items } } : gifts.error ? gifts : shop.error ? shop : null;
  return html`<${Page}
    title="Sezonluk"
    subtitle="Burç sezonlarının ve özel günlerin hediyeleri, çerçeveleri ve sohbet balonları, her sezonun kendi içinde. Uygulamada hediye panelinin Sezonluk rafında ve Mağaza'nın Sezonluk sekmesinde görünürler. Kapalı: kimse görmez. Yakında: gri görünür, satılmaz. Satışta: kendi döneminde satılır. Bir ürünü sezona Takvim ve Özel Günler sayfası bağlar; bağlı ürünler Hediyeler ve Mağaza ürünleri listelerinde görünmez."
    actions=${can('app.calendar') && html`<a class="btn secondary" href="#/app-calendar">Takvim ve Özel Günler</a>`}
  >
    <${Loading} state=${both}>${(d) => {
      const events = cal.data?.events ?? [];
      const all = groupsOf(d.gifts, d.items, events);
      const cats = GROUPS.find(([k]) => k === group)?.[2];
      const shown = all.filter((g) => !cats || (g.event && cats.includes(g.event.category)) || (!g.event && group === 'similar'));
      const flat = all.flatMap((g) => g.items);
      const count = (s) => flat.filter((x) => stateOf(x) === s).length;
      return html`
        <div class="kpis">
          <${Kpi} label="Sezon" value=${num(all.length)} sub="Ürünü olan burç ve özel gün" />
          <${Kpi} label="Ürün" value=${num(flat.length)} sub=${['gift', 'frame', 'bubble'].map((k) => `${flat.filter((x) => kindOf(x) === k).length} ${KIND_TR[k].toLocaleLowerCase('tr-TR')}`).join(' · ')} />
          <${Kpi} label="Kapalı" value=${num(count('off'))} sub="Kimse görmez" />
          <${Kpi} label="Yakında / Satışta" value=${`${num(count('soon'))} / ${num(count('on'))}`} sub="Uygulamada görünen" />
        </div>
        ${all.length > 0 && html`<div class="row gap wrap" style="margin-bottom:12px">${GROUPS.map(([k, l]) => html`<button class=${`chip${group === k ? ' on' : ''}`} onClick=${() => setGroup(k)}>${l}</button>`)}</div>`}
        ${all.length === 0
          ? html`<${Card}><div class="empty">Henüz sezonluk ürün yok. Takvim ve Özel Günler sayfasında bir burca ya da özel güne ürün bağlayın; burada sezonuyla görünür.</div></${Card}>`
          : shown.length === 0
            ? html`<${Card}><div class="empty">Bu seçimde sezon yok.</div></${Card}>`
            : shown.map((g) => html`<${SeasonCard} key=${g.season.key} g=${g} reload=${reload} />`)}
      `;
    }}</${Loading}>
  </${Page}>`;
}

function SeasonCard({ g, reload }) {
  const { can } = useApp();
  const [busy, setBusy] = useState(false);
  const ev = g.event;
  const sym = symbolOf(g.season.key);
  const may = (x) => (x.type === 'gift' ? can('app.gifts') : can('app.shop') || can('app.shop_publish'));
  const setAll = async (to) => {
    const list = g.items.filter((x) => may(x) && stateOf(x) !== to);
    if (!list.length) return;
    if (!confirm(`${g.season.name}: ${list.length} ürün “${STATE_TEXT[to][0]}” olsun mu?${to === 'on' ? ' Kendi döneminde satışa açılır.' : ''}`)) return;
    setBusy(true);
    let done = 0;
    for (const x of list) {
      const r = await act(() => post(x.type === 'gift' ? '/api/app/gifts/update' : '/api/app/shop/update', { id: x.id, ...bodyOf(to) }));
      if (!r) break;
      done++;
    }
    setBusy(false);
    if (done) toast(`${done} ürün ${STATE_TEXT[to][0]}`);
    reload();
  };
  const [st, tone] = ev ? (STATES[ev.state] ?? [ev.state, 'muted']) : [];
  return html`<${Card}
    title=${`${sym ? sym + ' ' : ''}${g.season.name}`}
    actions=${html`${ev && html`<span class=${`badge ${tone}`}>Takvim: ${st}</span>`}
      ${ev?.occurrence && html`<small class="muted">${spanText(ev.occurrence.realStart, ev.occurrence.realEnd, true)}</small>`}
      ${g.items.some(may) && html`<span class="row gap">${['off', 'soon', 'on'].map((s) => html`<${Button} kind="ghost" disabled=${busy} onClick=${() => setAll(s)}>Hepsi ${STATE_TEXT[s][0]}</${Button}>`)}</span>`}`}
  >
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px">
      ${g.items.map((x) => html`<${Tile} key=${`${x.type}:${x.id}`} x=${x} may=${may(x)} reload=${reload} />`)}
    </div>
  </${Card}>`;
}

function Tile({ x, may, reload }) {
  const [price, setPrice] = useState(String(x.price));
  const [busy, setBusy] = useState(false);
  const path = x.type === 'gift' ? '/api/app/gifts/update' : '/api/app/shop/update';
  const s = stateOf(x);
  const pic = picOf(x);
  const k = kindOf(x);
  const go = async (body, ok) => {
    setBusy(true);
    const r = await act(() => post(path, { id: x.id, ...body }), ok);
    setBusy(false);
    if (r) reload();
  };
  const n = Number(price);
  const priceOk = price.trim() !== '' && Number.isSafeInteger(n) && n >= 0 && n !== x.price;
  return html`<div style="border:1px solid var(--border);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px">
    <div style=${`height:${k === 'bubble' ? 64 : 96}px;display:flex;align-items:center;justify-content:center;background:#1b1d2b;border-radius:8px`}>
      ${pic ? html`<img src=${pic} alt="" loading="lazy" style=${`max-height:${k === 'bubble' ? 56 : 88}px;max-width:100%;object-fit:contain`} />` : html`<span style="font-size:40px">${x.emoji ?? '🛍️'}</span>`}
    </div>
    <div><strong>${x.name}</strong><br /><small class="muted">${KIND_TR[k] ?? k}${x.days ? ` · ${x.days} gün` : ''}</small></div>
    <div class="row gap" style="align-items:center">
      <input type="number" min="0" aria-label=${`${x.name} fiyatı`} value=${price} disabled=${!may || busy} onInput=${(e) => setPrice(e.target.value)} style="width:100px" />
      <small class="muted">jeton</small>
      ${may && priceOk && html`<${Button} kind="primary" disabled=${busy} onClick=${() => go({ price: n }, 'Fiyat kaydedildi')}>Kaydet</${Button}>`}
    </div>
    <div class="row gap wrap" role="radiogroup" aria-label="Durum">
      ${['off', 'soon', 'on'].map(
        (t) => html`<button type="button" role="radio" aria-checked=${s === t} class=${`chip${s === t ? ' on' : ''}`} disabled=${!may || busy || s === t} onClick=${() => go(bodyOf(t), STATE_TEXT[t][0])}>${STATE_TEXT[t][0]}</button>`,
      )}
    </div>
  </div>`;
}
