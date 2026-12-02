// Uygulama › Dans Pisti: the ready-made songs a room's dance floor opens with (the app's server/api/dance.mjs;
// server/app-admin.ts passes the calls on as the signed-in panel user, permission app.dance). The list: listen, switch
// on or off, edit, remove; a new song is a file from this computer with its tempo. The songs that came with the app's
// server keep their file and tempo and can't be removed. Every song plays to whole rooms, so the page says first whose
// songs may be added, and a new recording is saved only with the rights box and where the right comes from (kept in this
// panel's audit log). On / off and the levels of the floor itself are Canlı ayarlar's. The rules are web/dance-track.js's.
import { Button, Kpi, Loading, Modal, Page, Table, act, html, num, post, showError, toast, useApi, useApp, useEffect, usePrompt, useState } from '../lib.js';
import { ACCEPT, BEAT_MAX, NAME_MAX, NOTE_MAX, NOTE_MIN, RIGHTS_BOX, RIGHTS_TEXT, RIGHTS_TITLE, bpmOf, bpmText, bpmWarning, danceMissing, fileProblem, limitsOf, mmss, offQuestion, removeText, roundNote, switchBody, trackBody, trackForm, wholeSeconds } from '../dance-track.js';
import { size, upload } from './app-gifts.js';

const pill = (label, kind) => html`<span class=${`badge ${kind}`}>${label}</span>`;

/** Plays a song here; the others on the page stop (one is heard at a time). */
const Player = ({ src, style = 'width:200px;height:34px' }) =>
  src
    ? html`<audio controls preload="none" src=${src} style=${style} onPlay=${(e) => document.querySelectorAll('audio').forEach((a) => a !== e.target && a.pause())}></audio>`
    : html`<span class="muted">—</span>`;

export function AppDance() {
  const { can, meta } = useApp();
  const list = useApi(meta.app_link ? '/api/app/dance' : null);
  const [edit, setEdit] = useState(null); // { track? }
  const [ask, prompt] = usePrompt();
  if (!meta.app_link)
    return html`<${Page} title="Dans Pisti"><div class="empty bad">Uygulama bağlantısı ayarlı değil: sunucuda FC_APP_API_URL ve FC_APP_API_KEY gerekli.</div></${Page}>`;
  if (list.error && danceMissing(list.error))
    return html`<${Page} title="Dans Pisti"><div class="empty">Uygulamanın sunucusunda Dans Pisti henüz yok. Uygulama tarafı yayınlanınca bu sayfa kendiliğinden çalışır.</div></${Page}>`;

  const L = limitsOf(list.data?.limits);
  const full = (list.data?.tracks.length ?? 0) >= L.tracks;
  const toggle = async (t) => {
    if (t.enabled && !confirm(offQuestion(t))) return;
    if (await act(() => post('/api/app/dance/track', switchBody(t, !t.enabled)))) toast(t.enabled ? 'Şarkı kapatıldı' : 'Şarkı açıldı');
    list.reload();
  };
  const remove = async (t) => {
    const v = await ask('Şarkıyı kaldır', { text: removeText(t), label: `Neden? (denetim kaydına yazılır, en çok ${NOTE_MAX} harf)`, ok: 'Kaldır' });
    if (!v) return;
    const note = String(v.reason ?? '').trim().slice(0, NOTE_MAX);
    if (note.length < NOTE_MIN) return showError(new Error('Şarkı kaldırılmadı: nedenini yazın'));
    // The reason goes into this panel's audit row with the removal (the app ignores the field).
    if (await act(() => post('/api/app/dance/track/remove', { id: t.id, note }), 'Şarkı kaldırıldı')) list.reload();
  };
  const columns = [
    { key: 'title', label: 'Şarkı', render: (t) => html`<strong>${t.title}</strong>${t.artist ? html`<br /><small class="muted">${t.artist}</small>` : ''}` },
    { key: 'own', label: 'Kaynak', render: (t) => (t.own ? pill('Uygulamayla geldi', 'info') : html`${pill('Eklenen', 'muted')}<br /><small class="muted">${size(t.size)}</small>`) },
    { key: 'play', label: 'Dinle', render: (t) => html`<${Player} src=${t.play} />` },
    { key: 'seconds', label: 'Süre', align: 'right', render: (t) => mmss(t.seconds) },
    { key: 'bpm', label: 'BPM', align: 'right', render: (t) => html`${bpmText(t.bpm)}${t.beatMs ? html`<br /><small class="muted">ilk vuruş ${num(t.beatMs)} ms</small>` : ''}` },
    { key: 'enabled', label: 'Durum', render: (t) => (t.enabled ? pill('Açık', 'ok') : pill('Kapalı', 'muted')) },
    {
      key: 'act',
      label: '',
      render: (t) => html`<div class="row gap">
        <${Button} onClick=${() => setEdit({ track: t })}>Düzenle</${Button}>
        <${Button} onClick=${() => toggle(t)}>${t.enabled ? 'Kapat' : 'Aç'}</${Button}>
        ${!t.own && html`<${Button} kind="danger" onClick=${() => remove(t)}>Kaldır</${Button}>`}
      </div>`,
    },
  ];
  return html`<${Page}
    title="Dans Pisti"
    subtitle="Odalarda Dans Pisti bu hazır şarkılarla açılır. Değişiklik hemen geçerli olur, uygulama güncellemesi gerekmez."
    actions=${html`<${Button} kind="primary" disabled=${!list.data || full} title=${full ? `En fazla ${L.tracks} şarkı olabilir` : ''} onClick=${() => setEdit({})}>+ Şarkı ekle</${Button}>`}
  >
    ${prompt}
    <p class="note bad"><b>${RIGHTS_TITLE}</b> ${RIGHTS_TEXT}</p>
    <p class="note warn"><b>Hız (BPM):</b> ${bpmWarning(L)}</p>
    <${Loading} state=${list}>${(d) => html`
      <div class="kpis">
        <${Kpi} label="Dans Pisti" value=${d.on ? 'Açık' : 'Kapalı'} tone=${d.on ? 'ok' : ''} sub="Canlı ayarlar › Dans Pisti" onClick=${can('app.settings') ? () => (location.hash = '#/app-settings') : undefined} />
        <${Kpi} label="Şu an pisti açık oda" value=${num(d.floors)} />
        <${Kpi} label="Açık şarkı" value=${num(d.tracks.filter((t) => t.enabled).length)} sub=${`${num(d.tracks.length)} şarkıdan (en fazla ${num(L.tracks)})`} />
      </div>
      ${!d.on && html`<p class="note">Dans Pisti şu an kapalı: şarkılar odalarda görünmez. Listeyi şimdiden hazırlayabilirsiniz.</p>`}
      ${full && html`<p class="note warn">Liste dolu (${num(L.tracks)} şarkı). Yeni şarkı için önce birini kaldırın.</p>`}
      <${Table} columns=${columns} rows=${d.tracks} empty="Henüz şarkı yok. “Şarkı ekle” ile başlayın." />
      <p class="muted">Uygulamayla gelen şarkıların yalnız adı, sanatçısı ve açık/kapalı durumu değişir; silinmezler, kapatılabilirler.</p>
    `}</${Loading}>
    ${edit && html`<${TrackEditor} t=${edit.track ?? null} L=${L} onClose=${() => setEdit(null)} onSaved=${(msg) => (setEdit(null), toast(msg), list.reload())} />`}
  </${Page}>`;
}

/** How long a picked song is (seconds), as this browser reads it; null when it can't. */
const lengthOf = (url) =>
  new Promise((resolve) => {
    const a = new Audio();
    const done = (v) => (clearTimeout(slow), resolve(Number.isFinite(v) && v > 0 ? v : null));
    const slow = setTimeout(() => done(null), 8_000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(null);
    a.src = url;
  });

function TrackEditor({ t, L, onClose, onSaved }) {
  const [v, setV] = useState(() => trackForm(t));
  const [file, setFile] = useState(null); // { file, size, url (to listen), length, at? (stored address) }
  const [step, setStep] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => () => file?.url && URL.revokeObjectURL(file.url), [file?.url]);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const fail = (m) => (setErr(m), showError(new Error(m)));
  const own = t?.own === true;

  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const bad = fileProblem(f, L);
    if (bad) return fail(bad);
    setErr(null);
    const url = URL.createObjectURL(f);
    const length = await lengthOf(url);
    setFile({ file: f, size: f.size, url, length });
    // A different recording: its own length, and the rights asked again.
    setV((x) => ({ ...x, seconds: length ? String(wholeSeconds(length)) : x.seconds, rights: false, note: '' }));
  };

  const save = async () => {
    setErr(null);
    const checked = trackBody(v, { t, file, L });
    if (checked.error) return fail(checked.error);
    try {
      let at = file?.at ?? null;
      if (file && !at) {
        setStep('Şarkı yükleniyor…');
        at = await upload('dancemusic', file.file, (p) => setStep(`Şarkı yükleniyor… %${Math.round(p * 100)}`));
        // A refused save keeps the upload: trying again (after changing the name, say) doesn't send it twice.
        setFile((x) => ({ ...x, at }));
      }
      setStep('Kaydediliyor…');
      await post('/api/app/dance/track', trackBody(v, { t, file, url: at, L }).body);
      onSaved(t ? 'Şarkı kaydedildi' : v.enabled ? 'Şarkı eklendi ve açıldı' : 'Şarkı eklendi (kapalı)');
    } catch (e) {
      fail(e.message);
    } finally {
      setStep(null);
    }
  };

  const bpm = bpmOf(v.bpm);
  const note = own ? null : roundNote(Number(v.seconds), bpm, L);
  return html`<${Modal} title=${t ? `Şarkıyı düzenle: ${t.title}` : 'Yeni şarkı'} wide onClose=${() => !step && onClose()}>
    ${!own && html`<p class="note bad"><b>${RIGHTS_TITLE}</b> ${RIGHTS_TEXT}</p>`}
    ${own && html`<p class="note">Bu şarkı uygulamayla geldi: yalnız adı, sanatçısı ve açık/kapalı durumu değişir.</p>`}
    <div class="form"><div class="grid2">
      <label class="field"><span>Şarkının adı *</span><input value=${v.title} maxlength=${NAME_MAX} placeholder="ör. Gece Işıkları" onInput=${set('title')} /><small class="muted">Odada görünen ad.</small></label>
      <label class="field"><span>Sanatçı</span><input value=${v.artist} maxlength=${NAME_MAX} onInput=${set('artist')} /><small class="muted">Boş bırakılabilir.</small></label>
      ${!own && html`
        <div class="field wide"><span>${t ? 'Şarkının dosyası (değiştirmek için seçin)' : 'Şarkının dosyası *'}</span>
          <div class="row gap wrap" style="align-items:center">
            <input type="file" accept=${ACCEPT} aria-label="Şarkının dosyası" disabled=${!!step} onChange=${pick} />
            <${Player} src=${file?.url ?? t?.play} />
            ${file && html`<span class="muted">${file.file.name} · ${size(file.size)}${file.length ? ` · ${mmss(file.length)}` : ''}</span>`}
            ${file && t && html`<${Button} kind="ghost" disabled=${!!step} onClick=${() => (setFile(null), setV((x) => ({ ...x, seconds: String(t.seconds) })))}>Eski dosyada kal</${Button}>`}
          </div>
          <small class="muted">MP3, M4A, AAC, OGG, FLAC ya da WAV; en çok ${num(Math.floor(L.bytes / 1024 / 1024))} MB. En rahatı MP3.</small>
        </div>
        <label class="field"><span>BPM (hız) *</span><input class="num" inputmode="decimal" value=${v.bpm} placeholder="ör. 128" onInput=${set('bpm')} /><small style="color:var(--warn)">${bpmWarning(L)}</small></label>
        <label class="field"><span>İlk vuruş (milisaniye)</span><input class="num" inputmode="numeric" value=${v.beatMs} onInput=${set('beatMs')} /><small class="muted">Şarkı başladıktan kaç milisaniye sonra ilk vuruş geliyor (1 saniye = 1.000). Hemen başlıyorsa 0; en çok ${num(BEAT_MAX)}.</small></label>
        <label class="field"><span>Süre (saniye) *</span><input class="num" inputmode="numeric" value=${v.seconds} placeholder=${file && !file.length ? 'Süre okunamadı, yazın' : ''} onInput=${set('seconds')} /><small class="muted">Dosyadan kendiliğinden yazılır. ${v.seconds ? `${mmss(Number(v.seconds) || 0)}. ` : ''}Bu sürenin sonunda şarkı başa döner.</small></label>
      `}
      <label class="field inline wide"><span><b>Açık</b>: odalarda seçilebilir. Önce kapalı ekleyip dinlemeniz iyi olur.</span><input type="checkbox" checked=${v.enabled} onChange=${set('enabled')} /></label>
      ${file && html`
        <label class="field inline wide"><span><b>${RIGHTS_BOX}</b></span><input type="checkbox" checked=${v.rights} onChange=${set('rights')} /></label>
        <label class="field wide"><span>Hak nereden geliyor? *</span><input value=${v.note} maxlength=${NOTE_MAX} placeholder="ör. Besteci Ali Veli ile 12.11.2026 tarihli sözleşme" onInput=${set('note')} /><small class="muted">Adınızla birlikte denetim kaydına yazılır.</small></label>
      `}
    </div></div>
    ${note && html`<p class="note">${note}</p>`}
    ${t && t.enabled && !v.enabled && html`<p class="note warn">Kapatınca şarkı çaldığı odalarda hemen durur.</p>`}
    ${err && html`<p class="note bad" role="alert">${err}</p>`}
    <div class="row end gap">
      <${Button} onClick=${onClose} disabled=${!!step}>Vazgeç</${Button}>
      <${Button} kind="primary" disabled=${!!step} onClick=${save}>${step ?? (t ? 'Kaydet' : 'Şarkıyı ekle')}</${Button}>
    </div>
  </${Modal}>`;
}
