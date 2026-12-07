// Uygulama › Mağaza › Oda arka planı: the backgrounds behind a room's stage (the app's Oda süslemesi: Ücretsiz, opened by
// the room's level, and Ücretli, which a room's owner buys for a term or for good), kept by the app's room-bgs.mjs
// (server/app-admin.ts passes the calls on as the signed-in panel user; permission app.shop). Two lists (picture, name,
// price and days or room level, on sale, how many people have it and rooms show it), each in its order (the arrows);
// the app's own change (name, price, days, level, on sale, picture) and go back to the app's values; the team adds its
// own with a tall picture (JPEG, PNG or WebP, uploaded as roombgart and checked by the app's server). Deleting one
// takes it off the rooms that show it; a paid one's holders get the unused part of what they paid back in coins (the
// app's server works it out and writes it down; the page says how much went back).
import { Badge, Button, Loading, Modal, Table, act, html, num, post, showError, toast, useApi, useEffect, useState } from '../lib.js';
import { typeOf, upload } from './app-gifts.js';
import { QuickEdit } from '../shop-quick.js';

const FIELD_TR = { name: 'ad', price: 'fiyat', days: 'süre', minLevel: 'oda seviyesi', sale: 'satışta', art: 'resim' };
const SECTIONS = [
  ['free', 'Ücretsiz', 'Her oda, seviyesi yetince seçer. Kapatılan arka planı gösteren odalar korur; yeni oda seçemez.'],
  ['paid', 'Ücretli', 'Oda sahibi süreli ya da süresiz satın alır. Satıştan kalkan arka planı alanlar süresi bitene kadar kullanır.'],
];
const daysText = (d) => (d ? `${num(d)} gün` : 'süresiz');
const priceText = (x) => (x.price > 0 ? `🪙 ${num(x.price)}` : 'Ücretsiz');

/** A room background's picture: the uploaded one, or a note that phones draw the app's own. */
function Thumb({ x }) {
  if (x.art?.url) return html`<img class="rbg-thumb" src=${x.art.url} alt="" loading="lazy" title=${`${x.art.w} × ${x.art.h}`} style="width:54px;height:96px;object-fit:cover;border-radius:8px;background:#222" />`;
  return html`<div class="rbg-thumb empty" style="width:54px;height:96px;border-radius:8px;background:#2B3550;display:flex;align-items:center;justify-content:center;text-align:center;padding:4px"><small style="color:#fff">Uygulamanın resmi</small></div>`;
}

/** The tab. `editing`: the signed-in person may change the shop (app.shop); `rights`: its parts (shop-quick.js). */
export function RoomBgs({ editing, rights = { all: editing, price: editing, publish: editing } }) {
  const state = useApi('/api/app/room-bgs');
  const [edit, setEdit] = useState(null);
  const [quick, setQuick] = useState(null);
  const reload = () => state.reload();
  const order = async (section, ids) => (await act(() => post('/api/app/room-bgs/order', { section, ids }), 'Sıra kaydedildi')) && reload();
  const move = (list, x, by) => {
    const ids = list.map((y) => y.id);
    const i = ids.indexOf(x.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    order(x.section, ids);
  };
  const toggle = async (x) => {
    const kept = x.section === 'paid' ? 'Alanlar süresi bitene kadar kullanır.' : 'Gösteren odalar korur; yeni oda seçemez.';
    if (!confirm(x.sale ? `“${x.name}” satıştan kaldırılsın mı? ${kept}` : `“${x.name}” yeniden ${x.section === 'paid' ? 'satışa çıksın' : 'sunulsun'} mı?`)) return;
    (await act(() => post('/api/app/room-bgs/update', { id: x.id, sale: !x.sale }), x.sale ? 'Satıştan kaldırıldı' : 'Satışa çıktı')) && reload();
  };
  const reset = async (x) => {
    if (!confirm(`“${x.name}” uygulamadaki haline dönsün mü? Geri alınacak: ${x.changed.map((f) => FIELD_TR[f] ?? f).join(', ')}. Sırası değişmez.`)) return;
    (await act(() => post('/api/app/room-bgs/reset', { id: x.id }), 'Orijinaline döndü')) && reload();
  };
  const remove = async (x) => {
    const back = x.builtin ? ' Uygulamanın kendisi olduğu için “Orijinaline dön” ile geri getirilebilir.' : ' Resmi de silinir; geri alınamaz.';
    const who =
      x.section === 'paid'
        ? x.holders
          ? ` Şu an ${num(x.holders)} kişide var: her birine ödediğinin kullanılmayan kısmı jeton olarak iade edilir (süresizse tamamı, süreliyse kalan gün kadarı) ve odalarından kalkar.`
          : ' Şu an kimsede yok.'
        : x.rooms
          ? ` ${num(x.rooms)} odada görünüyor: o odalar temanın kendi görünümüne döner.`
          : '';
    if (!confirm(`“${x.name}” silinsin mi?${who}${back}`)) return;
    try {
      const r = await post('/api/app/room-bgs/delete', { id: x.id });
      toast(r?.refunded ? `Silindi: ${num(r.holders)} kişiye toplam ${num(r.refunded)} jeton iade edildi` : 'Silindi');
      reload();
    } catch (e) {
      showError(e);
    }
  };

  if (state.error?.status === 404 || /bulunamadı|not found/i.test(state.error?.message ?? ''))
    return html`<div class="empty">Uygulamanın sunucusu oda arka planlarını henüz yönetmiyor (sunucu güncellemesinden sonra açılır).</div>`;
  return html`<${Loading} state=${state}>${(d) => html`
    ${!d.storage && html`<div class="empty bad">Uygulamanın dosya deposu açık değil: resim yüklenemez.</div>`}
    <p class="muted">Oda süslemesinin arka planları. Adı, fiyatı, süresi (0: süresiz), oda seviyesi, satışta olup olmadığı ve resmi buradan değişir; yenisi resmiyle eklenir. Yeni APK hepsini buradan gösterir. Eski APK yalnız uygulamanın kendi arka planlarını görür: eklenenleri ve süresizleri göremez, onları alamaz; fiyatı ya da süresi değişen birini alırken güncelleme ister.</p>
    ${editing && html`<div class="row gap wrap" style="margin:8px 0">
      <${Button} kind="primary" onClick=${() => setEdit({ section: 'paid' })}>Yeni ücretli arka plan</${Button}>
      <${Button} onClick=${() => setEdit({ section: 'free' })}>Yeni ücretsiz arka plan</${Button}>
    </div>`}
    ${SECTIONS.map(([section, title, help]) => {
      const list = d.items.filter((x) => x.section === section);
      return html`<h3>${title} (${list.length})</h3>
        <p class="muted">${help}</p>
        <${Table}
          empty="Arka plan yok."
          rows=${list}
          columns=${[
            { key: 'art', label: 'Resim', render: (x) => html`<${Thumb} x=${x} />` },
            {
              key: 'name',
              label: 'Ad',
              render: (x) => html`<div class="cell-wrap" style="min-width:160px;max-width:260px">
                <strong>${x.name}</strong> ${x.builtin ? html`<${Badge} s="info" label="Uygulamanın" />` : html`<${Badge} s="active" label="Eklenen" />`}
                ${!x.sale && html` <${Badge} s="passive" label=${section === 'paid' ? 'Satışta değil' : 'Sunulmuyor'} />`}
                ${x.changed?.length > 0 && html` <${Badge} s="warning" label=${`Değiştirildi: ${x.changed.map((f) => FIELD_TR[f] ?? f).join(', ')}`} />`}
                <br /><small class="muted"><code>${x.id}</code></small>
              </div>`,
            },
            {
              key: 'price',
              label: section === 'paid' ? 'Fiyat · süre' : 'Oda seviyesi',
              render: (x) => (section === 'paid' ? html`${priceText(x)} · ${daysText(x.days)}` : html`Lv.${x.minLevel}`),
            },
            { key: 'holders', label: section === 'paid' ? 'Kimde' : 'Odalar', align: 'right', render: (x) => (section === 'paid' ? html`${num(x.holders)} kişi · ${num(x.rooms)} oda` : html`${num(x.rooms)} oda`) },
            {
              key: 'a',
              label: '',
              render: (x) =>
                (rights.price || rights.publish) &&
                html`<span class="row gap wrap actions">
                  ${editing ? html`<${Button} onClick=${() => setEdit(x)}>Düzenle</${Button}>` : rights.price && html`<${Button} onClick=${() => setQuick(x)}>${section === 'paid' ? 'Fiyatı değiştir' : 'Seviyeyi değiştir'}</${Button}>`}
                  ${rights.publish && html`<${Button} kind="ghost" onClick=${() => toggle(x)}>${x.sale ? 'Satıştan kaldır' : section === 'paid' ? 'Satışa çıkar' : 'Sun'}</${Button}>
                  <${Button} kind="ghost" onClick=${() => move(list, x, -1)} aria-label=${`${x.name} yukarı`}>↑</${Button}>
                  <${Button} kind="ghost" onClick=${() => move(list, x, 1)} aria-label=${`${x.name} aşağı`}>↓</${Button}>`}
                  ${editing && x.builtin && x.changed?.length > 0 && html`<${Button} kind="ghost" onClick=${() => reset(x)}>Orijinaline dön</${Button}>`}
                  ${editing && html`<${Button} kind="danger" onClick=${() => remove(x)}>Sil</${Button}>`}
                </span>`,
            },
          ]}
        />`;
    })}
    ${quick && html`<${QuickEdit} item=${quick} room=${true} rights=${rights} onClose=${() => setQuick(null)} onSaved=${(t) => (setQuick(null), toast(t), reload())} />`}
    ${edit && html`<${RoomBgEditor} item=${edit.id ? edit : null} section=${edit.section} limits=${d.limits} storage=${d.storage} onClose=${() => setEdit(null)} onSaved=${(text) => (setEdit(null), toast(text), reload())} />`}
  `}</${Loading}>`;
}

/** A picked picture's size in the browser, or null when it can't be read. */
function sizeOfFile(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
/** The app's rule for a background's picture (room-bgs.mjs artError), checked here first; null when it passes. */
export function artProblem(size, bytes, L) {
  if (bytes > L.artBytes) return `Resim en çok ${num(Math.round(L.artBytes / 1024 / 1024))} MB olabilir`;
  if (!size?.width || !size?.height) return 'Resim JPEG, PNG ya da WebP olmalı';
  if (size.width < L.artWidthMin) return `Resim en az ${L.artWidthMin} piksel genişlikte olmalı (bu ${size.width})`;
  if (size.width > L.artWidthMax || size.height > L.artWidthMax * 2) return `Resim çok büyük: en çok ${L.artWidthMax} × ${L.artWidthMax * 2} piksel`;
  const r = size.height / size.width;
  if (r < L.artRatioMin || r > L.artRatioMax) return `Resim dikey olmalı (sahne gibi, ör. 1080 × 1920 ya da 720 × 1080); bu ${size.width} × ${size.height}`;
  return null;
}

/** A form's values from a background (or a new one of `section`). */
const formOf = (x, section) => ({
  name: x?.name ?? '',
  price: x ? String(x.price ?? 0) : '',
  days: x ? String(x.days ?? 0) : '30',
  minLevel: x ? String(x.minLevel ?? 1) : '1',
  sale: x ? x.sale : true,
  section: x?.section ?? section,
});

/** A new background (`item` none) or one to change: name, price and days or level, on sale, picture. */
function RoomBgEditor({ item, section, limits: L, storage, onClose, onSaved }) {
  const [v, setV] = useState(() => formOf(item, section));
  // The picture: { mode: 'keep' }, 'none' (taken off: the app's own drawn), 'file' ({ file, url, size, problem, at }).
  const [art, setArt] = useState({ mode: 'keep' });
  const [step, setStep] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => () => art.url && URL.revokeObjectURL(art.url), [art.url]);
  const paid = v.section === 'paid';
  const fail = (m) => (setErr(m), showError(new Error(m)));
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const digits = (k) => (e) => setV({ ...v, [k]: e.target.value.replace(/[^\d]/g, '') });

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(null);
    if (!typeOf('roombgart', file)) return fail('Resim JPEG, PNG ya da WebP olmalı');
    const url = URL.createObjectURL(file);
    const size = await sizeOfFile(url);
    setArt({ mode: 'file', file, url, size, problem: artProblem(size, file.size, L) });
  };

  const save = async () => {
    setErr(null);
    const name = v.name.replace(/\s+/g, ' ').trim();
    if (name.length < L.nameMin || name.length > L.nameMax) return fail(`Ad ${L.nameMin}–${L.nameMax} harf olmalı`);
    const body = {};
    if (!item || name !== item.name) body.name = name;
    if (paid) {
      const price = Number(v.price);
      const days = Number(v.days);
      if (v.price === '' || !Number.isSafeInteger(price) || price > L.priceMax) return fail(`Fiyat 0 ile ${num(L.priceMax)} jeton arasında olmalı (0: ücretsiz)`);
      if (v.days === '' || !Number.isSafeInteger(days) || days > L.daysMax) return fail(`Süre 0–${L.daysMax} gün olmalı (0: süresiz)`);
      if (!item || price !== item.price) body.price = price;
      if (!item || days !== (item.days ?? 0)) body.days = days;
    } else {
      const level = Number(v.minLevel);
      if (!Number.isSafeInteger(level) || level < 1 || level > L.levelMax) return fail(`Oda seviyesi 1–${L.levelMax} olmalı`);
      if (!item || level !== item.minLevel) body.minLevel = level;
    }
    if (!item || v.sale !== item.sale) body.sale = v.sale;
    if (!item && art.mode !== 'file') return fail('Yeni arka planın resmini seçin');
    if (art.mode === 'file' && art.problem) return fail(art.problem);
    try {
      if (art.mode === 'file') {
        let at = art.at;
        if (!at) {
          setStep('Resim yükleniyor…');
          at = await upload('roombgart', art.file);
          // A refused save keeps the upload: trying again doesn't send it twice.
          setArt((a) => ({ ...a, at }));
        }
        body.art = at;
      }
      if (art.mode === 'none' && item?.art) body.art = null;
      if (item && !Object.keys(body).length) return onClose();
      setStep(body.art ? 'Resim denetleniyor…' : 'Kaydediliyor…');
      const r = item ? await post('/api/app/room-bgs/update', { id: item.id, ...body }) : await post('/api/app/room-bgs', { section: v.section, ...body });
      onSaved(item ? `“${r?.item?.name ?? name}” kaydedildi` : `“${r?.item?.name ?? name}” eklendi`);
    } catch (e) {
      fail(e.message);
    } finally {
      setStep(null);
    }
  };

  const preview = art.mode === 'file' ? art.url : art.mode === 'none' ? null : (item?.art?.url ?? null);
  const moved = item?.builtin && item.original;
  return html`<${Modal} title=${item ? `Arka plan: ${item.name}` : paid ? 'Yeni ücretli arka plan' : 'Yeni ücretsiz arka plan'} onClose=${onClose}>
    <div class="row gap" style="align-items:flex-start">
      ${preview
        ? html`<img src=${preview} alt="Önizleme" style="width:108px;height:192px;object-fit:cover;border-radius:12px;background:#222" />`
        : html`<div style="width:108px;height:192px;border-radius:12px;background:#2B3550;display:flex;align-items:center;justify-content:center;text-align:center;padding:6px"><small style="color:#fff">${item ? 'Telefonlar uygulamanın kendi resmini çizer' : 'Resim seçin'}</small></div>`}
      <div class="form" style="flex:1"><div class="grid2">
        <label class="field"><span>Ad *</span><input value=${v.name} maxlength=${L.nameMax} placeholder="Ör. Mor Sahne" onInput=${set('name')} />${moved && html`<small class="muted">Uygulamadaki adı: ${item.original.name}</small>`}</label>
        ${paid
          ? html`<label class="field"><span>Fiyat (jeton) *</span><input inputmode="numeric" value=${v.price} placeholder="Ör. 900" onInput=${digits('price')} /><small class="muted">0: ücretsiz alınır.${moved ? ` Uygulamadaki: ${num(item.original.price)}` : ''}</small></label>
            <label class="field"><span>Süre (gün) *</span><input inputmode="numeric" value=${v.days} placeholder="30" onInput=${digits('days')} /><small class="muted">0: süresiz. Süresiz olanı eski APK göremez.${moved ? ` Uygulamadaki: ${daysText(item.original.days)}` : ''}</small></label>`
          : html`<label class="field"><span>Oda seviyesi *</span><input inputmode="numeric" value=${v.minLevel} onInput=${digits('minLevel')} /><small class="muted">Bu seviyedeki ve üstündeki odalar seçer (1–${L.levelMax}).${moved ? ` Uygulamadaki: Lv.${item.original.minLevel}` : ''}</small></label>`}
        <label class="field inline wide"><span><b>${paid ? 'Satışta' : 'Sunuluyor'}</b>: ${paid ? 'kapalıyken kimse alamaz; alanlar süresi bitene kadar kullanır.' : 'kapalıyken yeni oda seçemez; gösteren odalar korur.'}</span><input type="checkbox" checked=${v.sale} onChange=${set('sale')} /></label>
      </div></div>
    </div>

    <h3>Resim</h3>
    <p class="muted">Dikey, sahne biçiminde (ör. 1080 × 1920 ya da 720 × 1080) JPEG, PNG ya da WebP; en az ${L.artWidthMin} piksel genişlik, en çok ${num(Math.round(L.artBytes / 1024 / 1024))} MB. Uygulamanın sunucusu kaydederken yeniden denetler. ${item?.builtin ? 'Uygulamanın kendi arka planına resim verilirse yeni APK onu çizer, eski APK kendi resmini.' : ''}</p>
    <div class="row gap wrap">
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Arka plan resmi" disabled=${!storage} onChange=${pick} />
      ${!storage && html`<span class="bad">Uygulamanın dosya deposu açık değil: resim yüklenemez.</span>`}
      ${art.mode === 'keep' && item?.art && item.builtin && html`<${Button} kind="ghost" onClick=${() => setArt({ mode: 'none' })}>Resmi kaldır (uygulamanınki çizilsin)</${Button}>`}
      ${art.mode !== 'keep' && html`<span class="muted">${art.mode === 'file' ? `${art.file.name}${art.size ? ` · ${art.size.width} × ${art.size.height}` : ''}` : 'Kaydedince resim kalkar.'}</span> <${Button} kind="ghost" onClick=${() => setArt({ mode: 'keep' })}>Vazgeç</${Button}>`}
    </div>
    ${art.mode === 'file' && art.problem && html`<p class="note bad">${art.problem}</p>`}

    ${err && html`<p class="note bad" role="alert" style="margin-top:12px">${err}</p>`}
    <div class="row end gap" style="margin-top:12px">
      <${Button} onClick=${onClose} disabled=${!!step}>Vazgeç</${Button}>
      <${Button} kind="primary" disabled=${!!step} onClick=${save}>${step ?? (item ? 'Kaydet' : 'Ekle')}</${Button}>
    </div>
  </${Modal}>`;
}
