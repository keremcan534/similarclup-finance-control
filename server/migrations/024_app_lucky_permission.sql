-- Uygulama › Şanslı hediye ayarı is back (owners, 11 Dec 2026; the app's lucky.mjs, off until its Canlı ayar
-- lucky_gifts_on is switched on). 016 took app.lucky from every role; the role that had it before (finance_manager)
-- gets it again here (a fresh database gets it from bootstrap.ts SYSTEM_ROLES); the super admin always has every
-- permission. The panel's own Lucky Gift analysis (lucky.view, lucky.edit, 017's tables) does not come back.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'app.lucky')
 WHERE key = 'finance_manager'
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'app.lucky');
