-- Uygulama › Rütbe ayrıcalıkları (server/app-admin.ts, the app's rank-privileges-admin.mjs): the finance manager edits
-- the Rütbe privilege matrix, looks up one person's Rütbe and suspends or lifts their Rütbe rights. Roles made before
-- this get it here (a fresh database gets it from bootstrap.ts SYSTEM_ROLES); the super admin always has every
-- permission.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'app.ranks')
 WHERE key = 'finance_manager'
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'app.ranks');
