-- Uygulama › Dans Pisti (server/app-admin.ts, the app's dance.mjs): whoever manages the app's gifts and shop manages the
-- ready-made songs of its dance floor too (listen, add, edit, switch off, remove). Roles made before this get the
-- permission here (a fresh database gets it from bootstrap.ts SYSTEM_ROLES); the super admin always has every permission.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'app.dance')
 WHERE key IN ('finance_manager', 'operations_manager')
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'app.dance');
