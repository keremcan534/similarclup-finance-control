-- Coins Bank (web mağaza), the app's web-store-admin.mjs (cix docs/WEB_MAGAZA.md): the app asks for a fresh proof of
-- who you are before any change to the store (at most 10 minutes old). A session keeps when it last gave one: its
-- login, or Kimliğimi doğrula (auth.ts stepUp); app-admin.ts sends it as stepUpAt.
ALTER TABLE sessions ADD COLUMN step_up_at TEXT;
-- Finance managers see the store (sales, orders, settings, records) and can pull its emergency stop; managing it
-- (app.store_manage) and its money (app.store_money) stay with the Süper yönetici until the owners give them to a role
-- (Roller). A fresh database gets this from bootstrap.ts SYSTEM_ROLES.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'app.store')
 WHERE key = 'finance_manager'
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'app.store');
