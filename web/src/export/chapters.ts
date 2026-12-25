import type { ChapterFile, Session } from '../contracts'
import type { ExportChapter } from './protocol'

/** The files a stretch of the recording is in, each with its place on the chained media clock. */
export function chaptersOf(session: Session, files: ChapterFile[], from: number, to: number): ExportChapter[] {
  if (session.raw.logger) return []   // WEB-285: its file is a table, not a film
  const { chapterMediaStartS: starts, chapterDurationS: durs } = session.raw
  return files.map((f, i) => ({ file: f.file, mediaStartS: starts[i] ?? 0, durationS: durs[i] ?? Infinity }))
    .filter((c) => c.mediaStartS + c.durationS > from && c.mediaStartS < to)
}
