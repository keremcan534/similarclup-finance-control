// Rütbe ayrıcalıkları, the page's own logic (pure, tested in tests/panel-forms.test.ts): editing the matrix the app
// sends (cix server/api/rank-privilege-rules.mjs), what changed, and warnings before a save. The app checks everything
// again on save; this only keeps the page honest.

const clone = (x) => JSON.parse(JSON.stringify(x));
/** Equal as data, whatever the key order. */
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
export const sameDoc = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** The rights whose rule differs between two documents (in `defs` order). */
export const changedKeys = (defs, a, b) => defs.filter((d) => !d.linked && !sameDoc(a?.privileges?.[d.key], b?.privileges?.[d.key])).map((d) => d.key);

/** A copy of `doc` with one tier of one right changed (`patch`: { on?, quota? }). */
export function setTier(doc, key, index, patch) {
  const next = clone(doc);
  next.privileges[key].tiers[index] = { ...next.privileges[key].tiers[index], ...patch };
  return next;
}
/** A copy of `doc` with a right turned on or off as a whole. */
export function setEnabled(doc, key, enabled) {
  const next = clone(doc);
  next.privileges[key].enabled = enabled;
  return next;
}
/** A copy of `doc` with one of a right's settings changed. */
export function setParam(doc, key, param, value) {
  const next = clone(doc);
  next.privileges[key].params[param] = value;
  return next;
}

/**
 * A quota as typed: a whole number, or empty for "all" where the quota type allows it (catalog). Undefined when it
 * isn't one (the page shows the field as wrong and won't save).
 */
export function quotaOf(text, all) {
  const t = String(text ?? '').trim();
  if (t === '') return all ? null : undefined;
  if (!/^\d+$/.test(t)) return undefined;
  return Number(t);
}

/** A quota as the cell shows it: "Tümü" for all, the number otherwise. */
export const quotaText = (q) => (q === null || q === undefined ? '' : String(q));

/**
 * What to tell staff before a save (the app saves it all the same): a right closed at a tier above one that has it
 * (a higher Rütbe usually includes the lower's rights), an open tier whose quota is lower than the tier below's, an
 * open tier with a quota of 0, a right closed altogether.
 */
export function warningsOf(defs, doc) {
  const out = [];
  for (const d of defs) {
    const r = doc?.privileges?.[d.key];
    if (!r || d.linked) continue;
    if (!r.enabled) {
      out.push(`${d.name}: bütün kademelerde kapalı`);
      continue;
    }
    const first = r.tiers.findIndex((t) => t.on);
    for (let i = first + 1; first >= 0 && i < r.tiers.length; i++) {
      if (!r.tiers[i].on) out.push(`${d.name}: ${i + 1}. kademede kapalı ama ${first + 1}. kademede açık (üst rütbe alttakini içermiyor)`);
    }
    if (d.quotaType !== 'none') {
      for (let i = 1; i < r.tiers.length; i++) {
        const lo = r.tiers[i - 1];
        const hi = r.tiers[i];
        if (!lo.on || !hi.on || hi.quota === null) continue;
        if (lo.quota === null || hi.quota < lo.quota) out.push(`${d.name}: ${i + 1}. kademenin kotası ${i}. kademeninkinden az`);
      }
      r.tiers.forEach((t, i) => t.on && t.quota === 0 && out.push(`${d.name}: ${i + 1}. kademe açık ama kotası 0`));
    }
  }
  return out;
}
