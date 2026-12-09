// Coins Bank (web mağaza): the words and figures of its page (web/pages/app-coins-bank.js), apart so the tests read
// them without a browser. Money comes from the app in kuruş (100 kuruş = 1 TL) and goes back in kuruş; nothing here
// decides a price or a balance (the app's web-store-admin.mjs does).

/** An order's status as staff read it. */
export const STATUS_TR = {
  created: 'Açıldı',
  pending: 'Ödeme bekleniyor',
  held: 'Bekletiliyor',
  credited: 'Yüklendi',
  failed: 'Başarısız',
  expired: 'Süresi doldu',
  refunded: 'İade edildi',
  chargeback: 'Ters ibraz',
};
/** The badge colour of a status (lib.js Badge kinds). */
export const STATUS_TONE = { created: 'muted', pending: 'warn', held: 'warn', credited: 'ok', failed: 'bad', expired: 'muted', refunded: 'muted', chargeback: 'bad' };

/** Why the store takes no order now (the app's storeState reason). */
export const CLOSED_TR = {
  disabled_env: 'Sunucuda kapalı (STORE_DISABLED=1)',
  disabled: 'Kapalı (panelden açılmadı)',
  emergency: 'Acil durdurma açık',
  no_provider: 'Ödeme alabilecek sağlayıcı yok',
  no_url: 'Mağazanın adresi ayarlı değil (STORE_PUBLIC_URL)',
};
/** Why a provider can't take payments (the app's payments/index.mjs blockedWhy). */
export const PROVIDER_TR = {
  not_configured: 'anahtarları girilmemiş',
  sandbox_on_real_server: 'test sağlayıcısı, gerçek para sunucusunda çalışmaz',
  not_approved: 'sahiplerin onayı yok (STORE_PROVIDERS_APPROVED)',
  real_on_test_server: 'gerçek ödeme sağlayıcısı, test sunucusunda çalışmaz',
  switched_off: 'panelden kapatıldı',
};
/** Why a paid order waits for staff (hold_reason). */
export const HOLD_TR = {
  risk: 'risk puanı yüksek',
  amount_mismatch: 'ödenen tutar ya da para birimi farklı',
  country: 'kart ülkesi izinli değil',
  emergency: 'acil durdurma açıkken ödendi',
  sandbox_mismatch: 'sağlayıcı test ve gerçek parayı karıştırdı',
  real_money_on_test_server: 'test sunucusuna gerçek para geldi',
  sandbox_on_real_server: 'gerçek sunucuya test ödemesi geldi',
  account: 'hesap silinmiş ya da askıda',
  limit: 'limit aşıldı',
  test_cap: 'test jetonunun günlük sınırı',
};
/** Why an order failed (fail_reason), as staff read it. */
export const FAIL_TR = { checkout_failed: 'ödeme sayfası açılamadı', closed_by_staff: 'personel kapattı', provider_failed: 'sağlayıcı reddetti', expired: 'süresi doldu' };
/** Risk reasons (the app's riskOf flags). */
export const FLAG_TR = {
  chargeback_history: 'önceki ters ibraz',
  refund_history: 'önceki iadeler',
  new_account_1d: 'hesap 1 günlük değil',
  new_account_7d: 'hesap 7 günlük değil',
  failed_payments: 'başarısız ödemeler',
  shared_ip: 'aynı adresten başka hesaplar',
  large_first_order: 'ilk alımda büyük tutar',
  no_verified_contact: 'doğrulanmış iletişim yok',
  country: 'profil ülkesi izinli değil',
};
/** A review's kind. */
export const REVIEW_TR = { chargeback: 'Ters ibraz', refund: 'İade', mismatch: 'Tutar farkı', risk: 'Risk' };
/** A staff action's state. */
export const ACTION_STATE_TR = { pending: 'İkinci onay bekliyor', done: 'Yapıldı', rejected: 'Reddedildi', failed: 'Yapılamadı', withdrawn: 'Geri çekildi' };
/** A webhook's outcome. */
export const HOOK_TR = { processed: 'İşlendi', ignored: 'Yok sayıldı', rejected: 'İmza reddedildi', error: 'Hata (sağlayıcı tekrar dener)', duplicate: 'Kopya' };

/** "1.234,56 TL" from kuruş; "—" when there is none. */
export function tl(kurus) {
  if (kurus === null || kurus === undefined || kurus === '' || !Number.isFinite(Number(kurus))) return '—';
  return `${(Number(kurus) / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;
}
/** TL as staff type it ("1.234,50", "1234.5", "100") in kuruş; NaN when it isn't an amount. */
export function kurusIn(text) {
  let s = String(text ?? '').replace(/\s|TL/gi, '');
  if (!s) return NaN;
  // "1.234,50": dots are thousands; "1234.50": a dot is the decimal point.
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}
/** Kuruş as the form shows it again ("1234,5" → "1234,50"). */
export const kurusOut = (k) => (Number.isFinite(Number(k)) ? (Number(k) / 100).toFixed(2).replace('.', ',') : '');

/** The limits kept in kuruş (the rest are counts). */
export const MONEY_LIMITS = ['orderMaxKurus', 'dailyKurus', 'monthlyKurus', 'newAccountDailyKurus', 'globalDailyKurus', 'kycMonthlyKurus'];
export const LIMIT_TR = {
  orderMaxKurus: 'Tek sipariş en çok (TL)',
  dailyKurus: 'Kişi başı günlük (TL, 24 saat)',
  monthlyKurus: 'Kişi başı aylık (TL, 30 gün)',
  newAccountDays: 'Yeni hesap sayılan gün',
  newAccountDailyKurus: 'Yeni hesabın günlük limiti (TL)',
  ordersPerHour: 'Kişi başı saatte sipariş',
  openOrdersMax: 'Aynı anda açık sipariş',
  ipOrdersPerHour: 'Bir adresten saatte sipariş',
  failedPerDay: 'Günde başarısız ödeme',
  globalDailyKurus: 'Mağazanın günlük toplamı (TL, 0: sınırsız)',
  kycMonthlyKurus: 'Kimlik doğrulaması şartı (30 günde TL üstü, 0: kapalı)',
};

/**
 * The settings form's values as text, from the app's settings (GET /api/admin/store/settings → settings).
 * Money limits in TL, lists comma separated.
 */
export function formOf(s) {
  const out = {};
  for (const [k, v] of Object.entries(s.limits)) out[`limits.${k}`] = MONEY_LIMITS.includes(k) ? kurusOut(v) : String(v);
  out['risk.holdScore'] = String(s.risk.holdScore);
  out['risk.blockScore'] = String(s.risk.blockScore);
  out.minAge = String(s.minAge);
  out.requireBirthDate = !!s.requireBirthDate;
  out.countries = s.countries.join(', ');
  out.orderTtlMin = String(s.orderTtlMin);
  out.twoPerson = !!s.twoPerson;
  out.provider = s.provider;
  out['whatsapp.links'] = !!s.whatsapp.links;
  out['whatsapp.catalog'] = !!s.whatsapp.catalog;
  out['whatsapp.number'] = s.whatsapp.number;
  for (const [k, v] of Object.entries(s.company)) out[`company.${k}`] = v;
  for (const [k, v] of Object.entries(s.texts)) out[`texts.${k}`] = v;
  out['legal.version'] = s.legal.version;
  out['legal.approved'] = !!s.legal.approved;
  return out;
}

/**
 * What changed between the settings and the form, as the app takes it (POST /api/admin/store/settings changes: only
 * the keys that change, nested). Throws an Error with a Turkish sentence for a value that isn't a number.
 */
export function changesOf(s, form) {
  const before = formOf(s);
  const out = {};
  const put = (key, v) => {
    const [a, b] = key.split('.');
    if (b) (out[a] ??= {})[b] = v;
    else out[a] = v;
  };
  for (const [key, val] of Object.entries(form)) {
    if (!(key in before) || val === before[key]) continue;
    const [a, b] = key.split('.');
    if (typeof before[key] === 'boolean') put(key, !!val);
    else if (a === 'limits' && MONEY_LIMITS.includes(b)) {
      const k = kurusIn(val);
      if (!Number.isFinite(k)) throw new Error(`${LIMIT_TR[b]}: tutar yazın (ör. 2.000 ya da 2000,50)`);
      if (k !== s.limits[b]) put(key, k);
    } else if (a === 'limits' || a === 'risk' || key === 'minAge' || key === 'orderTtlMin') {
      const n = Number(String(val).trim());
      if (!Number.isSafeInteger(n)) throw new Error(`${LIMIT_TR[b] ?? key}: tam sayı yazın`);
      if (n !== (b ? s[a][b] : s[a])) put(key, n);
    } else if (key === 'countries') {
      const list = String(val)
        .split(/[\s,;]+/)
        .map((x) => x.trim().toUpperCase())
        .filter(Boolean);
      if (list.join(',') !== s.countries.join(',')) put(key, list);
    } else put(key, String(val ?? '').trim());
  }
  return out;
}

/**
 * Sends a change to the app, asking what the app asks for: a fresh proof of who you are (step_up_required: `stepUp()`
 * resolves true once the panel's Kimliğimi doğrula succeeded), and a confirmation of a change that loosens a safeguard
 * (confirm_required: `confirmIt(message)` resolves true to send it again with confirm). `call(extra)` sends the request
 * with `extra` merged into its body. Resolves with the app's answer, or null when the person stopped.
 */
export async function sendWith(call, { stepUp, confirmIt }, extra = {}, tries = 0) {
  try {
    return await call(extra);
  } catch (e) {
    const code = e?.details?.app_code;
    if (code === 'step_up_required' && tries < 2) {
      if (!(await stepUp())) return null;
      return sendWith(call, { stepUp, confirmIt }, extra, tries + 1);
    }
    if (code === 'confirm_required' && !extra.confirm) {
      if (!(await confirmIt(e.message))) return null;
      return sendWith(call, { stepUp, confirmIt }, { ...extra, confirm: true }, tries);
    }
    throw e;
  }
}

/** A WhatsApp share address for a package link (the store's own words; the app turns WhatsApp links on separately). */
export const waShare = (link) => `https://wa.me/?text=${encodeURIComponent(`SimilarClub jeton paketi: ${link.coins.toLocaleString('tr-TR')} jeton, ${tl(link.priceKurus)}\n${link.url}`)}`;

/** The CSV the app sent, saved as a file (the browser's download). */
export function saveCsv(filename, csv) {
  // One byte-order mark (Excel reads Turkish letters with it): the app's CSV already starts with one.
  const blob = new Blob(['\ufeff', String(csv).replace(/^\ufeff/, '')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
