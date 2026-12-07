// Sezonluk (owner, 8 Dec 2026): Hediye ve mağaza › Sezonluk (web/pages/app-season.js) lists the gifts and shop items
// linked to a calendar event (the app says so with `season: { key, name }`, server calendar.mjs seasonOf); Hediyeler
// and Mağaza ürünleri leave them out. Pure, for the tests.

/** A page's useApi state with the seasonal rows of `key` (gifts, items) left out; `seasonal`: how many were. */
export function withoutSeason(state, key) {
  const rows = state?.data?.[key];
  if (!Array.isArray(rows)) return state;
  const kept = rows.filter((x) => !x.season);
  return kept.length === rows.length ? state : { ...state, data: { ...state.data, [key]: kept, seasonal: rows.length - kept.length } };
}

/** The state of an item as the Sezonluk page names it: Kapalı (nobody sees it), Yakında (seen, not sold), Satışta. */
export const stateOf = (x) => (!x.enabled ? 'off' : x.soon ? 'soon' : 'on');
export const STATE_TEXT = { off: ['Kapalı', 'muted'], soon: ['Yakında', 'info'], on: ['Satışta', 'ok'] };
/** What turning an item to a state sends: Kapalı → enabled false; Yakında → on with the tag; Satışta → on, no tag. */
export const bodyOf = (to) => (to === 'off' ? { enabled: false } : { enabled: true, soon: to === 'soon' });

/**
 * The gifts and shop items grouped by their event, in the calendar's order (`events`: the calendar's list, ids and
 * keys; one not there goes last, in the order met). → [{ season: {key, name}, event?, items: [{ type: 'gift'|'shop', … }] }]
 */
export function groupsOf(gifts, items, events = []) {
  const order = new Map(events.map((e, i) => [e.key ?? `e${e.id}`, i]));
  const groups = new Map();
  const add = (type) => (x) => {
    if (!x.season) return;
    const g = groups.get(x.season.key) ?? { season: x.season, event: events.find((e) => (e.key ?? `e${e.id}`) === x.season.key) ?? null, items: [] };
    g.items.push({ ...x, type });
    groups.set(x.season.key, g);
  };
  gifts.forEach(add('gift'));
  items.forEach(add('shop'));
  const KIND_ORDER = { gift: 0, frame: 1, bubble: 2, entry: 3, wave: 4, ride: 5 };
  const rank = (x) => KIND_ORDER[x.type === 'gift' ? 'gift' : x.kind] ?? 9;
  for (const g of groups.values()) g.items.sort((a, b) => rank(a) - rank(b));
  return [...groups.values()].sort((a, b) => (order.get(a.season.key) ?? 999) - (order.get(b.season.key) ?? 999));
}
