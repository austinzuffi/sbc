-- Backstage accounts (docs/backstage-plan.md in the private softboys-club repo).
-- Times are Unix seconds.

CREATE TABLE users (
  id               INTEGER PRIMARY KEY,
  username         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash        TEXT NOT NULL,            -- pbkdf2-sha256$<rounds>$<salt>$<hash>
  phone            TEXT NOT NULL UNIQUE,     -- E.164, US only (+1XXXXXXXXXX)
  phone_confirmed  INTEGER NOT NULL,         -- when the sign-up code was entered
  sms_consent_at   INTEGER,                  -- ticked the texts box (NULL = didn't)
  sms_consent_text TEXT,                     -- the wording shown when they ticked it
  sms_opted_out_at INTEGER,                  -- replied STOP (texts off, login stays)
  role             TEXT NOT NULL DEFAULT 'member',  -- 'member' or 'admin'
  created_at       INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,              -- SHA-256 of the cookie token
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Every texted code: sign-up confirmations and login codes. Also the record the
-- texting limits count against, so rows are kept after use.
CREATE TABLE codes (
  id          INTEGER PRIMARY KEY,
  purpose     TEXT NOT NULL,                 -- 'join' or 'login'
  phone       TEXT NOT NULL,
  ip          TEXT,
  code_hash   TEXT NOT NULL,
  payload     TEXT,                          -- join: the pending account (JSON)
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE INDEX codes_phone ON codes(phone, created_at);
CREATE INDEX codes_ip ON codes(ip, created_at);
CREATE INDEX codes_created ON codes(created_at);

-- Wrong passwords and codes, counted to slow down guessing.
CREATE TABLE failures (
  key  TEXT NOT NULL,                        -- 'login:<username>' or 'ip:<address>'
  at   INTEGER NOT NULL
);
CREATE INDEX failures_key ON failures(key, at);

CREATE TABLE dispatches (
  id          INTEGER PRIMARY KEY,
  body        TEXT NOT NULL,
  recipients  INTEGER NOT NULL,
  sent_by     INTEGER REFERENCES users(id),
  sent_at     INTEGER NOT NULL
);
