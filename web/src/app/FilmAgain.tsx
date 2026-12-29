// SRV-100: the way to the film of a recording that was opened from what is kept of it, for its files are out of reach: a phone's browser hands a file over and keeps no
// link to it. Its laps are there already; the film joins them as soon as its file is chosen, and nothing is read anew.

import { focusBack } from '../kit/back'
import { useRef } from 'preact/hooks'
import { filmAway, setAway } from '../analysis/beside'
import type { ChapterFile, Session } from '../contracts'
import { toast } from '../kit/toast'
import { canWriteFiles } from '../social/clipStore'
import { refsOf, wholeOf } from '../store/sessions'
import { asRead } from '../store/recent'
import { keepFound, reboot } from './boot'
import { store } from './store'

/** Of what was chosen, the recording's own files in its order; null: one of them is not among it. By size: a phone may give its films other names. */
export function ownOf(want: readonly { name: string; size: number }[], got: readonly ChapterFile[]): ChapterFile[] | null {
  const left = [...got], out: ChapterFile[] = []
  for (const w of want) {
    const same = left.filter((f) => f.file.size === w.size), f = same.find((x) => x.name === w.name) ?? same[0]
    if (!f) return null
    left.splice(left.indexOf(f), 1)
    out.push(f)
  }
  return out
}

/** The bytes are the same, and it is known by its name and date: those of when it was read first. */
const as = (f: ChapterFile, name: string, lastModified: number): ChapterFile =>
  f.name === name && f.file.lastModified === lastModified ? f : { ...f, ...asRead(f.file, { name, lastModified }), ...(f.handle ? { fileDate: f.file.lastModified } : {}) }

export function FilmAgain({ session: s }: { session: Session }) {
  const input = useRef<HTMLInputElement>(null), refs = refsOf([]), film = s.raw.logger ? refs.slice(1) : refs
  if (!film[0]) return null
  const names = film.length > 1 ? `its ${film.length} files` : film[0].name
  const take = (got: ChapterFile[]): void => {
    if (!got.length || store.get().session !== s || !filmAway(s)) return
    const own = ownOf(film, got), log = s.raw.logger ? wholeOf([])[0] : undefined   // the log is not read again: its laps are here
    if (!own) return void toast(`Not the film of these laps: that is ${film.map((f) => f.name).join(', ')}`, { bad: true, ms: 10_000, action: { label: 'Open what I chose', run: () => void reboot(got, {}) } })
    setAway(s, false)
    store.set({ files: own.map((f, k) => ({ ...as(f, film[k]!.name, film[k]!.lastModified), ...(log ? { of: log } : {}) })) })
    keepFound(s)
    const { files } = store.get()
    if (!files.some((f) => f.handle || f.of) && canWriteFiles()) void import('./KeepFilm').then((m) => m.keepAgain(files)).catch((e) => console.warn('[film] not kept:', e))
    // The button that was pressed is gone: on to what it brought.
    setTimeout(() => focusBack(document.querySelector('.slot-video .player-btn')), 300)
  }
  const pick = async (): Promise<void> => {
    if (!window.showOpenFilePicker) return input.current!.click()
    try {
      const all = await window.showOpenFilePicker({ multiple: true })
      take(await Promise.all(all.map(async (handle) => ({ handle, name: handle.name, file: await handle.getFile() }))))
    } catch (e) { if ((e as DOMException)?.name !== 'AbortError') input.current?.click() }
  }
  return (
    <>
      <button type="button" class="film-chip" onClick={() => void pick()} title={film.map((f) => f.name).join(', ')}>To see the film, choose {names}</button>
      <input ref={input} type="file" multiple hidden accept="video/*,.mp4,.MP4,.mov,.MOV" onChange={(e) => { const i = e.currentTarget, got = [...i.files ?? []].map((file) => ({ file, name: file.name })); i.value = ''; take(got) }} />
    </>
  )
}
