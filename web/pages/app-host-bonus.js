// Uygulama › Yayıncı haftalık bonusu: what each agency streamer got when a week closed (the app's host-bonus.mjs:
// GET /api/admin/host-bonus, POST …/pay, …/reverse; permission app.host_bonus). The app pays it by itself every Monday
// 00:00 Türkiye time; the tiers and the on/off switch are in Bonus baremleri (#/ayar/yayinci-bonusu). Here: the weeks,
// the week still running (who would get what if it ended now), a week skipped while the bonus was off paid, and a
// bonus taken back (what of it may still leave the account).
import { Badge, Button, Card, Kpi, Loading, Page, Table, act, dateTimeTr, html, num, post, toast, useApi, useApp, usePrompt, useState } from '../lib.js';
import { TierTable } from './app-settings.js';

export function AppHostBonus() {
  const { can } = useApp();
  const [week, setWeek] = useState('');
  const data = useApi(`/api/app/host-bonus${week ? `?week=${week}` : ''}`);
  const [ask, prompt] = usePrompt();
  const edit = can('app.host_bonus');

  const pay = async (d) => {
    const v = await ask(`${d.label} haftasını öde`, {
      text: 'Bu hafta bonus kapalıyken kapandı. Şimdiki baremlerle, ajansa bağlı ya da yönetim yayıncısı olup bareme ulaşan her yayıncıya bonusu elmas olarak yüklenir ve SimilarClub Sistem’den bildirim gider.',
      label: 'Neden',
      ok: 'Öde',
    });
    if (!v) return;
    const r = await act(() => post('/api/app/host-bonus/pay', { week: d.week, reason: v.reason }));
    if (r) {
      toast(`${num(r.people)} yayıncıya toplam ${num(r.diamonds)} elmas ödendi`);
      data.reload();
    }
  };
  const reverse = async (row) => {
    const v = await ask('Bonusu geri al', {
      text: `${row.name}: ${num(row.bonus)} elmas. Hesapta çekilebilir elmas kadarı düşülür (kilitli elmas kalır); kişiye SimilarClub Sistem’den bildirim gider. Geri alınan bonus tekrar ödenmez.`,
      label: 'Neden',
      ok: 'Geri al',
    });
    if (!v) return;
    const r = await act(() => post('/api/app/host-bonus/reverse', { id: row.id, reason: v.reason }));
    if (r) {
      toast(r.taken === r.bonus ? `${num(r.taken)} elmas geri alındı` : `${num(r.taken)} / ${num(r.bonus)} elmas geri alındı (kalanı hesapta yoktu)`);
      data.reload();
    }
  };

  return html`<${Page} title="Haftalık bonus" subtitle="Haftalar, ödenen bonuslar ve baremler.">
    ${prompt}
    <${Loading} state=${data}>${(d) => html`
      ${!d.on && html`<p class="note bad">Bonus şu an kapalı. Kapalıyken biten hafta ödenmez; o haftayı bu sayfadan sonradan ödeyebilirsiniz.</p>`}

      <h2 class="part-h">Durum</h2>
      <div class="kpis">
        <${Kpi} label="Bonus" value=${d.on ? 'Açık' : 'Kapalı'} tone=${d.on ? 'ok' : 'bad'} sub=${`${d.tiers.length} barem`} />
        <${Kpi} label="Bu hafta" value=${d.currentLabel} sub="Pazartesi 00:00 – Pazar 23:59" />
        <${Kpi} label="En düşük barem" value=${`${num(d.tiers[0]?.from ?? 0)} elmas`} sub="haftalık kazanç" />
        <${Kpi} label="En yüksek bonus" value=${`${num(d.tiers.at(-1)?.bonus ?? 0)} elmas`} sub=${`${num(d.tiers.at(-1)?.from ?? 0)} ve üstü kazanç`} />
      </div>

      <h2 class="part-h">Kurallar</h2>
      <ul class="rules">
        <li><strong>Kim alır:</strong> ajansa bağlı yayıncı ve yönetim yayıncısı.</li>
        <li><strong>Ne kadar:</strong> o hafta ulaştığı en yüksek baremin bonusu.</li>
        <li><strong>Ne zaman:</strong> her Pazartesi 00:00’da (Türkiye saati), elmas olarak.</li>
        <li><strong>Komisyon:</strong> bonustan ajans komisyonu çıkmaz.</li>
        <li><strong>Yönetim yayıncısı:</strong> kayıttan 3 gün sonra ajansı olmayan ya da ajanstan düşen yayıncı.</li>
      </ul>

      <h2 class="part-h">Baremler</h2>
      <${Card} class="narrow" title="Kazanca göre bonus" actions=${can('app.settings') && html`<a class="btn secondary" href="#/ayar/yayinci-bonusu">Baremleri değiştir</a>`}>
        <${TierTable} v=${{ tiers: d.tiers }} perUsd=${d.perUsd} />
      </${Card}>

      <h2 class="part-h">Haftalar</h2>
      <label class="field" style="max-width:320px;margin-bottom:10px"><span>Hafta seçin</span>
        <select value=${d.week >= d.current ? d.current : d.week} onChange=${(e) => setWeek(e.target.value)}>
          <option value=${d.current}>Bu hafta (${d.currentLabel})</option>
          ${d.weeks.filter((w) => w.week !== d.current).map((w) => html`<option value=${w.week}>${w.label}${w.on ? '' : ' · atlandı'}</option>`)}
        </select>
      </label>
      <div class="kpis">
        <${Kpi} label=${d.label} value=${d.preview ? 'Sürüyor' : d.run ? (d.run.on ? (d.run.doneAt ? 'Ödendi' : 'Ödeniyor') : 'Atlandı') : 'Kapanmadı'} sub=${d.preview ? 'şimdi bitse kim ne alırdı' : d.run ? (d.run.on ? (d.run.doneAt ? dateTimeTr(d.run.doneAt) : '') : 'bonus kapalıydı') : ''} />
        <${Kpi} label="Yayıncı" value=${num(d.rows.length)} />
        <${Kpi} label=${d.preview ? 'Ödenecek (şu ana kadar)' : 'Ödenen'} value=${`${num(d.total)} elmas`} sub=${d.preview ? '' : 'geri alınanlar düşülmüş'} />
      </div>
      ${!d.preview && d.run && !d.run.on && edit && html`<p><${Button} kind="primary" onClick=${() => pay(d)}>Bu haftayı öde</${Button}></p>`}
      <${Card} title=${d.preview ? 'Bu hafta şu ana kadar' : 'Ödenen bonuslar'}>
        <${Table}
          empty=${d.preview ? 'Henüz bareme ulaşan yayıncı yok' : d.run && !d.run.on ? 'Bu hafta atlandı; bonus ödenmedi' : 'Bu hafta bonus alan yok'}
          columns=${[
            { key: 'name', label: 'Yayıncı', render: (r) => html`${r.name}<br /><small class="muted num">${r.publicNo ? `ID ${r.publicNo}` : '—'}</small>` },
            { key: 'agency', label: 'Ajans', render: (r) => (r.kind === 'management' ? html`<span class="muted">Yönetim yayıncısı</span>` : r.agency || '—') },
            { key: 'earned', label: 'Haftalık kazanç', align: 'right', render: (r) => `${num(r.earned)} 💎` },
            { key: 'tierFrom', label: 'Barem', align: 'right', render: (r) => num(r.tierFrom) },
            { key: 'bonus', label: 'Bonus', align: 'right', render: (r) => `${num(r.bonus)} 💎` },
            {
              key: 'status',
              label: 'Durum',
              render: (r) =>
                d.preview
                  ? html`<span class="muted">hafta sürüyor</span>`
                  : r.reversed
                    ? html`<${Badge} s="cancelled" label="Geri alındı" /><br /><small class="muted">${num(r.reversed.amount)} 💎 · ${dateTimeTr(r.reversed.at)}${r.reversed.by ? ` · ${r.reversed.by}` : ''}<br />${r.reversed.reason}</small>`
                    : html`<${Badge} s="paid" label="Ödendi" />`,
            },
            { key: 'a', label: '', render: (r) => !d.preview && !r.reversed && edit && html`<${Button} kind="danger" onClick=${() => reverse(r)}>Geri al</${Button}>` },
          ]}
          rows=${d.rows}
        />
      </${Card}>`}</${Loading}>
  </${Page}>`;
}
