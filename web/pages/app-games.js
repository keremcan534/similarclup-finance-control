// API oyunları (the app's game-providers.mjs, cix docs/API_OYUNLARI.md): other companies' games inside the app, played
// on their servers and paid from our wallet with the same coins as everything else (owners, 12 Dec 2026: a win is a
// normal coin, spending counts for Cömertlik). Staff add a provider, its games, and switch each between Kapalı, Yalnız
// yöneticiler and Herkese açık; the report shows what was played. Nothing reaches the app until Canlı ayarlar › Odalar
// ve oyunlar › Oyunlar is on, and a provider and a game are both on. A standard provider's key is made by the app and
// shown once; a TingU provider's key is TingU's, typed in here and never shown again (nor written to the audit log).
import { TINGU_LIST } from '../tingu-games.js';
import { Button, Card, Form, Loading, Modal, Page, Table, Tabs, act, dateTimeTr, html, num, post, useApi, useApp, usePrompt, useState } from '../lib.js';

export const STATUS = [
  ['off', 'Kapalı'],
  ['staff', 'Yalnız yöneticiler'],
  ['on', 'Herkese açık'],
];
const STATUS_KIND = { off: 'muted', staff: 'warn', on: 'ok' };
export const KINDS = [
  ['standard', 'Standart (bizim cüzdan belgemiz)'],
  ['tingu', 'TingU'],
];
/** TingU's three calls to our wallet: the addresses to give TingU (after the app server's address). */
/** Coins with TingU's two decimals when there are any: 1250 → "1.250", 12.5 → "12,50". */
const coins = (v) => num(v, Number.isInteger(Number(v)) ? 0 : 2);

export const TINGU_CALLS = ['userinfo', 'balance', 'reimburse'];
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
.gtree-switch { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; min-width: 74px; }
.gtree-switch input { width: 34px; height: 18px; accent-color: var(--ok); cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .gtree summary::before { transition: none; } }
`;
const PERIODS = [
  ['today', 'Bugün'],
  ['week', 'Bu hafta'],
  ['month', 'Bu ay'],
  ['kept', 'Son 180 gün'],
];

/** IP addresses typed one per line (or with commas): the list the app keeps; empty lines dropped. */
export const ipsOf = (text) =>
  String(text ?? '')
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * The provider form's body: an existing provider's id and kind can't change (the id is in its wallet address). A TingU
 * provider's key goes only when typed (empty keeps the one saved); its IP list always.
 */
export function providerBody(v, isNew = true) {
  const kind = v.kind || 'standard';
  const body = { id: String(v.id ?? '').trim(), name: String(v.name ?? '').trim(), launchUrl: String(v.launchUrl ?? '').trim(), money: !!v.money, status: v.status || 'off' };
  if (isNew) body.kind = kind;
  if (kind === 'tingu') {
    body.ips = ipsOf(v.ipsText);
    const secret = String(v.secret ?? '').trim();
    if (secret) body.secret = secret;
  }
  return body;
}

/**
 * The game form's body; numbers as numbers, an empty icon or address as none. `was`: the game being changed. Its icon
 * is left out while it is the same: an app file's address is this panel's own here, which the app refuses.
 */
export function gameBody(v, was = null) {
  const icon = String(v.icon ?? '').trim() || null;
  return {
    id: String(v.id ?? '').trim(),
    provider: v.provider,
    code: String(v.code ?? '').trim(),
    name: String(v.name ?? '').trim(),
    ...(was && icon === (was.icon ?? null) ? {} : { icon }),
    launchUrl: String(v.launchUrl ?? '').trim() || null,
    category: v.category || 'diger',
    status: v.status || 'off',
    sort: Number(v.sort || 0),
    orientation: v.orientation || 'portrait',
  };
}

/** TingU's game types (its list's "type" column) as the app's categories. */
const TINGU_TYPES = [
  [/拉霸|slot/i, 'slot'],
  [/牌|card|poker|teen|rummy/i, 'kart'],
  [/百人|room|table|masa/i, 'masa'],
  [/即时|crash|instant/i, 'crash'],
  [/捕鱼|fish|shoot/i, 'arcade'],
];

/**
 * TingU's game list pasted from its Excel sheet (a row a game, cells by tabs or " | "): each row with a game number,
 * its name, type, icon and address. The game's own address gets the query of the provider's launch address
 * (user_id={player}&token={token}&…), as TingU opens every game the same way. Rows without a number or an
 * address are left out; a number twice counts once.
 */
export function catalogOf(text, providerUrl) {
  const query = String(providerUrl ?? '').split('?')[1] ?? '';
  const seen = new Set();
  const out = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const cells = line.split(/\t|\s\|\s/).map((c) => c.trim());
    const code = cells.find((c) => /^\d{3,10}$/.test(c));
    const page = cells.find((c) => /^https:\/\/\S+\.html?(\?.*)?$/i.test(c));
    if (!code || !page || seen.has(code)) continue;
    seen.add(code);
    const at = cells.indexOf(code);
    const name = cells.slice(at + 1).find((c) => c && !/^https?:/i.test(c)) ?? code;
    const icon = cells.find((c) => /^https:\/\/\S+\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(c)) ?? null;
    const category = TINGU_TYPES.find(([re]) => cells.some((c) => re.test(c)))?.[1] ?? 'diger';
    const base = page.split('?')[0];
    out.push({ id: `tingu-${code}`, code, name: name.slice(0, 60), icon, category, launchUrl: query ? `${base}?${query}` : base });
  }
  return out;
}

export function AppGames() {
  const { can, meta } = useApp();
  const [ask, prompt] = usePrompt();
  const [tab, setTab] = useState('list');
  const [period, setPeriod] = useState('today');
  const [editing, setEditing] = useState(null); // { kind: 'provider' | 'game', row }
  const [secret, setSecret] = useState(null); // { id, secret, walletUrl }: a standard provider's key, shown once
  const data = useApi(meta?.app_link ? '/api/app/games' : null);
  const report = useApi(meta?.app_link && tab === 'report' ? '/api/app/games/report' : null, [tab]);
  if (!meta?.app_link) return html`<${Page} title="API oyunları"><div class="empty">Uygulama bağlantısı ayarlı değil (FC_APP_URL, FC_APP_API_KEY).</div></${Page}>`;
  const edit = can('app.games');

  const saveProvider = async (v) => {
    const isNew = !editing?.row;
    const r = await act(() => post('/api/app/games/provider', providerBody(v, isNew)), 'Kaydedildi');
    if (!r) return;
    setEditing(null);
    data.reload();
    if (r.secret) setSecret({ id: r.provider.id, secret: r.secret, walletUrl: r.provider.walletUrl, isNew });
  };
  const saveGame = async (v) => {
    const r = await act(() => post('/api/app/games/game', gameBody(v, editing?.row)), 'Kaydedildi');
    if (!r) return;
    setEditing(null);
    data.reload();
  };
  /** TingU's whole list in one go: every game not here yet comes in as Kapalı; those here are left as they are. */
  const pasteList = async (p, games, builtIn = false) => {
    const v = builtIn
      ? await ask(`${p.name}: oyunları ekle`, {
          text: `TingU’nun bize verdiği listedeki ${num(catalogOf(TINGU_LIST, p.launchUrl).length)} oyundan burada olmayanlar Kapalı olarak eklenir; olanlara dokunulmaz. 60’tan fazlası bir dakika sürer (uygulama dakikada 60 değişiklik alır). Sonra her oyunu yanındaki düğmeyle açarsınız.`,
          fields: [],
          ok: 'Ekle',
        }).then((x) => x && { list: TINGU_LIST })
      : await ask(`${p.name}: oyun listesini yapıştır`, {
          text: 'TingU’nun Excel’indeki oyun tablosunu (numara, ad, tür, ikon, adres sütunları) seçip kopyalayın ve buraya yapıştırın. Yeni oyunlar Kapalı olarak eklenir; listede zaten olanlara dokunulmaz.',
          fields: [{ name: 'list', label: 'Oyun listesi', type: 'textarea', required: true, wide: true }],
          ok: 'Ekle',
        });
    if (!v) return;
    const list = catalogOf(v.list, p.launchUrl);
    const have = new Set(games.map((g) => g.code));
    const fresh = list.filter((g) => !have.has(g.code));
    if (!list.length) return act(() => Promise.reject(new Error('Listede oyun numarası ve adresi olan satır bulunamadı')));
    let added = 0;
    await act(async () => {
      for (const [i, g] of fresh.entries()) {
        const body = { ...g, provider: p.id, status: 'off', orientation: 'portrait', sort: games.length + i };
        // The app takes 60 game changes a minute from one staff member: past that it answers 429, and the list waits
        // for the next minute instead of stopping half-way (65 games: one short wait).
        for (let tries = 0; ; tries++) {
          try {
            await post('/api/app/games/game', body);
            break;
          } catch (e) {
            if (e?.status !== 429 || tries >= 2) throw e;
            await new Promise((r) => setTimeout(r, 61_000));
          }
        }
        added += 1;
      }
    }, `${num(fresh.length)} oyun eklendi (Kapalı)${list.length > fresh.length ? `, ${num(list.length - fresh.length)} zaten vardı` : ''}`);
    if (added) data.reload();
  };
  /** The switch on a game's row: off ↔ on for everyone (Yalnız yöneticiler stays in the form). */
  const toggle = async (g) => {
    const r = await act(() => post('/api/app/games/game', { id: g.id, status: g.status === 'on' ? 'off' : 'on' }), g.status === 'on' ? `${g.name} kapatıldı` : `${g.name} açıldı`);
    if (r) data.reload();
  };
  const newSecret = async (p) => {
    if (p.kind === 'tingu') {
      const v = await ask('Anahtarı değiştir', {
        text: `${p.name}: TingU’nun verdiği yeni gizli anahtarı girin. Eskisi o an çalışmaz; TingU da yenisine geçmiş olmalı. Anahtar bir daha gösterilmez.`,
        fields: [{ name: 'secret', label: 'Yeni gizli anahtar', type: 'password', required: true, wide: true }],
        ok: 'Kaydet',
      });
      if (!v) return;
      await act(() => post('/api/app/games/provider/secret', { id: p.id, secret: String(v.secret).trim() }), 'Anahtar kaydedildi');
      data.reload();
      return;
    }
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
    subtitle="Başka şirketlerin oyunları, uygulamanın kendi jetonuyla. Harcama önce oyun jetonundan, sonra jetondan düşer ve Cömertlik’e sayılır; kazanç normal jeton olur, hediyede ve her yerde kullanılır. Bir oyunun görünmesi için Oyunlar açık, oyun ve sağlayıcısı da açık olmalı."
  >
    ${prompt}
    <${Tabs} tabs=${[['list', 'Sağlayıcılar ve oyunlar'], ['report', 'Rapor']]} value=${tab} onChange=${setTab} />
    ${tab === 'list'
      ? html`<${Loading} state=${data}>${(d) => html`
          <${Card}>
            <p style="margin:0">
              Oyunlar ${d.settings?.gamesOn ? pill('Açık', 'ok') : pill('Kapalı', 'muted')}
              <small class="muted">
                ${d.settings?.gamesOn ? 'uygulamada görünüyor.' : 'uygulamada hiçbir yerde görünmüyor.'} Açıp kapatmak: Canlı ayarlar › Odalar ve oyunlar › Oyunlar.
                Oynamak için en az Cömertlik Lv.${num(d.settings?.minWealth)} (onaylı ajansın sahibi seviyesiz). Yeni bir oyunu önce <b>Yalnız yöneticiler</b> durumunda deneyin.
              </small>
            </p>
          </${Card}>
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
                          ${statusPill(p.status)} ${p.kind === 'tingu' ? pill('TingU', 'info') : ''} ${p.money ? pill('Jetonla oynanır', 'warn') : pill('Jetonsuz', 'muted')}
                          <small class="muted">${num(games.length)} oyun · ${num(games.filter((g) => g.status === 'on').length)} açık</small>
                          ${edit &&
                          html`<span class="row gap gtree-act" onClick=${(e) => e.preventDefault()}>
                            <${Button} onClick=${() => setEditing({ kind: 'provider', row: p })}>Düzenle</${Button}>
                            ${p.kind === 'tingu' && html`<${Button} kind="primary" onClick=${() => pasteList(p, games, true)}>TingU oyunlarını ekle</${Button}>`}
                            ${p.kind === 'tingu' && html`<${Button} onClick=${() => pasteList(p, games)}>Listeyi yapıştır</${Button}>`}
                            <${Button} onClick=${() => setEditing({ kind: 'game', row: null, provider: p.id })}>Oyun ekle</${Button}>
                            <${Button} kind="danger" onClick=${() => newSecret(p)}>${p.kind === 'tingu' ? 'Anahtarı değiştir' : 'Anahtarı yenile'}</${Button}>
                          </span>`}
                        </summary>
                        <div class="gtree-info muted">
                          <small>
                            ${p.kind === 'tingu'
                              ? html`Cüzdan adresleri: ${TINGU_CALLS.map((c, i) => html`${i ? ', ' : ''}<code>${p.walletUrl}/${c}</code>`)} · İzinli IP: ${p.ips?.length ? p.ips.join(', ') : 'yok (hiçbir çağrı kabul edilmez)'}`
                              : html`Cüzdan adresi: <code>${p.walletUrl}</code>`}
                            · Anahtar ${p.secretAt ? `değişti ${dateTimeTr(p.secretAt)}` : `kaydedildi ${dateTimeTr(p.createdAt)}`}${p.status !== 'on' ? ' · Sağlayıcı herkese açık değil: oyunları da görünmez' : ''}
                          </small>
                        </div>
                        ${games.length
                          ? html`<ul class="gtree-games">
                              ${games.map(
                                (g) => html`<li key=${g.id} class="gtree-row">
                                  <span class="gtree-name">
                                    ${g.icon ? html`<img src=${g.icon} alt="" width="28" height="28" />` : html`<span class="gtree-noicon" aria-hidden="true">🎮</span>`}
                                    <b>${g.name}</b> <small class="muted">${g.id} · kod <code>${g.code}</code></small>
                                  </span>
                                  ${statusPill(g.status)}
                                  <small class="muted">${d.categories.find((c) => c.id === g.category)?.label ?? g.category} · ${g.orientation === 'landscape' ? 'Yatay' : 'Dikey'} · sıra ${num(g.sort)}${g.launchUrl ? ' · kendi adresi var' : ''}</small>
                                  ${edit &&
                                  html`<span class="row gap gtree-act">
                                    <label class="gtree-switch">
                                      <input type="checkbox" role="switch" checked=${g.status === 'on'} onChange=${() => toggle(g)} aria-label=${`${g.name}: herkese açık`} />
                                      <span>${g.status === 'on' ? 'Açık' : 'Kapalı'}</span>
                                    </label>
                                    <${Button} onClick=${() => setEditing({ kind: 'game', row: g, provider: g.provider })}>Düzenle</${Button}>
                                  </span>`}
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
              Cüzdan adresinin başına uygulama sunucusunun adresi gelir (https://…). Standart sağlayıcıya bu adresi, gizli anahtarı ve uygulamanın belgesindeki “Sağlayıcı için teknik bilgi” bölümünü verin; TingU’ya üç adresi verin.
              Tek seferde ${d.settings?.minBet ? `en az ${num(d.settings.minBet)}, ` : ''}en çok ${num(d.settings?.maxBet)} jeton harcanır (bahis basamaklarını oyun bu aralıkta seçer), bir turun kazancı en çok harcamanın ${num(d.settings?.maxWinX)} katı (Canlı ayarlar › Odalar ve oyunlar › Oyunlar).
            </small></p>
            <style>${TREE_CSS}</style>
          </${Card}>
          ${editing?.kind === 'provider' &&
          html`<${Modal} title=${editing.row ? `${editing.row.name}: düzenle` : 'Sağlayıcı ekle'} onClose=${() => setEditing(null)}>
            <${Form}
              initial=${editing.row ? { ...editing.row, ipsText: (editing.row.ips ?? []).join('\n') } : { kind: 'standard', status: 'off', money: true }}
              onCancel=${() => setEditing(null)}
              onSubmit=${saveProvider}
              submitLabel=${editing.row ? 'Kaydet' : 'Ekle'}
              fields=${[
                ...(editing.row ? [] : [{ name: 'kind', label: 'Tür', type: 'select', required: true, options: KINDS, hint: 'Sağlayıcının cüzdanımızı nasıl çağırdığı. Sonra değişmez.' }]),
                ...(editing.row ? [] : [{ name: 'id', label: 'Kimlik', required: true, placeholder: 'tingu', hint: 'Küçük harf, rakam ve tire (2–24). Cüzdan adresinde geçer, sonra değişmez.' }]),
                { name: 'name', label: 'Ad', required: true, placeholder: 'TingU' },
                {
                  name: 'launchUrl',
                  label: 'Açılış adresi',
                  required: true,
                  wide: true,
                  placeholder: 'https://oyun.saglayici.com/ac?token={token}&game={game}',
                  hint: `https:// ile başlar ve içinde {token} olmalı; bir oyunun kendi adresi varsa o kullanılır. Kullanılabilenler: ${(d.placeholders ?? []).join(' ')}`,
                },
                ...(editing.row
                  ? []
                  : [{ name: 'secret', label: 'Gizli anahtar (TingU’nun verdiği)', type: 'password', wide: true, hint: 'Bir daha gösterilmez.', show: (v) => v.kind === 'tingu' }]),
                {
                  name: 'ipsText',
                  label: 'İzinli IP adresleri',
                  type: 'textarea',
                  wide: true,
                  hint: 'TingU’nun sunucu adresleri, satır başına bir tane. Başka adresten gelen çağrı kabul edilmez.',
                  show: (v) => (editing.row?.kind ?? v.kind) === 'tingu',
                },
                { name: 'money', label: 'Jetonla oynanır (harcama ve kazanç cüzdandan)', type: 'checkbox', wide: true },
                { name: 'status', label: 'Durum', type: 'select', required: true, options: STATUS },
              ]}
            />
          </${Modal}>`}
          ${editing?.kind === 'game' &&
          html`<${Modal} title=${editing.row ? `${editing.row.name}: düzenle` : 'Oyun ekle'} onClose=${() => setEditing(null)}>
            <${Form}
              initial=${editing.row ? { ...editing.row, launchUrl: editing.row.launchUrl ?? '' } : { provider: editing.provider, status: 'staff', category: 'diger', orientation: 'portrait', sort: 0 }}
              onCancel=${() => setEditing(null)}
              onSubmit=${saveGame}
              fields=${[
                ...(editing.row ? [] : [{ name: 'id', label: 'Kimlik (bizim)', required: true, placeholder: 'yildiz-bulmaca', hint: 'Küçük harf, rakam ve tire (2–40). Sonra değişmez.' }]),
                ...(editing.row ? [] : [{ name: 'provider', label: 'Sağlayıcı', type: 'select', required: true, options: d.providers.map((p) => [p.id, p.name]) }]),
                { name: 'code', label: 'Sağlayıcıdaki kodu', required: true, placeholder: '20004', hint: 'TingU’da oyunun numarası (game_id).' },
                { name: 'name', label: 'Ad (uygulamada görünen)', required: true },
                {
                  name: 'launchUrl',
                  label: 'Oyunun kendi adresi',
                  wide: true,
                  placeholder: 'https://h5-demo.tingu.net/oyun/index.html?user_id={player}&token={token}&…',
                  hint: 'TingU’nun listesindeki adres, alanlarıyla birlikte. Boşsa sağlayıcının açılış adresi kullanılır.',
                },
                { name: 'icon', label: 'İkon adresi', wide: true, placeholder: 'https://…/ikon.png', hint: 'https ile başlayan bir resim adresi; boş bırakılabilir.' },
                { name: 'category', label: 'Kategori', type: 'select', required: true, options: (d.categories ?? []).map((c) => [c.id, c.label]) },
                { name: 'orientation', label: 'Ekran yönü', type: 'select', required: true, options: [['portrait', 'Dikey'], ['landscape', 'Yatay']] },
                { name: 'status', label: 'Durum', type: 'select', required: true, options: STATUS },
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
              { key: 'stakes', label: 'Harcanan', align: 'right', render: (g) => coins(g.stakes) },
              { key: 'stakesCoins', label: 'Harcananın jetonla ödenen kısmı', align: 'right', render: (g) => num(g.stakesCoins) },
              { key: 'payouts', label: 'Kazanç', align: 'right', render: (g) => coins(g.payouts) },
              { key: 'net', label: 'Bizde kalan', align: 'right', render: (g) => coins(g.net) },
              { key: 'rollbacks', label: 'Geri verilen', align: 'right', render: (g) => num(g.rollbacks) },
            ];
            return html`<${Table} rows=${[{ id: 'total', ...p, name: 'Toplam' }, ...(p.games ?? []).filter((g) => g.rounds || g.rollbacks)]} columns=${cols} dense empty="Bu dönemde oynanan yok" />
              <p class="muted"><small>Tutarlar jeton. Bizde kalan = harcanan − kazanç. Kayıtlar 180 gün tutulur.</small></p>`;
          }}</${Loading}>
        </${Card}>`}
  </${Page}>`;
}

