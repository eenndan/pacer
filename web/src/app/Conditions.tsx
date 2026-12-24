// WEB-209: the open recording's session record as a chip beside the track's name (WEB-172's line at the foot of the laps says the same):
// what is written, or the way to write it.

import { useEffect, useState } from 'preact/hooks'
import { summaryLine, type Diary } from '../analysis/diary'
import type { Session } from '../contracts'
import { getAll } from '../store/db'
import { homeOf, refsOf, type SessionRecord } from '../store/sessions'
import { Icon } from './icons'
import { store } from './store'

const find = async (s: Session): Promise<SessionRecord | undefined> => homeOf(await getAll<SessionRecord>('sessions'), s.key, refsOf(store.get().files))

export default function Conditions({ session: s }: { session: Session }) {
  const [diary, set] = useState<Diary | undefined>(undefined)
  useEffect(() => {
    let live = true
    const look = () => void find(s).then((r) => { if (live) set(r?.diary) }, () => {})
    look()
    for (const e of ['pacer-diary', 'pacer-marks']) addEventListener(e, look)
    return () => { live = false; for (const e of ['pacer-diary', 'pacer-marks']) removeEventListener(e, look) }
  }, [s])
  const open = async (b: HTMLElement) => {
    try {
      const form = import('./diaryDialog')
      let r = await find(s)
      // a recording just opened has its record a moment later (DiaryLine.tsx)
      for (let k = 0; !r && k < 50 && store.get().session === s; k++) { await new Promise((ok) => setTimeout(ok, 200)); r = await find(s) }
      if (store.get().session !== s) return
      if (!r) return store.set({ error: 'This recording is not kept in this browser: there is nowhere to write its conditions.' })
      await (await form).editDiary(b, r.id)
    } catch (e) { console.error(e); store.set({ error: "That didn't open — try again." }) }
  }
  const said = summaryLine(diary)
  return (
    <button type="button" class="chip" title={said ? `${said}\n\nPrivate: kept in this browser only.` : 'Write down the weather, the tyres and a note. Private: kept in this browser only.'}
      onClick={(e) => void open(e.currentTarget)}><Icon n="weather" /><span>{said || 'Add conditions'}</span></button>
  )
}
