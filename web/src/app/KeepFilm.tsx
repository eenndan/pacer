// SRV-100: "Keep it": where a browser keeps no link to a file, the film would have to be chosen again on every visit. Over the picture, on the first page and in the
// player; the copying itself is ownFilm.ts's and goes on when either closes.
import { useEffect, useState } from 'preact/hooks'
import type { ChapterFile } from '../contracts'
import { size } from '../export/estimate'
import { toast } from '../kit/toast'
import { Busy, canKeep, copying, keepFilm, onCopying, stopCopying } from '../store/ownFilm'

export default function KeepFilm({ files }: { files: ChapterFile[] }) {
  const [can, set] = useState(false), [, draw] = useState(0)
  useEffect(() => {
    let on = true, was = false
    // Once it is copied it is not offered again while that is being looked up.
    const look = (): void => { draw((n) => n + 1); if (was) set(false); was = !!copying(); if (!was) void canKeep(files).then((x) => { if (on) set(x) }, () => {}) }, off = onCopying(look)
    set(false)
    look()
    addEventListener('pacer-kept', look)   // it is in the library a moment after it is on the page
    return () => { on = false; off(); removeEventListener('pacer-kept', look) }
  }, [files])
  const at = copying(), mine = at?.files === files
  if (at ? !mine : !can) return null
  const go = async (): Promise<void> => {
    try {
      if (await keepFilm(files)) toast(`The film is kept in Pacer: this recording opens with it from now on${(await navigator.storage.persisted?.().catch(() => false)) ? '' : ', unless a full browser clears it'}. Settings, Storage takes it out`, { ms: 8000 })
    } catch (e) {
      console.warn('[film] not kept:', e)
      toast(e instanceof Busy ? 'Another tab is keeping a film. Try again after it' : (e as DOMException)?.name === 'QuotaExceededError' ? 'This browser has no room for the film' : "The film wasn't kept. Try again", { bad: true })
    }
  }
  return at ? <button type="button" class="film-chip" onClick={stopCopying}>Keeping the film… {Math.round(at.part * 100)}% · Stop</button>
    : <button type="button" class="film-chip offer" onClick={() => void go()} title="This browser keeps no link to the file: next time you would have to choose it again"><u>Keep the film here</u>, or choose its file again next time · {size(files.reduce((n, f) => n + f.file.size, 0))}</button>
}
