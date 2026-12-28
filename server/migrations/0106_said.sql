-- (SRV-99) What somebody said under a lap, by the lap and by who said it. The count beside a lap leaves out those with whom the reader has a block: it went through all that is said under it, thousands of words under a well-known
-- lap, for each lap of a list and for each reader who ever blocked anybody.
CREATE INDEX comments_whose ON comments(lap_id, author_id);
