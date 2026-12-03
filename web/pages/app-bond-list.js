// Aile ve ilişki › Bağlar: the app's bonds that are not a relationship (Kardeş … Kanka; cix server/api/bond-admin.mjs):
// the numbers by kind and by level, a search by the 12-digit ID or a name, a points correction and ending a bond, each
// with its reason (audited on both sides). Couples are İlişkiler; the pictures are Bağ işaretleri, the rules Bağlar ve
// Koruma. Permission app.users.
import { Badge, Button, Card, Kpi, Loading, Modal, Page, Table, act, dateTimeTr, html, num, post, useApi, useApp, useState } from '../lib.js';
import { ownMark } from '../bond-looks.js';

const STATUS = [
  ['active', 'Aktif'],
  ['pending', 'Bekleyen istek'],
  ['ended', 'Biten'],
  ['all', 'Hepsi'],
];
const STATE = { active: ['ok', 'Aktif'], pending: ['warning', 'Yanıt bekliyor'], ended: ['passive', 'Bitti'], refused: ['passive', 'Reddedildi'], expired: ['passive', 'Süresi doldu'], withdrawn: ['passive', 'Geri çekildi'] };
const WHY = { idle: 'hediyesiz kaldı', gone: 'hesap kapandı', refund: 'satın alma iadesi', block: 'engel', upgrade: 'ilişkiye dönüştü', staff: 'yönetim bitirdi' };
const ended = (r) => (r.endReason === 'person' ? (r.endedBy === 'a' ? 'isteyen bitirdi' : 'kabul eden bitirdi') : (WHY[r.endReason] ?? ''));
const PAGE = 50;
const mark = (kind, level, px = 34) => html`<img src=${ownMark(kind, level)} alt="" width=${px} height=${px} style="object-fit:contain;flex:none" />`;
const who = (p) => html`${p.name} <small class="muted">ID ${p.publicNo ?? '—'}</small>`;

export function AppBondList() {
  const { can, meta } = useApp();
  const stats = useApi(meta.app_link ? '/api/app/bonds/stats' : null);
  const [status, setStatus] = useState('active');
  const [kind, setKind] = useState('');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [fix, setFix] = useState(null);
  const [end, setEnd] = useState(null);
  const old = !!stats.error && /404|bulunamad|Not found/i.test(stats.error.message);
  const list = useApi(meta.app_link && !old ? `/api/app/bonds?status=${status}&offset=${offset}${kind ? `&kind=${kind}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}` : null);
  const pick = (set) => (v) => (setOffset(0), set(v));
  const search = (e) => {
    e?.preventDefault?.();
    pick(setQ)(typed.trim());
  };
  const done = () => (setFix(null), setEnd(null), list.reload(), stats.reload());
  const body = !meta.app_link
    ? html`<div class="empty">Uygulama bağlantısı ayarlı değil.</div>`
    : old
      ? html`<div class="empty">Bu sayfa uygulamanın sunucusu güncellenince açılır.</div>`
      : html`
    <${Loading} state=${stats}>${(d) => html`
      <div class="kpis">
        <${Kpi} label="Aktif bağ" value=${num(d.stats.active)} sub=${`bu hafta +${num(d.stats.newWeek)}`} />
        <${Kpi} label="Bekleyen istek" value=${num(d.stats.pending)} sub="yanıt bekliyor" />
        <${Kpi} label="Bu hafta biten" value=${num(d.stats.endedWeek)} sub="her nedenle" />
        <${Kpi} label="Bitmek üzere" value=${num(d.stats.endingSoon)} sub="uzun süredir hediyesiz" tone=${d.stats.endingSoon ? 'warn' : ''} />
      </div>
    `}</${Loading}>
    <${Card}
      title="Bağ ara"
      actions=${html`<form class="row gap wrap" onSubmit=${search}>
        <select value=${kind} onChange=${(e) => pick(setKind)(e.target.value)} aria-label="Bağ türü"><option value="">Bütün türler</option>${(stats.data?.kinds ?? []).map((k) => html`<option value=${k.id}>${k.label}</option>`)}</select>
        <select value=${status} onChange=${(e) => pick(setStatus)(e.target.value)} aria-label="Durum">${STATUS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
        <input placeholder="12 haneli ID ya da ad" aria-label="12 haneli ID ya da ad" value=${typed} onInput=${(e) => setTyped(e.target.value)} style="min-width:200px" />
        <${Button} type="submit">Ara</${Button}>
        ${q && html`<${Button} onClick=${() => (setTyped(''), pick(setQ)(''))}>Temizle</${Button}>`}
      </form>`}
    >
      <${Loading} state=${list}>${(d) => html`
        <p class="muted" style="margin-top:0">${num(d.total)} kayıt. İsteği gönderen üstte.</p>
        <${Table}
          rows=${d.bonds}
          empty=${q ? 'Bu ID ya da adla bağ yok' : 'Bağ yok'}
          columns=${[
            { key: 'kind', label: 'Bağ', render: (r) => html`<div class="row gap" style="align-items:center">${mark(r.kind, r.level)}<div><strong>${r.label}</strong><br /><small class="muted">Lv${r.level}</small></div></div>` },
            { key: 'people', label: 'Kişiler', render: (r) => html`${who(r.a)}<br />${who(r.b)}` },
            { key: 'status', label: 'Durum', render: (r) => html`<${Badge} s=${(STATE[r.status] ?? ['passive'])[0]} label=${(STATE[r.status] ?? [null, r.status])[1]} />${r.endedAt && ended(r) ? html`<br /><small class="muted">${ended(r)}</small>` : ''}` },
            { key: 'score', label: 'Puan', align: 'right', render: (r) => html`<strong>${num(r.score)}</strong><br /><small class="muted">hediye ${num(r.giftPoints)} · sohbet ${num(r.talkPoints)} · düşen ${num(r.lostPoints)}</small>` },
            { key: 'since', label: 'Başlangıç', render: (r) => (r.since ? dateTimeTr(r.since) : html`<small class="muted">istek ${dateTimeTr(r.askedAt)}</small>`) },
            { key: 'quiet', label: 'Son hediye', render: (r) => (r.endedAt ? html`<small class="muted">bitti ${dateTimeTr(r.endedAt)}</small>` : r.quietDays === null ? '—' : html`${r.quietDays === 0 ? 'bugün' : `${num(r.quietDays)} gün önce`}${r.endsInDays !== null && r.endsInDays <= 3 ? html`<br /><small class="muted">${num(r.endsInDays)} gün sonra biter</small>` : ''}`) },
            ...(can('app.users') ? [{ key: 'act', label: '', render: (r) => (r.status === 'active' ? html`<div class="row gap"><${Button} onClick=${() => setFix(r)}>Puan</${Button}><${Button} kind="danger" onClick=${() => setEnd(r)}>Bitir</${Button}></div>` : '') }] : []),
          ]}
        />
        ${(offset > 0 || d.next !== null) && html`<div class="row gap" style="margin-top:10px">
          <${Button} disabled=${offset === 0} onClick=${() => setOffset(Math.max(0, offset - PAGE))}>Önceki</${Button}>
          <${Button} disabled=${d.next === null} onClick=${() => setOffset(d.next)}>Sonraki</${Button}>
        </div>`}
      `}</${Loading}>
    </${Card}>
    <${Loading} state=${stats}>${(d) => html`
      <${Card} title="Türler">
        <${Table}
          dense
          rows=${d.kinds}
          onRow=${(k) => pick(setKind)(kind === k.id ? '' : k.id)}
          columns=${[
            { key: 'label', label: 'Bağ', render: (k) => html`<div class="row gap" style="align-items:center">${mark(k.id, k.topLevel || 1, 28)}<strong>${k.label}</strong></div>` },
            { key: 'active', label: 'Aktif', align: 'right', render: (k) => num(k.active) },
            { key: 'newWeek', label: 'Bu hafta yeni', align: 'right', render: (k) => num(k.newWeek) },
            { key: 'endedWeek', label: 'Bu hafta biten', align: 'right', render: (k) => num(k.endedWeek) },
            { key: 'pending', label: 'Bekleyen', align: 'right', render: (k) => num(k.pending) },
            { key: 'avgLevel', label: 'Ortalama seviye', align: 'right', render: (k) => (k.avgLevel === null ? '—' : `Lv${String(k.avgLevel).replace('.', ',')}`) },
            { key: 'topLevel', label: 'En yüksek', align: 'right', render: (k) => (k.topLevel ? `Lv${k.topLevel}` : '—') },
          ]}
        />
      </${Card}>
      <${Card} title="Seviyeler" actions=${html`<a class="btn secondary" href="#/ayar/baglar">Puanları değiştir</a>`}>
        <${Table}
          dense
          rows=${d.levels.filter((l) => l.count > 0).map((l) => ({ ...l, id: l.level }))}
          empty="Aktif bağ yok"
          columns=${[
            { key: 'level', label: 'Seviye', render: (l) => html`<strong>Lv${l.level}</strong>` },
            { key: 'points', label: 'Gereken puan', align: 'right', render: (l) => num(l.points) },
            { key: 'count', label: 'Aktif bağ', align: 'right', render: (l) => num(l.count) },
          ]}
        />
      </${Card}>
    `}</${Loading}>
    ${fix && html`<${BondAction} bond=${fix} score onClose=${() => setFix(null)} onDone=${done} />`}
    ${end && html`<${BondAction} bond=${end} onClose=${() => setEnd(null)} onDone=${done} />`}`;
  return html`<${Page} title="Bağlar" subtitle="Çift dışındaki bağlar: kim kiminle, kaç puanda.">${body}</${Page}>`;
}

/** A points correction (`score`) or ending the bond; both ask a reason. */
function BondAction({ bond, score = false, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(amount);
  const valid = reason.trim().length >= 5 && (!score || (Number.isInteger(n) && n !== 0 && Math.abs(n) <= 100_000 && bond.score + n >= 0));
  const save = async () => {
    setBusy(true);
    const ok = await act(
      () => (score ? post('/api/app/bonds/score', { id: bond.id, amount: n, reason: reason.trim() }) : post('/api/app/bonds/end', { id: bond.id, reason: reason.trim() })),
      score ? 'Puan düzeltildi' : 'Bağ bitirildi',
    );
    setBusy(false);
    if (ok) onDone();
  };
  return html`<${Modal} title=${`${score ? 'Puan düzelt' : 'Bağı bitir'}: ${bond.a.name} ve ${bond.b.name}`} onClose=${onClose}>
    <p class="muted" style="margin-top:0">${bond.label} bağı, Lv${bond.level}, ${num(bond.score)} puan. ${score ? 'Seviye yeni puana göre değişir, ikisine de bildirilir.' : 'Seviye ve ödüller sıfırlanır, jeton iade edilmez, ikisine de bildirilir. Geri alınamaz.'}</p>
    <div class="form">
      ${score && html`<label class="field"><span>Puan (+ ekler, − düşer)</span><input inputmode="numeric" value=${amount} onInput=${(e) => setAmount(e.target.value.replace(/[^\d-]/g, ''))} placeholder="Ör. -50" /></label>`}
      <label class="field"><span>Gerekçe (en az 5 karakter)</span><input value=${reason} maxlength="300" onInput=${(e) => setReason(e.target.value)} placeholder=${score ? 'Ör. Destek talebi' : 'Ör. Kural ihlali'} /></label>
    </div>
    <div class="row gap" style="justify-content:flex-end;margin-top:12px">
      <${Button} onClick=${onClose}>Vazgeç</${Button}>
      <${Button} kind=${score ? 'primary' : 'danger'} disabled=${!valid || busy} onClick=${save}>${busy ? 'Kaydediliyor…' : score ? 'Puanı düzelt' : 'Bağı bitir'}</${Button}>
    </div>
  </${Modal}>`;
}
