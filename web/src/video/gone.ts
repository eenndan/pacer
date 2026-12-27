/** What a reader of films says of a file that is there no more, or no more for this reader: nothing is gained by asking again. Anything else (a line that broke, a server that was busy) may pass. */
export const isGone = (error: unknown): boolean => /: (403|404|410)\b/.test(error instanceof Error ? error.message : String(error))
