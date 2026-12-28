// SRV-100: the place of "Keep the film in Pacer" (KeepFilm.tsx, a chunk of its own): where this browser keeps no link to the film.
import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { ChapterFile } from '../contracts'
import { mayKeep } from '../store/ownFilm'

export function KeepSlot({ files }: { files: ChapterFile[] }) {
  const may = mayKeep(files), [K, set] = useState<ComponentType<{ files: ChapterFile[] }> | null>(null)
  useEffect(() => { if (may) void import('./KeepFilm').then((m) => set(() => m.default)).catch(() => {}) }, [may])
  return may && K ? <K files={files} /> : null
}
