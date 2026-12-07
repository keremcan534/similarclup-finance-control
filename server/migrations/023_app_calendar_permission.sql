-- Uygulama › Takvim ve Özel Günler (server/app-admin.ts, the app's calendar.mjs): whoever manages the app's gifts and
-- shop manages the burç seasons and special days too (their dates, the items linked to them, ready / pause / archive).
-- Roles made before this get the permission here (a fresh database gets it from bootstrap.ts SYSTEM_ROLES); the super
-- admin always has every permission.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'app.calendar')
 WHERE key IN ('finance_manager', 'operations_manager')
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'app.calendar');
