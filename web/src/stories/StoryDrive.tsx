// Two laps in a story (WEB-290): both driven through the corner where most of the time changes hands, at real speed, the camera with them.
// Until that is worked out, and where it cannot be, they go round the whole track.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { RaceArt } from '../community/cards/RaceArt'
import { type Facts, factsOf } from '../community/facts'
import { DriveMap, type Join } from '../compare/DriveMap'
import type { Span } from '../compare/types'
import { reducedMotion } from '../kit/theme'
import type { LapPost } from '../social/contracts'
import { atFraction, fractionAt } from '../social/maths'

const BEFORE_S = 2.2, AFTER_S = 1.8, REST_S = 0.8
const spanOf = (f: Facts): Span | null => {
  const c = [...f.compared.rows].sort((p, q) => Math.abs(q.dMs) - Math.abs(p.dMs))[0], { t } = f.laps[0]!.lap
  return c ? [fractionAt(t, atFraction(t, c.enter) - BEFORE_S), fractionAt(t, atFraction(t, c.exit) + AFTER_S)] : null
}
export function StoryDrive(props: { a: LapPost; b: LapPost; turn: number; paused: boolean; /** The story: its author may have had them by their films (SRV-62). */ from: string }) {
  const { a, b } = props, [facts, set] = useState<Facts | null>(null), span = useMemo(() => facts && spanOf(facts), [facts]), stop = useRef(props.paused)
  stop.current = props.paused
  useEffect(() => { let on = true; factsOf(a, b, props.from).then((f) => { if (on) set(f) }, () => {}); return () => { on = false } }, [a.id, b.id, props.from])
  const join = useMemo((): Join => (move) => {
    if (!span) return () => {}
    const { t } = facts!.laps[0]!.lap, from = atFraction(t, span[0]), long = atFraction(t, span[1]) - from
    if (reducedMotion()) { move(span[1]); return () => {} }
    let raf = 0, at = 0, was = 0
    const step = (ms: number) => { if (!stop.current && was) at = (at + Math.min(0.1, (ms - was) / 1000)) % (long + REST_S); was = ms; move(fractionAt(t, from + Math.min(long, at))); raf = requestAnimationFrame(step) }
    move(span[0])
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [span])
  if (!facts || !span) return <RaceArt a={a.trace} b={b.trace} turn={props.turn} foot={0.36} label="Both laps, started together" paused={props.paused} />
  return <div class="st-drive"><DriveMap laps={facts.laps.map((l) => l.lap)} parts={facts.parts} join={join} near={1.7} label="Both laps through the corner where most of the time changes hands" /></div>
}
