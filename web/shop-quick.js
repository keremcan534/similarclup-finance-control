// Mağaza's quick change (owners, 7 Dec 2026): staff with only part of the shop's permission change an item's price
// (app.shop_price: fiyat, süre, VIP or oda seviyesi) or put it on sale (app.shop_publish: satışta, Yakında), nothing
// else. Only the fields that changed are sent; the panel's server lets these permissions send no other field.
import { Form, Modal, act, html, post, showError } from './lib.js';

/** What the signed-in person may do in Mağaza: everything (app.shop), or its parts. */
export function shopRights(can) {
  const all = can('app.shop');
  return { all, price: all || can('app.shop_price'), publish: all || can('app.shop_publish') };
}

/**
 * The fields of the quick change for an item: `room` a room background (sale, minLevel for the free ones), otherwise
 * a shop item (enabled, soon, minVip; a room's seat color has no VIP and its default one neither price nor sale).
 */
export function quickFields(x, { room, price, publish }) {
  const out = [];
  const paid = room ? x.section === 'paid' : !x.default;
  if (price && paid) {
    out.push({ name: 'price', label: 'Fiyat (jeton; 0: ücretsiz)', type: 'number', required: true, def: String(x.price ?? 0) });
    out.push({ name: 'days', label: 'Süre (gün; 0: süresiz)', type: 'number', required: true, def: String(x.days ?? 0) });
  }
  if (price && !room && x.kind !== 'seat') out.push({ name: 'minVip', label: 'VIP seviyesi (0: herkes)', type: 'number', required: true, def: String(x.minVip ?? 0) });
  if (price && room && !paid) out.push({ name: 'minLevel', label: 'Oda seviyesi', type: 'number', required: true, def: String(x.minLevel ?? 1) });
  if (publish && room) out.push({ name: 'sale', label: paid ? 'Satışta' : 'Sunuluyor', type: 'checkbox', def: !!x.sale });
  if (publish && !room && !x.default) out.push({ name: 'enabled', label: 'Satışta', type: 'checkbox', def: !!x.enabled });
  if (publish && !room && !x.default && x.soon !== undefined) out.push({ name: 'soon', label: 'Yakında (rafta görünür, satın alınamaz)', type: 'checkbox', def: !!x.soon });
  return out;
}

/** Only what changed, numbers as numbers; {} when nothing did. */
export function quickChanges(x, fields, v) {
  const body = {};
  for (const f of fields) {
    const now = f.type === 'checkbox' ? !!v[f.name] : Number(v[f.name]);
    const was = f.type === 'checkbox' ? !!x[f.name] : Number(x[f.name] ?? (f.name === 'minLevel' ? 1 : 0));
    if (now !== was) body[f.name] = now;
  }
  return body;
}

/** The dialog: the item's name, then its price and sale fields as this person may change them. */
export function QuickEdit({ item, room, rights, onClose, onSaved }) {
  const fields = quickFields(item, { room, ...rights });
  return html`<${Modal} title=${`${item.name}: ${rights.price && rights.publish ? 'fiyat ve satış' : rights.price ? 'fiyat' : 'satış'}`} onClose=${onClose}>
    <p class="muted">Adı, resmi ve videosu değişmez; onlar için tam mağaza yetkisi gerekir.</p>
    ${fields.length
      ? html`<${Form}
          fields=${fields}
          submitLabel="Kaydet"
          onCancel=${onClose}
          onSubmit=${async (v) => {
            for (const f of fields) if (f.type === 'number' && !(Number.isSafeInteger(Number(v[f.name])) && Number(v[f.name]) >= 0)) return showError(new Error(`${f.label}: 0 ya da daha büyük bir tam sayı yazın`));
            const body = quickChanges(item, fields, v);
            if (!Object.keys(body).length) return onClose();
            if (await act(() => post(room ? '/api/app/room-bgs/update' : '/api/app/shop/update', { id: item.id, ...body }))) onSaved(`“${item.name}” kaydedildi`);
          }}
        />`
      : html`<div class="empty">Bu eşyada değiştirebileceğiniz bir şey yok.</div>`}
  </${Modal}>`;
}
