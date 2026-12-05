// Oda sıralaması (the owners' "Dinamik Oda Sıralama Sistemi", 29 Nov 2026): the app's Odalar › Popüler order. The app
// counts every open room every minute (cix server/api/room-rank.mjs): this page shows each room's score and its six
// parts, recounts now, and pins a room (by its owner's 12-digit ID) to a place at the top of the list, for good or until
// a time. The numbers behind the score are Odalar ve oyunlar › Sıralama kuralları (a card per criterion); this page sums
// them up on top ("Puan nasıl hesaplanır"). Oda açma izni (5 Dec 2026): a person, by ID, may open a room without the
// Cömertlik level (the app's rooms.mjs mayOpenRoom), e.g. the management's support room.
import { Button, Card, Loading, Modal, Page, Table, ID_HINT, act, dateTimeTr, html, num, post, toast, useApi, useApp, useState } from '../lib.js';

const PARTS = [
  ['users', 'Kullanıcı', 'rankUsersMax'],
  ['voice', 'Sesli', 'rankVoiceMax'],
  ['stay', 'Kalma', 'rankStayMax'],
  ['gifts', 'Hediye', 'rankGiftMax'],
  ['chat', 'Yazılı', 'rankChatMax'],
  ['returning', 'Tekrar', 'rankReturnMax'],
];
const ON = { users: 'rankUsersOn', voice: 'rankVoiceOn', stay: 'rankStayOn', gifts: 'rankGiftOn', chat: 'rankChatOn', returning: 'rankReturnOn' };
const who = (o) => html`${o.name}${o.publicNo ? html` <small class="muted">ID ${o.publicNo}</small>` : ''}`;
/** A datetime-local value (the browser's time) from an ISO time, and back. */
const toLocal = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v) => (v ? new Date(v).toISOString() : null);

export function AppRoomRank() {
  const { can } = useApp();
  const editable = can('app.settings');
  const data = useApi('/api/app/room-rank');
  const [pin, setPin] = useState(null);
  const [allow, setAllow] = useState(false);
  const [busy, setBusy] = useState(false);
  const recompute = async () => {
    setBusy(true);
    const r = await act(() => post('/api/app/room-rank/recompute'), 'Puanlar yeniden hesaplandı');
    setBusy(false);
    if (r) data.reload();
  };
  const unpin = async (p) => {
    if (!confirm(`${p.owner.name} odasının sabitlemesi kaldırılsın mı?`)) return;
    if (await act(() => post('/api/app/room-rank/unpin', { owner: p.owner.id }), 'Sabitleme kaldırıldı')) data.reload();
  };

  const disallow = async (g) => {
    if (!confirm(`${g.user.name} kişisinin oda açma izni geri alınsın mı? Açık odası kapanmaz.`)) return;
    if (await act(() => post('/api/app/room-rank/disallow', { user: g.user.id }), 'İzin geri alındı')) data.reload();
  };

  return html`<${Page}
    title="Oda sıralaması"
    subtitle="Uygulamadaki Odalar › Popüler sırası. Her açık oda her dakika 100 puan üzerinden hesaplanır; sabitlenen odalar en başta durur."
    actions=${html`
      <a class="btn secondary" href="#/ayar/siralama">Oranları değiştir</a>
      ${editable && html`<${Button} onClick=${recompute} disabled=${busy}>${busy ? 'Hesaplanıyor…' : 'Şimdi hesapla'}</${Button}>`}
      ${editable && html`<${Button} kind="primary" onClick=${() => setPin({})}>+ Oda sabitle</${Button}>`}
    `}
  >
    <${Loading} state=${data}>${(d) => html`
      <${HowItCounts} r=${d.rules} />

      <${Card} title="Sabitlenen odalar">
        <p class="muted" style="margin-top:0">Sabitleme oda sahibine bağlıdır: oda kapanıp yeniden açılsa da yerinde kalır. Bitiş zamanı geçen sabitleme kendiliğinden düşer. Sabitlenen oda içinde kimse yokken de listede görünür. Eski uygulamalar listeyi kendi içinde kişi sayısına göre dizdiği için sabitlemeyi yalnız yeni uygulama gösterir.</p>
        <${Table}
          rows=${d.pins}
          empty="Sabitlenen oda yok"
          columns=${[
            { key: 'position', label: 'Sıra', render: (p) => html`<strong>${p.position}</strong>` },
            { key: 'owner', label: 'Oda sahibi', render: (p) => who(p.owner) },
            { key: 'room', label: 'Oda', render: (p) => (p.room ? html`<span class="badge ok">Açık</span>` : html`<span class="badge">Kapalı</span>`) },
            { key: 'until', label: 'Bitiş', render: (p) => (p.expired ? html`<span class="badge warn">Süresi doldu</span>` : p.until ? dateTimeTr(p.until) : 'Süresiz') },
            { key: 'note', label: 'Not', render: (p) => p.note || html`<span class="muted">—</span>` },
            { key: 'by', label: 'Sabitleyen', render: (p) => html`${p.by} <small class="muted">${dateTimeTr(p.createdAt)}</small>` },
            ...(editable
              ? [
                  {
                    key: 'act',
                    label: '',
                    render: (p) => html`<div class="row gap"><${Button} onClick=${() => setPin({ owner: p.owner.publicNo ?? p.owner.id, position: p.position, until: toLocal(p.until), note: p.note })}>Düzenle</${Button}><${Button} kind="danger" onClick=${() => unpin(p)}>Kaldır</${Button}></div>`,
                  },
                ]
              : []),
          ]}
        />
      </${Card}>

      <${Card} title="Oda açma izni" actions=${editable && html`<${Button} onClick=${() => setAllow(true)}>+ İzin ver</${Button}>`}>
        <p class="muted" style="margin-top:0">Bu kişiler Cömertlik seviyesi sorulmadan kendi odasını açar (ör. destek odası).</p>
        <${Table}
          rows=${d.openGrants ?? []}
          empty="İzin verilen kimse yok"
          columns=${[
            { key: 'user', label: 'Kişi', render: (g) => who(g.user) },
            { key: 'room', label: 'Oda', render: (g) => (g.room ? html`<span class="badge ok">Açık</span>` : html`<span class="badge">Açmadı</span>`) },
            { key: 'note', label: 'Not', render: (g) => g.note || html`<span class="muted">—</span>` },
            { key: 'by', label: 'Veren', render: (g) => html`${g.by} <small class="muted">${dateTimeTr(g.createdAt)}</small>` },
            ...(editable ? [{ key: 'act', label: '', render: (g) => html`<${Button} kind="danger" onClick=${() => disallow(g)}>Geri al</${Button}>` }] : []),
          ]}
        />
      </${Card}>

      <${Card} title="Odaların puanı" actions=${html`<small class="muted">${d.computedAt ? `Son hesap: ${dateTimeTr(d.computedAt)}` : 'Henüz hesaplanmadı'}</small>`}>
        <p class="muted" style="margin-top:0">
          Konuşma ve yazılı sohbeti telefonlar dakikada bir bildirir; sunucu yalnız o anda odada olanlardan sayar.
          ${!d.presence && ' Ses sunucusunun giriş-çıkış bildirimleri henüz gelmiyor: odadakiler ses sunucusuna sorularak sayılır.'}
        </p>
        <${Table}
          rows=${d.rooms}
          empty="Açık oda yok"
          dense
          columns=${[
            { key: 'rank', label: '#', render: (r) => d.rooms.indexOf(r) + 1 },
            { key: 'title', label: 'Oda', render: (r) => html`${r.title}${r.pinned ? html` <span class="badge info">Sabit</span>` : ''}` },
            { key: 'owner', label: 'Sahibi', render: (r) => who(r.owner) },
            { key: 'score', label: 'Puan', align: 'right', render: (r) => (r.score === null ? html`<span class="muted">—</span>` : html`<strong>${r.score}</strong>`) },
            ...PARTS.map(([k, name, max]) => ({ key: k, label: name, align: 'right', render: (r) => (r.parts ? html`${r.parts[k]}<small class="muted">/${d.rules[ON[k]] ? d.rules[max] : 0}</small>` : '—') })),
            { key: 'people', label: 'Kişi', align: 'right', render: (r) => (r.counts ? html`${r.counts.counted}<small class="muted"> / ${r.counts.people}${r.counts.afk ? ` · ${r.counts.afk} AFK` : ''}</small>` : num(r.listeners)) },
            { key: 'avg', label: 'Ort. kalma', align: 'right', render: (r) => (r.counts ? `${num(r.counts.avgMin, 1)} dk` : '—') },
            { key: 'coins', label: 'Hediye', align: 'right', render: (r) => (r.counts ? `${num(r.counts.giftCoins)} jeton` : '—') },
            ...(editable ? [{ key: 'pin', label: '', render: (r) => (r.pinned ? '' : html`<${Button} onClick=${() => setPin({ owner: r.owner.publicNo ?? r.owner.id })}>Sabitle</${Button}>`) }] : []),
          ]}
        />
      </${Card}>
    `}</${Loading}>
    ${allow && html`<${AllowForm} onClose=${() => setAllow(false)} onDone=${() => (setAllow(false), data.reload())} />`}
    ${pin && html`<${PinForm} initial=${pin} onClose=${() => setPin(null)} onDone=${() => (setPin(null), data.reload())} />`}
  </${Page}>`;
}

/**
 * The score in one table (owners, 30 Nov 2026: which is the score and which are its factors?): each criterion, on or
 * off, how it earns points with today's numbers, and its most; the total; who is never counted; and the mic rule.
 */
function HowItCounts({ r }) {
  const fmt = (n) => num(n);
  const rows = [
    ['users', '1. Kullanıcı sayısı', `Odadaki her farklı kişi (dinleyiciler dahil) ${fmt(r.rankUsersPer)} puan`],
    ['voice', '2. Sesli sohbet', `Son ${fmt(r.rankVoiceWindowMin)} dakikada en az ${fmt(r.rankVoiceMinSec)} saniye konuşan her kişi ${fmt(r.rankVoicePer)} puan`],
    ['stay', '3. Odada kalma', `Odadakilerin ortalama kalma süresinin her dakikası ${fmt(r.rankStayPerMin)} puan`],
    ['gifts', '4. Hediyeler', `Son ${fmt(r.rankGiftWindowMin)} dakikada odada gönderilen hediyelerin her ${fmt(r.rankGiftCoins)} jetonu 1 puan`],
    ['chat', '5. Yazılı sohbet', `Son ${fmt(r.rankChatWindowMin)} dakikada sohbete yazan her kişi ${fmt(r.rankChatPer)} puan`],
    ['returning', '6. Tekrar gelenler', `Son ${fmt(r.rankReturnWindowH)} saatte odaya gelmiş, en az ${fmt(r.rankReturnGapMin)} dakika ayrı kalıp dönen her kişi ${fmt(r.rankReturnPer)} puan`],
  ].map(([k, name, how]) => ({ k, name, how, on: !!r[ON[k]], max: r[PARTS.find(([p]) => p === k)[2]] }));
  const total = rows.filter((x) => x.on).reduce((a, x) => a + x.max, 0);
  return html`<${Card} title="Puan nasıl hesaplanır" actions=${html`<a class="btn secondary" href="#/ayar/siralama">Değiştir</a>`}>
    <p class="muted" style="margin-top:0">Her açık oda her ${fmt(r.rankEverySec)} saniyede bir puanlanır. Puan altı kriterin toplamıdır; her kriter kendi en çok puanını aşamaz. Sabitlenen odalar puandan bağımsız olarak en üstte durur.</p>
    <${Table} dense rows=${rows} columns=${[
      { key: 'name', label: 'Kriter', render: (x) => html`<strong>${x.name}</strong>` },
      { key: 'on', label: 'Durum', render: (x) => (x.on ? html`<span class="badge ok">Açık</span>` : html`<span class="badge">Kapalı</span>`) },
      { key: 'how', label: 'Nasıl puan alır', render: (x) => html`<div style="white-space:normal;min-width:260px">${x.how}</div>` },
      { key: 'max', label: 'En çok', align: 'right', render: (x) => (x.on ? html`<strong>${fmt(x.max)}</strong>` : html`<span class="muted">0</span>`) },
    ]} />
    <p style="margin-bottom:4px"><strong>Toplam en çok: ${fmt(total)} puan</strong></p>
    <p class="muted" style="margin:0">Sayılmayanlar: ${fmt(r.rankMinStaySec)} saniyeden kısa kalanlar ve AFK olanlar (uygulama arka planda ya da ${fmt(r.rankAfkMin)} dakikadır ekrana dokunmamış). Mikrofonda AFK: ${r.rankAfkSeatMin ? `mikrofonu kapalı ve ${fmt(r.rankAfkSeatMin)} dakikadır dokunmayan kişi Balkon’a alınır, ${fmt(r.rankAfkSeatHoldMin ?? 0)} dakika mikrofona çıkamaz` : 'kapalı'}.</p>
  </${Card}>`;
}

function PinForm({ initial, onClose, onDone }) {
  const [f, setF] = useState({ owner: initial.owner ?? '', position: initial.position ?? 1, until: initial.until ?? '', note: initial.note ?? '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    const r = await act(() => post('/api/app/room-rank/pin', { owner: String(f.owner).trim(), position: Number(f.position), until: fromLocal(f.until), note: f.note.trim() }));
    setBusy(false);
    if (r) {
      toast(`${r.pin.owner.name} odası ${r.pin.position}. sıraya sabitlendi`);
      onDone();
    }
  };
  return html`<${Modal} title="Oda sabitle" onClose=${onClose}>
    <label class="field"><span>Oda sahibinin ID'si</span><input value=${f.owner} onInput=${set('owner')} placeholder="1005 7925 9012" title=${ID_HINT} /></label>
    <label class="field"><span>Sıra (1 en üst)</span><input type="number" min="1" max="100" value=${f.position} onInput=${set('position')} /></label>
    <label class="field"><span>Bitiş (boş: süresiz)</span><input type="datetime-local" value=${f.until} onInput=${set('until')} /></label>
    <label class="field"><span>Not (isteğe bağlı)</span><input value=${f.note} maxLength="200" onInput=${set('note')} placeholder="Ör. hafta sonu kampanyası" /></label>
    <p class="muted">Aynı oda sahibi için yeniden kaydetmek sırayı, bitişi ve notu değiştirir. Aynı sıradaki iki sabitlemeden önce kaydedilen üstte durur.</p>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy || !String(f.owner).trim()} onClick=${save}>${busy ? 'Kaydediliyor…' : 'Sabitle'}</${Button}></div>
  </${Modal}>`;
}

function AllowForm({ onClose, onDone }) {
  const [f, setF] = useState({ user: '', note: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e?.preventDefault?.();
    setBusy(true);
    const r = await act(() => post('/api/app/room-rank/allow', { user: String(f.user).trim(), note: f.note.trim() }));
    setBusy(false);
    if (r) {
      toast(`${r.grant.user.name} artık oda açabilir`);
      onDone();
    }
  };
  return html`<${Modal} title="Oda açma izni ver" onClose=${onClose}>
    <form onSubmit=${save}>
      <label class="field"><span>Kişinin ID'si</span><input id="f_user" value=${f.user} onInput=${set('user')} placeholder="1005 7925 9012" title=${ID_HINT} /></label>
      <label class="field"><span>Not (isteğe bağlı)</span><input id="f_note" value=${f.note} maxLength="200" onInput=${set('note')} placeholder="Ör. destek odası" /></label>
      <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" type="submit" disabled=${busy || !String(f.user).trim()}>${busy ? 'Kaydediliyor…' : 'İzin ver'}</${Button}></div>
    </form>
  </${Modal}>`;
}
