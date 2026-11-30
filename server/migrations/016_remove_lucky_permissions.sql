-- The retired games are gone from the app (30 Nov 2026), and with them its Şanslı hediye settings (app.lucky) and
-- this panel's own Lucky Gift analysis (lucky.view, lucky.edit). Every role loses those permissions here; a fresh
-- database never gets them (bootstrap.ts SYSTEM_ROLES, context.ts PERMISSIONS).
UPDATE roles SET permissions = (
  SELECT json_group_array(value) FROM json_each(roles.permissions)
   WHERE value NOT IN ('app.lucky', 'lucky.view', 'lucky.edit')
) WHERE EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value IN ('app.lucky', 'lucky.view', 'lucky.edit'));
