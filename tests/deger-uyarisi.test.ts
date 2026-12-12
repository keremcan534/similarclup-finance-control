// Jeton/elmas değeri: a value far off what makes sense is saved only after staff confirm it. On 2 Dec 2026 "1000 elmas
// 1usd" went in as 1000 USD per diamond and the first 80 diamonds of assistant share read as 80.000 USD (12 Dec 2026).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { valuationWarnings } from '../server/domain/rates.ts';
import { fixture, setup } from './helpers.ts';

test('Elmas 1000 USD girilirse uyarı çıkar; 0.001 USD sorunsuz', () => {
  const { db } = setup();
  fixture(db);
  const w = valuationWarnings(db, 'DIAMOND', 'USD', '1000', 'payout', '2026-12-02');
  assert.equal(w.length >= 1, true);
  assert.match(w[0], /0\.001/);
  assert.deepEqual(valuationWarnings(db, 'DIAMOND', 'USD', '0.001', 'payout', '2026-12-02').filter((x) => x.includes('1.000 DIAMOND')), []);
});

test('Jeton 0.22 TRY makul; 220 TRY uyarı verir (kur varsa USD üzerinden)', () => {
  const { db } = setup();
  fixture(db);
  db.run("INSERT INTO exchange_rates (base, quote, rate, valid_from, source) VALUES ('USD','TRY','50','2026-01-01','test')");
  assert.deepEqual(valuationWarnings(db, 'COIN', 'TRY', '0.22', 'revenue', '2026-12-02').filter((x) => x.includes('1.000 COIN')), []);
  assert.equal(valuationWarnings(db, 'COIN', 'TRY', '220', 'revenue', '2026-12-02').some((x) => x.includes('1.000 COIN')), true);
});

test('Önceki değerin 10 katı ya da 10’da biri uyarı verir', () => {
  const { db } = setup();
  fixture(db);
  db.run("INSERT INTO unit_valuations (unit, currency, value_per_unit, purpose, valid_from) VALUES ('DIAMOND','USD','0.001','payout','2026-12-01')");
  assert.equal(valuationWarnings(db, 'DIAMOND', 'USD', '0.0001', 'payout', '2026-12-02').some((x) => x.includes('Önceki değer')), true);
  assert.equal(valuationWarnings(db, 'DIAMOND', 'USD', '0.0012', 'payout', '2026-12-02').some((x) => x.includes('Önceki değer')), false);
});
