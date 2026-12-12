// Where every live setting of the app sits in the panel (owners, 3 Dec 2026: "hangisi ana kriter hangisi etkileyen
// faktör ayrıştırmak mümkün değil"). Pure data, no browser: tests/panel-duzeni.test.ts checks that every setting the
// app has is here, once. Section → part → criterion → what affects it:
//
//   section(key, topic, name, one sentence, parts)   a page of settings inside a topic (web/topics.js)
//   part(title, criteria)                            a subheading of the page
//   crit(name, { on, main }, rows)                   a main criterion: its switch and main value in its head, what
//                                                    affects it under it. A row: 'key|short name|unit'
//   grid(name, { on }, columns, rows)                criteria that share the same factors, as a table:
//                                                    columns [title, unit], rows [name, key per column]
//   list(name, columns, rowName)                     settings that hold a list ("0, 500, 1500"): one line per item,
//                                                    lists of the same length side by side. columns 'key|title|unit'
//
// A setting whose bounds are 0..1 is a switch: shown as Açık / Kapalı wherever it is.
const section = (key, topic, name, about, parts) => ({ key, topic, name, about, parts });
const part = (title, criteria) => ({ title, criteria });
const row = (s) => {
  const [key, label, unit = ''] = s.split('|');
  return { key, label, unit };
};
const crit = (name, head = {}, rows = []) => ({ kind: 'crit', name, on: head.on ?? null, main: head.main ? row(head.main) : null, rows: rows.map(row) });
const grid = (name, head, columns, rows) => ({ kind: 'grid', name, on: head.on ?? null, columns: columns.map(([label, unit = '']) => ({ label, unit })), rows: rows.map(([label, ...keys]) => ({ label, keys })) });
const list = (name, columns, rowName = '#') => ({ kind: 'list', name, on: null, columns: columns.map(row), rowName });
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

export const SECTIONS = [
  // ---- Kullanıcılar
  section('kimlik', 'users', 'Kimlik doğrulama', 'Para çekmede yüz doğrulaması şartı ve kadın hesapların yüz doğrulaması.', [
    part('', [
      crit('Para çekmede yüz doğrulaması şartı', { on: 'verify_payout_required' }),
      crit('Kadın doğrulaması', { main: 'woman_verify_from|Başlangıç günü' }),
      crit('Doğrulama bütçesi', { main: 'verify_monthly_usd|Ayda en çok|USD' }),
    ]),
  ]),
  section('yeni-uye', 'users', 'Yeni üye ve davet ödülleri', 'Yeni gelene ve arkadaşını çağırana verilen jeton.', [
    part('', [
      crit('Hoş geldin jetonu', { main: 'welcome_coins|Kişi başı|jeton' }),
      crit('Davet ödülü', { main: 'invite_coins|Kişi başı|jeton' }, ['invite_daily_cap|Günde en çok davet|davet']),
      crit('Kapalı ödüller', { main: 'rewards_off|Şu an kapalı' }),
    ]),
  ]),
  section('rozetler', 'users', 'Profil rozetleri', 'Madalya ve unvanların ne zaman kazanıldığı.', [
    part('Madalyalar', [
      crit('Haftanın Yıldızı', { main: 'medal_week_top|Haftanın ilk|kişi' }),
      crit('Cömert Kalp', { main: 'medal_generous_people|Hediye gönderilen farklı kişi|kişi' }),
      crit('Sosyal Kelebek', { main: 'medal_friends|Arkadaş sayısı|kişi' }),
    ]),
    part('Unvanlar', [
      crit('Oda Efsanesi', { main: 'title_room_level|Oda seviyesi|seviye' }),
      crit('Yükselen Yıldız', { main: 'title_rising_charm|Yankı seviyesi|seviye' }, ['title_rising_days|Katıldıktan sonra en geç|gün']),
    ]),
  ]),
  section('profil', 'users', 'Profil izleri ve özel albüm', 'Profilde kalan hediye izi ve yayıncının ücretli albümü.', [
    part('', [crit('Profil izi', { main: 'mark_hours|Profilde kalma|saat' }), crit('Özel albüm', { main: 'private_album_price|Açma fiyatı|jeton' })]),
  ]),
  section('dogum-gunu', 'users', 'Doğum günü kutlaması', 'Doğum gününde giden mesaj, çerçeve ve sohbet balonu.', [
    part('', [crit('Doğum günü kutlaması', { on: 'birthday_on' }, ['birthday_title|Mesaj başlığı', 'birthday_body|Mesaj metni'])]),
  ]),
  // ---- Şikâyet ve destek
  section('destek', 'care', 'Destek yapay zekâsı', 'Destek sorularına yapay zekânın verdiği yanıt ve harcama sınırı.', [
    part('', [crit('Yapay zekâ yanıtı', { on: 'support_ai_on' }, ['support_ai_daily_usd|Günde en çok|USD', 'support_ai_total_usd|Toplam en çok|USD'])]),
  ]),
  // ---- Odalar ve oyunlar
  section('siralama', 'rooms', 'Sıralama kuralları', 'Popüler sırasının puanı: ana kriterler ve her birini etkileyenler.', [
    part('Ana kriterler', [
      crit('1. Kullanıcı sayısı', { on: 'rank_users_on', main: 'rank_users_max|En çok|puan' }, ['rank_users_per|Kişi başı|puan']),
      crit('2. Sesli sohbet', { on: 'rank_voice_on', main: 'rank_voice_max|En çok|puan' }, ['rank_voice_per|Kişi başı|puan', 'rank_voice_min_sec|En az konuşma|saniye', 'rank_voice_window_min|Bakılan süre|dakika']),
      crit('3. Odada kalma', { on: 'rank_stay_on', main: 'rank_stay_max|En çok|puan' }, ['rank_stay_per_min|Dakika başı|puan']),
      crit('4. Hediyeler', { on: 'rank_gift_on', main: 'rank_gift_max|En çok|puan' }, ['rank_gift_coins|1 puan için|jeton', 'rank_gift_window_min|Bakılan süre|dakika']),
      crit('5. Yazılı sohbet', { on: 'rank_chat_on', main: 'rank_chat_max|En çok|puan' }, ['rank_chat_per|Kişi başı|puan', 'rank_chat_window_min|Bakılan süre|dakika']),
      crit('6. Tekrar gelenler', { on: 'rank_return_on', main: 'rank_return_max|En çok|puan' }, ['rank_return_per|Kişi başı|puan', 'rank_return_window_h|Geriye bakılan süre|saat', 'rank_return_gap_min|En az ayrı kalma|dakika']),
    ]),
    part('Genel kurallar', [
      crit('Hesaplama', { main: 'rank_every_sec|Yenilenme|saniye' }, ['rank_min_stay_sec|Sayılmak için en az kalma|saniye']),
      crit('Hareketsizlik (AFK)', { main: 'rank_afk_min|Hareketsiz sayılma|dakika' }, ['rank_afk_seat_min|Mikrofondan Balkon’a alma|dakika', 'rank_afk_seat_hold_min|Balkon’dan sonra bekleme|dakika']),
    ]),
  ]),
  section('odalar', 'rooms', 'Oda kuralları', 'Odanın kapanması, giriş uyarısı, Patron koltuğu, DJ ve süsleme.', [
    part('Oda', [
      crit('Yetkilisi olmayan oda', { main: 'room_staff_away_minutes|Kapanma süresi|dakika' }),
      crit('Girişte görünen uyarı', { main: 'room_rules_notice|Yazı' }),
      crit('Oda sahibi bonusu', { main: 'room_owner_bonus_pct|Hediyeden pay|%' }),
      crit('Yasaklı kelimeler', { main: 'room_words_max|Oda başına en çok|kelime' }),
      crit('Mikrofon izni', { main: 'room_mic_min_level|En düşük oda seviyesi|seviye' }),
    ]),
    part('Patron koltuğu', [crit('Patron koltuğu', { main: 'boss_seat_coins|Tek seferde en az|jeton' }, ['boss_seat_minutes|Oturma süresi|dakika', 'room_boss_min_level|En düşük oda seviyesi|seviye'])]),
    part('Görüntülü mikrofonlar', [crit('Video düzenleri (kameralı mikrofonlar)', { on: 'room_video_on' })]),
    part('DJ modu', [crit('DJ modu', { main: 'dj_live_per_room|Odada aynı anda|kişi' }, ['dj_live_kbps|Yayın kalitesi|kbps'])]),
    part('Oda süslemesi', [crit('Özel süsleme', { main: 'room_bg_custom_price|Ücret|jeton' }, ['room_bg_custom_days|Süre|gün', 'room_decor_off|Kapalı satışlar'])]),
  ]),
  section('oda-seviye', 'rooms', 'Oda seviyeleri', 'Her oda seviyesinde odaya en çok kaç kişi girebilir.', [
    part('', [grid('Seviyeye göre kişi sınırı', {}, [['En fazla', 'kişi']], range(15).map((n) => [`Lv.${n}`, `room_cap_lv${n}`]))]),
  ]),
  section('etkinlik', 'rooms', 'Etkinlik kuralları', 'Etkinlik başvurusu, süresi, hatırlatma ve ihlaller.', [
    part('Başvuru', [crit('Başvuru şartı', { main: 'event_min_room_level|En düşük oda seviyesi|seviye' }, ['event_min_lead_minutes|En erken başlangıç (başvurudan sonra)|dakika']), crit('Etkinliğin boyutu', {}, ['event_max_minutes|En uzun süre|dakika', 'event_max_capacity|En fazla katılımcı|kişi'])]),
    part('Zamanında başlatmama', [crit('Başlatma', { main: 'event_grace_minutes|Tanınan süre|dakika' }), crit('İhlal', { main: 'event_strike_limit|30 günde en çok|ihlal' }, ['event_block_days|Sınırda başvuru yasağı|gün'])]),
    part('Hatırlatmalar', [crit('Kapalı hatırlatmalar', { main: 'event_reminders_off|Şu an kapalı' })]),
  ]),
  section('dans', 'rooms', 'Dans Pisti kuralları', 'Pistin açık olması ve seviyeleri.', [
    part('', [
      crit('Dans Pisti', { on: 'dance_on' }, ['dance_drop_minutes|Hediyesiz kalınca seviye düşmesi|dakika']),
      grid('Seviyeler', {}, [['Gereken hediye', 'jeton']], range(5).slice(1).map((n) => [`${n}. seviye`, `dance_level_${n}`])),
    ]),
  ]),
  // API oyunları (the app's game-providers.mjs): off, nothing of the games reaches the app (as Şanslı hediye).
  section('api-oyun', 'rooms', 'Oyunlar', 'Oyunların uygulamada görünmesi, kimin oynayabileceği, harcama ve kazanç sınırı.', [
    part('', [
      crit('Oyunlar', { on: 'games_on' }, ['games_min_wealth|Oynamak için en az Cömertlik (onaylı ajans sahibi seviyesiz)|Lv']),
      crit('Harcama', { main: 'provider_max_bet|Tek seferde en çok|jeton' }, ['provider_min_bet|Tek seferde en az (0: yok)|jeton']),
      crit('Kazanç', { main: 'provider_max_win_x|Bir turda en çok, harcamanın|katı' }),
    ]),
  ]),
  // ---- Aile ve ilişki
  section('aile', 'family', 'Aile kuralları', 'Aile kurma, katılma, ayrılma, sohbet ve temalar.', [
    part('Kurma', [crit('Aile kurma', { main: 'family_found_price|Ücret|jeton' }, ['family_found_min_level|En düşük Cömertlik seviyesi|seviye', 'family_found_min_days|En az hesap yaşı|gün']), crit('Aile sahibinin hakları', {}, ['family_cashout_members|Çekim hakkı için en az üye|üye', 'family_owner_streamer_ends|Yayıncılık hakkının bitişi'])]),
    part('Katılma ve ayrılma', [crit('Ayrılınca bekleme', { main: 'family_rejoin_hours|Herkes|saat' }, ['family_rejoin_days|Yayıncı|gün']), crit('Başvuru ve davet', {}, ['family_requests_max|Bir kişinin bekleyen başvurusu|başvuru', 'family_link_days|Davet bağlantısının ömrü|gün'])]),
    part('Yönetim', [crit('Reislik devri', { main: 'family_transfer_hours|Cevap süresi|saat' }), crit('Aileyi dağıtma', { main: 'family_disband_hours|Vazgeçme süresi|saat' })]),
    part('Aile sohbeti', [crit('Aile sohbeti', {}, ['family_pins_max|Sabit mesaj|mesaj', 'family_voice_seconds|Sesli mesaj en uzun|saniye', 'family_mute_max_hours|Susturma en uzun|saat'])]),
    part('Temalar', [grid('Temanın açıldığı aile seviyesi', {}, [['Aile seviyesi', 'seviye']], [['Gece Moru', 'family_theme_gece_level'], ['Kızıl Ay', 'family_theme_ates_level'], ['Zümrüt Orman', 'family_theme_orman_level'], ['Gece Mavisi', 'family_theme_okyanus_level'], ['Altın Saray', 'family_theme_altin_level'], ['Galaksi', 'family_theme_galaksi_level']])]),
    part('Kategoriler', [list('Aile kategorileri', ['family_categories|Kategori'])]),
  ]),
  section('aile-yetki', 'family', 'Aile rütbe ve yetkileri', 'Ailede hangi rütbe neyi yapabilir.', [
    part('Rütbeler', [list('Rütbe adları', ['family_rank_names|Ad']), grid('Rütbe kontenjanı', {}, [['En fazla', 'kişi']], [['Reis Yardımcısı', 'family_quota_deputy'], ['Aile Yöneticisi', 'family_quota_manager'], ['Kıdemli Üye', 'family_quota_senior']])]),
    part('Yetkiler', [
      grid('Yapabilen en alt rütbe', {}, [['Rütbe', 'rütbe']], [
        ['Aileyi düzenleme', 'family_perm_profile'],
        ['Duyuru yazma', 'family_perm_announce'],
        ['Başvuru ve davet', 'family_perm_members'],
        ['Davet bağlantısı paylaşma', 'family_perm_link'],
        ['Rütbe verme', 'family_perm_ranks'],
        ['Aileden çıkarma', 'family_perm_kick'],
        ['Yönetim kayıtlarını görme', 'family_perm_log'],
        ['Sohbette susturma ve silme', 'family_perm_chat'],
        ['Aile odası bağlama', 'family_perm_rooms'],
        ['Aile Mücadelesi', 'family_perm_challenge'],
        ['Hazineden sandık açma', 'family_perm_treasury'],
      ]),
    ]),
  ]),
  section('aile-gelisim', 'family', 'Aile gelişimi', 'Katkı puanı nereden gelir, aile ve üye seviyesini nasıl büyütür.', [
    part('Durum', [crit('Aile seviyeleri ve görevler', { on: 'family_growth_on' })]),
    part('Katkı puanı', [
      grid('Puan nereden gelir', {}, [['Bir seferde', 'puan'], ['Günde en çok', 'puan']], [
        ['Günlük ziyaret', 'family_akp_visit', 'family_akp_visit_cap'],
        ['Sohbet mesajı', 'family_akp_chat', 'family_akp_chat_cap'],
        ['Aile odasında her 10 dakika', 'family_akp_room', 'family_akp_room_cap'],
        ['Üyelerle sesli sohbet (5 dakika)', 'family_akp_voice', 'family_akp_voice_cap'],
        ['Etkinlik tamamlama', 'family_akp_event', 'family_akp_event_cap'],
        ['Görev tamamlama', 'family_akp_task', 'family_akp_task_cap'],
        ['Aktif yeni üye kazandırma', 'family_akp_newbie', 'family_akp_newbie_cap'],
        ['Farklı üyelerle etkileşim', 'family_akp_peers', 'family_akp_peers_cap'],
        ['Hediye (her 1.000 jeton)', 'family_akp_gift', 'family_akp_gift_cap'],
      ]),
      crit('Puanın sayılması', {}, ['family_chat_min_chars|Sohbet mesajında en az|harf', 'family_newbie_akp|Yeni üyenin aktif sayılması|puan', 'family_axp_pct|Katkının aile deneyimine dönen kısmı|%']),
    ]),
    part('Seviyeler', [list('Aile seviyeleri', ['family_level_names|Ad', 'family_level_xp|Toplam deneyim', 'family_level_capacity|Üye kapasitesi'], 'Lv.'), list('Kişisel seviyeler', ['family_member_level_names|Ad', 'family_member_level_akp|Toplam katkı'], 'Lv.')]),
    part('Aktiflik', [crit('Ailenin durumu', {}, ['family_active_high_pct|“Çok Aktif” için aktif üye|%', 'family_active_low_pct|“Aktif” için aktif üye|%'])]),
    part('Seviye düşüşü', [crit('Puan kazanmayan ailenin seviyesi düşer', { on: 'family_decay_on' }, ['family_decay_days|Puansız geçen|gün', 'family_decay_levels|Bir seferde düşen|seviye', 'family_decay_warn_days|Uyarı, düşüşten önce|gün'])]),
  ]),
  section('aile-gorev', 'family', 'Aile görevleri ve sandıkları', 'Görev puanları ve haftalık sandık ödülleri.', [
    part('Görevler', [
      crit('Aile sohbetine mesaj', { main: 'family_task_chat_power|Ödül|puan' }),
      crit('Aile odasında kalma', { main: 'family_task_room_power|Ödül|puan' }, ['family_task_room_goal|Hedef|dakika']),
      crit('Yeni üyeye hediye', { main: 'family_task_newbie_power|Ödül|puan' }),
      crit('Aile yoklaması', { main: 'family_task_checkin_power|Ödül|puan' }),
      crit('Aile odasında hediye', { main: 'family_task_roomgift_power|Ödül|puan' }, ['family_task_roomgift_per|Her|jetonda bir']),
      crit('Çift hediyesi', { main: 'family_task_cp_power|Ödül|puan' }, ['family_task_cp_per|Her|jetonda bir']),
      crit('Aile sohbetinde hediye', { main: 'family_task_chatgift_power|Ödül|puan' }, ['family_task_chatgift_per|Her|jetonda bir']),
    ]),
    part('Haftalık sandıklar', [
      grid('Sandıklar', {}, [['Haftalık hedef', 'güç'], ['Üye başına ödül', 'jeton']], [['Ahşap', 'family_chest_c1_need', 'family_chest_c1_coins'], ['Yeşil', 'family_chest_c2_need', 'family_chest_c2_coins'], ['Mavi', 'family_chest_c3_need', 'family_chest_c3_coins'], ['Kırmızı', 'family_chest_c4_need', 'family_chest_c4_coins']]),
      crit('Sandık açma şartı', { main: 'family_chest_min_contribution|Üyenin en az katkısı|katkı' }),
    ]),
  ]),
  section('aile-rekabet', 'family', 'Aile rekabeti', 'Haftalık sıralama, ödülleri ve Aile Mücadelesi.', [
    part('Durum', [crit('Haftalık sıralama ve Aile Mücadelesi', { on: 'family_compete_on' })]),
    part('Prestij', [
      grid('Tam puan için haftalık hedef', {}, [['Hedef']], [['Aktif üye (kişi)', 'family_app_active_target'], ['Üye başı görev', 'family_app_task_target'], ['Sosyal etkileşim', 'family_app_social_target'], ['Oda dakikası', 'family_app_room_target'], ['Hediye (jeton)', 'family_app_gift_target']]),
      crit('Küçük aile', { main: 'family_app_min_members|En az sayılan üye|üye' }),
    ]),
    part('Haftanın ödülleri', [grid('Haftanın aileleri', {}, [['Deneyim'], ['Prestij']], range(3).map((n) => [`${n}. aile`, `family_week_axp_${n}`, `family_week_prestige_${n}`]))]),
    part('Aile Mücadelesi', [
      crit('Kazanan aile', {}, ['family_challenge_win_axp|Deneyim', 'family_challenge_win_prestige|Prestij']),
      crit('Katılan aile', { main: 'family_challenge_play_axp|Deneyim' }),
      crit('Kurallar', {}, ['family_challenge_gift_pct|Hediyenin en çok payı|%', 'family_challenge_dispute_hours|İtiraz süresi|saat']),
    ]),
  ]),
  section('aile-eko', 'family', 'Aile ekosistemi', 'Aile Hazinesi, Birlik Anıtı ve koleksiyon.', [
    part('Durum', [crit('Hazine, Birlik Anıtı ve koleksiyon', { on: 'family_eco_on' })]),
    part('Aile Hazinesi', [grid('Sandık açma fiyatı', {}, [['Fiyat', 'birlik puanı']], [['Bronz', 'family_chest_abp_1'], ['Gümüş', 'family_chest_abp_2'], ['Altın', 'family_chest_abp_3'], ['Elmas', 'family_chest_abp_4']])]),
    part('Birlik Anıtı', [list('Aşamalar', ['family_monument_goals|Gereken puan', 'family_monument_axp|Verilen deneyim', 'family_monument_abp|Verilen birlik puanı'], 'Aşama')]),
  ]),
  section('aile-guvenlik', 'family', 'Aile güvenliği', 'Ailelerde hile taraması ve şüpheli sayılma sınırları.', [
    part('', [
      crit('Şüpheli etkinlik taraması', { on: 'family_guard_on' }, ['family_guard_every_min|Tarama sıklığı|dakika', 'family_guard_alert|Uyarı verilen açık kayıt|kayıt']),
      crit('Aynı telefon', { main: 'family_guard_device_accounts|Şüpheli sayılan|üye' }),
      crit('Sık aile değiştirme', { main: 'family_guard_hops|Haftada|katılma' }),
      crit('Karşılıklı hediye', { main: 'family_guard_ring_coins|Her yönde|jeton' }),
      crit('Birçok ailede görev ödülü', { main: 'family_guard_reward_families|30 günde|aile' }),
    ]),
  ]),
  section('aile-asistan', 'family', 'Aile Asistanı', 'Aile sohbetine kendiliğinden yazılan mesajlar.', [
    part('', [
      crit('Kapalı mesajlar', { main: 'family_assistant_off|Şu an kapalı' }),
      crit('Mesajlar', {}, ['family_assistant_welcome|Yeni üye', 'family_assistant_rank|Rütbe', 'family_assistant_leader|Yeni reis', 'family_assistant_level|Seviye atlama', 'family_assistant_weekly|Haftalık özet', 'family_assistant_anniversary|Yıldönümü', 'family_assistant_decay_warn|Seviye düşüşü uyarısı', 'family_assistant_decay|Seviye düştü']),
    ]),
  ]),
  section('iliski', 'family', 'İlişki kuralları', 'Teklif, İlişki Deneyimi, Kalp Seviyesi ve odadaki çift efektleri.', [
    part('Teklif', [
      crit('Teklif edebilme', {}, ['rel_min_age|En küçük yaş|yaş', 'rel_min_account_days|Hesabın en az yaşı|gün']),
      crit('Teklif', { main: 'rel_answer_hours|Cevap süresi|saat' }, ['rel_refuse_cooldown_days|Ret sonrası bekleme|gün', 'rel_note_max|Mesaj en uzun|harf', 'rel_free_proposal|Ücretsiz teklif (İlk Bağ)']),
    ]),
    part('İlişki puanı nereden gelir', [
      crit('Günlük toplam', { main: 'rel_xp_daily_max|Çift başına en çok|puan' }),
      crit('Gün içi aktiflik', { main: 'rel_cap_day|Günde en çok|puan' }, ['rel_xp_day|Bir seferde|puan']),
      crit('İlişki Merkezi açma', { main: 'rel_cap_visit|Günde en çok|puan' }, ['rel_xp_visit|Bir seferde|puan']),
      crit('Hediye', { main: 'rel_cap_gift|Günde en çok|puan' }, ['rel_gift_coins|1 puan için|jeton']),
      crit('Mesajlaşma', { main: 'rel_cap_chat|Günde en çok|puan' }, ['rel_xp_chat|Her mesaj|puan', 'rel_chat_min|Saymaya başlamak için her birinden|mesaj']),
      crit('Birebir sesli/görüntülü görüşme', { main: 'rel_cap_call|Günde en çok|puan' }, ['rel_xp_call|Her dakika|puan']),
      crit('Aynı odada zaman', { main: 'rel_cap_room|Günde en çok|puan' }, ['rel_xp_room|Bir seferde|puan', 'rel_room_unit_min|Bir sefer sayılan süre|dakika']),
      crit('Ortak görev', { main: 'rel_cap_task|Günde en çok|puan' }, ['rel_xp_task|Bir seferde|puan']),
      crit('An paylaşımı', { main: 'rel_cap_memory|Günde en çok|puan' }, ['rel_xp_memory|Bir seferde|puan']),
      crit('Odada birlikte konuşma', { main: 'rel_cap_voice|Günde en çok|puan' }, ['rel_xp_voice|Bir seferde|puan', 'rel_voice_min_sec|Her birinden en az konuşma|saniye']),
      crit('Ortak ücretsiz oyun', { main: 'rel_cap_game|Günde en çok|puan' }, ['rel_xp_game|Bir seferde|puan']),
      crit('İlişki etkinliği', { main: 'rel_cap_event|Günde en çok|puan' }, ['rel_xp_event|Bir seferde|puan']),
    ]),
    part('Puan kaybı (her gece)', [
      crit('Puan kaybı', { on: 'rel_decay_on' }),
      crit('Gün içi aktiflik yapılmazsa', { main: 'rel_loss_day|Kayıp|puan' }),
      crit('İlişki Merkezi açılmazsa', { main: 'rel_loss_visit|Kayıp|puan' }),
      crit('Hediye koruması tutmazsa', { main: 'rel_loss_gift|Kayıp|puan' }, ['rel_gift_guard|Koruma için hediyeden en az|puan']),
      crit('Mesajlaşma tamamlanmazsa', { main: 'rel_loss_chat|Kayıp|puan' }),
      crit('Görüşme tamamlanmazsa', { main: 'rel_loss_call|Kayıp|puan' }),
      crit('Aynı odada zaman tamamlanmazsa', { main: 'rel_loss_room|Kayıp|puan' }),
      crit('Ortak görev tamamlanmazsa', { main: 'rel_loss_task|Kayıp|puan' }),
      crit('An paylaşılmazsa', { main: 'rel_loss_memory|Kayıp|puan' }),
      crit('Hareketsiz ilişkinin bitmesi', { main: 'rel_idle_end_days|Üst üste|gün' }),
    ]),
    part('Kalp Seviyesi', [list('Seviyeler', ['rel_level_titles|Unvan', 'rel_levels|Gereken deneyim'], 'Lv.'), list('Yıldönümleri', ['rel_anniversaries|Gün']), list('Bizim Hikâyemiz', ['rel_story_steps|Gereken ortak görev'], 'Bölüm')]),
    part('Odada çift efektleri', [crit('Çift mikrofon bağlantısı', { on: 'rel_mic_link_on' }), crit('Çift giriş animasyonu', { on: 'rel_entry_on' }, ['rel_entry_window_sec|Birlikte sayılma|saniye', 'rel_entry_cooldown_min|Yeniden oynama arası|dakika'])]),
  ]),
  section('iliski-yarisma', 'family', 'İlişki görevleri ve sıralama', 'Ortak görevler, anılar, çift sıralaması ve şüpheli çiftler.', [
    part('Ortak görevler', [crit('Ortak görevler', { on: 'rel_tasks_on' }), crit('Birlikte Vakit Geçir', { main: 'rel_task_room_min|Günlük hedef|dakika' }), crit('Sohbet Yolculuğu', { main: 'rel_task_week_room_min|Haftalık hedef|dakika' }), crit('Bizim Hikâyemiz', { main: 'rel_task_week_memories|Haftalık hedef|anı' }), crit('Kalbimizi Büyütelim', { main: 'rel_task_week_xp|Haftalık hedef|puan' })]),
    part('Anılar ve ortak söz', [crit('Anı', {}, ['rel_memory_max|En uzun|harf', 'rel_memory_day_max|Kişi başına günde|anı']), crit('Ortak söz', { main: 'rel_motto_max|En uzun|harf' })]),
    part('Çift sıralaması', [
      crit('Aktif gün', { main: 'rel_rank_w_days|Ağırlık|puan' }),
      crit('Ortak oda', { main: 'rel_rank_w_room|Ağırlık|puan' }, ['rel_rank_room_min|Haftalık hedef|dakika']),
      crit('Sohbet günü', { main: 'rel_rank_w_chat|Ağırlık|puan' }),
      crit('Ortak görev', { main: 'rel_rank_w_task|Ağırlık|puan' }, ['rel_rank_tasks|Haftalık hedef|görev']),
      crit('Etkinlik', { main: 'rel_rank_w_event|Ağırlık|puan' }, ['rel_rank_events|Haftalık hedef|etkinlik']),
      crit('Hediye', { main: 'rel_rank_w_gift|Ağırlık|puan' }, ['rel_rank_gift_coins|Haftalık tavan|jeton']),
    ]),
    part('Sıralama ödülleri', [crit('Ödüller', { on: 'rel_rank_rewards' }, ['rel_rank_award_days_week|Haftalık ödülün süresi|gün', 'rel_rank_award_days_month|Aylık ödülün süresi|gün'])]),
    part('Şüpheli çiftler', [crit('Sık ilişki değiştirme', { main: 'rel_guard_churn|30 günde|ilişki' }), crit('Hediyeden gelen puan', { main: 'rel_guard_gift_share|En az pay|%' }, ['rel_guard_gift_min_xp|Bakılması için en az|puan']), crit('Her gün sınıra ulaşma', { main: 'rel_guard_capped_days|7 günde|gün' })]),
  ]),
  section('baglar', 'family', 'Bağlar ve Koruma', 'Bağ sınırları, bağ puanı ve Koruma kuralları.', [
    part('Bağ kurma', [
      crit('Kişi başına en fazla', {}, ['bond_max_kin|Aile bağları, türü başına|bağ', 'bond_max_kanka|Kanka|bağ', 'bond_max_cift|Çift (artık kullanılmıyor)|bağ']),
      crit('İstek', { main: 'bond_pending_max|Bekleyen en fazla|istek' }, ['bond_answer_days|Cevap süresi|gün']),
      crit('Bağ bitince', { main: 'bond_cooldown_days|Bekleme|gün' }),
    ]),
    part('Bağ puanı', [
      crit('Sohbetten puan', { main: 'bond_talk_daily|Günde en çok|puan' }),
      crit('Hediyesiz gecede düşüş', { main: 'bond_drop_pct|Yüzde|%' }, ['bond_drop_flat|En az|puan']),
      crit('Hediyesiz kalan bağ', { main: 'bond_idle_end_days|Bitiş|gün' }, ['bond_idle_warn_days|Kaç gün önce uyarı|gün']),
      list('Bağ seviyeleri', ['bond_levels|Gereken puan'], 'Lv.'),
    ]),
    part('Koruma', [
      crit('Koruma puanı', { main: 'guard_coins_per_point|1 puan için|jeton' }),
      crit('Az hediyeli günde düşüş', { main: 'guard_drop_points|Gece düşen|puan' }, ['guard_day_min_points|Günde en az|puan']),
      crit('Koruma eşiği', { main: 'guard_threshold_max|En fazla|puan' }, ['guard_threshold_days|Değiştirme aralığı|gün']),
      crit('Koruma listesi', { main: 'guard_list_max|En fazla|kişi' }),
    ]),
  ]),
  // ---- Mesaj ve arama
  section('arama', 'msg', 'Mesaj, arama ve eşleşme', 'Mesaj ve arama fiyatları, ücretsiz haklar, sıcaklık seviyesi.', [
    part('Mesaj', [crit('Mesaj', { main: 'dm_price|Ücret|jeton' }), crit('Ücretli fotoğraf', { main: 'dm_photo_price|Açma ücreti|jeton' }), crit('Selam', { main: 'greet_daily_women|Kadınların günlük hakkı|selam' })]),
    part('Arama', [
      crit('Sesli arama', { main: 'call_voice_price|Dakikası|jeton' }, ['call_plain_voice_price|Hak bitince dakikası|jeton', 'heart_voice_level|Açıldığı sıcaklık seviyesi|seviye']),
      crit('Görüntülü arama', { main: 'call_video_price|Dakikası|jeton' }, ['call_plain_video_price|Hak bitince dakikası|jeton', 'heart_video_level|Açıldığı sıcaklık seviyesi|seviye']),
      crit('Ücretsiz arama', { main: 'call_free|24 saatte|arama' }, ['call_free_seconds|Süresi|saniye']),
      crit('Ücret ve kazanç', {}, ['call_charge_after_seconds|İlk dakika kesilir|. saniyede', 'call_earn_after_seconds|Kazanç için en kısa görüşme|saniye']),
    ]),
    part('Eşleşme', [crit('Ücretli eşleşme', {}, ['match_voice_price|Sesli, dakikası|jeton', 'match_video_price|Görüntülü, dakikası|jeton']), crit('Ücretsiz eşleşme', { main: 'match_free|24 saatte|eşleşme' }, ['match_free_seconds|Süresi|saniye'])]),
    part('Sıcaklık seviyesi', [crit('Mesajdan puan', { main: 'heart_msg_points|Mesaj başı|puan' }, ['heart_msg_daily|Günde en çok|puan']), crit('Puanın azalması', {}, ['heart_grace_days|Tam kaldığı süre|gün', 'heart_half_days|Yarıya inme süresi|gün'])]),
    part('Öne Çıkanlar puanı', [crit('Mesaj', { main: 'featured_msg_points|Mesaj başı|puan' }), crit('Sesli görüşme', { main: 'featured_voice_points|Dakika başı|puan' }), crit('Görüntülü görüşme', { main: 'featured_video_points|Dakika başı|puan' }), crit('Hediye', { main: 'featured_gift_coins|1 puan için|jeton' })]),
  ]),
  section('otomatik', 'msg', 'Otomatik mesaj', 'Yayıncıların otomatik mesajı, hazır cevabı ve cevap kazancı.', [
    part('Haklar', [
      crit('Kapalı bölümler', { main: 'auto_chat_off|Şu an kapalı' }),
      crit('Yayıncının otomatik mesajı', { main: 'auto_daily|Günde|mesaj' }, ['auto_gap_minutes|İki mesaj arası|dakika', 'auto_busy_pending|Bekleyen mesajı bu kadarsa durur|mesaj']),
      crit('Yayıncının hazır cevabı', { main: 'quick_daily|Günde|cevap' }),
      crit('Erkeğin ücretsiz sohbet başlangıcı', { main: 'opener_daily|Günde|mesaj' }, ['auto_active_minutes|Sohbet ediyorsa ara|dakika']),
      crit('Bir erkeğin aldığı otomatik mesaj', { main: 'auto_man_daily|Günde en çok|mesaj' }, ['auto_man_gap_minutes|İki mesaj arası|dakika', 'auto_quiet_cut|Cevap vermeyene azaltma|%']),
    ]),
    part('Kime öncelik verilir', [
      crit('Yeni kullanıcı', { main: 'auto_new_weight|Öncelik|puan' }, ['auto_new_days|Yeni sayılma|gün']),
      crit('Cevap oranı', { main: 'auto_reply_weight|Ağırlık|puan' }),
      crit('Çevrimiçi olan', { main: 'auto_online_weight|Öncelik|puan' }, ['auto_online_minutes|Çevrimiçi sayılma|dakika']),
      crit('Hızlı cevap veren yayıncı', { main: 'auto_streamer_coef|Öne geçme|%' }),
    ]),
    part('Cevap ve kazanç', [
      crit('Elmas kazanan cevap', { main: 'reply_minutes|Cevap süresi|dakika' }, ['reply_grace_seconds|Ağ gecikmesi payı|saniye', 'reply_min_chars|En az|harf']),
      crit('Anlık kazanç bildirimi', { main: 'message_notice_min|Tek mesajda en az|elmas' }),
    ]),
    part('Performans uyarısı', [crit('Uyarı', { main: 'perf_warn_rate|Cevap oranı altındaysa|%' }, ['perf_warn_min|En az gelen|mesaj', 'perf_warn_days|Bakılan süre|gün', 'perf_warn_gap_days|İki uyarı arası|gün'])]),
    part('Hazır metinler', [
      crit('Yayıncının kendi şablonu', {}, ['template_min_chars|En az|harf', 'template_max_chars|En çok|harf']),
      list('Varsayılan otomatik mesajlar', ['auto_templates_default|Mesaj']),
      list('Erkeklerin sohbet başlangıçları', ['auto_opener_pool|Mesaj']),
      list('Hazır cevaplar', ['auto_quick_pool|Cevap']),
    ]),
  ]),
  section('sistem-mesaj', 'msg', 'Sistem bildirimleri', 'SimilarClub Sistem’in göndermeyeceği bildirimler.', [part('', [crit('Kapalı bildirimler', { main: 'system_notices_off|Şu an kapalı' })])]),
  // ---- Hediye ve mağaza
  section('gizli', 'gift', 'Gizli hediye ve ürünler', 'Uygulamada gösterilmeyen hediyeler ve mağaza ürünleri.', [part('', [crit('Gizli hediyeler', { main: 'gifts_hidden|Şu an gizli' }), crit('Mağazada gizli ürünler', { main: 'shop_hidden|Şu an gizli' })])]),
  section('takvim', 'gift', 'Takvim açık / kapalı', 'Açıkken burç sezonları ve özel günler tarihlerinde kendiliğinden çalışır.', [part('', [crit('Takvim ve Özel Günler', { on: 'calendar_on' })])]),
  section('carsi', 'gift', 'Çarşı süre paketleri', 'Ürünlerin 7 ve 15 günlük fiyatı.', [part('', [crit('Otomatik süre paketleri', { on: 'shop_auto_plans_on' }, ['shop_plan7_pct|7 günlük, 30 günlük fiyatın|%', 'shop_plan15_pct|15 günlük, 30 günlük fiyatın|%'])])]),
  section('global', 'gift', 'Global hediye', 'Bütün odalara duyurulan hediyeler.', [part('', [crit('Global hediye', { main: 'global_gift_min_price|En düşük fiyat|jeton' }, ['global_gift_gap_seconds|İki duyuru arası|saniye', 'global_gift_fx_on|Animasyon bütün odalarda'])])]),
  section('ucretsiz', 'gift', 'Ücretsiz hediye', 'Fiyatı 0 olan hediyelerin günlük sınırı.', [part('', [crit('Ücretsiz hediye', { main: 'free_gift_daily|Kişi başı günde en çok|adet' })])]),
  // Şanslı hediye (the app's lucky-live-rules.mjs): the whole feature on or off; its packages are on web/pages/app-lucky.js.
  section('sansli', 'gift', 'Şanslı hediye açık/kapalı', 'Şanslı hediyelerin uygulamada görünmesi, gönderilmesi ve kimin gönderebileceği.', [part('', [crit('Şanslı hediye', { on: 'lucky_gifts_on' }, ['lucky_min_wealth|Göndermek için en az Cömertlik|Lv'])])]),
  section('canta', 'gift', 'Çantam', 'Görevle çantaya giren hediye.', [part('', [crit('Günlük görüntülü arama görevi', { main: 'backpack_call_task|Çantaya|Kalp' })])]),
  // ---- Seviye ve VIP
  section('vip', 'level', 'VIP koruma dönemi', 'Seviyesini yükseltemeyen VIP üyeye satılan ek süre.', [part('', [crit('Koruma dönemi', { main: 'vip_extend_price|Fiyat|jeton' }, ['vip_extend_days|Süre|gün', 'vip_extend_offer_days|Teklif, bitmeden önce|gün'])])]),
  // ---- Duyuru ve afiş
  section('duyuru', 'news', 'Uygulama duyurusu', 'Uygulamanın üstünde görünen kısa yazı.', [part('', [crit('Duyuru', { main: 'notice|Yazı' })])]),
  // ---- Ajans ve yayıncı
  section('yayinci-bonusu', 'agency', 'Bonus baremleri', 'Yayıncıya haftalık kazancına göre verilen ek elmas.', [part('', [crit('Baremler', { main: 'host_weekly_bonus|' })])]),
  // ---- Jeton ve ödemeler
  section('kurlar', 'coin', 'Jeton değeri ve kurlar', 'Jetonun, elmasın ve doların karşılığı.', [
    part('Jeton', [crit('Jeton değeri', { main: 'coin_value_tl|1.000 jeton|TL' }), crit('Jeton Noktası toptan fiyatı', { main: 'jeton_wholesale_tl|1.000 jeton|TL' })]),
    part('Elmas', [crit('Elmas değeri', { main: 'diamonds_per_usd|1 USD|elmas' }), crit('Çevirme kuru', { main: 'exchange_usd_try|1 USD|TL' }), crit('Ödeme kuru', { main: 'payout_usd_try|1 USD|TL' })]),
  ]),
  section('paketler', 'coin', 'Jeton paketleri ve kampanya', 'Satılan jeton paketleri, ek jeton ve kampanya.', [part('', [crit('Jeton paketleri', { main: 'pack_setup|' }, ['packs_hidden|Gizli paketler']), crit('Kampanya', { main: 'campaign|Şu an' })])]),
  section('cekim', 'coin', 'Para çekme sınırları', 'Çekilebilecek en çok elmas ve ödemede iki kişili onay.', [part('', [crit('Tek talep', { main: 'withdraw_max_diamonds|En çok|elmas' }), crit('Bir hafta', { main: 'withdraw_weekly_diamonds|En çok|elmas' }), crit('İki kişili onay', { on: 'withdraw_two_person' })])]),
  // ---- Sistem
  section('acil', 'sys', 'Acil durum ve sürüm', 'Özellik kapatma, zorunlu güncelleme, SMS, yönetim sitesi ve test hesapları.', [
    part('', [crit('Kapalı özellikler', { main: 'features_off|Şu an kapalı' }), crit('Zorunlu sürüm', { main: 'min_version|En düşük sürüm' }), crit('SMS kodu', { main: 'otp_global_per_hour|Saatte en çok|SMS' }), crit('Yönetim sitesi', { main: 'admin_site|Adres' })]),
    part('Test', [crit('Test hesapları', { main: 'test_ids|Uygulama ID’leri' })]),
  ]),
];

/** Every setting key a criterion shows, in its order. */
export function keysOf(c) {
  const head = [c.on, c.main?.key].filter(Boolean);
  if (c.kind === 'grid') return [...head, ...c.rows.flatMap((r) => r.keys)];
  if (c.kind === 'list') return c.columns.map((x) => x.key);
  return [...head, ...c.rows.map((r) => r.key)];
}
export const keysOfSection = (s) => s.parts.flatMap((p) => p.criteria.flatMap(keysOf));
/** Setting key → where it is: { section, part, crit, label, unit }. */
export const PLACE = new Map(
  SECTIONS.flatMap((section) =>
    section.parts.flatMap((part) =>
      part.criteria.flatMap((c) =>
        keysOf(c).map((key) => {
          if (c.kind === 'grid') {
            const r = c.rows.find((x) => x.keys.includes(key));
            const col = r ? c.columns[r.keys.indexOf(key)] : null;
            return [key, { section, part, crit: c, label: r ? `${r.label}${c.columns.length > 1 ? ` · ${col.label}` : ''}` : c.name, unit: col?.unit ?? '' }];
          }
          const x = c.kind === 'list' ? c.columns.find((y) => y.key === key) : (c.main?.key === key ? c.main : c.rows.find((y) => y.key === key));
          return [key, { section, part, crit: c, label: x ? x.label : 'Açık / kapalı', unit: x?.unit ?? '' }];
        }),
      ),
    ),
  ),
);
export const sectionOf = (key) => SECTIONS.find((s) => s.key === key) ?? null;
export const sectionsOfTopic = (topic) => SECTIONS.filter((s) => s.topic === topic);
/** Settings the app has and the tree doesn't place yet: Sistem › Bütün ayarlar shows them as "Yerleştirilecek". */
export const unplaced = (settings) => settings.filter((s) => !PLACE.has(s.key));

/**
 * The old Canlı ayarlar pages (#/app-settings-…, links and bookmarks keep working) → the sections that took their
 * settings, in order; '' is the whole list.
 */
export const OLD_PAGES = {
  para: ['kurlar', 'cekim', 'yayinci-bonusu', 'kimlik', 'vip'],
  magaza: ['paketler', 'gizli', 'carsi', 'yeni-uye', 'canta', 'profil'],
  gorusme: ['arama', 'sistem-mesaj'],
  otomatik: ['otomatik'],
  odalar: ['odalar', 'oda-seviye', 'etkinlik'],
  siralama: ['siralama'],
  aile: ['aile', 'aile-yetki', 'aile-asistan', 'aile-guvenlik'],
  'aile-gelisim': ['aile-gelisim', 'aile-gorev', 'aile-rekabet', 'aile-eko'],
  baglar: ['baglar'],
  iliski: ['iliski', 'iliski-yarisma'],
  oyun: ['api-oyun', 'global'],
  profil: ['rozetler', 'profil'],
  sistem: ['acil', 'duyuru'],
  diger: ['dans', 'destek'],
};

// ---- Lists held in one setting --------------------------------------------------------------------------
/** Lines (one per line) or values between commas. */
const byLines = (v) => String(v).includes('\n');
export const itemsOf = (v) => String(v ?? '').split(byLines(v ?? '') ? '\n' : ',').map((x) => x.trim()).filter((x) => x !== '');
/** The list back as the app keeps it. */
export const joined = (items, was) => items.map((x) => x.trim()).filter(Boolean).join(byLines(was ?? '') ? '\n' : ', ');
export const isSwitch = (s) => s?.type === 'int' && s.bounds?.min === 0 && s.bounds?.max === 1;
