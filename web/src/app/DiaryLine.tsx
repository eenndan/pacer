// WEB-172: the open recording's session record, one line at the foot of its lap table: what it says, and the way to write it. Lazy (LapPlus.tsx).

import { useEffect, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { summaryLine, type Diary } from '../analysis/diary'
import { getAll } from '../store/db'
import { homeOf, refsOf, type SessionRecord } from '../store/sessions'
import { store } from './store'

const find = async (s: Session): Promise<SessionRecord | undefined> => homeOf(await getAll<SessionRecord>('sessions'), s.key, refsOf(store.get().files))

export default function DiaryLine({ session: s }: { session: Session }) {
  const [diary, set] = useState<Diary | undefined>(undefined), [line, say] = useState('')
  useEffect(() => {
    let live = true
    const look = () => void find(s).then((r) => { if (live) set(r?.diary) }, () => {})
    look()
    addEventListener('pacer-diary', look)
    addEventListener('pacer-marks', look)   // a backup was restored
    return () => { live = false; removeEventListener('pacer-diary', look); removeEventListener('pacer-marks', look) }
  }, [s])
  const open = async (b: HTMLElement) => {
    say('')
    try {
      const form = import('./diaryDialog')
      form.catch(() => {})
      // WEB-184: a recording just opened has its record a moment later (as myMarks.ts's `recorded`)
      let r = await find(s)
      for (let k = 0; !r && k < 50 && store.get().session === s; k++) { say('One moment: this recording is still being kept…'); await new Promise((ok) => setTimeout(ok, 200)); r = await find(s) }
      if (store.get().session !== s) return
      say('')
      const m = await form
      if (!r) return say('This recording is not kept in this browser: there is nowhere to write it.')
      await m.editDiary(b, r.id)
    } catch (e) { console.error(e); say("That didn't open — try again.") }
  }
  const said = [summaryLine(diary), diary?.notes?.replace(/\s+/g, ' ')].filter(Boolean).join('  ·  ')
  return (
    <div class="lap-out diary">
      <button type="button" title={said ? `${said}\n\nPrivate: kept in this browser only.` : 'Write down the conditions, the tyres and a note. Private: kept in this browser only.'} onClick={(e) => void open(e.currentTarget)}>
        <span><b>{said ? 'Session record' : 'Add conditions'}</b> {said}</span>
      </button>
      {line ? <p role="alert">{line}</p> : null}
    </div>
  )
}
