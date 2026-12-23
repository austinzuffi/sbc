-- The dispatch desk: who a dispatch still has to reach, so one that was cut short, or that Twilio
-- partly refused, can go to the rest without texting anyone twice. The numbers are kept a day.
CREATE TABLE dispatch_texts (
  dispatch_id  INTEGER NOT NULL REFERENCES dispatches(id) ON DELETE CASCADE,
  phone        TEXT NOT NULL,
  tried        INTEGER NOT NULL DEFAULT 0,   -- 1 from just before it's texted; 0 again if refused
  PRIMARY KEY (dispatch_id, phone)
);
ALTER TABLE dispatches ADD COLUMN sending_since INTEGER;   -- NULL = finished
-- The page's own id for one message, so sending it again after a lost reply is refused.
ALTER TABLE dispatches ADD COLUMN send_id TEXT;
CREATE UNIQUE INDEX dispatches_send_id ON dispatches(send_id);
