-- Texted codes: a random handle for the browser that asked (the row's id could be guessed, and
-- a stranger could use up its tries), and whose code it is, for the limits per member and for
-- leaving the club.
ALTER TABLE codes ADD COLUMN token TEXT;
ALTER TABLE codes ADD COLUMN user_id INTEGER;     -- NULL while signing up
CREATE UNIQUE INDEX codes_token ON codes(token);
CREATE INDEX codes_user ON codes(user_id, created_at);

-- Logins made with a texted code: for a while they may set a new password without the old one.
ALTER TABLE sessions ADD COLUMN code_at INTEGER;  -- NULL = logged in with the password

-- People who texted JOIN before their number was on their account: the folio said "off" while
-- the texts came. The opt-in goes on the account too, as it now does when a number is confirmed.
UPDATE users SET
  sms_consent_text = (SELECT consent_text FROM subscribers s WHERE s.phone = users.phone),
  sms_consent_at = (SELECT consent_at FROM subscribers s WHERE s.phone = users.phone)
WHERE sms_consent_at IS NULL AND sms_opted_out_at IS NULL AND phone_confirmed IS NOT NULL
  AND phone IN (SELECT phone FROM subscribers WHERE opted_out_at IS NULL);
