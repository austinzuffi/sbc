-- Liked songs (worker/likes.js): the + on the radio's screen and [like] in pioneer's player,
-- listed on the member's folio.
CREATE TABLE likes (
  id        INTEGER PRIMARY KEY,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song      TEXT NOT NULL,                 -- the title, simplified: one row per song per member
  title     TEXT NOT NULL,                 -- "Artist - Title" as it was shown
  station   TEXT,                          -- the station it was heard on (NULL = liked in pioneer)
  path      TEXT,                          -- where it is on pioneer, "Album/01 Song.mp3" (NULL = not known)
  liked_at  INTEGER NOT NULL,
  UNIQUE (user_id, song)
);
CREATE INDEX likes_time ON likes(liked_at);
