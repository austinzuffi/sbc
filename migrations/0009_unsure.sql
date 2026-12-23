-- The dispatch desk: texts Twilio may or may not have taken (no answer came back). They aren't sent
-- again. In dispatch_texts those have tried = 2.
ALTER TABLE dispatches ADD COLUMN unsure INTEGER NOT NULL DEFAULT 0;
