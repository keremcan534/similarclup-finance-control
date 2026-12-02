import { App, Button, Card, Form, Toasts, api, get, html, post, render, searchable, setCurrencies, setUnauthorizedHandler, showError, useEffect, useRef, useState } from './lib.js';
import { Dashboard } from './pages/dashboard.js';
import { Ledger } from './pages/ledger.js';
import { Rules, Approvals } from './pages/rules.js';
import { Parties } from './pages/parties.js';
import { Statements } from './pages/statements.js';
import { Channels, Costs, Catalog } from './pages/costs.js';
import { Expenses, Cash } from './pages/expenses.js';
import { Reports } from './pages/reports.js';
import { Simulation } from './pages/simulation.js';
import { Capacity } from './pages/capacity.js';
import { Alerts } from './pages/alerts.js';
import { Integrations, Users, Audit, Settings, Account, MfaSetup } from './pages/admin.js';
import { AppGifts } from './pages/app-gifts.js';
import { AppEmojis } from './pages/app-emojis.js';
import { AppLevels } from './pages/app-levels.js';
import { AppRanks } from './pages/app-ranks.js';
import { AppLevelRewards } from './pages/app-level-rewards.js';
import { AppShop } from './pages/app-shop.js';
import { AppRocket } from './pages/app-rocket.js';
import { AppDance } from './pages/app-dance.js';
import { AppGames } from './pages/app-games.js';
import { AppPayouts, AppRefunds, AppReports, AppSettings, AppWithdrawals, SETTING_SECTIONS } from './pages/app-finance.js';
import { AppComplaints, AppEvents, AppNotices, AppSupport, AppUsers } from './pages/app-ops.js';
import { AppAgencies, AppAgencyLevels } from './pages/app-agencies.js';
import { AppAgencyStaff } from './pages/app-agency-staff.js';
import { AppEconomy, AppJeton } from './pages/app-economy.js';
import { AppSanctions } from './pages/app-sanctions.js';
import { AppVerify } from './pages/app-verify.js';
import { AppBonds } from './pages/app-bond-looks.js';
import { AppJetonLoad } from './pages/app-jeton-load.js';
import { AppHostBonus } from './pages/app-host-bonus.js';
import { AppBanners } from './pages/app-banners.js';
import { AppIntro } from './pages/app-intro.js';
import { AppRoomRank } from './pages/app-room-rank.js';
import { AppRelationships } from './pages/app-relationships.js';
import { AppFamilies } from './pages/app-families.js';
import { AppAssistantDisputes } from './pages/app-assistant-disputes.js';

// The menu by subject, the app's own work first. Each page: [route, label, permission, page, words it is found by].
// Routes never change (links and bookmarks keep working); only where a page sits and what it is called do.
const NAV = [
  ['home', 'Ana sayfa', '🏠', [
    ['dashboard', 'Ana panel', 'dashboard.view', Dashboard, 'özet genel bakış'],
    ['alerts', 'Uyarılar', 'alerts.view', Alerts, 'alarm hata sorun'],
    ['approvals', 'Onay bekleyenler', 'rules.view', Approvals, 'onay kural bekleyen'],
  ]],
  ['people', 'Kullanıcılar ve güvenlik', '👥', [
    ['app-users', 'Kullanıcılar', 'app.users', AppUsers, 'hesap üye kişi id kimlik ara bul askıya alma silme oda seviyesi davet profil izi kaka'],
    ['app-verify', 'Doğrulamalar', 'app.verify', AppVerify, 'doğrulama yüz selfie kadın erkek cinsiyet rozet mavi aynı yüz kimlik didit inceleme onay ret'],
    ['app-sanctions', 'Yaptırımlar', 'app.sanctions', AppSanctions, 'ban yasak engel susturma mute cihaz banı itiraz ceza kademe yetki kanıt'],
    ['app-complaints', 'Şikâyetler', 'app.complaints', AppComplaints, 'şikayet rapor bildirim an yorum oda kapak aile'],
    ['app-support', 'Destek', 'app.support', AppSupport, 'destek talep yardım yanıt'],
    ['app-families', 'Aileler', 'app.users', AppFamilies, 'aile oluştur kur kurucu lider reis üye klan rütbe kısıtla askı dağıt devir geçmiş kapak duyuru sohbet mesaj sil puan seviye deneyim axp akp abp birlik katkı görev görevler mücadele mücadeleler itiraz rekabet koleksiyon parça rozet çerçeve sohbet teması madalya unvan anıt birlik anıtı hazine sandık şüpheli hile tarama güvenlik beklet bekletme serbest bırak itiraz cihaz telefon karşılıklı hediye'],
    ['app-relationships', 'İlişkiler', 'app.users', AppRelationships, 'ilişki çift kalp teklif partner sevgili ayrılık bitirme kayıt inceleme yüzük'],
  ]],
  ['gifts', 'Hediye ve mağaza', '🎁', [
    ['app-gifts', 'Hediyeler', 'app.gifts', AppGifts, 'hediye video svga ikon animasyon raf fiyat global duyuru profil izi iz türü muzip kaka su kırık cam terlik'],
    ['app-emojis', 'Emojiler', 'app.emojis', AppEmojis, 'emoji çıkartma sticker paket lottie'],
    ['app-shop', 'Mağaza', 'app.shop', AppShop, 'mağaza çerçeve giriş efekti ejderha video svga isim plakası fiyat satış'],
    ['app-economy', 'Mağaza eşyaları (kişiye)', 'app.economy', AppEconomy, 'mağaza eşya çerçeve vip giriş efekti binek balon ver geri al kişi'],
    ['app-bonds', 'Bağlar', 'app.gifts', AppBonds, 'bağ ilişki çift kardeş seviye ikon svga resim hareketli işaret koltuk'],
    ['app-rocket', 'Oda roketi', 'app.rocket', AppRocket, 'roket oda hediye seviye hedef ödül kalkış çekiliş jeton'],
    ['app-dance', 'Dans Pisti', 'app.dance', AppDance, 'dans pisti müzik şarkı hazır parça tempo bpm hız vuruş jöle karakter oda telif hak mp3'],
    ['app-games', 'API oyunları', 'app.games', AppGames, 'oyun oyunlar api sağlayıcı provider cüzdan wallet anahtar secret bahis kazanç oyun jetonu şans bulmaca rapor'],
  ]],
  ['levels', 'Seviye ve VIP', '⭐', [
    ['app-levels', 'Seviyeler ve VIP', 'app.levels', AppLevels, 'seviye vip svip rütbe kademe cömertlik yankı cazibe abonelik eşik puan atış hak ödül çerçeve giriş efekti düşme gizle sessiz ziyaret'],
    ['app-ranks', 'Rütbe ayrıcalıkları', 'app.ranks', AppRanks, 'rütbe kademe ayrıcalık hak matris kota şövalye vikont kont markiz dük çeviri emoji kapak askıya al askı'],
    ['app-level-rewards', 'Seviye ve görev ödülleri', 'app.levels', AppLevelRewards, 'seviye vip cömertlik yankı görev arama ödül çanta çantam çerçeve giriş efekti binek sohbet balonu ses dalgası hediye kazan'],
  ]],
  ['news', 'Duyuru ve etkinlik', '📣', [
    ['app-banners', 'Banner Yönetimi', 'app.notices', AppBanners, 'banner slider kaydırma odalar tanıtım reklam görsel yayın planı performans tıklama'],
    ['app-intro', 'Açılış Ekranı', 'app.notices', AppIntro, 'açılış ekranı splash tam ekran afiş poster etkinlik tanıtım geri sayım atla çok yakında'],
    ['app-notices', 'Duyurular', 'app.notices', AppNotices, 'duyuru banner bildirim ekip mesaj'],
    ['app-events', 'Etkinlikler', 'app.events', AppEvents, 'etkinlik başvuru onay ret'],
  ]],
  ['agencies', 'Ajanslar', '🏢', [
    ['app-agencies', 'Ajans merkezi', 'app.agencies', AppAgencies, 'ajans başvuru oran kademe transfer yayıncı bağla üst ajans'],
    ['app-agency-levels', 'Ajans seviyeleri', 'app.agencies', AppAgencyLevels, 'ajans seviye barem gönül bağı başlangıç bronz gümüş altın platin elmas haftalık komisyon oran aktif yayıncı'],
    ['app-assistant-disputes', 'Asistan itirazları', 'app.agencies', AppAssistantDisputes, 'asistan çıkar itiraz onay ret karar ajans sahibi'],
    ['app-agency-staff', 'Ajans personeli', 'app.agency_staff', AppAgencyStaff, 'personel rol bd operasyon puan ihlal itiraz arka plan'],
    ['app-payouts', 'Ajans ödemeleri', 'app.payouts', AppPayouts, 'ajans ödeme komisyon dekont'],
    ['app-host-bonus', 'Yayıncı haftalık bonusu', 'app.host_bonus', AppHostBonus, 'yayıncı haftalık bonus barem elmas pazartesi geri al öde'],
    ['statements', 'Hakedişler', 'statements.view', Statements, 'hakediş dönem ödeme'],
    ['rules', 'Komisyon kuralları (finans)', 'rules.view', Rules, 'komisyon kural oran'],
    ['agencies', 'Ajans hesapları (finans)', 'parties.view', (p) => html`<${Parties} type="agency" ...${p} />`, 'ajans finans taraf'],
    ['bds', 'BD hesapları (finans)', 'parties.view', (p) => html`<${Parties} type="bd" ...${p} />`, 'bd finans taraf'],
    ['publishers', 'Yayıncılar (finans)', 'parties.view', (p) => html`<${Parties} type="publisher" ...${p} />`, 'yayıncı finans taraf'],
  ]],
  ['money', 'Para', '💰', [
    ['app-withdrawals', 'Para çekme', 'app.withdrawals', AppWithdrawals, 'para çekme elmas nakit iban ödeme talebi'],
    ['app-refunds', 'İadeler ve cüzdan', 'app.refunds', AppRefunds, 'iade cüzdan bakiye jeton coin satın alma google play'],
    ['app-jeton-load', 'Yönetim jeton yükleme', 'app.jeton_load', AppJetonLoad, 'jeton yükle yükleme üret üretim kişiye coin bakiye tl hesapla geri al'],
    ['app-jeton', 'Jeton Noktası', 'app.jeton', AppJeton, 'jeton noktası coins bank bayi toptan satış'],
    ['ledger', 'İşlem defteri', 'ledger.view', Ledger, 'işlem defter kayıt gelir satış'],
    ['channels', 'Ödeme kanalları', 'ledger.view', Channels, 'ödeme kanal google apple'],
  ]],
  ['reports', 'Rapor ve maliyet', '📊', [
    ['reports', 'Raporlar', 'reports.view', Reports, 'rapor gelir gider kâr'],
    ['app-reports', 'Sunucu durumu', 'app.reports', AppReports, 'sunucu durum uyarı veri gönderimi eşitleme'],
    ['cash', 'Nakit ve bütçe', 'reports.view', Cash, 'nakit bütçe kasa'],
    ['simulation', 'Büyüme simülasyonu', 'simulation.use', Simulation, 'simülasyon büyüme tahmin'],
    ['costs', 'Sunucu ve servisler', 'costs.view', Costs, 'maliyet sunucu servis fatura'],
    ['capacity', 'Sunucu kapasitesi', 'costs.view', Capacity, 'sunucu kapasite oracle trafik kaç kişi simülasyon'],
    ['catalog', 'Oyun, hediye, PK maliyeti', 'costs.view', Catalog, 'maliyet katalog pk oyun hediye'],
    ['expenses', 'Genel giderler', 'expenses.view', Expenses, 'gider masraf'],
  ]],
  // Canlı ayarlar by subject (app-finance.js SETTING_SECTIONS); app-settings stays the overview (old links work).
  ['live', 'Canlı ayarlar', '🎛️', [
    ['app-settings', 'Genel bakış ve arama', 'app.settings', (p) => html`<${AppSettings} ...${p} />`, 'canlı ayar ara kur kampanya fiyat duyuru acil kapat yönetim sitesi'],
    ...SETTING_SECTIONS.map(([k, name, , groups, about]) => [`app-settings-${k}`, name, 'app.settings', (p) => html`<${AppSettings} section=${k} ...${p} />`, `canlı ayar ${groups.join(' ')} ${about}`.toLocaleLowerCase('tr-TR')]),
    ['app-room-rank', 'Oda sıralaması', 'app.settings', AppRoomRank, 'oda sıralama sıra puan popüler sabitle sabit pin üst sıra dinamik kullanıcı konuşma hediye afk'],
    ['app-settings-gecmis', 'Geçmiş ve geri alma', 'app.settings', (p) => html`<${AppSettings} section="gecmis" ...${p} />`, 'canlı ayar geçmiş geri al değişiklik kim neden'],
  ]],
  ['settings', 'Ayarlar', '⚙️', [
    ['users', 'Panel kullanıcıları ve rolleri', 'users.manage', Users, 'panel kullanıcı rol yetki hesap aç personel moderatör çalışan'],
    ['settings', 'Panel ayarları', 'reports.view', Settings, 'ayar para birimi kur çift onay vergi dönem yedek'],
    ['integrations', 'Entegrasyonlar', 'integrations.manage', Integrations, 'entegrasyon anahtar api'],
    ['audit', 'Denetim kaydı', 'audit.view', Audit, 'denetim kayıt log iz geçmiş'],
    ['account', 'Hesabım', null, Account, 'parola şifre iki adımlı doğrulama 2fa'],
  ]],
];
const ROUTES = Object.fromEntries(NAV.flatMap(([, , , items]) => items.map(([k, label, perm, C]) => [k, { label, perm, C }])));
// Canlı ayarlar › Diğer: settings of a group no subject names yet; reached from the overview's card, not the menu.
ROUTES['app-settings-diger'] = { label: 'Canlı ayarlar · Diğer', perm: 'app.settings', C: (p) => html`<${AppSettings} section="diger" ...${p} />` };

function useHash() {
  const read = () => {
    const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
    const [route, ...rest] = path.split('/');
    return { route: route || '', rest, query: new URLSearchParams(query) };
  };
  const [h, set] = useState(read);
  useEffect(() => {
    const on = () => set(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return h;
}

function Login({ onDone }) {
  const [mfa, setMfa] = useState(false);
  return html`<div class="login">
    <${Card} title="Similarclup Finance Control">
      <p class="muted" style="margin-bottom:12px">Bağımsız finansal kontrol paneli. Devam etmek için oturum açın.</p>
      <${Form}
        fields=${[
          { name: 'email', label: 'E-posta ya da kullanıcı adı', required: true, wide: true },
          { name: 'password', label: 'Parola', type: 'password', required: true, wide: true },
          ...(mfa ? [{ name: 'code', label: 'Doğrulama kodu (6 hane)', required: true, wide: true }] : []),
        ]}
        submitLabel="Giriş yap"
        onSubmit=${async (v) => {
          try {
            await api('POST', '/api/auth/login', v);
            onDone();
          } catch (e) {
            if (e.message.includes('Doğrulama kodu gerekli')) setMfa(true);
            showError(e);
          }
        }}
      />
    </${Card}>
  </div>`;
}

/** First login without two-step verification: the panel asks for it before anything else (the server allows nothing else). */
function MfaFirst({ user, onDone, onLogout }) {
  return html`<div class="login">
    <${Card} title="İki adımlı doğrulamayı kurun">
      <p class="muted" style="margin-bottom:12px">Panelde herkes iki adımlı doğrulama kullanır. Devam etmek için telefonunuzdaki doğrulayıcı uygulamaya bu hesabı ekleyin (${user.email}). Sonraki girişlerde parolanın yanında uygulamadaki kodu da yazarsınız.</p>
      <${MfaSetup} user=${user} onDone=${onDone} />
      <div class="row end" style="margin-top:12px"><${Button} kind="ghost" onClick=${onLogout}>Çıkış</${Button}></div>
    </${Card}>
  </div>`;
}

const CLOSED_KEY = 'fc-nav-closed';
/** Subjects closed in the menu (this computer remembers); at first all but Ana sayfa. The open page's subject is always open. */
const closedAtFirst = () => {
  try {
    const kept = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? 'null');
    if (Array.isArray(kept)) return new Set(kept);
  } catch {}
  return new Set(NAV.map(([key]) => key).filter((key) => key !== 'home'));
};

/** The menu: a search box over every page (by its name, its subject and the words it is found by), then the subjects. */
function NavMenu({ groups, route, counts }) {
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState(closedAtFirst);
  const box = useRef(null);
  useEffect(() => {
    // Ctrl+K (⌘K) or "/" outside a field: to the search box.
    const on = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault();
        box.current?.focus();
        box.current?.select();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const toggle = (key) =>
    setClosed((c) => {
      const next = new Set(c);
      next.has(key) ? next.delete(key) : next.add(key);
      try {
        localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  const words = searchable(q).split(/\s+/).filter(Boolean);
  const found = words.length
    ? groups
        .flatMap(([, g, icon, items]) => items.map(([k, l, , , w]) => ({ k, l, g, icon, hay: searchable(`${l} ${g} ${w ?? ''}`), name: searchable(l) })))
        .filter((x) => words.every((w) => x.hay.includes(w)))
        .sort((a, b) => Number(b.name.startsWith(words[0])) - Number(a.name.startsWith(words[0])))
    : [];
  const link = (k, l, extra = '') => html`<a href=${`#/${k}`} class=${route === k ? 'on' : ''} onClick=${() => setQ('')}><span>${l}${extra}</span>${counts[k] ? html`<span class="count">${counts[k]}</span>` : ''}</a>`;
  return html`
    <div class="nav-search">
      <input ref=${box} type="search" placeholder="Menüde ara (Ctrl+K)" aria-label="Menüde ara" value=${q}
        onInput=${(e) => setQ(e.target.value)}
        onKeyDown=${(e) => {
          if (e.key === 'Enter' && found[0]) {
            location.hash = `#/${found[0].k}`;
            setQ('');
            e.target.blur();
          }
          if (e.key === 'Escape') (setQ(''), e.target.blur());
        }} />
    </div>
    ${words.length
      ? html`<div class="nav found">${found.length ? found.map((x) => link(x.k, x.l, html` <small class="muted">· ${x.g}</small>`)) : html`<p class="muted nav-empty">“${q}” için sayfa yok</p>`}</div>`
      : groups.map(([key, g, icon, items]) => {
          const here = items.some(([k]) => k === route);
          const isOpen = here || !closed.has(key);
          const waiting = items.reduce((n, [k]) => n + (counts[k] ?? 0), 0);
          return html`<div class="nav-group">
            <button class=${`nav-g ${isOpen ? 'open' : ''} ${here ? 'here' : ''}`} aria-expanded=${isOpen} onClick=${() => !here && toggle(key)}>
              <span>${icon} ${g}</span><span class="row gap">${!isOpen && waiting ? html`<span class="count">${waiting}</span>` : ''}<span class="chev">${isOpen ? '▾' : '▸'}</span></span>
            </button>
            ${isOpen && html`<div class="nav">${items.map(([k, l]) => link(k, l))}</div>`}
          </div>`;
        })}`;
}

function Shell({ ctx, onLogout }) {
  const hash = useHash();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({});
  const visible = NAV.map(([key, g, icon, items]) => [key, g, icon, items.filter(([, , perm]) => !perm || ctx.can(perm))]).filter(([, , , items]) => items.length);
  const first = visible[0]?.[3][0]?.[0] ?? 'account';
  const route = ROUTES[hash.route] && (!ROUTES[hash.route].perm || ctx.can(ROUTES[hash.route].perm)) ? hash.route : first;
  const { C, label } = ROUTES[route];
  useEffect(() => {
    setOpen(false);
    document.title = `${label} · Similarclup Finance`;
  }, [route]);
  useEffect(() => {
    const load = async () => {
      const c = {};
      if (ctx.can('alerts.view')) c.alerts = (await get('/api/alerts?status=open').catch(() => ({ rows: [] }))).rows.length;
      if (ctx.can('rules.view')) c.approvals = (await get('/api/approvals?status=pending').catch(() => ({ rows: [] }))).rows.length;
      setCounts(c);
    };
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [route]);
  const demo = ctx.meta.settings?.demo_data === '1';
  return html`<div class="shell">
    <nav class=${`side ${open ? 'open' : ''}`} aria-label="Ana menü">
      <div class="brand"><img src="/favicon.svg" width="26" height="26" alt="" /><div>Finance Control<small>${ctx.meta.settings?.company_name ?? 'Similarclup'}</small></div></div>
      <${NavMenu} groups=${visible} route=${route} counts=${counts} />
    </nav>
    <div class="main" onClick=${() => open && setOpen(false)}>
      <div class="topbar">
        <div class="row gap"><button class="btn ghost menu-btn" aria-label="Menü" onClick=${(e) => (e.stopPropagation(), setOpen(!open))}>☰</button><strong>${label}</strong></div>
        <div class="row gap"><span class="muted">${ctx.user.name} · ${ctx.user.role_name}</span>${!ctx.meta.no_login && html`<${Button} kind="ghost" onClick=${onLogout}>Çıkış</${Button}>`}</div>
      </div>
      ${ctx.meta.no_login && html`<div class="demo-banner">GİRİŞ KAPALI (yerel mod): Panel bu bilgisayardan şifresiz, süper yönetici olarak açılıyor. Açmak için .env içindeki FC_NO_LOGIN satırını silin.</div>`}
      ${demo && html`<div class="demo-banner">DEMO VERİSİ: Bu veritabanındaki işlemler örnek amaçlıdır; gerçek Similar Club verisi değildir.</div>`}
      <${C} key=${route} rest=${hash.rest} query=${hash.query} />
    </div>
  </div>`;
}

function Root() {
  const [ctx, setCtx] = useState(undefined);
  const load = async () => {
    try {
      const { user } = await get('/api/auth/me');
      // Two-step verification first: until it is set up the server answers nothing else.
      if (user.mfa_setup) return setCtx({ user, setup: true });
      const meta = await get('/api/meta');
      setCurrencies(meta.currencies);
      const perms = new Set(user.permissions);
      setCtx({ user, meta, can: (p) => perms.has(p), reloadMeta: load });
    } catch {
      setCtx(null);
    }
  };
  const logout = async () => (await post('/api/auth/logout').catch(() => {}), setCtx(null));
  useEffect(() => {
    setUnauthorizedHandler(() => setCtx(null));
    load();
  }, []);
  if (ctx === undefined) return html`<div class="boot">Yükleniyor…</div>`;
  return html`<${App.Provider} value=${ctx}>
    ${ctx?.setup
      ? html`<${MfaFirst} user=${ctx.user} onDone=${load} onLogout=${logout} />`
      : ctx
        ? html`<${Shell} ctx=${ctx} onLogout=${logout} />`
        : html`<${Login} onDone=${load} />`}
    <${Toasts} />
  </${App.Provider}>`;
}

render(html`<${Root} />`, document.getElementById('root'));
