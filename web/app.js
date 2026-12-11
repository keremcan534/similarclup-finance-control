import { App, Button, Card, Form, Page, Place, Toasts, api, get, html, post, render, searchable, setCurrencies, setUnauthorizedHandler, showError, useEffect, useRef, useState } from './lib.js';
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
import { AppLucky } from './pages/app-lucky.js';
import { AppDance } from './pages/app-dance.js';
import { AppGames } from './pages/app-games.js';
import { AppPayouts, AppRefunds, AppReports, AppWithdrawals } from './pages/app-finance.js';
import { AppSettings, AppSettingsOld, AppSettingsSection } from './pages/app-settings.js';
import { BANDS, TOPICS, WHERE, itemsOfTopic } from './topics.js';
import { OLD_PAGES, PLACE, SECTIONS } from './settings-tree.js';
import { AppComplaints, AppEvents, AppNotices, AppSupport, AppUsers } from './pages/app-ops.js';
import { AppAgencies, AppAgencyLevels } from './pages/app-agencies.js';
import { AppAgencyStaff } from './pages/app-agency-staff.js';
import { AppEconomy, AppJeton } from './pages/app-economy.js';
import { AppSanctions } from './pages/app-sanctions.js';
import { AppVerify } from './pages/app-verify.js';
import { AppBondList } from './pages/app-bond-list.js';
import { AppBonds } from './pages/app-bond-looks.js';
import { AppJetonLoad } from './pages/app-jeton-load.js';
import { AppCoinsBank } from './pages/app-coins-bank.js';
import { AppHostBonus } from './pages/app-host-bonus.js';
import { AppBanners } from './pages/app-banners.js';
import { AppCalendar } from './pages/app-calendar.js';
import { AppSeason } from './pages/app-season.js';
import { AppIntro } from './pages/app-intro.js';
import { AppRoomRank } from './pages/app-room-rank.js';
import { AppRelationships } from './pages/app-relationships.js';
import { AppFamilies } from './pages/app-families.js';
import { AppAssistantDisputes } from './pages/app-assistant-disputes.js';
import { AppBirthdays } from './pages/app-birthdays.js';

// Every page: [route, its old name (found by it too), permission, page, words it is found by]. Where a page sits and what
// the menu calls it is web/topics.js; routes never change (links and bookmarks keep working).
export const PAGES = [
  ['dashboard', 'Ana panel', 'dashboard.view', Dashboard, 'özet genel bakış'],
  ['alerts', 'Uyarılar', 'alerts.view', Alerts, 'alarm hata sorun'],
  ['approvals', 'Onay bekleyenler', 'rules.view', Approvals, 'onay kural bekleyen'],
  ['app-users', 'Kullanıcılar', 'app.users', AppUsers, 'hesap üye kişi id kimlik ara bul askıya alma silme oda seviyesi davet profil izi kaka'],
  ['app-verify', 'Doğrulamalar', 'app.verify', AppVerify, 'doğrulama yüz selfie kadın erkek cinsiyet rozet mavi aynı yüz kimlik didit inceleme onay ret'],
  ['app-sanctions', 'Yaptırımlar', 'app.sanctions', AppSanctions, 'ban yasak engel susturma mute cihaz banı itiraz ceza kademe yetki kanıt'],
  ['app-complaints', 'Şikâyetler', 'app.complaints', AppComplaints, 'şikayet rapor bildirim an yorum oda kapak aile'],
  ['app-support', 'Destek', 'app.support', AppSupport, 'destek talep yardım yanıt'],
  ['app-families', 'Aileler', 'app.users', AppFamilies, 'aile oluştur kur kurucu lider reis üye klan rütbe kısıtla askı dağıt devir geçmiş kapak duyuru sohbet mesaj sil puan seviye deneyim axp akp abp birlik katkı görev görevler mücadele mücadeleler itiraz rekabet koleksiyon parça rozet çerçeve sohbet teması madalya unvan anıt birlik anıtı hazine sandık şüpheli hile tarama güvenlik beklet bekletme serbest bırak itiraz cihaz telefon karşılıklı hediye'],
  ['app-birthdays', 'Doğum günleri', 'app.users', AppBirthdays, 'doğum günü tarihi kutlama tebrik mesaj çerçeve sohbet balonu çanta hediye kadın erkek pasta'],
  ['app-relationships', 'İlişkiler', 'app.users', AppRelationships, 'ilişki çift kalp teklif partner sevgili ayrılık bitirme kayıt inceleme yüzük'],
  ['app-gifts', 'Hediyeler', ['app.gifts', 'app.gifts_view'], AppGifts, 'hediye video svga ikon animasyon raf fiyat global duyuru profil izi iz türü muzip kaka su kırık cam terlik'],
  ['app-emojis', 'Emojiler', 'app.emojis', AppEmojis, 'emoji çıkartma sticker paket lottie'],
  ['app-shop', 'Mağaza', ['app.shop', 'app.shop_view', 'app.shop_price', 'app.shop_publish'], AppShop, 'mağaza çerçeve giriş efekti ejderha video svga isim plakası fiyat satış oda arka planı süsleme'],
  ['app-economy', 'Mağaza eşyaları (kişiye)', 'app.economy', AppEconomy, 'mağaza eşya çerçeve vip giriş efekti binek balon ver geri al kişi'],
  ['app-bond-list', 'Bağlar', 'app.users', AppBondList, 'bağ kardeş bacı ağabey abla yenge enişte kanka puan seviye düzelt bitir kayıt'],
  ['app-bonds', 'Bağ işaretleri', ['app.gifts', 'app.gifts_view'], AppBonds, 'bağ ilişki çift kardeş seviye ikon svga resim hareketli işaret koltuk'],
  ['app-lucky', 'Şanslı hediye ayarı', 'app.lucky', AppLucky, 'şanslı hediye lucky olasılık ödül çarpan alıcı payı yeni paket ikon video aç kapat'],
  ['app-rocket', 'Oda roketi', 'app.rocket', AppRocket, 'roket oda hediye seviye hedef ödül kalkış çekiliş jeton'],
  ['app-dance', 'Dans Pisti', 'app.dance', AppDance, 'dans pisti müzik şarkı hazır parça tempo bpm hız vuruş jöle karakter oda telif hak mp3'],
  ['app-games', 'API oyunları', 'app.games', AppGames, 'oyun oyunlar api sağlayıcı provider cüzdan wallet anahtar secret bahis kazanç oyun jetonu şans bulmaca rapor'],
  ['app-levels', 'Seviyeler ve VIP', 'app.levels', AppLevels, 'seviye vip svip rütbe kademe cömertlik yankı cazibe abonelik eşik puan atış hak ödül çerçeve giriş efekti düşme gizle sessiz ziyaret'],
  ['app-ranks', 'Rütbe ayrıcalıkları', 'app.ranks', AppRanks, 'rütbe kademe ayrıcalık hak matris kota şövalye vikont kont markiz dük çeviri emoji kapak askıya al askı'],
  ['app-level-rewards', 'Seviye ve görev ödülleri', 'app.levels', AppLevelRewards, 'seviye vip cömertlik yankı görev arama ödül çanta çantam çerçeve giriş efekti binek sohbet balonu ses dalgası hediye kazan'],
  ['app-season', 'Sezonluk', 'app.calendar', AppSeason, 'sezonluk sezon burç hediye çerçeve balon yakında kapalı satışta fiyat koleksiyon'],
  ['app-calendar', 'Takvim ve Özel Günler', 'app.calendar', AppCalendar, 'takvim burç sezon özel gün bayram kandil anma sevgililer tarih diyanet koleksiyon dönem'],
  ['app-banners', 'Banner Yönetimi', 'app.notices', AppBanners, 'banner slider kaydırma odalar tanıtım reklam görsel yayın planı performans tıklama'],
  ['app-intro', 'Açılış Ekranı', 'app.notices', AppIntro, 'açılış ekranı splash tam ekran afiş poster etkinlik tanıtım geri sayım atla çok yakında'],
  ['app-notices', 'Duyurular', 'app.notices', AppNotices, 'duyuru banner bildirim ekip mesaj'],
  ['app-events', 'Etkinlikler', 'app.events', AppEvents, 'etkinlik başvuru onay ret'],
  ['app-agencies', 'Ajans merkezi', ['app.agencies', 'app.agency_leaves', 'app.agency_leaves_manage'], AppAgencies, 'ajans başvuru oran kademe transfer yayıncı bağla referans getiren ajans'],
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
  ['app-withdrawals', 'Para çekme', 'app.withdrawals', AppWithdrawals, 'para çekme elmas nakit iban ödeme talebi'],
  ['app-refunds', 'İadeler ve cüzdan', 'app.refunds', AppRefunds, 'iade cüzdan bakiye jeton coin satın alma google play'],
  ['app-jeton-load', 'Yönetim jeton yükleme', 'app.jeton_load', AppJetonLoad, 'jeton yükle yükleme üret üretim kişiye coin bakiye tl hesapla geri al'],
  ['app-jeton', 'Jeton Noktası', 'app.jeton', AppJeton, 'jeton noktası coins bank bayi toptan satış'],
  ['app-coins-bank', 'Coins Bank (web mağaza)', ['app.store', 'app.store_manage', 'app.store_money'], AppCoinsBank, 'coins bank web mağaza site sipariş ödeme sağlayıcı iade ters ibraz chargeback paket fiyat limit whatsapp bağlantı acil durdurma inceleme'],
  ['ledger', 'İşlem defteri', 'ledger.view', Ledger, 'işlem defter kayıt gelir satış'],
  ['channels', 'Ödeme kanalları', 'ledger.view', Channels, 'ödeme kanal google apple'],
  ['reports', 'Raporlar', 'reports.view', Reports, 'rapor gelir gider kâr'],
  ['app-reports', 'Sunucu durumu', 'app.reports', AppReports, 'sunucu durum uyarı veri gönderimi eşitleme'],
  ['cash', 'Nakit ve bütçe', 'reports.view', Cash, 'nakit bütçe kasa'],
  ['simulation', 'Büyüme simülasyonu', 'simulation.use', Simulation, 'simülasyon büyüme tahmin'],
  ['costs', 'Sunucu ve servisler', 'costs.view', Costs, 'maliyet sunucu servis fatura'],
  ['capacity', 'Sunucu kapasitesi', 'costs.view', Capacity, 'sunucu kapasite oracle trafik kaç kişi simülasyon'],
  ['catalog', 'Oyun, hediye, PK maliyeti', 'costs.view', Catalog, 'maliyet katalog pk oyun hediye'],
  ['expenses', 'Genel giderler', 'expenses.view', Expenses, 'gider masraf'],
  ['app-settings', 'Genel bakış ve arama', 'app.settings', (p) => html`<${AppSettings} ...${p} />`, 'canlı ayar ara kur kampanya fiyat duyuru acil kapat yönetim sitesi'],
  ['app-room-rank', 'Oda sıralaması', 'app.settings', AppRoomRank, 'oda sıralama sıra puan popüler sabitle sabit pin üst sıra dinamik kullanıcı konuşma hediye afk oda açma izni izin destek odası'],
  ['app-settings-gecmis', 'Geçmiş ve geri alma', 'app.settings', (p) => html`<${AppSettings} section="gecmis" ...${p} />`, 'canlı ayar geçmiş geri al değişiklik kim neden'],
  ['users', 'Panel kullanıcıları ve rolleri', 'users.manage', Users, 'panel kullanıcı rol yetki hesap aç personel moderatör çalışan'],
  ['settings', 'Panel ayarları', 'reports.view', Settings, 'ayar para birimi kur çift onay vergi dönem yedek'],
  ['integrations', 'Entegrasyonlar', 'integrations.manage', Integrations, 'entegrasyon anahtar api'],
  ['audit', 'Denetim kaydı', 'audit.view', Audit, 'denetim kayıt log iz geçmiş'],
  ['account', 'Hesabım', null, Account, 'parola şifre iki adımlı doğrulama 2fa'],
];
const ROUTES = Object.fromEntries(PAGES.map(([k, label, perm, C, words]) => [k, { label, perm, C, words }]));
// The old Canlı ayarlar pages: where their settings went (one section: that section itself).
for (const old of Object.keys(OLD_PAGES))
  ROUTES[`app-settings-${old}`] = { label: 'Ayarlar', perm: 'app.settings', C: (p) => (OLD_PAGES[old].length === 1 ? html`<${AppSettingsSection} ...${p} section=${OLD_PAGES[old][0]} />` : html`<${AppSettingsOld} old=${old} />`) };
/** What a menu item needs: its page's permission, or Canlı ayarlar's for a settings section. */
const permOf = (item) => (item.section ? 'app.settings' : ROUTES[item.route].perm);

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

/** Everything the search box finds: pages and settings sections by their words, and every setting by its name. */
const FINDS = [
  ...TOPICS.flatMap((t) => itemsOfTopic(t).map((x) => ({ href: x.route, name: x.name, where: t.name, perm: permOf(x), rank: 0, hay: searchable(`${x.name} ${x.about} ${x.group} ${t.name} ${x.section ? SECTIONS.find((s) => s.key === x.section).parts.map((p) => p.title).join(' ') : `${ROUTES[x.route].label} ${ROUTES[x.route].words ?? ''}`}`) }))),
  ...[...PLACE].map(([key, at]) => {
    const label = at.label && at.label !== at.crit.name ? `${at.crit.name}: ${at.label}` : at.crit.name;
    return { href: `ayar/${at.section.key}?k=${key}`, name: label, where: at.section.name, perm: 'app.settings', rank: 1, hay: searchable(`${label} ${at.part.title} ${at.section.name}`) };
  }),
];

/** The menu: a search box, the topics (always all of them), and the open topic's pages under their subheadings. */
function NavMenu({ topics, here, route, counts, can }) {
  const [q, setQ] = useState('');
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
  const words = searchable(q).split(/\s+/).filter(Boolean);
  const found = words.length
    ? FINDS.filter((x) => (!x.perm || can(x.perm)) && words.every((w) => x.hay.includes(w)))
        .sort((a, b) => a.rank - b.rank || Number(searchable(b.name).startsWith(words[0])) - Number(searchable(a.name).startsWith(words[0])))
        .slice(0, 30)
    : [];
  const count = (n) => (n ? html`<span class="count">${n}</span>` : '');
  return html`
    <div class="nav-search">
      <input ref=${box} type="search" placeholder="Ara: sayfa ya da ayar (Ctrl+K)" aria-label="Sayfa ya da ayar ara" value=${q}
        onInput=${(e) => setQ(e.target.value)}
        onKeyDown=${(e) => {
          if (e.key === 'Enter' && found[0]) {
            location.hash = `#/${found[0].href}`;
            setQ('');
            e.target.blur();
          }
          if (e.key === 'Escape') (setQ(''), e.target.blur());
        }} />
    </div>
    ${words.length
      ? html`<div class="nav found">${found.length ? found.map((x) => html`<a href=${`#/${x.href}`} onClick=${() => setQ('')}><span>${x.name}<small class="muted">${x.where}</small></span></a>`) : html`<p class="muted nav-empty">“${q}” bulunamadı</p>`}</div>`
      : BANDS.map((band) => [band, topics.filter((t) => t.band === band)]).filter(([, ts]) => ts.length).map(([band, ts]) => html`
        ${band && html`<div class="nav-band">${band}</div>`}
        ${ts.map((t) => {
          const open = here === t.key;
          const waiting = itemsOfTopic(t).reduce((n, x) => n + (counts[x.route] ?? 0), 0);
          return html`<div class="nav-topic" key=${t.key}>
            <a class=${`nav-t ${open ? 'here' : ''} ${route === `konu/${t.key}` ? 'on' : ''}`} href=${t.key === 'home' ? `#/${t.groups[0].items[0].route}` : `#/konu/${t.key}`}><span><i class="nav-i">${t.icon}</i>${t.name}</span>${!open && count(waiting)}</a>
            ${open && html`<div class="nav-sub">${t.groups.map((g) => html`
              ${t.groups.length > 1 && html`<div class="nav-gh">${g.title}</div>`}
              ${g.items.map((x) => html`<a href=${`#/${x.route}`} class=${route === x.route ? 'on' : ''}><span>${x.name}</span>${x.section ? html`<small class="gear" title="Ayar">ayar</small>` : count(counts[x.route])}</a>`)}`)}</div>`}
          </div>`;
        })}`)}`;
}

/** A topic's own page: its subheadings, each with its pages and settings in one sentence. */
function Hub({ topic }) {
  return html`<${Page} title=${topic.name} subtitle=${topic.about}>
    ${topic.groups.map((g) => html`<div class="part" key=${g.title}><h2 class="part-h">${g.title}</h2><div class="tiles">${g.items.map((x) => html`<a class="tile" href=${`#/${x.route}`}><strong>${x.name}</strong><small>${x.about}</small>${x.section && html`<span class="tile-n">Ayar</span>`}</a>`)}</div></div>`)}
  </${Page}>`;
}

function Shell({ ctx, onLogout }) {
  const hash = useHash();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({});
  const may = (perm) => !perm || ctx.can(perm);
  const topics = TOPICS.map((t) => ({ ...t, groups: t.groups.map((g) => ({ ...g, items: g.items.filter((x) => may(permOf(x))) })).filter((g) => g.items.length) })).filter((t) => t.groups.length);
  const first = topics[0]?.groups[0].items[0].route ?? 'account';
  // #/konu/<topic>, #/ayar/<section>, or a page's own route; what the signed-in person can't open goes to their first page.
  const one = OLD_PAGES[hash.route.replace('app-settings-', '')];
  const asked = hash.route === 'konu' || hash.route === 'ayar' ? `${hash.route}/${hash.rest[0] ?? ''}` : hash.route.startsWith('app-settings-') && one?.length === 1 ? `ayar/${one[0]}` : hash.route;
  const hub = asked.startsWith('konu/') ? topics.find((t) => t.key === asked.slice(5)) : null;
  const ok = hub || (asked.startsWith('ayar/') ? WHERE.has(asked) && may('app.settings') : ROUTES[asked] && may(ROUTES[asked].perm));
  const route = ok ? asked : first;
  const place = WHERE.get(route) ?? null;
  const here = hub?.key ?? place?.topic.key ?? (route.startsWith('app-settings') ? 'sys' : null);
  const label = hub?.name ?? place?.item.name ?? ROUTES[route].label;
  useEffect(() => {
    setOpen(false);
    document.title = `${label} · Similarclup Finance`;
    window.scrollTo(0, 0);
  }, [route]);
  useEffect(() => {
    const load = async () => {
      const c = {};
      if (ctx.can('alerts.view')) c.alerts = (await get('/api/alerts?status=open').catch(() => ({ rows: [] }))).rows.length;
      if (ctx.can('rules.view')) c.approvals = (await get('/api/approvals?status=pending').catch(() => ({ rows: [] }))).rows.length;
      // Doğrulamalar waiting for staff (Didit's In Review, the app's verify.mjs): their number on the menu, so they are
      // decided here rather than from Didit's e-mails (owners, 11 Dec 2026).
      if (ctx.can('app.verify')) {
        const v = await get('/api/app/verify?status=review').catch(() => null);
        if (v) c['app-verify'] = v.checks.length;
      }
      // A new store refund (the app's İade edenler, read every minute): a red notice on top of every page until this
      // person presses Gördüm; the next refund brings it back (owners, 11 Dec 2026: "iade varsa bildirim gelsin gördüm
      // deyince kapansın"). Refunds someone already called don't show. An older app server has no list: no notice.
      // Every manager gets it (owners: "tüm yöneticilere bilgi gitsin"), each closing their own.
      if (ctx.can('app.refunds') || ctx.can('app.reports') || ctx.can('dashboard.view')) {
        const r = await get('/api/app/purchases/refunds').catch(() => null);
        const seen = refundSeen(ctx.user.id);
        c.refunds = r ? r.refunds.filter((x) => !x.contacted && new Date(x.refundedAt).getTime() > seen) : [];
      }
      setCounts(c);
    };
    load();
    const t = setInterval(load, 60_000);
    // Marking one called (app-finance.js RefundFollowUps) takes it off the strip at once.
    window.addEventListener('fc-refunds', load);
    return () => (clearInterval(t), window.removeEventListener('fc-refunds', load));
  }, [route]);
  const fresh = counts.refunds ?? [];
  const sawRefunds = () => {
    const last = Math.max(...fresh.map((x) => new Date(x.refundedAt).getTime()));
    try {
      localStorage.setItem(`fc-refund-seen:${ctx.user.id}`, String(last));
    } catch {}
    setCounts((c) => ({ ...c, refunds: [] }));
  };
  const demo = ctx.meta.settings?.demo_data === '1';
  const body = hub
    ? html`<${Hub} key=${route} topic=${hub} />`
    : route.startsWith('ayar/')
      ? html`<${AppSettingsSection} key=${route} section=${route.slice(5)} query=${hash.query} />`
      : html`<${ROUTES[route].C} key=${route} rest=${hash.rest} query=${hash.query} />`;
  const crumbs = place && topics.find((t) => t.key === place.topic.key);
  // The same subheading's other pages, as tabs on top (a phone has no menu in sight).
  const near = crumbs?.groups.find((g) => g.title === place.group.title)?.items ?? [];
  return html`<div class="shell">
    <nav class=${`side ${open ? 'open' : ''}`} aria-label="Ana menü">
      <div class="brand"><img src="/favicon.svg" width="26" height="26" alt="" /><div>Finance Control<small>${ctx.meta.settings?.company_name ?? 'Similarclup'}</small></div></div>
      <${NavMenu} topics=${topics} here=${here} route=${route} counts=${counts} can=${ctx.can} />
    </nav>
    <div class="main" onClick=${() => open && setOpen(false)}>
      <div class="topbar">
        <div class="row gap crumbs"><button class="btn ghost menu-btn" aria-label="Menü" onClick=${(e) => (e.stopPropagation(), setOpen(!open))}>☰</button>${crumbs && crumbs.key !== 'home' ? html`<a href=${`#/konu/${crumbs.key}`}>${crumbs.name}</a><span class="muted">›</span><span class="crumb-g muted">${place.group.title}</span><span class="crumb-g muted">›</span>` : ''}<strong>${label}</strong></div>
        <div class="row gap who"><span class="muted">${ctx.user.name} · ${ctx.user.role_name}</span>${!ctx.meta.no_login && html`<${Button} kind="ghost" onClick=${onLogout}>Çıkış</${Button}>`}</div>
      </div>
      ${ctx.meta.no_login && html`<div class="demo-banner">GİRİŞ KAPALI (yerel mod): Panel bu bilgisayardan şifresiz, süper yönetici olarak açılıyor. Açmak için .env içindeki FC_NO_LOGIN satırını silin.</div>`}
      ${fresh.length > 0 && html`<div class="refund-strip" role="alert">
        <strong>İADE</strong>
        <span>${fresh.length === 1 ? 'Yeni bir paket iade edildi' : `${fresh.length} yeni paket iadesi`}. Son: ${fresh[0].user.name}${fresh[0].user.publicNo ? ` (ID ${fresh[0].user.publicNo})` : ''}${fresh[0].priceTl !== null ? `, ${fresh[0].priceTl.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL` : ''}.</span>
        ${ctx.can('app.refunds') && html`<a class="refund-strip-go" href="#/app-refunds">İade edenleri aç</a>`}
        <button class="refund-strip-ok" onClick=${sawRefunds}>Gördüm</button>
      </div>`}
      ${demo && html`<div class="demo-banner">DEMO VERİSİ: Bu veritabanındaki işlemler örnek amaçlıdır; gerçek Similar Club verisi değildir.</div>`}
      ${near.length > 1 && html`<nav class="near" aria-label=${place.group.title}>${near.map((x) => html`<a key=${x.route} href=${`#/${x.route}`} class=${x.route === route ? 'on' : ''}>${x.name}</a>`)}</nav>`}
      <${Place.Provider} value=${place ? { title: place.item.name, about: place.item.about } : null}>${body}</${Place.Provider}>
    </div>
  </div>`;
}

/** When this panel user last pressed Gördüm on the refund notice (ms), kept in this browser. */
function refundSeen(user) {
  try {
    return Number(localStorage.getItem(`fc-refund-seen:${user}`)) || 0;
  } catch {
    return 0;
  }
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
      setCtx({ user, meta, can: (p) => (Array.isArray(p) ? p.some((x) => perms.has(x)) : perms.has(p)), reloadMeta: load });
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
