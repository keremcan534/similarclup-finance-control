// The role editor's permissions as the panel's own menu shows them (web/topics.js): a main category for each menu
// topic, a subcategory for each of its groups, so a permission sits where its page is. tests/yetki-agaci.test.ts
// checks every permission (server/context.ts) is placed here exactly once.
const sub = (name, keys) => ({ name, keys });
const main = (icon, name, subs) => ({ icon, name, subs });

export const PERM_TREE = [
  main('🏠', 'Ana sayfa', [sub('Özet ve uyarılar', ['dashboard.view', 'alerts.view', 'alerts.manage'])]),
  main('👥', 'Kullanıcılar', [sub('Hesaplar', ['app.users', 'app.economy']), sub('Doğrulama', ['app.verify'])]),
  main('🛟', 'Şikâyet ve destek', [sub('Şikâyet ve ceza', ['app.complaints', 'app.sanctions', 'app.sanctions_full']), sub('Destek', ['app.support'])]),
  main('🎙️', 'Odalar ve oyunlar', [sub('Odalar', ['app.rocket']), sub('Etkinlikler', ['app.events']), sub('Dans Pisti', ['app.dance']), sub('API oyunları', ['app.games'])]),
  main('🎁', 'Hediye ve mağaza', [
    sub('Hediyeler', ['app.gifts_view', 'app.gifts']),
    sub('Emojiler', ['app.emojis']),
    sub('Mağaza', ['app.shop_view', 'app.shop_price', 'app.shop_publish', 'app.shop', 'app.refunds']),
    sub('Sezonluk', ['app.calendar']),
    sub('Şanslı hediye', ['app.lucky']),
  ]),
  main('⭐', 'Seviye ve VIP', [sub('Seviye ve rütbe', ['app.levels', 'app.ranks'])]),
  main('📣', 'Duyuru ve afiş', [sub('Duyuru', ['app.notices'])]),
  main('🏢', 'Ajans ve yayıncı', [
    sub('Ajanslar', ['app.agencies', 'app.agency_leaves', 'app.agency_leaves_manage', 'app.agency_staff', 'app.agency_roles']),
    sub('Ajans ödemeleri', ['app.payouts', 'app.agency_ledger']),
    sub('Yayıncı bonusu', ['app.host_bonus']),
    sub('Hakediş ve komisyon', ['parties.view', 'parties.edit', 'rules.view', 'rules.edit', 'rules.activate', 'statements.view', 'statements.calculate', 'statements.approve', 'payouts.record']),
  ]),
  main('🪙', 'Jeton ve ödemeler', [
    sub('Para çıkışı', ['app.withdrawals', 'channels.edit']),
    sub('Jeton satışı', ['app.jeton', 'app.jeton_load']),
    sub('Coins Bank (web mağaza)', ['app.store', 'app.store_manage', 'app.store_money']),
  ]),
  main('📒', 'Muhasebe', [
    sub('Raporlar', ['reports.view', 'reports.export', 'simulation.use']),
    sub('Kayıtlar', ['ledger.view', 'ledger.write', 'periods.close']),
    sub('Giderler ve maliyetler', ['expenses.view', 'expenses.edit', 'costs.view', 'costs.edit', 'catalog.edit']),
  ]),
  main('⚙️', 'Sistem', [
    sub('Panel', ['users.manage', 'audit.view', 'integrations.manage', 'settings.edit']),
    sub('Uygulama ayarları', ['app.settings']),
    sub('Sunucu', ['app.reports']),
  ]),
];

/** A permission's text without the "Uygulama: " / "Uygulama › Mağaza: " lead: its category already says where. */
export const permText = (label) => String(label).replace(/^Uygulama(?: › [^:]+)?: /, '');

/** Whether a label says it is critical ("kritik"). */
export const isCritical = (label) => /\bkritik\b/i.test(String(label));
