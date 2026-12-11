// The Uygulama pages' form rules, apart from the pages (no browser): Hediyeler's Global hediye box and Profil izi
// fields (web/gift-fields.js) and its İz türleri (web/mark-kinds.js: a kind's form, its overlay checked in the browser,
// the list's warnings, the gift form's kind without a picture and the kinds saved from it). What they check is what the
// app's server checks (its global-gifts.mjs, profile-mark-rules.mjs, mark-kinds.mjs), so a save the page lets through
// isn't refused there for a reason the page could have said, and the body sent is what the app reads.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

const gift: any = await import(new URL('../web/gift-fields.js', import.meta.url).href);
const kinds: any = await import(new URL('../web/mark-kinds.js', import.meta.url).href);

test('Global hediye kutusu: en düşük fiyatın altında işaretlenemez, işaretliyse kalkabilir; bağ hediyesi ve Koruma Kartında yok', () => {
  const min = 300_000;
  assert.deepEqual(gift.globalBox({ id: 'a1', price: 300_000, global: false, mark: null, min }), { hidden: false, disabled: false, hint: 'En az 300.000 jeton' });
  assert.deepEqual(gift.globalBox({ id: 'a1', price: 299_999, global: false, mark: null, min }), { hidden: false, disabled: true, hint: 'En az 300.000 jeton' });
  // A gift left under a minimum raised later: the box stays on and can come off.
  assert.deepEqual(gift.globalBox({ id: 'a1', price: 100_000, global: true, mark: null, min }), { hidden: false, disabled: false, hint: 'En az 300.000 jeton: bu fiyatla duyurulmaz' });
  assert.equal(gift.globalBox({ id: 'a1', price: 500_000, global: false, mark: { role: 'leave', kind: 'kaka' }, min }).disabled, true);
  for (const id of ['bag-kardes', 'koruma']) assert.equal(gift.globalBox({ id, price: 900_000, global: false, mark: null, min }).hidden, true, id);
  // The refusals the app's server would give, in its words; only when ticked now or the price moves.
  assert.equal(gift.globalProblem({ id: 'a1', price: 100_000, global: true, was: false, min }), 'Global hediye en az 300.000 jeton olmalı (bu 100.000 jeton)');
  assert.equal(gift.globalProblem({ id: 'a1', price: 100_000, global: true, was: true, priceChanged: true, min }), 'Global hediye en az 300.000 jeton olmalı (bu 100.000 jeton)');
  assert.equal(gift.globalProblem({ id: 'a1', price: 100_000, global: true, was: true, priceChanged: false, min }), null);
  assert.equal(gift.globalProblem({ id: undefined, price: 300_000, global: true, was: false, priceChanged: true, min }), null);
  assert.equal(gift.globalProblem({ id: 'a1', price: 100, global: false, was: true, min }), null);
  assert.match(gift.globalProblem({ id: 'k1', price: 900_000, global: true, was: true, mark: { role: 'leave', kind: 'kaka' }, min }), /Profil izi bırakan ya da temizleyen hediye global olamaz/);
  assert.match(gift.globalProblem({ id: 'bag-kanka', price: 900_000, global: true, min }), /Bağ hediyesi global olamaz/);
  assert.equal(gift.globalProblem({ id: 'koruma', price: 900_000, global: true, min }), 'Koruma Kartı global olamaz');
  // The list's note.
  assert.equal(gift.globalNote({ global: true, price: 100_000 }, min), 'duyurulmuyor: fiyat sınırın altında');
  assert.equal(gift.globalNote({ global: true, price: 300_000 }, min), null);
  assert.equal(gift.globalNote({ global: false, price: 1 }, min), null);
  assert.equal(gift.globalNote({ global: true, price: 1 }, undefined), null);
});

test('Profil izi alanları: yok / bırakır (tür, süre dakika ya da saat) / temizler (tür); yalnız değişen gönderilir', () => {
  assert.deepEqual(gift.markOf({ role: 'none', kind: '', amount: '', unit: 'hours' }), { mark: null });
  assert.deepEqual(gift.markOf({ role: 'leave', kind: ' Kaka ', amount: '', unit: 'hours' }), { mark: { role: 'leave', kind: 'kaka' } });
  // The time goes to the app's server in minutes (5–10.080), typed in hours (1–168) or minutes.
  assert.deepEqual(gift.markOf({ role: 'leave', kind: 'kirik-cam', amount: '24', unit: 'hours' }), { mark: { role: 'leave', kind: 'kirik-cam', minutes: 1440 } });
  assert.deepEqual(gift.markOf({ role: 'leave', kind: 'kartopu', amount: '90', unit: 'minutes' }), { mark: { role: 'leave', kind: 'kartopu', minutes: 90 } });
  assert.deepEqual(gift.markOf({ role: 'leave', kind: 'kaka', amount: '10080', unit: 'minutes' }).mark.minutes, 10_080);
  assert.deepEqual(gift.markOf({ role: 'leave', kind: 'kaka', amount: '5', unit: 'minutes' }).mark.minutes, 5);
  assert.deepEqual(gift.markOf({ role: 'clean', kind: 'kaka', amount: '5', unit: 'hours' }), { mark: { role: 'clean', kind: 'kaka' } });
  for (const amount of ['4', '10081', '1.5', '-5', '9x']) assert.match(gift.markOf({ role: 'leave', kind: 'kaka', amount, unit: 'minutes' }).error, /İzin süresi 5–10\.080 dakika arasında bir tam sayı olmalı \(boş: türün ya da Canlı ayarlardaki süre\)/, amount);
  for (const amount of ['0', '169', '1,5']) assert.match(gift.markOf({ role: 'leave', kind: 'kaka', amount, unit: 'hours' }).error, /İzin süresi 1–168 saat/, amount);
  for (const kind of ['', 'çamur', '1kaka', 'kaka kaka', 'kirik_cam', 'x'.repeat(25)]) assert.match(gift.markOf({ role: 'clean', kind, amount: '' }).error, /İz türü/, kind);
  assert.match(gift.markOf({ role: 'evet', kind: 'kaka' }).error, /geçersiz/);
  // An app server before kinds: hours as it took them (a time in minutes only came from a server that has them).
  assert.deepEqual(gift.markOf({ role: 'leave', kind: 'camur', amount: '12', unit: 'hours' }, { legacy: true }), { mark: { role: 'leave', kind: 'camur', hours: 12 } });
  assert.deepEqual(gift.markOf({ role: 'leave', kind: 'camur', amount: '90', unit: 'minutes' }, { legacy: true }), { mark: { role: 'leave', kind: 'camur', minutes: 90 } });
  assert.match(gift.markOf({ role: 'leave', kind: 'camur', amount: '169', unit: 'hours' }, { legacy: true }).error, /1–168 saat arasında bir tam sayı olmalı \(boş: Canlı ayarlardaki süre\)/);
  // The form from a rule: whole hours in hours, anything else in minutes; an older server's hours too.
  assert.deepEqual(gift.markForm({ role: 'leave', kind: 'kaka', hours: null, minutes: null }), { role: 'leave', kind: 'kaka', amount: '', unit: 'hours' });
  assert.deepEqual(gift.markForm({ role: 'leave', kind: 'kirik-cam', hours: 24, minutes: 1440 }), { role: 'leave', kind: 'kirik-cam', amount: '24', unit: 'hours' });
  assert.deepEqual(gift.markForm({ role: 'leave', kind: 'kartopu', hours: 2, minutes: 90 }), { role: 'leave', kind: 'kartopu', amount: '90', unit: 'minutes' });
  assert.deepEqual(gift.markForm({ role: 'leave', kind: 'kaka', hours: 12 }), { role: 'leave', kind: 'kaka', amount: '12', unit: 'hours' });
  assert.deepEqual(gift.markForm({ role: 'clean', kind: 'kaka', hours: null, minutes: null }), { role: 'clean', kind: 'kaka', amount: '', unit: 'hours' });
  assert.deepEqual(gift.markForm(null), { role: 'none', kind: '', amount: '', unit: 'hours' });
  // Back and forth: what the form shows is what it sends.
  for (const m of [{ role: 'leave', kind: 'a', hours: 2, minutes: 90 }, { role: 'leave', kind: 'a', hours: 168, minutes: 10_080 }, { role: 'leave', kind: 'a', hours: 1, minutes: 5 }]) {
    assert.equal(gift.sameMark(gift.markOf(gift.markForm(m)).mark, m), true, JSON.stringify(m));
  }
  // Rules compared in minutes: 90 and 120 minutes are both "2 hours" rounded up, and not the same.
  assert.equal(gift.sameMark({ role: 'leave', kind: 'kaka', hours: 2, minutes: 90 }, { role: 'leave', kind: 'kaka', hours: 2, minutes: 120 }), false);
  assert.equal(gift.sameMark({ role: 'leave', kind: 'kaka', hours: 24 }, { role: 'leave', kind: 'kaka', minutes: 1440 }), true);
  assert.equal(gift.sameMark({ role: 'leave', kind: 'kaka', hours: null, minutes: null }, { role: 'leave', kind: 'kaka' }), true);
  assert.equal(gift.sameMark({ role: 'clean', kind: 'kaka', hours: null, minutes: null }, { role: 'clean', kind: 'kaka' }), true);
  assert.equal(gift.sameMark(null, undefined), true);
  assert.equal(gift.sameMark({ role: 'leave', kind: 'kaka' }, { role: 'clean', kind: 'kaka' }), false);
  // In words, the kind by its name when İz türleri is read.
  const kinds = [
    { kind: 'kaka', name: 'Kaka İzi', minutes: null, enabled: true },
    { kind: 'kirik-cam', name: 'Kırık Cam', minutes: 60, enabled: true },
  ];
  assert.equal(gift.markText({ role: 'leave', kind: 'kaka', hours: 24 }), 'İz bırakır (kaka, 24 saat)');
  assert.equal(gift.markText({ role: 'leave', kind: 'kirik-cam', hours: 24, minutes: 1440 }, kinds), 'İz bırakır (Kırık Cam, 24 saat)');
  assert.equal(gift.markText({ role: 'leave', kind: 'kartopu', hours: 2, minutes: 90 }, kinds), 'İz bırakır (kartopu, 1 saat 30 dakika)');
  assert.equal(gift.markText({ role: 'leave', kind: 'kirik-cam', hours: null, minutes: null }, kinds), 'İz bırakır (Kırık Cam, türün süresi: 1 saat)');
  assert.equal(gift.markText({ role: 'leave', kind: 'kaka', hours: null, minutes: null }, kinds), 'İz bırakır (Kaka İzi, Canlı ayardaki süre)');
  assert.equal(gift.markText({ role: 'clean', kind: 'kirik-cam', hours: null }, kinds), 'İz temizler (Kırık Cam)');
  assert.equal(gift.markText(null), null);
  assert.deepEqual([45, 60, 90, 1440, 2880, 10_080].map(gift.durationText), ['45 dakika', '1 saat', '1 saat 30 dakika', '24 saat', '2 gün', '7 gün']);
  // A new gift sends both; one that exists only what changed (Kaka's rule as in the app, Terlik Geldi!'s 24 hours: nothing).
  assert.deepEqual(gift.extraFields(undefined, { global: true, mark: null }), { global: true, mark: null });
  const kaka = { id: 'k1', global: false, mark: { role: 'leave', kind: 'kaka', hours: null, minutes: null } };
  assert.deepEqual(gift.extraFields(kaka, { global: false, mark: { role: 'leave', kind: 'kaka' } }), {});
  assert.deepEqual(gift.extraFields(kaka, { global: false, mark: { role: 'leave', kind: 'kaka', minutes: 360 } }), { mark: { role: 'leave', kind: 'kaka', minutes: 360 } });
  assert.deepEqual(gift.extraFields(kaka, { global: false, mark: null }), { mark: null });
  const terlik = { id: 'p8', global: false, mark: { role: 'leave', kind: 'kirik-cam', hours: 24, minutes: 1440 } };
  assert.deepEqual(gift.extraFields(terlik, { global: false, mark: gift.markOf({ role: 'leave', kind: 'kirik-cam', amount: '24', unit: 'hours' }).mark }), {});
  assert.deepEqual(gift.extraFields(terlik, { global: false, mark: gift.markOf({ role: 'leave', kind: 'kirik-cam', amount: '1450', unit: 'minutes' }).mark }), { mark: { role: 'leave', kind: 'kirik-cam', minutes: 1450 } });
  assert.deepEqual(gift.extraFields({ id: 'a1', global: true, mark: null }, { global: false, mark: null }), { global: false });
  assert.deepEqual(gift.extraFields({ id: 'a1', global: false, mark: null }, { global: true, mark: null }), { global: true });
  assert.equal(gift.plainOnly('bag-cift'), true);
  assert.equal(gift.plainOnly('koruma'), true);
  assert.equal(gift.plainOnly('k1'), false);
});

test('raflar: Kutlama artık Muzip, İkili artık Çift; kimlikler aynı', () => {
  assert.deepEqual(gift.SHELVES.map(([id]: [string, string]) => id), ['hot', 'couple', 'family', 'gameplay', 'privilege', 'rank']);
  // Rütbe shelf (the app's custom-gifts.mjs): the tiers' names as the server says them, else the compiled ones.
  assert.equal(gift.rankName(3), 'Kont');
  assert.equal(gift.rankName(3, [{ level: 3, name: 'Paşa' }]), 'Paşa');
  assert.equal(gift.rankName(9), 'Rütbe 9');
  const name = Object.fromEntries(gift.SHELVES);
  assert.equal(name.gameplay, 'Muzip');
  assert.equal(name.couple, 'Çift');
  assert.ok(!gift.SHELVES.some(([, n]: [string, string]) => n === 'Kutlama' || n === 'İkili'));
});

test('İz türü seçimi: listeden, kapalı tür uyarıyla; olmayan tür uygulamanın cümlesiyle; temizleyeni olmayan iz uyarılır', () => {
  const kinds = [
    { kind: 'kaka', name: 'Kaka İzi', minutes: null, enabled: true },
    { kind: 'kirik-cam', name: 'Kırık Cam', minutes: 1440, enabled: true },
    { kind: 'camur', name: 'Çamur', minutes: 60, enabled: false },
  ];
  assert.deepEqual(gift.kindOptions(kinds, 'kaka'), [
    { value: 'kaka', label: 'Kaka İzi (kaka)' },
    { value: 'kirik-cam', label: 'Kırık Cam (kirik-cam)' },
    { value: 'camur', label: 'Çamur (camur) · kapalı' },
  ]);
  // A rule naming a word the list lacks (a database edit): kept on top, said so; nothing else hidden.
  assert.deepEqual(gift.kindOptions(kinds, 'domates')[0], { value: 'domates', label: 'domates (İz türlerinde yok)' });
  assert.equal(gift.kindOptions(null, '').length, 0);
  // A changed rule must name a kind there is (the app refuses otherwise, in these words); none for "no rule" or no list.
  assert.equal(gift.unknownKind({ role: 'leave', kind: 'domates' }, kinds), `"domates" diye bir iz türü yok: önce Hediyeler › İz türleri'nden bu türü ekleyin`);
  assert.equal(gift.unknownKind({ role: 'clean', kind: 'camur' }, kinds), null);
  assert.equal(gift.unknownKind(null, kinds), null);
  assert.equal(gift.unknownKind({ role: 'leave', kind: 'domates' }, null), null);
  const gifts = [
    { id: 'k1', name: 'Kaka Şakası', enabled: true, mark: { role: 'leave', kind: 'kaka' } },
    { id: 'k2', name: 'Temizlik Suyu', enabled: true, mark: { role: 'clean', kind: 'kaka' } },
    { id: 'p8', name: 'Terlik Geldi!', enabled: true, mark: { role: 'leave', kind: 'kirik-cam', minutes: 1440 } },
    { id: 'a7', name: 'Cam Tamiri', enabled: false, mark: { role: 'clean', kind: 'kirik-cam' } },
  ];
  assert.deepEqual(gift.markWarnings({ role: 'leave', kind: 'kaka' }, { kinds, gifts, self: 'k1' }), []);
  // The cleaner is off the shelves: nobody can send it.
  assert.deepEqual(gift.markWarnings({ role: 'leave', kind: 'kirik-cam' }, { kinds, gifts, self: 'p8' }), ['Bu türü temizleyen hediye rafta değil (Cam Tamiri): kimse gönderemez.']);
  // Temizlik Suyu made to leave Kaka İzi: its own cleaning rule now doesn't count.
  assert.match(gift.markWarnings({ role: 'leave', kind: 'kaka' }, { kinds, gifts, self: 'k2' })[0], /^Bu türü temizleyen hediye yok: iz yalnız süresi bitince/);
  assert.match(gift.markWarnings({ role: 'leave', kind: 'kaka' }, { kinds, gifts: [], self: undefined })[0], /temizleyen hediye yok/);
  // A turned-off kind: the gift goes as a plain one.
  assert.match(gift.markWarnings({ role: 'clean', kind: 'camur' }, { kinds, gifts })[0], /^Bu tür kapalı: hediye düz hediye gibi gider/);
  assert.deepEqual(gift.markWarnings(null, { kinds, gifts }), []);
});

test('iz fiyat kuralı: temizleyen, bırakandan pahalı; uygulamanın cümlesi aynen', () => {
  const gifts = [
    { id: 'p8', name: 'Terlik Geldi!', price: 1299, mark: { role: 'leave', kind: 'kirik-cam' } },
    { id: 'a7', name: 'Cam Tamiri', price: 1299, mark: { role: 'clean', kind: 'kirik-cam' } },
    { id: 'k1', name: 'Kaka Şakası', price: 999, mark: { role: 'leave', kind: 'kaka' } },
    { id: 'k2', name: 'Temizlik Suyu', price: 1999, mark: { role: 'clean', kind: 'kaka' } },
    { id: 'g1', name: 'Gül', price: 10, mark: null },
  ];
  assert.equal(gift.markPriceProblem(gifts, 'a7'), 'Cam Tamiri izi temizlediği için onu bırakan hediyelerden pahalı olmalı: Terlik Geldi! 1.299 jeton, bu 1.299 jeton.');
  assert.equal(gift.markPriceProblem(gifts, 'p8'), 'Terlik Geldi! iz bıraktığı için onu temizleyen hediyelerden ucuz olmalı: Cam Tamiri 1.299 jeton, bu 1.299 jeton.');
  assert.equal(gift.markPriceProblem(gifts, 'k1'), null);
  assert.equal(gift.markPriceProblem(gifts, 'g1'), null);
  assert.equal(gift.markPriceProblem(gifts.map((g) => (g.id === 'a7' ? { ...g, price: 1300 } : g)), 'a7'), null);
  // A kind with only a leaving gift (Kar Topu): nothing to compare.
  assert.equal(gift.markPriceProblem([{ id: 'a3', name: 'Kar Topu', price: 299, mark: { role: 'leave', kind: 'kartopu' } }], 'a3'), null);
});

test('İz türleri: anahtar addan, form, kaydedilecek gövde (yalnız değişen), uygulamanın ret cümleleri', () => {
  assert.equal(kinds.kindsMissing({ status: 403 }), true);
  assert.equal(kinds.kindsMissing({ status: 404 }), true);
  assert.equal(kinds.kindsMissing({ status: 502 }), false);
  assert.equal(kinds.kindsMissing(null), false);
  assert.equal(kinds.keyFromName('Kırık Cam'), 'kirik-cam');
  assert.equal(kinds.keyFromName('Çamur Bombası'), 'camur-bombasi');
  assert.equal(kinds.keyFromName('Köpük Banyosu!'), 'kopuk-banyosu');
  assert.equal(kinds.keyFromName('  12 İz  '), 'iz');
  assert.equal(kinds.keyFromName('ŞIĞ ÜÖ'), 'sig-uo');
  for (const name of ['Çok Uzun Bir İz Türünün Adı Burada', 'a_b c', 'Kaka İzi', '!!!', '']) {
    const key = kinds.keyFromName(name);
    assert.ok(key === '' || gift.KIND.test(key), `${name} → ${key}`);
  }
  assert.deepEqual(kinds.kindForm(undefined), { kind: '', name: '', amount: '', unit: 'hours', stack: 'refresh', enabled: true });
  const camur = { kind: 'camur', name: 'Çamur', minutes: 90, stack: 'replace', enabled: false, art: null, gifts: [] };
  assert.deepEqual(kinds.kindForm(camur), { kind: 'camur', name: 'Çamur', amount: '90', unit: 'minutes', stack: 'replace', enabled: false });
  assert.deepEqual(kinds.kindForm({ ...camur, minutes: 1440, stack: 'x' }), { kind: 'camur', name: 'Çamur', amount: '24', unit: 'hours', stack: 'refresh', enabled: false });
  // A new kind: the whole body; time and the rest as the app takes them.
  const taken = [camur, { kind: 'kaka', name: 'Kaka İzi' }];
  assert.deepEqual(kinds.kindBody({ kind: 'kopuk', name: '  Köpük   Banyosu ', amount: '', unit: 'hours', stack: 'refresh', enabled: true }, undefined, { taken }), {
    body: { kind: 'kopuk', name: 'Köpük Banyosu', stack: 'refresh', enabled: true },
    changed: true,
  });
  assert.deepEqual(kinds.kindBody({ kind: 'kopuk', name: 'Köpük', amount: '2', unit: 'hours', stack: 'replace', enabled: false }, undefined, { taken }).body, { kind: 'kopuk', name: 'Köpük', minutes: 120, stack: 'replace', enabled: false });
  const no = (f: object, k?: object) => kinds.kindBody({ kind: 'kopuk', name: 'Köpük', amount: '', unit: 'hours', stack: 'refresh', enabled: true, ...f }, k, { taken }).error;
  // Capitals are made small, as the app does.
  assert.equal(kinds.kindBody({ kind: ' Kopuk ', name: 'Köpük', amount: '', unit: 'hours' }, undefined, { taken }).body.kind, 'kopuk');
  for (const kind of ['köpük', 'kopuk_banyo', '1kopuk', 'kopuk banyo', '']) assert.equal(no({ kind }), 'Tür anahtarı küçük harf, rakam ve tireyle kısa bir kelime olmalı (ör. kirik-cam, camur); boşluk ve alt çizgi olmaz', kind);
  for (const name of ['', '   ', 'x'.repeat(25), '<b>Köpük</b>']) assert.equal(no({ name }), 'İzin adı 1–24 harf olmalı (ör. Kırık Cam)', name);
  assert.equal(no({ kind: 'camur' }), '"camur" türü zaten var (Çamur); onu düzenleyin');
  assert.equal(no({ amount: '4', unit: 'minutes' }), 'Süre 5–10.080 dakika arasında bir tam sayı olmalı (boş: Canlı ayarlardaki süre)');
  assert.equal(no({ amount: '169', unit: 'hours' }), 'Süre 1–168 saat arasında bir tam sayı olmalı (boş: Canlı ayarlardaki süre)');
  // A change: its key and only what changed (a time taken off is null: the Canlı ayar's again); nothing changed: nothing to send.
  const same = kinds.kindBody(kinds.kindForm(camur), camur);
  assert.deepEqual(same, { body: { kind: 'camur' }, changed: false });
  assert.deepEqual(kinds.kindBody({ ...kinds.kindForm(camur), name: 'Çamur Topu', amount: '' }, camur), { body: { kind: 'camur', name: 'Çamur Topu', minutes: null }, changed: true });
  assert.deepEqual(kinds.kindBody({ ...kinds.kindForm(camur), stack: 'refresh', enabled: true }, camur).body, { kind: 'camur', stack: 'refresh', enabled: true });
  // The key of a kind being changed is never sent changed, nor checked as taken.
  assert.deepEqual(kinds.kindBody({ ...kinds.kindForm(camur), kind: 'baska' }, camur, { taken }), { body: { kind: 'camur' }, changed: false });
});

test('İz türleri listesi: süre, hediyeleri, uyarılar, silinebilirlik; telefonların çizdiği resim', () => {
  assert.equal(kinds.kindTime({ minutes: 1440 }, 24), '24 saat');
  assert.equal(kinds.kindTime({ minutes: null }, 24), 'Canlı ayar: 24 saat');
  assert.equal(kinds.kindTime({ minutes: null }, 0), 'Canlı ayar: kapalı');
  const cam = {
    kind: 'kirik-cam',
    name: 'Kırık Cam',
    enabled: true,
    art: { url: '/api/app/media/f/markart/u/x.png', checked: true },
    gifts: [
      { id: 'p8', name: 'Terlik Geldi!', role: 'leave', minutes: 1440, enabled: true },
      { id: 'a7', name: 'Cam Tamiri', role: 'clean', enabled: true },
    ],
  };
  const s = kinds.kindSummary(cam);
  assert.deepEqual([s.leave.map((g: { id: string }) => g.id), s.clean.map((g: { id: string }) => g.id), s.warn, s.deletable], [['p8'], ['a7'], [], false]);
  assert.deepEqual(kinds.kindSummary({ ...cam, gifts: [cam.gifts[0]] }).warn, ['Temizleyen hediye yok: iz yalnız süresi bitince ya da yönetim kaldırınca kalkar']);
  assert.deepEqual(kinds.kindSummary({ ...cam, gifts: [cam.gifts[0], { ...cam.gifts[1], enabled: false }] }).warn, ['Temizleyen hediye rafta değil: kimse temizleyemez']);
  assert.deepEqual(kinds.kindSummary({ ...cam, enabled: false }).warn, ['Kapalı: hediyeleri düz hediye gibi gider']);
  assert.deepEqual(kinds.kindSummary({ ...cam, gifts: [], art: { url: 'x', checked: false } }), { leave: [], clean: [], warn: ['Resim denetlenmedi: telefonlara gitmez'], deletable: true });
  // What phones draw: a checked overlay alone; else the app's own (Kaka İzi with its badge); else the badge.
  assert.deepEqual(kinds.layerOf(cam), { art: '/api/app/media/f/markart/u/x.png', compiled: null, badge: false, text: 'Yüklenen resim' });
  assert.deepEqual(kinds.layerOf({ kind: 'kaka', art: { url: 'x', checked: false } }), { art: null, compiled: 'kaka', badge: true, text: 'Uygulamanın kendi resmi' });
  assert.deepEqual(kinds.layerOf({ kind: 'kirik-cam', art: null }), { art: null, compiled: 'kirik-cam', badge: false, text: 'Uygulamanın kendi resmi' });
  assert.deepEqual(kinds.layerOf({ kind: 'kartopu', art: null }), { art: null, compiled: null, badge: true, text: 'Resim yok: hediyenin rozeti' });
  // The preview's faces are the app's (iz-onizleme.tsx: seats 30, 52, 96, 112; card 78; profile 96).
  assert.deepEqual(kinds.FACES.map((f: { size: number }) => f.size), [30, 52, 78, 96, 112]);
  assert.deepEqual(kinds.badgeBox(96), { size: 31, left: 60 - (31 / 96) * 50, top: 63 - (31 / 96) * 50 });
  assert.equal(kinds.badgeBox(30).size, 14);
  assert.equal(kinds.frameBox(96, 0.36), 133);
});

test('hediye formunda iz türü: resmi yoksa ne görünür (Resim yükle notu); formdan kaydedilen tür liste okunana kadar seçimde', () => {
  // The line under the kind when phones draw no uploaded picture: what shows instead (the app's own, else the badge).
  assert.equal(kinds.artNote({ kind: 'kartopu', name: 'kartopu', art: null }), 'Bu türe şeffaf iz resmi yüklenmemiş: profilde hediyenin küçük rozeti görünür.');
  assert.equal(kinds.artNote({ kind: 'kaka', name: 'Kaka İzi', art: null }), 'Bu türe şeffaf iz resmi yüklenmemiş: profilde uygulamanın kendi resmi görünür.');
  assert.equal(kinds.artNote({ kind: 'camur', art: { url: 'x.png', checked: false } }), 'Bu türün resmi denetlenmedi: telefonlara gitmez, profilde hediyenin küçük rozeti görünür.');
  assert.equal(kinds.artNote({ kind: 'kirik-cam', art: { url: 'x.png', checked: false } }), 'Bu türün resmi denetlenmedi: telefonlara gitmez, profilde uygulamanın kendi resmi görünür.');
  // A checked picture (or one from an app server that doesn't say): nothing to say; no kind chosen: nothing either.
  assert.equal(kinds.artNote({ kind: 'kirik-cam', art: { url: 'x.png', checked: true } }), null);
  assert.equal(kinds.artNote({ kind: 'camur', art: { url: 'x.png' } }), null);
  assert.equal(kinds.artNote(undefined), null);
  assert.equal(kinds.artNote({ kind: '' }), null);

  const list = [
    { kind: 'kaka', name: 'Kaka İzi', art: null, updatedAt: '2026-11-20T09:00:00.000Z' },
    { kind: 'kartopu', name: 'kartopu', art: null, updatedAt: null },
  ];
  // A kind added from the gift form ("+ Yeni iz türü"): in the select at once, the list's order kept, it last.
  const kopuk = { kind: 'kopuk-banyosu', name: 'Köpük Banyosu', art: { url: 'k.png', checked: true }, updatedAt: '2026-11-20T15:00:00.000Z' };
  assert.deepEqual(kinds.withKinds(list, [kopuk]).map((k: { kind: string }) => k.kind), ['kaka', 'kartopu', 'kopuk-banyosu']);
  assert.deepEqual(kinds.pendingKinds(list, [kopuk]), [kopuk]);
  // Its picture uploaded from there ("Resim yükle"): the answer replaces the older row until the list is read again.
  const kaka = { ...list[0], art: { url: 'kaka.png', checked: true }, updatedAt: '2026-11-20T15:05:00.000Z' };
  assert.equal(kinds.withKinds(list, [kaka])[0].art.url, 'kaka.png');
  assert.equal(kinds.artNote(kinds.withKinds(list, [kaka])[0]), null);
  // The list read again has both: nothing is pending, the list is what shows (a later change there wins too).
  const fresh = [{ ...kaka }, list[1], { ...kopuk, name: 'Köpük', updatedAt: '2026-11-20T15:10:00.000Z' }];
  assert.deepEqual(kinds.pendingKinds(fresh, [kopuk, kaka]), []);
  assert.deepEqual(kinds.withKinds(fresh, [kopuk, kaka]), fresh);
  // A saved row with no time (an older answer) doesn't replace the list's.
  assert.equal(kinds.withKinds(list, [{ kind: 'kartopu', name: 'eski', updatedAt: null }])[1].name, 'kartopu');
  // No list (not read, or an app server before kinds): only what was saved; junk is left out.
  assert.deepEqual(kinds.withKinds(null, [kopuk, null, { name: 'anahtarsız' }]), [kopuk]);
  assert.deepEqual(kinds.withKinds(list), list);
  assert.notEqual(kinds.withKinds(list), list);
});

/** A PNG's first bytes: signature, IHDR (colour `type`), the chunks named, IDAT. */
function png(w: number, h: number, type: number, chunks: string[] = []) {
  const chunk = (name: string, data = Buffer.alloc(0)) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(name, 'latin1'), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = type;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...chunks.map((c) => chunk(c, Buffer.alloc(8))), chunk('IDAT', Buffer.alloc(10))]));
}
/** A WebP's first bytes: RIFF, WEBP, then a VP8X (flags), VP8L or VP8 header of w × h. */
function webp(kind: 'VP8X' | 'VP8L' | 'VP8 ', w: number, h: number, flags = 0) {
  const b = Buffer.alloc(40);
  b.write('RIFF', 0, 'latin1');
  b.write('WEBP', 8, 'latin1');
  b.write(kind, 12, 'latin1');
  if (kind === 'VP8X') {
    b[20] = flags;
    b.writeUIntLE(w - 1, 24, 3);
    b.writeUIntLE(h - 1, 27, 3);
  } else if (kind === 'VP8L') {
    b[20] = 0x2f;
    b.writeUInt32LE(((w - 1) | ((h - 1) << 14) | (flags << 28)) >>> 0, 21);
  } else {
    b.writeUIntBE(0x9d012a, 23, 3);
    b.writeUInt16LE(w, 26);
    b.writeUInt16LE(h, 28);
  }
  return new Uint8Array(b);
}

test('iz resmi tarayıcıda: başlık, saydamlık ve yüz payı uygulamanınki gibi ölçülür; ret cümleleri aynen; yüzü kapatabilir', () => {
  assert.deepEqual(kinds.artInfo(png(512, 512, 6)), { type: 'png', width: 512, height: 512, alpha: true, animated: false });
  assert.deepEqual(kinds.artInfo(png(512, 512, 2)), { type: 'png', width: 512, height: 512, alpha: false, animated: false });
  assert.deepEqual(kinds.artInfo(png(300, 300, 3, ['tRNS'])), { type: 'png', width: 300, height: 300, alpha: true, animated: false });
  assert.deepEqual(kinds.artInfo(png(512, 512, 6, ['acTL'])).animated, true);
  assert.deepEqual(kinds.artInfo(webp('VP8X', 1024, 1024, 0x10)), { type: 'webp', width: 1024, height: 1024, alpha: true, animated: false });
  assert.deepEqual(kinds.artInfo(webp('VP8X', 512, 512, 0x12)), { type: 'webp', width: 512, height: 512, alpha: true, animated: true });
  assert.deepEqual(kinds.artInfo(webp('VP8L', 600, 600, 1)), { type: 'webp', width: 600, height: 600, alpha: true, animated: false });
  assert.deepEqual(kinds.artInfo(webp('VP8 ', 512, 512)), { type: 'webp', width: 512, height: 512, alpha: false, animated: false });
  assert.equal(kinds.artInfo(new Uint8Array(Buffer.from('GIF89a' + ' '.repeat(40)))), null);
  // The pixels: fully clear, a full disk over the face, a ring at the edges (Kırık Cam's cracks), as the checker counts them.
  const N = 100;
  const draw = (alphaAt: (x: number, y: number) => number) => {
    const px = new Uint8ClampedArray(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px[(y * N + x) * 4 + 3] = alphaAt(x, y);
    return px;
  };
  const c = (N - 1) / 2;
  const r = (x: number, y: number) => Math.hypot(x - c, y - c);
  assert.deepEqual(kinds.artStats(draw(() => 0), N, N), { clear: 1, face: 0 });
  assert.deepEqual(kinds.artStats(draw(() => 255), N, N), { clear: 0, face: 1 });
  const disk = kinds.artStats(draw((x, y) => (r(x, y) <= 30 ? 255 : 0)), N, N);
  assert.equal(disk.face, 1);
  assert.ok(Math.abs(disk.clear - (1 - (Math.PI * 30 * 30) / (N * N))) < 0.01, String(disk.clear));
  const ring = kinds.artStats(draw((x, y) => (r(x, y) >= 40 ? 200 : 0)), N, N);
  assert.equal(ring.face, 0);
  // Half opaque or less doesn't cover the face (alpha 127), yet isn't clear either.
  assert.deepEqual(kinds.artStats(draw(() => 127), N, N), { clear: 0, face: 0 });
  // The app's sentences (profile-mark-rules.mjs markArtProblem), in its order.
  const ok = { type: 'png', width: 512, height: 512, alpha: true, animated: false };
  const problem = (x: object) => kinds.artProblem({ bytes: 1000, info: ok, stats: { clear: 0.5, face: 0.1 }, ...x });
  assert.equal(problem({}), null);
  assert.equal(problem({ stats: undefined }), null);
  assert.equal(problem({ bytes: 11 * 1024 * 1024 }), 'İz resmi en çok 10 MB olabilir (bu 11 MB)');
  assert.equal(problem({ bytes: 3 * 1024 * 1024 }), null, 'tasarımcının 2,6 MB’lık PNG’si geçer');
  assert.equal(problem({ info: null }), 'İz resmi PNG ya da WebP olmalı');
  assert.equal(problem({ info: { ...ok, animated: true } }), 'İz resmi hareketsiz olmalı: hareketli PNG ya da WebP değil, tek kare bir resim yükleyin');
  assert.equal(problem({ info: { ...ok, height: 400 } }), 'İz resmi kare olmalı (bu 512 × 400); 512 × 512 önerilir');
  assert.equal(problem({ info: { ...ok, width: 512, height: 515 } }), null);
  assert.equal(problem({ info: { ...ok, width: 200, height: 200 } }), 'İz resmi 256–2048 piksel olmalı (bu 200 × 200); 512 × 512 önerilir');
  assert.equal(problem({ info: { ...ok, alpha: false } }), 'İz resminde saydamlık yok: arka planı tam saydam (alfa 0) bir PNG ya da WebP yükleyin');
  // Over the whole photo, face included (ice over the face), or faint all over: the app takes it (20 Nov 2026).
  assert.equal(problem({ stats: { clear: 0, face: 1 } }), null);
  assert.equal(problem({ stats: { clear: 0.2, face: 0.64 } }), null);
  // The app's limits, when it gives them, win over the page's own.
  assert.equal(kinds.artProblem({ bytes: 3 * 1024 * 1024, info: ok, stats: null }, { ...kinds.LIMITS, bytes: 2 * 1024 * 1024 }), 'İz resmi en çok 2 MB olabilir (bu 3 MB)');
  // Turkish endings after a number, as it is read: bir, iki, üç…; on, yirmi, otuz…; yüz.
  const ends = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => [n, kinds.possessiveEnd(n)]));
  assert.deepEqual(ends, { 0: 'ı', 1: 'i', 2: 'si', 3: 'ü', 4: 'ü', 5: 'i', 6: 'sı', 7: 'si', 8: 'i', 9: 'u', 10: 'u', 14: 'ü', 20: 'si', 30: 'u', 40: 'ı', 50: 'si', 60: 'ı', 70: 'i', 80: 'i', 90: 'ı', 100: 'ü' });
  assert.equal(kinds.pctOf(0.14), "%14'ü");
  assert.equal(kinds.artLine({ px: 512, bytes: 69_156, stats: { clear: 0.78, face: 0 } }), '512 px · 68 KB · %78 saydam · yüz %0 dolu');
});

test("İz resmi cümleleri uygulamanınkiyle harfi harfine aynı (uygulamanın deposu yanındaysa)", async (t) => {
  // The app's profile-mark-rules.mjs is pure (no database): its markArtProblem against artProblem for the same picture.
  const { existsSync } = await import('node:fs');
  const { dirname, join, resolve } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const file = join(process.env.FC_APP_REPO ?? resolve(root, '..', 'cix'), 'server', 'api', 'profile-mark-rules.mjs');
  if (!existsSync(file)) return t.skip(`uygulamanın deposu yok: ${file}`);
  const app: any = await import(pathToFileURL(file).href);
  const info = { type: 'png', width: 512, height: 512, alpha: true, animated: false };
  const L = { ...kinds.LIMITS, clearMin: app.MARK_ART.clearMin, faceMax: app.MARK_ART.faceMax, minPx: app.MARK_ART.minPx, maxPx: app.MARK_ART.maxPx };
  for (const stats of [{ clear: 0, face: 0 }, { clear: 0.2, face: 0 }, { clear: 0.5, face: 0.64 }, { clear: 0.5, face: 0.21 }, { clear: 0.5, face: 0.1 }]) {
    assert.equal(kinds.artProblem({ bytes: 1000, info, stats: { ...stats, frames: 1 } }, L), app.markArtProblem(info, { ...stats, frames: 1 }), JSON.stringify(stats));
  }
  for (const x of [{ ...info, height: 400 }, { ...info, width: 200, height: 200 }, { ...info, alpha: false }, { ...info, animated: true }]) assert.equal(kinds.artProblem({ bytes: 1000, info: x, stats: null }, L), app.markArtProblem(x, null));
  for (let n = 0; n <= 100; n++) assert.equal(kinds.possessiveEnd(n), app.possessiveEnd(n), `%${n}`);
});

// Hediyeler › Bağ işaretleri (web/bond-looks.js): what each level shows, and what the editor saves.
const bondLooks: any = await import(new URL('../web/bond-looks.js', import.meta.url).href);

test('Bağ işaretleri: tasarımı olmayan seviye bir alttakini gösterir; kaydet yalnız değişeni gönderir', () => {
  const looks = [
    { kind: 'cift', level: 3, art: { url: 'a3' }, motion: null, size: 1.5 },
    { kind: 'cift', level: 10, art: null, motion: { url: 'm10' }, size: 2 },
    { kind: 'kanka', level: 1, art: { url: 'k1' }, motion: null, size: 1 },
  ];
  const rows = bondLooks.levelRows(looks, 'cift', 20);
  assert.equal(rows.length, 20);
  assert.equal(rows[0].shows, null);
  assert.equal(bondLooks.showsText(rows[0]), 'Uygulamanın kendi işareti (İnce halka)');
  assert.equal(bondLooks.showsText(rows[2]), 'Bu seviyenin kendi tasarımı');
  assert.equal(bondLooks.showsText(rows[8]), 'Lv3 tasarımı devam ediyor');
  assert.equal(rows[19].from, 10);
  assert.equal(bondLooks.showsText(bondLooks.levelRows([], 'abla', 20)[15], 'abla'), 'Uygulamanın kendi simgesi (8/10)');
  // The app's own picture of every kind and level is in the panel.
  for (const kind of [...bondLooks.EMBLEM_KINDS, 'cift', 'kalp']) for (let lv = 1; lv <= 20; lv++) assert.ok(existsSync(new URL(`../web${bondLooks.ownMark(kind, lv)}`, import.meta.url)), `${kind} Lv${lv}`);
  assert.deepEqual(bondLooks.designedCount(looks), { cift: 2, kanka: 1 });
  const was = looks[0];
  assert.equal(bondLooks.saveBody('cift', 3, was, { art: 'a3', motion: null, size: 1.5 }), null, 'değişiklik yok');
  assert.deepEqual(bondLooks.saveBody('cift', 3, was, { art: 'a3', motion: 'm3', size: 1.5 }), { kind: 'cift', level: 3, motion: 'm3' });
  assert.deepEqual(bondLooks.saveBody('cift', 3, was, { art: null, motion: 'm3', size: 2 }), { kind: 'cift', level: 3, art: null, motion: 'm3', size: 2 });
  assert.deepEqual(bondLooks.saveBody('cift', 4, null, { art: 'a4', motion: null, size: 1 }), { kind: 'cift', level: 4, art: 'a4', size: 1 });
  assert.match(bondLooks.saveBody('cift', 4, null, { art: null, motion: null, size: 1 }).error, /durağan resim ya da hareketli/);
  assert.equal(bondLooks.sizeText(1.5), '1,5×');
});

// Yakında (the app server's soon, 22 Nov 2026): the gifts page shows it and turns it on or off for every gift (admins'
// own too since 4 Dec 2026; a new one too since 7 Dec 2026); a bond gift's shelf is Aile ve Dost or Çift.
test('Hediyeler sayfası: Yakında seçimi ve bağ hediyesinin rafı', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-gifts.js', import.meta.url), 'utf8');
  assert.match(page, /if \(!!v\.soon !== \(gift\.soon === true\)\) patch\.soon = !!v\.soon;/);
  // Yeni hediyede de (7 Dec 2026): created off the shelf, then made Yakında and put back as chosen.
  assert.match(page, /\$\{html`<label class="field inline wide"><span><b>Yakında<\/b>/);
  assert.match(page, /\.\.\.\(soon \? \{ enabled: false \} : \{\}\)/);
  assert.match(page, /await post\('\/api\/app\/gifts\/update', \{ id, soon: true, \.\.\.\(fields\.enabled \? \{ enabled: true \} : \{\}\) \}\);/);
  // Süzgeç: Yakında olanlar (7 Dec 2026), kaç tane olduğu düğmede.
  assert.match(page, /\['soon', 'Yakında'\]/);
  assert.match(page, /\(k === 'soon' && g\.soon === true\)/);
  assert.match(page, /<b>Yakında<\/b> \(rafta soluk görünür, üstünde "Yakında" yazar, gönderilemez/);
  assert.match(page, /\$\{g\.soon \? html` <\$\{Badge\} s="passive" label="Yakında" \/>` : ''\}/);
  assert.match(page, /isBondGift\(gift\) \? CATS\.filter\(\(\[k\]\) => k === 'family' \|\| k === 'couple'\) : app \? CATS\.filter\(\(\[k\]\) => k !== 'rank'\) : CATS/);
});

// Uygulama › Aileler (web/family-view.js, the app's family-admin.mjs, Aile Faz 1): the list's query and warnings, the
// history in plain words (never an account's internal id), the overview's cards, and the bodies of the three changes
// with the app's own checks.
const family: any = await import(new URL('../web/family-view.js', import.meta.url).href);

test('Aileler: liste sorgusu, sayfalar, uyarılar (vekil reis, dağılıyor, reis 15+ gün görünmedi), rütbe/durum/katılım adları', () => {
  assert.equal(family.listQuery({}), '/api/app/families');
  assert.equal(family.listQuery({ q: '  Kartal ', status: 'restricted', issue: true }, 100), '/api/app/families?q=Kartal&status=restricted&issue=1&offset=100');
  assert.equal(family.listQuery({ q: '1048 2930', status: 'hepsi' }), '/api/app/families?q=1048+2930', 'bilinmeyen durum gönderilmez');
  assert.deepEqual(family.appendRows([{ id: '1' }, { id: '2' }], [{ id: '2' }, { id: '3' }]).map((f: any) => f.id), ['1', '2', '3'], 'sayfalar kayınca aynı aile iki kez görünmez');
  const now = Date.parse('2026-11-29T12:00:00.000Z');
  const row = { leaderIssue: 'acting', disbandAt: '2026-11-30T09:30:00.000Z', leader: { name: 'Ayşe', no: '10482930', seenAt: '2026-11-10T12:00:00.000Z' } };
  assert.deepEqual(family.warnings(row, now).map((w: any) => [w.key, w.label, w.tone]), [
    ['acting', 'Vekil reis', 'warn'],
    ['disband', 'Dağılıyor: 30.11.2026 12:30', 'bad'],
    ['unseen', 'Reis 19 gündür görünmedi', 'warn'],
  ]);
  assert.deepEqual(family.warnings({ leaderIssue: null, disbandAt: null, leader: { seenAt: '2026-11-15T12:00:01.000Z' } }, now), [], '15 günden az: sorun değil');
  assert.equal(family.warnings({ leader: { seenAt: '2026-11-14T12:00:00.000Z' } }, now)[0].label, 'Reis 15 gündür görünmedi');
  assert.deepEqual(family.warnings({ leader: { seenAt: null } }, now), [], 'hiç görünmeyen: uygulamanın listesi gibi sorun sayılmaz');
  assert.deepEqual(family.RANKS.map(([k]: [string]) => k), ['reis', 'yardimci', 'yonetici', 'kidemli', 'uye']);
  assert.deepEqual(family.RANKS.map(([, l]: [string, string]) => l), ['Aile Reisi', 'Reis Yardımcısı', 'Aile Yöneticisi', 'Kıdemli Üye', 'Aile Üyesi']);
  assert.deepEqual(family.STATUSES.map(([k, l]: [string, string]) => `${k}:${l}`), ['active:Açık', 'restricted:Kısıtlı', 'suspended:Askıda']);
  assert.deepEqual(['open', 'approve', 'invite', 'closed'].map(family.accessText), ['Herkese açık', 'Başvuruyla', 'Yalnız davetle', 'Geçici kapalı']);
  assert.equal(family.agoText('2026-11-29T11:30:00.000Z', now), 'az önce');
  assert.equal(family.agoText('2026-11-29T07:00:00.000Z', now), '5 saat önce');
  assert.equal(family.agoText('2026-11-26T10:00:00.000Z', now), '3 gün önce');
  assert.equal(family.agoText(null, now), '—');
  assert.equal(family.conditionsText({ minLevel: 5, minDays: 30, language: 'Türkçe', country: null }), 'en az Lv.5, hesap en az 30 günlük, dil: Türkçe');
  assert.equal(family.conditionsText({ minLevel: 0, minDays: 0, language: null, country: null }), 'koşul yok');
});

test('Aileler: geçmiş Türkçe; ayrıntıda hesabın iç kimliği hiç yazılmaz; bilinmeyen olay adıyla', () => {
  const uuid = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
  const rows: [any, string, string][] = [
    [{ kind: 'joined', detail: { via: 'link' } }, 'katıldı', 'davet bağlantısıyla'],
    [{ kind: 'left', detail: { closed: 'disbanded' } }, 'ayrıldı', 'aile kapandı (reis dağıttı)'],
    [{ kind: 'removed', detail: {} }, 'çıkarıldı', ''],
    [{ kind: 'kicked', detail: { reason: 'Hakaret', rank: 'uye' } }, 'çıkarıldı (gerekçeli)', 'Gerekçe: Hakaret'],
    [{ kind: 'rank', detail: { from: 'uye', to: 'kidemli' } }, 'rütbe değişti', 'Aile Üyesi → Kıdemli Üye'],
    [{ kind: 'leader', detail: { from: uuid, staff: true } }, 'reis değişti', 'yönetim atadı'],
    [{ kind: 'leader', detail: { from: uuid, stepDown: 'yardimci' } }, 'reis değişti', 'devirle'],
    [{ kind: 'leader_acting', detail: { from: uuid } }, 'vekil reis (hesap silindi)', ''],
    [{ kind: 'transfer_offered', detail: {} }, 'devir teklifi', ''],
    [{ kind: 'transfer_declined', detail: {} }, 'devir reddedildi', ''],
    [{ kind: 'transfer_cancelled', detail: {} }, 'devir geri alındı', ''],
    [{ kind: 'disband_started', detail: { at: '2026-11-30T09:30:00.000Z' } }, 'dağıtma başladı', '30.11.2026 12:30 kapanacak'],
    [{ kind: 'disband_cancelled', detail: {} }, 'dağıtmadan vazgeçildi', ''],
    [{ kind: 'closed', detail: { reason: 'empty', members: 0 } }, 'aile kapandı', 'üyesi kalmadı · 0 üye'],
    [{ kind: 'profile', detail: { fields: ['name', 'join_mode', 'theme', 'cover'] } }, 'profil değişti', 'ad, katılım, tema, kapak'],
    [{ kind: 'status', detail: { from: 'active', to: 'suspended', reason: 'Küfür', until: '2026-12-01T09:00:00.000Z' } }, 'durum değişti', 'Açık → Askıda · Gerekçe: Küfür · bitiş 01.12.2026 12:00'],
    [{ kind: 'status', detail: { to: 'active', ended: true } }, 'durum değişti', 'Açık (süresi doldu, kendiliğinden)'],
    [{ kind: 'staff_edit', detail: { field: 'announcement' } }, 'yönetim düzeltti', 'duyuru'],
    [{ kind: 'created', detail: { name: 'Kartallar', staff: true } }, 'kuruldu', 'yönetim kurdu (ücretsiz)'],
    [{ kind: 'created', detail: { name: 'Kartallar', price: 10000 } }, 'kuruldu', '10.000 jetonla'],
    [{ kind: 'link', detail: {} }, 'davet bağlantısı', ''],
    [{ kind: 'request_declined', detail: {} }, 'başvuru reddedildi', ''],
    [{ kind: 'yeni_olay', detail: { user: uuid } }, 'yeni_olay', ''],
  ];
  for (const [e, kind, detail] of rows) {
    assert.equal(family.kindText(e.kind), kind, e.kind);
    assert.equal(family.logDetail(e), detail, e.kind);
    assert.ok(!family.logDetail(e).includes(uuid), `${e.kind}: iç kimlik yazılmaz`);
  }
  assert.deepEqual(['social', 'manage', 'staff'].map((s) => family.scopeOf(s)[0]), ['Üyeler görür', 'Yöneticiler görür', 'Yalnız yönetim']);
  assert.equal(family.personText({ name: 'Ayşe', no: '10482930' }), 'Ayşe (ID 10482930)');
  assert.equal(family.personText(null), '—');
});

test('Aileler: genel bakış kartları ve tıklayınca açılan süzgeç', () => {
  const cards = family.overviewCards({ total: 1234, active: 800, newWeek: 12, members: 9876, averageSize: 8, seenDay: 3000, seenWeek: 7000, leftWeek: 150, leaveRate: 1.5, restricted: 2, suspended: 1, disbanding: 3, leaderIssues: 4, openRooms: 55 });
  assert.deepEqual(cards.map((c: any[]) => [c[0], c[1]]), [
    ['Toplam aile', '1.234'],
    ['Aktif aile (7 gün)', '800'],
    ['Yeni aile (7 gün)', '12'],
    ['Ailedeki kişi', '9.876'],
    ['Günlük / haftalık aktif kişi', '3.000 / 7.000'],
    ['Ayrılma oranı (hafta)', '%1,5'],
    ['Kısıtlı / askıda', '2 / 1'],
    ['Bekleyen dağıtma', '3'],
    ['Liderlik sorunu', '4'],
    ['Açık aile odası', '55'],
  ]);
  assert.equal(cards[3][2], 'ortalama 8,0 üye');
  assert.equal(cards[5][2], '150 kişi ayrıldı ya da çıkarıldı');
  assert.deepEqual(cards[0][4], {}, 'Toplam aile: süzgeçsiz liste');
  assert.deepEqual(cards[6][4], { status: 'restricted' });
  assert.deepEqual(family.overviewCards({ restricted: 0, suspended: 2 })[6][4], { status: 'suspended' });
  assert.deepEqual(cards[7][4], { issue: true });
  assert.deepEqual(cards[8][4], { issue: true });
  assert.equal(cards[1][4], null);
});

test('Aileler: durum, içerik düzeltme ve reis atama gövdeleri; uygulamanın reddedeceği önce sayfada söylenir', () => {
  const now = Date.parse('2026-11-29T12:00:00.000Z');
  assert.deepEqual(family.statusBody('12', { status: 'active', reason: 'eski', until: '2026-12-01T09:00:00.000Z' }, now), { id: '12', status: 'active' }, 'Açık: gerekçe ve bitiş gitmez');
  assert.deepEqual(family.statusBody('12', { status: 'restricted', reason: '  Spam ilanlar  ', until: '' }, now), { id: '12', status: 'restricted', reason: 'Spam ilanlar' });
  assert.deepEqual(family.statusBody('12', { status: 'suspended', reason: 'Küfür', until: '2026-12-01T09:00:00.000Z' }, now), { id: '12', status: 'suspended', reason: 'Küfür', until: '2026-12-01T09:00:00.000Z' });
  assert.equal(family.statusBody('12', { status: 'suspended', reason: 'ab' }, now).error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal(family.statusBody('12', { status: 'suspended', reason: 'x'.repeat(301) }, now).error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal(family.statusBody('12', { status: 'suspended', reason: 'Küfür', until: '2026-11-29T11:00:00.000Z' }, now).error, 'Bitiş zamanı ileride olmalı');
  assert.equal(family.statusBody('12', { status: 'closed', reason: 'Küfür' }, now).error, 'Durumu seçin');

  assert.deepEqual(family.EDITABLE.map(([k]: [string]) => k), ['name', 'tag', 'slogan', 'description', 'announcement', 'cover']);
  assert.deepEqual(family.editBody('12', 'announcement', '  '), { id: '12', field: 'announcement', value: '' }, 'boş: temizlenir');
  assert.deepEqual(family.editBody('12', 'name', ' Kartallar '), { id: '12', field: 'name', value: 'Kartallar' });
  assert.equal(family.editBody('12', 'name', 'K').error, 'Aile adı 2–24 karakter olmalı');
  assert.equal(family.editBody('12', 'name', '').error, 'Aile adı 2–24 karakter olmalı', 'ad boş kalamaz');
  assert.equal(family.editBody('12', 'tag', 'KRT-1').error, 'Aile etiketi yalnızca harf ve rakam olabilir');
  assert.deepEqual(family.editBody('12', 'tag', 'ŞİMŞEK1'), { id: '12', field: 'tag', value: 'ŞİMŞEK1' });
  assert.equal(family.editBody('12', 'tag', 'ABCDEFGHI').error, 'Yeni değer 0–8 karakter olmalı');
  assert.equal(family.editBody('12', 'slogan', 'x'.repeat(61)).error, 'Yeni değer 0–60 karakter olmalı');
  assert.equal(family.editBody('12', 'description', 'x'.repeat(301)).error, 'Yeni değer 0–300 karakter olmalı');
  assert.equal(family.editBody('12', 'announcement', 'x'.repeat(201)).error, 'Yeni değer 0–200 karakter olmalı');
  assert.deepEqual(family.editBody('12', 'cover', 'ne olursa'), { id: '12', field: 'cover' }, 'kapak yalnız kalkar');
  assert.match(family.editBody('12', 'slogan', 'Biz biriz', ' Biz biriz').error, /şimdikiyle aynı/);
  assert.equal(family.editBody('12', 'emblem', 'tac').error, 'Düzeltilecek alanı seçin');
  assert.equal(family.editValue({ slogan: 'Biz biriz', coverUrl: '/x.png' }, 'slogan'), 'Biz biriz');
  assert.equal(family.editValue({ tag: null }, 'tag'), '');
  assert.equal(family.editDone('announcement', ''), 'Duyuru temizlendi');
  assert.equal(family.editDone('name', 'Kartallar'), 'Aile adı düzeltildi');
  assert.equal(family.editDone('cover'), 'Kapak kaldırıldı');

  assert.deepEqual(family.leaderBody('12', ' 1048 2930 '), { id: '12', user: '10482930' });
  assert.deepEqual(family.leaderBody('12', 'ID: 777'), { id: '12', user: '777' }, 'özel ID de olur');
  assert.match(family.leaderBody('12', 'Ayşe').error, /profilindeki ID/);
  assert.match(family.leaderBody('12', '1234567890123').error, /profilindeki ID/);
});

test('Aileler sayfası: sekmeler, uçlar ve yetkiler; kişiler 8 haneli ID ile', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-families.js', import.meta.url), 'utf8');
  assert.match(page, /<\$\{Tabs\} tabs=\$\{\[\['overview', 'Genel bakış'\], \['list', 'Aileler'\], \['tasks', 'Görevler'\], \['challenges', 'Mücadeleler'\], \['collection', 'Koleksiyon'\], \['suspicions', 'Şüpheli'\]\]\}/);
  for (const route of ['/api/app/families/overview', '/api/app/families/detail?id=', '/api/app/families/recount', '/api/app/families/status', '/api/app/families/edit', '/api/app/families/leader', '/api/app/families/create']) assert.ok(page.includes(route), route);
  assert.ok(page.includes('get(listQuery(filter'), 'liste sunucuda aranır, sayfa sayfa');
  // Moderation (status, content) with Şikâyetler's permission; the leader and the count with Kullanıcılar'.
  assert.match(page, /can\('app\.complaints'\) && html`<\$\{Button\} kind="primary" onClick=\$\{\(\) => setForm\(\{ kind: 'status' \}\)\}>Durum değiştir/);
  assert.match(page, /can\('app\.complaints'\) && html`<\$\{Button\} onClick=\$\{\(\) => setForm\(\{ kind: 'edit' \}\)\}>İçerik düzelt/);
  assert.match(page, /can\('app\.users'\) && html`<\$\{Button\} onClick=\$\{\(\) => setForm\(\{ kind: 'leader', no: '' \}\)\}>Reis ata/);
  assert.match(page, /can\('app\.users'\) && html`<\$\{Button\} onClick=\$\{recount\}/);
  assert.match(page, />\+ Aile oluştur</);
  // A person is their name and 8-digit ID: no account id is printed.
  assert.doesNotMatch(page, /\$\{[a-z.]*(leader|actor|target|m|p|to)\.id\}/);
  for (const label of ['Bu hafta aktif', 'Uyarılar', 'Katılım', 'Yalnız sorunlu', 'Daha fazla', 'Şimdi say', 'Kimler görür', 'Son görülme']) assert.ok(page.includes(label), label);
});

// Aile Faz 2: the family's chat as Şikâyetler's staff read it (the app's family-admin.mjs GET …/families/chat), deleted
// lines too, and a line deleted with a reason (POST …/chat/delete).
test('Aileler › Sohbet: satır (zaman, yazan ID’siyle, tür, 📌, silinen: ne zaman ve kim), sayfalar, Sil ve gerekçe', () => {
  assert.equal(family.chatQuery('12'), '/api/app/families/chat?id=12');
  assert.equal(family.chatQuery('12', '4051'), '/api/app/families/chat?id=12&before=4051');
  assert.equal(family.oldestLine([{ id: '4100' }, { id: '999' }, { id: '4051' }]), '999', 'kimlikler sayı olarak karşılaştırılır');
  assert.equal(family.oldestLine([]), null);
  assert.deepEqual(family.appendRows([{ id: '5' }, { id: '4' }], [{ id: '4' }, { id: '3' }]).map((m: any) => m.id), ['5', '4', '3'], 'yeni mesaj sayfaları kaydırınca aynı satır iki kez görünmez');

  const ayse = { name: 'Ayşe', no: '10482930' };
  const mehmet = { name: 'Mehmet', no: '10057925' };
  const at = '2026-11-29T14:05:00.000Z';
  const text = family.chatLine({ id: '7', kind: 'text', text: 'Merhaba aile', media: null, at, author: ayse, pinned: false, deleted: null });
  assert.deepEqual(text, { time: '29.11.2026 17:05', author: 'Ayşe (ID 10482930)', kind: '', text: 'Merhaba aile', pinned: false, deleted: '', image: null, voice: null });
  const pinned = family.chatLine({ id: '8', kind: 'announcement', text: 'Cuma PK var', media: null, at, author: ayse, pinned: true, deleted: null });
  assert.deepEqual([pinned.kind, pinned.pinned], ['Duyuru', true]);
  // A photo through this panel's file route (the app's full address is turned into it on the way; a bare path too).
  const photo = family.chatLine({ id: '9', kind: 'image', text: '📷 Fotoğraf', media: { url: '/api/app/media/f/familychat/u1/a.jpg', ms: null }, at, author: ayse, pinned: false, deleted: null });
  assert.equal(photo.kind, 'Fotoğraf');
  assert.equal(photo.text, '', 'uygulamanın yer tutucusu tekrar yazılmaz');
  assert.equal(photo.image, '/api/app/media/f/familychat/u1/a.jpg');
  assert.equal(family.mediaSrc('/api/media/f/familychat/u1/a.jpg'), '/api/app/media/f/familychat/u1/a.jpg');
  assert.equal(family.mediaSrc('https://cdn.test/familychat/u1/a.jpg'), 'https://cdn.test/familychat/u1/a.jpg');
  assert.equal(family.mediaSrc('javascript:alert(1)'), null);
  assert.equal(family.mediaSrc(null), null);
  const voice = family.chatLine({ id: '10', kind: 'voice', text: '🎤 Sesli mesaj', media: { url: '/api/app/media/f/familyvoice/u1/v.m4a', ms: 12_400 }, at, author: mehmet, pinned: false, deleted: null });
  assert.deepEqual([voice.kind, voice.text, voice.voice], ['Sesli mesaj', '', { src: '/api/app/media/f/familyvoice/u1/v.m4a', label: '🎤 Sesli mesaj (12 sn)' }]);
  assert.equal(family.voiceText(300), '🎤 Sesli mesaj (1 sn)');
  assert.equal(family.voiceText(null), '🎤 Sesli mesaj');
  assert.deepEqual(['room', 'gift', 'text', 'assistant', 'system', 'yeni'].map(family.chatKindText), ['Oda', 'Hediye', '', '', '', 'yeni']);
  // No author: Aile Asistanı's line or the system's.
  assert.equal(family.chatAuthor({ kind: 'assistant', author: null }), 'Aile Asistanı');
  assert.equal(family.chatAuthor({ kind: 'system', author: null }), 'Sistem');

  // Deleted: greyed, with when and by whom (by the one who wrote it: "kendisi"); staff still read its words.
  const gone = { at: '2026-11-29T15:00:00.000Z' };
  const byManager = { id: '11', kind: 'text', text: 'Küfürlü söz', media: null, at, author: ayse, pinned: false, deleted: { ...gone, by: mehmet } };
  assert.equal(family.chatLine(byManager).deleted, 'Silindi · 29.11.2026 18:00 · Mehmet (ID 10057925)');
  assert.equal(family.chatLine(byManager).text, 'Küfürlü söz');
  assert.equal(family.deletedText({ ...byManager, deleted: { ...gone, by: ayse } }), 'Silindi · 29.11.2026 18:00 · kendisi');
  assert.equal(family.deletedText({ ...byManager, deleted: { ...gone, by: null } }), 'Silindi · 29.11.2026 18:00');
  assert.equal(family.deletedText({ ...byManager, author: null, kind: 'assistant', deleted: { ...gone, by: { name: 'Destek', no: null } } }), 'Silindi · 29.11.2026 18:00 · Destek', 'yazarı olmayan satırda "kendisi" denmez');

  // Sil: Şikâyetler's staff, on a line still there; the reason as the app checks it.
  assert.equal(family.mayDeleteLine({ deleted: null }, true), true);
  assert.equal(family.mayDeleteLine(byManager, true), false, 'silinmiş satırda Sil yok');
  assert.equal(family.mayDeleteLine({ deleted: null }, false), false, 'yetkisiz: Sil yok');
  assert.deepEqual(family.chatDeleteBody('12', '11', '  Hakaret  '), { id: '12', message: '11', reason: 'Hakaret' });
  assert.equal(family.chatDeleteBody('12', '11', ' ab ').error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal(family.chatDeleteBody('12', '11', 'x'.repeat(301)).error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal(family.chatDeleteBody('12', '11').error, 'Gerekçe 3–300 karakter olmalı', 'gerekçe zorunlu');

  // The history names the chat's moderation.
  assert.equal(family.kindText('staff_chat_deleted'), 'yönetim sohbetten sildi');
  assert.equal(family.logDetail({ kind: 'staff_chat_deleted', detail: { message: '11', reason: 'Hakaret' } }), 'Gerekçe: Hakaret');
  assert.equal(family.kindText('chat_deleted'), 'sohbetten mesaj silindi');
  assert.equal(family.logDetail({ kind: 'muted', detail: { hours: 24, reason: 'Spam' } }), '24 saat · Gerekçe: Spam');
  assert.equal(family.kindText('unmuted'), 'susturma kalktı');
});

test('Aileler › Geçmiş: aile odası bağlama ve çıkarma (oda adıyla; odanın iç kimliği hiç yazılmaz)', () => {
  const room = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
  const actor = { name: 'Ayşe', no: '10482930' };
  const rows: [any, string, string][] = [
    [{ kind: 'room_linked', actor, detail: { room, title: 'Gece Sohbeti', kind: 'genel' } }, 'oda bağlandı', 'Ayşe, “Gece Sohbeti” odasını aile odası olarak bağladı'],
    [{ kind: 'room_linked', actor, detail: { room, title: 'Gece Sohbeti', kind: 'uyeler' } }, 'oda bağlandı', 'Ayşe, “Gece Sohbeti” odasını yalnız üyelere açık oda olarak bağladı'],
    [{ kind: 'room_linked', actor, detail: { room, title: 'Cuma PK', kind: 'etkinlik' } }, 'oda bağlandı', 'Ayşe, “Cuma PK” odasını etkinlik odası olarak bağladı'],
    [{ kind: 'room_linked', actor, detail: { room, title: '' } }, 'oda bağlandı', 'Ayşe, bir odayı aile odası olarak bağladı'],
    [{ kind: 'room_unlinked', actor, detail: { room, title: 'Gece Sohbeti' } }, 'oda çıkarıldı', 'Ayşe, “Gece Sohbeti” odasını aileden çıkardı'],
    [{ kind: 'room_unlinked', actor, detail: { room } }, 'oda çıkarıldı', 'Ayşe, bir odayı aileden çıkardı'],
    [{ kind: 'room_unlinked', actor: null, detail: { room } }, 'oda çıkarıldı', 'Bir üye, bir odayı aileden çıkardı'],
  ];
  for (const [e, kind, detail] of rows) {
    assert.equal(family.kindText(e.kind), kind, e.kind);
    assert.equal(family.logDetail(e), detail, e.kind);
    assert.ok(!family.logDetail(e).includes(room), `${e.kind}: odanın iç kimliği yazılmaz`);
  }
});

test('Aileler › Sohbet sayfası: Şikâyetler yetkisiyle sekme, okuma ve gerekçeli silme uçları, Daha eski', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-families.js', import.meta.url), 'utf8');
  // The window's tabs from windowTabs(can): Sohbet only with Şikâyetler' permission (family-view's test below).
  assert.ok(page.includes('const tabs = windowTabs(can);') && page.includes('${tabs.length > 1 && html`<${Tabs} tabs=${tabs} value=${view} onChange=${setView} />`}'));
  assert.match(page, /view === 'chat' && can\('app\.complaints'\)/);
  assert.ok(page.includes('get(chatQuery(id, before))') && page.includes('get(chatQuery(family.id, oldestLine(d.messages)))'), 'sohbet sayfa sayfa, before ile');
  assert.ok(page.includes("post('/api/app/families/chat/delete', body)"));
  assert.ok(page.includes('chatDeleteBody(family.id, line.id, reason)'), 'gerekçe gönderilmeden önce sayfada denetlenir');
  assert.match(page, /mayDeleteLine\(m, may\) \? html`<\$\{Button\} kind="ghost" onClick=\$\{\(\) => setLine\(m\)\}>Sil</);
  assert.match(page, /rowProps=\$\{\(m\) => \(m\.deleted \? \{ class: 'muted' \} : \{\}\)\}/, 'silinen satır gri');
  assert.ok(page.includes('<audio controls preload="none" src=${l.voice.src}'), 'sesli mesaj dinlenir');
  for (const label of ['Daha eski', 'Mesajı sil', 'Gerekçe *', 'Sohbette mesaj yok']) assert.ok(page.includes(label), label);
});

// Aile Faz 3 (the app's family-score.mjs): a family's points as staff see them (its level, every movement with its
// source, the ones taken back), a correction and a movement taken back with the app's checks; Görev merkezi's tasks.
test('Aileler › Puanlar: sekmeler, seviye ve sonraki adım, hareketler (kim, kaynak, puanlar, geri alınan), Geri al ve gerekçe', () => {
  const can = (...have: string[]) => (p: string) => have.includes(p);
  assert.deepEqual(family.windowTabs(can('app.users')).map(([k]: [string]) => k), ['family', 'score', 'collection']);
  assert.deepEqual(family.windowTabs(can('app.users', 'app.complaints')).map(([, l]: [string, string]) => l), ['Aile', 'Sohbet', 'Puanlar', 'Koleksiyon ve Anıt']);
  assert.deepEqual(family.windowTabs(can('app.complaints')).map(([k]: [string]) => k), ['family', 'chat'], 'Sohbet yalnız Şikâyetler yetkisiyle');
  assert.equal(family.scoreQuery('12'), '/api/app/families/score?id=12');
  assert.equal(family.scoreQuery('12', '901'), '/api/app/families/score?id=12&before=901');

  // levelOfXp spread over the family: its `name` is the level's name (the family's own is the window's).
  const f = { id: '12', name: 'Güçlenen Aile', xp: 16_250, abp: 90, seededAt: '2026-11-29T09:00:00.000Z', level: 3, capacity: 50, from: 15_000, next: 35_000, nextName: 'Köklü Aile', on: true };
  assert.deepEqual(family.scoreSummary(f), {
    level: 'Lv.3',
    levelName: 'Güçlenen Aile · 50 üye kapasite',
    xp: '16.250',
    nextStep: 'Lv.4 Köklü Aile: 35.000 AXP · 18.750 kaldı',
    abp: '90',
    seeded: 'Geçiş deneyimi yazıldı: 29.11.2026 12:00',
    off: '',
  });
  const top = family.scoreSummary({ ...f, level: 10, name: 'Similar Hanedanı', next: null, nextName: null, seededAt: null, on: false });
  assert.equal(top.nextStep, 'En üst seviye');
  assert.equal(top.seeded, '');
  assert.equal(top.off, 'Yeni seviyeler kapalı — Aile ve ilişki › Aile gelişimi');

  assert.deepEqual([5, -500, 0, null, 12_000].map(family.signed), ['+5', '−500', '—', '—', '+12.000']);
  const ayse = { name: 'Ayşe', no: '10482930' };
  const staff = { name: 'Finance Control', no: '10100000' };
  const chat = { id: '902', metric: 'chat', label: 'Geçerli sohbet mesajı', person: ayse, akp: 5, axp: 5, abp: 0, at: '2026-11-29T14:05:00.000Z', actor: null, reason: null, reversed: null };
  assert.equal(family.scoreWho(chat), 'Ayşe (ID 10482930)');
  assert.equal(family.scoreNote(chat), '');
  const fix = { id: '901', metric: 'staff', label: 'Yönetim düzeltmesi', person: null, akp: 0, axp: -500, abp: 0, at: '2026-11-29T14:00:00.000Z', actor: staff, reason: 'Hileli sohbet', reversed: { at: '2026-11-29T15:00:00.000Z', reason: 'Yanlış aile' } };
  assert.equal(family.scoreWho(fix), 'Aile', 'kişisi olmayan hareket ailenin');
  assert.equal(family.scoreNote(fix), 'Hileli sohbet · yapan: Finance Control (ID 10100000)');
  assert.equal(family.reversedText(fix), 'Geri alındı · 29.11.2026 18:00 · Yanlış aile');
  assert.equal(family.reversedText(chat), '');
  const shared = { id: '903', metric: 'task', label: 'Görev tamamlama', person: null, akp: 0, axp: 0, abp: 50, actor: ayse, reason: null, reversed: null };
  assert.equal(family.scoreNote(shared), 'ödülü alan: Ayşe (ID 10482930)', 'ortak görevin ödülünü alan');
  const seed = { id: '1', metric: 'seed', label: 'Geçiş: başlangıç deneyimi', person: null, akp: 0, axp: 15_000, abp: 0, actor: null, reason: 'Geçiş: 42 üye için başlangıç deneyimi', reversed: null };
  assert.equal(family.scoreNote(seed), 'Geçiş: 42 üye için başlangıç deneyimi');

  // Geri al: the page's staff, on a movement not taken back yet; the reason as the app checks it.
  assert.equal(family.mayReverse(chat, true), true);
  assert.equal(family.mayReverse(fix, true), false, 'geri alınmışta Geri al yok');
  assert.equal(family.mayReverse(chat, false), false, 'yetkisiz ya da kapanmış aile: Geri al yok');
  assert.deepEqual(family.reverseBody('902', '  Tekrar eden mesajlar  '), { event: '902', reason: 'Tekrar eden mesajlar' });
  assert.equal(family.reverseBody('902', 'ab').error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal(family.reverseBody('902', 'x'.repeat(301)).error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal(family.reverseBody('902').error, 'Gerekçe 3–300 karakter olmalı', 'gerekçe zorunlu');
});

test('Aileler › Puan düzelt: AXP, ABP, üyenin ID’si ve AKP; eksi düşürür; uygulamanın reddedeceği önce sayfada söylenir', () => {
  assert.deepEqual(['', ' ', '500', '−500', '-500', '+20', '1.000', '-1.000.000', '1.5', '1,5', 'on', '10.00'].map(family.intOf), [null, null, 500, -500, -500, 20, 1000, -1_000_000, NaN, NaN, NaN, NaN]);
  assert.deepEqual(family.correctBody('12', { axp: '−500', abp: '', user: '', akp: '', reason: ' Hileli sohbet ' }), { id: '12', axp: -500, reason: 'Hileli sohbet' }, 'yalnız yazılan puan gider');
  assert.deepEqual(family.correctBody('12', { axp: '20', abp: '50', user: '1048 2930', akp: '20', reason: 'Etkinlik ödülü' }), { id: '12', axp: 20, abp: 50, akp: 20, user: '10482930', reason: 'Etkinlik ödülü' });
  assert.deepEqual(family.correctBody('12', { axp: '100', user: 'ID: 10482930', reason: 'Düzeltme' }), { id: '12', axp: 100, user: '10482930', reason: 'Düzeltme' }, 'AKP olmadan da kişiye yazılır');
  assert.deepEqual(family.correctBody('12', { abp: '-10.000.000', reason: 'Sınır' }), { id: '12', abp: -10_000_000, reason: 'Sınır' });
  assert.match(family.correctBody('12', { reason: 'Boş' }).error, /Değiştirilecek bir puan yazın/);
  assert.match(family.correctBody('12', { axp: '0', abp: '0', reason: 'Sıfır' }).error, /Değiştirilecek bir puan yazın/);
  assert.equal(family.correctBody('12', { akp: '20', reason: 'Kime?' }).error, 'Katkı puanı (AKP) bir üyeye yazılır: üyenin 8 haneli ID’sini yazın');
  assert.equal(family.correctBody('12', { akp: '20', user: '777', reason: 'Özel ID' }).error, 'Üyenin profilindeki 8 haneli ID’yi yazın (yalnızca rakamlar)', 'uygulama üyeyi 8 haneli ID ile bulur');
  assert.equal(family.correctBody('12', { axp: '10.000.001', reason: 'Çok' }).error, 'AXP −10.000.000 ile 10.000.000 arasında tam sayı olmalı');
  assert.equal(family.correctBody('12', { abp: '1,5', reason: 'Ondalık' }).error, 'ABP −10.000.000 ile 10.000.000 arasında tam sayı olmalı');
  assert.equal(family.correctBody('12', { axp: '5', reason: 'ab' }).error, 'Gerekçe 3–300 karakter olmalı');
  // The totals never go below 0 (as the app keeps them).
  assert.deepEqual(family.afterCorrect({ xp: 300, abp: 10 }, { axp: -500, abp: 5 }), { xp: 0, abp: 15 });
  assert.equal(family.correctDone({ axp: 500, akp: -20 }), 'Puan düzeltildi: AXP +500 · AKP −20');
});

test('Aileler › Görevler: tür, ölçü, hedef, ödül, tarihler, durum; form ve gövde (uygulamanın denetimi önce sayfada); aç/kapat', () => {
  assert.deepEqual(family.TASK_SCOPES.map(([k, l]: [string, string]) => `${k}:${l}`), ['daily:Günlük', 'weekly:Haftalık', 'family:Ortak (aile)', 'special:Özel dönem']);
  // The app's TASK_METRICS, each with its name.
  assert.deepEqual(family.TASK_METRICS.map(([k]: [string]) => k), ['visit', 'chat', 'room_min', 'peers', 'voice_sec', 'gift_coins', 'members', 'members_chat', 'members_visit']);
  assert.equal(family.taskMetricText('voice_sec'), 'Aile üyeleriyle konuşma (saniye)');
  assert.equal(family.taskMetricText('yeni_olcu'), 'yeni_olcu');
  assert.deepEqual(['daily', 'weekly', 'family', 'special', 'aylik'].map(family.taskScopeText), ['Günlük', 'Haftalık', 'Ortak (aile)', 'Özel dönem', 'aylik']);
  const metrics = ['visit', 'chat', 'room_min', 'members', 'yeni_olcu'];
  assert.deepEqual(family.metricOptions(metrics, 'daily').map(([k]: [string]) => k), ['visit', 'chat', 'room_min', 'yeni_olcu'], 'üye sayan ölçü yalnız ortak görevde');
  assert.deepEqual(family.metricOptions(metrics, 'family').map(([k]: [string]) => k), metrics);
  assert.equal(family.metricOptions([], 'daily').length, 6, 'liste gelmezse sayfanınki');

  const ortak = { id: 'ortak-oda', name: 'Birlikte odada', description: 'Bugün 10 farklı üye aile odasında 10 dakika kalsın', scope: 'family', metric: 'members', goal: 10, each: 10, akp: 0, abp: 50, minMembers: 5, startsAt: null, endsAt: null, active: true, sort: 70 };
  assert.equal(family.goalText(ortak), '10 üye (her biri en az 10 dakika)');
  assert.equal(family.goalText({ metric: 'members_chat', goal: 15, each: 1 }), '15 üye');
  assert.equal(family.goalText({ metric: 'gift_coins', goal: 5000, each: 1 }), '5.000 jeton');
  assert.equal(family.rewardText(ortak), '50 ABP');
  assert.equal(family.rewardText({ akp: 20, abp: 0 }), '20 AKP');
  assert.equal(family.rewardText({ akp: 30, abp: 1000 }), '30 AKP · 1.000 ABP');
  assert.equal(family.datesText(ortak), 'süresiz');
  assert.equal(family.datesText({ startsAt: '2026-12-20T07:00:00.000Z', endsAt: '2026-12-23T21:00:00.000Z' }), '20.12.2026 10:00 – 24.12.2026 00:00');
  assert.equal(family.datesText({ startsAt: '2026-12-20T07:00:00.000Z' }), '20.12.2026 10:00 sonra');
  assert.equal(family.datesText({ endsAt: '2026-12-23T21:00:00.000Z' }), '24.12.2026 00:00 kadar');
  const now = Date.parse('2026-11-29T12:00:00.000Z');
  assert.deepEqual(family.taskState(ortak, now), ['Açık', 'ok']);
  assert.equal(family.taskState({ ...ortak, active: false }, now)[0], 'Kapalı');
  assert.equal(family.taskState({ ...ortak, startsAt: '2026-12-20T07:00:00.000Z' }, now)[0], 'Başlamadı');
  assert.equal(family.taskState({ ...ortak, endsAt: '2026-11-29T11:00:00.000Z' }, now)[0], 'Bitti');

  // The form from a task and back: every field (the app writes the whole task).
  const form = family.taskForm(ortak);
  assert.deepEqual(form, { id: 'ortak-oda', name: 'Birlikte odada', description: ortak.description, scope: 'family', metric: 'members', goal: '10', each: '10', akp: '0', abp: '50', minMembers: '5', startsAt: '', endsAt: '', active: true, sort: '70' });
  assert.deepEqual(family.taskBody(form), ortak);
  assert.deepEqual(family.taskForm(null), family.NEW_TASK);
  // A dated task: the dates as ISO times (the form's datetime-local values are read in the browser's time).
  const bayram = { ...family.NEW_TASK, id: ' Ozel-Bayram ', name: 'Bayram buluşması', scope: 'special', metric: 'room_min', goal: '60', akp: '30', abp: '20', startsAt: '2026-12-20T07:00:00.000Z', endsAt: '2026-12-23T21:00:00.000Z', sort: '90' };
  assert.deepEqual(family.taskBody(bayram), { id: 'ozel-bayram', name: 'Bayram buluşması', description: '', scope: 'special', metric: 'room_min', goal: 60, each: 1, akp: 30, abp: 20, minMembers: 0, startsAt: '2026-12-20T07:00:00.000Z', endsAt: '2026-12-23T21:00:00.000Z', active: true, sort: 90 });
  assert.equal(family.taskBody({ ...bayram, endsAt: '' }).error, 'Özel dönem görevinin başlangıcı ve bitişi olmalı');
  assert.equal(family.taskBody({ ...bayram, endsAt: '2026-12-20T07:00:00.000Z' }).error, 'Bitiş başlangıçtan sonra olmalı');
  assert.equal(family.taskBody({ ...bayram, startsAt: 'yarın' }).error, 'Başlangıç geçersiz');
  assert.equal(family.taskBody({ ...form, akp: '10' }).error, 'Ortak görev kişiye katkı puanı vermez: AKP 0 olsun, birlik puanı (ABP) yazın');
  assert.equal(family.taskBody({ ...bayram, akp: '0', abp: '0' }).error, 'Görevin bir ödülü olmalı (katkı ya da birlik puanı)');
  assert.equal(family.taskBody({ ...bayram, scope: 'daily', metric: 'members' }).error, 'Üye sayan ölçüler yalnız ortak görevde');
  for (const id of ['a', 'gün-1', 'x'.repeat(33)]) assert.equal(family.taskBody({ ...bayram, id }).error, 'Görev kodu 2–32 küçük harf, rakam, - ya da _ olmalı', id);
  assert.match(family.taskBody(bayram, { taken: ['ozel-bayram'] }).error, /“ozel-bayram” kodlu bir görev var/, 'eklerken var olan kodun üstüne yazılmaz');
  assert.equal(family.taskBody({ ...bayram, name: 'B' }).error, 'Görev adı 2–60 karakter olmalı');
  assert.equal(family.taskBody({ ...bayram, description: 'x'.repeat(201) }).error, 'Açıklama en çok 200 karakter olmalı');
  assert.equal(family.taskBody({ ...bayram, scope: 'aylik' }).error, 'Görevin türünü seçin');
  assert.equal(family.taskBody({ ...bayram, goal: '' }).error, 'Hedef yazın');
  assert.equal(family.taskBody({ ...bayram, goal: '0' }).error, 'Hedef 1–1.000.000 arasında tam sayı olmalı');
  assert.equal(family.taskBody({ ...bayram, akp: '1001' }).error, 'Katkı puanı ödülü (AKP) 0–1.000 arasında tam sayı olmalı');
  assert.equal(family.taskBody({ ...bayram, abp: '-5' }).error, 'Birlik puanı ödülü (ABP) 0–100.000 arasında tam sayı olmalı');
  assert.equal(family.taskBody({ ...bayram, minMembers: '' }).minMembers, 0, 'boş: uygulamanın varsayılanı');
  assert.equal(family.taskBody({ ...bayram, each: '7' }).each, 1, 'kişi başı hedef yalnız üye sayan ölçüde');
  assert.equal(family.taskBody({ ...bayram, active: false }).active, false);

  // The type changes the form: a shared task gives no AKP; a members' metric stays only in a shared task.
  const toShared = family.withScope({ ...form, scope: 'daily', akp: '20', metric: 'chat' }, 'family', metrics);
  assert.deepEqual([toShared.scope, toShared.akp, toShared.metric], ['family', '0', 'chat']);
  const back = family.withScope(form, 'daily', metrics);
  assert.deepEqual([back.scope, back.metric, back.akp], ['daily', 'visit', '0']);

  // Switching on or off sends the task as it is.
  assert.deepEqual(family.toggleBody(ortak), { ...ortak, active: false });
  assert.deepEqual(family.toggleBody({ ...ortak, active: false, description: undefined }), { ...ortak, description: '', active: true });
});

test('Aileler › Puanlar ve Görevler sayfası: Kullanıcılar yetkisiyle sekmeler, uçlar, Daha eski, Geri al, Puan düzelt, görev formu', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-families.js', import.meta.url), 'utf8');
  assert.match(page, /view === 'score' && can\('app\.users'\)/);
  assert.match(page, /const may = can\('app\.users'\) && live;/, 'kapanmış ailede düzeltme ve geri alma yok');
  assert.ok(page.includes('get(scoreQuery(id, before))') && page.includes('get(scoreQuery(family.id, oldestLine(d.events)))'), 'hareketler sayfa sayfa, before ile');
  assert.ok(page.includes("post('/api/app/families/score', body)") && page.includes('correctBody(family.id, v)'), 'düzeltme gönderilmeden önce sayfada denetlenir');
  assert.ok(page.includes("post('/api/app/families/score/reverse', body)") && page.includes('reverseBody(event.id, reason)'));
  assert.match(page, /mayReverse\(e, may\) \? html`<\$\{Button\} kind="ghost" onClick=\$\{\(\) => setForm\(\{ kind: 'reverse', event: e \}\)\}>Geri al</);
  assert.match(page, /rowProps=\$\{\(e\) => \(e\.reversed \? \{ class: 'muted' \} : \{\}\)\}/, 'geri alınan hareket gri');
  assert.ok(page.includes("useApi('/api/app/families/tasks')") && page.includes("post('/api/app/families/tasks', body)") && page.includes("post('/api/app/families/tasks', toggleBody(task))"));
  assert.ok(page.includes('taskBody(v, { taken: task ? [] : tasks.map((x) => x.id) })'), 'eklerken var olan kodun üstüne yazılmaz');
  assert.ok(page.includes('type="datetime-local" value=${v.startsAt}') && page.includes('type="datetime-local" value=${v.endsAt}') && page.includes('taskForm(task, toLocal)'), 'tarihler datetime-local');
  for (const label of ['Puan hareketleri', 'Puan düzelt', 'Daha eski', 'Gerekçe / yapan', 'Puan hareketi yok', '+ Görev ekle', 'En az üye', 'Tarihler', 'Görev yok']) assert.ok(page.includes(label), label);
  // A person is their name and 8-digit ID: no account id is printed.
  assert.doesNotMatch(page, /\$\{[a-z.]*(person|actor|member|event)\.id\}/);
});

// Aile Faz 4 (the app's family-compete.mjs): Aile Mücadelesi as staff see it (status, dates with the exclusive end,
// score with the winner, both sides' parts, a dispute by name and ID) and which decision shows for which challenge.
const ayseNo = { name: 'Ayşe', no: '10482930' };
const fight = {
  id: '7',
  status: 'disputed',
  rawStatus: 'disputed',
  days: 3,
  startsOn: '2026-12-01',
  endsOn: '2026-12-04',
  from: { id: '12', name: 'Gece Kuşları', tag: 'GK', emblem: 'kilic', color: 'gece', score: 420, parts: { room: 180, chat: 100, peers: 30, tasks: 40, people: 60, gifts: 10 } },
  to: { id: '15', name: 'Sabah Yıldızları', tag: '', emblem: 'yildiz', color: 'altin', score: 300, parts: { room: 100, chat: 80, peers: 30, tasks: 0, people: 90, gifts: 0 } },
  winner: '12',
  createdAt: '2026-11-30T10:00:00.000Z',
  disputeUntil: null,
  dispute: { at: '2026-12-04T08:00:00.000Z', text: 'Karşı aile sahte hesaplarla sohbet etti' },
  disputeBy: ayseNo,
  resolveReason: null,
};

test('Aileler › Mücadeleler: durumlar, süzgeç, tarihler (bitiş hariç), puan ve kazanan, parçalar, itiraz ve karar', () => {
  // The app's statuses, each in Turkish; an unknown one as it is.
  assert.deepEqual(
    family.CHALLENGE_STATUSES.map(([k, l]: [string, string]) => `${k}:${l}`),
    ['pending:Davet bekliyor', 'scheduled:Başlayacak', 'live:Sürüyor', 'done:Bitti', 'disputed:İtiraz edildi', 'void:Geçersiz', 'declined:Reddedildi', 'cancelled:İptal'],
  );
  assert.deepEqual(family.challengeStatusOf('yeni').slice(0, 2), ['yeni', 'yeni']);
  // The filter: the stored statuses ("Süren" is accepted: scheduled and live), sent as the app's ?status=.
  assert.deepEqual(family.CHALLENGE_FILTERS.map(([, l]: [string, string]) => l), ['Tümü', 'İtiraz edilen', 'Süren', 'Bekleyen', 'Biten', 'Geçersiz', 'İptal']);
  assert.equal(family.challengeQuery(), '/api/app/families/challenges');
  assert.equal(family.challengeQuery('disputed'), '/api/app/families/challenges?status=disputed');
  assert.equal(family.challengeQuery('accepted'), '/api/app/families/challenges?status=accepted');
  assert.equal(family.challengeQuery('live'), '/api/app/families/challenges', 'gösterilen durum süzgeç değil');
  assert.deepEqual(['scheduled', 'live', 'done', 'pending'].map((status) => family.rawStatusOf({ status })), ['accepted', 'accepted', 'done', 'pending']);
  assert.equal(family.rawStatusOf({ status: 'live', rawStatus: 'accepted' }), 'accepted');

  // endsOn is the first day after it: the last day is the one before (month and year ends too).
  assert.equal(family.lastDay('2026-12-04'), '2026-12-03');
  assert.equal(family.lastDay('2027-01-01'), '2026-12-31');
  assert.equal(family.lastDay('2026-03-01'), '2026-02-28');
  assert.equal(family.lastDay(null), null);
  assert.equal(family.challengeDates(fight), '01.12.2026 – 03.12.2026');
  assert.equal(family.challengeDates({ ...fight, days: 1, endsOn: '2026-12-02' }), '01.12.2026', 'bir günlük');
  assert.equal(family.challengeDates({ status: 'pending', days: 7, startsOn: null, endsOn: null }), 'kabul edilince ertesi gün başlar');
  assert.equal(family.challengeDates({ status: 'declined', days: 7, startsOn: null, endsOn: null }), 'başlamadı');
  assert.equal(family.daysText(fight), '3 gün');

  // A family: its name, tag and Aile ID.
  assert.equal(family.sideText(fight.from), 'Gece Kuşları [GK] · Aile ID 12');
  assert.equal(family.sideText(fight.to), 'Sabah Yıldızları · Aile ID 15');
  // The score: the winner marked while it counts (done, disputed); a draw; live; a voided result not counted.
  assert.deepEqual(family.challengeScore(fight), { from: '420', to: '300', text: '420 – 300', winner: 'from', note: 'kazanan: Gece Kuşları' });
  assert.equal(family.challengeScore({ ...fight, status: 'done', winner: '15' }).winner, 'to');
  assert.deepEqual(family.challengeScore({ ...fight, status: 'done', winner: null, to: { ...fight.to, score: 420 } }), { from: '420', to: '420', text: '420 – 420', winner: null, note: 'berabere' });
  assert.deepEqual(family.challengeScore({ ...fight, status: 'live', rawStatus: 'accepted', winner: null, from: { ...fight.from, score: 1250 } }), { from: '1.250', to: '300', text: '1.250 – 300', winner: null, note: 'canlı' });
  const voided = family.challengeScore({ ...fight, status: 'void', rawStatus: 'void' });
  assert.deepEqual([voided.winner, voided.note], [null, 'sonuç geçersiz'], 'geçersiz sayılanda kazanan yok');
  assert.equal(family.challengeScore({ ...fight, status: 'scheduled', from: { ...fight.from, score: null }, to: { ...fight.to, score: null } }), null, 'başlamadan puan yok');

  // Both sides' parts in the app's order, then the total; none before it starts.
  const rows = family.partsRows(fight);
  assert.deepEqual(rows.map((r: any) => r.label), ['Oda dakikası', 'Sohbet', 'Farklı üyeler', 'Görevler', 'Aktif üyeler', 'Hediye, en çok %10', 'Toplam']);
  assert.deepEqual(rows.map((r: any) => [r.from, r.to]), [[180, 100], [100, 80], [30, 30], [40, 0], [60, 90], [10, 0], [420, 300]]);
  assert.match(rows[5].how, /en çok %10/);
  assert.deepEqual(family.partsRows({ ...fight, from: { ...fight.from, parts: null }, to: { ...fight.to, parts: null } }), []);
  const later = family.partsRows({ ...fight, from: { ...fight.from, parts: { ...fight.from.parts, voice: 12 } } });
  assert.deepEqual([later.at(-2).key, later.at(-2).label, later.at(-2).from, later.at(-2).to], ['voice', 'voice', 12, null], 'uygulamanın yeni parçası anahtarıyla');

  // The dispute: its words, who wrote it (name and 8-digit ID) and when; the dispute window; staff's decision.
  assert.deepEqual(family.disputeOf(fight), { text: 'Karşı aile sahte hesaplarla sohbet etti', by: 'Ayşe (ID 10482930)', at: '04.12.2026 11:00' });
  assert.equal(family.disputeOf({ ...fight, dispute: null }), null);
  const now = Date.parse('2026-12-04T12:00:00.000Z');
  assert.equal(family.disputeWindowText({ ...fight, status: 'done', disputeUntil: '2026-12-04T21:00:00.000Z' }, now), 'İtiraz süresi: 05.12.2026 00:00 kadar');
  assert.equal(family.disputeWindowText({ ...fight, status: 'done', disputeUntil: '2026-12-04T09:00:00.000Z' }, now), 'İtiraz süresi doldu (04.12.2026 12:00)');
  assert.equal(family.disputeWindowText(fight, now), '');
  assert.equal(family.decisionText(fight), '');
  assert.equal(family.decisionText({ ...fight, status: 'void', rawStatus: 'void', resolveReason: 'Sahte hesaplar' }), 'Geçersiz sayıldı: Sahte hesaplar');
  assert.equal(family.decisionText({ ...fight, status: 'done', rawStatus: 'done', resolveReason: 'Hile yok' }), 'Sonuç geçerli sayıldı: Hile yok');
  assert.equal(family.decisionText({ ...fight, resolveReason: 'Hile yok' }), 'Önceki karar: sonuç geçerli (Hile yok)');
  assert.equal(family.decisionText({ status: 'cancelled', rawStatus: 'cancelled', resolveReason: 'Aile askıda' }), 'Yönetim durdurdu: Aile askıda');
  assert.equal(family.decisionText({ status: 'cancelled', rawStatus: 'cancelled', resolveReason: null }), 'Ailelerce iptal edildi ya da davet cevaplanmadı');
});

test('Aileler › Mücadeleler: hangi karar hangi mücadelede; gerekçeli gövdeler (uygulamanın denetimi önce sayfada)', () => {
  const show = (c: any, may = true) => Object.entries(family.challengeActions(c, may)).filter(([, v]) => v).map(([k]) => k);
  // Finished or disputed: keep or void; an invite or an accepted one (started or not): stop.
  assert.deepEqual(show(fight), ['keep', 'void']);
  assert.deepEqual(show({ ...fight, status: 'done', rawStatus: 'done', dispute: null }), ['keep', 'void']);
  assert.deepEqual(show({ ...fight, status: 'done', rawStatus: 'done', resolveReason: 'Hile yok' }), ['void'], 'sonucu geçerli sayılmışta yeniden "Sonuç geçerli" yok');
  assert.deepEqual(show({ ...fight, resolveReason: 'Hile yok' }), ['keep', 'void'], 'sonra yeniden itiraz edilen');
  for (const [status, rawStatus] of [['pending', 'pending'], ['scheduled', 'accepted'], ['live', 'accepted'], ['live', undefined]]) {
    assert.deepEqual(show({ ...fight, status, rawStatus }), ['cancel'], `${status}`);
  }
  for (const status of ['void', 'declined', 'cancelled']) assert.deepEqual(show({ ...fight, status, rawStatus: status }), [], status);
  assert.deepEqual(show(fight, false), [], 'yetkisiz: düğme yok');

  assert.deepEqual(family.resolveBody('7', 'keep', '  Puanlar incelendi  '), { id: '7', outcome: 'keep', reason: 'Puanlar incelendi' });
  assert.deepEqual(family.resolveBody(7, 'void', 'Sahte hesaplar'), { id: '7', outcome: 'void', reason: 'Sahte hesaplar' });
  assert.equal(family.resolveBody('7', 'sil', 'Sahte hesaplar').error, 'Kararı seçin: sonuç geçerli ya da geçersiz');
  assert.equal(family.resolveBody('7', 'void', 'ab').error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal(family.resolveBody('7', 'keep').error, 'Gerekçe 3–300 karakter olmalı', 'gerekçe zorunlu');
  assert.deepEqual(family.stopBody('7', ' Aile askıda '), { id: '7', reason: 'Aile askıda' });
  assert.equal(family.stopBody('7', 'x'.repeat(301)).error, 'Gerekçe 3–300 karakter olmalı');
  assert.deepEqual(['keep', 'void', 'cancel'].map(family.challengeDone), ['Sonuç geçerli sayıldı', 'Mücadele geçersiz sayıldı; ödülleri geri alındı', 'Mücadele durduruldu']);
});

test('Aileler › Mücadeleler sayfası: sekme, süzgeç, uçlar, kararlar ve onay; aileler Aile ID ile, kişiler 8 haneli ID ile', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-families.js', import.meta.url), 'utf8');
  assert.ok(page.includes("${tab === 'challenges' && html`<${FamilyChallenges} onOpenFamily=${setOpen} />`}"), 'satırdaki aile, ailenin penceresini açar');
  assert.ok(page.includes('const list = useApi(challengeQuery(status));') && page.includes('CHALLENGE_FILTERS.map('), 'süzgeç uygulamanın sunucusunda');
  assert.match(page, /function FamilyChallenges\(\{ onOpenFamily \}\) \{\r?\n  const \{ can \} = useApp\(\);\r?\n  const may = can\('app\.users'\);/);
  assert.ok(page.includes('const a = challengeActions(c, may);'));
  assert.ok(page.includes("post(kind === 'cancel' ? '/api/app/families/challenges/cancel' : '/api/app/families/challenges/resolve', body)"));
  assert.ok(page.includes("kind === 'cancel' ? stopBody(c.id, reason) : resolveBody(c.id, kind, reason)"), 'gerekçe gönderilmeden önce sayfada denetlenir');
  assert.ok(page.includes("if (kind === 'void' && !confirm(`${names} mücadelesi geçersiz sayılsın mı? Kazananın deneyimi, prestiji ve rozeti geri alınır.`)) return;"));
  assert.ok(page.includes('if (e?.status === 404 || e?.status === 409) onDone(null);'), 'ret sonrası liste yeniden okunur');
  assert.ok(page.includes('const c = open ? d.challenges.find((x) => x.id === open) : null;'), 'karardan sonra pencere mücadelenin yeni hâlini gösterir');
  for (const label of ['Mücadeleler', 'Davet eden', 'Davet edilen', 'İtiraz / karar', 'Puanın parçaları', 'Sonuç geçerli', 'Geçersiz say', 'Durdur', 'Aileyi aç', 'Mücadele yok', 'Aile ID ${s.id}']) assert.ok(page.includes(label), label);
  // A family by its name and Aile ID; a person by name and 8-digit ID (the dispute's): no account id is printed.
  assert.doesNotMatch(page, /\$\{[a-z.]*(leader|actor|target|m|p|to|disputeBy|person)\.id\}/);
});

// Aile Faz 5 (the app's family-eco.mjs): the collection's pieces as staff see them (kind, holder, where each comes from
// with its requirement, how long, whether a member keeps it, its picture), the form with the app's checks, a family's
// pieces (where each came from, held or not, worn), a piece given or taken back, and Birlik Anıtı's months.
const kule = { id: 'anit-kule', kind: 'chat_theme', kindName: 'Sohbet teması', scope: 'family', name: 'Işık Kulesi', description: 'Birlik Anıtı’nın dördüncü aşaması (30 gün)', art: 'bolt', colors: ['#3DD6C6', '#2A7FFF'], source: 'monument', requirement: 4, days: 30, keeps: false, active: true, sort: 100 };
const sadik = { id: 'unvan-sadik', kind: 'title', kindName: 'Unvan', scope: 'member', name: 'Sadık Üye', description: 'Kişisel Lv.3', art: 'heart', colors: ['#FF5FA2', '#7C5CFF'], source: 'member_level', requirement: 3, days: null, keeps: true, active: true, sort: 200 };
const { kindName: _kule, ...kuleStored } = kule;
const { kindName: _sadik, ...sadikStored } = sadik;

test('Aileler › Koleksiyon: tür, sahibi, kaynak ve koşulu, süre, ayrılınca, görsel ve renkler', () => {
  assert.deepEqual(family.ITEM_KINDS.map(([k]: [string]) => k), ['badge', 'frame', 'chat_theme', 'medal', 'title', 'cover', 'room_theme', 'entry', 'emoji']);
  assert.equal(family.itemKindText('chat_theme'), 'Sohbet teması');
  assert.equal(family.itemKindText('aura', { aura: 'Aura' }), 'Aura', 'uygulamanın yeni türü adıyla');
  assert.equal(family.itemKindText('aura'), 'aura');
  assert.deepEqual(family.kindOptions({ badge: 'Rozet', aura: 'Aura' }), [['badge', 'Rozet'], ['aura', 'Aura']]);
  assert.equal(family.kindOptions(null).length, 9, 'liste gelmezse sayfanınki');
  // What is worn where (the app's SLOTS): a family its badge, frame, chat theme and medal; a member a title and medal.
  assert.deepEqual(['badge', 'frame', 'chat_theme', 'medal', 'title', 'cover'].map((k) => family.wearable(k, 'family')), [true, true, true, true, false, false]);
  assert.deepEqual(['title', 'medal', 'badge'].map((k) => family.wearable(k, 'member')), [true, true, false]);
  assert.equal(family.slotsText('family'), 'Rozet, Çerçeve, Sohbet teması, Madalya');
  assert.equal(family.slotsText('member'), 'Unvan, Madalya');
  assert.deepEqual(['family', 'member', 'klan'].map(family.itemScopeText), ['Aile', 'Kişi', 'klan']);

  // The sources per holder, and each with its requirement in words.
  assert.deepEqual(family.sourceOptions('family').map(([k]: [string]) => k), ['level', 'week', 'challenge', 'monument', 'chest', 'staff']);
  assert.deepEqual(family.sourceOptions('member').map(([k]: [string]) => k), ['member_level', 'staff']);
  assert.equal(family.sourceText(kule), 'Birlik Anıtı · 4. aşama: Işık Kulesi');
  assert.equal(family.sourceText(sadik), 'Kişisel seviye · Lv.3');
  assert.equal(family.sourceText({ source: 'level', requirement: 6 }), 'Aile seviyesi · Lv.6');
  assert.equal(family.sourceText({ source: 'week', requirement: 3 }), 'Haftalık sıralama · ilk 3');
  assert.equal(family.sourceText({ source: 'week', requirement: 1 }), 'Haftalık sıralama · birinci');
  assert.equal(family.sourceText({ source: 'challenge', requirement: 0 }), 'Aile Mücadelesi · kazanan');
  assert.equal(family.sourceText({ source: 'chest', requirement: 3 }), 'Aile Hazinesi · Altın Sandık');
  assert.equal(family.sourceText({ source: 'staff', requirement: 0 }), 'Yönetim verir');
  assert.equal(family.sourceText({ source: 'yeni', requirement: 0 }), 'yeni');
  assert.deepEqual(family.STAGES.map(([, n]: [number, string]) => n), ['Temel Taşı', 'Birlik Sütunları', 'Aile Mührü', 'Işık Kulesi', 'Birlik Anıtı']);
  assert.deepEqual(family.CHESTS.map(([, n]: [number, string]) => n), ['Bronz Sandık', 'Gümüş Sandık', 'Altın Sandık', 'Elmas Sandık']);
  assert.deepEqual([family.itemDaysText(kule), family.itemDaysText(sadik)], ['30 gün', 'Kalıcı']);
  assert.deepEqual([family.keepsText(kule), family.keepsText(sadik), family.keepsText({ ...sadik, keeps: false })], ['', 'kalır', 'gider']);

  // The picture: the app's 3D icon (its PNG here) by its name as the app spells it, or an emoji; a word is refused.
  assert.deepEqual(family.artOf('bolt'), { icon: '/img/icons/bolt.png', label: 'Şimşek', text: '' });
  assert.equal(family.artOf('userAdd').icon, '/img/icons/user-add.png');
  assert.deepEqual(family.artOf('🎉'), { icon: null, label: '🎉', text: '🎉' });
  assert.equal(family.artError('trophy'), '');
  assert.equal(family.artError('🏛️'), '');
  assert.equal(family.artError('Trophy'), '“Trophy” uygulamanın 3B ikonlarından biri değil: listeden seçin ya da bir emoji yazın', 'uygulama adı harfi harfine okur');
  assert.match(family.artError('şimşek'), /3B ikonlarından biri değil/, 'telefonda yazı olarak görünürdü');
  assert.equal(family.artError(''), 'Görsel: uygulamanın 3B ikonlarından birinin adı ya da bir emoji');
  assert.equal(family.artError('🎉'.repeat(17)), 'Görsel: uygulamanın 3B ikonlarından birinin adı ya da bir emoji', 'en çok 32');
  // The swatch: the two colours top left to bottom right; a bad colour is never written into the style.
  assert.equal(family.pieceStyle(kule.colors), 'width:36px;height:36px;font-size:18px;background:linear-gradient(135deg, #3DD6C6, #2A7FFF)');
  assert.equal(family.pieceStyle(['#fff;x', '#000000'], 28), 'width:28px;height:28px;font-size:14px;background:var(--surface-2)');
  assert.match(family.pieceStyle(undefined), /background:var\(--surface-2\)$/);
});

test('Aileler › Koleksiyon: parça formu ve gövdesi (uygulamanın denetimi önce sayfada), kaynak ve sahip değişince, aç/kapat', () => {
  // The form from a piece and back: every field, in the app's order.
  const form = family.itemForm(kule);
  assert.deepEqual(form, { id: 'anit-kule', kind: 'chat_theme', scope: 'family', name: 'Işık Kulesi', description: kule.description, art: 'bolt', colors: ['#3DD6C6', '#2A7FFF'], source: 'monument', requirement: '4', days: '30', keeps: false, active: true, sort: '100' });
  assert.deepEqual(family.itemBody(form, { was: kule }), kuleStored);
  assert.deepEqual(Object.keys(family.itemBody(form, { was: kule })), ['id', 'kind', 'scope', 'name', 'description', 'art', 'colors', 'source', 'requirement', 'days', 'keeps', 'active', 'sort']);
  assert.deepEqual(family.itemBody(family.itemForm(sadik), { was: sadik }), sadikStored);
  assert.deepEqual(family.itemForm(null), family.NEW_ITEM);
  // A new piece: the code lower-cased, a colour input's lower-case value as #RRGGBB, a staff piece's requirement 0.
  const bayram = { ...family.NEW_ITEM, id: ' Rozet-Bayram ', name: ' Bayram Rozeti ', art: '🎉', colors: ['#f6bd60', '#ff5fa2'], source: 'staff', requirement: '7', days: '7', sort: '300' };
  assert.deepEqual(family.itemBody(bayram, { taken: ['anit-kule'] }), { id: 'rozet-bayram', kind: 'badge', scope: 'family', name: 'Bayram Rozeti', description: '', art: '🎉', colors: ['#F6BD60', '#FF5FA2'], source: 'staff', requirement: 0, days: 7, keeps: false, active: true, sort: 300 });
  assert.equal(family.itemBody({ ...bayram, days: '' }).days, null, 'boş süre: kalıcı');
  assert.equal(family.itemBody({ ...bayram, sort: '' }).sort, 0);
  assert.equal(family.itemBody({ ...bayram, keeps: true }).keeps, false, 'aile parçası ayrılınca kalmaz');
  assert.equal(family.itemBody({ ...bayram, active: false }).active, false);

  // The app's refusals, said on the page first (in its own words where it has them).
  assert.match(family.itemBody({ ...bayram, id: 'anit-kule' }, { taken: ['anit-kule'] }).error, /“anit-kule” kodlu bir parça var/, 'eklerken var olan kodun üstüne yazılmaz');
  for (const id of ['a', 'rozet bayram', 'x'.repeat(33), 'çiçek']) assert.equal(family.itemBody({ ...bayram, id }).error, 'Parça kodu 2–32 küçük harf, rakam, - ya da _ olmalı', id);
  assert.equal(family.itemBody({ ...form, scope: 'member', source: 'staff' }, { was: kule }).error, 'Bir parçanın ailenin mi kişinin mi olduğu değişmez; yeni parça ekleyin');
  assert.equal(family.itemBody({ ...bayram, scope: 'klan' }).error, 'Parça ailenin ya da kişinin olmalı');
  assert.equal(family.itemBody({ ...bayram, kind: 'aura' }).error, 'Parçanın türünü seçin');
  assert.equal(family.itemBody({ ...bayram, kind: 'aura' }, { kinds: { aura: 'Aura' } }).kind, 'aura', 'uygulamanın listesindeki tür');
  assert.equal(family.itemBody({ ...bayram, name: 'B' }).error, 'Ad 2–40 karakter olmalı');
  assert.equal(family.itemBody({ ...bayram, name: 'x'.repeat(41) }).error, 'Ad 2–40 karakter olmalı');
  assert.equal(family.itemBody({ ...bayram, description: 'x'.repeat(161) }).error, 'Açıklama en çok 160 karakter olmalı', 'uygulama da reddeder (eskiden sessizce keserdi)');
  assert.match(family.itemBody({ ...bayram, art: 'tnt' }).error, /“tnt” uygulamanın 3B ikonlarından biri değil/);
  assert.equal(family.itemBody({ ...bayram, colors: ['#F6BD60'] }).error, 'İki renk seçin (#RRGGBB)');
  assert.equal(family.itemBody({ ...bayram, colors: ['#F6BD60', 'red'] }).error, 'İki renk seçin (#RRGGBB)');
  assert.equal(family.itemBody({ ...bayram, source: 'member_level' }).error, 'Parçanın kaynağını seçin: Aile seviyesi, Haftalık sıralama, Aile Mücadelesi, Birlik Anıtı, Aile Hazinesi, Yönetim');
  assert.equal(family.itemBody({ ...bayram, scope: 'member', source: 'chest' }).error, 'Parçanın kaynağını seçin: Kişisel seviye, Yönetim');
  for (const requirement of ['0', '7']) assert.equal(family.itemBody({ ...bayram, source: 'chest', requirement }).error, 'Sandık parçasının koşulu sandık türüdür (1–4)', requirement);
  assert.equal(family.itemBody({ ...bayram, source: 'monument', requirement: '6' }).error, 'Anıt parçasının koşulu aşamadır (1–5)');
  assert.equal(family.itemBody({ ...bayram, source: 'week', requirement: '0' }).error, 'Haftalık parçanın koşulu sıradır: 1–3 (haftanın ilk üçü ödüllendirilir)', 'hiçbir aileye gitmeyecek parça');
  assert.equal(family.itemBody({ ...bayram, source: 'week', requirement: '5' }).error, 'Haftalık parçanın koşulu sıradır: 1–3 (haftanın ilk üçü ödüllendirilir)');
  for (const requirement of ['', '101', '2,5']) assert.equal(family.itemBody({ ...bayram, source: 'level', requirement }).error, 'Aile seviyesi 0–100 arasında tam sayı olmalı', requirement);
  assert.equal(family.itemBody({ ...bayram, scope: 'member', source: 'member_level', requirement: '-1' }).error, 'Kişisel seviye 0–100 arasında tam sayı olmalı');
  assert.equal(family.itemBody({ ...bayram, source: 'level', requirement: '6' }).requirement, 6);
  assert.equal(family.itemBody({ ...bayram, source: 'challenge', requirement: '9' }).requirement, 0, 'mücadele parçasının koşulu yok');
  for (const days of ['0', '366', '1,5']) assert.equal(family.itemBody({ ...bayram, days }).error, 'Süre 1–365 gün olmalı (boş: kalıcı)', `${days}: uygulama da reddeder (eskiden kalıcı sayardı)`);
  assert.equal(family.itemBody({ ...bayram, sort: '10001' }).error, 'Sıra 0–10.000 arasında tam sayı olmalı', 'uygulama da reddeder (eskiden 0 sayardı)');

  // The source picked gives the requirement it starts with; the holder (adding only) its sources, and keeping.
  const fresh = family.itemForm(null);
  assert.deepEqual(['chest', 'monument', 'week', 'level', 'member_level', 'challenge'].map((s) => family.withSource(fresh, s).requirement), ['1', '1', '3', '2', '3', '0']);
  assert.equal(family.withSource({ ...fresh, source: 'level', requirement: '6' }, 'level').requirement, '6', 'aynı kaynak: koşul kalır');
  const member = family.withItemScope({ ...fresh, source: 'chest', requirement: '2' }, 'member');
  assert.deepEqual([member.scope, member.source, member.requirement], ['member', 'member_level', '3']);
  const staffMember = family.withItemScope({ ...fresh, keeps: true }, 'member');
  assert.deepEqual([staffMember.source, staffMember.keeps], ['staff', true], 'yönetim parçası kişide de var');
  assert.equal(family.withItemScope(staffMember, 'family').keeps, false);

  // Switching on or off sends the piece as it is.
  assert.deepEqual(family.itemToggleBody(kule), { ...kuleStored, active: false });
  assert.deepEqual(family.itemToggleBody({ ...sadik, active: false, description: undefined }), { ...sadikStored, description: '', active: true });
});

test('Aileler › Koleksiyon ve Anıt: ailenin parçaları (kaynak, durum, süre, takılı), Parça ver ve Geri al, Anıt ayları', () => {
  const can = (...have: string[]) => (p: string) => have.includes(p);
  assert.deepEqual(family.windowTabs(can('app.complaints')).map(([k]: [string]) => k), ['family', 'chat'], 'Koleksiyon ve Anıt yalnız Kullanıcılar yetkisiyle');
  assert.equal(family.monumentQuery('12'), '/api/app/families/monument?id=12');

  // Where each piece came from, from the app's key.
  const from = (source: string, item: any = {}) => family.ownedSourceText({ item, source });
  assert.equal(from('level'), 'Aile seviyesi');
  assert.equal(from('staff'), 'Yönetim verdi');
  assert.equal(from('member_level'), 'Kişisel seviye');
  assert.equal(from('week:2026-11-23'), 'Haftalık sıralama (23.11.2026 haftası)');
  assert.equal(from('challenge:7'), 'Aile Mücadelesi kazandı');
  assert.equal(from('chest:4'), 'Aile Hazinesi: Elmas Sandık');
  assert.equal(from('2026-11-01:4'), 'Birlik Anıtı: Kasım 2026, 4. aşama (Işık Kulesi)');
  assert.equal(from('', kule), 'Birlik Anıtı', 'anahtar yoksa parçanın kaynağı');
  assert.equal(from(''), '—');

  const now = Date.parse('2026-11-30T12:00:00.000Z');
  const held = { item: kule, since: '2026-11-28T21:00:00.000Z', until: '2026-12-28T21:00:00.000Z', revoked: null, source: '2026-11-01:4' };
  const ran = { ...held, until: '2026-11-29T21:00:00.000Z' };
  const back = { item: { id: 'eski-parca' }, since: '2026-11-01T10:00:00.000Z', until: null, revoked: '2026-11-02T10:00:00.000Z', source: 'staff' };
  assert.deepEqual([held, ran, back].map((o) => family.holds(o, now)), [true, false, false]);
  assert.deepEqual([held, ran, back].map((o) => family.ownedState(o, now)), [['Ailede', 'ok'], ['Süresi doldu', 'warn'], ['Geri alındı', 'bad']]);
  assert.deepEqual([family.ownedUntilText(held), family.ownedUntilText(back)], ['29.12.2026 00:00 kadar', 'kalıcı']);
  // Geri al: on a piece not taken back yet (one run out too: the app keeps it worn), by the page's staff.
  assert.deepEqual([held, ran, back].map((o) => family.mayRevokePiece(o, true)), [true, true, false]);
  assert.equal(family.mayRevokePiece(held, false), false, 'yetkisiz ya da kapanmış aile: Geri al yok');
  // Where the family wears it (the detail's `equipped`).
  const equipped = { chat_theme: { id: 'anit-kule', name: 'Işık Kulesi', art: 'bolt', colors: kule.colors }, badge: { id: 'rozet-birlik' } };
  assert.equal(family.wornAs(equipped, 'anit-kule'), 'Sohbet teması');
  assert.equal(family.wornAs(equipped, 'unvan-sadik'), '');
  assert.equal(family.wornAs(undefined, 'anit-kule'), '');

  // Parça ver: the family's pieces, switched on, that it doesn't hold now (run out or taken back ones may come back).
  const tema = { ...kule, id: 'tema-gece', source: 'level', requirement: 4 };
  const items = [kule, sadik, tema, { ...kule, id: 'kapali', active: false }, { ...kule, id: 'eski-parca', source: 'staff' }];
  assert.deepEqual(family.grantOptions(items, [held, back], now).map((x: any) => x.id), ['tema-gece', 'eski-parca']);
  assert.deepEqual(family.grantOptions(items, [ran], now).map((x: any) => x.id), ['anit-kule', 'tema-gece', 'eski-parca'], 'süresi dolan yeniden verilir');
  assert.deepEqual(family.pieceBody('12', 'tema-gece', '  Bayram birincisi  '), { id: '12', item: 'tema-gece', reason: 'Bayram birincisi' });
  assert.deepEqual(family.pieceBody(12, 'anit-kule', 'Hile'), { id: '12', item: 'anit-kule', reason: 'Hile' });
  assert.equal(family.pieceBody('12', '', 'Bayram birincisi').error, 'Bir parça seçin');
  for (const reason of [undefined, 'ab', 'x'.repeat(301)]) assert.equal(family.pieceBody('12', 'anit-kule', reason).error, 'Gerekçe 3–300 karakter olmalı', String(reason));

  // Birlik Anıtı: a month's name, still counting or not, its points and stage, each stage with when (Türkiye's time).
  assert.deepEqual(['2026-11-01', '2027-01-01', '2026-05-01', null].map(family.monthText), ['Kasım 2026', 'Ocak 2027', 'Mayıs 2026', '—']);
  assert.equal(family.thisSeason(Date.parse('2026-11-30T20:59:00.000Z')), '2026-11-01');
  assert.equal(family.thisSeason(Date.parse('2026-11-30T21:00:00.000Z')), '2026-12-01', 'ay Türkiye saatiyle döner');
  const month = family.monumentRow({ season: '2026-11-01', points: 7250, stage: 4, reached: { 1: '2026-11-03T18:00:00.000Z', 2: '2026-11-09T20:00:00.000Z', 3: '2026-11-17T19:00:00.000Z', 4: '2026-11-28T21:00:00.000Z' } }, now);
  assert.deepEqual([month.month, month.current, month.points, month.stage, month.stageText, month.done], ['Kasım 2026', true, '7.250', 4, '4/5 · Işık Kulesi', false]);
  assert.deepEqual(month.reached.map((x: any) => [x.n, x.name, x.at]), [[1, 'Temel Taşı', '03.11.2026 21:00'], [2, 'Birlik Sütunları', '09.11.2026 23:00'], [3, 'Aile Mührü', '17.11.2026 22:00'], [4, 'Işık Kulesi', '29.11.2026 00:00'], [5, 'Birlik Anıtı', null]]);
  const done = family.monumentRow({ season: '2026-10-01', points: 12_500, stage: 5, reached: {} }, now);
  assert.deepEqual([done.current, done.stageText, done.done], [false, '5/5 · Birlik Anıtı', true]);
  assert.equal(family.monumentRow({ season: '2026-09-01', points: 120, stage: 0, reached: {} }, now).stageText, 'Henüz aşama yok');
  // The ecosystem off in the app (the detail's `eco`); an app that doesn't say: nothing.
  assert.equal(family.ecoOffText({ eco: false }), 'Aile ekosistemi kapalı — Aile ve ilişki › Aile ekosistemi');
  assert.deepEqual([family.ecoOffText({ eco: true }), family.ecoOffText({})], ['', '']);
});

test('Aileler › Koleksiyon ve Anıt: üyelerin parçaları (kim, başka aileden, geçerli mi), üyeye Parça ver ve Geri al', () => {
  const now = Date.parse('2026-11-30T12:00:00.000Z');
  const ayse = { name: 'Ayşe', id: '10057925' };
  const mine = { item: sadik, person: ayse, here: true, since: '2026-11-20T10:00:00.000Z', until: null, revoked: null, source: 'member_level', equipped: true };
  const kept = { ...mine, here: false, source: 'staff', equipped: false };
  const left = { ...mine, item: { ...sadik, id: 'madalya-gece', kind: 'medal', keeps: false }, here: false };
  const ran = { ...mine, until: '2026-11-29T12:00:00.000Z' };
  const back = { ...mine, revoked: '2026-11-25T10:00:00.000Z', equipped: false };
  const gone = { ...mine, item: { id: 'eski-unvan' }, here: false };
  // The person by name and the 8-digit ID (the app's `person.id` is the profile's ID), never an account id.
  assert.deepEqual(family.memberWho(mine), { name: 'Ayşe', no: '10057925' });
  assert.deepEqual(family.memberWho({}), { name: '—', no: null });
  // Held as the app's `valid`: given here, or kept from another family only when the piece keeps.
  assert.deepEqual([mine, kept, left, ran, back, gone].map((o) => family.memberHolds(o, now)), [true, true, false, false, false, false]);
  assert.deepEqual([mine, kept, left, ran, back].map((o) => family.memberState(o, now).slice(0, 2)), [['Üyede', 'ok'], ['Üyede', 'ok'], ['Burada geçmez', ''], ['Süresi doldu', 'warn'], ['Geri alındı', 'bad']]);
  assert.match(family.memberState(left, now)[2], /aileden ayrılınca kalmayan parça o ailede kaldı/, 'neden geçmediği');
  assert.equal(family.ownedSourceText(mine), 'Kişisel seviye');
  assert.equal(family.ownedSourceText(kept), 'Yönetim verdi');
  // Geri al: a member's piece not taken back yet (one that doesn't hold here too: the app takes it back by the person).
  assert.deepEqual([mine, left, ran, back].map((o) => family.mayRevokePiece(o, true)), [true, true, true, false]);

  // The picker: members with a 8-digit ID; the pieces a member may get: members', switched on, not held now.
  const members = [{ id: 'u-1', name: 'Ayşe', no: '10057925', rank: 'reis' }, { id: 'u-2', name: 'Can', no: null, rank: 'uye' }, { id: 'u-3', name: 'Ece', no: '10057926', rank: 'uye' }];
  assert.deepEqual(family.memberOptions(members).map((m: any) => m.name), ['Ayşe', 'Ece']);
  assert.deepEqual(family.memberOptions(undefined), []);
  const madalya = { ...sadik, id: 'madalya-gece', kind: 'medal', keeps: false };
  const items = [kule, sadik, madalya, { ...sadik, id: 'kapali-unvan', active: false }];
  assert.deepEqual(family.memberGrantOptions(items, [mine, left], '10057925', now).map((x: any) => x.id), ['madalya-gece'], 'başka aileden gelip burada geçmeyen yeniden verilir');
  assert.deepEqual(family.memberGrantOptions(items, [mine, left], '10057926', now).map((x: any) => x.id), ['unvan-sadik', 'madalya-gece'], 'başka üyenin parçası saymaz');
  assert.deepEqual(family.memberGrantOptions(items, [ran, back], '10057925', now).map((x: any) => x.id), ['unvan-sadik', 'madalya-gece'], 'süresi dolan ve geri alınan yeniden verilir');
  assert.deepEqual(family.memberGrantOptions(items, undefined, '').map((x: any) => x.id), ['unvan-sadik', 'madalya-gece']);

  // The bodies: `member` (the 8-digit ID) last, only for a member's piece; a family's piece's body as before.
  assert.deepEqual(family.pieceBody('12', 'unvan-sadik', '  Etkinlik birincisi ', '10057925'), { id: '12', item: 'unvan-sadik', reason: 'Etkinlik birincisi', member: '10057925' });
  assert.deepEqual(Object.keys(family.pieceBody(12, 'unvan-sadik', 'Hile', '1010 0042')), ['id', 'item', 'reason', 'member']);
  assert.equal(family.pieceBody(12, 'unvan-sadik', 'Hile', '1010 0042').member, '10100042', 'boşluklar gitmez');
  for (const no of ['', null, '1010004', '100579259012', 'ID 101000421']) assert.equal(family.pieceBody('12', 'unvan-sadik', 'Hile', no).error, 'Üyeyi seçin (8 haneli ID)', String(no));
  assert.equal(family.pieceBody('12', '', 'Hile', '10057925').error, 'Bir parça seçin');
  assert.equal(family.pieceBody('12', 'unvan-sadik', 'ab', '10057925').error, 'Gerekçe 3–300 karakter olmalı');
  assert.equal('member' in family.pieceBody('12', 'anit-kule', 'Hile'), false, 'aile parçasında member yok');
  // The form's hint no longer says a member's piece can't be given here.
  assert.deepEqual(family.sourceOptions('member').find(([k]: [string]) => k === 'staff')[2], 'Yalnız yönetim verir: ailenin penceresi › Koleksiyon ve Anıt › Üyelerin parçaları › Parça ver (üye seçilir).');
});

test('Aileler › Koleksiyon: 3B ikonların resimleri panelde; türler, takılanlar, kaynaklar, sandıklar, aşamalar ve cümleler uygulamanınkiyle aynı (uygulamanın deposu yanındaysa)', async (t) => {
  const { existsSync, readFileSync } = await import('node:fs');
  const { dirname, join, resolve } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  for (const [name, file] of family.ICON_ART) assert.equal(readFileSync(join(root, 'web', 'img', 'icons', file)).subarray(1, 4).toString('latin1'), 'PNG', name);
  const repo = process.env.FC_APP_REPO ?? resolve(root, '..', 'cix');
  const file = join(repo, 'server', 'api', 'family-eco.mjs');
  if (!existsSync(file)) return t.skip(`uygulamanın aile ekosistemi yok: ${file}`);
  const src = readFileSync(file, 'utf8');
  const list = (s: string) => [...s.matchAll(/'(\w+)'/g)].map((m) => m[1]);
  // KIND_NAME, SLOTS and itemOf's sources as the app has them.
  const kinds = /export const KIND_NAME = \{([^}]+)\}/.exec(src)![1];
  assert.deepEqual([...kinds.matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]]), family.ITEM_KINDS);
  const slots = /const SLOTS = \{ family: \[([^\]]+)\], member: \[([^\]]+)\] \}/.exec(src)!;
  for (const [i, scope] of [[1, 'family'], [2, 'member']] as const) assert.deepEqual(family.ITEM_KINDS.map(([k]: [string]) => k).filter((k: string) => family.wearable(k, scope)).sort(), list(slots[i]).sort(), scope);
  const sources = /const sources = b\.scope === 'family' \? \[([^\]]+)\] : \[([^\]]+)\];/.exec(src)!;
  assert.deepEqual(family.sourceOptions('family').map(([k]: [string]) => k), list(sources[1]));
  assert.deepEqual(family.sourceOptions('member').map(([k]: [string]) => k), list(sources[2]));
  // The app's own sentences the page says first.
  for (const sentence of ['Parça kodu 2–32 küçük harf, rakam, - ya da _ olmalı', 'Parça ailenin ya da kişinin olmalı', 'Sandık parçasının koşulu sandık türüdür (1–4)', 'Anıt parçasının koşulu aşamadır (1–5)', 'Süre 1–365 gün olmalı (boş: kalıcı)']) assert.ok(src.includes(sentence), sentence);
  // What the page refuses the app refuses too now (it no longer cuts the description or reads a bad length or order
  // as kalıcı or 0); a switched-off piece and a member's piece answer with their own sentences.
  for (const sentence of ['Açıklama en çok 160 harf olmalı', 'Sıra 0–10.000 olmalı', 'Bu parça kapalı: önce Koleksiyon sekmesinden açın', 'haneli ID’sini yaz', 'Bu ID bu ailenin üyesi değil', 'Bu parça bu üyede zaten var', 'Bu parça bu üyede yok']) assert.ok(src.includes(sentence), sentence);
  assert.doesNotMatch(src, /description\.trim\(\)\.slice\(0, 160\)/, 'açıklama kesilmez');
  // The members' pieces (GET …/monument memberOwned): a person by name and the 8-digit ID, whether it was given here.
  assert.match(src, /memberOwned: members\.rows(\.slice\(0, 300\))?\.map\(/, 'memberOwned (Faz 6: en çok 300, memberOwnedMore)');
  assert.ok(src.includes("person: { name: x.name, id: x.public_no === null ? null : String(x.public_no) }"), 'kişi 8 haneli ID ile');
  for (const field of ['here: String(x.family_id) === String(fid)', 'since: x.since', 'until: x.until', 'revoked: x.revoked_at', 'source: x.source_key', 'equipped: Object.values(x.equipped ?? {}).includes(x.item)']) assert.ok(src.includes(field), field);
  // A member's piece is given and taken back by `member`, the 8-digit ID (memberOf), as pieceBody sends it.
  assert.ok(src.includes('const m = await memberOf(c, fid, b.member);'));
  // 12 too until the app's 8-digit IDs (its migration 238) are merged there: the app's deploy runs these tests.
  assert.match(src, /if \(s\.length !== (8|12)\) throw new HttpError\(400, 'Üyenin (8|12) haneli ID’sini yaz'\)/);
  // CHEST_TIERS and MONUMENT_STAGES (family-rules.mjs is plain data).
  const rules: any = await import(pathToFileURL(join(repo, 'server', 'api', 'family-rules.mjs')).href);
  assert.deepEqual(rules.CHEST_TIERS.map((c: any) => [c.tier, c.name]), family.CHESTS);
  assert.deepEqual(rules.MONUMENT_STAGES.map((s: any) => [s.n, s.name]), family.STAGES);
  // The app's 3D icons (Icon3D's SRC): the same names, and the same pictures here.
  const icons = readFileSync(join(repo, 'app', 'src', 'components', 'Icon3D.tsx'), 'utf8');
  const set = [...icons.slice(icons.indexOf('const SRC = {'), icons.indexOf('} as const;')).matchAll(/(\w+): require\('\.\.\/\.\.\/assets\/icons\/([\w-]+\.png)'\)/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(family.ICON_ART.map(([k, f]: [string, string]) => [k, f]), set);
  for (const [, png] of set) assert.ok(readFileSync(join(root, 'web', 'img', 'icons', png)).equals(readFileSync(join(repo, 'app', 'assets', 'icons', png))), png);
});

test('Aileler › Koleksiyon sayfası: sekmeler, uçlar, parça formu (kod ve sahip kilitli, iki renk), Parça ver, Geri al; kişiler ID ile', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-families.js', import.meta.url), 'utf8');
  assert.ok(page.includes("${tab === 'collection' && html`<${FamilyItems} />`}"));
  assert.match(page, /view === 'collection' && can\('app\.users'\)/);
  assert.match(page, /function FamilyItems\(\) \{\r?\n  const \{ can \} = useApp\(\);\r?\n  const may = can\('app\.users'\);/);
  assert.match(page, /function FamilyCollection\(\{ family, members, live, onChanged \}\) \{\r?\n  const \{ can \} = useApp\(\);\r?\n  const may = can\('app\.users'\) && live;/, 'kapanmış ailede parça verme ve geri alma yok');
  assert.ok(page.includes('<${FamilyCollection} family=${x.family} members=${x.members} live=${live}'), 'üyeler pencerenin elindekilerden');
  assert.ok(page.includes("useApi('/api/app/families/items')") && page.includes("post('/api/app/families/items', body)") && page.includes("post('/api/app/families/items', itemToggleBody(x))"));
  assert.ok(page.includes('itemBody(v, { taken: item ? [] : items.map((x) => x.id), was: item, kinds })'), 'eklerken var olan kodun üstüne yazılmaz; sahibi değişmez');
  assert.ok(page.includes("<input value=${v.id} onInput=${set('id')} disabled=${!!item}") && page.includes('<select value=${v.scope} disabled=${!!item}'), 'düzenlerken kod ve sahip kilitli');
  assert.ok(page.includes('<input type="color" aria-label="Birinci renk" value=${v.colors[0]}') && page.includes('<input type="color" aria-label="İkinci renk" value=${v.colors[1]}'), 'iki renk seçici');
  assert.ok(page.includes('useApi(monumentQuery(family.id))'));
  assert.ok(page.includes("post('/api/app/families/items/grant', body)") && page.includes("post('/api/app/families/items/revoke', body)"));
  assert.ok(page.includes('pieceBody(family.id, item, reason)') && page.includes('pieceBody(family.id, piece.id, reason)'), 'gerekçe gönderilmeden önce sayfada denetlenir');
  // A member's piece: the member picked from the window's members (name and ID shown, the ID sent), the pieces they
  // don't hold; taken back with the row's person's ID.
  assert.ok(page.includes('const people = memberOptions(members);') && page.includes('<option value=${p.no}>${p.name} · ID ${p.no}'), 'üye seçici: adı ve 8 haneli ID’si, ID gönderilir');
  assert.ok(page.includes('pieceBody(family.id, item, reason, no)') && page.includes('memberGrantOptions(d.items, memberOwned, no)'));
  assert.ok(page.includes("person ? pieceBody(family.id, piece.id, reason, person.no ?? '') : pieceBody(family.id, piece.id, reason)"), 'üyenin parçası member ile geri alınır');
  assert.ok(page.includes('rows=${theirs}') && page.includes("rowProps=${(o) => (memberHolds(o) ? {} : { class: 'muted' })}") && page.includes('<${Who} p=${memberWho(o)} />'));
  assert.ok(!page.includes('Üyelerin kendi parçaları (unvan, madalya) burada yok'), 'eski not kalktı');
  for (const label of ['Üyelerin parçaları', 'Üyelerin parçası yok', 'üyeye parça ver', 'başka aileden', '>takılı<', 'Üye *']) assert.ok(page.includes(label), label);
  assert.ok(page.includes('grantOptions(d.items, owned)'), 'ailede olan ve kapalı parça verilmez');
  assert.match(page, /mayRevokePiece\(o, may\) \? html`<\$\{Button\} kind="ghost" onClick=\$\{\(\) => setForm\(\{ kind: 'revoke', owned: o \}\)\}>Geri al</);
  assert.match(page, /rowProps=\$\{\(o\) => \(holds\(o\) \? \{\} : \{ class: 'muted' \}\)\}/, 'geri alınan ve süresi dolan gri');
  for (const label of ['Koleksiyon ve Anıt', '+ Parça ekle', 'Parça ver', 'parçayı geri al', 'Aileden ayrılınca', 'Birlik Anıtı', 'Aşamanın tamamlandığı an', 'Ailenin parçası yok', 'Parça yok', 'takılmaz']) assert.ok(page.includes(label), label);
  // A person is their name and 8-digit ID: no account id is printed.
  assert.doesNotMatch(page, /\$\{[a-z.]*(person|actor|member|event|leader|disputeBy)\.id\}/);
});

// Aile Faz 6 (the app's family-guard.mjs): the hourly scan's flags as staff see them (kind, what was seen, state), the
// decisions each state allows, their bodies with the app's checks, the scan's answer, the overview's card.
test('Aileler › Şüpheli: türler, ne görüldü, durumlar ve süzgeç, hangi durumda hangi karar, gövdeler, tarama, genel bakış kartı', () => {
  assert.deepEqual(family.SUSPICION_KINDS.map(([k]: [string]) => k), ['shared_device', 'join_hop', 'gift_ring', 'reward_hop']);
  assert.equal(family.suspicionKindText({ kind: 'gift_ring' }), 'Karşılıklı büyük hediye');
  assert.equal(family.suspicionKindText({ kind: 'sahte_ses', kindName: 'Sahte ses' }), 'Sahte ses', 'uygulamanın yeni türü adıyla');
  assert.equal(family.suspicionKindText({ kind: 'sahte_ses' }), 'sahte_ses');

  // What the scan saw, from the app's detail per kind; another person by their 8-digit ID.
  assert.equal(family.suspicionDetail({ kind: 'shared_device', detail: { accounts: 3 } }), 'Bu ailenin 3 üyesi son 30 günde aynı telefonu kullandı');
  assert.equal(family.suspicionDetail({ kind: 'join_hop', detail: { joins: 4 } }), 'Son 7 günde 4 kez aileye katıldı');
  assert.equal(family.suspicionDetail({ kind: 'gift_ring', detail: { with: '10482931', sent: 25_000, received: 22_400 } }), 'ID 10482931 ile son 7 günde karşılıklı: gönderdiği 25.000 jeton, aldığı 22.400 jeton');
  assert.equal(family.suspicionDetail({ kind: 'gift_ring', detail: { with: null, sent: 30_000, received: 21_000 } }), 'Bir üye ile son 7 günde karşılıklı: gönderdiği 30.000 jeton, aldığı 21.000 jeton', 'hesabı silinen öbür kişi');
  assert.equal(family.suspicionDetail({ kind: 'reward_hop', detail: { families: 3 } }), 'Son 30 günde 3 farklı ailede görev ödülü aldı');
  assert.equal(family.suspicionDetail({ kind: 'sahte_ses', detail: { minutes: 90 } }), 'minutes: 90', 'bilinmeyen tür: alanları olduğu gibi');
  assert.equal(family.suspicionDetail({ kind: 'sahte_ses', detail: null }), '—');

  // The states, the filter and the list's query.
  assert.deepEqual(family.SUSPICION_FILTERS, [['', 'Tümü'], ['open', 'Bakılacak'], ['held', 'Bekletilen'], ['cleared', 'Temizlenen'], ['reversed', 'Geri alınan']]);
  assert.equal(family.suspicionQuery(''), '/api/app/families/suspicions');
  assert.equal(family.suspicionQuery('held'), '/api/app/families/suspicions?status=held');
  assert.equal(family.suspicionQuery('held&kind=x'), '/api/app/families/suspicions', 'bilinmeyen durum gönderilmez');
  assert.equal(family.suspicionQuery('held', 'gift_ring'), '/api/app/families/suspicions?status=held&kind=gift_ring');
  assert.equal(family.suspicionQuery('', 'join_hop'), '/api/app/families/suspicions?kind=join_hop');
  assert.equal(family.suspicionQuery('open', 'sahte'), '/api/app/families/suspicions?status=open', 'bilinmeyen tür gönderilmez');
  // Past the app's 200 (its `more`): a line that says to narrow the list.
  assert.equal(family.suspicionsMoreText({ more: true }), 'Yalnız en yeni 200 kayıt gösteriliyor; daha fazlası var: durum ya da tür süzgeciyle daraltın.');
  assert.deepEqual([family.suspicionsMoreText({ more: false }), family.suspicionsMoreText({})], ['', '']);
  assert.equal(family.SUSPICION_REOPEN_DAYS, 30);
  assert.match(family.suspicionStatusOf('cleared')[3], /30 gün kapalı; tarama sonra aynı durumu hâlâ görürse yeniden açılır/);
  assert.match(family.suspicionStatusOf('held')[3], /yazılıyor ama eklenmiyor, bekliyor/);
  assert.deepEqual(['open', 'held', 'cleared', 'reversed'].map((s) => family.suspicionStatusOf(s).slice(1, 3)), [['Bakılacak', 'warn'], ['Bekletilen', 'bad'], ['Temizlenen', 'ok'], ['Geri alınan', '']]);
  assert.deepEqual(family.suspicionStatusOf('yeni').slice(0, 2), ['yeni', 'yeni']);

  // Which decision in which state (the app's decide route): release only held points; once reversed, only clear;
  // nothing that changes nothing (holding held points again, clearing a cleared flag).
  const actions = (status: string) => family.suspicionActions({ status }, true);
  assert.deepEqual(['open', 'held', 'cleared', 'reversed', 'yeni'].map(actions), [['hold', 'reverse', 'clear'], ['release', 'reverse', 'clear'], ['hold', 'reverse'], ['clear'], []]);
  assert.deepEqual(family.suspicionActions({ status: 'open' }, false), [], 'yetkisiz: karar yok');
  assert.deepEqual(family.SUSPICION_ACTIONS.map(([k, b]: [string, string]) => [k, b]), [['hold', 'Beklet'], ['release', 'Serbest bırak'], ['reverse', 'Puanları geri al'], ['clear', 'Temizle']]);

  // The bodies: the reason (3–300) always, the days (1–30) only to take points back.
  assert.deepEqual(family.decideBody('7', 'hold', '  Aynı telefondan üç hesap  '), { id: '7', action: 'hold', reason: 'Aynı telefondan üç hesap' });
  assert.deepEqual(family.decideBody(7, 'reverse', 'Ayarlanmış hediyeler', ' 14 '), { id: '7', action: 'reverse', reason: 'Ayarlanmış hediyeler', days: 14 });
  assert.deepEqual(Object.keys(family.decideBody(7, 'clear', 'Sorun yok', '14')), ['id', 'action', 'reason'], 'gün yalnız geri almada');
  for (const action of ['release', 'clear']) assert.deepEqual(family.decideBody(7, action, 'İtiraz inandırıcı'), { id: '7', action, reason: 'İtiraz inandırıcı' });
  for (const days of ['', '0', '31', '2,5', 'yedi']) assert.equal(family.decideBody(7, 'reverse', 'Hile', days).error, 'Geri alınacak gün sayısı 1–30 olmalı', days);
  for (const reason of [undefined, 'ab', 'x'.repeat(301)]) assert.equal(family.decideBody(7, 'hold', reason).error, 'Gerekçe 3–300 karakter olmalı', String(reason));
  assert.equal(family.decideBody(7, 'delete', 'Hile').error, 'Karar: beklet, serbest bırak, temizle ya da puanları geri al');
  assert.equal(family.REVERSE_DAYS, '7', 'uygulamanın gün göndermeyene saydığı');

  // What the toasts say: how many movements a reverse took back; what the scan found (or that it found nothing).
  assert.deepEqual(['hold', 'release', 'clear'].map((a) => family.decideDone(a, { ok: true, reversed: 0, released: 0 })), ['Puanlar bekletiliyor', 'Serbest bırakıldı; kayıt yeniden bakılacaklarda', 'Kayıt temizlendi']);
  assert.equal(family.decideDone('release', { ok: true, reversed: 0, released: 1234 }), 'Serbest bırakıldı; bekleyen 1.234 puan hareketi eklendi; kayıt yeniden bakılacaklarda');
  assert.equal(family.decideDone('clear', { ok: true, reversed: 0, released: 3 }), 'Kayıt temizlendi; bekleyen 3 puan hareketi eklendi');
  assert.equal(family.decideDone('release', { ok: true, reversed: 0 }), 'Serbest bırakıldı; kayıt yeniden bakılacaklarda', 'released göndermeyen uygulama');
  assert.equal(family.decideDone('reverse', { ok: true, reversed: 12, released: 0 }), '12 puan hareketi geri alındı (bekleyenler iptal)');
  assert.equal(family.decideDone('reverse', { ok: true, reversed: 0, released: 0 }), 'Geri alınacak ya da bekleyen puan hareketi yoktu; kayıt Geri alınan oldu');
  assert.equal(family.suspicionCountsText({ open: 1234, held: 1 }), 'Bakılacak 1.234 · Bekletilen 1');
  // The scan: how many are new (or opened again) of all it saw; switched off, said plainly.
  assert.equal(family.scanDone({ found: 3, fresh: 1, off: false, counts: { open: 5, held: 1 } }), '1 yeni · bu taramada 3 kayıt görüldü · Bakılacak 5 · Bekletilen 1');
  assert.equal(family.scanDone({ found: 2, fresh: 0, off: false, counts: { open: 2, held: 0 } }), '0 yeni · bu taramada 2 kayıt görüldü · Bakılacak 2 · Bekletilen 0');
  assert.equal(family.scanDone({ found: 0, fresh: 0, off: false, counts: { open: 5, held: 1 } }), 'Tarama bir şey bulmadı · Bakılacak 5 · Bekletilen 1');
  assert.equal(family.scanDone({ found: 0, fresh: 0, off: true, counts: { open: 5, held: 1 } }), 'Tarama kapalı: hiçbir şey taranmadı (Aile ve ilişki › Aile güvenliği › Şüpheli etkinlik taraması)');

  // Puanlar: a movement written while held waits ("bekliyor") until released; one taken back doesn't wait.
  assert.deepEqual([{ held: true, reversed: null }, { held: true, reversed: { at: 'x' } }, { held: false }, {}].map(family.heldEvent), [true, false, false, false]);
  assert.match(family.HELD_TEXT, /toplamlara henüz eklenmedi\. Serbest bırakılınca ya da kayıt temizlenince eklenir; puanları geri alınırsa iptal olur\.$/);
  // The members' pieces past the app's 300 (its `memberOwnedMore`).
  assert.equal(family.memberOwnedMoreText({ memberOwnedMore: true }), 'Yalnız en yeni 300 parça gösteriliyor; üyelerin daha eski parçaları var.');
  assert.deepEqual([family.memberOwnedMoreText({ memberOwnedMore: false }), family.memberOwnedMoreText({})], ['', '']);

  // A family by name, tag and Aile ID; staff's decision by who (the app names a panel user "Finance Control · …") and when.
  assert.equal(family.suspicionFamilyText({ id: '12', name: 'Gece Kuşları', tag: 'GK' }), 'Gece Kuşları [GK] · Aile ID 12');
  assert.equal(family.suspicionFamilyText({ id: '14', name: 'Yıldız Ailesi', tag: null }), 'Yıldız Ailesi · Aile ID 14', 'etiketi olmayan aile');
  assert.equal(family.suspicionDecidedText({ decided: { at: '2026-11-30T11:05:00.000Z', by: { name: 'Finance Control · Önder', no: null } } }), 'Finance Control · Önder · 30.11.2026 14:05');
  assert.equal(family.suspicionDecidedText({ decided: { at: '2026-11-30T11:05:00.000Z', by: { name: 'Ayşe', no: '10482930' } } }), 'Ayşe (ID 10482930) · 30.11.2026 14:05');
  assert.equal(family.suspicionDecidedText({ decided: null }), null);

  // Genel bakış: the open and held flags in one card that opens Şüpheli on them; an older app without them: no card.
  const base = { total: 1, active: 1, newWeek: 0, members: 3, averageSize: 3, seenDay: 1, seenWeek: 2, leftWeek: 0, leaveRate: 0, restricted: 0, suspended: 0, disbanding: 0, leaderIssues: 0, openRooms: 0 };
  const card = (suspicious: any) => family.overviewCards({ ...base, suspicious }).at(-1);
  assert.deepEqual(card({ open: 3, held: 1 }), ['Şüpheli: bakılacak / bekletilen', '3 / 1', 'hile taraması · Şüpheli sekmesi', 'warn', { suspicions: 'open' }]);
  assert.deepEqual(card({ open: 0, held: 2 }).slice(3), ['warn', { suspicions: 'held' }], 'yalnız bekletilen varsa Bekletilen süzgeciyle');
  assert.deepEqual(card({ open: 0, held: 0 }).slice(1), ['0 / 0', 'hile taraması · Şüpheli sekmesi', '', { suspicions: 'open' }]);
  assert.equal(family.overviewCards(base).length, 10, 'eski uygulama: kart yok');
  assert.equal(family.overviewCards(base).at(-1)[0], 'Açık aile odası');
});

test('Aileler › Şüpheli: türler, durumlar, kararlar, cümleler ve alanlar uygulamanınkiyle aynı (uygulamanın deposu yanındaysa)', async (t) => {
  const { existsSync, readFileSync } = await import('node:fs');
  const { dirname, join, resolve } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const repo = process.env.FC_APP_REPO ?? resolve(root, '..', 'cix');
  const file = join(repo, 'server', 'api', 'family-guard.mjs');
  if (!existsSync(file)) return t.skip(`uygulamanın aile güvenliği yok: ${file}`);
  const src = readFileSync(file, 'utf8');
  // KIND_NAME and ACTIONS (each decision and the state it leads to) as the app has them; the states its table allows.
  const kinds = /export const KIND_NAME = \{([^}]+)\}/.exec(src)![1];
  assert.deepEqual([...kinds.matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]]), family.SUSPICION_KINDS.map(([k, name]: [string, string]) => [k, name]));
  const actions = /const ACTIONS = \{([^}]+)\}/.exec(src)![1];
  // (The page lists them in the app's doc's order: Beklet, Serbest bırak, Puanları geri al, Temizle.)
  assert.deepEqual([...actions.matchAll(/(\w+): '(\w+)'/g)].map((m) => [m[1], m[2]]).sort(), family.SUSPICION_ACTIONS.map(([k, , to]: [string, string, string]) => [k, to]).sort());
  const migration = readFileSync(join(repo, 'server', 'api', 'migrations', '171_family_guard.sql'), 'utf8');
  const states = /status\s+text NOT NULL DEFAULT 'open' CHECK \(status IN \(([^)]+)\)\)/.exec(migration)![1];
  assert.deepEqual([...states.matchAll(/'(\w+)'/g)].map((m) => m[1]), family.SUSPICION_STATUSES.map(([k]: [string]) => k));
  // What each state allows (the decide route): release only held points; once reversed, only clear.
  assert.ok(src.includes("if (b.action === 'release' && s.status !== 'held') throw new HttpError(409, 'Yalnız bekletilen puanlar serbest bırakılır');"));
  assert.ok(src.includes("if (s.status === 'reversed' && b.action !== 'clear') throw new HttpError(409, 'Bu kişinin puanları zaten geri alındı');"));
  // The app's own sentences the page says first; the days it counts when none is sent.
  for (const sentence of ['Karar: beklet, serbest bırak, temizle ya da puanları geri al', 'Gerekçe 3–300 harf olmalı', 'Geri alınacak gün sayısı 1–30 olmalı']) assert.ok(src.includes(sentence), sentence);
  assert.match(src, /int\(Number\(b\.days \?\? 7\), 1, 30\)/, 'REVERSE_DAYS');
  // A closed flag (cleared, points taken back) stands REOPEN_DAYS, then the same finding opens it again (decision and
  // appeal cleared); an open or held one is kept up to date.
  assert.ok(src.includes(`export const REOPEN_DAYS = ${family.SUSPICION_REOPEN_DAYS};`), 'REOPEN_DAYS');
  assert.ok(src.includes("WHERE family_suspicions.status IN ('open', 'held') OR family_suspicions.decided_at < now() - interval '${REOPEN_DAYS} days'"));
  for (const reset of ['decided_by', 'decided_at', 'reason', 'appeal']) assert.ok(src.includes(`${reset} = CASE WHEN family_suspicions.status IN ('cleared', 'reversed') THEN NULL`), reset);
  // Held points wait: a release or a clear adds them (when nothing else holds the person there); a reverse cancels
  // every waiting one with the last days' points.
  assert.ok(src.includes("if ((b.action === 'release' || b.action === 'clear') && !(await isHeld(c, s.user_id, s.family_id))) released = await releaseHeld(c, s.user_id, s.family_id);"));
  assert.ok(src.includes('AND (created_at > now() - make_interval(days => $5) OR held_at IS NOT NULL)'), 'geri alma bekleyenleri de iptal eder');
  const score = readFileSync(join(repo, 'server', 'api', 'family-score.mjs'), 'utf8');
  assert.ok(score.includes('held: !!x.held_at && !x.reversed_at,'), 'Puanlar: bekleyen hareket');
  assert.ok(score.includes("if (!e.held_at) await c.query('UPDATE families SET xp = GREATEST(0, xp - $2)"), 'bekleyen hareketi geri almak toplamları değiştirmez');
  const eco = readFileSync(join(repo, 'server', 'api', 'family-eco.mjs'), 'utf8');
  assert.ok(eco.includes('memberOwnedMore: members.rowCount > 300,'), 'memberOwnedMore');
  assert.ok(eco.includes("AND NOT EXISTS (SELECT 1 FROM family_suspicions s WHERE s.status = 'held' AND s.user_id = c.user_id AND s.family_id = c.family_id)"), 'bekletilen kişi Anıt’a sayılmaz');
  // The fields the page reads: a person by name and 8-digit ID, a family by its id and name, the appeal, the decision.
  for (const field of [
    'family: { id: String(x.family_id), name: x.family_name, tag: x.family_tag || null }',
    'person: { name: x.name, no: no(x.public_no) }',
    'kindName: KIND_NAME[x.kind]',
    'firstAt: x.first_at',
    'lastAt: x.last_at',
    'reason: x.reason',
    'decided: x.decided_at ? { at: x.decided_at, by: x.by_name ? { name: x.by_name, no: no(x.by_no) } : null } : null',
    'appeal: x.appeal ? { text: x.appeal, at: x.appeal_at } : null',
    'counts: await suspicionCounts()',
    'more: r.rowCount > 200,',
    'return { ok: true, reversed, released };',
    'return { found: r.found, fresh: r.fresh, off: r.off === true, counts: await suspicionCounts() };',
    'return { open: r.open, held: r.held };',
  ]) assert.ok(src.includes(field), field);
  // What the scan writes in `detail`, per kind (suspicionDetail reads these).
  for (const detail of ["jsonb_build_object('accounts', x.n)", "jsonb_build_object('joins', j.n)", "jsonb_build_object('with', (SELECT public_no::text FROM users WHERE id = r.v), 'sent', r.sent, 'received', r.got)", "jsonb_build_object('families', x.n)"]) assert.ok(src.includes(detail), detail);
  // The overview's counts.
  assert.ok(readFileSync(join(repo, 'server', 'api', 'family-admin.mjs'), 'utf8').includes('suspicious: await suspicionCounts(),'));
});

test('Aileler › Şüpheli sayfası: sekme, süzgeç, uçlar, durumuna göre kararlar, gün ve onay, Şimdi tara, Aileyi aç, genel bakış kartı; kişiler ID ile', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-families.js', import.meta.url), 'utf8');
  assert.ok(page.includes("${tab === 'suspicions' && html`<${FamilySuspicions} status=${suspicion} setStatus=${setSuspicion} onOpenFamily=${setOpen} />`}"));
  assert.ok(page.includes("Object.hasOwn(f, 'suspicions') ? (setSuspicion(f.suspicions), setTab('suspicions'))"), 'genel bakış kartı Şüpheli sekmesini o süzgeçle açar');
  assert.match(page, /function FamilySuspicions\(\{ status, setStatus, onOpenFamily \}\) \{\r?\n  const \{ can \} = useApp\(\);\r?\n  const may = can\('app\.users'\);\r?\n  \/\/ The kind filter[^\n]*\r?\n  const \[kind, setKind\] = useState\(''\);\r?\n  const list = useApi\(suspicionQuery\(status, kind\)\);/);
  assert.ok(page.includes('${SUSPICION_FILTERS.map(([k, label]) => html`<option value=${k}>${label}</option>`)}'));
  assert.ok(page.includes("act(() => post('/api/app/families/suspicions/scan'), scanDone)") && page.includes('${scanning ? \'Taranıyor…\' : \'Şimdi tara\'}'), 'Şimdi tara, kaç kayıt bulunduğu');
  assert.ok(page.includes('suspicionActions(s, may).map((a) =>'), 'yalnız o durumda izin verilen kararlar');
  assert.ok(page.includes('const body = decideBody(s.id, action, reason, days);') && page.includes("post('/api/app/families/suspicions/decide', body)"), 'gerekçe ve gün gönderilmeden önce sayfada denetlenir');
  assert.ok(page.includes("if (action === 'reverse' && !confirm("), 'puanları geri almadan önce onay');
  assert.ok(page.includes('<input type="number" min="1" max="30" step="1" value=${days}'), 'gün 1–30');
  assert.ok(page.includes('onOpenFamily(s.family.id)'), 'Aileyi aç ailenin penceresini açar');
  assert.ok(page.includes('<${Who} p=${s.person} />'), 'kişi adı ve 8 haneli ID’siyle');
  assert.ok(page.includes('const list = useApi(suspicionQuery(status, kind));') && page.includes('${SUSPICION_KINDS.map(([k, label]) => html`<option value=${k}>${label}</option>`)}'), 'tür süzgeci');
  assert.ok(page.includes('${suspicionsMoreText(d) && html`<p class="muted">${suspicionsMoreText(d)}</p>`}'), '200’den fazlası');
  assert.ok(page.includes('${memberOwnedMoreText(d) && html`<p class="muted">${memberOwnedMoreText(d)}</p>`}'), 'üyelerin 300’den fazla parçası');
  assert.ok(page.includes('${heldEvent(e) ? html` <span class="badge warn" title=${HELD_TEXT}>bekliyor</span>` : \'\'}'), 'Puanlar: bekleyen hareket');
  assert.ok(page.includes('${heldEvent(event)\n') || page.includes('${heldEvent(event)\r\n'), 'Geri al: bekleyen hareket iptal olur');
  for (const label of ['Bütün türler', 'Bu süzgeçle kayıt yok', 'toplamlara hiç eklenmedi', 'bekleyen puanları iptal olur', 'Bekleyen puanların hepsi']) assert.ok(page.includes(label), label);
  for (const gone of ['serbest kalınca da gelmez', 'bekletilirken yazılmayan puan geri gelmez', 'bir daha işaretlemez']) assert.ok(!page.includes(gone), `eski cümle: ${gone}`);
  for (const label of ['Şimdi tara', 'Aileyi aç', 'Ne görüldü', 'İlk / son görülme', 'İtiraz / karar', 'Şüpheli kayıt yok', 'Kaç günün puanı', 'Aile ve ilişki › Aile güvenliği']) assert.ok(page.includes(label), label);
  // A person is their name and 8-digit ID: no account id is printed.
  assert.doesNotMatch(page, /\$\{[a-z.]*(person|actor|member|event|leader|disputeBy|decided\.by|by)\.id\}/);
});

test('Yeni ajans: oda ve aile de yöneticinin ID’sine kurulur', async () => {
  const { readFile } = await import('node:fs/promises');
  const page = await readFile(new URL('../web/pages/app-agencies.js', import.meta.url), 'utf8');
  for (const label of ['Odayı da oluştur', 'Aileyi de kur', 'Oda ya da aile için yöneticinin ID’sini yazın', 'ikisi birden olmaz', 'Ajansın penceresinden tekrar deneyebilirsiniz']) assert.ok(page.includes(label), label);
  assert.ok(page.includes("post('/api/app/agency/room/create', { agencyId: r.agency.id, ownerNo })"), 'oda yeni ajansa, yöneticinin ID’sine');
  assert.ok(page.includes("post('/api/app/families/create', { name: body.name.trim().slice(0, 24), founder: await accountOf(ownerNo) })"), 'aile yöneticiye');
});

// Şanslı hediye ayarı's odds editor and new package (web/lucky-odds.js, back on 11 Dec 2026): what the app's
// lucky-rules.mjs checks, so a save the page lets through isn't refused there.
const odds: any = await import(new URL('../web/lucky-odds.js', import.meta.url).href);
test('Şanslı olasılıkları: yüzde 3 ondalıkla yazılır, "Ödül yok" kalanı alır; toplam %100 değilse kaydedilmez', () => {
  assert.equal(odds.weightOf('12,5'), 12_500);
  assert.equal(odds.weightOf('0.001'), 1);
  assert.equal(odds.weightOf(' %3 '), 3_000);
  assert.equal(odds.weightOf(''), 0);
  assert.equal(odds.weightOf('100'), 100_000);
  for (const t of ['0,0001', '100,001', '-1', 'abc', '1.2.3']) assert.equal(odds.weightOf(t), null, t);
  assert.equal(odds.pctOf(12_500), '12,5');
  assert.equal(odds.pctOf(1), '0,001');
  assert.equal(odds.pctOf(100_000), '100');
  // The app's Kayan Yıldız table round-trips through the fields.
  const tiers = [{ mult: 0, weight: 81_600 }, { mult: 2, weight: 14_000 }, { mult: 5, weight: 3_200 }, { mult: 10, weight: 900 }, { mult: 20, weight: 200 }, { mult: 50, weight: 70 }, { mult: 100, weight: 25 }, { mult: 200, weight: 5 }];
  const draft = odds.draftOf(tiers);
  assert.equal(draft[200], '0,005');
  assert.equal(draft[1000], '');
  const back = odds.oddsOf(draft);
  assert.deepEqual(back.tiers, tiers);
  assert.equal(back.ok, true);
  assert.equal(back.total, odds.TOTAL);
  assert.equal(odds.topOf(back.tiers), 200);
  assert.equal(odds.rtpOf(back.tiers), 0.64);
  // Over %100: "Ödül yok" can't go below 0; the badge shows the sum, the save stays off.
  const over = odds.oddsOf({ ...draft, 2: '99' });
  assert.equal(over.ok, false);
  assert.equal(over.none, odds.TOTAL - 99_000 - 4_400);
  assert.equal(over.total, 99_000 + 4_400);
  assert.equal(over.tiers[0].weight, 0);
  const typo = odds.oddsOf({ ...draft, 5: '3,2x' });
  assert.equal(typo.ok, false);
  assert.deepEqual(typo.bad, [5]);
  // Every saved table adds up to exactly 100,000, each multiplier at most once, as the app's server wants.
  const sum = (t: { weight: number }[]) => t.reduce((n, x) => n + x.weight, 0);
  for (const d of [draft, { 2: '33,333', 5: '33,333', 10: '33,334' }, {}, { 1000: '100' }]) {
    const o = odds.oddsOf(d);
    assert.equal(o.ok, true);
    assert.equal(sum(o.tiers), odds.TOTAL);
    assert.equal(new Set(o.tiers.map((t: { mult: number }) => t.mult)).size, o.tiers.length);
  }
});

test('yeni Şanslı paket: kimlik lkN, ad ayrı, fiyat ve simge sınırları; kaydedilecek ayarlar', () => {
  const gifts = [
    { id: 'lk1', name: 'Şans Yoncası', emoji: '🍀', price: 20, enabled: true, tiers: [{ mult: 0, weight: 100_000 }], since: 2 },
    { id: 'lk4', name: 'Kayan Yıldız', emoji: '🌠', price: 1000, enabled: true, tiers: [{ mult: 0, weight: 100_000 }], since: 1 },
    { id: 'lkxmas', name: 'Yılbaşı', emoji: '🎄', price: 50, enabled: false, tiers: [{ mult: 0, weight: 100_000 }] },
  ];
  assert.equal(odds.nextId(gifts), 'lk5');
  assert.equal(odds.nextId([]), 'lk1');
  const p = { id: 'lk5', name: 'Altın Yonca', emoji: '☘️', price: '250', enabled: false, draft: { 2: '15', 1000: '0,5' } };
  assert.deepEqual(odds.packageProblems(p, gifts), []);
  const problems = (x: object) => odds.packageProblems({ ...p, ...x }, gifts).join(' | ');
  assert.match(problems({ id: 'lk1' }), /“lk1” kimliği başka bir pakette var/);
  // Alıcı payı %10 (the default): a 9-coin package would give the recipient no whole diamond; at %20 it does.
  assert.match(problems({ price: '9' }), /fiyat en az 10 jeton/);
  assert.deepEqual(odds.packageProblems({ ...p, price: '9' }, gifts, 20), []);
  assert.match(problems({ id: 'yonca' }), /"lk" ile başlamalı/);
  assert.match(problems({ id: 'LK5' }), /"lk" ile başlamalı/);
  // Names compared as the app compares them: Turkish lower case (İ and i alike).
  assert.match(problems({ name: 'ŞANS YONCASI' }), /“ŞANS YONCASI” adında başka bir paket var/);
  assert.match(problems({ name: 'YILBAŞI' }), /adında başka bir paket var/);
  assert.match(problems({ name: '   ' }), /Ad 1–30 karakter/);
  assert.match(problems({ name: 'x'.repeat(31) }), /Ad 1–30 karakter/);
  assert.match(problems({ emoji: '' }), /Simge 1–8 karakter/);
  for (const price of ['4', '100001', '12.5', '']) assert.match(problems({ price }), /Fiyat 5 ile 100.000 jeton/, price);
  assert.match(problems({ draft: { 2: '60', 5: '40,5' } }), /Olasılıkların toplamı %100,5; %100 olmalı/);
  assert.match(problems({ draft: { 2: '1,2345' } }), /2x: yüzde en çok 3 ondalıklı/);
  // The settings saved: the new one at the end, `since` left to the app's server, the others as they were.
  const pkg = odds.packageOf(p);
  assert.deepEqual(pkg, { id: 'lk5', name: 'Altın Yonca', emoji: '☘️', price: 250, enabled: false, tiers: [{ mult: 0, weight: 84_500 }, { mult: 2, weight: 15_000 }, { mult: 1000, weight: 500 }] });
  const config = { gifts, dailyPayoutLimit: 20_000_000, announceFrom: 50 };
  const added = odds.withPackage(config, pkg);
  assert.deepEqual(added.gifts.map((g: { id: string }) => g.id), ['lk1', 'lk4', 'lkxmas', 'lk5']);
  assert.ok(added.gifts.every((g: object) => !('since' in g)));
  assert.equal(added.dailyPayoutLimit, 20_000_000);
  const edited = odds.withPackage(config, { ...gifts[1], price: 2000 }, 'lk4');
  assert.deepEqual(edited.gifts.map((g: { id: string; price: number }) => [g.id, g.price]), [['lk1', 20], ['lk4', 2000], ['lkxmas', 50]]);
  assert.equal(config.gifts.length, 3);
});

