-- From when somebody who was added to a group reads it (SRV-101): what was said there before is not theirs. 0: from its beginning, as all who were in it from the start.
ALTER TABLE thread_people ADD COLUMN from_at INTEGER NOT NULL DEFAULT 0;
