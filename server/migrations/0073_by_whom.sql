-- Closing an account (SRV-70; docs/research/many-drivers.md): the database itself looks for what still names the one who leaves, and without an index that begins with that column it goes
-- through every mark and every tie there is, two and a half million rows for one account. Turned round, the second index of each answers what it did before, and this too.
CREATE INDEX marks_whose ON marks(by_id, what, at DESC);
DROP INDEX marks_by;
CREATE INDEX ties_whom ON ties(to_id, kind, at);
DROP INDEX ties_to;
CREATE INDEX ties_whose ON ties(by_id);
