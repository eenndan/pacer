// Group dropped files into recordings, by the rules of studio/chapters.py
// (`group_into_recordings` + `order_chapters`): a GoPro chaptered name `G[XHLP]<CC><NNNN>.MP4`
// belongs to the recording keyed by (prefix, NNNN) — a browser drop has no directory, so the
// folder part of the desktop's key is the drop itself — ordered ascending by chapter CC and
// de-duplicated; any other name is its own single-chapter recording. Unlike the desktop (first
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
    const key = info ? `${info.prefix}${String(info.recording).padStart(4, '0')}`
      : `single:${f.name}:${f.file.size}:${lastModified(f)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, g = []);
    if (!g.some(c => c.name === f.name && c.file.size === f.file.size)) g.push(f);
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
