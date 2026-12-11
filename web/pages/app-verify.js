// Doğrulamalar (the app's verify.mjs, cix docs/YUZ_DOGRULAMA.md): the face checks that went to staff. Kadın yüz
// doğrulaması (owners, 30 Nov 2026): a "Kadın" account counts as a woman only after its live selfie matched its profile
// photo, its face is on no other account and the AI read the photo as female; when the AI can't say so, or the same
// face may be on another account, staff decide here. "Reddet ve cinsiyeti Erkek yap" also marks the account so its
// later checks always come here. Fields a server without them doesn't send are simply not shown.
import { Button, Card, Loading, Modal, Page, Table, act, dateTimeTr, html, post, useApi, useApp, usePrompt, useState } from '../lib.js';

const STATUS = [
  ['review', 'İncelemede'],
  ['declined', 'Reddedildi'],
  ['approved', 'Onaylandı'],
  ['pending', 'Bekliyor'],
  ['', 'Hepsi'],
];
const KIND = { face: 'Yüz', id: 'Kimlik' };
const ESTIMATE = { female: ['Yapay zekâ: kadın', 'ok'], male: ['Yapay zekâ: erkek', 'bad'], none: ['Yapay zekâ: yüz yok', 'warn'] };
const pill = ([label, kind]) => html`<span class=${`badge ${kind}`}>${label}</span>`;

/** The decide call's body for staff's choice (the panel's own test checks these three shapes). */
export function decideBody(id, choice, note) {
  const body = { id, approve: choice === 'approve', note };
  if (choice === 'man') body.setGender = 'Erkek';
  return body;
}

const PHOTO = 'border-radius:8px;object-fit:cover;vertical-align:middle;margin-right:6px';
/**
 * The photo the face was checked against. Someone who changed their profile photo since has lost that file (the app
 * deletes an old photo): their photo now shows, marked, so staff still see who it is (owners, 11 Dec 2026). A badge only
 * goes to the photo that was checked, never to the new one.
 */
function CheckPhoto({ c }) {
  const [broken, setBroken] = useState(false);
  const changed = c.photoChanged || (broken && c.currentAvatarUrl && c.currentAvatarUrl !== c.avatarUrl);
  const src = changed ? c.currentAvatarUrl : c.avatarUrl;
  if (!src || (broken && !changed)) return html`<span class="muted" style="display:inline-block;width:40px;margin-right:6px;font-size:11px">foto yok</span>`;
  return html`<span style="display:inline-flex;flex-direction:column;align-items:center;margin-right:6px;vertical-align:middle" title=${changed ? 'Doğrulamadan sonra profil fotoğrafını değiştirdi; doğrulanan fotoğraf silindi. Gördüğünüz şimdiki fotoğrafı.' : 'Doğrulanan profil fotoğrafı'}>
    <img src=${src} alt="" width="40" height="40" style=${PHOTO} onError=${() => setBroken(true)} />
    ${changed && html`<small class="badge warn" style="margin-top:2px;font-size:10px">yeni foto</small>`}
  </span>`;
}

/**
 * The pictures Didit took during a check (its selfie, the face it compared, a document's sides): the app reads them
 * from Didit on each open (cix GET /api/admin/verify/photos, audited) and nothing is kept here.
 */
function DiditPhotos({ c, onClose }) {
  const data = useApi(`/api/app/verify/photos?id=${c.id}`, [c.id]);
  const who = `${c.user?.name ?? 'Kişi'}${c.user?.publicNo ? ` (ID ${c.user.publicNo})` : ''}`;
  const photos = data.data?.photos ?? [];
  return html`<${Modal} title=${`Didit fotoğrafları · ${who}`} onClose=${onClose} wide>
    ${data.loading
      ? html`<${Loading} />`
      : data.error
        ? html`<div class="empty">Fotoğraflar alınamadı: ${data.error.message ?? String(data.error)}</div>`
        : !photos.length
          ? html`<div class="empty">Didit'te bu doğrulamanın fotoğrafı kalmamış (süresi dolunca silinir).</div>`
          : html`<div style="display:flex;flex-wrap:wrap;gap:16px">
              ${c.avatarUrl || c.currentAvatarUrl
                ? html`<figure style="margin:0;text-align:center">
                    <img src=${c.photoChanged ? c.currentAvatarUrl : c.avatarUrl} alt="Profil fotoğrafı" style="width:200px;height:200px;object-fit:cover;border-radius:8px" />
                    <figcaption class="muted" style="font-size:12px;margin-top:4px">${c.photoChanged ? 'Şimdiki profil fotoğrafı' : 'Profil fotoğrafı'}</figcaption>
                  </figure>`
                : ''}
              ${photos.map(
                (p) => html`<figure style="margin:0;text-align:center">
                  <img src=${p.src} alt=${p.label} style="width:200px;height:200px;object-fit:cover;border-radius:8px" />
                  <figcaption class="muted" style="font-size:12px;margin-top:4px">${p.label}</figcaption>
                </figure>`,
              )}
            </div>`}
  </${Modal}>`;
}

export function AppVerify() {
  const { can, meta } = useApp();
  const [status, setStatus] = useState('review');
  const [ask, prompt] = usePrompt();
  const data = useApi(meta?.app_link ? `/api/app/verify${status ? `?status=${status}` : ''}` : null, [status]);
  if (!meta?.app_link) return html`<${Page} title="Doğrulamalar"><div class="empty">Uygulama bağlantısı ayarlı değil (FC_APP_URL, FC_APP_API_KEY).</div></${Page}>`;
  const edit = can('app.verify');
  const [shown, setShown] = useState(null);

  /** A woman's face check: approving it also says she is a woman (cix verify.mjs syncWoman). */
  const asWoman = (c) => c.kind === 'face' && c.user?.gender === 'Kadın';
  const decide = async (c, choice) => {
    const who = `${c.user?.name ?? 'Kişi'}${c.user?.publicNo ? ` (ID ${c.user.publicNo})` : ''}`;
    const v = await ask(
      choice === 'approve' ? (asWoman(c) ? 'Kadın olarak onayla' : 'Onayla') : choice === 'man' ? 'Reddet ve cinsiyeti Erkek yap' : 'Reddet',
      {
        text:
          choice === 'approve'
            ? asWoman(c)
              ? `${who}: bu kişinin kadın olduğunu onaylıyorsun (sebep ne olursa olsun: aynı yüz şüphesi, sağlayıcı incelemesi ya da yapay zekâ). Profilinde kadın görünür, kadın hesap özellikleri açılır; rozet profil fotoğrafı aynıysa gelir. Fotoğrafa ve Didit'teki selfie'ye bakmadan onaylama.`
              : `${who}: doğrulama onaylanır; rozet profil fotoğrafı aynıysa gelir.`
            : choice === 'man'
              ? `${who}: doğrulama reddedilir, hesabın cinsiyeti Erkek olur (kişi değiştiremez). Kadın hesap özellikleri kapanır. Bu hesabın sonraki doğrulamaları hep buraya düşer.`
              : `${who}: doğrulama reddedilir. Kişi yeniden deneyebilir; kadın hesapsa sonraki denemeleri hep buraya düşer.`,
        label: 'Not',
        ok: choice === 'approve' ? 'Onayla' : 'Reddet',
      },
    );
    if (!v) return;
    if (await act(() => post('/api/app/verify/decide', decideBody(c.id, choice, v.reason)), choice === 'approve' ? 'Onaylandı' : 'Reddedildi')) data.reload();
  };
  const reset = async (c) => {
    const v = await ask('Sıfırla', { text: 'Bu türün onaylı ve açık doğrulamaları reddedilir; kişi yeniden doğrulamalı. Yüz türünde rozet ve kadın doğrulaması kalkar.', label: 'Not', ok: 'Sıfırla' });
    if (!v) return;
    if (await act(() => post('/api/app/verify/reset', { user: c.user.id, kind: c.kind, note: v.reason }), 'Sıfırlandı')) data.reload();
  };

  const rows = data.data?.checks ?? [];
  return html`<${Page}
    title="Doğrulamalar"
    subtitle="İncelemeye düşen yüz doğrulamaları: yapay zekâ kadın diyemedi, aynı yüz başka hesapta olabilir ya da hesap ekip kararı bekliyor. Selfie Didit konsolunda (oturum numarasıyla), profil fotoğrafı burada."
    actions=${html`<select value=${status} onChange=${(e) => setStatus(e.target.value)}>${STATUS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>`}
  >
    ${prompt}
    ${shown && html`<${DiditPhotos} c=${shown} onClose=${() => setShown(null)} />`}
    <${Card}>
      ${data.loading
        ? html`<${Loading} />`
        : html`<${Table}
            rows=${rows}
            empty="İncelenecek doğrulama yok"
            dense
            columns=${[
              { key: 'user', label: 'Kişi', render: (c) => html`<${CheckPhoto} c=${c} />${c.user?.name ?? '—'} <small class="muted">${c.user?.publicNo ? `ID ${c.user.publicNo}` : ''} ${c.user?.gender ?? ''}</small>` },
              { key: 'kind', label: 'Tür', render: (c) => KIND[c.kind] ?? c.kind },
              { key: 'label', label: 'Durum', render: (c) => html`${c.label}${c.womanVerified ? html` ${pill(['Kadın doğrulandı', 'ok'])}` : ''}${c.staffOnly ? html` ${pill(['Ekip kararı gerekli', 'warn'])}` : ''}` },
              { key: 'reasons', label: 'Neden', render: (c) => html`${(c.reasonLabels ?? []).join(', ') || '—'}${c.genderEstimate && ESTIMATE[c.genderEstimate] ? html`<br />${pill(ESTIMATE[c.genderEstimate])}` : ''}${c.duplicateOf ? html`<br /><small>Aynı yüz: ${/^\d+$/.test(c.duplicateOf) ? `ID ${c.duplicateOf}` : c.duplicateOf}</small>` : ''}` },
              { key: 'sessionId', label: 'Didit oturumu', render: (c) => html`<small class="muted">${c.sessionId ?? '—'}</small>` },
              { key: 'at', label: 'Tarih', render: (c) => dateTimeTr(c.at) },
              {
                key: 'act',
                label: '',
                render: (c) =>
                  html`<div class="row gap">
                    ${c.sessionId && html`<${Button} onClick=${() => setShown(c)}>Didit fotoğrafları</${Button}>`}
                    ${edit && html`<span class="row gap">
                    ${c.status !== 'pending' && c.status !== 'approved' && html`<${Button} kind="primary" onClick=${() => decide(c, 'approve')}>${asWoman(c) ? 'Kadın olarak onayla' : 'Onayla'}</${Button}>`}
                    ${c.status !== 'pending' && c.status !== 'declined' && html`<${Button} onClick=${() => decide(c, 'reject')}>Reddet</${Button}>`}
                    ${c.kind === 'face' && c.status !== 'pending' && c.user?.gender === 'Kadın' && html`<${Button} kind="danger" onClick=${() => decide(c, 'man')}>Reddet ve cinsiyeti Erkek yap</${Button}>`}
                    ${c.status === 'approved' && html`<${Button} onClick=${() => reset(c)}>Sıfırla</${Button}>`}
                    </span>`}
                  </div>`,
              },
            ]}
          />`}
    </${Card}>
  </${Page}>`;
}
