-- Sign-up without a phone number: users.phone and users.phone_confirmed may be NULL.
-- A number can be added later from the folio (vip.softboys.club). phone_confirmed NULL with a
-- phone = typed in but not yet confirmed by a texted code: club texts (dispatch) go only to
-- confirmed numbers.
--
-- SQLite can't drop NOT NULL in place, so the table is rebuilt. Dropping users cascades to
-- sessions, so they're kept aside and put back (nobody gets logged out).

PRAGMA defer_foreign_keys = on;

CREATE TABLE sessions_keep AS SELECT * FROM sessions;

CREATE TABLE users_new (
  id               INTEGER PRIMARY KEY,
  username         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash        TEXT NOT NULL,            -- pbkdf2-sha256$<rounds>$<salt>$<hash>
  phone            TEXT UNIQUE,              -- E.164, US only (+1XXXXXXXXXX); NULL = none given
  phone_confirmed  INTEGER,                  -- when a texted code to it was entered (NULL = not yet)
  sms_consent_at   INTEGER,                  -- ticked the texts box (NULL = didn't)
  sms_consent_text TEXT,                     -- the wording shown when they ticked it
  sms_opted_out_at INTEGER,                  -- replied STOP (texts off, login stays)
  role             TEXT NOT NULL DEFAULT 'member',  -- 'member' or 'admin'
  created_at       INTEGER NOT NULL
);

INSERT INTO users_new (id, username, pass_hash, phone, phone_confirmed, sms_consent_at,
                       sms_consent_text, sms_opted_out_at, role, created_at)
  SELECT id, username, pass_hash, phone, phone_confirmed, sms_consent_at,
         sms_consent_text, sms_opted_out_at, role, created_at FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

INSERT INTO sessions SELECT * FROM sessions_keep WHERE token_hash NOT IN (SELECT token_hash FROM sessions);
DROP TABLE sessions_keep;
