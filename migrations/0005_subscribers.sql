-- Texts-only: people who texted JOIN to the club number (no username, no password). Twilio
-- tells the Worker (POST /api/sms); dispatches reach them and the members who opted in,
-- each number once. A number texting STOP is stopped here and on its account, if any.
CREATE TABLE subscribers (
  phone         TEXT PRIMARY KEY,          -- E.164, +1XXXXXXXXXX
  joined_at     INTEGER NOT NULL,          -- first JOIN/START
  consent_at    INTEGER NOT NULL,          -- latest JOIN/START (the opt-in on record)
  consent_text  TEXT NOT NULL,           -- what they texted, e.g. 'JOIN'
  opted_out_at  INTEGER                    -- texted STOP (NULL = on the list)
);
