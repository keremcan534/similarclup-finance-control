// Açılış Ekranı (owners, 30 Nov 2026): the full-screen event poster the app shows once it has opened, to announce an
// important event: the picture, optionally its title, days and a big countdown over it, and a "5 Atla" button that
// counts down to its close. The app keeps them (server/api/intro-screens.mjs, admin routes through app-admin.ts,
// permission app.notices, beside Banner Yönetimi). A phone-shaped preview of the one showing now; the list (on/off,
// edit, remove, the last 7 days' numbers); a new one starts off.
import { Button, Loading, Modal, Page, Tabs, act, html, post, showError, toast, useApi, useApp, useEffect, useState } from '../lib.js';
import { STATE, rangeText } from './app-banners.js';

/** The app's own posters (app/assets/acilis/*), copied here for the previews. */
export const READY_ART = [
  ['cok-yakinda', 'Çok Yakında', '/img/intro/cok-yakinda.webp'],
  ['sahne', 'Sahne (yazısız)', '/img/intro/sahne.webp'],
];
const artUrl = (k) => READY_ART.find(([a]) => a === k)?.[2] ?? null;
const picOf = (s) => s.imageUrl ?? artUrl(s.art);

/** Where a tap on the poster can lead in the app. */
const LINKS = [
  ['', 'Bağlantı yok (yalnız gösterilir)'],
  ['/?etkinlik=', 'Etkinlik Merkezi › bir etkinlik'],
  ['/siralama?board=yayinci&period=weekly', 'Sıralama › En çok hediye alanlar'],
  ['/siralama?board=zengin&period=weekly', 'Sıralama › En çok hediye gönderenler'],
  ['/magaza', 'Çarşı'],
  ['/vip', 'VIP'],
  ['/cuzdan', 'Cüzdan (jeton yükle)'],
  ['/gorevler', 'Görevler'],
  ['/aile', 'Aile'],
  ['/davet', 'Arkadaşını getir'],
];

/** "1.12.2026" from "2026-12-01". */
export const dayDots = (d) => (d ? `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}` : '');
/** The poster's date line: "1.12.2026 – 26.12.2026", one day alone, or nothing. */
export const daysText = (s) => (s.eventFrom && s.eventTo ? (s.eventFrom === s.eventTo ? dayDots(s.eventFrom) : `${dayDots(s.eventFrom)} – ${dayDots(s.eventTo)}`) : dayDots(s.eventFrom || s.eventTo));
/** The big countdown as the app draws it (lib/intro-screen countdownText): "3 Gün", "5 Saat", "12 Dakika"; null once passed. */
export function countdownText(to, now = Date.now()) {
  const left = to ? Date.parse(to) - now : NaN;
  if (!(left > 0)) return null;
  if (left >= 86_400_000) return [Math.floor(left / 86_400_000), 'Gün'];
  if (left >= 3_600_000) return [Math.floor(left / 3_600_000), 'Saat'];
  return [Math.max(1, Math.ceil(left / 60_000)), 'Dakika'];
}
const perDayText = (n) => (n === 0 ? 'Her açılışta' : `Günde ${n} kez`);
const num = (n) => Number(n ?? 0).toLocaleString('tr-TR');
const pct = (a, b) => (b ? `%${((a * 100) / b).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}` : '—');
const toLocal = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v) => (v ? new Date(v).toISOString() : null);

/**
 * The poster as a phone draws it: the picture filling the screen, with "Yazıları göster" the title, the days and the
 * countdown over a dark sweep, and the "N Atla" button counting down (here it starts again, to show it).
 */
export function IntroPhone({ s, small = false, play = true }) {
  const [left, setLeft] = useState(s.seconds ?? 5);
  useEffect(() => setLeft(s.seconds ?? 5), [s.seconds]);
  useEffect(() => {
    if (!play || small) return;
    const t = setTimeout(() => setLeft((x) => (x <= 0 ? (s.seconds ?? 5) : x - 1)), left <= 0 ? 1500 : 1000);
    return () => clearTimeout(t);
  }, [left, play, small, s.seconds]);
  const pic = picOf(s);
  const days = daysText(s);
  const cd = countdownText(s.countdownTo);
  const skipOn = (s.seconds ?? 5) - left >= (s.skipAfter ?? 0);
  return html`<div class=${`ie-phone${small ? ' small' : ''}`}>
    ${pic ? html`<img src=${pic} alt="" />` : html`<div class="ie-empty">Görsel yok</div>`}
    ${!small &&
    html`<div class="ie-over">
      <span class=${`ie-skip${skipOn ? '' : ' wait'}`}>${left} Atla</span>
      ${s.showText &&
      html`<div class="ie-words">
        <strong>${s.title}</strong>
        ${days && html`<span class="ie-days">${days}</span>`}
      </div>`}
      ${cd &&
      html`<div class="ie-count">
        ${s.countdownLabel && html`<span class="ie-label">${s.countdownLabel}</span>`}
        <b>${cd[0]}</b><em>${cd[1]}</em>
      </div>`}
    </div>`}
  </div>`;
}

export function AppIntro() {
  const { can } = useApp();
  const list = useApi('/api/app/intro-screens');
  const [tab, setTab] = useState('list');
  const [edit, setEdit] = useState(null);
  const editable = can('app.notices');
  return html`<${Page}
    title="Açılış Ekranı"
    subtitle="Uygulama açılınca tam ekran gösterilen etkinlik afişi: “5 Atla” ile kapanır, dokununca etkinliği açar."
    actions=${editable && html`<${Button} kind="primary" onClick=${() => setEdit({})}>+ Yeni Açılış Ekranı</${Button}>`}
  >
    <div class="bm ie">
      <${Loading} state=${list}>${(d) => {
        const showing = d.screens.find((s) => s.showing);
        return html`
          <div class="ie-now">
            ${showing ? html`<${IntroPhone} s=${showing} />` : html`<div class="ie-phone ie-none">Şu an gösterilen açılış ekranı yok. Uygulama doğrudan ana sayfayla açılır.</div>`}
            <div class="ie-now-text">
              <h3>${showing ? `Şu an gösterilen: ${showing.title}` : 'Şu an gösterilen yok'}</h3>
              <p>Uygulama açılıp logo geçtikten sonra tam ekran çıkar; varsayılan olarak her açılışta, isteyen Atla'ya basar. Sağ üstteki “Atla” her saniye bir azalır; sıfırda ya da Atla'ya basınca ana sayfa açılır. Görsel telefona yüklenemezse hiç gösterilmez, açılışı bekletmez.</p>
              <p>Aynı anda birden çok açık ekran varsa <strong>en son yayına gireni</strong> gösterilir. Eski uygulama sürümleri açılış ekranını görmez.</p>
            </div>
          </div>
          <${Tabs} tabs=${[['list', '☰ Açılış Ekranları'], ['stats', '📊 Performans']]} value=${tab} onChange=${setTab} />
          ${tab === 'list' && html`<${IntroList} screens=${d.screens} editable=${editable} onEdit=${setEdit} reload=${list.reload} />`}
          ${tab === 'stats' && html`<${Stats} screens=${d.screens} />`}
        `;
      }}</${Loading}>
    </div>
    ${edit && html`<${IntroEditor} screen=${edit.id ? edit : null} onClose=${() => setEdit(null)} onSaved=${(msg) => (setEdit(null), toast(msg), list.reload())} />`}
  </${Page}>`;
}

function IntroList({ screens, editable, onEdit, reload }) {
  const toggle = async (s) => (await act(() => post('/api/app/intro-screens/toggle', { id: s.id, enabled: !s.enabled }))) && (toast(s.enabled ? 'Açılış ekranı kapatıldı' : 'Açılış ekranı açıldı'), reload());
  const remove = async (s) =>
    confirm(`“${s.title}” kaldırılır: telefonlarda bir daha gösterilmez, sayıları kayıtta kalır. Geri alınamaz.`) &&
    (await act(() => post('/api/app/intro-screens/remove', { id: s.id }))) &&
    (toast('Açılış ekranı kaldırıldı'), reload());
  if (!screens.length) return html`<div class="empty">Henüz açılış ekranı yok. “Yeni Açılış Ekranı” ile başlayın.</div>`;
  return html`<div class="bm-list">
    ${screens.map(
      (s) => html`<div key=${s.id} class="bm-row">
        <${IntroPhone} s=${s} small />
        <div class="bm-info">
          <strong>${s.title}</strong>
          <div class="row gap wrap">
            <span class=${`bm-state ${STATE[s.state][1]}`}>${s.state === 'live' ? '● ' : ''}${STATE[s.state][0]}</span>
            ${s.showing && html`<span class="ie-showing">📱 Telefonlarda bu</span>`}
            <span class="bm-when">📅 ${rangeText(s)}</span>
            <span class="bm-when">⏱ ${s.seconds} sn${s.skipAfter ? `, Atla ${s.skipAfter}. sn'den` : ''}</span>
            <span class="bm-when">🔁 ${perDayText(s.perDay)}</span>
          </div>
          <small class="muted">${s.link ? `→ ${s.link}` : 'Bağlantı yok'} · 7 gün: ${num(s.views7)} görüntülenme, ${num(s.clicks7)} dokunma, ${num(s.skips7)} atlama</small>
        </div>
        ${editable &&
        html`<div class="bm-actions">
          <label class="bm-switch" title=${s.enabled ? 'Kapat' : 'Aç'}><input type="checkbox" checked=${s.enabled} disabled=${s.state === 'expired'} onChange=${() => toggle(s)} /><span></span></label>
          <div class="row gap">
            <button class="bm-icon" title="Düzenle" onClick=${() => onEdit(s)}>✎</button>
            <button class="bm-icon bad" title="Kaldır" onClick=${() => remove(s)}>🗑</button>
          </div>
        </div>`}
      </div>`,
    )}
  </div>`;
}

function Stats({ screens }) {
  const [days, setDays] = useState(30);
  const st = useApi(`/api/app/intro-screens/stats?days=${days}`, [days]);
  return html`<div class="bm-stats">
    <${Tabs} tabs=${[[7, 'Son 7 gün'], [30, 'Son 30 gün'], [90, 'Son 90 gün']]} value=${days} onChange=${setDays} />
    <${Loading} state=${st}>${(d) => {
      const by = new Map();
      for (const r of d.rows) {
        const x = by.get(r.id) ?? { views: 0, clicks: 0, skips: 0 };
        x.views += r.views;
        x.clicks += r.clicks;
        x.skips += r.skips;
        by.set(r.id, x);
      }
      const total = [...by.values()].reduce((a, x) => ({ views: a.views + x.views, clicks: a.clicks + x.clicks, skips: a.skips + x.skips }), { views: 0, clicks: 0, skips: 0 });
      return html`
        <div class="bm-kpis">
          <div><small>Görüntülenme</small><strong>${num(total.views)}</strong></div>
          <div><small>Dokunma</small><strong>${num(total.clicks)}</strong></div>
          <div><small>Atlama</small><strong>${num(total.skips)}</strong></div>
          <div><small>Dokunma oranı</small><strong>${pct(total.clicks, total.views)}</strong></div>
        </div>
        <table class="table"><thead><tr><th>Açılış ekranı</th><th>Durum</th><th class="r">Görüntülenme</th><th class="r">Dokunma</th><th class="r">Atlama</th><th class="r">Oran</th></tr></thead><tbody>
          ${screens.map((s) => {
            const x = by.get(s.id) ?? { views: 0, clicks: 0, skips: 0 };
            return html`<tr key=${s.id}><td><strong>${s.title}</strong></td><td><span class=${`bm-state ${STATE[s.state][1]}`}>${STATE[s.state][0]}</span></td><td class="r num">${num(x.views)}</td><td class="r num">${num(x.clicks)}</td><td class="r num">${num(x.skips)}</td><td class="r num">${pct(x.clicks, x.views)}</td></tr>`;
          })}
        </tbody></table>
        <p class="bm-tip">Her kişi bir açılış ekranını günde bir kez görüntülemiş, bir kez dokunmuş ve bir kez atlamış sayılır.</p>`;
    }}</${Loading}>
  </div>`;
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** A picked file's size in pixels (the app refuses one that isn't tall like a phone screen; told here first). */
const sizeOf = (url) =>
  new Promise((resolve) => {
    const i = new Image();
    i.onload = () => resolve({ width: i.naturalWidth, height: i.naturalHeight });
    i.onerror = () => resolve(null);
    i.src = url;
  });

function IntroEditor({ screen, onClose, onSaved }) {
  const [s, setS] = useState(() => ({
    title: screen?.title ?? '',
    eventFrom: screen?.eventFrom ?? '',
    eventTo: screen?.eventTo ?? '',
    countdownTo: toLocal(screen?.countdownTo),
    countdownLabel: screen?.countdownLabel ?? 'Başlangıca kalan',
    link: screen?.link ?? '',
    imageUrl: screen?.imageUrl ?? null,
    art: screen?.art ?? (screen ? null : 'sahne'),
    showText: screen?.showText ?? true,
    seconds: screen?.seconds ?? 5,
    skipAfter: screen?.skipAfter ?? 0,
    perDay: screen?.perDay ?? 0,
    startsAt: toLocal(screen?.startsAt),
    endsAt: toLocal(screen?.endsAt),
    enabled: screen?.enabled ?? false,
  }));
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setS((x) => ({ ...x, ...patch }));
  const pick = async (e) => {
    const f = e.target.files?.[0] ?? null;
    if (f && !IMAGE_TYPES.includes(f.type)) return showError(new Error('Görsel JPEG, PNG ya da WebP olmalı'));
    if (f && f.size > 5 * 1024 * 1024) return showError(new Error('Görsel en çok 5 MB olabilir'));
    if (!f) return setFile(null);
    const url = URL.createObjectURL(f);
    const size = await sizeOf(url);
    const r = size ? size.height / size.width : 0;
    if (!size || size.width < 540 || r < 1.6 || r > 2.45) {
      return showError(new Error(`Görsel dikey olmalı, telefon ekranı gibi (ör. 1080 × 1920)${size ? `; bu ${size.width} × ${size.height}` : ''}`));
    }
    setFile({ f, url });
  };
  const eventLink = s.link.startsWith('/?etkinlik=');
  const linkKnown = !eventLink && LINKS.some(([v]) => v === s.link);
  const preview = { ...s, imageUrl: file?.url ?? s.imageUrl, art: file ? null : s.art, countdownTo: fromLocal(s.countdownTo) };
  const save = async () => {
    setBusy(true);
    try {
      let imageUrl = null;
      if (file) {
        const r = await fetch('/api/app/upload?kind=intro', { method: 'POST', headers: { 'content-type': file.f.type }, body: file.f });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? `Görsel yüklenemedi (${r.status})`);
        imageUrl = j.url;
      }
      if (eventLink && !/^\/\?etkinlik=\d{1,12}$/.test(s.link)) throw new Error('Etkinliğin numarasını yazın (Etkinlikler sayfasındaki numara)');
      await post('/api/app/intro-screens', {
        ...(screen ? { id: screen.id } : {}),
        title: s.title.trim(),
        eventFrom: s.eventFrom || null,
        eventTo: s.eventTo || null,
        countdownTo: fromLocal(s.countdownTo),
        countdownLabel: s.countdownLabel.trim(),
        link: s.link || null,
        // The picture: a new one goes with the app's address, a ready one takes the old one's place; the one in use is
        // left out and stays (its address here is this panel's own, which the app refuses).
        ...(file ? { imageUrl } : s.imageUrl ? {} : { imageUrl: null, art: s.art }),
        showText: s.showText,
        seconds: Number(s.seconds),
        skipAfter: Math.min(Number(s.skipAfter), Number(s.seconds)),
        perDay: Number(s.perDay),
        startsAt: fromLocal(s.startsAt),
        endsAt: fromLocal(s.endsAt),
        enabled: s.enabled,
      });
      onSaved(screen ? 'Açılış ekranı güncellendi' : s.enabled ? 'Açılış ekranı yayında' : 'Açılış ekranı kapalı olarak kaydedildi');
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal} title=${screen ? 'Açılış ekranını düzenle' : 'Yeni açılış ekranı'} wide onClose=${onClose}>
    <div class="bm-editor ie-editor">
      <div class="bm-editor-preview">
        <${IntroPhone} s=${preview} />
        <small class="muted">Önizleme: telefonda böyle görünür (Atla sayacı burada baştan başlar).</small>
      </div>
      <div class="form"><div class="grid2">
        <label class="field wide"><span>Başlık * (2–60; yazılar açıksa afişin üstünde görünür)</span><input value=${s.title} maxlength="60" placeholder="ör. Hafta Sonu Şenliği" onInput=${(e) => set({ title: e.target.value })} /></label>
        <label class="field"><span>Etkinlik başlangıç günü</span><input type="date" value=${s.eventFrom} onInput=${(e) => set({ eventFrom: e.target.value })} /></label>
        <label class="field"><span>Etkinlik bitiş günü</span><input type="date" value=${s.eventTo} onInput=${(e) => set({ eventTo: e.target.value })} /></label>
        <label class="field"><span>Geri sayım hedefi (boş: sayaç yok)</span><input type="datetime-local" value=${s.countdownTo} onInput=${(e) => set({ countdownTo: e.target.value })} /></label>
        <label class="field"><span>Geri sayım yazısı (en çok 40)</span><input value=${s.countdownLabel} maxlength="40" placeholder="ör. Başlangıca kalan" onInput=${(e) => set({ countdownLabel: e.target.value })} /></label>
        <label class="field"><span>Dokununca açılır</span><select value=${eventLink ? '/?etkinlik=' : linkKnown ? s.link : '__custom'} onChange=${(e) => set({ link: e.target.value === '__custom' ? '/' : e.target.value })}>${LINKS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}<option value="__custom">Başka bir yol…</option></select></label>
        ${eventLink && html`<label class="field"><span>Etkinliğin numarası</span><input class="num" inputmode="numeric" value=${s.link.slice('/?etkinlik='.length)} placeholder="ör. 12" onInput=${(e) => set({ link: `/?etkinlik=${e.target.value.replace(/\D/g, '').slice(0, 12)}` })} /></label>`}
        ${!eventLink && !linkKnown && html`<label class="field"><span>Uygulama içi yol (ör. /oda/123456)</span><input class="num" value=${s.link} maxlength="120" onInput=${(e) => set({ link: e.target.value.trim() })} /></label>`}
        <div class="field wide"><span>Görsel</span>
          <div class="bm-art-pick ie-pick">
            ${READY_ART.map(([k, l, url]) => html`<button type="button" class=${!file && !s.imageUrl && s.art === k ? 'on' : ''} title=${l} onClick=${() => (setFile(null), set({ art: k, imageUrl: null, showText: k === 'sahne' }))}><img src=${url} alt=${l} /></button>`)}
            ${s.imageUrl && !file && html`<button type="button" class="on" title="Yüklenmiş görsel"><img src=${s.imageUrl} alt="" /></button>`}
            <label class="bm-upload"><input type="file" accept="image/jpeg,image/png,image/webp" onChange=${pick} />${file ? '✓ Yeni görsel' : '⬆ Görsel yükle'}</label>
          </div>
          <div class="ie-sizes" style="margin-top:6px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:12px;line-height:1.5">
            <strong>Görsel ölçüleri: 1080 × 1920 piksel önerilir</strong> (dikey, telefon ekranı gibi; uygulamanın hazır afişleri de bu ölçüde).
            <ul style="margin:4px 0 0;padding-left:18px">
              <li>JPEG, PNG ya da WebP; en çok 5 MB.</li>
              <li>Genişlik en az 540, en çok 4096 piksel; yükseklik genişliğin 1,6 ile 2,45 katı arası (ör. 1080 × 1728 ile 1080 × 2646).</li>
              <li>Görsel ekranı doldurur, taşan kesilir: uzun ekranlı telefonlarda iki yandan yaklaşık 100'er piksel gider. Önemli şeyleri ortada tutun.</li>
              <li>Sağ üst köşede “Atla” düğmesi durur; oraya önemli bir şey koymayın.</li>
              <li>“Yazıları göster” açıksa başlık, günler ve geri sayım görselin üst kısmına (üstten yaklaşık 260 piksel) yazılır ve orası biraz kararır. Kendi yazısı olan görselde bunu kapatın.</li>
            </ul>
          </div>
        </div>
        <div class="field"><span>Yazıları göster (başlık ve günler)</span><label class="bm-switch"><input type="checkbox" checked=${s.showText} onChange=${(e) => set({ showText: e.target.checked })} /><span></span></label></div>
        <label class="field"><span>Ekranda kalma süresi</span><select value=${String(s.seconds)} onChange=${(e) => set({ seconds: Number(e.target.value), skipAfter: Math.min(s.skipAfter, Number(e.target.value)) })}>${[3, 4, 5, 6, 7, 8, 10, 12, 15].map((n) => html`<option value=${n}>${n} saniye</option>`)}</select></label>
        <label class="field"><span>Atla ne zaman çalışır</span><select value=${String(s.skipAfter)} onChange=${(e) => set({ skipAfter: Number(e.target.value) })}>${Array.from({ length: s.seconds + 1 }, (_, n) => html`<option value=${n}>${n === 0 ? 'Hemen' : `${n}. saniyeden sonra`}</option>`)}</select></label>
        <label class="field"><span>Bir telefonda günde kaç kez</span><select value=${String(s.perDay)} onChange=${(e) => set({ perDay: Number(e.target.value) })}>${[0, 1, 2, 3, 5, 10].map((n) => html`<option value=${n}>${perDayText(n)}</option>`)}</select></label>
        <label class="field"><span>Gösterim başlangıcı (boş: hemen)</span><input type="datetime-local" value=${s.startsAt} onInput=${(e) => set({ startsAt: e.target.value })} /></label>
        <label class="field"><span>Gösterim bitişi (boş: süresiz)</span><input type="datetime-local" value=${s.endsAt} onInput=${(e) => set({ endsAt: e.target.value })} /></label>
        <div class="field"><span>Yayında (yeni ekran kapalı gelir)</span><label class="bm-switch"><input type="checkbox" checked=${s.enabled} onChange=${(e) => set({ enabled: e.target.checked })} /><span></span></label></div>
      </div></div>
    </div>
    <div class="row gap end"><${Button} onClick=${onClose}>Vazgeç</${Button}><${Button} kind="primary" disabled=${busy || s.title.trim().length < 2} onClick=${save}>${busy ? 'Kaydediliyor…' : screen ? 'Kaydet' : s.enabled ? 'Yayınla' : 'Kapalı kaydet'}</${Button}></div>
  </${Modal}>`;
}
