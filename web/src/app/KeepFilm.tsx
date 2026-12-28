// SRV-100: "Keep the film here": where a browser keeps no link to a file, the film would have to be chosen again on every visit. Over the picture, until it is done; a chunk of its own.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile } from '../contracts'
import { size } from '../export/estimate'
import { toast } from '../kit/toast'
import { keepFilm, ownFilm } from '../store/ownFilm'

const KEPT = 'pacer-film-kept'
export default function KeepFilm({ files }: { files: ChapterFile[] }) {
  const [at, set] = useState<number | 'no' | 'can'>('no'), stop = useRef<AbortController | null>(null)
  useEffect(() => {
    let on = true
    set('no')
    const look = (): void => void ownFilm(files.map((f) => ({ name: f.name, size: f.file.size, lastModified: f.file.lastModified }))).then((x) => { if (on && !stop.current) set(x ? 'no' : 'can') }, () => {})
    look()
    addEventListener(KEPT, look)   // it is offered over the first page and over the player under it
    return () => { on = false; removeEventListener(KEPT, look); stop.current?.abort() }
  }, [files])
  if (at === 'no') return null
  const go = async (): Promise<void> => {
    const c = stop.current = new AbortController()
    set(0)
    try {
      await keepFilm(files, (p) => set(p), c.signal)
      set('no')
      dispatchEvent(new Event(KEPT))
      toast('The film is kept here: this recording opens with it from now on. Settings, Storage takes it out again', { ms: 8000 })
    } catch (e) {
      set('can')
      if (c.signal.aborted) return
      console.warn('[film] not kept:', e)
      toast((e as DOMException)?.name === 'QuotaExceededError' ? 'This browser has no room for the film' : "The film wasn't kept. Try again", { bad: true })
    } finally { stop.current = null }
  }
  return typeof at === 'number' ? <button type="button" class="film-chip" onClick={() => stop.current?.abort()}><span role="status">Keeping the film… {Math.floor(at * 100)}%</span> · Stop</button>
    : <button type="button" class="film-chip" onClick={() => void go()} title="This browser keeps no link to the file: next time you would have to choose it again">Keep the film in Pacer · {size(files.reduce((n, f) => n + f.file.size, 0))}</button>
}
