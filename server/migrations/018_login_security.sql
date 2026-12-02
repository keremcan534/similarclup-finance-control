-- Login security (owners, DENETIM Önemli 6: every panel user uses two-step verification).
--   mfa_last_step   the TOTP time step last accepted, so a code is never accepted twice (server/auth.ts)
--   mfa_pending     the secret of a two-step set-up started in Hesabım and not confirmed yet; kept here, never sent
--                   back by the browser, so a confirm can only bind the secret this server made
--   app_accounts    the person's own Similar Club accounts (JSON array of account ids), sent to the app in
--                   X-Panel-User as appUsers so the app can refuse a decision on their own request or agency
-- failed_logins / locked_until now count wrong second-factor codes only (a wrong password is limited per address).
ALTER TABLE users ADD COLUMN mfa_last_step INTEGER;
ALTER TABLE users ADD COLUMN mfa_pending TEXT;
ALTER TABLE users ADD COLUMN app_accounts TEXT NOT NULL DEFAULT '[]';
UPDATE users SET failed_logins = 0, locked_until = NULL;
