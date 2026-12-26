// Where a lap to post comes from when no recording is open (WEB-218): one kept in the library, a video, the demo.

import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { openSheet, SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { loadCached } from '../store/sessions'
import { Poster } from './LibraryCard'
import { type Kept, drivenAt, filesOf, kept, look } from './libraryWork'
import { bind } from '../analysis/beside'
import { reacquire } from '../store/recent'
import { demoHere, fromDemo, fromFile } from './shareFirst'
import './shareSheet.css'

/** `Post a lap` of a recording kept here: its laps from the store, its video too where the browser may read it without asking. */
export async function postKept(k: Kept, lapN?: number, named = false): Promise<void> {
  try {
    const [m, had] = await Promise.all([import('./ShareSheet'), loadCached(k.rec.id)])
    if (!had) return void toast('Its laps are no longer kept here: open the recording once', { bad: true })
    const files = (await filesOf(k.rec)) === 'here' ? await reacquire(k.rec).then((f) => bind(f, had.session)).catch(() => []) : []
    m.openComposer({ session: had.session, files, rec: k.rec, lapN, named })
  } catch (e) {
    console.error(e)
    toast("That recording didn't open. Try again", { bad: true })
  }
}

/** One lap as Compare has it (store.ts `Slot.key`): of the open recording, or of one kept here. */
export async function postSlot(key: string, from: HTMLElement): Promise<void> {
  const n = Number(key.split(/[-.]/).pop())
  if (key.startsWith('open-')) return (await import('./ShareSheet')).openShareSheet(from, false, n)
  const k = (await kept()).find((x) => key === `rec:${x.token}.${n}`)
  if (k) await postKept(k, n, true)
}

function Source({ close }: { close: () => void }) {
  const [all, set] = useState<Kept[]>([])
  useEffect(() => { void kept().then(async (l) => { const some = l.filter((k) => k.rec.cached && k.rec.fastestN !== null).sort((a, b) => drivenAt(b.rec) - drivenAt(a.rec)).slice(0, 12); for (const k of some) await look(k.rec); set(some) }).catch(() => {}) }, [])
  // The picker wants the press itself: before the sheet is gone.
  return (
    <div class="make">
      {all.length ? <div class="make-row">{all.map((k) => <button key={k.rec.id} type="button" class="lib-poster" onClick={() => { close(); void postKept(k) }}><Poster rec={k.rec} /></button>)}</div> : null}
      <SheetRow icon={<Icon name="video-camera" size={22} />} title="Choose a recording" line="A GoPro’s .mp4, or a logger’s .vbo, .csv or .gpx" onClick={() => { fromFile(); close() }} />
      {demoHere() ? <SheetRow icon={<Icon name="flag-checkered" size={22} />} title="Try with the demo" line="A made-up session" onClick={() => { close(); fromDemo() }} /> : null}
    </div>
  )
}
export const openSource = (): Promise<void> => openSheet({ title: 'Post a lap' }, (close) => <Source close={close} />)

