// Rütbe ayrıcalıkları (the owners' Rütbe Sistemi Şartnamesi v1.0, Faz 1; cix docs/RUTBE_MOTORU.md): the app's central
// Rütbe privilege engine (cix server/api/rank-privileges-admin.mjs). Three tabs: the matrix (which tier gets which
// right, its quota and settings; how far each right is built is the code's, not editable here), one person's Rütbe
// (membership, terms, usage, suspending their rights), and the matrix's saved versions. Tier names, prices and days
// stay on Seviyeler ve VIP › Rütbe; so do the three rights already given there (rozet, çerçeve, giriş).
import { Button, Card, ID_HINT, Loading, Modal, Page, Table, Tabs, act, dateTimeTr, get, html, num, personOf, post, useApi, useApp, usePrompt, useState } from '../lib.js';
import { changedKeys, quotaOf, quotaText, sameDoc, setEnabled, setParam, setTier, warningsOf } from '../rank-matrix.js';

const STATUS_KIND = { ready: 'ok', partial: 'info', soon: 'muted', needs_media: 'warn', needs_provider: 'warn', needs_family: 'warn' };
/** A person's state of a right, in the words the app shows (şartname §6). */
const STATE = {
  available: ['Kullanılabilir', 'ok'],
  off: ['Kişi kapattı', 'muted'],
  rank_required: ['Rütbe gerekli', 'muted'],
  expired: ['Rütbe süresi bitti', 'warn'],
  quota_exhausted: ['Hakkı doldu', 'warn'],
  suspended: ['Askıda', 'bad'],
  disabled: ['Kapatıldı', 'bad'],
  soon: ['Yakında', 'muted'],
};
const MEMBER = { active: ['Aktif', 'ok'], suspended: ['Askıda', 'bad'], expired: ['Süresi bitti', 'warn'], none: ['Rütbe yok', 'muted'] };
const SOURCE = { buy: 'Satın alma', admin: 'Yönetim verdi', bridge: 'Eski uygulama', migrate: 'Taşıma' };
const pill = ([label, kind]) => html`<span class=${`badge ${kind}`}>${label}</span>`;

export function AppRanks() {
  const { can, meta } = useApp();
  const [tab, setTab] = useState('matrix');
  if (!meta?.app_link) return html`<${Page} title="Rütbe ayrıcalıkları"><div class="empty">Uygulama bağlantısı ayarlı değil (FC_APP_URL, FC_APP_API_KEY).</div></${Page}>`;
  return html`<${Page}
    title="Rütbe ayrıcalıkları"
    subtitle="Her rütbe kademesinin hangi ayrıcalığı, hangi kotayla aldığı. Kontrolleri uygulamanın sunucusu yapar; bitmemiş bir ayrıcalık burada açık olsa da uygulamada Yakında kalır."
  >
    <${Tabs} tabs=${[['matrix', 'Ayrıcalık matrisi'], ['items', 'Kademe eşyaları'], ['person', 'Kişinin rütbesi'], ['versions', 'Sürümler']]} value=${tab} onChange=${setTab} />
    ${tab === 'matrix' && html`<${Matrix} edit=${can('app.ranks')} />`}
    ${tab === 'items' && html`<${Items} edit=${can('app.ranks')} />`}
    ${tab === 'person' && html`<${Person} edit=${can('app.ranks')} />`}
    ${tab === 'versions' && html`<${Versions} />`}
  </${Page}>`;
}

// --- The matrix ---------------------------------------------------------------------------------------------------
function Matrix({ edit }) {
  const data = useApi('/api/app/ranks/privileges');
  const [draft, setDraft] = useState(null);
  const [confirm, setConfirm] = useState(null);
  return html`<${Loading} state=${data}>${(d) => {
    const doc = draft?.rev === d.rev ? draft.doc : d.doc;
    const change = (next) => setDraft({ rev: d.rev, doc: next });
    const dirty = !sameDoc(doc, d.doc);
    const bad = d.definitions.some((def) => !def.linked && doc.privileges[def.key].tiers.some((t) => t.quota === undefined));
    const saved = async (r) => r && (setDraft(null), setConfirm(null), data.reload());
    const save = async (note) => saved(await act(() => post('/api/app/ranks/privileges/save', { doc, rev: d.rev, note: note || undefined }), 'Rütbe ayrıcalıkları kaydedildi'));
    const reset = async () => {
      if (!window.confirm('Matris şartnamenin başlangıç değerlerine dönsün mü? Yeni bir sürüm olarak kaydedilir.')) return;
      saved(await act(() => post('/api/app/ranks/privileges/reset', { rev: d.rev }), 'Başlangıç değerlerine dönüldü'));
    };
    return html`
      <${Card}
        title="Ayrıcalık matrisi"
        actions=${html`
          <small class="muted">Sürüm ${d.rev}${d.savedBy ? ` · ${d.savedBy.name} · ${dateTimeTr(d.savedAt)}` : ' · başlangıç değerleri'}</small>
          ${edit && d.edited && html`<${Button} onClick=${reset}>Başlangıç değerlerine dön</${Button}>`}
          ${edit && dirty && html`<${Button} onClick=${() => setDraft(null)}>Vazgeç</${Button}>`}
          ${edit && html`<${Button} kind="primary" disabled=${!dirty || bad} onClick=${() => setConfirm({ changed: changedKeys(d.definitions, d.doc, doc), warnings: warningsOf(d.definitions, doc) })}>Kaydet</${Button}>`}
        `}
      >
        <p class="muted" style="margin-top:0">
          Kutucuk: o kademede açık. Kota: emoji için açılan adet (boş: tümü), ziyaretçi geçmişi için gün, kapak ve arka plan için aynı anda kaç oda, çeviri için günlük ek hak. Üst kademe alttakinin haklarını içerir; kapatmak isterseniz kaydetmeden önce uyarılırsınız.
          "Durum" kodda yazılıdır: yeni bir ad eklemek ya da bir kutucuğu açmak bitmemiş bir özelliği çalıştırmaz. Ek jeton ücreti sahiplerin kararına kadar 0'dır.
          Rozet, profil çerçevesi ve giriş animasyonu Seviyeler ve VIP › Rütbe'den ayarlanır.
        </p>
        <div style="overflow-x:auto">
          <table class="table dense levels">
            <thead><tr>
              <th>Ayrıcalık</th><th>Durum</th>
              ${d.tiers.map((t) => html`<th class="num">${t.name}<br /><small class="muted">${num(t.holders)} kişi</small></th>`)}
              <th>Açık</th><th>Ayarlar</th>
            </tr></thead>
            <tbody>
              ${d.categories.map((c) => {
                const defs = d.definitions.filter((x) => x.category === c.key);
                return defs.length
                  ? html`<tr><th colspan=${d.tiers.length + 4} style="text-align:left">${c.name}</th></tr>
                      ${defs.map((def) => html`<${Row} def=${def} rule=${def.linked ? def.linked.rule : doc.privileges[def.key]} base=${d.doc.privileges[def.key]} quotaTypes=${d.quotaTypes} merges=${d.merges} edit=${edit && !def.linked} change=${change} doc=${doc} />`)}`
                  : '';
              })}
            </tbody>
          </table>
        </div>
      </${Card}>
      ${confirm && html`<${SaveConfirm} defs=${d.definitions} info=${confirm} onClose=${() => setConfirm(null)} onSave=${save} />`}
    `;
  }}</${Loading}>`;
}

function Row({ def, rule, base, quotaTypes, merges, edit, change, doc }) {
  const qt = quotaTypes[def.quotaType];
  const changed = !def.linked && !sameDoc(rule, base);
  return html`<tr style=${changed ? 'background:var(--warn-bg,#fff7e0)' : ''}>
    <td>
      <strong>${def.name}</strong><br /><small class="muted">${def.description}</small>
      <br /><small class="muted">${[def.quotaType !== 'none' && qt.name, def.ownership && 'oda sahibi', def.moderation && 'moderasyon', def.toggle && 'kişi kapatabilir', `VIP ile: ${merges[def.merge]}`].filter(Boolean).join(' · ')}</small>
      ${def.linked && html`<br /><small><a href="#/app-levels">Seviyeler ve VIP › Rütbe'den ayarlanır</a></small>`}
    </td>
    <td>${pill([def.statusName, STATUS_KIND[def.status] ?? 'muted'])}${def.status !== 'ready' && def.needs ? html`<br /><small class="muted">Bekleyen: ${def.needs}</small>` : ''}</td>
    ${rule.tiers.map(
      (t, i) => html`<td class="num">
        <input type="checkbox" checked=${t.on} disabled=${!edit} aria-label=${`${def.name}, ${i + 1}. kademe`} onChange=${(e) => change(setTier(doc, def.key, i, { on: e.target.checked }))} />
        ${def.quotaType !== 'none' &&
        html`<br /><input
            type="text"
            inputmode="numeric"
            style=${`width:4.5em${t.quota === undefined ? ';border-color:var(--danger,#c0392b)' : ''}`}
            value=${quotaText(t.quota)}
            placeholder=${qt.all ? 'Tümü' : '0'}
            disabled=${!edit || !t.on}
            aria-label=${`${def.name}, ${i + 1}. kademe kotası`}
            onInput=${(e) => change(setTier(doc, def.key, i, { quota: quotaOf(e.target.value, qt.all) }))}
          />`}
      </td>`,
    )}
    <td><input type="checkbox" checked=${rule.enabled} disabled=${!edit} aria-label=${`${def.name} açık`} onChange=${(e) => change(setEnabled(doc, def.key, e.target.checked))} /></td>
    <td>
      ${def.params.map(
        (p) => html`<label class="field" style="margin:0 0 4px" title=${p.help}><small>${p.name}</small>
          <input type="number" min=${p.min} max=${p.max} style="width:6em" value=${rule.params?.[p.key] ?? p.value} disabled=${!edit || p.max === p.min}
            onInput=${(e) => change(setParam(doc, def.key, p.key, Number(e.target.value)))} /><small class="muted">${p.unit}</small></label>`,
      )}
    </td>
  </tr>`;
}

function SaveConfirm({ defs, info, onClose, onSave }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const name = (k) => defs.find((d) => d.key === k)?.name ?? k;
  return html`<${Modal} title="Rütbe ayrıcalıklarını kaydet" onClose=${onClose}>
    <p>Değişen ayrıcalıklar: <strong>${info.changed.map(name).join(', ') || '—'}</strong>. Yeni bir sürüm olarak kaydedilir; eski sürümler Sürümler sekmesinde kalır.</p>
    ${info.warnings.length > 0 && html`<div class="empty warn" style="text-align:left"><strong>Dikkat:</strong><ul>${info.warnings.map((w) => html`<li>${w}</li>`)}</ul></div>`}
    <label class="field"><span>Not (isteğe bağlı)</span><input value=${note} maxLength="200" onInput=${(e) => setNote(e.target.value)} placeholder="Ör. çeviri kotası artırıldı" /></label>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy} onClick=${async () => (setBusy(true), await onSave(note.trim()), setBusy(false))}>${busy ? 'Kaydediliyor…' : 'Kaydet'}</${Button}></div>
  </${Modal}>`;
}

// --- One person ---------------------------------------------------------------------------------------------------
function Person({ edit }) {
  const [text, setText] = useState('');
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ask, prompt] = usePrompt();
  const load = async (id) => {
    const r = await act(() => get(`/api/app/ranks/user?id=${encodeURIComponent(id)}`));
    if (r) setView(r);
  };
  const find = async () => {
    setBusy(true);
    try {
      const p = await act(() => personOf(text));
      if (p) await load(p.id);
    } finally {
      setBusy(false);
    }
  };
  const suspend = async (on) => {
    const v = await ask(on ? 'Rütbe ayrıcalıklarını askıya al' : 'Askıyı kaldır', {
      text: on ? 'Üyelik süresi işlemeye devam eder; askı sürerken rozeti görünmez, rütbe hakları çalışmaz, yeni rütbe alamaz.' : 'Rütbe ayrıcalıkları hemen geri gelir.',
      ok: on ? 'Askıya al' : 'Kaldır',
    });
    if (!v) return;
    if (await act(() => post(`/api/app/ranks/${on ? 'suspend' : 'unsuspend'}`, { userId: view.user.id, reason: v.reason }), on ? 'Askıya alındı' : 'Askı kaldırıldı')) load(view.user.id);
  };
  // Özel oda karşılama mesajı (the app's rank-room-welcome.mjs): one they wrote, taken down with why.
  const removeWelcome = async (w) => {
    const v = await ask('Karşılama mesajını kaldır', {
      text: `"${w.text}" — ${w.owner.name} odası. Mesaj hemen kalkar; yazan kişi yenisini yazabilir.`,
      ok: 'Kaldır',
    });
    if (!v) return;
    if (await act(() => post('/api/app/ranks/welcome/remove', { owner: w.owner.id, reason: v.reason }), 'Karşılama mesajı kaldırıldı')) load(view.user.id);
  };
  const m = view?.membership;
  return html`
    <${Card} title="Kişinin rütbesi">
      <div class="row gap">
        <input value=${text} onInput=${(e) => setText(e.target.value)} placeholder="1005 7925 9012" title=${ID_HINT} onKeyDown=${(e) => e.key === 'Enter' && find()} />
        <${Button} kind="primary" disabled=${busy || !text.trim()} onClick=${find}>${busy ? 'Aranıyor…' : 'Göster'}</${Button}>
      </div>
      <p class="muted">Tanıtım rütbesi vermek ya da süreyi gerekçeyle uzatmak: <a href="#/app-economy">Kullanıcının eşyaları</a> (ürün: rütbe kademesi, gün).</p>
    </${Card}>
    ${view &&
    html`
      <${Card}
        title=${html`${view.user.name} <small class="muted">${view.user.publicNo ? `ID ${view.user.publicNo}` : '—'}</small>`}
        actions=${edit && (m.suspension ? html`<${Button} onClick=${() => suspend(false)}>Askıyı kaldır</${Button}>` : m.tier > 0 ? html`<${Button} kind="danger" onClick=${() => suspend(true)}>Askıya al</${Button}>` : '')}
      >
        <p>
          ${pill(MEMBER[m.status] ?? [m.status, 'muted'])} ${m.tier ? html` <strong>${m.name}</strong> · bitiş ${dateTimeTr(m.until)} · ${SOURCE[m.source] ?? m.source ?? '—'}` : ''}
          ${m.suspension && html`<br /><small>Askı gerekçesi: ${m.suspension.reason} (${dateTimeTr(m.suspension.at)})</small>`}
        </p>
        <${Table}
          rows=${view.privileges}
          dense
          columns=${[
            { key: 'displayName', label: 'Ayrıcalık' },
            { key: 'status', label: 'Durum', render: (p) => pill(STATE[p.status] ?? [p.status, 'muted']) },
            { key: 'requiredRankName', label: 'En düşük kademe', render: (p) => p.requiredRankName ?? '—' },
            { key: 'quota', label: 'Kota', align: 'right', render: (p) => (p.quotaType === 'none' || p.status === 'soon' ? '—' : p.quota === null ? 'Tümü' : num(p.quota)) },
            { key: 'remainingQuota', label: 'Kalan (bugün)', align: 'right', render: (p) => (p.remainingQuota === null ? '—' : num(p.remainingQuota)) },
          ]}
        />
      </${Card}>
      <${Card} title="Rütbe dönemleri">
        <${Table}
          rows=${view.terms}
          empty="Rütbe almamış"
          dense
          columns=${[
            { key: 'name', label: 'Kademe' },
            { key: 'startsAt', label: 'Başlangıç', render: (t) => dateTimeTr(t.startsAt) },
            { key: 'endsAt', label: 'Bitiş', render: (t) => dateTimeTr(t.endsAt) },
            { key: 'source', label: 'Nereden', render: (t) => html`${SOURCE[t.source] ?? t.source}${t.actor ? html` <small class="muted">${t.actor}</small>` : ''}` },
            { key: 'price', label: 'Ödenen', align: 'right', render: (t) => `${num(t.price)} jeton` },
            { key: 'revokedAt', label: 'Geri alındı', render: (t) => (t.revokedAt ? `${dateTimeTr(t.revokedAt)} (${t.revokedWhy})` : '—') },
          ]}
        />
      </${Card}>
      <${Card} title="Oda karşılama mesajları">
        <${Table}
          rows=${view.welcomes ?? []}
          empty="Yazdığı karşılama mesajı yok"
          dense
          columns=${[
            { key: 'owner', label: 'Oda', render: (w) => html`${w.owner.name} <small class="muted">${w.owner.publicNo ? `ID ${w.owner.publicNo}` : ''}</small>` },
            { key: 'text', label: 'Metin' },
            { key: 'enabled', label: 'Durum', render: (w) => pill(w.enabled ? ['Açık', 'ok'] : ['Kapalı', 'muted']) },
            { key: 'updatedAt', label: 'Son değişiklik', render: (w) => dateTimeTr(w.updatedAt) },
            ...(edit ? [{ key: 'act', label: '', render: (w) => html`<${Button} kind="danger" onClick=${() => removeWelcome(w)}>Kaldır</${Button}>` }] : []),
          ]}
        />
      </${Card}>
      <${Card} title="Askı geçmişi">
        <${Table}
          rows=${view.suspensions}
          empty="Askı yok"
          dense
          columns=${[
            { key: 'at', label: 'Askıya alındı', render: (s) => html`${dateTimeTr(s.at)} <small class="muted">${s.actor ?? ''}</small>` },
            { key: 'reason', label: 'Gerekçe' },
            { key: 'liftedAt', label: 'Kaldırıldı', render: (s) => (s.liftedAt ? html`${dateTimeTr(s.liftedAt)} <small class="muted">${s.liftedBy ?? ''}</small><br /><small>${s.liftReason ?? ''}</small>` : html`<span class="badge bad">Sürüyor</span>`) },
          ]}
        />
      </${Card}>
      <${Card} title="Son kota kullanımları">
        <${Table}
          rows=${view.usage}
          empty="Kullanım yok"
          dense
          columns=${[
            { key: 'key', label: 'Ayrıcalık', render: (u) => view.privileges.find((p) => p.key === u.key)?.displayName ?? u.key },
            { key: 'day', label: 'Gün' },
            { key: 'amount', label: 'Adet', align: 'right' },
            { key: 'at', label: 'Zaman', render: (u) => dateTimeTr(u.at) },
            { key: 'refundedAt', label: 'Geri verildi', render: (u) => (u.refundedAt ? dateTimeTr(u.refundedAt) : '—') },
          ]}
        />
      </${Card}>
    `}
    ${prompt}
  `;
}

// --- Versions -----------------------------------------------------------------------------------------------------
/**
 * Kademe eşyaları: which Mağaza item (a frame, a mic effect, an entry effect; uploaded in Mağaza) each Rütbe tier
 * wears. A right stays "Yakında" in the app until one tier has an item; a tier without its own wears the nearest lower
 * tier's. The person wears it where they wear nothing of their own, and can turn it off in Rütbe Ayrıcalıklarım.
 */
const ITEM_KIND = { frame: 'çerçeve', micfx: 'mikrofon efekti', entry: 'giriş efekti' };
function Items({ edit }) {
  const data = useApi('/api/app/ranks/items');
  const [busy, setBusy] = useState(false);
  const save = async (key, tier, sku) => {
    setBusy(true);
    try {
      if (await act(() => post('/api/app/ranks/items/save', { key, tier, sku: sku || null }), 'Kaydedildi')) data.reload();
    } finally {
      setBusy(false);
    }
  };
  return html`<${Loading} state=${data}>${(d) => html`
    <p class="muted" style="margin-top:0">Eşyaları önce Mağaza'ya yükle; sonra burada kademeye bağla. Bağlanana kadar ayrıcalık uygulamada "Yakında" görünür. Kendi kademesine eşya bağlanmamış kademe, bir alttakinin eşyasını giyer. Kişi kendi eşyasını taktıysa o görünür.</p>
    ${d.rights.map(
      (r) => html`<${Card} title=${html`${r.name} ${pill(r.ready ? ['Açık', 'ok'] : ['Yakında', 'muted'])}`}>
        <${Table}
          rows=${r.tiers}
          dense
          columns=${[
            { key: 'tierName', label: 'Kademe' },
            {
              key: 'sku',
              label: `Bağlı ${ITEM_KIND[r.kind]}`,
              render: (t) =>
                edit
                  ? html`<select disabled=${busy} value=${t.sku ?? ''} onChange=${(e) => save(r.key, t.tier, e.target.value)}>
                      <option value="">— Yok —</option>
                      ${d.choices.filter((c) => c.kind === r.kind).map((c) => html`<option value=${c.sku}>${c.name}</option>`)}
                    </select>`
                  : (t.name ?? '—'),
            },
            { key: 'worn', label: 'Giyilen', render: (t) => (t.worn ? (t.sku ? t.wornName : html`${t.wornName} <small class="muted">(alt kademeden)</small>`) : '—') },
          ]}
        />
      </${Card}>`,
    )}`}</${Loading}>`;
}

function Versions() {
  const data = useApi('/api/app/ranks/privileges/versions?limit=50');
  const defs = useApi('/api/app/ranks/privileges');
  const [open, setOpen] = useState(null);
  const name = (k) => defs.data?.definitions.find((d) => d.key === k)?.name ?? k;
  return html`<${Card} title="Kaydedilen sürümler">
    <p class="muted" style="margin-top:0">Her kayıt yeni bir sürümdür; sürümler silinmez ve değiştirilmez. Yürürlükte olan en üstteki.</p>
    <${Loading} state=${data}>${(d) => html`<${Table}
      rows=${d.versions}
      empty="Henüz kayıt yok: şartnamenin başlangıç matrisi geçerli"
      dense
      columns=${[
        { key: 'rev', label: 'Sürüm', render: (v) => html`<strong>${v.rev}</strong>` },
        { key: 'action', label: 'İşlem', render: (v) => (v.action === 'reset' ? 'Başlangıca dönüş' : 'Kayıt') },
        { key: 'by', label: 'Kaydeden', render: (v) => (v.by ? html`${v.by.name}${v.by.publicNo ? html` <small class="muted">ID ${v.by.publicNo}</small>` : ''}` : '—') },
        { key: 'at', label: 'Zaman', render: (v) => dateTimeTr(v.at) },
        { key: 'changed', label: 'Değişenler', render: (v) => v.changed.map(name).join(', ') || '—' },
        { key: 'note', label: 'Not', render: (v) => v.note ?? '—' },
        { key: 'doc', label: '', render: (v) => html`<${Button} onClick=${() => setOpen(v)}>Göster</${Button}>` },
      ]}
    />`}</${Loading}>
    ${open && html`<${Modal} title=${`Sürüm ${open.rev}`} wide onClose=${() => setOpen(null)}><pre style="white-space:pre-wrap;max-height:60vh;overflow:auto">${JSON.stringify(open.doc, null, 2)}</pre></${Modal}>`}
  </${Card}>`;
}
