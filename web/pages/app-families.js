// Aileler (the app's families.mjs and family-admin.mjs; Aile Faz 1, 29 Nov 2026). Genel bakış: the families at a glance
// and the minute's count now. Aileler: the open families (searched on the app's server by name, Aile ID or the
// leader's 12-digit ID; by status; only the ones with a problem), 100 at a time. A family's window: its profile,
// members with rank and last seen, its history (who sees each row in the app), a handover waiting for an answer, its
// reports; staff change its status or rewrite what it wrote (Şikâyetler's staff, app.complaints) and name its leader
// (app.users). A family founded by staff for a person, free (no founding fee): the founder leads it. Aile Faz 2: the
// window's Sohbet tab (app.complaints) reads the family's chat with its deleted lines and deletes a line with a reason.
// The words and the checks are web/family-view.js's. People by their 12-digit ID, never the account's internal id.
import { Button, Card, ID_HINT, Kpi, Loading, Modal, Page, Table, Tabs, Form, accountOf, act, get, html, num, post, showError, toast, useApi, useApp, useEffect, useRef, useState } from '../lib.js';
import {
  EDITABLE,
  EMBLEMS,
  COLORS,
  RANKS,
  STATUSES,
  UNSEEN_DAYS,
  accessText,
  agoText,
  appendRows,
  chatAuthor,
  chatDeleteBody,
  chatLine,
  chatQuery,
  closedText,
  conditionsText,
  daysSince,
  editBody,
  editDone,
  editValue,
  kindText,
  leaderBody,
  listQuery,
  logDetail,
  mayDeleteLine,
  oldestLine,
  overviewCards,
  personText,
  rankText,
  scopeOf,
  statusBody,
  statusOf,
  statusText,
  warnings,
  when,
} from '../family-view.js';

const NO_FILTER = { q: '', status: '', issue: false };
const StatusBadge = ({ s }) => {
  const [, label, tone] = statusOf(s);
  return html`<span class=${`badge ${tone}`}>${label}</span>`;
};
const Who = ({ p }) => (p ? html`${p.name ?? '—'}${p.no ? html` <small class="muted num">· ID ${p.no}</small>` : ''}` : html`<span class="muted">—</span>`);
/** A datetime-local value (the browser's time) from an ISO time. */
const toLocal = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fail = (message) => toast(message, 'error');

export function AppFamilies() {
  const { can } = useApp();
  const [tab, setTab] = useState('overview');
  const [filter, setFilter] = useState(NO_FILTER);
  const [open, setOpen] = useState(null);
  const [create, setCreate] = useState(false);
  // After a change (a status, a leader, a new family, the count) the overview and the list read again.
  const [tick, setTick] = useState(0);
  const changed = () => setTick((t) => t + 1);
  const show = (f) => (setFilter({ ...NO_FILTER, ...f }), setTab('list'));
  return html`<${Page}
    title="Aileler"
    subtitle="Uygulamadaki aileler: genel bakış, liste ve her ailenin üyeleri ve geçmişi. Yönetim ailenin durumunu değiştirebilir (kısıtlı, askıda), yazdıklarını düzeltebilir, reis atayabilir ve bir kişi için ücretsiz aile kurabilir."
    actions=${can('app.users') && html`<${Button} kind="primary" onClick=${() => setCreate(true)}>+ Aile oluştur</${Button}>`}
  >
    <${Tabs} tabs=${[['overview', 'Genel bakış'], ['list', 'Aileler']]} value=${tab} onChange=${setTab} />
    ${tab === 'overview' && html`<${Overview} tick=${tick} onShow=${show} onCounted=${changed} />`}
    ${tab === 'list' && html`<${FamilyList} tick=${tick} filter=${filter} setFilter=${setFilter} onOpen=${(f) => setOpen(f.id)} />`}
    ${open && html`<${FamilyDetail} id=${open} onClose=${() => setOpen(null)} onChanged=${changed} />`}
    ${create && html`<${CreateFamily} onClose=${() => setCreate(false)} onSaved=${(f) => (setCreate(false), toast(`${f.name} kuruldu`), changed())} />`}
  </${Page}>`;
}

// ---- Genel bakış --------------------------------------------------------------------------------------------
function Overview({ tick, onShow, onCounted }) {
  const { can } = useApp();
  const o = useApi('/api/app/families/overview', [tick]);
  const [busy, setBusy] = useState(false);
  const recount = async () => {
    setBusy(true);
    const r = await act(() => post('/api/app/families/recount'), (r) => (r.counted ? `${num(r.counted)} aile sayıldı` : 'Sayılacak aile yok ya da sayım şu an zaten sürüyor'));
    setBusy(false);
    if (r) onCounted();
  };
  return html`<${Loading} state=${o}>${(d) => html`
    <div class="row gap wrap" style="align-items:center;margin-bottom:10px">
      <p class="muted" style="margin:0;flex:1">Üye, bu haftanın hediyesi, 7 günde görünen ve 7 günde katılan sayıları uygulamanın sunucusunda her dakika sayılır; diğerleri o anın sayısıdır. Bir karta tıklamak listeyi o süzgeçle açar.</p>
      ${can('app.users') && html`<${Button} onClick=${recount} disabled=${busy}>${busy ? 'Sayılıyor…' : 'Şimdi say'}</${Button}>`}
    </div>
    <div class="kpis">
      ${overviewCards(d.overview).map(([label, value, sub, tone, filter]) => html`<${Kpi} label=${label} value=${value} sub=${sub} tone=${tone} onClick=${filter ? () => onShow(filter) : undefined} />`)}
    </div>`}</${Loading}>`;
}

// ---- Aileler ---------------------------------------------------------------------------------------------------
/** The list's pages from the first until `want` rows are there (or none is left). */
async function pages(filter, want) {
  let families = [];
  let next = 0;
  let total = 0;
  let more = false;
  do {
    const d = await get(listQuery(filter, next));
    families = appendRows(families, d.families);
    next += d.families.length;
    total = d.total;
    more = d.more;
  } while (more && next < want);
  return { families, next, total, more };
}

function FamilyList({ tick, filter, setFilter, onOpen }) {
  const [text, setText] = useState(filter.q);
  const [list, setList] = useState({ data: null, error: null, loading: true });
  const [busy, setBusy] = useState(false);
  const key = listQuery(filter);
  const last = useRef({ key, shown: 0 });
  useEffect(() => {
    let alive = true;
    // Read again after a change: as many rows as were shown. A new search or filter: the first page.
    const want = last.current.key === key ? last.current.shown : 0;
    last.current = { key, shown: want };
    setList((s) => ({ ...s, loading: true, error: null }));
    pages(filter, want).then(
      (data) => alive && ((last.current.shown = data.next), setList({ data, error: null, loading: false })),
      (error) => alive && setList({ data: null, error, loading: false }),
    );
    return () => (alive = false);
  }, [key, tick]);
  const more = async () => {
    setBusy(true);
    try {
      const d = list.data;
      const page = await get(listQuery(filter, d.next));
      const data = { families: appendRows(d.families, page.families), next: d.next + page.families.length, total: page.total, more: page.more };
      last.current.shown = data.next;
      setList({ data, error: null, loading: false });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const set = (patch) => setFilter({ ...filter, ...patch });
  return html`
    <form class="row gap wrap" style="margin-bottom:10px;align-items:center" onSubmit=${(e) => (e.preventDefault(), set({ q: text.trim() }))}>
      <input value=${text} onInput=${(e) => setText(e.target.value)} placeholder="Aile adı, Aile ID ya da reisin ID’si" title=${ID_HINT} style="min-width:320px" />
      <button class="btn" type="submit">Ara</button>
      ${filter.q && html`<${Button} kind="ghost" onClick=${() => (setText(''), set({ q: '' }))}>Temizle</${Button}>`}
      <select value=${filter.status} aria-label="Durum" onChange=${(e) => set({ status: e.target.value })}>
        <option value="">Bütün durumlar</option>
        ${STATUSES.map(([k, label]) => html`<option value=${k}>${label}</option>`)}
      </select>
      <label class="row gap" style="align-items:center;gap:6px" title=${`Liderlik sorunu olan, dağılmakta olan ya da reisi ${UNSEEN_DAYS} gündür görünmeyen aileler`}>
        <input type="checkbox" checked=${filter.issue} onChange=${(e) => set({ issue: e.target.checked })} /> Yalnız sorunlu
      </label>
    </form>
    <${Loading} state=${list}>${(d) => html`
      <p class="muted">${num(d.total)} aile${d.total ? ` · ${num(d.families.length)} gösteriliyor` : ''}. Ayrıntı için satıra tıklayın.</p>
      <${Table}
        empty=${filter.q || filter.status || filter.issue ? 'Bu süzgeçle aile yok' : 'Açık aile yok'}
        onRow=${onOpen}
        columns=${[
          { key: 'name', label: 'Aile', render: (f) => html`<strong>${f.name}</strong>${f.tag ? html` <span class="badge">${f.tag}</span>` : ''}<br /><small class="muted num">#${f.id}</small>` },
          { key: 'leader', label: 'Reis', render: (f) => html`${f.leader.name}<br /><small class="muted num">${f.leader.no ? `ID ${f.leader.no}` : '—'}</small>` },
          { key: 'members', label: 'Üye', align: 'right', render: (f) => html`${num(f.members)}${f.joined7 ? html`<br /><small class="muted">7 günde +${num(f.joined7)}</small>` : ''}` },
          { key: 'active7', label: 'Bu hafta aktif', align: 'right', render: (f) => num(f.active7) },
          { key: 'status', label: 'Durum', render: (f) => html`<span title=${f.statusReason || ''}><${StatusBadge} s=${f.status} /></span>${f.statusUntil ? html`<br /><small class="muted">bitiş ${when(f.statusUntil)}</small>` : ''}` },
          { key: 'warnings', label: 'Uyarılar', render: (f) => {
            const w = warnings(f);
            return w.length ? html`<span class="row gap wrap" style="gap:4px">${w.map((x) => html`<span class=${`badge ${x.tone}`} title=${x.title}>${x.label}</span>`)}</span>` : html`<span class="muted">—</span>`;
          } },
          { key: 'access', label: 'Katılım', render: (f) => accessText(f.access) },
        ]}
        rows=${d.families}
      />
      ${d.more && html`<div class="row gap end"><${Button} onClick=${more} disabled=${busy}>${busy ? 'Yükleniyor…' : 'Daha fazla'}</${Button}></div>`}`}</${Loading}>`;
}

// ---- Bir aile ----------------------------------------------------------------------------------------------------
function FamilyDetail({ id, onClose, onChanged }) {
  const { can } = useApp();
  const d = useApi(`/api/app/families/detail?id=${encodeURIComponent(id)}`);
  const [form, setForm] = useState(null);
  // Aile: profile, members, history. Sohbet (Şikâyetler's staff): the family's chat, deleted lines too.
  const [view, setView] = useState('family');
  const done = (message) => (setForm(null), toast(message), d.reload(), onChanged());
  const f = d.data?.family;
  const live = f && !f.closedAt;
  return html`<${Modal} title=${f ? `${f.name}${f.tag ? ` [${f.tag}]` : ''}` : 'Aile'} wide onClose=${onClose}>
    <${Loading} state=${d}>${(x) => html`
      <${Summary} x=${x} />
      ${live &&
      (can('app.complaints') || can('app.users')) &&
      html`<div class="row gap wrap" style="margin:0 0 12px">
        ${can('app.complaints') && html`<${Button} kind="primary" onClick=${() => setForm({ kind: 'status' })}>Durum değiştir</${Button}>`}
        ${can('app.complaints') && html`<${Button} onClick=${() => setForm({ kind: 'edit' })}>İçerik düzelt</${Button}>`}
        ${can('app.users') && html`<${Button} onClick=${() => setForm({ kind: 'leader', no: '' })}>Reis ata</${Button}>`}
      </div>`}
      ${can('app.complaints') && html`<${Tabs} tabs=${[['family', 'Aile'], ['chat', 'Sohbet']]} value=${view} onChange=${setView} />`}
      ${view === 'chat' && can('app.complaints')
        ? html`<${FamilyChat} family=${x.family} onDeleted=${d.reload} />`
        : html`<${FamilyInfo} x=${x} live=${live} setForm=${setForm} />`}`}</${Loading}>
    ${form?.kind === 'status' && f && html`<${StatusForm} family=${f} onClose=${() => setForm(null)} onDone=${done} />`}
    ${form?.kind === 'edit' && f && html`<${EditForm} family=${f} onClose=${() => setForm(null)} onDone=${done} />`}
    ${form?.kind === 'leader' && f && html`<${LeaderForm} family=${f} no=${form.no} onClose=${() => setForm(null)} onDone=${done} />`}
  </${Modal}>`;
}

/** The family's profile, members and history. */
function FamilyInfo({ x, live, setForm }) {
  const { can } = useApp();
  return html`
    <${Profile} f=${x.family} />
    <${Card} title=${`Üyeler (${num(x.members.length)})`}>
      <${Table}
        dense
        empty="Üye yok"
        rows=${x.members}
        columns=${[
          { key: 'name', label: 'Kişi', render: (m) => html`<${Who} p=${m} />` },
          { key: 'rank', label: 'Rütbe', render: (m) => (m.rank === 'reis' ? html`<strong>${rankText(m.rank)}</strong>` : rankText(m.rank)) },
          { key: 'joinedAt', label: 'Katılma', render: (m) => when(m.joinedAt) },
          { key: 'seenAt', label: 'Son görülme', render: (m) => html`<span title=${when(m.seenAt)}>${agoText(m.seenAt)}</span>${(daysSince(m.seenAt) ?? 0) >= UNSEEN_DAYS ? html` <span class="badge warn">${UNSEEN_DAYS}+ gün</span>` : ''}` },
          ...(live && can('app.users') ? [{ key: 'act', label: '', render: (m) => (m.rank !== 'reis' && m.no ? html`<${Button} kind="ghost" onClick=${() => setForm({ kind: 'leader', no: m.no })}>Reis yap</${Button}>` : '') }] : []),
        ]}
      />
    </${Card}>
    <${Card} title="Geçmiş">
      <p class="muted" style="margin-top:0">Son 100 kayıt, yeniden eskiye. “Kimler görür”: uygulamada ailenin geçmişini kimin okuduğu.</p>
      <${Table}
        dense
        empty="Kayıt yok"
        rows=${x.log}
        columns=${[
          { key: 'at', label: 'Zaman', render: (e) => when(e.at) },
          { key: 'kind', label: 'Olay', render: (e) => kindText(e.kind) },
          { key: 'actor', label: 'Yapan', render: (e) => html`<${Who} p=${e.actor} />` },
          { key: 'target', label: 'Kime', render: (e) => html`<${Who} p=${e.target} />` },
          { key: 'detail', label: 'Ayrıntı', render: (e) => logDetail(e) || html`<span class="muted">—</span>` },
          { key: 'scope', label: 'Kimler görür', render: (e) => {
            const [label, tone] = scopeOf(e.scope);
            return html`<span class=${`badge ${tone}`}>${label}</span>`;
          } },
        ]}
      />
    </${Card}>`;
}

/** The family's numbers and what needs attention: closed, a leadership issue, a disband, a handover, reports. */
function Summary({ x }) {
  const { can } = useApp();
  const f = x.family;
  if (f.closedAt) {
    return html`<div class="note bad">Bu aile ${when(f.closedAt)} tarihinde kapandı${f.closedReason ? ` (${closedText(f.closedReason)})` : ''}. Üyeleri ve ayarları yok; geçmişi aşağıda.</div>`;
  }
  const notes = [
    f.leaderIssue === 'acting' && 'Reisin hesabı silindi; aileyi şimdilik bir üye vekil reis olarak yönetiyor. Reis ata ile ailenin reisini seçin.',
    f.leaderIssue && f.leaderIssue !== 'acting' && 'Ailenin liderlik sorunu var. Reis ata ile çözülür.',
    f.disbandAt && `Reis aileyi dağıtmaya karar verdi: aile ${when(f.disbandAt)} tarihinde kapanır (reis vazgeçebilir).`,
    x.transfer && `Devir bekliyor: ${personText(x.transfer.to)} kabul ederse aile ona geçer (son ${when(x.transfer.expiresAt)}).`,
  ].filter(Boolean);
  const [, label, tone, meaning] = statusOf(f.status);
  return html`
    <div class="kpis">
      <${Kpi} label="Durum" value=${label} tone=${tone === 'warn' ? '' : tone} sub=${f.status === 'active' ? meaning : [f.statusReason && `Gerekçe: ${f.statusReason}`, f.statusUntil ? `bitiş ${when(f.statusUntil)}` : 'yönetim açana kadar'].filter(Boolean).join(' · ')} />
      <${Kpi} label="Üye" value=${`${num(f.members)} / ${num(f.capacity)}`} sub=${`Lv.${f.level} aile`} />
      <${Kpi} label="Bu haftaki hediye" value=${`${num(f.weekly)} jeton`} sub="üyelerin ailedeyken gönderdiği" />
      <${Kpi} label="Şikâyet" value=${num(x.reports)} tone=${x.reports ? 'bad' : ''} sub=${x.reports && can('app.complaints') ? 'Şikâyetler sayfasında' : ''} onClick=${x.reports && can('app.complaints') ? () => (location.hash = '#/app-complaints') : undefined} />
      <${Kpi} label="Kuruluş" value=${when(f.createdAt).slice(0, 10)} sub=${`Aile ID ${f.id}`} />
    </div>
    ${notes.map((n) => html`<div class="note warn">${n}</div>`)}`;
}

function Profile({ f }) {
  const { can } = useApp();
  if (f.closedAt) return null;
  const blank = html`<span class="muted">—</span>`;
  return html`<${Card} title="Profil">
    <dl class="kv">
      <dt>Reis</dt><dd><${Who} p=${f.leader} /></dd>
      <dt>Etiket</dt><dd>${f.tag || blank}</dd>
      <dt>Slogan</dt><dd>${f.slogan || blank}</dd>
      <dt>Açıklama</dt><dd style="white-space:pre-wrap">${f.description || blank}</dd>
      <dt>Duyuru</dt><dd style="white-space:pre-wrap">${f.announcement || blank}</dd>
      <dt>Kategori</dt><dd>${f.category || blank}</dd>
      <dt>Dil / ülke</dt><dd>${f.language || '—'} / ${f.country || '—'}</dd>
      <dt>Arma / renk</dt><dd>${EMBLEMS[f.emblem] ?? f.emblem ?? '—'} / ${COLORS[f.color] ?? f.color ?? '—'}</dd>
      <dt>Kapak</dt><dd>${f.coverUrl ? (can('app.complaints') ? html`<a href=${f.coverUrl} target="_blank" rel="noopener"><img src=${f.coverUrl} alt="Ailenin kapağı" style="max-width:240px;max-height:135px;border-radius:8px;border:1px solid var(--border)" /></a>` : 'Var') : 'Yok'}</dd>
      <dt>Katılım</dt><dd>${accessText(f.access)} · ${conditionsText(f.conditions)}</dd>
    </dl>
  </${Card}>`;
}

// ---- Sohbet (Aile Faz 2) ------------------------------------------------------------------------------------------
/** The chat's pages from the newest until the line `until` is there again (or none is left older). */
async function chatPages(id, until) {
  let messages = [];
  let more = false;
  let before = null;
  do {
    const d = await get(chatQuery(id, before));
    messages = appendRows(messages, d.messages);
    more = d.more;
    before = oldestLine(messages);
  } while (more && until && before && Number(before) > Number(until));
  return { messages, more };
}

/**
 * The family's chat as Şikâyetler's staff read it: newest first (as Geçmiş), deleted lines greyed with when and by
 * whom; a line deleted here with a reason. After a delete it reads again as far back as was shown.
 */
function FamilyChat({ family, onDeleted }) {
  const { can } = useApp();
  const may = can('app.complaints');
  const [chat, setChat] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState(null);
  // The oldest line shown: reading again keeps the older pages loaded.
  const oldest = useRef(null);
  useEffect(() => {
    let alive = true;
    setChat((s) => ({ ...s, loading: true, error: null }));
    chatPages(family.id, oldest.current).then(
      (data) => alive && ((oldest.current = oldestLine(data.messages)), setChat({ data, error: null, loading: false })),
      (error) => alive && setChat({ data: null, error, loading: false }),
    );
    return () => (alive = false);
  }, [family.id, tick]);
  const older = async () => {
    setBusy(true);
    try {
      const d = chat.data;
      const page = await get(chatQuery(family.id, oldestLine(d.messages)));
      const messages = appendRows(d.messages, page.messages);
      oldest.current = oldestLine(messages);
      setChat({ data: { messages, more: page.more }, error: null, loading: false });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const deleted = (ok) => {
    setLine(null);
    if (ok) toast('Mesaj silindi');
    setTick((t) => t + 1);
    onDeleted();
  };
  return html`<${Card} title="Sohbet">
    <p class="muted" style="margin-top:0">Ailenin sohbeti, yeniden eskiye, 100’er satır; silinen satırlar da (gri: ne zaman, kim sildi). Ailede silinen satırın yerinde “Bu mesaj silindi” görünür.</p>
    <${Loading} state=${chat}>${(d) => html`
      <${Table}
        dense
        empty="Sohbette mesaj yok"
        rows=${d.messages}
        rowProps=${(m) => (m.deleted ? { class: 'muted' } : {})}
        columns=${[
          { key: 'at', label: 'Zaman', render: (m) => when(m.at) },
          { key: 'author', label: 'Yazan', render: (m) => (m.author ? html`<${Who} p=${m.author} />` : html`<em>${chatAuthor(m)}</em>`) },
          { key: 'kind', label: 'Tür', render: (m) => {
            const l = chatLine(m);
            return l.kind || l.pinned ? html`${l.kind && html`<span class="badge">${l.kind}</span>`}${l.pinned ? html` <span title="Sabitlenmiş">📌</span>` : ''}` : html`<span class="muted">—</span>`;
          } },
          { key: 'text', label: 'Mesaj', render: (m) => {
            const l = chatLine(m);
            return html`<div style="white-space:pre-wrap;max-width:420px">${l.text}</div>
              ${l.image && html`<a href=${l.image} target="_blank" rel="noopener"><img src=${l.image} alt="Sohbetteki fotoğraf" style=${`max-width:160px;max-height:120px;border-radius:6px;border:1px solid var(--border);margin-top:4px${m.deleted ? ';opacity:.6' : ''}`} /></a>`}
              ${l.voice && html`<div>${l.voice.label}${l.voice.src && html` · <a href=${l.voice.src} target="_blank" rel="noopener">aç</a>`}</div>
                ${l.voice.src && html`<audio controls preload="none" src=${l.voice.src} style="max-width:260px;display:block;margin-top:4px"></audio>`}`}
              ${l.deleted && html`<small>${l.deleted}</small>`}`;
          } },
          ...(may ? [{ key: 'act', label: '', render: (m) => (mayDeleteLine(m, may) ? html`<${Button} kind="ghost" onClick=${() => setLine(m)}>Sil</${Button}>` : '') }] : []),
        ]}
      />
      ${d.more && html`<div class="row gap end"><${Button} onClick=${older} disabled=${busy}>${busy ? 'Yükleniyor…' : 'Daha eski'}</${Button}></div>`}`}</${Loading}>
    ${line && html`<${ChatDelete} family=${family} line=${line} onClose=${() => setLine(null)} onDone=${deleted} />`}
  </${Card}>`;
}

/** Deletes a line with a reason (3–300 characters). A line gone or deleted meanwhile: the app's sentence, and the list reads again. */
function ChatDelete({ family, line, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const l = chatLine(line);
  const save = async () => {
    const body = chatDeleteBody(family.id, line.id, reason);
    if (body.error) return fail(body.error);
    setBusy(true);
    try {
      await post('/api/app/families/chat/delete', body);
      onDone(true);
    } catch (e) {
      showError(e);
      // 404 Bu mesaj yok, 409 Bu mesaj zaten silinmiş: what the list shows is old.
      if (e?.status === 404 || e?.status === 409) onDone(false);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal} title=${`${family.name}: mesajı sil`} onClose=${onClose}>
    <div class="note">
      <strong>${l.author}</strong> · ${l.time}${l.kind ? ` · ${l.kind}` : ''}
      ${l.text && html`<div style="white-space:pre-wrap;margin-top:4px">${l.text}</div>`}
      ${l.voice && html`<div style="margin-top:4px">${l.voice.label}</div>`}
      ${l.image && html`<img src=${l.image} alt="Silinecek fotoğraf" style="display:block;max-width:100%;max-height:160px;border-radius:6px;margin-top:6px" />`}
    </div>
    <label class="field"><span>Gerekçe * (3–300 karakter; denetim kaydına yazılır)</span><textarea rows="3" maxLength="300" value=${reason} onInput=${(e) => setReason(e.target.value)} placeholder="Ör. Hakaret"></textarea></label>
    <p class="muted">Ailede mesajın yerinde “Bu mesaj silindi” görünür; sabitlenmişse sabitten kalkar. Burada gri olarak kalır. Silme ailenin geçmişine (yalnız yönetim görür) ve denetim kaydına yazılır.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="danger" disabled=${busy} onClick=${save}>${busy ? 'Siliniyor…' : 'Mesajı sil'}</${Button}></div>
  </${Modal}>`;
}

// ---- Yönetimin işlemleri ------------------------------------------------------------------------------------------
function StatusForm({ family, onClose, onDone }) {
  const [v, setV] = useState({ status: family.status === 'active' ? 'restricted' : family.status, reason: family.status === 'active' ? '' : family.statusReason ?? '', until: toLocal(family.statusUntil) });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    // The datetime-local value is the browser's time; statusBody sends it as an ISO time.
    const body = statusBody(family.id, v);
    if (body.error) return fail(body.error);
    setBusy(true);
    const r = await act(() => post('/api/app/families/status', body));
    setBusy(false);
    if (r) onDone(`${family.name}: durum ${statusText(v.status)}`);
  };
  return html`<${Modal} title=${`${family.name}: durum`} onClose=${onClose}>
    ${STATUSES.map(([k, label, , meaning]) => html`<label class="row gap" style="align-items:flex-start;margin-bottom:8px;cursor:pointer">
      <input type="radio" name="family-status" checked=${v.status === k} onChange=${() => setV((x) => ({ ...x, status: k }))} />
      <span><strong>${label}</strong>${family.status === k ? ' (şimdiki)' : ''}<br /><small class="muted">${meaning}</small></span>
    </label>`)}
    ${v.status !== 'active' && html`
      <label class="field"><span>Gerekçe * (3–300 karakter; reise bildirimde yazılır)</span><textarea rows="3" maxLength="300" value=${v.reason} onInput=${set('reason')} placeholder="Ör. Duyuruda küfür"></textarea></label>
      <label class="field"><span>Bitiş (boş: yönetim açana kadar)</span><input type="datetime-local" value=${v.until} onInput=${set('until')} /></label>`}
    <p class="muted">Reis uygulamada bildirim alır. Bitiş zamanı gelince aile kendiliğinden açılır. Değişiklik ailenin geçmişine (yalnız yönetim görür) ve denetim kaydına yazılır.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : 'Kaydet'}</${Button}></div>
  </${Modal}>`;
}

function EditForm({ family, onClose, onDone }) {
  const fields = EDITABLE.filter(([k]) => k !== 'cover' || family.coverUrl);
  const [field, setField] = useState('announcement');
  const [value, setValue] = useState(editValue(family, 'announcement'));
  const [busy, setBusy] = useState(false);
  const [, name, min, max] = EDITABLE.find(([k]) => k === field);
  const pick = (k) => (setField(k), setValue(editValue(family, k)));
  const save = async () => {
    const body = editBody(family.id, field, value, field === 'cover' ? undefined : editValue(family, field));
    if (body.error) return fail(body.error);
    if (field === 'cover' && !confirm(`${family.name} ailesinin kapağı kaldırılsın mı? Aile yenisini yükleyebilir.`)) return;
    setBusy(true);
    const r = await act(() => post('/api/app/families/edit', body));
    setBusy(false);
    if (r) onDone(`${family.name}: ${editDone(field, body.value)}`);
  };
  return html`<${Modal} title=${`${family.name}: içerik düzelt`} onClose=${onClose}>
    <p class="muted" style="margin-top:0">Ailenin yazdığı uygunsuz bir metni yeniden yazın ya da silip boş bırakın; kapağı kaldırın. Aile adı boş kalamaz. Düzeltme ailenin geçmişine (yalnız yönetim görür) ve denetim kaydına yazılır.</p>
    <label class="field"><span>Alan</span>
      <select value=${field} onChange=${(e) => pick(e.target.value)}>${fields.map(([k, label]) => html`<option value=${k}>${label}</option>`)}</select>
    </label>
    ${field === 'cover'
      ? html`<p>Ailenin kapak resmi kaldırılır.</p>${family.coverUrl && html`<img src=${family.coverUrl} alt="Ailenin kapağı" style="max-width:100%;max-height:200px;border-radius:8px;border:1px solid var(--border)" />`}`
      : html`<label class="field"><span>${name} (${min ? `${min}–${max}` : `en çok ${max}`} karakter${min ? '' : '; boş: temizlenir'})</span>
          ${max > 60 ? html`<textarea rows="4" maxLength=${max} value=${value} onInput=${(e) => setValue(e.target.value)}></textarea>` : html`<input maxLength=${max} value=${value} onInput=${(e) => setValue(e.target.value)} />`}
          <small class="muted">${value.trim().length}/${max}${field === 'tag' ? ' · yalnızca harf ve rakam' : ''}${field === 'name' ? ' · açık ailelerde tekrar etmez' : ''}</small>
        </label>`}
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind=${field === 'cover' ? 'danger' : 'primary'} disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : field === 'cover' ? 'Kapağı kaldır' : 'Kaydet'}</${Button}></div>
  </${Modal}>`;
}

function LeaderForm({ family, no, onClose, onDone }) {
  const [text, setText] = useState(no ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const body = leaderBody(family.id, text);
    if (body.error) return fail(body.error);
    setBusy(true);
    const r = await act(() => post('/api/app/families/leader', body));
    setBusy(false);
    if (r) onDone(`${r.family?.leader?.name ?? 'Yeni reis'} artık ${family.name} ailesinin reisi`);
  };
  return html`<${Modal} title=${`${family.name}: reis ata`} onClose=${onClose}>
    <label class="field"><span>Yeni reisin ID’si</span><input value=${text} onInput=${(e) => setText(e.target.value)} placeholder="1005 7925 9012" title=${ID_HINT} /><small class="muted">${ID_HINT}</small></label>
    <p class="muted">Yeni reis bu ailenin üyesi olmalı. Şimdiki reis (varsa) boş olan en yüksek rütbeye iner (${RANKS.slice(1).map(([, l]) => l).join(', ')}); bekleyen devir teklifi geri alınır, liderlik sorunu kapanır. Yeni reis uygulamada bildirim alır.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy || !text.trim()} onClick=${save}>${busy ? 'Kaydediliyor…' : 'Reis yap'}</${Button}></div>
  </${Modal}>`;
}

function CreateFamily({ onClose, onSaved }) {
  return html`<${Modal} title="Aile oluştur" onClose=${onClose}>
    <p class="muted">Aile ücretsiz kurulur (kurma ücreti alınmaz). Kurucu ailenin reisi olur; zaten bir ailede olan kişi için kurulamaz. Aile adı 2–24 karakter, açık ailelerde tekrar etmez.</p>
    <${Form}
      submitLabel="Aileyi kur"
      onCancel=${onClose}
      fields=${[
        { name: 'name', label: 'Aile adı (2–24)', required: true },
        { name: 'founder', label: 'Kurucunun ID’si', required: true, hint: ID_HINT },
      ]}
      onSubmit=${async (v) => {
        const r = await act(async () => post('/api/app/families/create', { name: v.name.trim(), founder: await accountOf(v.founder) }));
        if (r) onSaved(r.family);
      }}
    />
  </${Modal}>`;
}
