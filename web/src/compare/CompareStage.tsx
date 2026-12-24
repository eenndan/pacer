// The videos (WEB-212): the studio's store in the player's words. The player is WEB-206's; a lap without a video has the map in its place.
import { stretchLevel } from './say'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { carry } from '../analyses/compose'
import type { LapPost } from '../social/contracts'
import { FPS } from '../social/clipSync'
import { warped } from '../social/maths'
import { useMedia } from '../social/ui'
import { usePoster } from '../world/WorldPoster'
import { saw, useHands } from '../talk/live'
import ComparePlayer, { type Mark, type PlayerSide, type Stop } from './ComparePlayer'
import { QuickMap } from './QuickMap'
import { attachOf, post } from './Tray'
import { type Slot, type Studio, useStudio } from './store'
import { sampleLap } from '../cards/duoFilm'
import { U, kmh } from '../app/format'
import { type CompareClip, type CornerCard, type Span, LEVEL_S, partLevel } from './types'

export const nameOf = (p: LapPost): string => (p.mine ? 'You' : p.author.name)
/** Its name among the laps on the table: two of one's own are told apart, a lap of a recording by its number (WEB-233). */
export const nameIn = (slots: readonly Slot[], x: Slot, focus?: Slot): string => (x.local && slots.some((o) => o !== x && o.post.mine) ? x.post.caption
  : x.post.mine && focus && x !== focus && focus.post.mine ? 'Your other lap' : nameOf(x.post))

const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), hour = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
/** What two laps are called on a picture that leaves here (WEB-266), where "You" and "Your other lap" tell nobody which is which: by the driver, and
 *  of one driver by the lap's number, else by the day, else by the hour. */
export function namesOf(slots: readonly [Slot, Slot]): [string, string] {
  const [a, b] = slots, of = (f: (x: Slot) => string): [string, string] | null => { const p = f(a), q = f(b); return p !== q ? [p, q] : null }
  if (!(a.post.mine && b.post.mine) && a.post.author.id !== b.post.author.id) return [a, b].map((x) => (x.local ? nameIn(slots, x, b) : x.post.author.name)) as [string, string]
  const num = (x: Slot) => (x.local ? x.post.caption : day(x.post.createdAt)), when = (x: Slot) => day(x.post.createdAt)
  return of(num) ?? of((x) => `${num(x)}${x.local ? `, ${when(x)}` : ''}`) ?? of((x) => `${when(x)}, ${hour(x.post.createdAt)}`) ?? [`${when(a)}, 1`, `${when(b)}, 2`]
}

export function useSide(st: Studio, i: number): (PlayerSide & { film: boolean }) | null {
  const slot = useStudio(st, (s) => s.slots[i]) ?? null, name = useStudio(st, (s) => (s.slots[i] ? nameIn(s.slots, s.slots[i]!, s.slots[s.focus]) : '')), answer = useStudio(st, (s) => s.answer), first = useStudio(st, (s) => s.slots[0]) ?? null
  const post = slot?.post ?? first?.post, { media } = useMedia(post ?? (EMPTY as LapPost)), v = slot ? media?.video : null
  const drawn = usePoster(slot?.post, '16:9'), poster = media?.posterUrl ?? drawn, coming = !!slot && awaits(slot.post) && media?.state !== 'failed'
  const lap = slot ? st.laps[i] : undefined, warp = answer?.laps[i]?.warp
  const clip = useMemo((): CompareClip | null => (v && slot ? { id: slot.key, name, url: v.url, next: v.next, poster: poster ?? undefined, width: v.width, height: v.height, fps: v.fps ?? FPS, t: warp ? warped(v.t, warp) : v.t } : null), [v?.url, warp, poster, name])
  return useMemo(() => (slot && lap ? { name, clip, t: lap.t, speed: lap.speed, film: !!clip || coming, ...(clip || !coming ? {} : { empty: <div class="cs-wait">{poster ? <img src={poster} alt="" decoding="async" /> : null}<span>Preparing the video</span></div> }) } : null), [slot?.post, clip, lap, coming, poster, name])
}
/** It has a film, or will have one in a moment. */
export const awaits = (p: LapPost): boolean => !!p.media && p.media.state !== 'failed'
const EMPTY = { id: '' }

const phone = matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)')
export function CompareStage(props: { st: Studio }) {
  const { st } = props, pair = useStudio(st, (s) => s.pair), answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), chosen = useStudio(st, (s) => s.part)
  const [stretch, lock, rate, loop] = [useStudio(st, (s) => s.stretch), useStudio(st, (s) => s.sync), useStudio(st, (s) => s.rate), useStudio(st, (s) => s.loop)]
  const view = useStudio(st, (s) => s.view) ?? (phone.matches ? 'pip' : undefined)
  const a = useSide(st, pair[0]), b = useSide(st, pair[1]), alone = pair[0] === pair[1], talk = useHands()
  const marks = useMemo((): Mark[] => answer?.corners.map((c) => { const [from, to] = st.stretchOf(c.part); return { name: `C${c.n}`, at: c.apex, from, to, stops: stopsOf(c, pair, answer.laps[0]!.lap.lengthM) } }) ?? [], [answer, pair])
  // After the player's own effect, which goes to the start of a new stretch: back to where the cursor was, if a hand only zoomed.
  const was = useRef<Span>(stretch)
  useEffect(() => {
    const e = st.engine, moved = was.current !== stretch, play = st.start
    was.current = stretch
    st.start = false
    if (!e || (!moved && !play)) return
    st.moveTo(e.place)
    if (play && !e.playing) e.toggle()
  }, [stretch, lock])
  const onWindow = (w: Span) => {
    const c = answer?.corners.find((x) => { const s = st.stretchOf(x.part); return s[0] === w[0] && s[1] === w[1] })
    if (c) st.select(c.part)
    else st.whole()
  }
  const track = useStudio(st, (s) => (s.slots.find((x) => !x.local) ?? s.slots[0])?.post.track.name ?? ''), slots = useStudio(st, (s) => s.slots)
  const picture = useMemo(() => ({ track, sample: pair.map((i) => !!slots[i] && sampleLap(slots[i]!)) as [boolean, boolean] }), [track, pair, slots])
  // All the laps on the stage, where there are more than the two.
  const others = slots.map((_, i) => i).filter((i) => !pair.includes(i) && slots[i]!.tele), [all, showAll] = useState(false), [grid, load] = useState<typeof import('./Grid') | null>(null), many = !talk && !alone && others.length > 0 && !!b?.film
  const turn = () => { showAll(!all); st.set({ sync: 'place', race: false }); if (!grid) import('./Grid').then((m) => load(m), console.error) }
  if (!a) return null
  const part = answer && chosen !== null ? answer.parts[chosen] ?? null : null
  // Where there is no video the map stands, once.
  const map = <QuickMap st={st} stage />
  const sideA = a.film || a.empty ? a : { ...a, empty: map }, sideB = !b || alone ? null : b.film || b.empty || !a.film ? b : { ...b, empty: map }
  return (
    <div class="cs-stage" data-a={pair[0]} data-b={pair[1]} data-film={a.film || b?.film ? 1 : 0}>
      <ComparePlayer numbers={[pair[0] + 1, pair[1] + 1]} a={sideA} b={sideB} sync={st.sync} at={st.at}
        more={many ? { laps: others.length + 2, turn, panes: all && grid ? <grid.Panes st={st} slots={others} level={bothMine(st) ? 0 : LEVEL_S} /> : null } : undefined} onPlace={(f) => st.moveTo(f)} onPlaying={(playing) => { st.set({ playing }); if (!playing) st.hoverAt(null) }}
        window={stretch} onWindow={onWindow} marks={marks} lock={lock} onLock={(sync) => st.set({ sync, race: false })} rate={rate} onRate={(r) => st.set({ rate: r })} loop={loop} onLoop={(on) => st.set({ loop: on })}
        view={view} onView={(v) => st.set({ view: v })} focus={focus ? 1 : 0} level={bothMine(st) ? 0 : undefined} levelHere={!answer ? undefined : part ? partLevel(part, pair[0], pair[1]) : stretchLevel(answer, stretch, pair[0], pair[1])}
        part={part && { name: part.name, d: (part.ms[pair[1]]! - part.ms[pair[0]]!) / 1000 }} hotkeys picture={picture} sameCamera={bothMine(st)} onLook={saw} onDrawing={talk?.drawing} show={talk?.show ?? undefined} onSave={talk ? talk.drew : answer && attachOf(st)?.kind === 'compare' ? (drawing, text) => { carry({ drawing, text }); post(st) } : undefined} />
    </div>
  )
}
/** Where a corner is worth a still of both, and what its card says of each lap there. Both are shown at one place: where the first of the two brakes. */
export function stopsOf(c: CornerCard, [a, b]: readonly [number, number], lengthM: number): Stop[] {
  const [x, y] = [c.laps[a], c.laps[b]], brakes = [x, y].flatMap((l) => (l && l.brakeM !== null ? [l.brakeM] : [])), both = (say: (l: NonNullable<typeof x>) => string): [string, string] => [x ? say(x) : '', y ? say(y) : '']
  return [
    ...(brakes.length ? [{ name: 'Brake', at: Math.max(0, c.apex - Math.max(...brakes) / lengthM), says: both((l) => (l.brakeM === null ? 'Does not brake here' : `Brakes ~${Math.round(l.brakeM * U.m)} ${U.dist} before apex`)) }] : []),
    { name: 'Apex', at: c.apex, says: both((l) => `Slowest: ${kmh(l.min)} ${U.speed}`) },
    { name: 'Exit', at: c.exit, says: both((l) => `Exit at ${kmh(l.exit)} ${U.speed}`) },
  ]
}
/** Two laps of one recording differ by what they differ by; between people 0.07 s says nothing. */
const bothMine = (st: Studio): boolean => { const k = st.s.pair.map((i) => st.s.slots[i]?.key ?? ''); return k.every((x) => x.startsWith('open-')) }
