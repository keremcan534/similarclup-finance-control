-- Uygulama › Doğrulamalar (server/app-admin.ts, the app's verify.mjs admin routes): the operations manager reviews the
-- face checks that went to staff (kadın yüz doğrulaması: the AI could not say "kadın", the same face on another
-- account) and decides them. Roles made before this get it here (a fresh database gets it from bootstrap.ts
-- SYSTEM_ROLES); the super admin always has every permission.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'app.verify')
 WHERE key = 'operations_manager'
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'app.verify');
