// The quickest four in one film (SRV-46): Compare's own stage, all of them at once, at the same place of the track. A chunk of its own, fetched when it is played.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { CompareStage } from '../compare/CompareStage'
import '../compare/Compare.css'
import { Studio, useStudio } from '../compare/store'
import { fromPost, outlineFor, telemetryFor } from '../compare/storeLaps'
import { Skeleton } from '../kit/controls'
import { reducedMotion } from '../kit/theme'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { Failed, lineOf } from '../social/ui'

const phone = matchMedia('(max-width: 767px)')
export default function Film({ laps }: { laps: readonly LapPost[] }) {
  const st = useMemo(() => new Studio(), []), [error, say] = useState<string | null>(null), [turn, again] = useState(0), ready = useStudio(st, (s) => s.slots.length > 0)
  useEffect(() => {
    let live = true
    say(null)
    void (async () => {
      // A list has a lap without its film's address.
      const slots = (await Promise.all(laps.map((p) => api.post(p.id)))).map(fromPost), outline = await outlineFor(slots), whole = await Promise.all(slots.map(async (x) => ({ ...x, tele: await telemetryFor(x) })))
      if (!live) return
      st.set({ outline })
      st.setSlots(whole)
    })().catch((e) => { if (live) say(lineOf(e)) })
    return () => { live = false }
  }, [turn])
  // It was played by a press: it starts as soon as the films are there to start.
  useEffect(() => {
    if (!ready || reducedMotion()) return
    const look = setInterval(() => { if (st.engine) { clearInterval(look); if (!st.engine.playing) st.engine.toggle() } }, 150)
    return () => clearInterval(look)
  }, [ready])
  return error ? <Failed line={error} retry={() => again(turn + 1)} /> : ready ? <div class="cs dy-stage"><CompareStage st={st} all compact={phone.matches ? undefined : 'wide'} /></div> : <Skeleton ratio="16 / 9" radius={18} />
}
