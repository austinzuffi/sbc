-- The dispatch desk (vip.softboys.club/dispatch/): how many of a dispatch's texts Twilio
-- refused. recipients - failed = texts that went out.
ALTER TABLE dispatches ADD COLUMN failed INTEGER NOT NULL DEFAULT 0;
