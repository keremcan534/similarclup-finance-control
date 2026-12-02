-- 2 Dec 2026: diamonds the app gives a publisher outside a gift (the weekly host bonus, an agency assistant's share;
-- the ingest event publisher_bonus) never reached the panel, so a withdrawal of them made the publisher's pending amount
-- negative. They come as publisher_earning rows of the diamond unit, valued at the diamond's payout value (Panel
-- ayarları › Jeton/elmas değeri, "Ödeme karşılığı"), and this system rule books the whole value to the publisher.
-- No other rule takes publisher_earning, so it pays no agency or BD commission. Active from the start, so events of
-- any date are booked; a later version or retiring it goes through the usual approval like any rule.
INSERT INTO commission_rules (code, name, category, description)
  SELECT 'UYG_YAYINCI_BONUSU', 'Uygulama: yayıncı bonusu ve asistan payı', 'publisher',
         'Sistem kuralı: uygulamanın hediye dışında yayıncıya verdiği elmas (haftalık yayıncı bonusu, ajans asistanı payı) elmasın ödeme karşılığıyla tamamen yayıncının kazancıdır; geri alınanı eksi yazılır. Ajans ve BD komisyonu yoktur.'
   WHERE NOT EXISTS (SELECT 1 FROM commission_rules WHERE code = 'UYG_YAYINCI_BONUSU');
INSERT INTO commission_rule_versions (rule_id, version, config, valid_from, status, activated_at)
  SELECT r.id, 1,
         '{"scope":"transaction","tx_kind":"wallet","tx_types":["publisher_earning"],"filters":{},"beneficiary":{"type":"publisher","from":"tx_publisher"},"base":"coin_value","method":{"type":"percent","percent":"100"},"currency":"TRY","rounding":"half_even","min":null,"max":null,"condition":null,"stage":1,"refund":"reverse_proportional"}',
         '2000-01-01T00:00:00.000Z', 'active', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM commission_rules r
   WHERE r.code = 'UYG_YAYINCI_BONUSU' AND NOT EXISTS (SELECT 1 FROM commission_rule_versions v WHERE v.rule_id = r.id);
