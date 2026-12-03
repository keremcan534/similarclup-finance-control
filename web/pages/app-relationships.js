// İlişkiler (the owners' "Master Relationship System v1.0", 29 Nov 2026; cix docs/ILISKI_SISTEMI_PLAN.md): the app's
// relationships (a Çift bond with its two partners, cix server/api/relationships.mjs) to look into. People by their
// 12-digit ID, never the server's ids. The numbers (proposal hours, ages, …) are Aile ve ilişki › İlişki kuralları; the proposal
// gifts are marked in Hediyeler ("İlişki teklifinde kullanılır"). Faz 2: each relationship's Kalp Seviyesi and İlişki
// Deneyimi (İDP), the level distribution, and a correction of a couple's İDP with its reason (spec §28: audited on both
// sides). The hearts' pictures are designed in Hediyeler › Bağ işaretleri › Kalp Seviyesi. Faz 3: Çift Sıralaması to
// watch (each board as the app shows it, with every couple's parts), the closed weeks and months with their awards, and
// closing a finished period by hand (it closes once; the server's own minute does the same). Faz 4: the written
// memories (Anılarımız) to look over, and removing one with its reason (audited on both sides); today's shared tasks.
// Faz 6: Şüpheli hareketler, the couples the app server's watch marks (it never takes points itself: a correction is
// İDP düzelt, with its reason).
import { Badge, Button, Card, Kpi, Loading, Modal, Page, Table, act, dateTimeTr, html, num, post, useApi, useApp, useState } from '../lib.js';

const STATUS = [
  ['active', 'Aktif ilişkiler'],
  ['pending', 'Bekleyen teklifler'],
  ['ended', 'Bitenler'],
  ['all', 'Hepsi'],
];
const STATE = { active: ['ok', 'Aktif'], pending: ['warning', 'Teklif bekliyor'], ended: ['passive', 'Bitti'], refused: ['passive', 'Reddedildi'], expired: ['passive', 'Süresi doldu'], withdrawn: ['passive', 'Geri çekildi'] };
// Why it ended when nobody ended it by hand (cix bonds.end_reason).
const WHY = { person: 'biri bitirdi', idle: 'hediyesiz kaldı (eski kural)', gone: 'hesap kapandı', refund: 'satın alma iadesi', block: 'engel', taken: 'taraflardan biri başka ilişki başlattı', upgrade: 'ilişkiye dönüştü' };
const who = (p) => html`${p.name} <small class="muted">ID ${p.publicNo ?? '—'}</small>`;

export function AppRelationships() {
  const { can } = useApp();
  const [fix, setFix] = useState(null);
  const [status, setStatus] = useState('active');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const stats = useApi('/api/app/relationships/stats');
  const list = useApi(`/api/app/relationships?status=${status}&offset=${offset}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const search = (e) => {
    e?.preventDefault?.();
    setOffset(0);
    setQ(typed.trim());
  };
  return html`<${Page}
    title="İlişkiler"
    subtitle="Uygulamadaki ilişkiler: kim kiminle, ne zamandan beri, nasıl başladı ve nasıl bitti. Kişiler uygulamadaki 12 haneli ID ile görünür."
    actions=${html`<a class="btn secondary" href="#/ayar/iliski">İlişki ayarları</a><a class="btn secondary" href="#/app-gifts">Teklif hediyeleri</a>`}
  >
    <${Loading} state=${stats}>${(d) => html`<div class="kpis">
      <${Kpi} label="Aktif ilişki" value=${num(d.stats.active)} sub=${`bu hafta +${num(d.stats.newWeek)}`} />
      <${Kpi} label="Bu hafta biten" value=${num(d.stats.endedWeek)} sub=${d.stats.avgEndedDays === null ? 'son 90 günde biten yok' : `bitenlerin ort. süresi ${num(d.stats.avgEndedDays)} gün`} />
      <${Kpi} label="Ortalama süre" value=${d.stats.avgDays === null ? '—' : `${num(d.stats.avgDays)} gün`} sub="aktif ilişkilerin" />
      <${Kpi} label="Bekleyen teklif" value=${num(d.stats.pending)} sub="24 saat içinde yanıt bekliyor" />
      <${Kpi}
        label="Eski Çift bağı"
        value=${num(d.stats.legacy)}
        sub="ilişki olmayan"
        tone=${d.stats.legacy ? 'warn' : ''}
        note=${d.stats.legacy ? 'Birden çok Çift bağı olanların diğer bağları: Bağlar sekmesinde Çift olarak durur, kalp ve sıralama almaz.' : ''}
      />
      ${d.stats.todayXp !== undefined && html`<${Kpi} label="Bugün kazanılan İDP" value=${num(d.stats.todayXp)} sub=${`${num(d.stats.todayCouples)} çift`} />`}
      ${d.stats.tasksToday !== undefined && html`<${Kpi} label="Bugün biten ortak görev" value=${num(d.stats.tasksToday)} sub=${`${num(d.stats.taskCouples)} çift · bu hafta ${num(d.stats.tasksWeek)}`} />`}
    </div>
    ${d.levels && html`<${Card} title="Kalp Seviyesi dağılımı" actions=${html`<a class="btn secondary" href="#/app-gifts">Kalp görselleri</a>`}>
      <p class="muted" style="margin-top:0">Eşikler ve unvanlar Aile ve ilişki › İlişki kuralları’nda. Kalp görselleri Aile ve ilişki › Bağ işaretleri › Kalp Seviyesi'nde; yüklenmeyen seviyede uygulama kendi çizdiği kalbi gösterir.</p>
      <${Table}
        rows=${d.levels.map((l) => ({ ...l, id: l.level }))}
        dense
        columns=${[
          { key: 'level', label: 'Seviye', render: (l) => html`<strong>Lv${l.level}</strong> ${l.title}` },
          { key: 'xp', label: 'Eşik', align: 'right', render: (l) => `${num(l.xp)} İDP` },
          { key: 'count', label: 'Aktif ilişki', align: 'right', render: (l) => num(l.count) },
        ]}
      />
    </${Card}>`}`}</${Loading}>

    <${Card}
      title="Kayıt inceleme"
      actions=${html`<form class="row gap" onSubmit=${search}>
        <select value=${status} onChange=${(e) => (setOffset(0), setStatus(e.target.value))}>${STATUS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
        <input placeholder="12 haneli ID ya da ad" value=${typed} onInput=${(e) => setTyped(e.target.value)} style="min-width:220px" />
        <${Button} type="submit">Ara</${Button}>
        ${q && html`<${Button} onClick=${() => (setTyped(''), setQ(''), setOffset(0))}>Temizle</${Button}>`}
      </form>`}
    >
      <${Loading} state=${list}>${(d) => html`
        <p class="muted" style="margin-top:0">${num(d.total)} kayıt${q ? ` · "${q}"` : ''}. Teklifi gönderen solda. Kalp: ilişkinin seviyesi ve İlişki Deneyimi; eski puan, bağın eski hesabıdır (eski APK'lar onu gösterir).</p>
        <${Table}
          rows=${d.relationships}
          empty=${q ? 'Bu ID ya da adla kayıt yok' : 'Kayıt yok'}
          columns=${[
            { key: 'a', label: 'Teklif eden', render: (r) => who(r.a) },
            { key: 'b', label: 'Partner', render: (r) => who(r.b) },
            { key: 'status', label: 'Durum', render: (r) => html`<${Badge} s=${(STATE[r.status] ?? ['passive'])[0]} label=${(STATE[r.status] ?? [null, r.status])[1]} />${r.status === 'active' && !r.relationship ? html` <${Badge} s="warning" label="Eski Çift bağı" />` : ''}` },
            { key: 'gift', label: 'Teklif', render: (r) => html`${r.proposalGift.name}${r.price > 0 ? html` <small class="muted">${num(r.price)} jeton</small>` : ''}` },
            { key: 'since', label: 'Başlangıç', render: (r) => (r.since ? html`${dateTimeTr(r.since)}${r.days ? html`<br /><small class="muted">${num(r.days)}. gün</small>` : ''}` : html`<small class="muted">teklif ${dateTimeTr(r.proposedAt)}</small>`) },
            { key: 'end', label: 'Bitiş', render: (r) => (r.endedAt ? html`${dateTimeTr(r.endedAt)}<br /><small class="muted">${r.endReason === 'person' ? (r.endedBy === 'a' ? 'teklif eden bitirdi' : 'partner bitirdi') : (WHY[r.endReason] ?? r.endReason ?? '')}</small>` : html`<span class="muted">—</span>`) },
            { key: 'heart', label: 'Kalp', align: 'right', render: (r) => (r.level ? html`<strong>Lv${r.level}</strong><br /><small class="muted">${num(r.xp)} İDP</small>` : html`<span class="muted">—</span>`) },
            { key: 'score', label: 'Eski puan', align: 'right', render: (r) => num(r.score) },
            ...(can('app.users') ? [{ key: 'fix', label: '', render: (r) => (r.level && r.status === 'active' ? html`<${Button} onClick=${() => setFix(r)}>İDP düzelt</${Button}>` : '') }] : []),
          ]}
        />
        ${(offset > 0 || d.next !== null) && html`<div class="row gap" style="margin-top:10px">
          <${Button} disabled=${offset === 0} onClick=${() => setOffset(Math.max(0, offset - 50))}>Önceki</${Button}>
          <${Button} disabled=${d.next === null} onClick=${() => setOffset(d.next)}>Sonraki</${Button}>
        </div>`}
      `}</${Loading}>
    </${Card}>
    <${Ranks} canClose=${can('app.users')} />
    <${Memories} canDelete=${can('app.users')} />
    <${Suspicious} />
    ${fix && html`<${XpFix} rel=${fix} onClose=${() => setFix(null)} onDone=${() => (setFix(null), list.reload(), stats.reload())} />`}
  </${Page}>`;
}

const BOARDS = [
  ['week', 'Haftalık'],
  ['month', 'Aylık'],
  ['all', 'Tüm Zamanlar'],
  ['rising', 'Yükselen (7 gün)'],
  ['long', 'En Uzun'],
];
const PARTS = [
  ['days', 'Aktif gün'],
  ['room', 'Oda'],
  ['chat', 'Sohbet'],
  ['task', 'Görev'],
  ['event', 'Etkinlik'],
  ['gift', 'Hediye'],
];
const scoreText = (board, v) => (board === 'week' || board === 'month' ? `${num(v)} puan` : board === 'long' ? `${num(v)} gün` : `${num(v)} İDP`);

/** Çift Sıralaması: a board now or a closed period, the closings, closing a finished one by hand. */
function Ranks({ canClose }) {
  const [board, setBoard] = useState('week');
  const [period, setPeriod] = useState('');
  const [closing, setClosing] = useState(false);
  const data = useApi(`/api/app/relationships/rankings?board=${board}${period ? `&period=${period}` : ''}`);
  const periodic = board === 'week' || board === 'month';
  return html`<${Card}
    title="Çift Sıralaması"
    actions=${html`<div class="row gap">
      <select value=${board} onChange=${(e) => (setPeriod(''), setBoard(e.target.value))}>${BOARDS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
      ${canClose && html`<${Button} onClick=${() => setClosing(true)}>Dönemi kapat</${Button}>`}
    </div>`}
  >
    <p class="muted" style="margin-top:0">
      Haftalık ve aylık puan 100 üzerinden: aktif gün 20, ortak oda 20, sohbet 15, görev 20, etkinlik 10, hediye 15 (haftada 30.000 jetonda tavan). Ağırlıklar ve hedefler Aile ve ilişki › İlişki kuralları’nda. Yalnız iki partnerin de "Sıralamada görün" dediği aktif ilişkiler sıralanır; banlı hesap çıkar. Sıralama her dakika yeniden hesaplanır. Pazartesi 00:00 ve ayın 1'i 00:00 (İstanbul) dönem kendiliğinden kapanır: haftalık ilk 10 ve aylık ilk 3 rozet, çerçeve ya da özel kalp alır (yalnız görünüş, jeton ya da elmas yok).
    </p>
    <${Loading} state=${data}>${(d) => html`
      ${d.closings?.length > 0 && html`<div class="row gap wrap" style="margin-bottom:10px">
        <span class="muted">Kapanan dönemler:</span>
        ${d.closings
          .filter((c) => c.board === board)
          .map((c) => html`<${Button} kind=${period === c.start ? 'primary' : ''} onClick=${() => setPeriod(period === c.start ? '' : c.start)}>${c.start} · ${num(c.couples)} çift · ${num(c.awards)} ödül${c.byHand ? ' · elle' : ''}</${Button}>`)}
      </div>`}
      <p class="muted">${period ? `Kapanmış dönem: ${period} (son sıralama)` : `Şu an${d.period ? ` · ${d.period.start} – ${d.period.end}` : ''}${d.hidden ? ` · ${num(d.hidden)} çift sıralamada görünmek istemiyor` : ''}`}</p>
      <${Table}
        rows=${d.rows}
        dense
        empty="Bu dönemde sıralamaya giren çift yok"
        columns=${[
          { key: 'rank', label: 'Sıra', render: (r) => html`<strong>${r.rank}</strong>${r.change !== undefined && r.change !== null && r.change !== 0 ? html` <small style=${r.change > 0 ? 'color:var(--ok)' : 'color:var(--muted, #888)'}>${r.change > 0 ? `▲${r.change}` : `▼${-r.change}`}</small>` : ''}` },
          { key: 'a', label: 'Çift', render: (r) => html`${who(r.a)}<br />${who(r.b)}` },
          ...(r0(d) ? [{ key: 'level', label: 'Kalp', render: (r) => (r.level ? `Lv${r.level}` : '—') }] : []),
          { key: 'score', label: 'Puan', align: 'right', render: (r) => html`<strong>${scoreText(board, r.score)}</strong>` },
          ...(periodic
            ? [{ key: 'parts', label: 'Döküm', render: (r) => (r.parts ? html`<small class="muted">${PARTS.map(([k, l]) => `${l} ${num(r.parts[k] ?? 0)}`).join(' · ')}</small>` : '—') }]
            : []),
          ...(period ? [{ key: 'award', label: 'Ödül', render: (r) => r.award ?? '—' }] : []),
        ]}
      />
    `}</${Loading}>
    ${closing && html`<${CloseRank} board=${periodic ? board : 'week'} onClose=${() => setClosing(false)} onDone=${() => (setClosing(false), data.reload())} />`}
  </${Card}>`;
}
const r0 = (d) => d.rows?.[0] && 'level' in d.rows[0];

const WATCH = {
  same_device: (r) => 'İki partner aynı telefondan giriş yapmış (tek kişi iki hesap olabilir)',
  churn: (r) => `Partnerlerden biri 30 günde ${r.relationships} ilişki başlatmış (ilişki değiştirerek ödül toplama olabilir)`,
  gift_heavy: (r) => `Son 7 günde ${num(r.weekXp)} İDP'nin ${num(r.giftXp)}'i hediyeden (${num(r.giftCoins)} jeton)`,
  capped: (r) => `Son 7 günün ${r.days} gününde günlük İDP tavanına ulaşmış`,
};
/** Şüpheli hareketler (spec §28, §33): the app server's list; read only, points move only with İDP düzelt. */
function Suspicious() {
  const list = useApi('/api/app/relationships/suspicious');
  return html`<${Card} title="Şüpheli hareketler">
    <p class="muted" style="margin-top:0">Uygulamanın sunucusu bu çiftleri incelemeniz için işaretler; kendiliğinden puan silmez. Özel mesaj ya da ses okunmaz, yalnız sayılara bakılır. Gerekirse yukarıdaki listede "İDP düzelt" ile gerekçe yazarak puan düşürün. Eşikler Aile ve ilişki › İlişki kuralları’nda.</p>
    <${Loading} state=${list}>${(d) => html`<${Table}
      rows=${d.couples}
      dense
      empty="Şüpheli hareket yok"
      columns=${[
        { key: 'a', label: 'Çift', render: (x) => html`${who(x.a)}<br />${who(x.b)}` },
        { key: 'level', label: 'Kalp', render: (x) => html`Lv${x.level}<br /><small class="muted">${num(x.xp)} İDP</small>` },
        { key: 'reasons', label: 'Neden', render: (x) => html`${x.reasons.map((r) => html`<div>• ${(WATCH[r.reason] ?? (() => r.reason))(r)}</div>`)}` },
      ]}
    />`}</${Loading}>
  </${Card}>`;
}

/** Anılarımız: the memories couples wrote (the server's own cards aren't listed), newest first; removal with a reason. */
function Memories({ canDelete }) {
  const [offset, setOffset] = useState(0);
  const [del, setDel] = useState(null);
  const list = useApi(`/api/app/relationships/memories?offset=${offset}`);
  return html`<${Card} title="Yazılı anılar">
    <p class="muted" style="margin-top:0">Çiftlerin Anılarımız'a yazdıkları (Kalp Seviyesi 3 ve üstü). Bir partner yazar, öteki onaylar; iletişim bilgisi süzgeçten geçer. Anılar yalnız ikisine görünür; ikisi de "Ortak anıları paylaş" derse profilden onaylı olanlar görünür. Kurallara aykırı bir anıyı gerekçe yazarak kaldırın; denetim kaydına yazılır.</p>
    <${Loading} state=${list}>${(d) => html`
      <${Table}
        rows=${d.memories}
        dense
        empty="Henüz yazılı anı yok"
        columns=${[
          { key: 'at', label: 'Tarih', render: (m) => dateTimeTr(m.at) },
          { key: 'by', label: 'Yazan', render: (m) => html`${who(m.by)}<br /><small class="muted">partner: ${m.partner.name} · ID ${m.partner.publicNo ?? '—'}</small>` },
          { key: 'body', label: 'Anı', render: (m) => html`<span style=${m.deleted ? 'text-decoration:line-through;opacity:.6' : ''}>${m.body}</span>` },
          { key: 'state', label: 'Durum', render: (m) => (m.deleted ? html`<${Badge} s="passive" label=${m.deleted.by === 'staff' ? 'Yönetim kaldırdı' : 'Çift kaldırdı'} />` : m.approved ? html`<${Badge} s="ok" label="Onaylı" />` : html`<${Badge} s="warning" label="Onay bekliyor" />`) },
          ...(canDelete ? [{ key: 'del', label: '', render: (m) => (m.deleted ? '' : html`<${Button} onClick=${() => setDel(m)}>Kaldır</${Button}>`) }] : []),
        ]}
      />
      ${(offset > 0 || d.next !== null) && html`<div class="row gap" style="margin-top:10px">
        <${Button} disabled=${offset === 0} onClick=${() => setOffset(Math.max(0, offset - 50))}>Önceki</${Button}>
        <${Button} disabled=${d.next === null} onClick=${() => setOffset(d.next)}>Sonraki</${Button}>
      </div>`}
    `}</${Loading}>
    ${del && html`<${DeleteMemory} m=${del} onClose=${() => setDel(null)} onDone=${() => (setDel(null), list.reload())} />`}
  </${Card}>`;
}

function DeleteMemory({ m, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const ok = await act(() => post('/api/app/relationships/memories/delete', { id: m.id, reason: reason.trim() }), 'Anı kaldırıldı');
    setBusy(false);
    if (ok) onDone();
  };
  return html`<${Modal} title="Anıyı kaldır" onClose=${onClose}>
    <p class="muted" style="margin-top:0">"${m.body}" iki partnerin anılarından kalkar. Geri alınamaz; denetim kaydına yazılır.</p>
    <label class="field"><span>Gerekçe (en az 5 karakter)</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} placeholder="Ör. Hakaret içeriyor" /></label>
    <div class="row gap" style="justify-content:flex-end;margin-top:12px">
      <${Button} onClick=${onClose}>Vazgeç</${Button}>
      <${Button} kind="primary" disabled=${reason.trim().length < 5 || busy} onClick=${save}>${busy ? 'Kaldırılıyor…' : 'Kaldır'}</${Button}>
    </div>
  </${Modal}>`;
}

/** Closing a finished week (from its Monday) or month (from its 1st) by hand: once; a second close changes nothing. */
function CloseRank({ board, onClose, onDone }) {
  const [kind, setKind] = useState(board);
  const [start, setStart] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start);
  const save = async () => {
    setBusy(true);
    const ok = await act(() => post('/api/app/relationships/rankings/close', { board: kind, period: start }), 'Dönem kapatıldı (zaten kapalıysa değişiklik olmaz)');
    setBusy(false);
    if (ok) onDone();
  };
  return html`<${Modal} title="Dönemi kapat" onClose=${onClose}>
    <p class="muted" style="margin-top:0">Biten bir hafta ya da ayı şimdi kapatır: son sıralama kaydedilir, ödüller verilir, çiftlere bildirilir. Sunucu bunu dönem bitince kendiliğinden yapar; bu düğme yalnız kaçan bir kapanış için. Bir dönem bir kez kapanır.</p>
    <div class="form">
      <label class="field"><span>Dönem</span><select value=${kind} onChange=${(e) => setKind(e.target.value)}><option value="week">Hafta</option><option value="month">Ay</option></select></label>
      <label class="field"><span>${kind === 'week' ? 'Haftanın pazartesisi' : 'Ayın 1’i'}</span><input type="date" value=${start} onInput=${(e) => setStart(e.target.value)} /></label>
    </div>
    <div class="row gap" style="justify-content:flex-end;margin-top:12px">
      <${Button} onClick=${onClose}>Vazgeç</${Button}>
      <${Button} kind="primary" disabled=${!valid || busy} onClick=${save}>${busy ? 'Kapatılıyor…' : 'Kapat'}</${Button}>
    </div>
  </${Modal}>`;
}

/** A correction of one relationship's İDP: an amount (+ or −) and the reason, recorded on both sides. */
function XpFix({ rel, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(amount);
  const valid = Number.isInteger(n) && n !== 0 && Math.abs(n) <= 10_000_000 && reason.trim().length >= 5;
  const save = async () => {
    setBusy(true);
    const ok = await act(() => post('/api/app/relationships/xp', { id: rel.id, amount: n, reason: reason.trim() }), 'Düzeltme kaydedildi; birkaç saniye içinde işlenir');
    setBusy(false);
    if (ok) onDone();
  };
  return html`<${Modal} title=${`İDP düzelt: ${rel.a.name} & ${rel.b.name}`} onClose=${onClose}>
    <p class="muted" style="margin-top:0">Şu an Lv${rel.level}, ${num(rel.xp)} İDP. Düzeltme günlük sınırlara takılmaz; İDP sıfırın altına inmez. Seviye yeni İDP'ye göre değişir; yükselirse ikisine bildirilir. Sahte ya da iptal edilen etkinlik için kullanın.</p>
    <div class="form">
      <label class="field"><span>İDP (+ ekler, − düşer)</span><input inputmode="numeric" value=${amount} onInput=${(e) => setAmount(e.target.value.replace(/[^\d-]/g, ''))} placeholder="Ör. -250" /></label>
      <label class="field"><span>Gerekçe (en az 5 karakter)</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} placeholder="Ör. İptal edilen hediyenin puanı" /></label>
    </div>
    <div class="row gap" style="justify-content:flex-end;margin-top:12px">
      <${Button} onClick=${onClose}>Vazgeç</${Button}>
      <${Button} kind="primary" disabled=${!valid || busy} onClick=${save}>${busy ? 'Kaydediliyor…' : 'Kaydet'}</${Button}>
    </div>
  </${Modal}>`;
}
