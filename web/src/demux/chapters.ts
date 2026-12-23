// Group dropped files into recordings, by the rules of studio/chapters.py
// (`group_into_recordings` + `order_chapters`): a GoPro chaptered name `G[XHLP]<CC><NNNN>.MP4`
// belongs to the recording of (folder, prefix, NNNN) — the folder when the pick or drop
// gave one (ChapterFile.dir), else the drop itself — ordered ascending by chapter CC and
// de-duplicated (one name twice in a recording: the larger file, the other an incomplete copy); any other name is its own single-chapter recording. Unlike the desktop (first
// dropped first), recordings come back newest first, by the newest chapter's lastModified.

import type { ChapterFile, Recording } from '../contracts';

const GOPRO_RE = /^(G[XHLP])(\d{2})(\d{4})\.MP4$/i;

export interface GoProName { prefix: string; chapter: number; recording: number }

export function parseGoProName(name: string): GoProName | null {
  const base = name.slice(name.lastIndexOf('/') + 1);
  const m = GOPRO_RE.exec(base);
  if (!m) return null;
  return { prefix: m[1].toUpperCase(), chapter: +m[2], recording: +m[3] };
}

const lastModified = (c: ChapterFile): number => (c.file as File).lastModified ?? 0;

export function groupRecordings(files: ChapterFile[]): Recording[] {
  const groups = new Map<string, ChapterFile[]>();
  const recs: { rec: Recording; newest: number; order: number }[] = [];
  for (const f of files) {
    const info = parseGoProName(f.name);
    // The same file dropped twice (name + size + mtime) is one entry, as the desktop's abspath dedupe.
    const id = info ? `${info.prefix}${String(info.recording).padStart(4, '0')}`
      : `single:${f.name}:${f.file.size}:${lastModified(f)}`;
    // Two cards' GX010070 are two recordings when the folders say so (WEB-41). The key is without the folder: a kept
    // recording is told apart by its first file's size and date (store/sessions.ts), and is reopened without a folder.
    const at = `${f.dir ?? ''}/${id}`;
    let g = groups.get(at);
    if (!g) { groups.set(at, g = []); recs.push({ rec: { key: id, chapters: g }, newest: 0, order: recs.length }) }
    const same = g.findIndex(c => c.name.toUpperCase() === f.name.toUpperCase());
    if (same < 0) g.push(f);
    else if (f.file.size > g[same].file.size) g[same] = f;
  }
  for (const r of recs) {
    const { chapters } = r.rec;
    // stable sort ascending by chapter index; non-GoPro names sort to the front (index 0)
    chapters.sort((a, b) => (parseGoProName(a.name)?.chapter ?? 0) - (parseGoProName(b.name)?.chapter ?? 0));
    r.newest = Math.max(...chapters.map(lastModified));
  }
  recs.sort((a, b) => b.newest - a.newest || a.order - b.order);
  return recs.map(r => r.rec);
}

const GOPR_RE = /^GOPR(\d{4})\.MP4$/i;
const baseOf = (name: string): string => name.slice(name.lastIndexOf('/') + 1);
const extOf = (name: string): string => { const b = baseOf(name); return b.slice(b.lastIndexOf('.')); };
const pad = (n: number, w: number): string => String(n).padStart(w, '0');

/** studio/chapters.py `_chapter_number`: the recording key (prefix + NNNN) and the chapter number
 *  as the CAMERA counts it, or null. Before HERO6 the first chapter is `GOPRnnnn.MP4` and
 *  `GP01nnnn.MP4` is chapter 2, so the legacy `GP` prefix is renumbered (CC + 1) and GOPRnnnn is
 *  chapter 1 of the `GP` recording nnnn. As on the desktop, only the missing-chapter rules use this:
 *  grouping (`groupRecordings`) keeps a GOPRnnnn as its own single-chapter recording. */
export function chapterNumber(name: string): { key: string; prefix: string; recording: number; n: number } | null {
  const info = parseGoProName(name);
  if (info) {
    const n = info.prefix === 'GP' ? info.chapter + 1 : info.chapter;
    return { key: `${info.prefix}${pad(info.recording, 4)}`, prefix: info.prefix, recording: info.recording, n };
  }
  const m = GOPR_RE.exec(baseOf(name));
  return m ? { key: `GP${m[1]}`, prefix: 'GP', recording: +m[1], n: 1 } : null;
}

/** The camera's file name for chapter `n` (camera numbering) of recording `recording`. */
function cameraName(prefix: string, recording: number, n: number, ext: string): string {
  if (prefix === 'GP') return n === 1 ? `GOPR${pad(recording, 4)}${ext}` : `GP${pad(n - 1, 2)}${pad(recording, 4)}${ext}`;
  return `${prefix}${pad(n, 2)}${pad(recording, 4)}${ext}`;
}

/** studio/chapters.py `gap_joins`: where the chained chapters jump across chapters that are not
 *  among them — [{ k, names }] with k the index of the chapter AFTER the jump and names the
 *  missing chapters' file names, as the camera would have written them. [] for consecutive
 *  chapters, a lone file, a recording missing only its FIRST chapters (nothing is chained across
 *  that) and non-GoPro names. Legacy names count as the camera counts them (`chapterNumber`). */
export function gapJoins(names: string[]): { k: number; names: string[] }[] {
  const out: { k: number; names: string[] }[] = [];
  const nums = names.map(chapterNumber);
  for (let k = 1; k < nums.length; k++) {
    const a = nums[k - 1], b = nums[k];
    if (!a || !b || a.key !== b.key || b.n - a.n <= 1) continue;
    const miss: string[] = [];
    for (let n = a.n + 1; n < b.n; n++) miss.push(cameraName(a.prefix, a.recording, n, extOf(names[k])));
    out.push({ k, names: miss });
  }
  return out;
}

/** studio/chapters.py `missing_chapters`, over a name list instead of a folder listing: the
 *  chapters of `first`'s recording that are NOT among `listed` although a later chapter is, as
 *  [chapter number, the camera's name for it], ascending. [] for a whole recording, a lone chapter
 *  1 and a non-GoPro name; a missing LAST chapter leaves no gap in the names, so none is invented.
 *  `listed` is what the desktop's `os.listdir` would be: here, the names of one drop or folder pick. */
export function missingChapters(first: string, listed: string[]): [number, string][] {
  const info = parseGoProName(first);
  if (!info) return [];
  const legacy = info.prefix === 'GP';
  const gopr = `GOPR${pad(info.recording, 4)}`;
  const present = new Set<number>();
  for (const name of listed) {
    const sib = parseGoProName(name);
    if (sib && sib.prefix === info.prefix && sib.recording === info.recording) present.add(legacy ? sib.chapter + 1 : sib.chapter);
    else if (legacy && baseOf(name).replace(/\.[^.]*$/, '').toUpperCase() === gopr) present.add(1);
  }
  const out: [number, string][] = [];
  const top = Math.max(0, ...present);
  for (let n = 1; n < top; n++) if (!present.has(n)) out.push([n, cameraName(info.prefix, info.recording, n, extOf(first))]);
  return out;
}
