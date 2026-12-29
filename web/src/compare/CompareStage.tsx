// The videos (WEB-212): the studio's store in the player's words. The player is WEB-206's; a lap without a video has the map in its place.
import { lapLevel, ownLevel } from './level'
import { stretchLevel } from './spread'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { carry } from '../analyses/compose'
import type { LapPost } from '../social/contracts'
import { FPS } from '../social/clipSync'
import { warped } from '../social/maths'
import { useMedia } from '../social/ui'
import { usePoster } from '../world/WorldPoster'
import { pencil, saw, useHands } from '../talk/live'
import ComparePlayer, { type Mark, type PlayerSide } from './ComparePlayer'
import { Later } from '../social/ui'
import { attachOf, post } from './attachOf'
import { type Studio, useStudio } from './store'
import { sampleLap } from './storeLaps'
import { nameIn } from './names'
import { rowOn } from './walk'
import { noBrakeSays } from './say'
import { stopsOf } from './stops'
import { hasOwn, showOwn } from './ownBrake'
import { type CompareClip, type Span, partLevel } from './types'

export function useSide(st: Studio, i: number): (PlayerSide & { film: boolean }) | null {
  const slot = useStudio(st, (s) => s.slots[i]) ?? null, name = useStudio(st, (s) => (s.slots[i] ? nameIn(s.slots, s.slots[i]!, s.slots[s.focus]) : '')), answer = useStudio(st, (s) => s.answer), first = useStudio(st, (s) => s.slots[0]) ?? null
  const post = slot?.post ?? first?.post, { media } = useMedia(post ?? (EMPTY as LapPost)), v = slot ? media?.video : null
  const drawn = usePoster(slot?.post, '16:9'), poster = media?.posterUrl ?? drawn, coming = !!slot && awaits(slot.post) && media?.state !== 'failed'
  const lap = slot ? st.laps[i] : undefined, warp = answer?.laps[i]?.warp
  const clip = useMemo((): CompareClip | null => (v && slot ? { id: slot.key, name, url: v.url, next: v.next, keyS: v.keyS, poster: poster ?? undefined, width: v.width, height: v.height, fps: v.fps ?? FPS, t: warp ? warped(v.t, warp) : v.t } : null), [v?.url, warp, poster, name])
  return useMemo(() => (slot && lap ? { name, clip, t: lap.t, speed: lap.speed, film: !!clip || coming, ...(clip || !coming ? {} : { empty: <div class="cs-wait">{poster ? <img src={poster} alt="" decoding="async" /> : null}<span>Preparing the video</span></div> }) } : null), [slot?.post, clip, lap, coming, poster, name])
}
/** It has a film, or will have one in a moment. */
export const awaits = (p: LapPost): boolean => !!p.media && p.media.state !== 'failed'
const EMPTY = { id: '' }

const why = () => import('./Why')
const drive = () => import('./DriveStage')
const phone = matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)')
export function CompareStage(props: { st: Studio; compact?: 'tall' | 'wide'; /** All of them at once from the start, where there are more than two. */ all?: boolean; /** To the corners, from the line on the one that is shown. */ onCorners?: () => void }) {
  const { st } = props, pair = useStudio(st, (s) => s.pair), answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), chosen = useStudio(st, (s) => s.part)
  const [stretch, lock, rate, loop] = [useStudio(st, (s) => s.stretch), useStudio(st, (s) => s.sync), useStudio(st, (s) => s.rate), useStudio(st, (s) => s.loop)]
  const view = useStudio(st, (s) => s.view) ?? (phone.matches ? 'pip' : undefined)
  const a = useSide(st, pair[0]), b = useSide(st, pair[1]), alone = pair[0] === pair[1], talk = useHands()
  const marks = useMemo((): Mark[] => answer?.corners.map((c) => { const [from, to] = st.stretchOf(c.part); return { name: `C${c.n}`, at: c.apex, from, to, stops: stopsOf(c, pair, answer.laps[0]!.lap.lengthM, answer.laps.map((l) => l.lap.speed), (i) => noBrakeSays(answer, c, i)) } }) ?? [], [answer, pair])
  /** Where a new stretch begins: at its start, or where the cursor was, if a hand only zoomed or an address names a place in it. The player asks as it goes there: put right after it, by an effect here, the place
   *  was lost where a slow page ran the two the other way round, and a message opened at the corner's beginning (SRV-99). */
  const begins = useRef((w: Span): number => { const { stay } = st; st.stay = null; return stay !== null && stay >= w[0] && stay <= w[1] ? stay : w[0] }).current
  const was = useRef<Span>(stretch)
  useEffect(() => {
    const e = st.engine, moved = was.current !== stretch, play = st.start
    was.current = stretch
    st.start = false
    if (!e || (!moved && !play)) return
    st.moveTo(e.place)
    // To the whole lap the player goes nowhere, nor to a stretch it is at already.
    queueMicrotask(() => { const { stay } = st; st.stay = null; if (stay !== null && stay >= stretch[0] && stay <= stretch[1]) st.seek(stay); if (play && st.engine === e && !e.playing) e.toggle() })
  }, [stretch, lock])
  const onWindow = (w: Span) => {
    const c = answer?.corners.find((x) => { const s = st.stretchOf(x.part); return s[0] === w[0] && s[1] === w[1] })
    if (c) st.select(c.part)
    else st.fromLine()
  }
  const track = useStudio(st, (s) => (s.slots.find((x) => !x.local) ?? s.slots[0])?.post.track.name ?? ''), slots = useStudio(st, (s) => s.slots)
  const own = useMemo(() => (talk ? undefined : { at: answer?.corners.filter((c) => hasOwn(answer, c, slots)).map((c) => `C${c.n}`) ?? [], open: (m: string) => showOwn(st, answer!.corners.find((c) => `C${c.n}` === m)!) }), [answer, slots, !talk])
  const picture = useMemo(() => ({ track, sample: pair.map((i) => !!slots[i] && sampleLap(slots[i]!)) as [boolean, boolean] }), [track, pair, slots])
  // All the laps on the stage, where there are more than the two.
  const others = slots.map((_, i) => i).filter((i) => !pair.includes(i) && slots[i]!.tele), [all, showAll] = useState(false), [grid, load] = useState<typeof import('./Grid') | null>(null), many = !talk && !alone && others.length > 0 && !!b?.film
  const turn = () => { showAll(!all); st.set({ sync: 'place', race: false }); if (!grid) import('./Grid').then((m) => load(m), console.error) }
  const first = useRef(props.all)
  useEffect(() => { if (first.current && many && !all) { first.current = false; turn() } }, [many])
  const hold = useRef((_: boolean) => {}), held = useRef((on: boolean) => hold.current(on)).current
  const row = useMemo(() => (pair[0] === 0 && pair[1] === focus ? rowOn(st) : null), [answer, chosen, stretch, focus, pair[0], pair[1]])
  if (!a) return null
  const part = answer && chosen !== null ? answer.parts[chosen] ?? null : null
  // Where there is no video both are driven on the map, once.
  const map = <Later load={drive} with={{ st, hold }} />, asMap = (s: typeof a, i: number) => ({ ...s, empty: map, map: { id: slots[i]!.key, held } }), mapped = !a.film && !a.empty, bare = !(a.film || b?.film)
  const sideA = mapped ? asMap(a, pair[0]) : a, sideB = !b || alone ? null : b.film || b.empty || mapped ? b : asMap(b, pair[1])
  return (
    <div class="cs-stage" data-a={pair[0]} data-b={pair[1]} data-film={bare ? 0 : 1}>
      <ComparePlayer compact={props.compact} pinned={!!props.onCorners} numbers={[pair[0] + 1, pair[1] + 1]} a={sideA} b={sideB} sync={st.sync} shoot={st.shoot} at={st.at}
        more={many ? { laps: others.length + 2, turn, panes: all && grid ? <grid.Panes st={st} slots={others} level={(i) => (bothMine(st) ? ownLevel : lapLevel)(slots[0]?.post, slots[i]?.post)} /> : null } : undefined} onPlace={(f) => st.moveTo(f)} onPlaying={(playing) => { st.set({ playing }); if (!playing) st.hoverAt(null) }}
        window={stretch} onWindow={onWindow} begins={begins} names marks={marks} finish={!talk} lock={lock} onLock={(sync) => (sync === 'moment' && chosen === null && stretch[0] <= 0 && stretch[1] >= 1 ? st.runRace(true) : st.s.race ? st.runRace(false) : st.set({ sync }))} rate={rate} onRate={(r) => st.set({ rate: r })} loop={loop} onLoop={(on) => st.set({ loop: on })}
        view={view} onView={(v) => st.set({ view: v })} focus={focus ? 1 : 0} level={(bothMine(st) ? ownLevel : lapLevel)(slots[pair[0]]?.post, slots[pair[1]]?.post)} levelHere={!answer ? undefined : part ? partLevel(part, pair[0], pair[1]) : row ? 0 : stretchLevel(answer, stretch, pair[0], pair[1])}
        part={part ? { name: part.name, d: (part.ms[pair[1]]! - part.ms[pair[0]]!) / 1000 } : row && { name: row.name, d: row.ms / 1000 }} hotkeys picture={picture} own={own} sameCamera={bothMine(st)} why={props.onCorners && !alone && pair[0] === 0 && pair[1] ? <div class="cs-why"><Later quiet load={why} with={{ st, lap: pair[1], open: props.onCorners }} /></div> : undefined} pencil={pencil} onPen={talk?.pen} onLook={saw} onDrawing={talk?.drawing} show={talk?.show ?? undefined} onSave={talk ? talk.drew : answer && attachOf(st)?.kind === 'compare' ? (drawing, text) => { carry({ drawing, text }); post(st) } : undefined} />
    </div>
  )
}
/** Two laps of one recording differ by what they differ by; between people 0.07 s says nothing. */
const bothMine = (st: Studio): boolean => { const k = st.s.pair.map((i) => st.s.slots[i]?.key ?? ''); return k.every((x) => x.startsWith('open-')) }
