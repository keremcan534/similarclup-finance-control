// One idempotency ref per money action a person meant (Yönetim jeton yükleme and üretim, Jeton Noktası's wholesale,
// Ajans merkezi's income and adjustment, Mağaza eşyaları' grant). The app does each ref once (its once()/claimRef), so
// the same action pressed again after a lost answer (a timeout: the panel says "işlem yapılmış olabilir") is replayed
// there instead of moving the money twice. The ref stays while the same action (who, how much: the fields given) is
// sent again, and is new once the action went through or the fields change: a second load of the same amount, made on
// purpose after the first succeeded, is a new action. Pure (no page imports), so it is tested in node.

/** The app's ref rule: 8–64 of [A-Za-z0-9_-]. */
const fresh = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function intentRef(prefix) {
  let key = null;
  let ref = null;
  return {
    /** The ref for this action: the one sent last time while the same fields are sent again and it hasn't gone through. */
    for(fields) {
      const k = JSON.stringify(fields);
      if (k !== key || !ref) (key = k), (ref = fresh(prefix));
      return ref;
    },
    /** The action went through: the next one is new. */
    done() {
      key = null;
      ref = null;
    },
  };
}
