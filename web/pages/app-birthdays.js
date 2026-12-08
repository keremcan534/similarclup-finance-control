// Doğum günleri (the app's birthday.mjs, owners 6 Dec 2026): on someone's birthday the app sends SimilarClub Sistem's
// celebration and puts a birthday frame and chat bubble in their Çantam for that day (women's or men's design); their
// room arrivals say "bugün doğum günü". Here: whether it is on, the designs, and who was celebrated on a day (by app
// ID). The switch and the message are in the settings section Doğum günü kutlaması (#/ayar/dogum-gunu).
import { Card, Kpi, Loading, Page, Table, dateTimeTr, html, today, useApi, useApp, useState } from '../lib.js';

const DESIGNS = [
  ['kadin', 'Kadın', 'Pembe, gül altını ve inci'],
  ['erkek', 'Erkek', 'Lacivert, turkuaz ve altın'],
];

export function AppBirthdays() {
  const { can } = useApp();
  const [day, setDay] = useState(today());
  const list = useApi(`/api/app/birthdays?day=${day}`, [day]);
  const settings = can('app.settings') ? html`<a class="btn secondary" href="#/ayar/dogum-gunu">Aç / kapat, mesajı düzenle</a>` : null;
  return html`<${Page} title="Doğum günleri" subtitle="Doğum günü gelen herkese kutlama mesajı, o güne özel çerçeve ve sohbet balonu; ertesi gün çantadan kalkar." actions=${settings}>
    <${Loading} state=${list}>${(d) => html`
      <div class="kpis">
        <${Kpi} label="Doğum günü kutlaması" value=${d.on ? 'Açık' : 'Kapalı'} tone=${d.on ? 'ok' : ''} sub=${d.on ? 'Her 5 dakikada bir verilir' : 'Açılınca bugün doğanlara hemen gider'} onClick=${can('app.settings') ? () => (location.hash = '#/ayar/dogum-gunu') : undefined} />
        <${Kpi} label="Kutlanan" value=${d.given.length} sub=${d.day.split('-').reverse().join('.')} />
        <${Kpi} label="Bugün sırada" value=${d.due} sub=${d.on ? 'Birkaç dakika içinde gider' : 'Kapalıyken bekler'} />
      </div>
      <${Card} title="Hediyeler">
        <div class="row gap wrap">
          ${DESIGNS.map(
            ([key, name, about]) => html`<div class="stack" style="width: 240px">
              <strong>${name}</strong>
              <div class="row gap" style="align-items: center">
                <img src=${`/img/dogum/cerceve-${key}.webp`} alt=${`${name} doğum günü çerçevesi`} width="110" height="110" />
                <img src=${`/img/dogum/balon-${key}.webp`} alt=${`${name} sohbet balonu süsü`} width="56" height="56" />
              </div>
              <img src=${`/img/dogum/kart-${key}.webp`} alt=${`${name} kutlama kartı`} style="width: 100%; border-radius: 10px" />
              <small class="muted">${about}. Cinsiyeti seçilmemiş hesaplar erkek tasarımını alır.</small>
            </div>`,
          )}
        </div>
      <//>
      <${Card} title="Kutlananlar" actions=${html`<input type="date" value=${day} max=${today()} onChange=${(e) => e.target.value && setDay(e.target.value)} aria-label="Gün" />`}>
        <${Table}
          empty="Bu gün kimse kutlanmadı"
          columns=${[
            { key: 'name', label: 'Kişi', render: (r) => html`${r.name}${r.publicNo ? html` <small class="muted num">· ID ${r.publicNo}</small>` : ''}` },
            { key: 'gender', label: 'Tasarım', render: (r) => (r.gender === 'Kadın' ? 'Kadın' : 'Erkek') },
            { key: 'at', label: 'Verildi', render: (r) => dateTimeTr(r.at) },
          ]}
          rows=${d.given}
        />
      <//>`}<//>
  <//>`;
}
