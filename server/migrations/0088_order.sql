-- Lists in the order they are asked for, and names without a second look (SRV-99; docs/research/many-drivers.md). Collections, the newest first: every one there is was read for the two dozen that are listed.
CREATE INDEX collections_new ON collections(at DESC, id DESC);
