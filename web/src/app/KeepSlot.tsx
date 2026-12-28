// SRV-100: the place of "Keep it" (KeepFilm.tsx, a chunk of its own): where this browser keeps no link to the film.
import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { ChapterFile } from '../contracts'
import { canWriteFiles } from '../social/clipStore'

export function KeepSlot({ files }: { files: ChapterFile[] }) {
  const may = files.length > 0 && !files.some((f) => f.handle || f.of) && canWriteFiles(), [K, set] = useState<ComponentType<{ files: ChapterFile[] }> | null>(null)
  useEffect(() => { if (may) void import('./KeepFilm').then((m) => set(() => m.default)).catch(() => {}) }, [may])
  return may && K ? <K files={files} /> : null
}
