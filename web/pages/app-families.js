// Aileler (the app's families.mjs and family-admin.mjs; Aile Faz 1, 29 Nov 2026). Genel bakış: the families at a glance
// and the minute's count now. Aileler: the open families (searched on the app's server by name, Aile ID or the
// leader's 12-digit ID; by status; only the ones with a problem), 100 at a time. A family's window: its profile,
// members with rank and last seen, its history (who sees each row in the app), a handover waiting for an answer, its
// reports; staff change its status or rewrite what it wrote (Şikâyetler's staff, app.complaints) and name its leader
// (app.users). A family founded by staff for a person, free (no founding fee): the founder leads it. Aile Faz 2: the
// window's Sohbet tab (app.complaints) reads the family's chat with its deleted lines and deletes a line with a reason.
// Aile Faz 3 (the app's family-score.mjs), with the page's own permission (app.users): the window's Puanlar tab (the
// family's level, experience and union points, every score movement with its source; a correction with a reason, a
// movement taken back with a reason) and the page's Görevler tab (Görev merkezi's tasks: added, changed, on or off).
// Aile Faz 4 (the app's family-compete.mjs), with the page's permission too: the page's Mücadeleler tab (Aile
// Mücadelesi between two families: status, days, score and its parts, a dispute and who wrote it; a finished or
// disputed result kept or voided, a challenge stopped, each with a reason).
// Aile Faz 5 (the app's family-eco.mjs), with the page's permission too: the page's Koleksiyon tab (the collection's
// pieces, the family's and the members': added, changed, on or off) and the window's Koleksiyon ve Anıt tab (the pieces
// the family and its members hold or held, one given or taken back with a reason, a member's by their 12-digit ID; its
// Birlik Anıtı months and when each stage came).
// Aile Faz 6 (the app's family-guard.mjs), with the page's permission too: the page's Şüpheli tab (the hourly scan's
// flags: what was seen, who, which family, the person's appeal; held, released, points taken back or cleared, each
// with a reason; the scan run now) and the overview's count of them.
// The words and the checks are web/family-view.js's. People by their 12-digit ID, never the account's internal id.
import { Button, Card, ID_HINT, Kpi, Loading, Modal, Page, Table, Tabs, Form, accountOf, act, get, html, num, post, showError, toast, useApi, useApp, useEffect, useRef, useState } from '../lib.js';
import {
  CHALLENGE_FILTERS,
  CHESTS,
  EDITABLE,
  EMBLEMS,
  COLORS,
  ICON_ART,
  ITEM_SCOPES,
  RANKS,
  HELD_TEXT,
  REVERSE_DAYS,
  STAGES,
  STATUSES,
  SUSPICION_ACTIONS,
  SUSPICION_FILTERS,
  SUSPICION_KINDS,
  SUSPICION_REOPEN_DAYS,
  TASK_SCOPES,
  UNSEEN_DAYS,
  accessText,
  afterCorrect,
  agoText,
  appendRows,
  artError,
  artOf,
  challengeActions,
  challengeDates,
  challengeDone,
  challengeQuery,
  challengeScore,
  challengeStatusOf,
  chatAuthor,
  chatDeleteBody,
  chatLine,
  chatQuery,
  closedText,
  conditionsText,
  correctBody,
  correctDone,
  countsMembers,
  datesText,
  daysSince,
  daysText,
  decideBody,
  decideDone,
  decisionText,
  disputeOf,
  disputeWindowText,
  editBody,
  editDone,
  ecoOffText,
  editValue,
  goalText,
  grantOptions,
  hasRequirement,
  heldEvent,
  holds,
  intOf,
  itemBody,
  itemDaysText,
  itemForm,
  itemKindText,
  itemScopeText,
  itemToggleBody,
  keepsText,
  kindOptions,
  kindText,
  leaderBody,
  listQuery,
  logDetail,
  mayDeleteLine,
  mayReverse,
  mayRevokePiece,
  memberGrantOptions,
  memberHolds,
  memberOwnedMoreText,
  memberOptions,
  memberState,
  memberWho,
  metricOptions,
  monumentQuery,
  monumentRow,
  oldestLine,
  overviewCards,
  ownedSourceText,
  ownedState,
  ownedUntilText,
  partsRows,
  personText,
  pieceBody,
  pieceStyle,
  rankText,
  resolveBody,
  reverseBody,
  reversedText,
  rewardText,
  scopeOf,
  scoreNote,
  scoreQuery,
  scoreSummary,
  scanDone,
  scoreWho,
  sideText,
  signed,
  slotsText,
  sourceOptions,
  sourceText,
  statusBody,
  statusOf,
  statusText,
  suspicionActions,
  suspicionCountsText,
  suspicionDecidedText,
  suspicionDetail,
  suspicionFamilyText,
  suspicionKindText,
  suspicionQuery,
  suspicionsMoreText,
  suspicionStatusOf,
  stopBody,
  taskBody,
  taskForm,
  taskMetricText,
  taskScopeText,
  taskState,
  toggleBody,
  warnings,
  wearable,
  when,
  windowTabs,
  withItemScope,
  withScope,
  withSource,
  wornAs,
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
  // Şüpheli's state filter: the overview's card opens the tab on it.
  const [suspicion, setSuspicion] = useState('');
  // After a change (a status, a leader, a new family, the count) the overview and the list read again.
  const [tick, setTick] = useState(0);
  const changed = () => setTick((t) => t + 1);
  const show = (f) => (Object.hasOwn(f, 'suspicions') ? (setSuspicion(f.suspicions), setTab('suspicions')) : (setFilter({ ...NO_FILTER, ...f }), setTab('list')));
  return html`<${Page}
    title="Aileler"
    subtitle="Uygulamadaki aileler: genel bakış, liste, her ailenin üyeleri, geçmişi, puanları, koleksiyonu ve Birlik Anıtı; ailelerin görevleri, mücadeleleri, koleksiyon parçaları ve hile taramasının şüpheli kayıtları. Yönetim ailenin durumunu değiştirebilir (kısıtlı, askıda), yazdıklarını düzeltebilir, reis atayabilir, puanını düzeltebilir, mücadele itirazına karar verebilir, aileye ve üyesine parça verip geri alabilir, hile taramasının bulduklarına karar verebilir ve bir kişi için ücretsiz aile kurabilir."
    actions=${can('app.users') && html`<${Button} kind="primary" onClick=${() => setCreate(true)}>+ Aile oluştur</${Button}>`}
  >
    <${Tabs} tabs=${[['overview', 'Genel bakış'], ['list', 'Aileler'], ['tasks', 'Görevler'], ['challenges', 'Mücadeleler'], ['collection', 'Koleksiyon'], ['suspicions', 'Şüpheli']]} value=${tab} onChange=${setTab} />
    ${tab === 'overview' && html`<${Overview} tick=${tick} onShow=${show} onCounted=${changed} />`}
    ${tab === 'list' && html`<${FamilyList} tick=${tick} filter=${filter} setFilter=${setFilter} onOpen=${(f) => setOpen(f.id)} />`}
    ${tab === 'tasks' && html`<${FamilyTasks} />`}
    ${tab === 'challenges' && html`<${FamilyChallenges} onOpenFamily=${setOpen} />`}
    ${tab === 'collection' && html`<${FamilyItems} />`}
    ${tab === 'suspicions' && html`<${FamilySuspicions} status=${suspicion} setStatus=${setSuspicion} onOpenFamily=${setOpen} />`}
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
      <p class="muted" style="margin:0;flex:1">Üye, bu haftanın hediyesi, 7 günde görünen ve 7 günde katılan sayıları uygulamanın sunucusunda her dakika sayılır; diğerleri o anın sayısıdır. Bir karta tıklamak listeyi o süzgeçle açar; Şüpheli kartı Şüpheli sekmesini.</p>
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
  // Aile: profile, members, history. Sohbet (Şikâyetler's staff): the family's chat, deleted lines too. Puanlar
  // (Kullanıcılar'): the family's level and score movements. Koleksiyon ve Anıt (Kullanıcılar'): its pieces, its Anıt.
  const [view, setView] = useState('family');
  const tabs = windowTabs(can);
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
      ${tabs.length > 1 && html`<${Tabs} tabs=${tabs} value=${view} onChange=${setView} />`}
      ${view === 'chat' && can('app.complaints')
        ? html`<${FamilyChat} family=${x.family} onDeleted=${d.reload} />`
        : view === 'score' && can('app.users')
          ? html`<${FamilyScore} family=${x.family} members=${x.members} live=${live} onChanged=${d.reload} />`
          : view === 'collection' && can('app.users')
            ? html`<${FamilyCollection} family=${x.family} members=${x.members} live=${live} onChanged=${d.reload} />`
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

// ---- Puanlar (Aile Faz 3) -----------------------------------------------------------------------------------------
/** The score's pages from the newest until the movement `until` is there again (or none is left older). */
async function scorePages(id, until) {
  let events = [];
  let more = false;
  let before = null;
  let family = null;
  do {
    const d = await get(scoreQuery(id, before));
    family ??= d.family;
    events = appendRows(events, d.events);
    more = d.more;
    before = oldestLine(events);
  } while (more && until && before && Number(before) > Number(until));
  return { family, events, more };
}

/** A movement's source as the app names it; staff's corrections and the transition's starting experience stand out. */
const Source = ({ e }) => (e.metric === 'staff' ? html`<span class="badge warn">${e.label}</span>` : e.metric === 'seed' ? html`<span class="badge info">${e.label}</span>` : e.metric === 'decay' ? html`<span class="badge bad">${e.label}</span>` : e.label ?? e.metric);

/**
 * The family's points as Kullanıcılar' staff see them: its level (Lv.N and the level's name), experience (AXP) and the
 * next step, union points (ABP); every movement newest first with its source, the ones taken back greyed with when
 * and why. "Puan düzelt" and "Geri al" (a family still open), each with a reason; after either it reads again as far
 * back as was shown, and the window's family too (its level and capacity).
 */
function FamilyScore({ family, members, live, onChanged }) {
  const { can } = useApp();
  const may = can('app.users') && live;
  const [score, setScore] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  // { kind: 'correct' } or { kind: 'reverse', event }.
  const [form, setForm] = useState(null);
  // The oldest movement shown: reading again keeps the older pages loaded.
  const oldest = useRef(null);
  useEffect(() => {
    let alive = true;
    setScore((s) => ({ ...s, loading: true, error: null }));
    scorePages(family.id, oldest.current).then(
      (data) => alive && ((oldest.current = oldestLine(data.events)), setScore({ data, error: null, loading: false })),
      (error) => alive && setScore({ data: null, error, loading: false }),
    );
    return () => (alive = false);
  }, [family.id, tick]);
  const older = async () => {
    setBusy(true);
    try {
      const d = score.data;
      const page = await get(scoreQuery(family.id, oldestLine(d.events)));
      const events = appendRows(d.events, page.events);
      oldest.current = oldestLine(events);
      setScore({ data: { family: d.family, events, more: page.more }, error: null, loading: false });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const done = (message) => {
    setForm(null);
    if (message) toast(message);
    setTick((t) => t + 1);
    onChanged();
  };
  return html`<${Loading} state=${score}>${(d) => {
    const s = scoreSummary(d.family);
    return html`
      ${s.off && html`<div class="note warn">${s.off}. Uygulama şimdilik puan yazmıyor; ailenin uygulamadaki seviyesi bugünkü hediye gücünden geliyor. Aşağıdaki seviye deneyime (AXP) göre, açılınca geçerli olacak olan.</div>`}
      <div class="kpis">
        <${Kpi} label="Seviye" value=${s.level} sub=${s.levelName} />
        <${Kpi} label="Deneyim (AXP)" value=${s.xp} sub=${s.nextStep} />
        <${Kpi} label="Birlik puanı (ABP)" value=${s.abp} sub="görevlerden; ailenin ortak puanı" />
      </div>
      ${s.seeded && html`<p class="muted" style="margin-top:0">${s.seeded} (bugünkü üyelerini alacak seviyenin alt sınırı).</p>`}
      <${Card} title="Puan hareketleri" actions=${may && html`<${Button} kind="primary" onClick=${() => setForm({ kind: 'correct' })}>Puan düzelt</${Button}>`}>
        <p class="muted" style="margin-top:0">Yeniden eskiye, 100’er satır. AKP: üyenin katkısı; AXP: ailenin deneyimi; ABP: ailenin birlik puanı. Geri alınan hareketler gri kalır (ne zaman, neden). “bekliyor”: kişinin puanları Şüpheli sekmesinde bekletilirken yazıldı, toplamlara henüz eklenmedi.</p>
        <${Table}
          dense
          empty="Puan hareketi yok"
          rows=${d.events}
          rowProps=${(e) => (e.reversed ? { class: 'muted' } : {})}
          columns=${[
            { key: 'at', label: 'Zaman', render: (e) => when(e.at) },
            { key: 'person', label: 'Kim', render: (e) => (e.person ? html`<${Who} p=${e.person} />` : html`<em>${scoreWho(e)}</em>`) },
            { key: 'label', label: 'Kaynak', render: (e) => html`<${Source} e=${e} />${heldEvent(e) ? html` <span class="badge warn" title=${HELD_TEXT}>bekliyor</span>` : ''}` },
            { key: 'akp', label: 'AKP', align: 'right', render: (e) => signed(e.akp) },
            { key: 'axp', label: 'AXP', align: 'right', render: (e) => signed(e.axp) },
            { key: 'abp', label: 'ABP', align: 'right', render: (e) => signed(e.abp) },
            { key: 'reason', label: 'Gerekçe / yapan', render: (e) => html`<span style="white-space:pre-wrap">${scoreNote(e) || html`<span class="muted">—</span>`}</span>${e.reversed ? html`<br /><small>${reversedText(e)}</small>` : ''}` },
            ...(may ? [{ key: 'act', label: '', render: (e) => (mayReverse(e, may) ? html`<${Button} kind="ghost" onClick=${() => setForm({ kind: 'reverse', event: e })}>Geri al</${Button}>` : '') }] : []),
          ]}
        />
        ${d.more && html`<div class="row gap end"><${Button} onClick=${older} disabled=${busy}>${busy ? 'Yükleniyor…' : 'Daha eski'}</${Button}></div>`}
      </${Card}>
      ${form?.kind === 'correct' && html`<${ScoreCorrect} family=${family} score=${d.family} members=${members} onClose=${() => setForm(null)} onDone=${done} />`}
      ${form?.kind === 'reverse' && html`<${ScoreReverse} family=${family} event=${form.event} onClose=${() => setForm(null)} onDone=${done} />`}`;
  }}</${Loading}>`;
}

/** Staff's correction: the family's AXP and ABP, a member's AKP (by their 12-digit ID), up or down, with a reason. */
function ScoreCorrect({ family, score, members, onClose, onDone }) {
  const [v, setV] = useState({ axp: '', abp: '', user: '', akp: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const typed = String(v.user).replace(/\D/g, '');
  const member = typed.length === 12 ? members.find((m) => m.no === typed) : null;
  const after = afterCorrect(score, { axp: intOf(v.axp) || 0, abp: intOf(v.abp) || 0 });
  const save = async () => {
    const body = correctBody(family.id, v);
    if (body.error) return fail(body.error);
    setBusy(true);
    const r = await act(() => post('/api/app/families/score', body));
    setBusy(false);
    if (r) onDone(`${family.name}: ${correctDone(body)}`);
  };
  return html`<${Modal} title=${`${family.name}: puan düzelt`} onClose=${onClose}>
    <p class="muted" style="margin-top:0">Eksi sayı düşürür (ör. −500); boş bırakılan puan değişmez. Toplamlar sıfırın altına inmez. AKP üyenin katkısını değiştirir, ailenin deneyimini değil: gerekiyorsa AXP’yi de yazın.</p>
    <div class="form"><div class="grid2">
      <label class="field"><span>AXP: ailenin deneyimi (şimdi ${num(score.xp)})</span><input inputmode="numeric" value=${v.axp} onInput=${set('axp')} placeholder="ör. 500 ya da −500" /></label>
      <label class="field"><span>ABP: birlik puanı (şimdi ${num(score.abp)})</span><input inputmode="numeric" value=${v.abp} onInput=${set('abp')} placeholder="ör. 50" /></label>
      <label class="field"><span>Üyenin ID’si (AKP için; isteğe bağlı)</span><input list="family-score-members" value=${v.user} onInput=${set('user')} placeholder="1005 7925 9012" title=${ID_HINT} />
        <datalist id="family-score-members">${members.filter((m) => m.no).map((m) => html`<option value=${m.no}>${m.name} · ${rankText(m.rank)}</option>`)}</datalist>
        <small class=${typed.length === 12 && !member ? '' : 'muted'} style=${typed.length === 12 && !member ? 'color:var(--warn)' : ''}>${member ? `${member.name} · ${rankText(member.rank)}` : typed.length === 12 ? 'Bu ID ailenin üyeleri arasında yok' : '12 haneli ID; listeden de seçilir'}</small>
      </label>
      <label class="field"><span>AKP: üyenin katkısı</span><input inputmode="numeric" value=${v.akp} onInput=${set('akp')} placeholder="ör. 20 ya da −20" /></label>
      <label class="field wide"><span>Gerekçe * (3–300 karakter; denetim kaydına yazılır)</span><textarea rows="3" maxLength="300" value=${v.reason} onInput=${set('reason')} placeholder="Ör. Etkinlik ödülü elle yazıldı"></textarea></label>
    </div></div>
    ${(after.xp !== Number(score.xp) || after.abp !== Number(score.abp)) && html`<div class="note">Sonra: AXP ${num(score.xp)} → ${num(after.xp)} · ABP ${num(score.abp)} → ${num(after.abp)}</div>`}
    <p class="muted">Düzeltme puan hareketlerinde “Yönetim düzeltmesi” olarak görünür ve geri alınabilir; uygulamanın denetim kaydına yazılır.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : 'Düzelt'}</${Button}></div>
  </${Modal}>`;
}

/** Takes one movement back with a reason (3–300 characters). Gone or taken back meanwhile: the app's sentence, and the list reads again. */
function ScoreReverse({ family, event, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const body = reverseBody(event.id, reason);
    if (body.error) return fail(body.error);
    setBusy(true);
    try {
      await post('/api/app/families/score/reverse', body);
      onDone('Puan hareketi geri alındı');
    } catch (e) {
      showError(e);
      // 404 Bu puan hareketi yok, 409 Bu puan hareketi zaten geri alınmış: what the list shows is old.
      if (e?.status === 404 || e?.status === 409) onDone(null);
    } finally {
      setBusy(false);
    }
  };
  const points = [['AKP', event.akp], ['AXP', event.axp], ['ABP', event.abp]].filter(([, n]) => n).map(([k, n]) => `${k} ${signed(n)}`).join(' · ');
  return html`<${Modal} title=${`${family.name}: puan hareketini geri al`} onClose=${onClose}>
    <div class="note">
      <strong>${event.label}</strong> · ${when(event.at)} · ${scoreWho(event)}
      <div style="margin-top:4px">${points || '—'}</div>
      ${scoreNote(event) && html`<div style="margin-top:4px;white-space:pre-wrap">${scoreNote(event)}</div>`}
      ${heldEvent(event) && html`<div style="margin-top:4px"><span class="badge warn">bekliyor</span></div>`}
    </div>
    <label class="field"><span>Gerekçe * (3–300 karakter; denetim kaydına yazılır)</span><textarea rows="3" maxLength="300" value=${reason} onInput=${(e) => setReason(e.target.value)} placeholder="Ör. Sohbette tekrar eden mesajlarla puan toplama"></textarea></label>
    ${heldEvent(event)
      ? html`<p class="muted">Bu hareket bekliyor: kişinin puanları Şüpheli sekmesinde bekletilirken yazıldı, toplamlara hiç eklenmedi. Geri almak onu iptal eder (serbest bırakılınca eklenmez); ailenin deneyimi, birlik puanı ve üyenin katkısı değişmez.${event.metric === 'task' ? ' Görevin ödülü alınmış sayılmaya devam eder: bu dönem yeniden alınamaz.' : ''} Satır burada gri kalır. Geri alma uygulamanın denetim kaydına yazılır.</p>`
      : html`<p class="muted">Ailenin deneyimi, birlik puanı ve üyenin katkısı bu hareketin verdiği kadar geri gider (sıfırın altına inmez; eksi bir düzeltmeyi geri almak puanı geri verir).${event.metric === 'task' ? ' Görevin ödülü alınmış sayılmaya devam eder: bu dönem yeniden alınamaz.' : ''} Satır burada gri kalır. Geri alma uygulamanın denetim kaydına yazılır.</p>`}
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="danger" disabled=${busy} onClick=${save}>${busy ? 'Geri alınıyor…' : 'Geri al'}</${Button}></div>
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

// ---- Görevler (Aile Faz 3) ----------------------------------------------------------------------------------------
/**
 * Görev merkezi's tasks, every definition (switched off ones too), as the app orders them: added, changed and switched
 * on or off by Kullanıcılar' staff. The app writes a task whole, so switching one sends it as it is, `active` flipped.
 */
function FamilyTasks() {
  const { can } = useApp();
  const may = can('app.users');
  const t = useApi('/api/app/families/tasks');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(null);
  const toggle = async (task) => {
    if (task.active && !confirm(`“${task.name}” kapatılsın mı? Üyeler Görev merkezinde görmez; alınmış ödüller kalır.`)) return;
    setBusy(task.id);
    const r = await act(() => post('/api/app/families/tasks', toggleBody(task)), `${task.name} ${task.active ? 'kapatıldı' : 'açıldı'}`);
    setBusy(null);
    if (r) t.reload();
  };
  return html`<${Loading} state=${t}>${(d) => html`
    <div class="row gap wrap" style="align-items:center;margin-bottom:10px">
      <p class="muted" style="margin:0;flex:1">Ailelerin Görev merkezindeki görevler; uygulamada Aile ve ilişki › Aile gelişimi açıkken görünür. Günlük, haftalık ve özel dönem görevi her üyenin kendisinin: ödülü katkı puanı (AKP; aileye deneyim olarak da yazılır, bir günde en çok Canlı ayarlar’daki “Günlük sınır: Görev tamamlama” kadar) ve isteğe bağlı birlik puanı (ABP). Ortak görev ailenin birlikte: ödülü yalnız birlik puanı, dönemde bir kez.</p>
      ${may && html`<${Button} kind="primary" onClick=${() => setForm({ task: null })}>+ Görev ekle</${Button}>`}
    </div>
    <${Table}
      empty="Görev yok"
      rows=${d.tasks}
      rowProps=${(x) => (x.active ? {} : { class: 'muted' })}
      columns=${[
        { key: 'name', label: 'Görev', render: (x) => html`<strong>${x.name}</strong> <small class="muted num">${x.id}</small>${x.description ? html`<br /><small class="muted">${x.description}</small>` : ''}` },
        { key: 'scope', label: 'Tür', render: (x) => taskScopeText(x.scope) },
        { key: 'metric', label: 'Ölçü', render: (x) => taskMetricText(x.metric) },
        { key: 'goal', label: 'Hedef', render: (x) => goalText(x) },
        { key: 'reward', label: 'Ödül', render: (x) => rewardText(x) },
        { key: 'minMembers', label: 'En az üye', align: 'right', render: (x) => (x.minMembers ? num(x.minMembers) : '—') },
        { key: 'dates', label: 'Tarihler', render: (x) => datesText(x) },
        { key: 'active', label: 'Aktif', render: (x) => {
          const [label, tone] = taskState(x);
          return html`<span class=${`badge ${tone}`}>${label}</span>`;
        } },
        ...(may ? [{ key: 'act', label: '', render: (x) => html`<span class="row gap" style="gap:4px;flex-wrap:nowrap">
          <${Button} kind="ghost" onClick=${() => setForm({ task: x })}>Düzenle</${Button}>
          <${Button} kind="ghost" disabled=${busy === x.id} onClick=${() => toggle(x)}>${x.active ? 'Kapat' : 'Aç'}</${Button}>
        </span>` }] : []),
      ]}
    />
    ${form && html`<${TaskForm} task=${form.task} tasks=${d.tasks} metrics=${d.metrics} onClose=${() => setForm(null)} onSaved=${(task, added) => (setForm(null), toast(`${task.name} ${added ? 'eklendi' : 'kaydedildi'}`), t.reload())} />`}`}</${Loading}>`;
}

/** Adds a task or changes one; its code doesn't change (the task's key: the rewards taken hang on it). */
function TaskForm({ task, tasks, metrics, onClose, onSaved }) {
  // The dates as datetime-local values (the browser's time); taskBody sends them as ISO times.
  const [v, setV] = useState(() => taskForm(task, toLocal));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const shared = v.scope === 'family';
  const special = v.scope === 'special';
  const scope = TASK_SCOPES.find(([k]) => k === v.scope);
  const goal = intOf(v.goal);
  const save = async () => {
    const body = taskBody(v, { taken: task ? [] : tasks.map((x) => x.id) });
    if (body.error) return fail(body.error);
    setBusy(true);
    const r = await act(() => post('/api/app/families/tasks', body));
    setBusy(false);
    if (r) onSaved(r.task ?? body, !task);
  };
  return html`<${Modal} title=${task ? `Görev: ${task.name}` : 'Görev ekle'} wide onClose=${onClose}>
    <div class="form"><div class="grid2">
      <label class="field"><span>Görev kodu * (2–32: küçük harf, rakam, - ya da _)</span><input value=${v.id} onInput=${set('id')} disabled=${!!task} placeholder="ör. gunluk-sohbet" />${task && html`<small class="muted">Kod değişmez: alınmış ödüller ona bağlı.</small>`}</label>
      <label class="field"><span>Ad * (2–60 karakter)</span><input maxLength="60" value=${v.name} onInput=${set('name')} placeholder="ör. Ailene yaz" /></label>
      <label class="field wide"><span>Açıklama (en çok 200 karakter; Görev merkezinde görünür)</span><input maxLength="200" value=${v.description} onInput=${set('description')} placeholder="ör. Aile sohbetinde 3 mesaj yaz" /></label>
      <label class="field"><span>Tür</span>
        <select value=${v.scope} onChange=${(e) => setV((x) => withScope(x, e.target.value, metrics))}>${TASK_SCOPES.map(([k, label]) => html`<option value=${k}>${label}</option>`)}</select>
        <small class="muted">${scope?.[2]}</small>
      </label>
      <label class="field"><span>Ölçü</span>
        <select value=${v.metric} onChange=${set('metric')}>${metricOptions(metrics, v.scope).map(([k, label]) => html`<option value=${k}>${label}</option>`)}</select>
        ${shared && html`<small class="muted">Üye sayan ölçüler (… üye sayısı) bugün hedefe ulaşan üyeleri sayar; diğerleri üyelerin bugünkü toplamını.</small>`}
      </label>
      <label class="field"><span>Hedef * (1–1.000.000)</span><input type="number" min="1" max="1000000" step="1" value=${v.goal} onInput=${set('goal')} /><small class="muted">${goal > 0 ? goalText({ metric: v.metric, goal, each: intOf(v.each) }) : ''}</small></label>
      ${countsMembers(v.metric) && html`<label class="field"><span>Kişi başı hedef (1–100.000: her üyenin o gün en az)</span><input type="number" min="1" max="100000" step="1" value=${v.each} onInput=${set('each')} />${v.metric === 'members_visit' && html`<small class="muted">Merkeze uğramak günde bir sayılır: 1 bırakın.</small>`}</label>`}
      <label class="field"><span>Katkı puanı ödülü (AKP, 0–1.000)</span><input type="number" min="0" max="1000" step="1" value=${v.akp} onInput=${set('akp')} disabled=${shared} />${shared && html`<small class="muted">Ortak görev kişiye katkı puanı vermez.</small>`}</label>
      <label class="field"><span>Birlik puanı ödülü (ABP, 0–100.000)</span><input type="number" min="0" max="100000" step="1" value=${v.abp} onInput=${set('abp')} /></label>
      <label class="field"><span>En az üye (0–1.000; 0: sınır yok)</span><input type="number" min="0" max="1000" step="1" value=${v.minMembers} onInput=${set('minMembers')} /><small class="muted">Ailede bundan az üye varken ödül alınamaz.</small></label>
      <label class="field"><span>Sıra (0–10.000; küçük önce)</span><input type="number" min="0" max="10000" step="1" value=${v.sort} onInput=${set('sort')} /></label>
      <label class="field"><span>Başlangıç${special ? ' *' : ' (boş: hemen)'}</span><input type="datetime-local" value=${v.startsAt} onInput=${set('startsAt')} /></label>
      <label class="field"><span>Bitiş${special ? ' *' : ' (boş: süresiz)'}</span><input type="datetime-local" value=${v.endsAt} onInput=${set('endsAt')} /></label>
      <label class="field inline wide"><span>Aktif (Görev merkezinde görünür)</span><input type="checkbox" checked=${v.active} onChange=${(e) => setV((x) => ({ ...x, active: e.target.checked }))} /></label>
    </div></div>
    <p class="muted">Değişiklik hemen geçerli olur; alınmış ödüller kalır. Kayıt uygulamanın denetim kaydına yazılır.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : task ? 'Kaydet' : 'Görevi ekle'}</${Button}></div>
  </${Modal}>`;
}

// ---- Mücadeleler (Aile Faz 4) -------------------------------------------------------------------------------------
/** A side: its name and tag, its Aile ID; the winner marked. */
const Side = ({ s, won }) => html`${won ? html`<strong>${s.name || 'Aile'}</strong> <span title="Kazanan">🏆</span>` : s.name || 'Aile'}${s.tag ? html` <span class="badge">${s.tag}</span>` : ''}<br /><small class="muted num">Aile ID ${s.id}</small>`;
const ChallengeBadge = ({ c }) => {
  const [, label, tone, meaning] = challengeStatusOf(c.status);
  return html`<span class=${`badge ${tone}`} title=${meaning}>${label}</span>`;
};
/** "120 – 95", the winner's number bold; under it live, a draw, the winner or a voided result. */
const Score = ({ c }) => {
  const s = challengeScore(c);
  if (!s) return html`<span class="muted">—</span>`;
  return html`<span class="num">${s.winner === 'from' ? html`<strong>${s.from}</strong>` : s.from} – ${s.winner === 'to' ? html`<strong>${s.to}</strong>` : s.to}</span>${s.note ? html`<br /><small class="muted">${s.note}</small>` : ''}`;
};

/**
 * Aile Mücadelesi between two families as Kullanıcılar' staff see it: the app's newest 100, disputed first, by status;
 * a row opens the challenge (both sides' parts). A finished or disputed result kept or voided, a challenge stopped,
 * each with a reason; after it the list reads again, and the window shows the challenge as it is now.
 */
function FamilyChallenges({ onOpenFamily }) {
  const { can } = useApp();
  const may = can('app.users');
  const [status, setStatus] = useState('');
  const list = useApi(challengeQuery(status));
  // The challenge open (by id: read again from the list after a decision) and the decision asked: { kind, challenge }.
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);
  const done = (kind) => {
    setForm(null);
    if (kind) toast(challengeDone(kind));
    list.reload();
  };
  return html`
    <div class="row gap wrap" style="align-items:center;margin-bottom:10px">
      <p class="muted" style="margin:0;flex:1">Ailelerin Aile Mücadeleleri (uygulamada Sıralama › Mücadele): son 100, itiraz edilenler önce. Puan, mücadele günlerinde üyelerin yaptıklarından; sürende canlı, bitende son puan. Bitince kazanana deneyim, prestij ve “Mücadele galibi” rozeti, diğerine katılım deneyimi yazılır; aileler itiraz süresi içinde itiraz edebilir. Ayrıntı için satıra tıklayın.</p>
      <select value=${status} aria-label="Durum" onChange=${(e) => (setStatus(e.target.value), setOpen(null))}>
        ${CHALLENGE_FILTERS.map(([k, label]) => html`<option value=${k}>${label}</option>`)}
      </select>
      <${Button} onClick=${list.reload} disabled=${list.loading}>Yenile</${Button}>
    </div>
    <${Loading} state=${list}>${(d) => {
      const c = open ? d.challenges.find((x) => x.id === open) : null;
      return html`
        <${Table}
          empty=${status ? 'Bu durumda mücadele yok' : 'Mücadele yok'}
          onRow=${(x) => setOpen(x.id)}
          rows=${d.challenges}
          columns=${[
            { key: 'from', label: 'Davet eden', render: (x) => html`<${Side} s=${x.from} won=${challengeScore(x)?.winner === 'from'} />` },
            { key: 'to', label: 'Davet edilen', render: (x) => html`<${Side} s=${x.to} won=${challengeScore(x)?.winner === 'to'} />` },
            { key: 'status', label: 'Durum', render: (x) => html`<${ChallengeBadge} c=${x} />` },
            { key: 'dates', label: 'Tarihler', render: (x) => html`${challengeDates(x)}<br /><small class="muted">${daysText(x)}</small>` },
            { key: 'score', label: 'Puan', render: (x) => html`<${Score} c=${x} />` },
            { key: 'dispute', label: 'İtiraz / karar', render: (x) => {
              const p = disputeOf(x);
              const decided = decisionText(x);
              if (!p && !decided) return html`<span class="muted">—</span>`;
              return html`${p && html`<div style="white-space:pre-wrap;max-width:320px">${p.text}</div><small class="muted">${p.by} · ${p.at}</small>`}${p && decided ? html`<br />` : ''}${decided && html`<small class="muted">${decided}</small>`}`;
            } },
          ]}
        />
        ${c && html`<${ChallengeDetail} c=${c} may=${may} onClose=${() => setOpen(null)} onAct=${(kind) => setForm({ kind, challenge: c })} onOpenFamily=${onOpenFamily} />`}
        ${form && html`<${ChallengeDecision} kind=${form.kind} c=${form.challenge} onClose=${() => setForm(null)} onDone=${done} />`}`;
    }}</${Loading}>`;
}

/** One challenge: its status, days and dates, both families, the score's parts side by side, a dispute, staff's decision. */
function ChallengeDetail({ c, may, onClose, onAct, onOpenFamily }) {
  const [, label, tone, meaning] = challengeStatusOf(c.status);
  const s = challengeScore(c);
  const rows = partsRows(c);
  const p = disputeOf(c);
  const decided = decisionText(c);
  const until = disputeWindowText(c);
  const a = challengeActions(c, may);
  const cell = (v, bold) => (v === null ? '—' : bold ? html`<strong>${num(v)}</strong>` : num(v));
  return html`<${Modal} title=${`Aile Mücadelesi: ${c.from.name || 'Aile'} – ${c.to.name || 'Aile'}`} wide onClose=${onClose}>
    <div class="kpis">
      <${Kpi} label="Durum" value=${label} tone=${tone === 'bad' || tone === 'ok' ? tone : ''} sub=${meaning} />
      <${Kpi} label="Süre" value=${daysText(c)} sub=${challengeDates(c)} />
      <${Kpi} label="Puan" value=${s ? s.text : '—'} sub=${s?.note || (c.status === 'pending' || c.status === 'scheduled' ? 'başlayınca sayılır' : '')} />
      <${Kpi} label="Davet" value=${when(c.createdAt).slice(0, 10)} sub=${when(c.createdAt).slice(11)} />
    </div>
    ${p && html`<div class=${`note ${c.status === 'disputed' ? 'bad' : ''}`}><strong>İtiraz</strong> · ${p.by} · ${p.at}<div style="white-space:pre-wrap;margin-top:4px">${p.text}</div></div>`}
    ${decided && html`<div class="note">${decided}</div>`}
    ${until && html`<p class="muted">${until}</p>`}
    <${Card} title="Aileler">
      <dl class="kv">
        <dt>Davet eden</dt><dd>${sideText(c.from)}${s?.winner === 'from' ? ' 🏆' : ''} <${Button} kind="ghost" onClick=${() => onOpenFamily(c.from.id)}>Aileyi aç</${Button}></dd>
        <dt>Davet edilen</dt><dd>${sideText(c.to)}${s?.winner === 'to' ? ' 🏆' : ''} <${Button} kind="ghost" onClick=${() => onOpenFamily(c.to.id)}>Aileyi aç</${Button}></dd>
      </dl>
    </${Card}>
    <${Card} title="Puanın parçaları">
      ${rows.length
        ? html`<${Table}
            dense
            rows=${rows}
            columns=${[
              { key: 'label', label: 'Parça', render: (r) => (r.key === 'total' ? html`<strong>${r.label}</strong>` : html`${r.label}${r.how ? html`<br /><small class="muted">${r.how}</small>` : ''}`) },
              { key: 'from', label: c.from.name || 'Davet eden', align: 'right', render: (r) => cell(r.from, r.key === 'total' && s?.winner === 'from') },
              { key: 'to', label: c.to.name || 'Davet edilen', align: 'right', render: (r) => cell(r.to, r.key === 'total' && s?.winner === 'to') },
            ]}
          />`
        : html`<p class="muted" style="margin:0">${c.status === 'pending' || c.status === 'scheduled' ? 'Puan mücadele başlayınca sayılır.' : 'Puan yok: mücadele başlamadan bitti.'}</p>`}
    </${Card}>
    ${(a.keep || a.void || a.cancel) && html`<div class="row gap end">
      ${a.keep && html`<${Button} kind="primary" onClick=${() => onAct('keep')}>Sonuç geçerli</${Button}>`}
      ${a.void && html`<${Button} kind="danger" onClick=${() => onAct('void')}>Geçersiz say</${Button}>`}
      ${a.cancel && html`<${Button} kind="danger" onClick=${() => onAct('cancel')}>Durdur</${Button}>`}
    </div>`}
  </${Modal}>`;
}

/** What each decision says: the dialog's title word, the button, the reason's hint. */
const DECISIONS = {
  keep: { title: 'sonuç geçerli', button: 'Sonuç geçerli', reason: 'Gerekçe * (3–300 karakter; denetim kaydına yazılır)', placeholder: 'Ör. Puanlar incelendi, hile bulunmadı' },
  void: { title: 'geçersiz say', button: 'Geçersiz say', reason: 'Gerekçe * (3–300 karakter; iki ailenin sohbetinde görünür, denetim kaydına yazılır)', placeholder: 'Ör. Sahte hesaplarla sohbet puanı toplandı' },
  cancel: { title: 'mücadeleyi durdur', button: 'Durdur', reason: 'Gerekçe * (3–300 karakter; iki ailenin sohbetinde görünür, denetim kaydına yazılır)', placeholder: 'Ör. Ailelerden biri askıya alındı' },
};

/**
 * A decision with a reason (3–300 characters): the result kept, voided (asked once more: the winner loses its
 * experience, prestige and badge) or the challenge stopped. Decided, ended or stopped meanwhile: the app's sentence,
 * and the list reads again.
 */
function ChallengeDecision({ kind, c, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const names = `${c.from.name || 'Aile'} – ${c.to.name || 'Aile'}`;
  const s = challengeScore(c);
  const p = disputeOf(c);
  const w = DECISIONS[kind];
  const winner = s?.winner ? c[s.winner].name || 'Aile' : '';
  const save = async () => {
    const body = kind === 'cancel' ? stopBody(c.id, reason) : resolveBody(c.id, kind, reason);
    if (body.error) return fail(body.error);
    if (kind === 'void' && !confirm(`${names} mücadelesi geçersiz sayılsın mı? Kazananın deneyimi, prestiji ve rozeti geri alınır.`)) return;
    setBusy(true);
    try {
      await post(kind === 'cancel' ? '/api/app/families/challenges/cancel' : '/api/app/families/challenges/resolve', body);
      onDone(kind);
    } catch (e) {
      showError(e);
      // 404 Bu mücadele yok, 409 (decided, ended or stopped meanwhile): what the list shows is old.
      if (e?.status === 404 || e?.status === 409) onDone(null);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal} title=${`${names}: ${w.title}`} onClose=${onClose}>
    <div class="note">
      <strong>${challengeStatusOf(c.status)[1]}</strong> · ${daysText(c)} · ${challengeDates(c)}${s ? ` · ${s.text}${s.note ? ` (${s.note})` : ''}` : ''}
      ${p && html`<div style="margin-top:4px"><strong>İtiraz</strong> · ${p.by} · ${p.at}<div style="white-space:pre-wrap">${p.text}</div></div>`}
    </div>
    <label class="field"><span>${w.reason}</span><textarea rows="3" maxLength="300" value=${reason} onInput=${(e) => setReason(e.target.value)} placeholder=${w.placeholder}></textarea></label>
    ${kind === 'keep' && html`<p class="muted">Sonuç olduğu gibi kalır${winner ? `: ${winner} ödüllerini korur` : ''}. İki ailenin sohbetine “Yönetim itirazı inceledi; mücadelenin sonucu geçerli.” yazılır; gerekçe ailelere gösterilmez. İtiraz süresi dolmadıysa aileler yeniden itiraz edebilir. Karar uygulamanın denetim kaydına yazılır.</p>`}
    ${kind === 'void' && html`<p class="muted">Mücadele geçersiz sayılır: iki aileye yazılan mücadele deneyimi (kazanma ve katılım) geri alınır, sıfırın altına inmez${winner ? `; ${winner} ailesinin prestiji düşer ve “Mücadele galibi” rozeti kalkar` : ''}. İki ailenin sohbetine “Yönetim Aile Mücadelesini geçersiz saydı: …” ve gerekçe yazılır. Karar uygulamanın denetim kaydına yazılır.</p>`}
    ${kind === 'cancel' && html`<p class="muted">Mücadele durur, kimseye ödül yazılmaz${c.status === 'live' ? '; şimdiye kadarki puanlar sayılmaz' : ''}. İki ailenin sohbetine “Yönetim Aile Mücadelesini durdurdu: …” ve gerekçe yazılır; aileler yeni bir mücadele açabilir. Uygulamanın denetim kaydına yazılır.</p>`}
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind=${kind === 'keep' ? 'primary' : 'danger'} disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : w.button}</${Button}></div>
  </${Modal}>`;
}

// ---- Şüpheli (Aile Faz 6) ----------------------------------------------------------------------------------------
const SuspicionBadge = ({ s }) => {
  const [, label, tone, meaning] = suspicionStatusOf(s.status);
  return html`<span class=${`badge ${tone}`} title=${meaning}>${label}</span>`;
};

/**
 * The app's hourly scan's flags as Kullanıcılar' staff see them (its newest 200: held ones with an appeal first), by
 * state: what was seen, who (name and 12-digit ID), in which family, when, the person's appeal, staff's decision. A
 * decision with a reason on each, only the ones the app allows in its state; "Şimdi tara" runs the scan now. A family
 * opens in its window.
 */
function FamilySuspicions({ status, setStatus, onOpenFamily }) {
  const { can } = useApp();
  const may = can('app.users');
  // The kind filter (the list's own; the overview's card sets only the state).
  const [kind, setKind] = useState('');
  const list = useApi(suspicionQuery(status, kind));
  // The decision asked: { action, s }.
  const [form, setForm] = useState(null);
  const [scanning, setScanning] = useState(false);
  const scan = async () => {
    setScanning(true);
    const r = await act(() => post('/api/app/families/suspicions/scan'), scanDone);
    setScanning(false);
    if (r) list.reload();
  };
  const done = (message) => {
    setForm(null);
    if (message) toast(message);
    list.reload();
  };
  return html`
    <div class="row gap wrap" style="align-items:center;margin-bottom:10px">
      <p class="muted" style="margin:0;flex:1">Uygulamanın hile taraması (saatte bir; açık/kapalı, sıklık ve eşikler Aile ve ilişki › Aile güvenliği): ${SUSPICION_KINDS.map(([, name]) => name.toLocaleLowerCase('tr-TR')).join(', ')}. Tarama yalnız işaretler, hiçbir şeyi kendisi almaz: karar yönetimin, gerekçeyle; her karar uygulamanın denetim kaydına yazılır. Son 200 kayıt, itiraz yazılmış bekletilenler önce.</p>
      <select value=${status} aria-label="Durum" onChange=${(e) => setStatus(e.target.value)}>
        ${SUSPICION_FILTERS.map(([k, label]) => html`<option value=${k}>${label}</option>`)}
      </select>
      <select value=${kind} aria-label="Tür" onChange=${(e) => setKind(e.target.value)}>
        <option value="">Bütün türler</option>
        ${SUSPICION_KINDS.map(([k, label]) => html`<option value=${k}>${label}</option>`)}
      </select>
      <${Button} onClick=${list.reload} disabled=${list.loading}>Yenile</${Button}>
      ${may && html`<${Button} kind="primary" onClick=${scan} disabled=${scanning}>${scanning ? 'Taranıyor…' : 'Şimdi tara'}</${Button}>`}
    </div>
    <${Loading} state=${list}>${(d) => html`
      <p class="muted">${suspicionCountsText(d.counts)}${d.suspicions.length ? ` · ${num(d.suspicions.length)} gösteriliyor` : ''}</p>
      <${Table}
        empty=${status || kind ? 'Bu süzgeçle kayıt yok' : 'Şüpheli kayıt yok'}
        rows=${d.suspicions}
        columns=${[
          { key: 'kind', label: 'Ne görüldü', render: (s) => html`<strong title=${SUSPICION_KINDS.find(([k]) => k === s.kind)?.[2] ?? ''}>${suspicionKindText(s)}</strong><br /><small class="muted">${suspicionDetail(s)}</small>` },
          { key: 'person', label: 'Kişi', render: (s) => html`<${Who} p=${s.person} />` },
          { key: 'family', label: 'Aile', render: (s) => html`<strong>${s.family?.name || 'Aile'}</strong>${s.family?.tag ? html` <span class="badge">${s.family.tag}</span>` : ''}<br /><small class="muted num">Aile ID ${s.family?.id ?? '—'}</small>${s.family?.id ? html` <${Button} kind="ghost" onClick=${() => onOpenFamily(s.family.id)}>Aileyi aç</${Button}>` : ''}` },
          { key: 'seen', label: 'İlk / son görülme', render: (s) => html`${when(s.firstAt)}<br /><small class="muted">${when(s.lastAt)}</small>` },
          { key: 'status', label: 'Durum', render: (s) => html`<${SuspicionBadge} s=${s} />` },
          { key: 'appeal', label: 'İtiraz / karar', render: (s) => {
            const decided = suspicionDecidedText(s);
            if (!s.appeal && !decided) return html`<span class="muted">—</span>`;
            return html`${s.appeal && html`<div style="white-space:pre-wrap;max-width:320px"><strong>İtiraz:</strong> ${s.appeal.text}</div><small class="muted">${when(s.appeal.at)}</small>`}${s.appeal && decided ? html`<br />` : ''}${decided && html`<div style="white-space:pre-wrap;max-width:320px">${s.reason || ''}</div><small class="muted">${decided}</small>`}`;
          } },
          ...(may
            ? [{ key: 'act', label: '', render: (s) => html`<span class="row gap" style="gap:4px;flex-wrap:nowrap">${suspicionActions(s, may).map((a) => html`<${Button} kind=${a === 'reverse' ? 'danger' : 'ghost'} onClick=${() => setForm({ action: a, s })}>${SUSPICION_ACTIONS.find(([k]) => k === a)[1]}</${Button}>`)}</span>` }]
            : []),
        ]}
      />
      ${suspicionsMoreText(d) && html`<p class="muted">${suspicionsMoreText(d)}</p>`}
      ${form && html`<${SuspicionDecision} action=${form.action} s=${form.s} onClose=${() => setForm(null)} onDone=${done} />`}`}</${Loading}>`;
}

/** What each decision says: the dialog's title word, the reason's hint, what happens (as the app's decide route does it). */
const SUSPICION_WORDS = {
  hold: {
    title: 'puanları beklet',
    placeholder: 'Ör. Aynı telefondan üç hesap: inceleniyor',
    note: 'Kişinin bu ailedeki yeni puanları (katkısı AKP, aileye gelen AXP ve ABP) yazılır ama aileye ve kişiye eklenmez, bekler (ailenin Puanlar sekmesinde “bekliyor”); o sürede etkinliği ailenin haftalık prestijine ve Birlik Anıtı’na da sayılmaz. Serbest bırakılınca ya da kayıt temizlenince bekleyenler eklenir; puanları geri alınırsa iptal olur. Kendi görev ödülleri “Al” yerine bekler (boşa gitmez). Önceki puanları kalır. Kişi Görev Merkezi’nde bekletildiğini görür ve itiraz yazabilir (itirazı burada görünür). Tarama kaydı güncellemeye devam eder.',
  },
  release: {
    title: 'serbest bırak',
    placeholder: 'Ör. İtirazı inandırıcı: aynı evden kardeşler',
    note: 'Bekletme biter: bekletilirken yazılan puanlar o an aileye ve kişiye eklenir, bundan sonrakiler hemen eklenir; bekleyen görev ödüllerini alabilir. Aynı ailede bekletilen başka kaydı varsa bekletme o kayıtla sürer, bekleyenler eklenmez. Kayıt yeniden “Bakılacak” olur.',
  },
  reverse: {
    title: 'puanları geri al',
    placeholder: 'Ör. Puanlar ayarlanmış hediyelerle toplandı',
    note: `Kişinin bu ailedeki son günlerin puan hareketleri geri alınır (ailenin Puanlar sekmesinde gri, bu gerekçeyle): ailenin deneyimi (AXP) ve birlik puanı (ABP), kişinin katkısı (AKP, bu haftaki de) düşer, sıfırın altına inmez. Bekleyen puanların hepsi (kaç gün önce olursa olsun) iptal olur, hiç eklenmez. Bekletme biter. Kayıt “Geri alınan” olur (sonra yalnız Temizle) ve ${SUSPICION_REOPEN_DAYS} gün kapalı kalır; tarama ${SUSPICION_REOPEN_DAYS} gün sonra aynı durumu hâlâ görürse kayıt yeniden “Bakılacak” olur (karar ve itiraz silinir).`,
  },
  clear: {
    title: 'temizle',
    placeholder: 'Ör. Aynı evden aile üyeleri, hile yok',
    note: `Sorun yok sayılır: kayıt “Temizlenen” olur, bekletme varsa biter ve bekleyen puanlar o an eklenir (aynı ailede bekletilen başka kaydı yoksa; geri alınmış puanlar geri gelmez). Kayıt ${SUSPICION_REOPEN_DAYS} gün kapalı kalır; tarama ${SUSPICION_REOPEN_DAYS} gün sonra aynı durumu hâlâ görürse kayıt yeniden “Bakılacak” olur (karar ve itiraz silinir).`,
  },
};

/**
 * A decision on a flag with a reason (3–300 characters): hold, release, take back the last 1–30 days' points (asked
 * once more) or clear. Decided meanwhile: the app's sentence, and the list reads again.
 */
function SuspicionDecision({ action, s, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(REVERSE_DAYS);
  const [busy, setBusy] = useState(false);
  const button = SUSPICION_ACTIONS.find(([k]) => k === action)?.[1] ?? 'Kaydet';
  const w = SUSPICION_WORDS[action];
  const who = personText(s.person);
  const save = async () => {
    const body = decideBody(s.id, action, reason, days);
    if (body.error) return fail(body.error);
    if (action === 'reverse' && !confirm(`${who}: ${s.family?.name || 'bu aile'} ailesindeki son ${body.days} günün puan hareketleri geri alınsın mı? Ailenin deneyimi ve birlik puanı, kişinin katkısı düşer; bekleyen puanları iptal olur.`)) return;
    setBusy(true);
    try {
      const r = await post('/api/app/families/suspicions/decide', body);
      onDone(decideDone(action, r));
    } catch (e) {
      showError(e);
      // 404 Bu kayıt yok, 409 (released or reversed meanwhile): what the list shows is old.
      if (e?.status === 404 || e?.status === 409) onDone(null);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal} title=${`${who}: ${w.title}`} onClose=${onClose}>
    <div class="note">
      <strong>${suspicionKindText(s)}</strong> · <${SuspicionBadge} s=${s} /><br />${suspicionDetail(s)}<br />
      <small>${suspicionFamilyText(s.family)} · ilk ${when(s.firstAt)}, son ${when(s.lastAt)}</small>
      ${s.appeal && html`<div style="margin-top:4px"><strong>İtiraz</strong> · ${when(s.appeal.at)}<div style="white-space:pre-wrap">${s.appeal.text}</div></div>`}
    </div>
    ${action === 'reverse' && html`<label class="field"><span>Kaç günün puanı * (1–30; bugünden geriye)</span><input type="number" min="1" max="30" step="1" value=${days} onInput=${(e) => setDays(e.target.value)} /></label>`}
    <label class="field"><span>Gerekçe * (3–300 karakter; denetim kaydına yazılır)</span><textarea rows="3" maxLength="300" value=${reason} onInput=${(e) => setReason(e.target.value)} placeholder=${w.placeholder}></textarea></label>
    <p class="muted">${w.note} Kişiye bildirim gitmez. Karar uygulamanın denetim kaydına yazılır.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind=${action === 'reverse' ? 'danger' : 'primary'} disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : button}</${Button}></div>
  </${Modal}>`;
}

// ---- Koleksiyon (Aile Faz 5) --------------------------------------------------------------------------------------
/** A piece's picture: its 3D icon (the app's own PNG) or emoji on its two colours, as the phones draw it. */
const Piece = ({ x, size = 36 }) => {
  const a = artOf(x?.art);
  return html`<span class="piece" style=${pieceStyle(x?.colors, size)} title=${a.label}>${a.icon ? html`<img src=${a.icon} alt=${a.label} />` : a.text}</span>`;
};

/**
 * The collection's pieces as Kullanıcılar' staff see them: the family's and the members', switched off ones too, in
 * the app's order; added, changed and switched on or off. The app writes a piece whole, so switching one sends it as
 * it is, `active` flipped.
 */
function FamilyItems() {
  const { can } = useApp();
  const may = can('app.users');
  const t = useApi('/api/app/families/items');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(null);
  const toggle = async (x) => {
    if (x.active && !confirm(`“${x.name}” kapatılsın mı? Kimsenin koleksiyonunda görünmez, takılıysa gösterilmez; kazanılmaz, sandıktan çıkmaz. Açınca sahiplerinde geri gelir.`)) return;
    setBusy(x.id);
    const r = await act(() => post('/api/app/families/items', itemToggleBody(x)), `${x.name} ${x.active ? 'kapatıldı' : 'açıldı'}`);
    setBusy(null);
    if (r) t.reload();
  };
  // Deleting a piece (owners, 4 Dec 2026): the app takes it back from every family and member that has it and takes it
  // off where it is worn; adding a piece with the same code later brings it back, owned by nobody.
  const remove = async (x) => {
    if (!confirm(`“${x.name}” (${x.id}) silinsin mi? Bu parça ${x.scope === 'member' ? 'sahibi olan her üyeden' : 'sahibi olan her aileden'} geri alınır, takılıysa çıkarılır ve koleksiyondan kalkar. Geri alınamaz.`)) return;
    setBusy(x.id);
    const r = await act(() => post('/api/app/families/items/delete', { item: x.id }), (r) => `${x.name} silindi: ${num(r?.families ?? 0)} aileden, ${num(r?.members ?? 0)} üyeden geri alındı`);
    setBusy(null);
    if (r) t.reload();
  };
  return html`<${Loading} state=${t}>${(d) => html`
    <div class="row gap wrap" style="align-items:center;margin-bottom:10px">
      <p class="muted" style="margin:0;flex:1">Koleksiyon parçaları (uygulamada Aile Hazinesi › Koleksiyon); uygulamada Aile ve ilişki › Aile ekosistemi açıkken (Aile gelişimi de açık olmalı) görünür ve kazanılır. Aile parçası ailenin profiline takılır (${slotsText('family')}), kişi parçası üyenin kendisine (${slotsText('member')}); diğer türler şimdilik yalnız koleksiyonda durur. Parça kaynağından kendiliğinden gelir: aile ya da kişisel seviye, haftanın ilk üçü, mücadele kazanma, Birlik Anıtı aşaması, Aile Hazinesi sandığı; “Yönetim” parçasını yalnız yönetim verir. Bir aileye ya da üyesine parça vermek ve geri almak ailenin penceresinde (Koleksiyon ve Anıt).</p>
      ${may && html`<${Button} kind="primary" onClick=${() => setForm({ item: null })}>+ Parça ekle</${Button}>`}
    </div>
    <${Table}
      empty="Parça yok"
      rows=${d.items}
      rowProps=${(x) => (x.active ? {} : { class: 'muted' })}
      columns=${[
        { key: 'art', label: '', render: (x) => html`<${Piece} x=${x} />` },
        { key: 'name', label: 'Parça', render: (x) => html`<strong>${x.name}</strong> <small class="muted num">${x.id}</small>${x.description ? html`<br /><small class="muted">${x.description}</small>` : ''}` },
        { key: 'kind', label: 'Tür', render: (x) => html`${x.kindName ?? itemKindText(x.kind, d.kinds)}${wearable(x.kind, x.scope) ? '' : html`<br /><small class="muted" title="Uygulama bu türü şimdilik takmıyor">takılmaz</small>`}` },
        { key: 'scope', label: 'Kimin', render: (x) => itemScopeText(x.scope) },
        { key: 'source', label: 'Kaynak', render: (x) => sourceText(x) },
        { key: 'days', label: 'Süre', render: (x) => itemDaysText(x) },
        { key: 'keeps', label: 'Aileden ayrılınca', render: (x) => keepsText(x) || html`<span class="muted">—</span>` },
        { key: 'active', label: 'Durum', render: (x) => html`<span class=${`badge ${x.active ? 'ok' : ''}`}>${x.active ? 'Açık' : 'Kapalı'}</span>` },
        ...(may ? [{ key: 'act', label: '', render: (x) => html`<span class="row gap" style="gap:4px;flex-wrap:nowrap">
          <${Button} kind="ghost" onClick=${() => setForm({ item: x })}>Düzenle</${Button}>
          <${Button} kind="ghost" disabled=${busy === x.id} onClick=${() => toggle(x)}>${x.active ? 'Kapat' : 'Aç'}</${Button}>
          <${Button} kind="danger" disabled=${busy === x.id} onClick=${() => remove(x)}>Sil</${Button}>
        </span>` }] : []),
      ]}
    />
    ${form && html`<${ItemForm} item=${form.item} items=${d.items} kinds=${d.kinds} onClose=${() => setForm(null)} onSaved=${(x, added) => (setForm(null), toast(`${x.name} ${added ? 'eklendi' : 'kaydedildi'}`), t.reload())} />`}`}</${Loading}>`;
}

/** [value, label] of a week piece's place. */
const WEEK_PLACES = [['1', 'Yalnız birinci'], ['2', 'İlk iki'], ['3', 'İlk üç']];

/** Adds a piece or changes one; its code and holder (the family's or a member's) don't change: what is owned hangs on them. */
function ItemForm({ item, items, kinds, onClose, onSaved }) {
  const [v, setV] = useState(() => itemForm(item));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const setColor = (i) => (e) => setV((x) => ({ ...x, colors: x.colors.map((c, j) => (j === i ? e.target.value.toUpperCase() : c)) }));
  const sources = sourceOptions(v.scope);
  const source = sources.find(([k]) => k === v.source);
  const scope = ITEM_SCOPES.find(([k]) => k === v.scope);
  const art = artOf(v.art);
  const badArt = v.art.trim() ? artError(v.art) : '';
  const save = async () => {
    const body = itemBody(v, { taken: item ? [] : items.map((x) => x.id), was: item, kinds });
    if (body.error) return fail(body.error);
    setBusy(true);
    const r = await act(() => post('/api/app/families/items', body));
    setBusy(false);
    if (r) onSaved(r.item ?? body, !item);
  };
  const choose = (label, options) => html`<label class="field"><span>${label} *</span><select value=${v.requirement} onChange=${set('requirement')}>${options.map(([k, l]) => html`<option value=${String(k)}>${l}</option>`)}</select></label>`;
  const requirement = {
    level: html`<label class="field"><span>Aile seviyesi * (Lv., 0–100)</span><input type="number" min="0" max="100" step="1" value=${v.requirement} onInput=${set('requirement')} /><small class="muted">Aile bu seviyeye ulaşınca alır (0 ve 1: her aile).</small></label>`,
    member_level: html`<label class="field"><span>Kişisel seviye * (Lv., 0–100)</span><input type="number" min="0" max="100" step="1" value=${v.requirement} onInput=${set('requirement')} /><small class="muted">Üye bu seviyeye ulaşınca alır.</small></label>`,
    week: choose('Haftalık sıra', WEEK_PLACES),
    monument: choose('Anıt aşaması', STAGES.map(([n, name]) => [n, `${n}. aşama: ${name}`])),
    chest: choose('Sandık', CHESTS),
  }[v.source];
  return html`<${Modal} title=${item ? `Parça: ${item.name}` : 'Parça ekle'} wide onClose=${onClose}>
    <div class="row gap" style="align-items:center;margin-bottom:12px">
      <${Piece} x=${v} size=${56} />
      <div><strong>${v.name.trim() || 'Parçanın adı'}</strong><br /><small class="muted">${itemKindText(v.kind, kinds)} · ${itemScopeText(v.scope)} · ${sourceText({ ...v, requirement: intOf(v.requirement) || 0 })} · ${itemDaysText({ days: intOf(v.days) })}</small></div>
    </div>
    <div class="form"><div class="grid2">
      <label class="field"><span>Parça kodu * (2–32: küçük harf, rakam, - ya da _)</span><input value=${v.id} onInput=${set('id')} disabled=${!!item} placeholder="ör. rozet-bayram" />${item && html`<small class="muted">Kod değişmez: ailelerin ve üyelerin sahip olduğu parça ona bağlı.</small>`}</label>
      <label class="field"><span>Ad * (2–40 karakter)</span><input maxLength="40" value=${v.name} onInput=${set('name')} placeholder="ör. Bayram Rozeti" /></label>
      <label class="field wide"><span>Açıklama (en çok 160 karakter; koleksiyonda görünür)</span><input maxLength="160" value=${v.description} onInput=${set('description')} placeholder="ör. Bayram haftasının en etkin ailesine" /></label>
      <label class="field"><span>Kimin</span>
        <select value=${v.scope} disabled=${!!item} onChange=${(e) => setV((x) => withItemScope(x, e.target.value))}>${ITEM_SCOPES.map(([k, label]) => html`<option value=${k}>${label}</option>`)}</select>
        <small class="muted">${scope?.[2]}${item ? ' Değişmez: öbürü için yeni parça ekleyin.' : ''}</small>
      </label>
      <label class="field"><span>Tür</span>
        <select value=${v.kind} onChange=${set('kind')}>${kindOptions(kinds).map(([k, label]) => html`<option value=${k}>${label}</option>`)}</select>
        <small class="muted">${wearable(v.kind, v.scope) ? (v.scope === 'member' ? 'Üye kendisine takar.' : 'Ailenin profiline takılır.') : `Şimdilik takılmaz: uygulama ${v.scope === 'member' ? 'kişide' : 'ailede'} yalnız ${slotsText(v.scope)} takar; parça koleksiyonda durur.`}</small>
      </label>
      <label class="field"><span>Kaynak</span>
        <select value=${v.source} onChange=${(e) => setV((x) => withSource(x, e.target.value))}>${sources.map(([k, label]) => html`<option value=${k}>${label}</option>`)}</select>
        <small class="muted">${source?.[2]}</small>
      </label>
      ${hasRequirement(v.source) ? requirement : html`<div class="field"><span>Koşul</span><small class="muted">${v.source === 'challenge' ? 'Koşul yok: mücadeleyi kazanan her aile alır.' : 'Koşul yok.'}</small></div>`}
      <label class="field"><span>Süre (gün, 1–365; boş: kalıcı)</span><input type="number" min="1" max="365" step="1" value=${v.days} onInput=${set('days')} placeholder="kalıcı" /><small class="muted">Verildiği andan sayılır; yeniden kazanılınca ya da yeniden verilince baştan başlar.</small></label>
      ${v.scope === 'member' && html`<label class="field inline"><span>Aileden ayrılınca kalır</span><input type="checkbox" checked=${v.keeps} onChange=${(e) => setV((x) => ({ ...x, keeps: e.target.checked }))} /></label>`}
      <label class="field"><span>Görsel * (uygulamanın 3B ikonu ya da bir emoji)</span><input list="family-item-art" value=${v.art} onInput=${set('art')} placeholder="ör. trophy ya da 🎉" />
        <datalist id="family-item-art">${ICON_ART.map(([k, , label]) => html`<option value=${k}>${label}</option>`)}</datalist>
        <small class=${badArt ? '' : 'muted'} style=${badArt ? 'color:var(--warn)' : ''}>${badArt || (art.icon ? `3B ikon: ${art.label}` : v.art.trim() ? 'Emoji olduğu gibi görünür' : 'Listeden seçin ya da bir emoji yazın')}</small>
      </label>
      <div class="field"><span>Renkler (sol üstten sağ alta geçiş)</span>
        <span class="row gap" style="align-items:center">
          <input type="color" aria-label="Birinci renk" value=${v.colors[0]} onInput=${setColor(0)} />
          <input type="color" aria-label="İkinci renk" value=${v.colors[1]} onInput=${setColor(1)} />
          <small class="muted num">${v.colors.join(' → ')}</small>
        </span>
      </div>
      <label class="field"><span>Sıra (0–10.000; küçük önce)</span><input type="number" min="0" max="10000" step="1" value=${v.sort} onInput=${set('sort')} />${v.source === 'chest' && html`<small class="muted">Sandığın parçaları bu sırayla çıkar.</small>`}</label>
      <label class="field inline wide"><span>Açık (koleksiyonda görünür, kazanılır)</span><input type="checkbox" checked=${v.active} onChange=${(e) => setV((x) => ({ ...x, active: e.target.checked }))} /></label>
    </div></div>
    <p class="muted">Değişiklik hemen geçerli olur; sahip olunan parçalar kalır (yeni süre bundan sonra verilenlere). Kayıt uygulamanın denetim kaydına yazılır.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy} onClick=${save}>${busy ? 'Kaydediliyor…' : item ? 'Kaydet' : 'Parçayı ekle'}</${Button}></div>
  </${Modal}>`;
}

/**
 * A family's collection and Birlik Anıtı as Kullanıcılar' staff see them: every piece it holds or held, newest first
 * (since, until, taken back, where it came from, where it is worn), and its members' own (who, kept from another
 * family or not, worn or not); "Parça ver" (to the family, or to a member picked from the window's members) and "Geri
 * al" with a reason (a family still open); the Anıt's months, newest first, with the stage reached and when each came.
 */
function FamilyCollection({ family, members, live, onChanged }) {
  const { can } = useApp();
  const may = can('app.users') && live;
  const m = useApi(monumentQuery(family.id));
  // { kind: 'grant' }, { kind: 'grant-member' } or { kind: 'revoke', owned } (a member's when it names a person).
  const [form, setForm] = useState(null);
  const done = (message) => {
    setForm(null);
    if (message) toast(message);
    m.reload();
    // The window's family too: what it wears.
    onChanged();
  };
  const off = ecoOffText(family);
  return html`<${Loading} state=${m}>${(d) => {
    const theirs = d.memberOwned ?? [];
    return html`
    ${off && html`<div class="note warn">${off}. Uygulama şimdilik parça vermiyor, Anıt saymıyor; ailenin koleksiyonu uygulamada görünmüyor.</div>`}
    <${Card} title=${`Ailenin parçaları (${num(d.owned.filter((o) => holds(o)).length)} ailede)`} actions=${may && html`<${Button} kind="primary" onClick=${() => setForm({ kind: 'grant' })}>Parça ver</${Button}>`}>
      <p class="muted" style="margin-top:0">Yeniden eskiye. Geri alınan ve süresi dolan parçalar gri kalır.</p>
      <${Table}
        dense
        empty="Ailenin parçası yok"
        rows=${d.owned}
        rowProps=${(o) => (holds(o) ? {} : { class: 'muted' })}
        columns=${[
          { key: 'art', label: '', render: (o) => html`<${Piece} x=${o.item} size=${28} />` },
          { key: 'name', label: 'Parça', render: (o) => {
            const worn = wornAs(family.equipped, o.item?.id);
            const late = worn && !holds(o);
            return html`<strong>${o.item?.name ?? o.item?.id}</strong> <small class="muted num">${o.item?.id}</small>${worn ? html` <span class=${`badge ${late ? 'warn' : 'info'}`} title=${late ? 'Süresi doldu ama uygulama hâlâ takılı gösteriyor: dakikalık sayımda çıkar, Geri al hemen çıkarır' : 'Ailenin profilinde takılı'}>takılı: ${worn}</span>` : ''}${o.item?.active === false ? html` <span class="badge" title="Parça Koleksiyon sekmesinde kapalı: ailede görünmez">kapalı</span>` : ''}${o.item?.kind ? html`<br /><small class="muted">${itemKindText(o.item.kind)}</small>` : ''}`;
          } },
          { key: 'state', label: 'Durum', render: (o) => {
            const [label, tone] = ownedState(o);
            return html`<span class=${`badge ${tone}`}>${label}</span>${o.revoked ? html`<br /><small class="muted">${when(o.revoked)}</small>` : ''}`;
          } },
          { key: 'since', label: 'Ne zamandan', render: (o) => when(o.since) },
          { key: 'until', label: 'Ne zamana kadar', render: (o) => ownedUntilText(o) },
          { key: 'source', label: 'Kaynak', render: (o) => ownedSourceText(o) },
          ...(may ? [{ key: 'act', label: '', render: (o) => (mayRevokePiece(o, may) ? html`<${Button} kind="ghost" onClick=${() => setForm({ kind: 'revoke', owned: o })}>Geri al</${Button}>` : '') }] : []),
        ]}
      />
    </${Card}>
    <${Card} title=${`Üyelerin parçaları (${num(theirs.filter((o) => memberHolds(o)).length)} parça üyelerde)`} actions=${may && html`<${Button} kind="primary" onClick=${() => setForm({ kind: 'grant-member' })}>Parça ver</${Button}>`}>
      <p class="muted" style="margin-top:0">Bugünkü üyelerin kendi parçaları (üye kendisi takar: ${slotsText('member')}), yeniden eskiye. “Başka aileden”: üye onu önceki ailesinde aldı; aileden ayrılınca kalan parça burada da geçer, kalmayan önceki ailesinde kalır. Geri alınan, süresi dolan ve geçmeyen gri.</p>
      <${Table}
        dense
        empty="Üyelerin parçası yok"
        rows=${theirs}
        rowProps=${(o) => (memberHolds(o) ? {} : { class: 'muted' })}
        columns=${[
          { key: 'art', label: '', render: (o) => html`<${Piece} x=${o.item} size=${28} />` },
          { key: 'name', label: 'Parça', render: (o) => {
            const late = o.equipped && !memberHolds(o);
            // The kind and the marks on a second line: the row stays narrow beside the person.
            return html`<strong>${o.item?.name ?? o.item?.id}</strong> <small class="muted num">${o.item?.id}</small><br />${o.item?.kind ? html`<small class="muted">${itemKindText(o.item.kind)}</small>` : ''}${o.equipped ? html` <span class=${`badge ${late ? 'warn' : 'info'}`} title=${late ? 'Geçmiyor ama uygulama hâlâ takılı gösteriyor: dakikalık sayımda çıkar, Geri al hemen çıkarır' : 'Üye takıyor'}>takılı</span>` : ''}${o.here === false ? html` <span class="badge" title=${o.item?.keeps ? 'Üye onu önceki ailesinde aldı; parça aileden ayrılınca kalır' : 'Üye onu önceki ailesinde aldı; parça aileden ayrılınca kalmaz: burada geçmez'}>başka aileden</span>` : ''}${o.item?.active === false ? html` <span class="badge" title="Parça Koleksiyon sekmesinde kapalı: üyede görünmez">kapalı</span>` : ''}`;
          } },
          { key: 'person', label: 'Üye', render: (o) => html`<${Who} p=${memberWho(o)} />` },
          { key: 'state', label: 'Durum', render: (o) => {
            const [label, tone, title] = memberState(o);
            return html`<span class=${`badge ${tone}`} title=${title}>${label}</span>${o.revoked ? html`<br /><small class="muted">${when(o.revoked)}</small>` : ''}`;
          } },
          { key: 'since', label: 'Ne zamandan', render: (o) => when(o.since) },
          { key: 'until', label: 'Ne zamana kadar', render: (o) => ownedUntilText(o) },
          { key: 'source', label: 'Kaynak', render: (o) => ownedSourceText(o) },
          ...(may ? [{ key: 'act', label: '', render: (o) => (mayRevokePiece(o, may) ? html`<${Button} kind="ghost" onClick=${() => setForm({ kind: 'revoke', owned: o })}>Geri al</${Button}>` : '') }] : []),
        ]}
      />
      ${memberOwnedMoreText(d) && html`<p class="muted">${memberOwnedMoreText(d)}</p>`}
    </${Card}>
    <${Card} title="Birlik Anıtı">
      <p class="muted" style="margin-top:0">Ayın beş aşaması üyelerin birlikte yaptıklarından (oda dakikası, sohbet, farklı üyelerle konuşma, Aile Merkezi ziyareti, görevler, o gün etkin üye), jetondan değil; ay Türkiye saatiyle başlar. Her aşama ayda bir kez deneyim, birlik puanı ve varsa Anıt parçası verir (hedefleri ve ödülleri Aile ve ilişki › Aile ekosistemi). Son 12 ay.</p>
      <${Table}
        dense
        empty="Bu ailenin Anıt kaydı yok"
        rows=${d.seasons.map((s) => monumentRow(s))}
        columns=${[
          { key: 'month', label: 'Ay', render: (r) => html`${r.month}${r.current ? html` <span class="badge info">sürüyor</span>` : ''}` },
          { key: 'points', label: 'Puan', align: 'right', render: (r) => r.points },
          { key: 'stage', label: 'Aşama', render: (r) => (r.stage ? html`<span class=${`badge ${r.done ? 'ok' : ''}`}>${r.stageText}</span>` : html`<span class="muted">${r.stageText}</span>`) },
          { key: 'reached', label: 'Aşamanın tamamlandığı an', render: (r) => (r.reached.some((x) => x.at) ? r.reached.filter((x) => x.at).map((x) => html`<div><small>${x.n}. ${x.name}: <span class="num">${x.at}</span></small></div>`) : html`<span class="muted">—</span>`) },
        ]}
      />
    </${Card}>
    ${form?.kind === 'grant' && html`<${PieceGrant} family=${family} owned=${d.owned} onClose=${() => setForm(null)} onDone=${done} />`}
    ${form?.kind === 'grant-member' && html`<${MemberPieceGrant} family=${family} members=${members} memberOwned=${theirs} onClose=${() => setForm(null)} onDone=${done} />`}
    ${form?.kind === 'revoke' && html`<${PieceRevoke} family=${family} owned=${form.owned} onClose=${() => setForm(null)} onDone=${done} />`}`;
  }}</${Loading}>`;
}

/** Gives the family one of its pieces with a reason (3–300 characters): one it doesn't hold now (run out or taken back too). */
function PieceGrant({ family, owned, onClose, onDone }) {
  const list = useApi('/api/app/families/items');
  const [item, setItem] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (x) => {
    const body = pieceBody(family.id, item, reason);
    if (body.error) return fail(body.error);
    setBusy(true);
    try {
      await post('/api/app/families/items/grant', body);
      onDone(`“${x?.name ?? item}” ${family.name} ailesine verildi`);
    } catch (e) {
      showError(e);
      // 409 Bu parça ailede zaten var or Bu parça kapalı (switched off meanwhile), 404 (the piece or the family gone):
      // what the window shows is old.
      if (e?.status === 404 || e?.status === 409) onDone(null);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal} title=${`${family.name}: parça ver`} onClose=${onClose}>
    <${Loading} state=${list}>${(d) => {
      const options = grantOptions(d.items, owned);
      const x = options.find((o) => o.id === item);
      return html`
        ${options.length
          ? html`<label class="field"><span>Parça *</span>
              <select value=${item} onChange=${(e) => setItem(e.target.value)}>
                <option value="">Seçin…</option>
                ${options.map((o) => html`<option value=${o.id}>${o.name} · ${o.kindName ?? itemKindText(o.kind, d.kinds)} · ${itemDaysText(o)}</option>`)}
              </select>
            </label>`
          : html`<p class="muted">Verilecek parça yok: ailenin parçalarının hepsi bu ailede ya da kapalı.</p>`}
        ${x && html`<div class="note row gap" style="align-items:center"><${Piece} x=${x} /><span><strong>${x.name}</strong> · ${sourceText(x)} · ${itemDaysText(x)}${x.description ? html`<br /><small>${x.description}</small>` : ''}</span></div>`}
        <label class="field"><span>Gerekçe * (3–300 karakter; denetim kaydına yazılır)</span><textarea rows="3" maxLength="300" value=${reason} onInput=${(e) => setReason(e.target.value)} placeholder="Ör. Bayram etkinliğinin birincisi"></textarea></label>
        <p class="muted">Parça ailenin koleksiyonuna eklenir${x?.days ? `; ${itemDaysText(x)} sürer, bugünden sayılır` : ''}.${x && !wearable(x.kind, 'family') ? ' Bu tür şimdilik takılmaz; koleksiyonda durur.' : ' Takmak ailenin kararı (Aile yetkileri: profil).'} Aileye bildirim ya da sohbet mesajı gitmez. Verme uygulamanın denetim kaydına yazılır.</p>
        <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy || !options.length} onClick=${() => save(x)}>${busy ? 'Veriliyor…' : 'Parçayı ver'}</${Button}></div>`;
    }}</${Loading}>
  </${Modal}>`;
}

/**
 * Gives one of the family's members a member's piece with a reason (3–300 characters): the member picked from the
 * window's members (name and 12-digit ID; the ID is sent as `member`), the piece one they don't hold now.
 */
function MemberPieceGrant({ family, members, memberOwned, onClose, onDone }) {
  const list = useApi('/api/app/families/items');
  const [no, setNo] = useState('');
  const [item, setItem] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const people = memberOptions(members);
  const who = people.find((p) => p.no === no);
  const save = async (x) => {
    const body = pieceBody(family.id, item, reason, no);
    if (body.error) return fail(body.error);
    setBusy(true);
    try {
      await post('/api/app/families/items/grant', body);
      onDone(`“${x?.name ?? item}” ${who?.name ?? `ID ${no}`} üyesine verildi`);
    } catch (e) {
      showError(e);
      // 409 Bu parça bu üyede zaten var or Bu parça kapalı, 404 Bu ID bu ailenin üyesi değil (left meanwhile) or the
      // piece gone: what the window shows is old.
      if (e?.status === 404 || e?.status === 409) onDone(null);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal} title=${`${family.name}: üyeye parça ver`} onClose=${onClose}>
    <${Loading} state=${list}>${(d) => {
      const options = memberGrantOptions(d.items, memberOwned, no);
      const x = options.find((o) => o.id === item);
      return html`
        ${people.length
          ? html`<label class="field"><span>Üye *</span>
              <select value=${no} onChange=${(e) => (setNo(e.target.value), setItem(''))}>
                <option value="">Seçin…</option>
                ${people.map((p) => html`<option value=${p.no}>${p.name} · ID ${p.no} · ${rankText(p.rank)}</option>`)}
              </select>
            </label>`
          : html`<p class="muted">Parça verilecek üye yok.</p>`}
        ${no &&
        (options.length
          ? html`<label class="field"><span>Parça *</span>
              <select value=${item} onChange=${(e) => setItem(e.target.value)}>
                <option value="">Seçin…</option>
                ${options.map((o) => html`<option value=${o.id}>${o.name} · ${o.kindName ?? itemKindText(o.kind, d.kinds)} · ${itemDaysText(o)}</option>`)}
              </select>
            </label>`
          : html`<p class="muted">Verilecek parça yok: kişi parçalarının hepsi bu üyede ya da kapalı.</p>`)}
        ${x && html`<div class="note row gap" style="align-items:center"><${Piece} x=${x} /><span><strong>${x.name}</strong> · ${sourceText(x)} · ${itemDaysText(x)} · aileden ayrılınca ${keepsText(x)}${x.description ? html`<br /><small>${x.description}</small>` : ''}</span></div>`}
        <label class="field"><span>Gerekçe * (3–300 karakter; denetim kaydına yazılır)</span><textarea rows="3" maxLength="300" value=${reason} onInput=${(e) => setReason(e.target.value)} placeholder="Ör. Ailesinin etkinliğinde en çok katkı veren"></textarea></label>
        <p class="muted">Parça üyenin koleksiyonuna eklenir${x?.days ? `; ${itemDaysText(x)} sürer, bugünden sayılır` : ''}.${x && !wearable(x.kind, 'member') ? ' Bu tür şimdilik takılmaz; koleksiyonda durur.' : ' Takmak üyenin kararı.'} Üyeye bildirim gitmez. Verme uygulamanın denetim kaydına yazılır.</p>
        <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy || !people.length} onClick=${() => save(x)}>${busy ? 'Veriliyor…' : 'Parçayı ver'}</${Button}></div>`;
    }}</${Loading}>
  </${Modal}>`;
}

/**
 * Takes a piece back with a reason (3–300 characters): the family's, or a member's (`owned.person`: their 12-digit ID
 * is sent as `member`); the app takes it off too where it is worn.
 */
function PieceRevoke({ family, owned, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const piece = owned.item ?? {};
  const name = piece.name ?? piece.id;
  const person = owned.person ? memberWho(owned) : null;
  const worn = person ? owned.equipped : wornAs(family.equipped, piece.id);
  const save = async () => {
    const body = person ? pieceBody(family.id, piece.id, reason, person.no ?? '') : pieceBody(family.id, piece.id, reason);
    if (body.error) return fail(body.error);
    setBusy(true);
    try {
      await post('/api/app/families/items/revoke', body);
      onDone(person ? `“${name}” ${person.name} üyesinden geri alındı` : `“${name}” geri alındı`);
    } catch (e) {
      showError(e);
      // 404 Bu parça ailede / bu üyede yok (taken back meanwhile), Bu ID bu ailenin üyesi değil (left): what the window
      // shows is old.
      if (e?.status === 404 || e?.status === 409) onDone(null);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal} title=${`${family.name}: parçayı geri al`} onClose=${onClose}>
    <div class="note row gap" style="align-items:center"><${Piece} x=${piece} /><span><strong>${name}</strong> · ${ownedSourceText(owned)}${person ? html` · <${Who} p=${person} />` : ''}<br /><small>${when(owned.since)} – ${ownedUntilText(owned)}${worn ? ` · takılı${person ? '' : `: ${worn}`}` : ''}</small></span></div>
    <label class="field"><span>Gerekçe * (3–300 karakter; denetim kaydına yazılır)</span><textarea rows="3" maxLength="300" value=${reason} onInput=${(e) => setReason(e.target.value)} placeholder=${person ? 'Ör. Kişisel seviye hileli katkıyla geldi' : 'Ör. Anıt puanı sahte hesaplarla toplandı'}></textarea></label>
    ${person
      ? html`<p class="muted">Parça üyenin koleksiyonundan çıkar${worn ? ' ve üyeden çıkarılır' : '; takılıysa çıkarılır'}. Satır burada gri kalır. Kişisel seviye parçası kendiliğinden geri gelmez; yönetim yeniden verebilir. Üyeye bildirim gitmez. Geri alma uygulamanın denetim kaydına yazılır.</p>`
      : html`<p class="muted">Parça ailenin koleksiyonundan çıkar${worn ? ' ve ailenin profilinden çıkarılır' : '; takılıysa çıkarılır'}. Satır burada gri kalır. Seviye parçası kendiliğinden geri gelmez; haftalık, mücadele, Anıt ve sandık parçası aile onu yeniden kazanınca gelir (sandık parçası o sandıktan yeniden çıkar); yönetim yeniden verebilir. Aileye bildirim gitmez. Geri alma uygulamanın denetim kaydına yazılır.</p>`}
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="danger" disabled=${busy} onClick=${save}>${busy ? 'Geri alınıyor…' : 'Geri al'}</${Button}></div>
  </${Modal}>`;
}
