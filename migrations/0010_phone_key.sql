-- Texted codes: the number as a keyed hash (worker/texts.js), which the limits per number count
-- on. It stays a day when a member leaves and the number itself goes; otherwise leaving and
-- joining again would start the limits over.
ALTER TABLE codes ADD COLUMN phone_key TEXT;
CREATE INDEX codes_phone_key ON codes(phone_key, created_at);
