// The panel's menu: topic → subheading → pages and settings (owners, 3 Dec 2026). Pure data, no browser:
// tests/panel-duzeni.test.ts checks that every page (web/app.js PAGES) and every settings section
// (web/settings-tree.js) is here exactly once, with a short sentence. A new page or section has no other way into the
// menu, so it can't end up in a pile.
//
// page(route, name, one sentence) · set(section key): a settings section, its name and sentence are the tree's
import { SECTIONS } from './settings-tree.js';

export const page = (route, name, about) => ({ route, name, about });
const set = (key) => {
  const s = SECTIONS.find((x) => x.key === key);
  return { route: `ayar/${key}`, section: key, name: `${s.name}`, about: s.about };
};
const group = (title, items) => ({ title, items });
const topic = (key, band, icon, name, about, groups) => ({ key, band, icon, name, about, groups });

export const BANDS = ['', 'Topluluk', 'İçerik', 'Para', 'Yönetim'];

export const TOPICS = [
  topic('home', '', '🏠', 'Ana sayfa', 'Günün özeti, uyarılar ve onay bekleyen işler.', [
    group('Bugün', [
      page('dashboard', 'Özet', 'Gelir, gider ve kâra tek bakış.'),
      page('alerts', 'Uyarılar', 'Sistemin gördüğü sorunlar.'),
      page('approvals', 'Onay bekleyenler', 'İkinci bir yetkilinin onayını bekleyen işler.'),
    ]),
  ]),
  topic('users', 'Topluluk', '👥', 'Kullanıcılar', 'Hesaplar, doğrulama ve profil.', [
    group('Hesaplar', [page('app-users', 'Kullanıcı ara', 'Bir kişiyi bulun; askıya alın ya da yaptırım verin.'), page('app-economy', 'Kişiye eşya ver', 'Bir kişiye mağaza eşyası verin ya da geri alın.'), set('yeni-uye')]),
    group('Doğrulama', [page('app-verify', 'Doğrulamalar', 'Yüz ve kimlik doğrulama başvuruları.'), set('kimlik')]),
    group('Profil', [set('rozetler'), set('profil')]),
    group('Kutlamalar', [page('app-birthdays', 'Doğum günleri', 'Doğum gününde giden mesaj ve hediyeler, kimlere gittiği.'), set('dogum-gunu')]),
  ]),
  topic('care', 'Topluluk', '🛟', 'Şikâyet ve destek', 'Şikâyetler, cezalar ve destek talepleri.', [
    group('Şikâyet ve ceza', [page('app-complaints', 'Şikâyetler', 'Kişi, oda, mesaj ve an şikâyetleri.'), page('app-sanctions', 'Yaptırımlar', 'Ban, susturma ve itirazlar.')]),
    group('Destek', [page('app-support', 'Destek talepleri', 'Kullanıcıların açtığı talepler ve yanıtları.'), set('destek')]),
  ]),
  topic('rooms', 'Topluluk', '🎙️', 'Odalar ve oyunlar', 'Oda sıralaması, oda kuralları, etkinlik ve oyunlar.', [
    group('Oda sıralaması', [page('app-room-rank', 'Sıralama tablosu', 'Odaların puanı, en üste sabitlenen odalar ve oda açma izni.'), set('siralama')]),
    group('Odalar', [set('odalar'), set('oda-seviye'), page('app-rocket', 'Oda roketi', 'Hediyeyle dolan roketin seviyeleri ve ödülleri.')]),
    group('Etkinlikler', [page('app-events', 'Etkinlikler', 'Oda sahiplerinin etkinlik başvuruları.'), set('etkinlik')]),
    group('Dans Pisti', [page('app-dance', 'Dans Pisti', 'Pistin şarkıları.'), set('dans')]),
    group('API oyunları', [page('app-games', 'API oyunları', 'Oyun sağlayıcıları ve oyunlar.'), set('api-oyun')]),
  ]),
  topic('family', 'Topluluk', '👪', 'Aile ve ilişki', 'Aileler, çiftler, bağlar ve koruma.', [
    group('Aile', [page('app-families', 'Aileler', 'Aileleri bulun, yönetin, inceleyin.'), set('aile'), set('aile-yetki'), set('aile-asistan'), set('aile-guvenlik')]),
    group('Aile büyümesi', [set('aile-gelisim'), set('aile-gorev'), set('aile-rekabet'), set('aile-eko')]),
    group('İlişki', [page('app-relationships', 'İlişkiler', 'Çiftler, teklifler ve incelemeler.'), set('iliski'), set('iliski-yarisma')]),
    group('Bağlar', [page('app-bond-list', 'Bağlar', 'Kim kiminle bağlı; puan düzeltin, bağı bitirin.'), page('app-bonds', 'Bağ işaretleri', 'Bağların seviye seviye resimleri.'), set('baglar')]),
  ]),
  topic('msg', 'Topluluk', '💬', 'Mesaj ve arama', 'Mesaj ve arama ücretleri, otomatik mesajlar.', [
    group('Ücretler', [set('arama')]),
    group('Kendiliğinden giden mesajlar', [set('otomatik'), set('sistem-mesaj')]),
  ]),
  topic('gift', 'İçerik', '🎁', 'Hediye ve mağaza', 'Hediyeler, emojiler ve mağaza ürünleri.', [
    group('Hediyeler', [page('app-gifts', 'Hediyeler', 'Hediye ekleyin, fiyatını ve görselini değiştirin.'), set('global'), set('ucretsiz'), set('canta')]),
    // Şanslı hediye (back on 11 Dec 2026, off by default): its packages' page and its on/off switch side by side.
    group('Şanslı hediye', [page('app-lucky', 'Şanslı hediye ayarı', 'Paketler, olasılıklar, alıcı payı, ikon ve video.'), set('sansli')]),
    group('Emojiler', [page('app-emojis', 'Emojiler', 'Çıkartma ve Sahne paketleri, ücretleri.')]),
    group('Mağaza', [page('app-shop', 'Mağaza ürünleri', 'Çerçeve, giriş efekti, oda arka planı ve öteki ürünler.'), set('carsi'), set('gizli')]),
    group('Sezonluk', [page('app-season', 'Sezonluk', 'Burç ve özel gün hediyeleri, çerçeveleri ve balonları; fiyat ve durum.'), page('app-calendar', 'Takvim ve Özel Günler', 'Burç sezonları ve özel günler; bağlı ürünler yalnız döneminde satılır.'), set('takvim')]),
  ]),
  topic('level', 'İçerik', '⭐', 'Seviye ve VIP', 'Seviyeler, ayrıcalıklar ve ödüller.', [
    group('Seviye ve rütbe', [page('app-levels', 'Seviyeler ve VIP', 'Her seviyenin puanı ve hakları.'), page('app-ranks', 'Rütbe ayrıcalıkları', 'Hangi kademe neyi yapabilir.'), page('app-level-rewards', 'Seviye ve görev ödülleri', 'Seviye ve görevle kazanılan eşyalar.')]),
    group('VIP', [set('vip')]),
  ]),
  topic('news', 'İçerik', '📣', 'Duyuru ve afiş', 'Uygulamada görünen duyuru, banner ve açılış ekranı.', [
    group('Duyuru', [page('app-notices', 'Duyurular', 'Ekip mesajı ve bildirim gönderin.'), set('duyuru')]),
    group('Afiş', [page('app-banners', 'Banner Yönetimi', 'Odalar sayfasının kayan görselleri.'), page('app-intro', 'Açılış Ekranı', 'Uygulama açılırken görünen tam ekran afiş.')]),
  ]),
  topic('agency', 'Para', '🏢', 'Ajans ve yayıncı', 'Ajanslar, BD’ler, ödemeleri ve yayıncı bonusu.', [
    group('Ajanslar', [page('app-agencies', 'Ajans merkezi', 'Başvurular, oranlar, transferler ve yayıncı cezaları.'), page('app-agency-levels', 'Ajans seviyeleri', 'Her ajansın haftası ve seviyesi.'), page('app-agency-staff', 'Ajans personeli', 'Personel, puanlar ve ihlaller.'), page('app-assistant-disputes', 'Asistan itirazları', 'Asistanların itirazları ve kararlar.')]),
    // Owners, 7 Dec 2026: everything about BDs sits with the agencies (BD atama: Ajans personeli; BD komisyonu: Ajans merkezi › Ağ kuralları).
    group('BD', [page('bds', 'BD hesapları', 'BD’ler, getirdikleri ajanslar ve payları.')]),
    group('Ajans ödemeleri', [page('app-payouts', 'Ajans ödemeleri', 'Ajansların komisyon ödeme talepleri.')]),
    group('Yayıncı bonusu', [page('app-host-bonus', 'Haftalık bonus', 'Haftalar, ödenen bonuslar ve baremler.'), set('yayinci-bonusu')]),
  ]),
  topic('coin', 'Para', '🪙', 'Jeton ve ödemeler', 'Jeton satışı, para çekme ve kurlar.', [
    group('Para çıkışı', [page('app-withdrawals', 'Para çekme', 'Yayıncıların para çekme talepleri.'), set('cekim'), page('app-refunds', 'İadeler ve cüzdan', 'Mağaza alımı iadesi ve cüzdan dökümü.')]),
    group('Jeton satışı', [set('paketler'), page('app-jeton', 'Jeton Noktası', 'Bayi hesapları ve toptan satış.'), page('app-jeton-load', 'Yönetim jeton yükleme', 'Ödeme yapan kişiye jeton yükleyin.'), page('app-coins-bank', 'Coins Bank (web mağaza)', 'Web mağazasının satışları, siparişleri, paketleri ve ayarları.')]),
    group('Kurlar', [set('kurlar')]),
  ]),
  topic('books', 'Para', '📒', 'Muhasebe', 'Raporlar, kayıtlar, hesaplar ve giderler.', [
    group('Raporlar', [page('reports', 'Raporlar', 'Gelir, gider ve kâr raporları.'), page('cash', 'Nakit ve bütçe', 'Kasadaki para ve bütçeler.'), page('simulation', 'Büyüme simülasyonu', 'Büyürsek ne olur hesabı.')]),
    group('Kayıtlar', [page('ledger', 'İşlem defteri', 'Her para hareketinin kaydı.'), page('statements', 'Hakedişler', 'Dönem dönem hakediş ve ödemeler.'), page('rules', 'Komisyon kuralları', 'Komisyon oranları ve geçerlilikleri.')]),
    group('Hesaplar', [page('agencies', 'Ajans hesapları', 'Finans tarafındaki ajans kayıtları.'), page('publishers', 'Yayıncı hesapları', 'Finans tarafındaki yayıncı kayıtları.'), page('channels', 'Ödeme kanalları', 'Google, Apple ve öteki kanalların kesintileri.')]),
    group('Giderler', [page('expenses', 'Genel giderler', 'Elle girilen giderler.'), page('costs', 'Sunucu ve servisler', 'Sunucu ve servis faturaları.'), page('catalog', 'Oyun, hediye, PK maliyeti', 'Oyun, hediye ve PK’nın bize maliyeti.')]),
  ]),
  topic('sys', 'Yönetim', '⚙️', 'Sistem', 'Panel hesapları, sunucu ve acil durum.', [
    group('Panel', [page('users', 'Panel kullanıcıları', 'Panele kim girer, neyi yapabilir.'), page('settings', 'Panel ayarları', 'Para birimi, vergi, dönem ve yedek.'), page('account', 'Hesabım', 'Parola ve iki adımlı doğrulama.')]),
    group('Uygulama ayarları', [page('app-settings', 'Bütün ayarlar', 'Uygulamanın bütün ayarlarında arayın.'), page('app-settings-gecmis', 'Ayar geçmişi', 'Kim neyi değiştirdi; geri alma.'), set('acil')]),
    group('Sunucu', [page('app-reports', 'Sunucu durumu', 'Sunucunun uyarıları ve veri gönderimi.'), page('capacity', 'Sunucu kapasitesi', 'Sunucu kaç kişiyi kaldırır.'), page('integrations', 'Entegrasyonlar', 'Dış servis bağlantıları.'), page('audit', 'Denetim kaydı', 'Paneldeki her değişikliğin kaydı.')]),
  ]),
];

export const itemsOfTopic = (t) => t.groups.flatMap((g) => g.items.map((x) => ({ ...x, group: g.title })));
/** Route ("app-users", "ayar/siralama") → { topic, group, item }. */
export const WHERE = new Map(TOPICS.flatMap((t) => t.groups.flatMap((g) => g.items.map((item) => [item.route, { topic: t, group: g, item }]))));
