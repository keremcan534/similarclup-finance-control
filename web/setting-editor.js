// A criterion's editor (web/pages/app-settings.js): every setting of it in one window, as fields, a table or a list,
// and what is saved of what was typed.
import { Button, Modal, dateTimeTr, html, num, showError, useState } from './lib.js';
import { isSwitch, itemsOf, joined, keysOf } from './settings-tree.js';

/** Switches that aren't a criterion's own head switch. */
export const SWITCH_KEYS = new Set(['rel_free_proposal', 'global_gift_fx_on']);
export const longText = (v) => typeof v === 'string' && v.length > 40;

/** The packs as set up (or the app's own values), in their order. */
export function packRows(s, v) {
  return s.bounds.packs
    .map((p, i) => ({ id: p.id, coins: p.coins, tl: p.tl, label: p.label, extra: v?.[p.id]?.extra ?? 0, first: v?.[p.id]?.first ?? p.firstBonus, own: v?.[p.id]?.first ?? null, order: v?.[p.id]?.order ?? i + 1, i }))
    .sort((a, b) => a.order - b.order || a.i - b.i);
}
/** One value in words; `unit` from the tree. Packs, tiers and lists are drawn as tables, not here. */
export function shown(s, v, unit = '', names = null) {
  if ((s.type === 'text' || s.type === 'date') && (v === null || v === undefined || v === '')) return s.type === 'date' ? 'Yok' : 'Boş';
  if (v === null || v === undefined) return s.type === 'campaign' ? 'Kampanya yok' : s.type === 'version' ? 'Yok' : 'Varsayılan';
  if (s.type === 'set') return v.length ? v.map((x) => s.bounds.labels?.[x] ?? x).join(', ') : 'Hiçbiri';
  if (s.type === 'campaign') return `%${v.percent} ek jeton · ${v.label} · ${dateTimeTr(v.startsAt)} → ${dateTimeTr(v.endsAt)}`;
  if (s.type === 'packs') return `${s.bounds.packs.length} paket`;
  if (s.type === 'tiers') return `${v.on ? 'Açık' : 'Kapalı'} · ${v.tiers?.length ?? 0} barem`;
  if (isSwitch(s)) return v ? 'Açık' : 'Kapalı';
  if (s.type === 'date') return String(v).split('-').reverse().join('.');
  if (s.type === 'int' || s.type === 'number') {
    if (names && /^family_perm_/.test(s.key)) return itemsOf(names)[Number(v) - 1] ?? num(v);
    // A rate keeps its decimals only when it has any (1.000, not 1.000,00).
    const n = num(v, s.bounds?.decimals ?? 0).replace(/,0+$/, '');
    return !unit || unit === 'rütbe' ? n : unit === '%' ? `%${n}` : unit.startsWith('.') ? `${n}${unit}` : `${n} ${unit}`;
  }
  return String(v);
}

const local = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const whole = (x) => Number(String(x).replace(/[^\d]/g, '') || 0);
/** What the window holds for one setting while it is being typed. */
export function draftOf(s) {
  const v = s.value ?? s.effective;
  if (s.type === 'set') return v ?? [];
  if (s.type === 'campaign') return v ? { ...v, startsAt: local(v.startsAt), endsAt: local(v.endsAt) } : { percent: s.bounds.percent.min, startsAt: '', endsAt: '', label: '' };
  if (s.type === 'packs') return packRows(s, v).map((p) => ({ ...p, extra: String(p.extra), first: String(p.first) }));
  if (s.type === 'tiers') return { on: v?.on !== false, tiers: (v?.tiers ?? []).map((t) => ({ from: num(t.from), bonus: num(t.bonus) })) };
  if (s.type === 'int' && !isSwitch(s)) return v === null || v === undefined ? '' : num(v);
  if (s.type === 'number') return v === null || v === undefined ? '' : String(v).replace('.', ',');
  return v ?? '';
}
/** What is saved of it. Whole numbers may be typed with thousands dots (25.000); a rate with a decimal comma (42,50). */
export function valueOf(s, v) {
  if (s.type === 'int') return Number(String(v).replace(/[^\d-]/g, ''));
  if (s.type === 'number') return Number(String(v).replace(/\s/g, '').replace(',', '.'));
  if (s.type === 'campaign') return { percent: Number(v.percent), startsAt: v.startsAt ? new Date(v.startsAt).toISOString() : '', endsAt: v.endsAt ? new Date(v.endsAt).toISOString() : '', label: v.label };
  // Empty text is a value of its own (no notice; Yönetim back in the app); "Varsayılana dön" is the default.
  if (s.type === 'text' || s.type === 'date') return String(v).trim();
  if (s.type === 'version') return String(v).trim() || null;
  if (s.type === 'tiers') return { on: v.on, tiers: v.tiers.map((t) => ({ from: whole(t.from), bonus: whole(t.bonus) })) };
  if (s.type === 'packs') return Object.fromEntries(v.map((p, i) => [p.id, { extra: whole(p.extra), first: whole(p.first) === (s.bounds.packs.find((x) => x.id === p.id)?.firstBonus ?? 0) ? null : whole(p.first), order: i + 1 }]));
  return v;
}
/** Every setting of the criterion that was typed over, as { key: value }; null is back to the app's default. */
export function changesOf(sets, draft, start, reset) {
  const out = {};
  for (const s of sets) {
    if (reset.has(s.key)) {
      if (s.value !== null) out[s.key] = null;
    } else if (JSON.stringify(draft[s.key]) !== JSON.stringify(start[s.key])) out[s.key] = valueOf(s, draft[s.key]);
  }
  return out;
}

/** The app's own words about each setting, closed until asked for. */
const Help = ({ sets }) => html`<details class="how"><summary>Nasıl çalışır?</summary>${sets.filter((s) => s.help).map((s) => html`<p><strong>${s.label}:</strong> ${s.help}</p>`)}</details>`;
const rangeOf = (s) => {
  const b = s.bounds ?? {};
  if ((s.type !== 'int' && s.type !== 'number') || isSwitch(s) || b.min === undefined || /^family_perm_/.test(s.key)) return '';
  return `${num(b.min, b.decimals ?? 0).replace(/,0+$/, '')} – ${num(b.max, b.decimals ?? 0).replace(/,0+$/, '')} arası${b.step > 1 ? `, ${num(b.step, b.decimals ?? 0)}'er` : ''}`;
};

export function CriterionEditor({ c, by, names, onClose, onSave }) {
  const sets = keysOf(c).map((k) => by.get(k)).filter(Boolean);
  const [start] = useState(() => Object.fromEntries(sets.map((s) => [s.key, draftOf(s)])));
  const [draft, setDraft] = useState(start);
  const [reset, setReset] = useState(() => new Set());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, x) => {
    setDraft((d) => ({ ...d, [k]: x }));
    setReset((r) => new Set([...r].filter((y) => y !== k)));
  };
  const toDefault = (k) => setReset((r) => (r.has(k) ? new Set([...r].filter((y) => y !== k)) : new Set([...r, k])));
  const changes = changesOf(sets, draft, start, reset);
  const count = Object.keys(changes).length;
  const save = async () => {
    if (!count) return showError(new Error('Hiçbir değer değişmedi'));
    if (reason.trim().length < 3) return showError(new Error('Neden yazın (en az 3 harf)'));
    setBusy(true);
    await onSave(changes, reason.trim());
    setBusy(false);
  };
  const field = (key, label, unit) => {
    const s = by.get(key);
    return s && html`<${SettingField} key=${key} s=${s} label=${label} unit=${unit} names=${names} v=${draft[key]} set=${(x) => set(key, x)} reset=${reset.has(key)} toDefault=${() => toDefault(key)} />`;
  };
  const own = sets.filter((s) => s.value !== null);
  return html`<${Modal} title=${c.name} wide=${c.kind !== 'crit' || sets.some((s) => ['packs', 'tiers'].includes(s.type))} onClose=${onClose}>
    ${c.on && field(c.on, 'Durum', '')}
    ${c.kind === 'crit' && html`
      ${c.main && field(c.main.key, c.main.label || c.name, c.main.unit)}
      ${c.rows.length > 0 && html`${c.main && html`<h3 class="sub-h">Etkileyenler</h3>`}<div class="sfields">${c.rows.map((r) => field(r.key, r.label, r.unit))}</div>`}`}
    ${c.kind === 'grid' && html`<div class="table-wrap"><table class="dense edit"><thead><tr><th></th>${c.columns.map((x) => html`<th>${x.label}${x.unit && x.unit !== 'rütbe' ? ` (${x.unit})` : ''}</th>`)}</tr></thead><tbody>
      ${c.rows.filter((r) => r.keys.some((k) => by.get(k))).map((r) => html`<tr key=${r.label}><td class="wrap-cell">${r.label}</td>${r.keys.map((k) => html`<td>${by.get(k) && html`<${SettingInput} s=${by.get(k)} label=${r.label} names=${names} v=${draft[k]} set=${(x) => set(k, x)} />`}</td>`)}</tr>`)}
    </tbody></table></div>`}
    ${c.kind === 'list' && html`<${ListEditor} c=${c} by=${by} set=${set} />`}
    <${Help} sets=${sets} />
    ${c.kind !== 'crit' && own.length > 0 && html`<label class="field inline" style="margin-top:8px"><span>Hepsini uygulamanın varsayılanına döndür</span><input type="checkbox" checked=${own.every((s) => reset.has(s.key))} onChange=${(e) => setReset(e.target.checked ? new Set(own.map((s) => s.key)) : new Set())} /></label>`}
    <label class="field" style="margin-top:14px"><span>Neden değiştiriyorsunuz? *</span><input value=${reason} maxlength="300" placeholder="Kayda ve bildirime yazılır" onInput=${(e) => setReason(e.target.value)} /></label>
    <div class="row end gap wrap" style="margin-top:12px">
      ${count > 0 && html`<span class="muted">${count} değer değişecek</span>`}
      <${Button} onClick=${onClose}>Vazgeç</${Button}>
      <${Button} kind="primary" disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : 'Önizle ve kaydet'}</${Button}>
    </div>
  </${Modal}>`;
}

function SettingField({ s, label, unit, names, v, set, reset, toDefault }) {
  const range = rangeOf(s);
  const special = ['packs', 'tiers', 'campaign', 'set'].includes(s.type) || s.type === 'text';
  return html`<div class=${`sfield ${special ? 'wide' : ''}`}>
    <div class="sfield-l"><strong>${label}</strong>${s.value !== null && html`<button type="button" class="btn link" onClick=${toDefault}>${reset ? 'Vazgeç' : 'Varsayılana dön'}</button>`}</div>
    ${reset
      ? html`<p class="muted">Kaydedince uygulamanın varsayılanı: <strong>${shown(s, s.default, unit, names)}</strong></p>`
      : html`<div class="row gap"><${SettingInput} s=${s} label=${label} names=${names} v=${v} set=${set} />${unit && !isSwitch(s) && !special && unit !== 'rütbe' && html`<span class="muted">${unit.replace(/^\. /, '. ')}</span>`}</div>`}
    ${range && !reset && html`<small class="muted">${range}</small>`}
  </div>`;
}

function SettingInput({ s, label, names, v, set }) {
  const b = s.bounds ?? {};
  if (isSwitch(s)) return html`<select aria-label=${label} value=${String(v)} onChange=${(e) => set(Number(e.target.value))}><option value="1">Açık</option><option value="0">Kapalı</option></select>`;
  if (names && /^family_perm_/.test(s.key)) return html`<select aria-label=${label} value=${String(whole(v))} onChange=${(e) => set(e.target.value)}>${itemsOf(names).map((n, i) => i + 1 >= b.min && i + 1 <= b.max && html`<option value=${String(i + 1)}>${n}</option>`)}</select>`;
  if (s.type === 'set') return html`<div class="checks">${b.options.map((o) => html`<label><input type="checkbox" checked=${v.includes(o)} onChange=${(e) => set(e.target.checked ? [...v, o] : v.filter((x) => x !== o))} /> ${b.labels?.[o] ?? o}</label>`)}</div>`;
  if (s.type === 'campaign')
    return html`<div class="form" style="width:100%"><div class="grid2">
      <label class="field"><span>Ek jeton yüzdesi</span><input type="number" min=${b.percent.min} max=${b.percent.max} step=${b.percent.step} value=${v.percent} onInput=${(e) => set({ ...v, percent: e.target.value })} /></label>
      <label class="field"><span>Adı (pakette görünür)</span><input value=${v.label} maxlength=${b.label.max} onInput=${(e) => set({ ...v, label: e.target.value })} /></label>
      <label class="field"><span>Başlangıç</span><input type="datetime-local" value=${v.startsAt} onInput=${(e) => set({ ...v, startsAt: e.target.value })} /></label>
      <label class="field"><span>Bitiş</span><input type="datetime-local" value=${v.endsAt} onInput=${(e) => set({ ...v, endsAt: e.target.value })} /></label>
    </div></div>`;
  if (s.type === 'packs') return html`<${PacksInput} v=${v} set=${set} />`;
  if (s.type === 'tiers') return html`<${TiersInput} b=${b} v=${v} set=${set} />`;
  if (s.type === 'date') return html`<input type="date" aria-label=${label} value=${/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : ''} onInput=${(e) => set(e.target.value)} />`;
  if (s.type === 'text' && ((b.max ?? 0) > 60 || longText(v))) return html`<textarea aria-label=${label} rows="3" style="width:100%" maxlength=${b.max} value=${v ?? ''} onInput=${(e) => set(e.target.value)}></textarea>`;
  return html`<input aria-label=${label} style=${s.type === 'text' ? 'width:100%' : 'width:120px'} value=${v ?? ''} inputmode=${s.type === 'int' || s.type === 'number' ? 'decimal' : 'text'} onInput=${(e) => set(e.target.value)} />`;
}

function PacksInput({ v, set }) {
  const move = (i, d) => {
    const n = [...v];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    set(n);
  };
  const put = (i, k, x) => set(v.map((p, j) => (j === i ? { ...p, [k]: x } : p)));
  return html`<div style="width:100%;min-width:0"><div class="table-wrap"><table class="dense edit"><thead><tr><th>Sıra</th><th>Paket</th><th>Ek jeton (her alımda)</th><th>İlk alım hediyesi</th><th class="r">Bir alımda toplam</th></tr></thead><tbody>
    ${v.map((p, i) => html`<tr key=${p.id}>
      <td>${i + 1}. <button type="button" class="btn ghost" disabled=${i === 0} onClick=${() => move(i, -1)} aria-label="Yukarı">↑</button><button type="button" class="btn ghost" disabled=${i === v.length - 1} onClick=${() => move(i, 1)} aria-label="Aşağı">↓</button></td>
      <td><strong>${num(p.coins)} jeton</strong><br /><small class="muted">${num(p.tl, 2)} TL</small></td>
      <td><input inputmode="numeric" aria-label="Ek jeton" value=${p.extra} onInput=${(e) => put(i, 'extra', e.target.value)} /></td>
      <td><input inputmode="numeric" aria-label="İlk alım hediyesi" value=${p.first} onInput=${(e) => put(i, 'first', e.target.value)} /></td>
      <td class="r num">${num(p.coins + whole(p.extra))}${whole(p.first) ? html`<br /><small class="muted">ilk alımda +${num(whole(p.first))}</small>` : ''}</td>
    </tr>`)}
  </tbody></table></div>
  <ul class="rules"><li>Paketin kendi jetonu ve fiyatı Google Play’den gelir, burada değişmez.</li><li>Ek jeton ve ilk alım hediyesi en çok paketin kendi jetonu kadar olabilir.</li></ul></div>`;
}

function TiersInput({ b, v, set }) {
  const tiers = v.tiers;
  const put = (i, k, x) => set({ ...v, tiers: tiers.map((t, j) => (j === i ? { ...t, [k]: x } : t)) });
  return html`<div style="width:100%;min-width:0">
    <label class="field inline" style="margin-bottom:8px"><span>Bonus açık</span><input type="checkbox" checked=${v.on} onChange=${(e) => set({ ...v, on: e.target.checked })} /></label>
    <div class="table-wrap"><table class="dense edit"><thead><tr><th>#</th><th>Haftalık kazanç, en az (elmas)</th><th>Bonus (elmas)</th><th>Aralık</th><th></th></tr></thead><tbody>
      ${tiers.map((t, i) => html`<tr key=${i}>
        <td>${i + 1}</td>
        <td><input inputmode="numeric" aria-label="Kazanç" value=${t.from} onInput=${(e) => put(i, 'from', e.target.value)} /></td>
        <td><input inputmode="numeric" aria-label="Bonus" value=${t.bonus} onInput=${(e) => put(i, 'bonus', e.target.value)} /></td>
        <td class="muted">${num(whole(t.from))}${i + 1 < tiers.length ? ` – ${num(Math.max(0, whole(tiers[i + 1].from) - 1))}` : ' ve üstü'}</td>
        <td><button type="button" class="btn link" disabled=${tiers.length <= 1} onClick=${() => set({ ...v, tiers: tiers.filter((_, j) => j !== i) })}>Sil</button></td>
      </tr>`)}
    </tbody></table></div>
    <div class="row gap" style="margin:8px 0"><${Button} disabled=${tiers.length >= (b.maxTiers ?? 30)} onClick=${() => set({ ...v, tiers: [...tiers, { from: '', bonus: '' }] })}>Barem ekle</${Button}></div>
    <ul class="rules">${b.min ? html`<li>İlk barem en az ${num(b.min)} elmas olmalı; daha düşüğü kaydedilemez.</li>` : ''}<li>Baremler küçükten büyüğe gider; bonus bir öncekinden az olamaz.</li><li>Değişiklik bu haftaya da uygulanır.</li><li>Kapalıyken biten hafta ödenmez; Haftalık bonus sayfasından sonradan ödenebilir.</li></ul>
  </div>`;
}

/** Lists of the criterion side by side: one line per item, added, taken out and moved together. */
function ListEditor({ c, by, set }) {
  const [cols] = useState(() => c.columns.filter((x) => by.get(x.key)).map((x) => {
    const was = by.get(x.key).value ?? by.get(x.key).effective;
    const items = itemsOf(was);
    return { ...x, was, items, numeric: items.length > 0 && items.every((t) => /^\d+$/.test(t)) };
  }));
  const [rows, setRows] = useState(() => Array.from({ length: Math.max(...cols.map((x) => x.items.length), 1) }, (_, i) => cols.map((x) => (x.numeric && x.items[i] ? num(x.items[i]) : (x.items[i] ?? '')))));
  const write = (next) => {
    setRows(next);
    // A number may be typed with thousands dots; a list keeps plain numbers.
    cols.forEach((x, j) => set(x.key, joined(next.map((r) => (x.numeric ? r[j].replace(/[.\s]/g, '') : r[j])), x.was)));
  };
  const move = (i, d) => {
    const n = [...rows];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    write(n);
  };
  return html`<div class="table-wrap"><table class="dense edit"><thead><tr><th>#</th>${cols.map((x) => html`<th>${x.label}</th>`)}<th></th></tr></thead><tbody>
    ${rows.map((r, i) => html`<tr key=${i}><td>${i + 1}</td>${r.map((t, j) => html`<td><input aria-label=${`${cols[j].label} ${i + 1}`} inputmode=${cols[j].numeric ? 'numeric' : 'text'} style=${cols[j].numeric ? 'width:120px' : 'width:100%;min-width:160px'} value=${t} onInput=${(e) => write(rows.map((x, k) => (k === i ? x.map((y, l) => (l === j ? e.target.value : y)) : x)))} /></td>`)}
      <td><button type="button" class="btn ghost" disabled=${i === 0} aria-label="Yukarı" onClick=${() => move(i, -1)}>↑</button><button type="button" class="btn ghost" disabled=${i === rows.length - 1} aria-label="Aşağı" onClick=${() => move(i, 1)}>↓</button><button type="button" class="btn link" disabled=${rows.length <= 1} onClick=${() => write(rows.filter((_, k) => k !== i))}>Sil</button></td></tr>`)}
  </tbody></table></div>
  <div class="row gap" style="margin:8px 0"><${Button} onClick=${() => write([...rows, cols.map(() => '')])}>Satır ekle</${Button}></div>`;
}
