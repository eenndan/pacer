// Group dropped files into recordings, by the rules of studio/chapters.py
// (`group_into_recordings` + `order_chapters`): a GoPro chaptered name `G[XHLP]<CC><NNNN>.MP4`
// belongs to the recording keyed by (folder, prefix, NNNN) — the folder when the pick or drop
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
  for (const f of files) {
    const info = parseGoProName(f.name);
    // The same file dropped twice (name + size + mtime) is one entry, as the desktop's abspath dedupe.
    const id = info ? `${info.prefix}${String(info.recording).padStart(4, '0')}`
      : `single:${f.name}:${f.file.size}:${lastModified(f)}`;
    // Two cards' GX010070 are two recordings when the folders say so (WEB-41); the key keeps its
    // old form without one, so a stored Recent key does not move.
    const key = f.dir ? `${f.dir}/${id}` : id;
    let g = groups.get(key);
    if (!g) groups.set(key, g = []);
    const same = g.findIndex(c => c.name.toUpperCase() === f.name.toUpperCase());
    if (same < 0) g.push(f);
    else if (f.file.size > g[same].file.size) g[same] = f;
  }
  const recs: { rec: Recording; newest: number; order: number }[] = [];
  let order = 0;
  for (const [key, chapters] of groups) {
    // stable sort ascending by chapter index; non-GoPro names sort to the front (index 0)
    chapters.sort((a, b) => (parseGoProName(a.name)?.chapter ?? 0) - (parseGoProName(b.name)?.chapter ?? 0));
    recs.push({ rec: { key, chapters }, newest: Math.max(...chapters.map(lastModified)), order: order++ });
  }
  recs.sort((a, b) => b.newest - a.newest || a.order - b.order);
  return recs.map(r => r.rec);
}

/** studio/chapters.py `gap_joins`: where the chained chapters jump across chapters that are not
 *  among them — [{ k, names }] with k the index of the chapter AFTER the jump and names the
 *  missing chapters' file names, as the camera would have written them. [] for consecutive
 *  chapters, a lone file, a recording missing only its FIRST chapters (nothing is chained across
 *  that) and non-GoPro names. Legacy GOPRnnnn/GPccnnnn naming is not parsed here (GOPRO_RE), so it
 *  never reports a gap. */
export function gapJoins(names: string[]): { k: number; names: string[] }[] {
  const out: { k: number; names: string[] }[] = [];
  const nums = names.map(parseGoProName);
  for (let k = 1; k < nums.length; k++) {
    const a = nums[k - 1], b = nums[k];
    if (!a || !b || a.prefix !== b.prefix || a.recording !== b.recording || b.chapter - a.chapter <= 1) continue;
    const base = names[k].slice(names[k].lastIndexOf('/') + 1);
    const ext = base.slice(base.lastIndexOf('.'));
    const miss: string[] = [];
    for (let n = a.chapter + 1; n < b.chapter; n++)
      miss.push(`${a.prefix}${String(n).padStart(2, '0')}${String(a.recording).padStart(4, '0')}${ext}`);
    out.push({ k, names: miss });
  }
  return out;
}
