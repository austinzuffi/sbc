-- The station watch (worker/watch.js): what it last saw for each station and for Icecast
-- itself, so an outage is mailed once when it starts and once when it ends.
CREATE TABLE watch (
  key         TEXT PRIMARY KEY,              -- 'icecast' or 'station:<mount>'
  down_since  INTEGER,                       -- first check that found it down (NULL = up)
  mailed      INTEGER NOT NULL DEFAULT 0,    -- 1 once the "down" mail went out
  note        TEXT                           -- what was wrong, for the "back" mail
);
