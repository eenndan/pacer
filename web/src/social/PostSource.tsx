// "Create" (WEB-218): what can be made, and where a lap to post comes from when no recording is open.

import { useEffect, useState } from 'preact/hooks'
import { store } from '../app/store'
import { Icon } from '../kit/Icon'
import { openSheet, SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { loadCached } from '../store/sessions'
import { Poster } from './LibraryCard'
import { type Kept, drivenAt, filesOf, kept, look } from './libraryWork'
import { reacquire } from '../store/recent'
import { demoHere, fromDemo, fromFile, shareALap } from './shareFirst'
import './create.css'

/** `Post a lap` of a recording kept here: its laps from the store, its video too where the browser may read it without asking. */
export async function postKept(k: Kept, lapN?: number): Promise<void> {
  try {
    const [m, had] = await Promise.all([import('./ShareSheet'), loadCached(k.rec.id)])
    if (!had) return void toast('Its laps are no longer kept here: open the recording once', { bad: true })
    const files = (await filesOf(k.rec)) === 'here' ? await reacquire(k.rec).catch(() => []) : []
    m.openComposer({ session: had.session, files, rec: k.rec, lapN })
  } catch (e) {
    console.error(e)
    toast("That recording didn't open. Try again", { bad: true })
  }
}

function Source({ close }: { close: () => void }) {
  const [all, set] = useState<Kept[]>([])
  useEffect(() => { void kept().then(async (l) => { const some = l.filter((k) => k.rec.cached && k.rec.fastestN !== null).sort((a, b) => drivenAt(b.rec) - drivenAt(a.rec)).slice(0, 12); for (const k of some) await look(k.rec); set(some) }).catch(() => {}) }, [])
  // The picker wants the press itself: before the sheet is gone.
  return (
    <div class="make">
      {all.length ? <div class="make-row">{all.map((k) => <button key={k.rec.id} type="button" class="lib-poster" onClick={() => { close(); void postKept(k) }}><Poster rec={k.rec} /></button>)}</div> : null}
      <SheetRow icon={<Icon name="video-camera" size={22} />} title="Choose a video" line="GoPro .mp4" onClick={() => { fromFile(); close() }} />
      {demoHere() ? <SheetRow icon={<Icon name="flag-checkered" size={22} />} title="Try with the demo" line="A made-up session" onClick={() => { close(); fromDemo() }} /> : null}
    </div>
  )
}
export const openSource = (): Promise<void> => openSheet({ title: 'Post a lap' }, (close) => <Source close={close} />)

/** The four things to make. */
export function openCreate(): Promise<void> {
  return openSheet({ title: 'Create' }, (close) => {
    const open = !!store.get().session
    return (
      <div class="make">
        <SheetRow icon={<Icon name="video-camera" size={22} />} title="Add video" line={open ? 'Opens in place of the one that is open' : 'GoPro .mp4'} onClick={() => { close(); if (!open) location.hash = '#/analyse'; const b = document.querySelector<HTMLElement>('#drop #choose'); if (b) b.click(); else fromFile() }} />
        <SheetRow icon={<Icon name="plus-square" size={22} />} title="Post a lap" onClick={() => { close(); setTimeout(shareALap, 200) }} />
        <SheetRow icon={<Icon name="square-split-horizontal" size={22} />} title="Post a comparison" href="#/compare" />
        <SheetRow icon={<Icon name="file-arrow-up" size={22} />} title="Open lap file" line=".pacerlap" onClick={() => { openLapFile(); close() }} />
      </div>
    )
  })
}
function openLapFile(): void {
  const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: '.pacerlap' })
  i.onchange = () => { if (i.files?.length) void import('./openFile').then((m) => m.openLaps([...i.files!])) }
  i.click()
}
