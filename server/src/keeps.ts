// Which of the page's own records are kept here for a person (domains/circle.ts, web/online/store.ts). Plain data and no import: the page has it too.
/** Collections that have a table: what stands in them is asked for by its own questions, never kept as a record. */
const TABLES = new Set(['analyses', 'analysis-likes', 'analysis-talk', 'sets', 'set-items', 'duels', 'duel-talk', 'threads', 'messages', 'thread-marks', 'place-reactions', 'comment-more', 'reactions', 'guesses', 'review-asks', 'reviews', 'review-marks', 'stories', 'votes', 'highlights', 'days', 'day-asks', 'day-laps', 'day-words', 'club-days', 'club-corners', 'club-notes', 'club-covers'])
/** A name that begins with `~` is one browser's own note, and stays there. */
export const isKept = (name: string): boolean => /^[a-z][a-z0-9-]{0,39}$/.test(name) && !TABLES.has(name)
/** Bytes of one record; of all a person's; how many records; how many go in one question, and their bytes. */
export const RECORD_MOST = 256 * 1024, PERSON_MOST = 5 * 1024 * 1024, RECORDS_MOST = 5000, BATCH = 50, BATCH_BYTES = 900_000
/** As it goes over the wire; `v` null: taken away. */
export interface KeptRecord { c: string; id: string; v: unknown; at: number }
