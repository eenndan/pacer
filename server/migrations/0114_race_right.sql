-- What comes once the results of a race are out (SRV-98): a time somebody protests against counts until it is decided, and says so; and a driver who wants their name out stands there by the kart alone.
-- `doubt`: why, in the words of who runs the club. `bare`: no list that is pasted later, and no other phone, brings the name back.
ALTER TABLE race_times ADD COLUMN doubt TEXT;
ALTER TABLE race_drivers ADD COLUMN bare INTEGER NOT NULL DEFAULT 0;
-- When it was final first, where that was taken back after it had stood for a while: what was changed since then is not forgotten with it.
ALTER TABLE races ADD COLUMN first_at INTEGER;
-- Taken back before this was there, it was counted anew the next time.
UPDATE races SET out_n = 0, out_at = NULL WHERE final_at IS NULL;
-- When something that counts was changed last: what the club was told before is not right any more, and says so.
ALTER TABLE races ADD COLUMN fixed_at INTEGER;
