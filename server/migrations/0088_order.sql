-- Lists in the order they are asked for, and names without a second look (SRV-99; docs/research/many-drivers.md). Collections, the newest first: every one there is was read for the two dozen that are listed.
CREATE INDEX collections_new ON collections(at DESC, id DESC);
-- A name is found by any of its words and shown by the whole of it (src/finds.ts): with `whole` in here that is one row for each that was found, where every word of it was read, and the table for each of those.
DROP INDEX finds_of;
CREATE INDEX finds_of ON finds(kind, id, whole);
-- Everybody by name, where nothing is looked for yet, without the words in between.
CREATE INDEX finds_named ON finds(kind, text, id) WHERE whole = 1;
