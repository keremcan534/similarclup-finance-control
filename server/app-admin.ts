// Uygulama: this panel acting on the Similar Club app's own admin API (cix server/api/panel.mjs), so the team runs
// the app from here (Hediyeler, …) with this panel's users and roles. The browser only ever talks to this server:
// it calls the app's API on the same machine with FC_APP_API_KEY, which never leaves the server, and names the
// panel user in X-Panel-User, so the app records who did it. Each page's routes are in APP_ROUTES with the
// permission they need here; the app keeps its own list of what the panel may call, so both must allow a route.
// Files (a gift's icon, video, SVGA) are streamed from the browser through here to the app's storage; stored files
// are read back through here too (the page's CSP allows only this origin).
//
//   FC_APP_API_URL   the app's API on this machine (http://127.0.0.1:7890); empty: the Uygulama pages are off
//   FC_APP_API_KEY   the app's PANEL_API_KEY
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { audit, can, need, type Ctx, type Permission } from './context.ts';
import { HttpError, bad, forbidden, type Router } from './lib/http.ts';
import { lastSync, syncFromApp } from './app-sync.ts';

export type AppLink = { url: string; key: string } | null;

/** The link from the environment; null (pages off) unless both are set. */
export function appLink(env: NodeJS.ProcessEnv = process.env): AppLink {
  const url = String(env.FC_APP_API_URL ?? '').trim().replace(/\/+$/, '');
  const key = String(env.FC_APP_API_KEY ?? '').trim();
  return /^https?:\/\/[^\s/]+$/.test(url) && key.length >= 32 ? { url, key } : null;
}

/**
 * [method, the app's path, the permission it needs here (or a list: any one of them)]. Served here at
 * /api/app/<the rest after /api/admin/>.
 */
/** Who may look at Mağaza (its items, their pictures and videos): the full permission or any of its parts. */
/** Hediyeler page: seeing it (list, play, preview); changing it is app.gifts alone. */
export const GIFT_SEE: Permission[] = ['app.gifts', 'app.gifts_view'];
export const SHOP_SEE: Permission[] = ['app.shop', 'app.shop_view', 'app.shop_price', 'app.shop_publish'];
/** What a part of the shop's permission may change in an item (owners, 7 Dec 2026); `id` always goes. */
export const SHOP_FIELDS: Partial<Record<Permission, string[]>> = {
  'app.shop_price': ['price', 'days', 'minVip', 'minLevel'],
  'app.shop_publish': ['enabled', 'soon', 'sale'],
};
const SHOP_FIELD_TR: Record<string, string> = { name: 'ad', price: 'fiyat', days: 'süre', minVip: 'VIP', minLevel: 'oda seviyesi', enabled: 'satışta', sale: 'satışta', soon: 'Yakında', plans: 'süre seçenekleri', art: 'resim', motion: 'hareketli resim', look: 'görünüm', plate: 'isim plakası', video: 'video', icon: 'ikon' };
/** A change to a shop item by someone with only part of the shop's permission: only that part's fields. */
export function shopFieldsAllowed(ctx: Ctx, body: unknown) {
  if (can(ctx, 'app.shop')) return;
  const ok = new Set(['id']);
  for (const [perm, fields] of Object.entries(SHOP_FIELDS)) if (can(ctx, perm)) for (const f of fields!) ok.add(f);
  const extra = Object.keys(body && typeof body === 'object' ? body : {}).filter((k) => !ok.has(k));
  if (extra.length) throw forbidden(`Bu değişiklik için yetkiniz yok: ${extra.map((k) => SHOP_FIELD_TR[k] ?? k).join(', ')}`);
}
const SHOP_UPDATES = new Set(['/api/admin/shop/update', '/api/admin/room-bgs/update']);

/** Who may look at Coins Bank (web mağaza): any of its permissions. */
export const STORE_SEE: Permission[] = ['app.store', 'app.store_manage', 'app.store_money'];
/**
 * Coins Bank (web mağaza), the app's web-store-admin.mjs: [method, path, permission]. The app checks the same
 * permissions again from X-Panel-User perms, a fresh step-up for every change (stepUpAt), the super admin for anything
 * that lets more money in, and two different people for every money action.
 */
export const STORE_ROUTES: [string, string, Permission | Permission[]][] = [
  ['GET', '/api/admin/store/summary', STORE_SEE],
  ['GET', '/api/admin/store/orders', STORE_SEE],
  ['GET', '/api/admin/store/order', STORE_SEE],
  // Every sale with names: a step-up in the app too.
  ['GET', '/api/admin/store/orders-csv', STORE_SEE],
  ['GET', '/api/admin/store/user', STORE_SEE],
  ['GET', '/api/admin/store/packages', STORE_SEE],
  ['POST', '/api/admin/store/packages', 'app.store_manage'],
  ['GET', '/api/admin/store/settings', STORE_SEE],
  ['POST', '/api/admin/store/settings', 'app.store_manage'],
  ['GET', '/api/admin/store/settings-history', STORE_SEE],
  // Acil durdurma: anyone who sees the store pulls it at once; only the super admin lifts it (the app checks).
  ['POST', '/api/admin/store/emergency', STORE_SEE],
  ['GET', '/api/admin/store/providers', STORE_SEE],
  ['GET', '/api/admin/store/actions', STORE_SEE],
  ['POST', '/api/admin/store/actions/request', 'app.store_money'],
  ['POST', '/api/admin/store/actions/decide', 'app.store_money'],
  ['POST', '/api/admin/store/actions/withdraw', 'app.store_money'],
  ['GET', '/api/admin/store/reviews', STORE_SEE],
  ['POST', '/api/admin/store/reviews/resolve', 'app.store_money'],
  ['POST', '/api/admin/store/reconcile', 'app.store_money'],
  ['GET', '/api/admin/store/webhooks', STORE_SEE],
  ['GET', '/api/admin/store/audit', STORE_SEE],
  ['GET', '/api/admin/store/links', STORE_SEE],
];

export const APP_ROUTES: [string, string, Permission | Permission[]][] = [
  // Hediyeler: the admins' own and the app's own (?builtin=1 lists them, reset takes one back to the app's values).
  ['GET', '/api/admin/gifts', GIFT_SEE],
  ['POST', '/api/admin/gifts', 'app.gifts'],
  ['POST', '/api/admin/gifts/update', 'app.gifts'],
  ['POST', '/api/admin/gifts/reset', 'app.gifts'],
  ['POST', '/api/admin/gifts/delete', 'app.gifts'],
  ['POST', '/api/admin/gifts/order', 'app.gifts'],
  // İz türleri (the app's mark-kinds.mjs, Muzip hediyeler): the kinds of profile mark a gift leaves or cleans, each with
  // its name, overlay picture (upload markart, checked by the app when saved), minutes, what the same kind again does,
  // on/off; deleting one no gift uses. Hediyeler's own: a gift's rule names one of these.
  ['GET', '/api/admin/mark-kinds', GIFT_SEE],
  ['POST', '/api/admin/mark-kinds', 'app.gifts'],
  ['POST', '/api/admin/mark-kinds/update', 'app.gifts'],
  ['POST', '/api/admin/mark-kinds/delete', 'app.gifts'],
  // Bağ işaretleri (the app's bond-looks.mjs): each bond kind's mark, level by level (its pictures uploaded as
  // shopframe, an SVGA as giftsource and turned into both by POST /api/app/bond-looks/svga below).
  ['GET', '/api/admin/bond-looks', GIFT_SEE],
  ['POST', '/api/admin/bond-looks/save', 'app.gifts'],
  ['POST', '/api/admin/bond-looks/clear', 'app.gifts'],
  // Emojiler: the emoji panel's packs and stickers, the app's and the admins' own
  ['GET', '/api/admin/emoji', 'app.emojis'],
  ['POST', '/api/admin/emoji/packs', 'app.emojis'],
  ['POST', '/api/admin/emoji/packs/update', 'app.emojis'],
  ['POST', '/api/admin/emoji/packs/reset', 'app.emojis'],
  ['POST', '/api/admin/emoji/packs/delete', 'app.emojis'],
  ['POST', '/api/admin/emoji/packs/order', 'app.emojis'],
  ['POST', '/api/admin/emoji/stickers', 'app.emojis'],
  ['POST', '/api/admin/emoji/stickers/update', 'app.emojis'],
  ['POST', '/api/admin/emoji/stickers/reset', 'app.emojis'],
  ['POST', '/api/admin/emoji/stickers/delete', 'app.emojis'],
  ['POST', '/api/admin/emoji/stickers/order', 'app.emojis'],
  // Mağaza (the app's shop-items.mjs): frames and entry effects, the app's own and the team's (uploads shopframe, and
  // giftvideo / giftsource for an entry effect's video, as a gift's).
  // Looking at it: any of the shop's permissions; prices and putting on sale: their own (the fields: SHOP_FIELDS).
  ['GET', '/api/admin/shop', SHOP_SEE],
  ['POST', '/api/admin/shop', 'app.shop'],
  ['POST', '/api/admin/shop/update', ['app.shop', 'app.shop_price', 'app.shop_publish']],
  ['POST', '/api/admin/shop/reset', 'app.shop'],
  ['POST', '/api/admin/shop/delete', 'app.shop'],
  ['POST', '/api/admin/shop/order', ['app.shop', 'app.shop_publish']],
  // Düzenle › Bölüm: a frame to Ses halkası (the app's shop-items.mjs moveToWave).
  ['POST', '/api/admin/shop/move', 'app.shop'],
  // Mağaza › Oda arka planı (the app's room-bgs.mjs): the rooms' backgrounds, the app's own and the team's (upload
  // roombgart). Deleting a paid one refunds its holders' unused part (the app works it out and audits it).
  ['GET', '/api/admin/room-bgs', SHOP_SEE],
  ['POST', '/api/admin/room-bgs', 'app.shop'],
  ['POST', '/api/admin/room-bgs/update', ['app.shop', 'app.shop_price', 'app.shop_publish']],
  ['POST', '/api/admin/room-bgs/reset', 'app.shop'],
  ['POST', '/api/admin/room-bgs/delete', 'app.shop'],
  ['POST', '/api/admin/room-bgs/order', ['app.shop', 'app.shop_publish']],
  // Seviyeler ve VIP (the app's levels-admin.mjs): every system's settings, the change preview, saving (a drop asks
  // for a confirm first), back to today's values, the level drops.
  // Oda roketi (the app's room-rocket.mjs): on / off, the levels' goals and prizes, the last launches.
  // API oyunları (the app's game-providers.mjs): providers (a new one's secret answered once; TingU's typed in, kept out
  // of the audit log), their games, on/off, a new secret, the report. Not in any role by default: the super admin gives it.
  ['GET', '/api/admin/games', 'app.games'],
  ['POST', '/api/admin/games/provider', 'app.games'],
  ['POST', '/api/admin/games/provider/secret', 'app.games'],
  ['POST', '/api/admin/games/game', 'app.games'],
  ['GET', '/api/admin/games/report', 'app.games'],
  // Şanslı hediyeler (the app's lucky.mjs, back on 11 Dec 2026): the packages (a new one too: up to 20, each with its
  // odds), the daily limit, the recipient's share; each package's own icon and video (the app's lucky-art.mjs; uploads
  // and a link as a gift's: gifticon, giftvideo, giftsource, POST /api/app/lucky/fetch below). The feature's on/off is
  // a Canlı ayar (lucky_gifts_on, app.settings).
  ['GET', '/api/admin/lucky', 'app.lucky'],
  ['POST', '/api/admin/lucky/config', 'app.lucky'],
  ['POST', '/api/admin/lucky/art', 'app.lucky'],
  ['POST', '/api/admin/lucky/art/remove', 'app.lucky'],
  ['GET', '/api/admin/rocket', 'app.rocket'],
  ['POST', '/api/admin/rocket/config', 'app.rocket'],
  ['POST', '/api/admin/rocket/video', 'app.rocket'],
  // Dans Pisti (the app's dance.mjs, cix docs/DANS_PISTI.md): the ready-made songs a room's dance floor opens with; one
  // added or changed (upload dancemusic; one that came with the server: its name, artist and switch only), one removed.
  ['GET', '/api/admin/dance', 'app.dance'],
  ['POST', '/api/admin/dance/track', 'app.dance'],
  ['POST', '/api/admin/dance/track/remove', 'app.dance'],
  ['GET', '/api/admin/levels', 'app.levels'],
  ['POST', '/api/admin/levels/preview', 'app.levels'],
  ['POST', '/api/admin/levels/save', 'app.levels'],
  ['POST', '/api/admin/levels/reset', 'app.levels'],
  ['GET', '/api/admin/levels/drops', 'app.levels'],
  // Rütbe ayrıcalıkları (the app's rank-privileges-admin.mjs): the matrix (each tier's rights, quotas and settings),
  // its versions, one person's Rütbe with their usage, a suspension of their Rütbe rights.
  ['GET', '/api/admin/ranks/privileges', 'app.ranks'],
  ['POST', '/api/admin/ranks/privileges/save', 'app.ranks'],
  ['POST', '/api/admin/ranks/privileges/reset', 'app.ranks'],
  ['GET', '/api/admin/ranks/privileges/versions', 'app.ranks'],
  ['GET', '/api/admin/ranks/user', 'app.ranks'],
  ['POST', '/api/admin/ranks/suspend', 'app.ranks'],
  ['POST', '/api/admin/ranks/unsuspend', 'app.ranks'],
  // A room's Rütbe karşılama mesajı taken down (moderation), with why.
  ['POST', '/api/admin/ranks/welcome/remove', 'app.ranks'],
  // Kademe eşyaları: the Mağaza frame, mic effect and entry effect each Rütbe tier wears.
  ['GET', '/api/admin/ranks/items', 'app.ranks'],
  ['POST', '/api/admin/ranks/items/save', 'app.ranks'],
  // Seviye ödülleri (the app's level-rewards.mjs): an item that goes into the bag of whoever reaches a VIP, Cömertlik
  // or Yankı level; adding one, taking one off (given items stay where they are).
  ['GET', '/api/admin/level-rewards', 'app.levels'],
  ['POST', '/api/admin/level-rewards', 'app.levels'],
  ['POST', '/api/admin/level-rewards/delete', 'app.levels'],
  // A rule changed (level, item, days): who already got it keeps it; who reaches the level after gets the new one.
  ['POST', '/api/admin/level-rewards/update', 'app.levels'],
  // Görev ödülleri (the app's task-rewards.mjs): an item that goes into the bag of whoever takes a task's reward.
  ['GET', '/api/admin/task-rewards', 'app.levels'],
  ['POST', '/api/admin/task-rewards', 'app.levels'],
  ['POST', '/api/admin/task-rewards/delete', 'app.levels'],
  // Para çekme: Ödemeye başla (locks the request before the bank transfer: the person can't cancel it any more),
  // then Ödendi or Reddet.
  ['GET', '/api/admin/withdrawals', 'app.withdrawals'],
  ['POST', '/api/admin/withdrawals/start', 'app.withdrawals'],
  ['POST', '/api/admin/withdrawals/decide', 'app.withdrawals'],
  // Para çekme's cards: counts, diamonds, USD and TL by status for a period (Turkey days), real and play money apart.
  ['GET', '/api/admin/withdrawals/summary', 'app.withdrawals'],
  // Yayıncı haftalık bonusu (the app's host-bonus.mjs): the weeks and their bonuses, a skipped week paid, a bonus taken back.
  ['GET', '/api/admin/host-bonus', 'app.host_bonus'],
  ['POST', '/api/admin/host-bonus/pay', 'app.host_bonus'],
  ['POST', '/api/admin/host-bonus/reverse', 'app.host_bonus'],
  // Ajans ödemeleri and the payout policy
  ['GET', '/api/admin/agency/payouts', 'app.payouts'],
  ['POST', '/api/admin/agency/payouts/decide', 'app.payouts'],
  // The agency network's rules: the payout policy for Ajans ödemeleri, the tiers and rates for Ajans merkezi.
  ['GET', '/api/admin/agency/settings', ['app.payouts', 'app.agencies', 'app.agency_ledger']],
  // İadeler and the wallet audit
  ['GET', '/api/admin/purchases', 'app.refunds'],
  ['POST', '/api/admin/purchases/refund', 'app.refunds'],
  ['POST', '/api/admin/purchases/voided-sync', 'app.refunds'],
  // The refund notice on top of every page (app.js) reaches every manager, not only those who make refunds (owners, 11 Dec 2026).
  ['GET', '/api/admin/purchases/refunds', ['app.refunds', 'app.reports', 'dashboard.view']],
  ['POST', '/api/admin/purchases/refund-contact', 'app.refunds'],
  ['GET', '/api/admin/wallet/audit', 'app.refunds'],
  // Canlı ayarlar
  ['GET', '/api/admin/live-settings', 'app.settings'],
  ['POST', '/api/admin/live-settings', 'app.settings'],
  ['GET', '/api/admin/live-settings/history', 'app.settings'],
  ['POST', '/api/admin/live-settings/rollback', 'app.settings'],
  // Reports and the app server's state
  ['GET', '/api/admin/alerts', 'app.reports'],
  ['GET', '/api/admin/finance-sync', 'app.reports'],
  ['GET', '/api/admin/money-check', 'app.reports'],
  // Sunucu kapasitesi: the app's machine measured on it (its server-load.mjs), for the capacity calculator.
  ['GET', '/api/admin/capacity', 'costs.view'],
  // Kullanıcılar: search, ban (and lifting it), room level, deleting, an invite's coins back
  ['GET', '/api/admin/verify', 'app.verify'],
  ['GET', '/api/admin/verify/photos', 'app.verify'],
  ['POST', '/api/admin/verify/decide', 'app.verify'],
  ['POST', '/api/admin/verify/reset', 'app.verify'],
  ['GET', '/api/admin/users', 'app.users'],
  // Doğum günleri (the app's birthday.mjs): who was celebrated on a day; the switch and message are live settings.
  ['GET', '/api/admin/birthdays', 'app.users'],
  // An account by the ID on the person's profile in the app (their own number): every page's account fields
  ['GET', '/api/admin/lookup', ['app.users', 'app.refunds', 'app.notices', 'app.agencies', 'app.agency_ledger', 'app.agency_staff', 'app.sanctions', 'app.sanctions_full', 'app.economy', 'app.jeton', 'app.jeton_load', 'app.ranks']],
  ['POST', '/api/admin/users/delete', 'app.users'],
  ['POST', '/api/admin/users/room-level', 'app.users'],
  // Profil izleri (the app's profile-marks.mjs): a person's marks (who left each, until when, how it came off), and
  // taking the ones showing off (all or one kind) with a reason. Kullanıcılar, and a reported person in Şikâyetler.
  ['GET', '/api/admin/marks', 'app.users'],
  ['POST', '/api/admin/marks/clear', 'app.users'],
  // Ses tanıtımı (the app's voice-intro.mjs): a person's profile voice clip (to listen to), and taking an offensive one
  // off with a reason. Kullanıcılar, and a reported person in Şikâyetler.
  ['GET', '/api/admin/voice', 'app.users'],
  ['POST', '/api/admin/voice/clear', 'app.users'],
  // Özel albüm (the app's private-album.mjs): a streamer's paid photos (taken-down ones too, with who opened it and
  // for how much), and taking an offensive one down with a reason. Kullanıcılar, and a reported person in Şikâyetler.
  ['GET', '/api/admin/private-album', 'app.users'],
  ['POST', '/api/admin/private-album/remove', 'app.users'],
  ['POST', '/api/admin/ban', 'app.users'],
  ['POST', '/api/admin/referrals/revoke', 'app.users'],
  // Şikâyetler and a reported room's pictures
  ['GET', '/api/admin/reports', 'app.complaints'],
  ['POST', '/api/admin/reports/handle', 'app.complaints'],
  ['GET', '/api/admin/rooms/background', 'app.complaints'],
  ['POST', '/api/admin/rooms/background/remove', 'app.complaints'],
  ['POST', '/api/admin/rooms/cover/remove', 'app.complaints'],
  // Destek, and what its AI (the app's support-ai.mjs) spent of its limits and did
  ['GET', '/api/admin/support', 'app.support'],
  ['GET', '/api/admin/support/ai', 'app.support'],
  ['GET', '/api/admin/support/ticket', 'app.support'],
  ['POST', '/api/admin/support/reply', 'app.support'],
  ['POST', '/api/admin/support/status', 'app.support'],
  // Duyurular
  ['GET', '/api/admin/team', 'app.notices'],
  ['POST', '/api/admin/team', 'app.notices'],
  ['POST', '/api/admin/team/remove', 'app.notices'],
  // Aileler (the app's families.mjs and family-admin.mjs, Aile Faz 1) and an agency's own room (agency-admin.mjs, 25 Nov
  // 2026): the list (search, status, the ones with a problem), the overview, a family's members and history, naming its
  // leader, the minute's count now, a family founded by staff. Its status (restricted, suspended) and rewriting or
  // clearing what it wrote (its cover off) are moderation: Şikâyetler's staff.
  ['GET', '/api/admin/families', 'app.users'],
  ['GET', '/api/admin/families/overview', 'app.users'],
  ['GET', '/api/admin/families/detail', 'app.users'],
  ['POST', '/api/admin/families/create', ['app.users', 'app.agencies']], // Aileler › Aile oluştur, and Ajanslar › Aile oluştur
  ['POST', '/api/admin/families/leader', 'app.users'],
  ['POST', '/api/admin/families/recount', 'app.users'],
  ['POST', '/api/admin/families/status', 'app.complaints'],
  ['POST', '/api/admin/families/edit', 'app.complaints'],
  // A family's chat (Aile Faz 2) is moderation too: read with its deleted lines (who wrote and who deleted them), and a
  // line deleted with a reason (the app's audit log keeps the words).
  ['GET', '/api/admin/families/chat', 'app.complaints'],
  ['POST', '/api/admin/families/chat/delete', 'app.complaints'],
  // A family's points and Görev merkezi's tasks (the app's family-score.mjs, Aile Faz 3) are the family programme's own
  // running, not moderation: the page's staff, as naming a leader or founding a family (and Kullanıcılar' room level).
  // The score movements (newest first), a correction with a reason, a movement taken back with a reason; the task
  // definitions, a task added or changed (switched on or off too).
  ['GET', '/api/admin/families/score', 'app.users'],
  ['POST', '/api/admin/families/score', 'app.users'],
  ['POST', '/api/admin/families/score/reverse', 'app.users'],
  ['GET', '/api/admin/families/tasks', 'app.users'],
  ['POST', '/api/admin/families/tasks', 'app.users'],
  // Aile Mücadelesi (the app's family-compete.mjs, Aile Faz 4) is the family programme's running too, as its points:
  // the challenges (disputed first, then newest), a finished or disputed one's result kept or voided (void takes back
  // its experience, prestige and the winner's badge), a challenge stopped before it ends (no rewards), each with a reason.
  ['GET', '/api/admin/families/challenges', 'app.users'],
  ['POST', '/api/admin/families/challenges/resolve', 'app.users'],
  ['POST', '/api/admin/families/challenges/cancel', 'app.users'],
  // The collection and Birlik Anıtı (the app's family-eco.mjs, Aile Faz 5) are the family programme's running too: the
  // pieces (the family's and the members'; added, changed, switched on or off), a piece given to a family or taken back
  // with a reason (taken off too where it is worn), a family's Anıt months and the pieces it holds.
  ['GET', '/api/admin/families/items', 'app.users'],
  ['POST', '/api/admin/families/items', 'app.users'],
  ['POST', '/api/admin/families/items/grant', 'app.users'],
  ['POST', '/api/admin/families/items/revoke', 'app.users'],
  // A piece deleted: taken back from every family and member that has it (taken off where it is worn).
  ['POST', '/api/admin/families/items/delete', 'app.users'],
  ['GET', '/api/admin/families/monument', 'app.users'],
  // Aile güvenliği (the app's family-guard.mjs, Aile Faz 6) is the family programme's running too, as its points: the
  // hourly scan's flags (one device, family hopping, a gift ring, task rewards in several families) with the person's
  // appeal, a decision on one with a reason (hold their points in that family, release them, take back their recent
  // points, clear it), the scan run now.
  ['GET', '/api/admin/families/suspicions', 'app.users'],
  ['POST', '/api/admin/families/suspicions/decide', 'app.users'],
  ['POST', '/api/admin/families/suspicions/scan', 'app.users'],
  ['POST', '/api/admin/agency/room', 'app.agencies'],
  // Oda oluştur (5 Dec 2026): staff open a room for the agency and link it at once (no Cömertlik level asked).
  ['POST', '/api/admin/agency/room/create', 'app.agencies'],
  // Asistan itirazları (the app's agency-assistants.mjs, 25 Nov 2026): disputes over removing an assistant.
  ['GET', '/api/admin/agency/assistant-removals', 'app.agencies'],
  ['POST', '/api/admin/agency/assistant-removals/resolve', 'app.agencies'],
  // Takvim ve Özel Günler (the app's calendar.mjs): burç seasons and special days, their yearly dates and linked items.
  ['GET', '/api/admin/calendar', 'app.calendar'],
  ['POST', '/api/admin/calendar', 'app.calendar'],
  ['POST', '/api/admin/calendar/status', 'app.calendar'],
  ['POST', '/api/admin/calendar/items', 'app.calendar'],
  ['POST', '/api/admin/calendar/dates', 'app.calendar'],
  ['POST', '/api/admin/calendar/dates/remove', 'app.calendar'],
  // Banner Yönetimi (the app's banners.mjs): the same staff as the notices.
  ['GET', '/api/admin/banners', 'app.notices'],
  ['POST', '/api/admin/banners', 'app.notices'],
  ['POST', '/api/admin/banners/toggle', 'app.notices'],
  ['POST', '/api/admin/banners/order', 'app.notices'],
  ['POST', '/api/admin/banners/remove', 'app.notices'],
  ['GET', '/api/admin/banners/stats', 'app.notices'],
  // Açılış Ekranı (the app's intro-screens.mjs): the full-screen event poster at the app's start, the same staff.
  ['GET', '/api/admin/intro-screens', 'app.notices'],
  ['POST', '/api/admin/intro-screens', 'app.notices'],
  ['POST', '/api/admin/intro-screens/toggle', 'app.notices'],
  ['POST', '/api/admin/intro-screens/remove', 'app.notices'],
  ['GET', '/api/admin/intro-screens/stats', 'app.notices'],
  // Bağlar (the app's bond-admin.mjs): the other bonds by the 8-digit ID, their numbers, a points correction and ending
  // one, each with its reason (the app audits them too).
  ['GET', '/api/admin/bonds', 'app.users'],
  ['GET', '/api/admin/bonds/stats', 'app.users'],
  ['POST', '/api/admin/bonds/score', 'app.users'],
  ['POST', '/api/admin/bonds/end', 'app.users'],
  // İlişki (the app's relationships.mjs): the relationships by the 8-digit ID and the numbers; people's data, so the
  // staff who look into accounts.
  ['GET', '/api/admin/relationships', 'app.users'],
  ['GET', '/api/admin/relationships/stats', 'app.users'],
  // A correction of a relationship's İDP, with its reason (the app audits it too).
  ['POST', '/api/admin/relationships/xp', 'app.users'],
  // Çift Sıralaması (Faz 3): every board and closed period, and closing a finished one by hand (audited there).
  ['GET', '/api/admin/relationships/rankings', 'app.users'],
  ['POST', '/api/admin/relationships/rankings/close', 'app.users'],
  // Anılarımız (Faz 4): the written memories, and removing one with its reason (audited there too).
  ['GET', '/api/admin/relationships/memories', 'app.users'],
  ['POST', '/api/admin/relationships/memories/delete', 'app.users'],
  // Şüpheli hareketler (Faz 6): read only.
  ['GET', '/api/admin/relationships/suspicious', 'app.users'],
  // Oda sıralaması (the app's room-rank.mjs): its numbers are Canlı ayarlar's, so the same staff.
  ['GET', '/api/admin/room-rank', 'app.settings'],
  ['POST', '/api/admin/room-rank/recompute', 'app.settings'],
  ['POST', '/api/admin/room-rank/pin', 'app.settings'],
  ['POST', '/api/admin/room-rank/unpin', 'app.settings'],
  // Oda açma izni (5 Dec 2026): a person may open a room without the Cömertlik level.
  ['POST', '/api/admin/room-rank/allow', 'app.settings'],
  ['POST', '/api/admin/room-rank/disallow', 'app.settings'],
  // Etkinlikler
  ['GET', '/api/admin/events', 'app.events'],
  ['POST', '/api/admin/events/review', 'app.events'],
  ['POST', '/api/admin/events/remove', 'app.events'],
  ['POST', '/api/admin/events/reward', 'app.events'],
  ['GET', '/api/admin/events/categories', 'app.events'],
  ['POST', '/api/admin/events/categories', 'app.events'],
  ['POST', '/api/admin/events/categories/remove', 'app.events'],
  ['GET', '/api/admin/events/report', 'app.events'],
  // Ayrılma talepleri (owners, 10 Dec 2026): seeing, and stepping in (lower the fee, free, close) as a critical permission
  ['GET', '/api/admin/agency/leaves', ['app.agency_leaves', 'app.agency_leaves_manage']],
  ['POST', '/api/admin/agency/leaves/act', 'app.agency_leaves_manage'],
  // Ajans merkezi: the tree and list, applications, status, rate, tier, parent, a streamer's agency, transfers,
  // performance runs, reports, the simulator, the centre's audit log
  ['GET', '/api/admin/agency/tree', 'app.agencies'],
  ['GET', '/api/admin/agency/overview', 'app.agencies'],
  // The list also serves Ajans personeli's agency search (BD, operations score, violations).
  ['GET', '/api/admin/agency/list', ['app.agencies', 'app.agency_staff']],
  // An agency's streamers now (owners, 11 Dec 2026: the panel showed only how many).
  ['GET', '/api/admin/agency/members', ['app.agencies', 'app.agency_staff']],
  ['POST', '/api/admin/agency/create', 'app.agencies'],
  ['POST', '/api/admin/agency/decide', 'app.agencies'],
  ['POST', '/api/admin/agency/status', 'app.agencies'],
  ['POST', '/api/admin/agency/rate', 'app.agencies'],
  ['POST', '/api/admin/agency/tier', 'app.agencies'],
  ['POST', '/api/admin/agency/parent', 'app.agencies'],
  ['POST', '/api/admin/agency/assign', 'app.agencies'],
  // Yayıncıyı eski ajansına geri al: moves commissions, so the ledger's permission; its list for either.
  ['POST', '/api/admin/agency/reclaim', 'app.agency_ledger'],
  ['GET', '/api/admin/agency/reclaims', ['app.agencies', 'app.agency_ledger']],
  // Ajans cezaları (owners, 5 Dec 2026): fines in diamonds, their kinds, and cancelling one.
  ['POST', '/api/admin/agency/penalty', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/penalty/cancel', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/penalty-types', 'app.agency_ledger'],
  ['GET', '/api/admin/agency/penalties', ['app.agencies', 'app.agency_ledger']],
  ['GET', '/api/admin/agency/penalty-types', ['app.agencies', 'app.agency_ledger']],
  // Yayıncı cezaları (the app's streamer-penalty.mjs): as the agency fines.
  ['POST', '/api/admin/agency/streamer-penalty', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/streamer-penalty/cancel', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/streamer-penalty-types', 'app.agency_ledger'],
  ['GET', '/api/admin/agency/streamer-penalties', ['app.agencies', 'app.agency_ledger']],
  ['GET', '/api/admin/agency/streamer-penalty-types', ['app.agencies', 'app.agency_ledger']],
  ['GET', '/api/admin/agency/performance', 'app.agencies'],
  ['POST', '/api/admin/agency/performance/run', 'app.agencies'],
  ['GET', '/api/admin/agency/transfers', 'app.agencies'],
  // The centre's own moves (Yayıncıyı bu ajansa transfer et, Yayıncıyı geri al): Transferler › Merkezin taşıdığı yayıncılar.
  ['GET', '/api/admin/agency/moves', 'app.agencies'],
  ['POST', '/api/admin/agency/transfers/decide', 'app.agencies'],
  ['GET', '/api/admin/agency/audit', 'app.agencies'],
  ['POST', '/api/admin/agency/simulate', 'app.agencies'],
  // Ajans seviyeleri (the app's agency-levels.mjs): every agency's week; closing the last week now.
  ['GET', '/api/admin/agency/levels', 'app.agencies'],
  ['POST', '/api/admin/agency/levels/run', 'app.agency_ledger'],
  ['GET', '/api/admin/agency/report', 'app.agencies'],
  ['GET', '/api/admin/agency/bd-report', 'app.agencies'],
  // The agency commission ledger and the network's rules (critical): a recalculation, a manual income, a reversal,
  // an adjustment, closing a period, a setting
  ['POST', '/api/admin/agency/commissions/run', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/income', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/commissions/reverse', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/adjust', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/periods/close', 'app.agency_ledger'],
  ['POST', '/api/admin/agency/settings', 'app.agency_ledger'],
  // Who is an agency's BD: the BD earns platform money on its commission (the app refuses one's own account), so
  // with the ledger, not with the centre's staff pages.
  ['POST', '/api/admin/agency/bd', 'app.agency_ledger'],
  // Ajans merkezi's staff: roles and who holds them, operations score, violations and appeals, the
  // background jobs run now. Making a role or giving a person the centre's powers (payout approval, the commission
  // ledger: used in the app with that account's own session) is the Süper yönetici's alone (app.agency_roles).
  ['GET', '/api/admin/agency/roles', 'app.agency_staff'],
  ['POST', '/api/admin/agency/roles', 'app.agency_roles'],
  ['GET', '/api/admin/agency/staff', 'app.agency_staff'],
  ['POST', '/api/admin/agency/staff/set', 'app.agency_roles'],
  ['POST', '/api/admin/agency/staff/remove', 'app.agency_staff'],
  ['POST', '/api/admin/agency/ops-score', 'app.agency_staff'],
  ['POST', '/api/admin/agency/violation', 'app.agency_staff'],
  ['GET', '/api/admin/agency/appeals', 'app.agency_staff'],
  ['POST', '/api/admin/agency/appeals/decide', 'app.agency_staff'],
  ['POST', '/api/admin/agency/jobs/run', 'app.agency_staff'],
  // Yaptırımlar: a moderator's permissions or all of them; the app decides which sanction each may give from the
  // permissions sent with the request (panelHeaders perms). The policies, who may do what, a device's risk: all only.
  ['GET', '/api/admin/sanctions/meta', ['app.sanctions', 'app.sanctions_full']],
  ['GET', '/api/admin/sanctions/search', ['app.sanctions', 'app.sanctions_full']],
  ['GET', '/api/admin/sanctions/user', ['app.sanctions', 'app.sanctions_full']],
  ['GET', '/api/admin/sanctions/pending', ['app.sanctions', 'app.sanctions_full']],
  ['GET', '/api/admin/sanctions/evasion', ['app.sanctions', 'app.sanctions_full']],
  ['POST', '/api/admin/sanctions/evasion/seen', ['app.sanctions', 'app.sanctions_full']],
  ['POST', '/api/admin/sanctions', ['app.sanctions', 'app.sanctions_full']],
  ['POST', '/api/admin/sanctions/lift', ['app.sanctions', 'app.sanctions_full']],
  ['POST', '/api/admin/sanctions/approve', 'app.sanctions_full'],
  ['POST', '/api/admin/sanctions/evidence', ['app.sanctions', 'app.sanctions_full']],
  ['GET', '/api/admin/appeals', ['app.sanctions', 'app.sanctions_full']],
  ['POST', '/api/admin/appeals/decide', ['app.sanctions', 'app.sanctions_full']],
  ['POST', '/api/admin/sanction-policies', 'app.sanctions_full'],
  ['GET', '/api/admin/sanction-permissions', 'app.sanctions_full'],
  ['POST', '/api/admin/sanction-permissions', 'app.sanctions_full'],
  ['POST', '/api/admin/devices/risk', 'app.sanctions_full'],
  // A person's shop items: what they own, giving one, taking one back, the items a refund left to review
  ['GET', '/api/admin/economy/user', 'app.economy'],
  ['POST', '/api/admin/economy/grant', 'app.economy'],
  ['POST', '/api/admin/economy/revoke', 'app.economy'],
  ['GET', '/api/admin/economy/reviews', ['app.economy', 'app.refunds']],
  // Jeton Noktası: an account made a bank or back, a bank's stock sold to it (critical)
  ['POST', '/api/admin/jeton/bank', 'app.jeton'],
  // Jeton üretimi (toptan) and Yönetim jeton yükleme: the Süper yönetici alone (owners, 22 Nov 2026).
  ['POST', '/api/admin/jeton/wholesale', 'app.jeton_load'],
  ['GET', '/api/admin/jeton/loads', 'app.jeton_load'],
  ['POST', '/api/admin/jeton/load', 'app.jeton_load'],
  ['POST', '/api/admin/jeton/reverse', 'app.jeton_load'],
  // A wrong wholesale taken back (its unsold part; refunded to finance at its share of the price): the Süper yönetici.
  ['POST', '/api/admin/jeton/wholesale/reverse', 'app.jeton_load'],
  // Jeton Noktası figures for a period (sales to people, loads with what was paid, diamonds bought from hosts, stock
  // made, balances now): read-only, on the Jeton Noktası page.
  ['GET', '/api/admin/jeton/summary', ['app.jeton', 'app.jeton_load']],
  ...STORE_ROUTES,
];
/** POSTs that only compute (nothing changes in the app): no row in this panel's audit log. */
const COMPUTE_ONLY = new Set(['/api/admin/agency/simulate', '/api/admin/levels/preview']);
/**
 * Dans Pisti's answers: a save names the song's file again, so `url` stays the app's own address, and `play` is the same
 * file through this server (withPlay).
 */
const PLAYED = new Set(['/api/admin/dance', '/api/admin/dance/track']);
export const localPath = (appPath: string) => `/api/app${appPath.slice('/api/admin'.length)}`;
/** Upload kinds and the permission each needs (the app's media.mjs kinds). */
const UPLOADS: Record<string, Permission[]> = {
  // A gift's icon, and a Şanslı package's (the app checks it as a gift's).
  gifticon: ['app.gifts', 'app.lucky'],
  // A gift's video, a shop entry effect's, a frame's SVGA, a room rocket level's and a Şanslı package's (the app's
  // converter makes them all).
  giftvideo: ['app.gifts', 'app.shop', 'app.rocket', 'app.lucky'],
  giftsource: ['app.gifts', 'app.shop', 'app.rocket', 'app.lucky'],
  stickerart: ['app.emojis'],
  // A profile mark kind's overlay (Hediyeler › İz türleri): checked pixel by pixel by the app when the kind is saved.
  markart: ['app.gifts'],
  // Mağaza's frames, bubbles, icons; Hediyeler › Bağ işaretleri's pictures.
  shopframe: ['app.shop', 'app.gifts'],
  // Mağaza › Oda arka planı's picture (the app checks it is tall like the stage when it is saved).
  roombgart: ['app.shop'],
  notice: ['app.notices'],
  // Açılış Ekranı's poster (the app checks it is tall like a phone screen when it is saved).
  intro: ['app.notices'],
  // Dans Pisti's ready-made song (the app checks its type and its 20 MB when it is saved).
  dancemusic: ['app.dance'],
  // A sanction's screenshot (Yaptırımlar › Kanıt).
  evidence: ['app.sanctions', 'app.sanctions_full'],
};
/** The permissions that may open the app's stored files through here (every page that shows them). */
// The app serves these files to anyone with the address (media.mjs GET /api/media/f/…); the panel still asks for a
// page that shows them: gift art and a mark kind's overlay, a Şanslı package's icon and video, a reported post's or
// room's picture, a ticket's photo, a notice's or event's picture, a Dans Pisti song (played).
const FILE_PERMS: Permission[] = [...GIFT_SEE, 'app.lucky', 'app.dance', 'app.emojis', ...SHOP_SEE, 'app.complaints', 'app.support', 'app.notices', 'app.events', 'app.sanctions', 'app.sanctions_full'];

const off = () => new HttpError(503, 'Uygulama bağlantısı ayarlı değil: sunucuda FC_APP_API_URL ve FC_APP_API_KEY gerekli', 'app_off');

function panelHeaders(ctx: Ctx, link: NonNullable<AppLink>) {
  const u = ctx.user!;
  // perms: this user's Uygulama permissions, for the app's rules that go finer than a page (sanctions.mjs permsOf).
  const perms = [...u.permissions].filter((p) => p.startsWith('app.')).sort();
  // appUsers: the person's own app accounts (Panel kullanıcıları), so the app can refuse a decision on their own request.
  // stepUpAt: when this session last proved who they are (login or Kimliğimi doğrula); the app's Coins Bank changes ask for it.
  const who = Buffer.from(JSON.stringify({ id: u.id, email: u.email, name: u.name, role: u.role_key, perms, appUsers: u.app_accounts ?? [], ...(u.step_up_at && { stepUpAt: u.step_up_at }) }), 'utf8').toString('base64url');
  return { 'x-panel-key': link.key, 'x-panel-user': who };
}

/** The app's addresses for its stored files and videos, as this server serves them (/api/app/media/f/…, /api/app/fx/…). */
const MEDIA = /^https?:\/\/[^/\s]+\/api\/media\/f\/([^\s"]+)$/;
export function localFiles(v: unknown): unknown {
  if (typeof v === 'string') {
    const m = MEDIA.exec(v);
    if (m) return `/api/app/media/f/${m[1]}`;
    return v.startsWith('/api/fx/') ? `/api/app/fx/${v.slice('/api/fx/'.length)}` : v;
  }
  if (Array.isArray(v)) return v.map(localFiles);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, localFiles(x)]));
  return v;
}

/** A song's address as this server plays it; one that came with the app's server has the app's own address in front. */
const playOf = (url: unknown) => (typeof url === 'string' ? localFiles(url.replace(/^https?:\/\/[^/\s]+(?=\/api\/fx\/)/, '')) : null);
/** A Dans Pisti answer (`tracks`, or the `track` saved) with each song's `play` beside its `url`. */
export function withPlay(out: any): any {
  const one = (t: any) => (t && typeof t === 'object' ? { ...t, play: playOf(t.url) } : t);
  if (!out || typeof out !== 'object') return out;
  return { ...out, ...(Array.isArray(out.tracks) ? { tracks: out.tracks.map(one) } : {}), ...(out.track ? { track: one(out.track) } : {}) };
}

/** Failures where the request never reached the app (nothing happened there). */
const NOT_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'EADDRNOTAVAIL']);
function neverSent(e: any): boolean {
  const codes: unknown[] = [];
  for (let c = e?.cause; c; c = c.cause) codes.push(c.code, ...(Array.isArray(c.errors) ? c.errors.map((x: any) => x?.code) : []));
  return codes.some((c) => typeof c === 'string' && NOT_SENT.has(c));
}
/**
 * A change sent to the app whose answer was lost (a timeout, the connection dropped after the request went out): it may
 * have been done. A money form sends the same ref again on a retry (web/intent-ref.js), so the app does it once.
 */
const unknown = () => new HttpError(504, 'Uygulamanın cevabı gelmedi: işlem yapılmış olabilir. Tekrar denemeden önce listeyi yenileyip bakın.', 'app_unknown');

/** One call to the app's API as the signed-in panel user; its refusals come back with the app's own sentence. */
export async function appCall(ctx: Ctx, link: AppLink, method: string, path: string, body?: unknown, { raw = false, timeoutMs = 30_000 } = {}): Promise<any> {
  if (!link) throw off();
  const changes = method !== 'GET' && method !== 'HEAD';
  let res: Response;
  let text: string;
  try {
    res = await fetch(link.url + path, {
      method,
      headers: { ...panelHeaders(ctx, link), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await res.text();
  } catch (e) {
    if (changes && !neverSent(e)) throw unknown();
    throw new HttpError(502, 'Uygulama sunucusuna ulaşılamıyor', 'app_unreachable');
  }
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text.slice(0, 200) };
  }
  if (res.status === 401) throw new HttpError(502, 'Uygulama sunucusu panelin anahtarını kabul etmedi (PANEL_API_KEY ile FC_APP_API_KEY aynı olmalı)', 'app_key');
  // The app's own code (account_banned, rate_changed, …) goes on in details.app_code, so a page can offer the next step.
  if (!res.ok)
    throw new HttpError(res.status, typeof data?.error === 'string' ? data.error : `Uygulama hatası (${res.status})`, 'app_error', typeof data?.code === 'string' ? { app_code: data.code } : undefined);
  return raw ? data : localFiles(data);
}

/**
 * What of a change's body goes into this panel's audit log: a game provider's secret key (TingU's, typed in here) never
 * does, only that one was given.
 */
export function auditBody(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !('secret' in body)) return body;
  return { ...(body as Record<string, unknown>), secret: '••••••••' };
}

/** The /api/app/… routes of APP_ROUTES; a change is also a row in this panel's own audit log. */
export function appRoutes(r: Router<Ctx>, link: AppLink) {
  // Ajans / BD / Yayıncı from the app (app-sync.ts): the pages' "Uygulamadan eşitle", and when it last ran.
  r.add('POST', '/api/parties/sync-from-app', async (_req, ctx) => {
    need(ctx, 'parties.edit');
    return { summary: await syncFromApp(ctx, link), last: lastSync(ctx) };
  });
  r.add('GET', '/api/parties/sync-from-app', async (_req, ctx) => {
    need(ctx, 'parties.view');
    return { last: lastSync(ctx), linked: !!link };
  });
  // A gift's file from a link (Hediyeler, "ya da bağlantı yapıştır"): the app downloads it once (up to 5 minutes for
  // a big source) and stores it as if uploaded. Answers the address to save as the app gave it, and `preview`, the
  // same file through this server.
  r.add('POST', '/api/app/gifts/fetch', async (req, ctx) => {
    need(ctx, 'app.gifts');
    // The app's server gives a video's link up to 10 minutes (a source up to 500 MB from the client's site).
    const out = await appCall(ctx, link, 'POST', '/api/admin/gifts/fetch', req.body, { raw: true, timeoutMs: 630_000 });
    audit(ctx, 'app.gifts.fetch', 'app', null, null, { method: 'POST', path: '/api/admin/gifts/fetch', body: req.body });
    return { ...out, preview: localFiles(out.url) };
  });
  // A Şanslı package's icon or video from a link (Şanslı hediye ayarı): the app's server fetches it as a gift's (the
  // same checks and time); the address to save, and its preview through this server.
  r.add('POST', '/api/app/lucky/fetch', async (req, ctx) => {
    need(ctx, 'app.lucky');
    const out = await appCall(ctx, link, 'POST', '/api/admin/lucky/fetch', req.body, { raw: true, timeoutMs: 630_000 });
    audit(ctx, 'app.lucky.fetch', 'app', null, null, { method: 'POST', path: '/api/admin/lucky/fetch', body: req.body });
    return { ...out, preview: localFiles(out.url) };
  });
  // A frame's SVGA (Mağaza): the app's server turns it into the still picture and the moving WebP while this waits.
  r.add('POST', '/api/app/shop/frame-svga', async (req, ctx) => {
    need(ctx, 'app.shop');
    const out = await appCall(ctx, link, 'POST', '/api/admin/shop/frame-svga', req.body, { raw: true, timeoutMs: 270_000 });
    audit(ctx, 'app.shop.frame-svga', 'app', null, null, { method: 'POST', path: '/api/admin/shop/frame-svga', body: req.body });
    return { ...out, artPreview: localFiles(out.art), motionPreview: localFiles(out.motion) };
  });
  // A bond mark's SVGA (Hediyeler › Bağ işaretleri): the same, for a level's still picture and moving WebP.
  r.add('POST', '/api/app/bond-looks/svga', async (req, ctx) => {
    need(ctx, 'app.gifts');
    const out = await appCall(ctx, link, 'POST', '/api/admin/bond-looks/svga', req.body, { raw: true, timeoutMs: 270_000 });
    audit(ctx, 'app.bond-looks.svga', 'app', null, null, { method: 'POST', path: '/api/admin/bond-looks/svga', body: req.body });
    return { ...out, artPreview: localFiles(out.art), motionPreview: localFiles(out.motion) };
  });
  // A sticker's picture from a link (Emojiler): the same, for a PNG, WebP or Lottie JSON of at most 512 KB.
  r.add('POST', '/api/app/emoji/fetch', async (req, ctx) => {
    need(ctx, 'app.emojis');
    const out = await appCall(ctx, link, 'POST', '/api/admin/emoji/fetch', req.body, { raw: true, timeoutMs: 90_000 });
    audit(ctx, 'app.emoji.fetch', 'app', null, null, { method: 'POST', path: '/api/admin/emoji/fetch', body: req.body });
    return { ...out, preview: localFiles(out.url) };
  });
  r.get('/api/app/status', (_req, ctx) => {
    if (!ctx.user) throw new HttpError(401, 'Oturum açmanız gerekiyor', 'unauthenticated');
    return { connected: !!link };
  });
  for (const [method, path, perm] of APP_ROUTES) {
    const perms = Array.isArray(perm) ? perm : [perm];
    r.add(method, localPath(path), async (req, ctx) => {
      if (!perms.some((p) => can(ctx, p))) need(ctx, perms[0]);
      if (SHOP_UPDATES.has(path)) shopFieldsAllowed(ctx, req.body);
      const query = method === 'GET' ? req.query.toString() : '';
      // A preview (Canlı ayarlar, a performance dry run: dryRun) or a calculation changes nothing: no row for it.
      const logged = method !== 'GET' && !COMPUTE_ONLY.has(path) && (req.body as { dryRun?: unknown } | null)?.dryRun !== true;
      const action = `app${path.slice('/api/admin'.length).replace(/\//g, '.')}`;
      let out: unknown;
      try {
        out = await appCall(ctx, link, method, `${path}${query ? `?${query}` : ''}`, method === 'GET' ? undefined : req.body, { raw: PLAYED.has(path) });
        if (PLAYED.has(path)) out = withPlay(out);
      } catch (e) {
        // Sent, but whether it was done is unknown: written down too, so the log shows the attempt.
        if (logged && e instanceof HttpError && e.code === 'app_unknown') audit(ctx, action, 'app', null, null, { method, path, body: auditBody(req.body), result: 'unknown' });
        throw e;
      }
      if (logged) audit(ctx, action, 'app', null, null, { method, path, body: auditBody(req.body) });
      return out;
    });
  }
}

/** How long one upload may take: a 350 MB SVGA or a 500 MB video from a slow home line (about 0.15 MB a second). */
export const UPLOAD_TIMEOUT_MS = 60 * 60_000;

/**
 * POST /api/app/upload?kind=gifticon|giftvideo|giftsource|markart|…: the request's body is the file (its type in
 * Content-Type, its size in Content-Length), streamed on to the address the app's storage gives, never held whole
 * here. Answers { url }: the address to save (the app checks the file when it is saved).
 */
export async function appUpload(req: IncomingMessage, ctx: Ctx, link: AppLink, url: URL) {
  const kind = url.searchParams.get('kind') ?? '';
  const perms = Object.hasOwn(UPLOADS, kind) ? UPLOADS[kind] : null;
  if (!perms) throw bad('Geçersiz yükleme türü');
  if (!perms.some((p) => can(ctx, p))) need(ctx, perms[0]);
  if (!link) throw off();
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  const size = Number(req.headers['content-length']);
  if (!type) throw bad('Dosya türü bilinmiyor');
  if (!Number.isSafeInteger(size) || size < 1) throw new HttpError(411, 'Dosyanın boyutu bilinmiyor', 'length_required');
  const target = await appCall(ctx, link, 'POST', '/api/media/upload-url', { kind, contentType: type, size }, { raw: true });
  let put: Response;
  try {
    put = await fetch(target.uploadUrl, {
      method: 'PUT',
      headers: { ...target.headers, 'content-length': String(size) },
      body: Readable.toWeb(req) as ReadableStream,
      duplex: 'half',
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    } as RequestInit);
  } catch {
    throw new HttpError(502, 'Dosya depoya yüklenemedi, tekrar deneyin', 'storage');
  }
  await put.body?.cancel().catch(() => {});
  if (!put.ok) throw new HttpError(502, `Dosya depoya yüklenemedi (${put.status})`, 'storage');
  audit(ctx, 'app.upload', 'app', null, null, { kind, type, size });
  return { url: target.publicUrl as string };
}

/** GET /api/app/media/f/<key> and /api/app/fx/<name>: an app file as it is (a `Range` passed on), for the pages. */
export async function appFile(req: IncomingMessage, res: ServerResponse, ctx: Ctx, link: AppLink, path: string) {
  if (!ctx.user) throw new HttpError(401, 'Oturum açmanız gerekiyor', 'unauthenticated');
  if (!FILE_PERMS.some((p) => ctx.user!.permissions.has(p))) throw new HttpError(403, 'Bu işlem için yetkiniz yok', 'forbidden');
  if (!link) throw off();
  const rest = path.startsWith('/api/app/media/f/') ? `/api/media/f/${path.slice('/api/app/media/f/'.length)}` : `/api/fx/${path.slice('/api/app/fx/'.length)}`;
  if (rest.includes('..')) throw bad('Geçersiz dosya');
  const range: Record<string, string> = typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range) ? { range: req.headers.range } : {};
  const query = new URL(req.url ?? '/', 'http://x').search;
  const ctl = new AbortController();
  res.on('close', () => ctl.abort());
  let up: Response;
  try {
    up = await fetch(link.url + rest + query, { headers: range, signal: ctl.signal });
  } catch {
    throw new HttpError(502, 'Uygulama sunucusuna ulaşılamıyor', 'app_unreachable');
  }
  if (![200, 206].includes(up.status) || !up.body) {
    await up.body?.cancel().catch(() => {});
    throw new HttpError(up.status === 404 ? 404 : 502, up.status === 404 ? 'Dosya bulunamadı' : 'Dosya açılamadı', 'app_file');
  }
  const head: Record<string, string> = { 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' };
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag']) {
    const v = up.headers.get(h);
    if (v) head[h] = v;
  }
  res.writeHead(up.status, head);
  try {
    await pipeline(Readable.fromWeb(up.body as any), res);
  } catch {
    res.destroy();
  }
}
