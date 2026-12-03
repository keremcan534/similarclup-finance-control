// API oyunları (the app's game-providers.mjs, cix docs/API_OYUNLARI.md): other companies' games in the app's games
// section, played on their servers and paid from our wallet. Staff add a provider (its secret is shown once), its
// games, and switch each between Kapalı, Yalnız yöneticiler and Herkese açık; the report shows what was played.
// Nothing is on until a provider and a game are both switched on. Opening a game of chance to everyone asks twice:
// the app answers 409 "onay gerekli" and the same change goes again with `confirm: true` once staff agree here.
import { Button, Card, Form, Loading, Modal, Page, Table, Tabs, act, dateTimeTr, html, num, post, useApi, useApp, usePrompt, useState } from '../lib.js';

export const STATUS = [
  ['off', 'Kapalı'],
  ['staff', 'Yalnız yöneticiler'],
  ['on', 'Herkese açık'],
];
const STATUS_KIND = { off: 'muted', staff: 'warn', on: 'ok' };
const pill = (label, kind) => html`<span class=${`badge ${kind}`}>${label}</span>`;
const statusPill = (s) => pill(Object.fromEntries(STATUS)[s] ?? s, STATUS_KIND[s] ?? 'muted');
/** The tree: a provider a branch (it folds), its games the leaves, joined by a line on the left. */
const TREE_CSS = `
.gtree, .gtree ul { list-style: none; margin: 0; padding: 0; }
.gtree > li { border: 1px solid var(--border); border-radius: 10px; margin-bottom: 10px; background: var(--bg); }
.gtree summary { cursor: pointer; list-style: none; padding: 10px 12px; }
.gtree summary::-webkit-details-marker { display: none; }
.gtree summary::before { content: '▸'; display: inline-block; width: 14px; transition: transform .15s; color: var(--muted); }
.gtree details[open] > summary::before { transform: rotate(90deg); }
.gtree-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.gtree-name { display: inline-flex; align-items: center; gap: 6px; min-width: 220px; }
.gtree-name img { border-radius: 6px; object-fit: cover; }
.gtree-noicon { width: 28px; text-align: center; }
.gtree-act { margin-left: auto; }
.gtree-info { padding: 0 12px 8px 34px; }
.gtree-games { margin: 0 12px 12px 19px !important; border-left: 2px solid var(--border); }
.gtree-games > li { position: relative; padding: 8px 0 8px 18px; border-bottom: 1px dashed var(--border); }
.gtree-games > li:last-child { border-bottom: 0; }
.gtree-games > li::before { content: ''; position: absolute; left: 0; top: 50%; width: 12px; border-top: 2px solid var(--border); }
.gtree-games.empty-line { padding: 6px 0 6px 18px; }
@media (prefers-reduced-motion: reduce) { .gtree summary::before { transition: none; } }
`;
const PERIODS = [
  ['today', 'Bugün'],
  ['week', 'Bu hafta'],
  ['month', 'Bu ay'],
  ['kept', 'Son 180 gün'],
];

/** The provider form's body: an existing provider's id can't change (it is in its wallet address). */
export function providerBody(v, confirm = false) {
  const body = { id: String(v.id ?? '').trim(), name: String(v.name ?? '').trim(), launchUrl: String(v.launchUrl ?? '').trim(), money: !!v.money, status: v.status || 'off' };
  if (confirm) body.confirm = true;
  return body;
}

/**
 * The game form's body; numbers as numbers, an empty icon as none. `was`: the game being changed. Its icon is left out
 * while it is the same: an app file's address is this panel's own here, which the app refuses.
 */
export function gameBody(v, was = null, confirm = false) {
  const icon = String(v.icon ?? '').trim() || null;
  const body = {
    id: String(v.id ?? '').trim(),
    provider: v.provider,
    code: String(v.code ?? '').trim(),
    name: String(v.name ?? '').trim(),
    ...(was && icon === (was.icon ?? null) ? {} : { icon }),
    category: v.category || 'diger',
    chance: !!v.chance,
    status: v.status || 'off',
    sort: Number(v.sort || 0),
    orientation: v.orientation || 'portrait',
    minLevel: Number(v.minLevel || 0),
  };
  if (confirm) body.confirm = true;
  return body;
}

/** The app asks twice before a game of chance opens to everyone (409); staff read why and agree, then it goes again. */
const CHANCE_WARNING =
  'Bu değişiklikle bir şans oyunu herkese açılıyor: satın alınan jetonla oynanır (kazanç yalnız oyun jetonu olarak yazılır, nakde dönmez). ' +
  'Şans oyunları için hukuki soru hâlâ açık; avukat görüşü alınmadan açılmamalı. Oyun Google Play ve App Store beyanında yazılmalı; ' +
  'mağaza incelemesinden sonra gizlice açılan oyun hesabı kapattırabilir.';

export function AppGames() {
  const { can, meta } = useApp();
  const [ask, prompt] = usePrompt();
  const [tab, setTab] = useState('list');
  const [period, setPeriod] = useState('today');
  const [editing, setEditing] = useState(null); // { kind: 'provider' | 'game', row }
  const [secret, setSecret] = useState(null); // { id, secret, walletUrl }
  const data = useApi(meta?.app_link ? '/api/app/games' : null);
  const report = useApi(meta?.app_link && tab === 'report' ? '/api/app/games/report' : null, [tab]);
  if (!meta?.app_link) return html`<${Page} title="API oyunları"><div class="empty">Uygulama bağlantısı ayarlı değil (FC_APP_URL, FC_APP_API_KEY).</div></${Page}>`;
  const edit = can('app.games');

  /** Sends a change; when the app asks for the second yes, shows why and sends it again with confirm. */
  const send = async (path, body, okText) => {
    try {
      return await post(path, body);
    } catch (e) {
      if (e.status !== 409 || !/onay gerekli/i.test(e.message)) return act(() => Promise.reject(e));
      const v = await ask('Şans oyunu herkese açılıyor', { text: CHANCE_WARNING, label: 'Neden açıyorsun? (denetim kaydına yazılır)', ok: 'Anladım, aç' });
      if (!v) return null;
      // The reason goes into this panel's audit row with the change (the app ignores the field).
      return act(() => post(path, { ...body, confirm: true, note: v.reason }), okText);
    }
  };

  const saveProvider = async (v) => {
    const isNew = !editing?.row;
    const r = await send('/api/app/games/provider', providerBody(v), 'Kaydedildi');
    if (!r) return;
    setEditing(null);
    data.reload();
    if (r.secret) setSecret({ id: r.provider.id, secret: r.secret, walletUrl: r.provider.walletUrl, isNew });
  };
  const saveGame = async (v) => {
    const r = await send('/api/app/games/game', gameBody(v, editing?.row), 'Kaydedildi');
    if (!r) return;
    setEditing(null);
    data.reload();
  };
  const newSecret = async (p) => {
    const v = await ask('Anahtarı yenile', {
      text: `${p.name}: yeni bir gizli anahtar üretilir, eskisi o an çalışmaz. Sağlayıcı yenisini kendi sunucusuna girene kadar oyunlar bahis alamaz. Anahtar sızdıysa ya da kaybolduysa yap.`,
      label: 'Neden?',
      ok: 'Yenile',
    });
    if (!v) return;
    const r = await act(() => post('/api/app/games/provider/secret', { id: p.id }), 'Yeni anahtar üretildi');
    if (r) setSecret({ id: r.id, secret: r.secret, walletUrl: p.walletUrl, isNew: false });
  };

  return html`<${Page}
    title="API oyunları"
    subtitle="Başka şirketlerin oyunları, bizim cüzdanımızla. Bahis önce oyun jetonundan, sonra jetondan düşer; kazanç yalnız oyun jetonu olur (hediyeye, elmasa, nakde dönmez). Bir oyunun görünmesi için hem oyun hem sağlayıcısı açık olmalı."
  >
    ${prompt}
    <${Card}>
      <p class="muted" style="margin:0">
        <b>Önce hukuk ve mağaza:</b> şans oyunlarını avukat görüşü olmadan herkese açmayın; önce bulmaca, kelime gibi şans içermeyen oyunlarla başlayın.
        Her oyun mağaza beyanında yazılmalı. Sağlayıcıyla veri işleme sözleşmesi imzalanmalı. Yeni bir oyunu önce <b>Yalnız yöneticiler</b> durumunda deneyin.
      </p>
    </${Card}>
    <${Tabs} tabs=${[['list', 'Sağlayıcılar ve oyunlar'], ['report', 'Rapor']]} value=${tab} onChange=${setTab} />
    ${tab === 'list'
      ? html`<${Loading} state=${data}>${(d) => html`
          <${Card}
            title="Sağlayıcılar ve oyunları"
            actions=${edit && html`<${Button} kind="primary" onClick=${() => setEditing({ kind: 'provider', row: null })}>Sağlayıcı ekle</${Button}>`}
          >
            ${d.providers.length
              ? html`<ul class="gtree">
                  ${d.providers.map((p) => {
                    const games = d.games.filter((g) => g.provider === p.id);
                    return html`<li key=${p.id}>
                      <details open>
                        <summary class="gtree-row">
                          <span class="gtree-name"><b>${p.name}</b> <small class="muted">${p.id}</small></span>
                          ${statusPill(p.status)} ${p.money ? pill('Jetonla oynanır', 'warn') : pill('Jetonsuz', 'muted')}
                          <small class="muted">${num(games.length)} oyun</small>
                          ${edit &&
                          html`<span class="row gap gtree-act" onClick=${(e) => e.preventDefault()}>
                            <${Button} onClick=${() => setEditing({ kind: 'provider', row: p })}>Düzenle</${Button}>
                            <${Button} onClick=${() => setEditing({ kind: 'game', row: null, provider: p.id })}>Oyun ekle</${Button}>
                            <${Button} kind="danger" onClick=${() => newSecret(p)}>Anahtarı yenile</${Button}>
                          </span>`}
                        </summary>
                        <div class="gtree-info muted">
                          <small>Cüzdan adresi: <code>${p.walletUrl}</code> · Anahtar ${p.secretAt ? `yenilendi ${dateTimeTr(p.secretAt)}` : `üretildi ${dateTimeTr(p.createdAt)}`}${p.status !== 'on' ? ' · Sağlayıcı herkese açık değil: oyunları da görünmez' : ''}</small>
                        </div>
                        ${games.length
                          ? html`<ul class="gtree-games">
                              ${games.map(
                                (g) => html`<li key=${g.id} class="gtree-row">
                                  <span class="gtree-name">
                                    ${g.icon ? html`<img src=${g.icon} alt="" width="28" height="28" />` : html`<span class="gtree-noicon" aria-hidden="true">🎮</span>`}
                                    <b>${g.name}</b> <small class="muted">${g.id} · kod <code>${g.code}</code></small>
                                  </span>
                                  ${statusPill(g.status)} ${g.chance ? pill('Şans oyunu', 'bad') : pill('Şanssız', 'ok')}
                                  <small class="muted">${d.categories.find((c) => c.id === g.category)?.label ?? g.category} · ${g.orientation === 'landscape' ? 'Yatay' : 'Dikey'}${g.minLevel ? ` · en az Cömertlik Lv.${g.minLevel}` : ''} · sıra ${num(g.sort)}</small>
                                  ${edit && html`<span class="gtree-act"><${Button} onClick=${() => setEditing({ kind: 'game', row: g, provider: g.provider })}>Düzenle</${Button}></span>`}
                                </li>`,
                              )}
                            </ul>`
                          : html`<div class="gtree-games empty-line muted"><small>Henüz oyun yok. “Oyun ekle” ile ekleyin.</small></div>`}
                      </details>
                    </li>`;
                  })}
                </ul>`
              : html`<div class="empty">Henüz sağlayıcı yok. Bir oyun şirketiyle anlaştığınızda “Sağlayıcı ekle” ile ekleyin.</div>`}
            <p class="muted"><small>
              Cüzdan adresinin başına uygulama sunucusunun adresi gelir (https://…). Sağlayıcıya bu adresi, gizli anahtarı ve uygulamanın belgesindeki “Sağlayıcı için teknik bilgi” bölümünü verin.
              Şans oyunu yalnız 18 yaşını doldurmuş (doğum tarihi girilmiş) hesaplara görünür. Bahis sınırı ${num(d.settings?.maxBet)} jeton, bir turun kazancı en çok bahsin ${num(d.settings?.maxWinX)} katı (Odalar ve oyunlar › Oyun sınırları).
            </small></p>
            <style>${TREE_CSS}</style>
          </${Card}>
          ${editing?.kind === 'provider' &&
          html`<${Modal} title=${editing.row ? `${editing.row.name}: düzenle` : 'Sağlayıcı ekle'} onClose=${() => setEditing(null)}>
            <${Form}
              initial=${editing.row ? { ...editing.row } : { status: 'off', money: false }}
              onCancel=${() => setEditing(null)}
              onSubmit=${saveProvider}
              submitLabel=${editing.row ? 'Kaydet' : 'Ekle ve anahtarı üret'}
              fields=${[
                ...(editing.row ? [] : [{ name: 'id', label: 'Kimlik', required: true, placeholder: 'acme', hint: 'Küçük harf, rakam ve tire (2–24). Cüzdan adresinde geçer, sonra değişmez.' }]),
                { name: 'name', label: 'Ad', required: true, placeholder: 'Acme Games' },
                {
                  name: 'launchUrl',
                  label: 'Açılış adresi',
                  required: true,
                  wide: true,
                  placeholder: 'https://oyun.saglayici.com/ac?token={token}&game={game}',
                  hint: `Sağlayıcının verdiği adres, https:// ile başlar ve içinde {token} olmalı. Kullanılabilenler: ${(d.placeholders ?? []).join(' ')}`,
                },
                { name: 'money', label: 'Jetonla oynanır (bahis ve kazanç cüzdandan)', type: 'checkbox', wide: true },
                { name: 'status', label: 'Durum', type: 'select', required: true, options: STATUS },
              ]}
            />
          </${Modal}>`}
          ${editing?.kind === 'game' &&
          html`<${Modal} title=${editing.row ? `${editing.row.name}: düzenle` : 'Oyun ekle'} onClose=${() => setEditing(null)}>
            <${Form}
              initial=${editing.row ? { ...editing.row } : { provider: editing.provider, status: 'staff', category: 'diger', chance: true, orientation: 'portrait', sort: 0, minLevel: 0 }}
              onCancel=${() => setEditing(null)}
              onSubmit=${saveGame}
              fields=${[
                ...(editing.row ? [] : [{ name: 'id', label: 'Kimlik (bizim)', required: true, placeholder: 'yildiz-bulmaca', hint: 'Küçük harf, rakam ve tire (2–40). Sonra değişmez.' }]),
                ...(editing.row ? [] : [{ name: 'provider', label: 'Sağlayıcı', type: 'select', required: true, options: d.providers.map((p) => [p.id, p.name]) }]),
                { name: 'code', label: 'Sağlayıcıdaki kodu', required: true, placeholder: 'puzzle_01' },
                { name: 'name', label: 'Ad (uygulamada görünen)', required: true },
                { name: 'icon', label: 'İkon adresi', wide: true, placeholder: 'https://…/ikon.png', hint: 'https ile başlayan bir resim adresi; boş bırakılabilir.' },
                { name: 'category', label: 'Kategori', type: 'select', required: true, options: (d.categories ?? []).map((c) => [c.id, c.label]) },
                { name: 'orientation', label: 'Ekran yönü', type: 'select', required: true, options: [['portrait', 'Dikey'], ['landscape', 'Yatay']] },
                { name: 'chance', label: 'Şans oyunu (sonucu şans belirler)', type: 'checkbox', wide: true, hint: 'Emin değilseniz işaretli bırakın: şans oyunu 18 yaş altına görünmez ve herkese açılırken ikinci onay ister.' },
                { name: 'status', label: 'Durum', type: 'select', required: true, options: STATUS },
                { name: 'minLevel', label: 'En düşük Cömertlik seviyesi', type: 'number' },
                { name: 'sort', label: 'Sıra (küçük önce)', type: 'number' },
              ]}
            />
          </${Modal}>`}
          ${secret &&
          html`<${Modal} title=${`${secret.id}: gizli anahtar`} onClose=${() => setSecret(null)}>
            <p><b>Bu anahtar yalnız şimdi görünür.</b> Kopyalayıp sağlayıcıya güvenli bir yoldan verin (parola yöneticisinin paylaşma özelliği gibi; düz e-postayla ya da mesajla değil). Bir daha gösterilmez; kaybolursa “Anahtarı yenile”.</p>
            <p><code style="word-break:break-all;user-select:all">${secret.secret}</code></p>
            <p class="muted"><small>Cüzdan adresi: <code>${secret.walletUrl}</code> (başına uygulama sunucusunun adresi gelir).</small></p>
            <div class="row gap end">
              <${Button} onClick=${() => act(() => navigator.clipboard.writeText(secret.secret), 'Kopyalandı')}>Kopyala</${Button}>
              <${Button} kind="primary" onClick=${() => setSecret(null)}>Kaydettim, kapat</${Button}>
            </div>
          </${Modal}>`}
        `}</${Loading}>`
      : html`<${Card}>
          <${Tabs} tabs=${PERIODS} value=${period} onChange=${setPeriod} />
          <${Loading} state=${report}>${(r) => {
            const p = r.periods?.[period];
            if (!p) return html`<div class="empty">Rapor yok</div>`;
            const cols = [
              { key: 'name', label: 'Oyun', render: (g) => g.name ?? 'Toplam' },
              { key: 'rounds', label: 'Tur', align: 'right', render: (g) => num(g.rounds) },
              { key: 'players', label: 'Oyuncu', align: 'right', render: (g) => num(g.players) },
              { key: 'stakes', label: 'Bahis', align: 'right', render: (g) => num(g.stakes) },
              { key: 'stakesCoins', label: 'Bahsin jetonla ödenen kısmı', align: 'right', render: (g) => num(g.stakesCoins) },
              { key: 'payouts', label: 'Kazanç (oyun jetonu)', align: 'right', render: (g) => num(g.payouts) },
              { key: 'net', label: 'Bizde kalan', align: 'right', render: (g) => num(g.net) },
              { key: 'rollbacks', label: 'İade edilen bahis', align: 'right', render: (g) => num(g.rollbacks) },
            ];
            return html`<${Table} rows=${[{ id: 'total', ...p, name: 'Toplam' }, ...(p.games ?? []).filter((g) => g.rounds || g.rollbacks)]} columns=${cols} dense empty="Bu dönemde oynanan yok" />
              <p class="muted"><small>Tutarlar jeton. Bizde kalan = bahis − kazanç. Kayıtlar 180 gün tutulur.</small></p>`;
          }}</${Loading}>
        </${Card}>`}
  </${Page}>`;
}

