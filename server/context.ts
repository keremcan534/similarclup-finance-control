import { createHash } from 'node:crypto';

import type { Db } from './db.ts';
import { HttpError, bad, forbidden } from './lib/http.ts';

export const PERMISSIONS = {
  'dashboard.view': 'Ana paneli görüntüle',
  'ledger.view': 'İşlem defterini görüntüle',
  'ledger.write': 'Manuel işlem / ters kayıt gir',
  'rules.view': 'Komisyon kurallarını görüntüle',
  'rules.edit': 'Komisyon kuralı taslağı oluştur',
  'rules.activate': 'Komisyon kuralını yürürlüğe al (kritik)',
  'parties.view': 'Ajans, BD, yayıncı görüntüle',
  'parties.edit': 'Ajans, BD, yayıncı ve sözleşme düzenle',
  'statements.view': 'Hakedişleri görüntüle',
  'statements.calculate': 'Hakediş hesapla',
  'statements.approve': 'Hakediş onayla (kritik)',
  'payouts.record': 'Ödeme kaydet (kritik)',
  'channels.edit': 'Ödeme kanalı kesintilerini düzenle',
  'costs.view': 'Servis maliyetlerini görüntüle',
  'costs.edit': 'Tarife, kullanım ve fatura gir',
  'catalog.edit': 'Oyun, hediye, emoji, PK maliyetlerini düzenle',
  'expenses.view': 'Giderleri görüntüle',
  'expenses.edit': 'Gider gir / öde',
  'reports.view': 'Raporları görüntüle',
  'reports.export': 'Rapor dışa aktar',
  'periods.close': 'Finansal dönem kapat (kritik)',
  'alerts.view': 'Uyarıları görüntüle',
  'alerts.manage': 'Uyarı eşiklerini yönet',
  'integrations.manage': 'Entegrasyon ve API anahtarları',
  'users.manage': 'Kullanıcı ve rol yönetimi',
  'audit.view': 'Denetim kaydını görüntüle',
  'settings.edit': 'Kur, vergi, para birimi, sistem ayarları',
  'simulation.use': 'Büyüme simülasyonu',
  // Uygulama: the Similar Club app's own admin API, through this panel (server/app-admin.ts).
  'app.gifts': 'Uygulama: hediyeleri (uygulamanın kendi hediyeleri de) ekle, düzenle, sırala, kaldır, orijinaline döndür',
  'app.emojis': 'Uygulama: emoji paketleri ve çıkartmaları (uygulamanınkiler de) ekle, düzenle, sırala, kaldır, orijinaline döndür',
  'app.shop': 'Uygulama: mağazanın çerçeveleri ve giriş efektleri (uygulamanınkiler de): ekle, resim ve video yükle, isim plakası, fiyat, gün, VIP, sıra, kaldır',
  // Mağaza in parts (owners, 7 Dec 2026): staff who only look, or only change prices, or only put items on sale.
  'app.gifts_view': 'Uygulama › Hediyeler: bütün hediyeleri, iz türlerini ve bağ işaretlerini görme, videoyu oynatma ve önizleme (değiştiremez)',
  'app.shop_view': 'Uygulama › Mağaza: bütün ürünleri görme, videoyu oynatma ve önizleme (değiştiremez)',
  'app.shop_price': 'Uygulama › Mağaza: fiyat, süre, VIP ve oda seviyesi değiştirme (görmeyi de içerir)',
  'app.shop_publish': 'Uygulama › Mağaza: satışa çıkarma ve kaldırma (yayına alma), Yakında, sıralama (görmeyi de içerir)',
  'app.levels': 'Uygulama: VIP, Rütbe, Cömertlik, Yankı ve Abonelik ayarları (eşikler, adlar, Rütbe fiyatı, haklar, seviye düşmesi; kritik)',
  'app.ranks': 'Uygulama: Rütbe ayrıcalık matrisi (kademe başına açık / kapalı, kotalar, ayarlar), kişinin rütbesi, rütbe ayrıcalıklarını askıya alma',
  'app.withdrawals': 'Uygulama: para çekme taleplerini ödendi işaretle / reddet (kritik)',
  'app.payouts': 'Uygulama: ajans ödemelerini onayla, ödendi işaretle, reddet (kritik)',
  'app.host_bonus': 'Uygulama: yayıncı haftalık bonusu (haftalar, ödenenler, atlanan haftayı öde, bonusu geri al; kritik)',
  'app.refunds': 'Uygulama: mağaza iadesi ve cüzdan denetimi',
  'app.games': 'Uygulama: API oyunları (sağlayıcı ve oyun ekleme, açma/kapama, gizli anahtar, rapor; kritik: şans oyunu ve jeton)',
  'app.lucky': 'Uygulama: Şanslı hediye paketleri, olasılıklar, alıcı payı, ikon ve video (açıp kapatmak Canlı ayarlar yetkisiyle)',
  'app.rocket': 'Uygulama: Oda roketi (açık/kapalı, seviye hedefleri, şansla dağıtılan ödüller)',
  'app.calendar': 'Uygulama: Takvim ve Özel Günler (burç sezonları ve özel günler, tarihleri, bağlı ürünleri, hazır / duraklat / arşiv; ürün yalnız döneminde satılır)',
  'app.dance': 'Uygulama: Dans Pisti hazır müzikleri (dinle, ekle, düzenle, kapat, kaldır; yayın hakkı şirkette olan şarkılar)',
  'app.settings': 'Uygulama: Canlı ayarlar (kur, kampanya, paketler, fiyatlar, acil durum)',
  'app.reports': 'Uygulama: sunucu durumu (uyarılar, bu panele veri gönderimi)',
  'app.verify': 'Uygulama: yüz doğrulaması incelemesi (kadın doğrulaması, aynı yüz), onay, ret, cinsiyeti Erkek yapma, sıfırlama',
  'app.users': 'Uygulama: kullanıcı arama, askıya alma, oda seviyesi, hesap silme (kritik)',
  'app.complaints': 'Uygulama: şikâyetler ve şikâyet edilen odanın görselleri',
  'app.support': 'Uygulama: destek talepleri, yanıt ve durum',
  'app.notices': 'Uygulama: Similar Ekibi duyuruları ve bannerları',
  'app.events': 'Uygulama: etkinlik başvuruları, türleri ve raporu',
  'app.agencies': 'Uygulama: Ajans merkezi (ajanslar, başvurular, oran, kademe, transfer, performans, rapor)',
  'app.agency_leaves': 'Ajans merkezi › Ayrılma talepleri: talepleri görme',
  'app.agency_leaves_manage': 'Ajans merkezi › Ayrılma talepleri: ücreti düşürme, ücretsiz ayırma, kapatma (kritik)',
  'app.agency_ledger': 'Uygulama: ajans komisyon defteri, ağ kuralları ve ajansın BD sorumlusu (kritik)',
  'app.agency_staff': 'Uygulama: Ajans merkezi personeli ve rolleri, operasyon puanı, ihlal ve itirazlar, arka plan işleri',
  'app.sanctions': 'Uygulama: yaptırımlar ve itirazlar, moderatör yetkisiyle (susturma, süreli ban, kaldırma, itiraz inceleme)',
  'app.sanctions_full': 'Uygulama: bütün yaptırımlar (ömür boyu ban, ikinci kişi onayı, itiraz kararı), ceza kademeleri, yaptırım yetkileri, cihaz riski (kritik)',
  'app.economy': 'Uygulama: kişinin mağaza eşyaları (ver, geri al) ve iadenin bıraktığı eşyalar',
  'app.jeton': 'Uygulama: Jeton Noktası hesabı açma ve kapama',
  // No role but the Süper yönetici has it (who has every permission): the owners' call, 22 Nov 2026.
  'app.jeton_load': 'Uygulama: jeton üretme (toptan), kişiye yönetim jeton yüklemesi ve geri alma (kritik, yalnız Süper yönetici)',
  // Also the Süper yönetici's alone (audit panel#3, Dec 2026): a centre role or a centre staff member can hold the app's
  // payout approval and commission ledger powers, used outside this panel with that account's own session.
  'app.agency_roles': 'Uygulama: Ajans merkezi rolleri ve merkez personeli atama (ödeme onayı, komisyon defteri gibi merkez yetkileri verir; kritik, yalnız Süper yönetici)',
  // Coins Bank (web mağaza), the app's web-store-admin.mjs (cix docs/WEB_MAGAZA.md): looking, managing, money. The app
  // checks them again (and the super admin for anything that lets more money in); every change asks for a fresh
  // proof of who you are (stepUp, auth.ts). Managing and money: no role but the Süper yönetici by default.
  'app.store': 'Uygulama › Coins Bank (web mağaza): satışları, siparişleri, paketleri, ayarları ve kayıtları görme; acil durdurmayı açma',
  'app.store_manage': 'Uygulama › Coins Bank (web mağaza): paket, fiyat, limit, şirket ve yasal metin ayarları (gevşetmeler yalnız Süper yönetici; kritik)',
  'app.store_money': 'Uygulama › Coins Bank (web mağaza): iade, ters ibraz, bekleyen ödemeyi yükleme, harcanmış jetonu geri alma (iki kişi onayı; kritik)',
} as const;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export type User = {
  id: number;
  email: string;
  name: string;
  role_key: string;
  role_name: string;
  scope: 'platform' | 'agency';
  agency_id: number | null;
  permissions: Set<string>;
  /** Two-step verification is set up (auth.ts loadUser); until then a login may only set it up (app.ts). */
  mfa?: boolean;
  /** The person's own Similar Club accounts, sent to the app as appUsers (app-admin.ts panelHeaders). */
  app_accounts?: string[];
  /** When this session last proved who they are (ms): its login or a step-up (auth.ts stepUp); sent as stepUpAt. */
  step_up_at?: number;
};

export type Ctx = {
  db: Db;
  user: User | null;
  /** Integration calls authenticate with an API key instead of a user. */
  integration: { id: number; code: string } | null;
  now: () => Date;
};

/**
 * The day a moment falls on in Türkiye (UTC+3 all year since 2016), 'YYYY-MM-DD'. The app's days and its week (owners,
 * 24 Nov 2026: Monday 00:00 to Sunday 23:59:59, Türkiye time) turn at Türkiye's midnight, so the book's do too. A plain
 * date ('2026-11-24', typed by staff) is that day already.
 */
export function trDay(at: string | number | Date): string {
  if (typeof at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const t = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(t)) return String(at).slice(0, 10);
  return new Date(t + 3 * 3_600_000).toISOString().slice(0, 10);
}
/** Today in Türkiye. */
export const today = (ctx: Ctx) => trDay(ctx.now());
export const nowIso = (ctx: Ctx) => ctx.now().toISOString();

export function can(ctx: Ctx, perm: string): boolean {
  return !!ctx.user?.permissions.has(perm);
}
export function need(ctx: Ctx, perm: string) {
  if (!ctx.user) throw new HttpError(401, 'Oturum açmanız gerekiyor', 'unauthenticated');
  if (!can(ctx, perm)) throw forbidden(`Bu işlem için "${PERMISSIONS[perm as Permission] ?? perm}" yetkisi gerekiyor`);
}
export const actorId = (ctx: Ctx) => ctx.user?.id ?? null;
export const actorName = (ctx: Ctx) => (ctx.user ? `${ctx.user.name} <${ctx.user.email}>` : ctx.integration ? `api:${ctx.integration.code}` : 'system');

/** Agency-scoped users only see their own agency. Returns the forced agency id or null for platform users. */
export function agencyScope(ctx: Ctx): number | null {
  if (ctx.user?.scope === 'agency') {
    if (!ctx.user.agency_id) throw forbidden('Hesabınız bir ajansa bağlı değil');
    return ctx.user.agency_id;
  }
  return null;
}
export function assertAgencyAccess(ctx: Ctx, agencyId: number | null | undefined) {
  const scope = agencyScope(ctx);
  if (scope !== null && scope !== agencyId) throw forbidden('Başka bir ajansın verilerine erişemezsiniz');
}

// ---- settings --------------------------------------------------------------------
export const DEFAULT_SETTINGS: Record<string, string> = {
  reporting_currency: 'TRY',
  dual_control: '1', // critical actions need a second user
  statement_period: 'monthly',
  coin_unit: 'COIN',
  diamond_unit: 'DIAMOND',
  company_name: 'Similarclup',
  timezone: 'Europe/Istanbul',
};

export function setting(db: Db, key: string): string {
  return db.value<string>('SELECT value FROM settings WHERE key = ?', key) ?? DEFAULT_SETTINGS[key] ?? '';
}

// ---- audit ---------------------------------------------------------------------------
const GENESIS = '0'.repeat(64);

export function audit(ctx: Ctx, action: string, entity: string, entityId: string | number | null, before: unknown, after: unknown, reason?: string | null) {
  const prev = ctx.db.value<string>('SELECT hash FROM audit_logs ORDER BY id DESC LIMIT 1') ?? GENESIS;
  const at = nowIso(ctx);
  const row = {
    at,
    user_id: actorId(ctx),
    actor: actorName(ctx),
    action,
    entity,
    entity_id: entityId === null ? null : String(entityId),
    before: before === undefined || before === null ? null : JSON.stringify(before, big),
    after: after === undefined || after === null ? null : JSON.stringify(after, big),
    reason: reason ?? null,
  };
  const hash = createHash('sha256').update(prev + JSON.stringify(row)).digest('hex');
  ctx.db.run(
    'INSERT INTO audit_logs (at, user_id, actor, action, entity, entity_id, before, after, reason, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    row.at,
    row.user_id,
    row.actor,
    row.action,
    row.entity,
    row.entity_id,
    row.before,
    row.after,
    row.reason,
    prev,
    hash,
  );
}
const big = (_k: string, v: unknown) => (typeof v === 'bigint' ? v.toString() : v);

/** Recomputes the hash chain; returns the first broken id or null. */
export function verifyAuditChain(db: Db): { ok: boolean; brokenAt: number | null; count: number } {
  let prev = GENESIS;
  let count = 0;
  for (const r of db.all('SELECT * FROM audit_logs ORDER BY id')) {
    const row = { at: r.at, user_id: r.user_id, actor: r.actor, action: r.action, entity: r.entity, entity_id: r.entity_id, before: r.before, after: r.after, reason: r.reason };
    const h = createHash('sha256').update(prev + JSON.stringify(row)).digest('hex');
    if (r.prev_hash !== prev || r.hash !== h) return { ok: false, brokenAt: r.id, count };
    prev = r.hash;
    count++;
  }
  return { ok: true, brokenAt: null, count };
}

// ---- currencies ---------------------------------------------------------------------
export function currency(db: Db, code: string): { code: string; decimals: number; kind: string } {
  const c = db.get<{ code: string; decimals: number; kind: string }>('SELECT code, decimals, kind FROM currencies WHERE code = ?', code);
  if (!c) throw bad(`Tanımsız para birimi: ${code}`);
  return c;
}
