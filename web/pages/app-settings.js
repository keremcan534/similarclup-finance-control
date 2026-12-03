// The app's live settings, laid out by web/settings-tree.js: a page per section (#/ayar/<section>), each main criterion
// a card with its switch and main value in its head and what affects it under it; tables and lists as tables. One
// "Düzenle" per criterion: every value of it in one window, one reason, one save. Bütün ayarlar (#/app-settings)
// searches them all, Ayar geçmişi (#/app-settings-gecmis) takes a change back.
//
// A save is the app's own: a preview first (dryRun), a big change asks again, the reason is kept with it, and every
// save names the version it was made on (baseV).
import { Button, Card, Loading, Page, Table, dateTimeTr, html, num, post, searchable, showError, toast, useApi, useApp, usePrompt, useState } from '../lib.js';
import { OLD_PAGES, PLACE, isSwitch, itemsOf, keysOf, keysOfSection, sectionOf, unplaced } from '../settings-tree.js';
import { TOPICS, WHERE } from '../topics.js';
import { CriterionEditor, SWITCH_KEYS, longText, packRows, shown } from '../setting-editor.js';

/** A saved value in the history: null is the default. */
function saved(v, key) {
  if (v === null || v === undefined) return 'varsayılan';
  if (v === '') return 'boş';
  const at = PLACE.get(key);
  if (at && (at.crit.on === key || SWITCH_KEYS.has(key)) && (v === 0 || v === 1)) return v ? 'Açık' : 'Kapalı';
  if (typeof v === 'number') {
    const n = num(v, Number.isInteger(v) ? 0 : 2);
    return !at?.unit || at.unit === 'rütbe' ? n : at.unit === '%' ? `%${n}` : at.unit.startsWith('.') ? `${n}${at.unit}` : `${n} ${at.unit}`;
  }
  if (Array.isArray(v)) return v.length ? v.join(', ') : 'hiçbiri';
  if (typeof v === 'object' && Array.isArray(v.tiers)) return `${v.on ? 'açık' : 'kapalı'}, ${v.tiers.length} barem`;
  if (typeof v === 'object') return v.percent !== undefined ? `%${v.percent} · ${v.label}` : 'jeton paketleri ayarı';
  return String(v).length > 120 ? `${String(v).slice(0, 120)}…` : String(v);
}
/** The topic, section and criterion a setting is under, in words. */
const pathOf = (key) => {
  const at = PLACE.get(key);
  if (!at) return 'Yerleştirilecek';
  const w = WHERE.get(`ayar/${at.section.key}`);
  return [w?.topic.name, at.section.name, at.crit.name].filter(Boolean).join(' › ');
};

/** A preview, the owner's yes, the save (a big change needs a second yes). */
function useSave(data, after = () => {}) {
  return async (path, body) => {
    try {
      const pre = await post(path, { ...body, dryRun: true });
      const lines = pre.preview.map((p) => `• ${p.label}: ${p.impact}`).join('\n');
      if (!confirm(`${pre.needsConfirm ? 'DİKKAT: büyük değişiklik.\n\n' : ''}${lines}\n\nKaydedilsin mi?`)) return false;
      await post(path, { ...body, confirm: pre.needsConfirm });
      toast('Kaydedildi; uygulama birkaç saniyede yeni değeri kullanır');
      data.reload();
      after();
      return true;
    } catch (e) {
      if (e.status === 409) data.reload();
      showError(e);
      return false;
    }
  };
}

// ---- A section's page -----------------------------------------------------------------------------------
export const Switch = ({ on }) => html`<span class=${`switch ${on ? 'on' : ''}`}><i></i>${on ? 'Açık' : 'Kapalı'}</span>`;
const lastChange = (list) => list.filter((s) => s?.changedAt).sort((a, b) => String(b.changedAt).localeCompare(String(a.changedAt)))[0];
const changedText = (s) => `${dateTimeTr(s.changedAt)}${s.changedBy?.name ? ` · ${s.changedBy.name}` : ''}${s.reason ? ` · ${s.reason}` : ''}`;

function Value({ s, unit, names, strong = false }) {
  if (!s) return html`<span class="muted">—</span>`;
  return html`<span class=${strong ? 'crit-v num' : 'num'}>${isSwitch(s) ? html`<${Switch} on=${!!s.effective} />` : shown(s, s.effective, unit, names)}${s.invalid ? html` <span class="badge bad">kayıt geçersiz, varsayılan kullanılıyor</span>` : ''}</span>`;
}

/** Baremler: from how much to how much a week, and the bonus of it. */
export function TierTable({ v, perUsd = 0 }) {
  const rows = v?.tiers ?? [];
  const list = rows[0]?.from > 1 ? [{ from: 0, bonus: 0 }, ...rows] : rows;
  return html`<${Table} dense empty="Barem yok" columns=${[
    { key: 'from', label: 'Haftalık kazanç (elmas)', render: (t) => `${num(t.from)}${t.to !== null ? ` – ${num(t.to)}` : ' ve üstü'}` },
    { key: 'bonus', label: 'Bonus (elmas)', align: 'right', render: (t) => (t.bonus ? html`<strong>${num(t.bonus)}</strong>` : html`<span class="muted">yok</span>`) },
    ...(perUsd ? [{ key: 'usd', label: 'Bonus ($)', align: 'right', render: (t) => (t.bonus ? `$${num(t.bonus / perUsd)}` : '') }] : []),
  ]} rows=${list.map((t, i) => ({ ...t, to: list[i + 1] ? list[i + 1].from - 1 : null }))} />`;
}
const PackTable = ({ s }) => html`<${Table} dense columns=${[
  { key: 'n', label: 'Sıra', render: (p) => `${p.n}.` },
  { key: 'coins', label: 'Paket', render: (p) => html`<strong>${num(p.coins)} jeton</strong>` },
  { key: 'tl', label: 'Fiyat', align: 'right', render: (p) => `${num(p.tl, 2)} TL` },
  { key: 'extra', label: 'Ek jeton', align: 'right', render: (p) => (p.extra ? `+${num(p.extra)}` : '—') },
  { key: 'first', label: 'İlk alım hediyesi', align: 'right', render: (p) => (p.first ? `+${num(p.first)}` : '—') },
]} rows=${packRows(s, s.effective).map((p, i) => ({ ...p, n: i + 1 }))} />`;
const CampaignLines = ({ v }) => html`<dl class="factors"><div><dt>Ek jeton</dt><dd>%${v.percent}</dd></div><div><dt>Adı</dt><dd>${v.label}</dd></div><div><dt>Başlangıç</dt><dd>${dateTimeTr(v.startsAt)}</dd></div><div><dt>Bitiş</dt><dd>${dateTimeTr(v.endsAt)}</dd></div></dl>`;

function ListTable({ c, by }) {
  const cols = c.columns.map((x) => ({ ...x, items: itemsOf(by.get(x.key)?.effective) }));
  const n = Math.max(...cols.map((x) => x.items.length), 0);
  const number = (t) => /^\d+$/.test(t ?? '');
  return html`<div class="table-wrap"><table class="dense"><thead><tr><th>#</th>${cols.map((x) => html`<th class=${x.items.every(number) ? 'r' : ''}>${x.label}</th>`)}</tr></thead><tbody>
    ${Array.from({ length: n }, (_, i) => html`<tr key=${i}><td class="muted">${c.rowName === '#' ? i + 1 : c.rowName === 'Lv.' ? `Lv.${i + 1}` : `${i + 1}. ${c.rowName.toLocaleLowerCase('tr')}`}</td>${cols.map((x) => html`<td class=${number(x.items[i]) ? 'r num' : 'wrap-cell'}>${number(x.items[i]) ? num(x.items[i]) : (x.items[i] ?? '—')}</td>`)}</tr>`)}
  </tbody></table></div>`;
}

/** One criterion: its name, switch and main value; its factors under it; one Düzenle. */
function Criterion({ c, by, names, editable, onEdit, lit }) {
  const sets = keysOf(c).map((k) => by.get(k)).filter(Boolean);
  if (!sets.length) return '';
  const on = c.on ? by.get(c.on) : null;
  const main = c.main ? by.get(c.main.key) : null;
  const last = lastChange(sets);
  const text = main && longText(main.effective);
  const wide = c.kind === 'list' || ['tiers', 'packs'].includes(main?.type) || text || (c.kind === 'grid' && c.columns.length > 1);
  const inHead = main && !text && !['tiers', 'packs', 'campaign', 'set'].includes(main.type);
  return html`<section class=${`card crit ${wide ? 'wide' : ''} ${on && !on.effective ? 'off' : ''} ${lit ? 'lit' : ''}`}>
    <header class="crit-h">
      <h3>${c.name}</h3>
      <div class="row gap">${on && html`<${Switch} on=${!!on.effective} />`}${main?.type === 'tiers' && html`<${Switch} on=${!!main.effective?.on} />`}${editable && html`<${Button} aria-label=${`${c.name}: düzenle`} onClick=${() => onEdit(c)}>Düzenle</${Button}>`}</div>
    </header>
    ${inHead && html`<div class="crit-main"><span class="muted">${c.main.label}</span><${Value} s=${main} unit=${c.main.unit} names=${names} strong /></div>`}
    ${main?.type === 'set' && html`<div class="crit-main">${main.effective?.length ? html`<span class="muted">${c.main.label}</span><span>${main.effective.map((x) => html`<span class="badge warn">${main.bounds.labels?.[x] ?? x}</span> `)}</span>` : html`<span class="muted">Yok, hepsi açık</span>`}</div>`}
    ${text && html`<p class="crit-text">${main.effective}</p>`}
    ${main?.type === 'tiers' && html`<${TierTable} v=${main.effective} />`}
    ${main?.type === 'packs' && html`<${PackTable} s=${main} />`}
    ${main?.type === 'campaign' && (main.effective ? html`<${CampaignLines} v=${main.effective} />` : html`<div class="crit-main"><span class="muted">Kampanya yok</span></div>`)}
    ${c.kind === 'crit' && c.rows.some((r) => by.get(r.key)) && html`<dl class="factors">${c.rows.filter((r) => by.get(r.key)).map((r) => {
      const s = by.get(r.key);
      return html`<div class=${longText(s.effective) ? 'long' : ''} key=${r.key}><dt>${r.label}</dt><dd><${Value} s=${s} unit=${r.unit} names=${names} /></dd></div>`;
    })}</dl>`}
    ${c.kind === 'grid' && html`<div class="table-wrap"><table class="dense"><thead><tr><th></th>${c.columns.map((x) => html`<th class="r">${x.label}${x.unit && !['rütbe', ''].includes(x.unit) ? ` (${x.unit})` : ''}</th>`)}</tr></thead><tbody>
      ${c.rows.filter((r) => r.keys.some((k) => by.get(k))).map((r) => html`<tr key=${r.label}><td class="wrap-cell">${r.label}</td>${r.keys.map((k) => html`<td class="r num"><${Value} s=${by.get(k)} unit="" names=${names} /></td>`)}</tr>`)}
    </tbody></table></div>`}
    ${c.kind === 'list' && html`<${ListTable} c=${c} by=${by} />`}
    ${last && html`<small class="muted crit-last">Son değişiklik: ${changedText(last)}</small>`}
  </section>`;
}

/** A few words on top of a section whose criteria add up. */
const RULES = {
  siralama: ['Altı ana kriterin puanı toplanır.', 'Bir kriterin altındaki değerler yalnız o kriterin puanını etkiler.', 'Kapalı kriter puan vermez.'],
  'aile-gelisim': ['Üyelerin katkı puanı ailenin deneyimini ve kendi seviyelerini büyütür.', 'Her kaynağın bir seferlik puanı ve günlük sınırı vardır.'],
  'iliski-yarisma': ['Altı ağırlık toplanır; çiftler bu puana göre sıralanır.'],
};

export function AppSettingsSection({ section: key, query }) {
  const { can } = useApp();
  const data = useApi('/api/app/live-settings');
  const [edit, setEdit] = useState(null);
  const save = useSave(data);
  const s = sectionOf(key);
  const lit = query?.get?.('k') ?? null;
  if (!s) return html`<${Page} title="Ayar bulunamadı"><p class="muted">Bu ayar sayfası yok. <a href="#/app-settings">Bütün ayarlarda arayın</a>.</p></${Page}>`;
  return html`<${Page} title=${s.name} subtitle=${s.about}>
    <${Loading} state=${data}>${(d) => {
      const by = new Map(d.settings.map((x) => [x.key, x]));
      const names = by.get('family_rank_names')?.effective ?? null;
      const editable = can('app.settings') && !d.safeMode;
      return html`
        ${d.safeMode && html`<p class="note bad">Uygulama sunucusu güvenli modda: kayıtlı ayarlar kullanılmıyor, değişiklik kaydedilemez.</p>`}
        ${RULES[key] && html`<ul class="rules">${RULES[key].map((x) => html`<li>${x}</li>`)}</ul>`}
        ${s.parts.map((p) => html`<div class="part" key=${p.title}>
          ${p.title && html`<h2 class="part-h">${p.title}</h2>`}
          <div class="crits">${p.criteria.map((c) => html`<${Criterion} key=${c.name} c=${c} by=${by} names=${names} editable=${editable} onEdit=${setEdit} lit=${!!lit && keysOf(c).includes(lit)} />`)}</div>
        </div>`)}
        ${edit && html`<${CriterionEditor} c=${edit} by=${by} names=${names} onClose=${() => setEdit(null)} onSave=${async (changes, reason) => (await save('/api/app/live-settings', { changes, reason, baseV: d.v })) && setEdit(null)} />`}`;
    }}</${Loading}>
    <p class="muted">Kaydetmeden önce ne değişeceği gösterilir. Geri almak için: <a href="#/app-settings-gecmis">Ayar geçmişi</a></p>
  </${Page}>`;
}

// ---- Bütün ayarlar, geçmiş, eski adresler ---------------------------------------------------------------
function Found({ list, d, onEdit, editable }) {
  const names = d.settings.find((x) => x.key === 'family_rank_names')?.effective;
  return html`<${Table} dense empty="Eşleşen ayar yok" columns=${[
    { key: 'label', label: 'Ayar', render: (s) => {
      const at = PLACE.get(s.key);
      return html`<div class="wrap-cell">${at ? html`<a href=${`#/ayar/${at.section.key}?k=${s.key}`}><strong>${at.crit.name}${at.label && at.label !== at.crit.name ? `: ${at.label}` : ''}</strong></a>` : html`<strong>${s.label}</strong>`}<br /><small class="muted">${pathOf(s.key)}</small></div>`;
    } },
    { key: 'v', label: 'Şu an', render: (s) => html`<div class="wrap-cell" style="max-width:360px">${shown(s, s.effective, PLACE.get(s.key)?.unit, names)}</div>` },
    { key: 'a', label: '', align: 'right', render: (s) => editable && html`<${Button} onClick=${() => onEdit(s)}>Düzenle</${Button}>` },
  ]} rows=${list} />`;
}

/** `section` 'gecmis': the history; none: every setting, searched. */
export function AppSettings({ section = null }) {
  const { can } = useApp();
  const data = useApi('/api/app/live-settings');
  const history = useApi(section === 'gecmis' ? '/api/app/live-settings/history?limit=30' : null);
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  const [ask, prompt] = usePrompt();
  const save = useSave(data, () => history.reload());
  const rollback = async (b) => {
    const v = await ask('Bu değişikliği geri al', { text: 'Her ayar bu değişiklikten hemen önceki değerine döner (önce gösterilir).', label: 'Neden', ok: 'Önizle' });
    if (v) save('/api/app/live-settings/rollback', { batch: b.batch, reason: v.reason, baseV: data.data.v });
  };
  if (section === 'gecmis')
    return html`<${Page} title="Ayar geçmişi" subtitle="Son 30 değişiklik. “Geri al” önce ne olacağını gösterir.">
      ${prompt}
      <${Loading} state=${history}>${(h) => html`<${Table} empty="Henüz değişiklik yok" columns=${[
        { key: 'at', label: 'Zaman', render: (b) => html`${dateTimeTr(b.at)}<br /><small class="muted">${b.by?.name ?? ''}</small>` },
        { key: 'changes', label: 'Ne değişti', render: (b) => html`<div class="wrap-cell">${b.changes.map((c) => {
          const at = PLACE.get(c.key);
          return html`<div><strong>${at ? `${at.crit.name}${at.label && at.label !== at.crit.name ? `: ${at.label}` : ''}` : c.label}</strong><br />${saved(c.before, c.key)} → ${saved(c.after, c.key)}</div>`;
        })}</div>` },
        { key: 'reason', label: 'Neden', render: (b) => html`<div class="wrap-cell">${b.reason}${b.rollbackOf ? html` <span class="badge">geri alma</span>` : ''}</div>` },
        { key: 'a', label: '', render: (b) => can('app.settings') && html`<${Button} disabled=${!data.data} onClick=${() => rollback(b)}>Geri al</${Button}>` },
      ]} rows=${h.batches} />`}</${Loading}>
    </${Page}>`;
  const words = searchable(q).split(/\s+/).filter(Boolean);
  const hit = (s) => words.every((w) => searchable(`${s.label} ${s.help} ${s.group} ${pathOf(s.key)} ${PLACE.get(s.key)?.label ?? ''}`).includes(w));
  return html`<${Page} title="Bütün ayarlar" subtitle="Uygulamanın bütün ayarlarında arayın ya da bir konuyu açın.">
    <${Loading} state=${data}>${(d) => {
      const editable = can('app.settings') && !d.safeMode;
      const lost = unplaced(d.settings);
      const by = new Map(d.settings.map((x) => [x.key, x]));
      return html`
        ${d.safeMode && html`<p class="note bad">Uygulama sunucusu güvenli modda: kayıtlı ayarlar kullanılmıyor, değişiklik kaydedilemez.</p>`}
        <input type="search" class="big-search" placeholder="Ayarlarda ara: ör. kur, bonus, mikrofon" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Ayarlarda ara" />
        ${words.length
          ? html`<${Found} list=${d.settings.filter(hit)} d=${d} editable=${editable} onEdit=${setEdit} />`
          : html`
            ${lost.length > 0 && html`<${Card} title="Yerleştirilecek"><p class="muted">Uygulamaya yeni eklenmiş, henüz bir konuya yerleşmemiş ayarlar.</p><${Found} list=${lost} d=${d} editable=${editable} onEdit=${setEdit} /></${Card}>`}
            ${TOPICS.map((t) => [t, t.groups.flatMap((g) => g.items).filter((x) => x.section)]).filter(([, xs]) => xs.length).map(([t, xs]) => html`<div class="part" key=${t.key}><h2 class="part-h">${t.icon} ${t.name}</h2><div class="tiles">${xs.map((x) => html`<a class="tile" href=${`#/${x.route}`}><strong>${x.name}</strong><small>${x.about}</small><span class="tile-n">${num(keysOfSection(sectionOf(x.section)).filter((k) => by.has(k)).length)} ayar</span></a>`)}</div></div>`)}`}
        ${edit && html`<${CriterionEditor} key=${edit.key} c=${PLACE.get(edit.key)?.crit ?? { kind: 'crit', name: edit.label, on: null, main: { key: edit.key, label: edit.label, unit: '' }, rows: [] }} by=${by} names=${by.get('family_rank_names')?.effective} onClose=${() => setEdit(null)} onSave=${async (changes, reason) => (await save('/api/app/live-settings', { changes, reason, baseV: d.v })) && setEdit(null)} />`}`;
    }}</${Loading}>
  </${Page}>`;
}

/** An old Canlı ayarlar page's address: the sections its settings went to. */
export function AppSettingsOld({ old }) {
  return html`<${Page} title="Ayarlar yeni yerinde" subtitle="Bu sayfanın ayarları konularına taşındı.">
    <div class="tiles">${(OLD_PAGES[old] ?? []).map((k) => WHERE.get(`ayar/${k}`)).map(({ topic, item }) => html`<a class="tile" href=${`#/${item.route}`}><strong>${item.name}</strong><small>${topic.name} › ${item.about}</small></a>`)}</div>
  </${Page}>`;
}
