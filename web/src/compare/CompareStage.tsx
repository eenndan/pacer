// The videos (WEB-212): the studio's store in the player's words. The player is WEB-206's; a lap without a video has the map in its place.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { LapPost } from '../social/contracts'
import { FPS } from '../social/clipSync'
import { warped } from '../social/maths'
import { useMedia } from '../social/ui'
import ComparePlayer, { type Mark, type PlayerSide } from './ComparePlayer'
import { QuickMap } from './QuickMap'
import { type Studio, useStudio } from './store'
import type { CompareClip, Span, View } from './types'

export const nameOf = (p: LapPost): string => (p.mine ? 'You' : p.author.name)

function useSide(st: Studio, i: number): (PlayerSide & { film: boolean }) | null {
  const slot = useStudio(st, (s) => s.slots[i]) ?? null, answer = useStudio(st, (s) => s.answer), first = useStudio(st, (s) => s.slots[0]) ?? null
  const post = slot?.post ?? first?.post, { media } = useMedia(post ?? (EMPTY as LapPost)), v = slot ? media?.video : null
  const lap = slot ? st.laps[i] : undefined, warp = answer?.laps[i]?.warp
  const clip = useMemo((): CompareClip | null => (v && slot ? { id: slot.key, name: nameOf(slot.post), url: v.url, poster: media?.posterUrl ?? undefined, width: v.width, height: v.height, fps: v.fps ?? FPS, t: warp ? warped(v.t, warp) : v.t } : null), [v?.url, warp])
  return useMemo(() => (slot && lap ? { name: nameOf(slot.post), clip, t: lap.t, speed: lap.speed, film: !!clip, ...(clip || media?.state !== 'preparing' ? {} : { empty: <p class="cs-wait">Preparing the video</p> }) } : null), [slot?.post, clip, lap, media?.state])
}
const EMPTY = { id: '' }

const phone = matchMedia('(max-width: 767px)')
export function CompareStage(props: { st: Studio }) {
  const { st } = props, pair = useStudio(st, (s) => s.pair), answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus)
  const [stretch, lock, rate, loop] = [useStudio(st, (s) => s.stretch), useStudio(st, (s) => s.sync), useStudio(st, (s) => s.rate), useStudio(st, (s) => s.loop)]
  const [view, setView] = useState<View | undefined>(phone.matches ? 'pip' : undefined)
  const a = useSide(st, pair[0]), b = useSide(st, pair[1]), alone = pair[0] === pair[1]
  const marks = useMemo((): Mark[] => answer?.corners.map((c) => { const [from, to] = st.stretchOf(c.part); return { name: `C${c.n}`, at: c.apex, from, to } }) ?? [], [answer])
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
  if (!a) return null
  // Where there is no video the map stands, once.
  const map = <QuickMap st={st} stage />
  const sideA = a.film || a.empty ? a : { ...a, empty: map }, sideB = !b || alone ? null : b.film || b.empty || !a.film ? b : { ...b, empty: map }
  return (
    <div class="cs-stage" data-a={pair[0]} data-b={pair[1]} data-film={a.film || b?.film ? 1 : 0}>
      <ComparePlayer a={sideA} b={sideB} sync={st.sync} at={st.at} onPlace={(f) => st.moveTo(f)} onPlaying={(playing) => { st.set({ playing }); if (!playing) st.hoverAt(null) }}
        window={stretch} onWindow={onWindow} marks={marks} lock={lock} onLock={(sync) => st.set({ sync, race: false })} rate={rate} onRate={(r) => st.set({ rate: r })} loop={loop} onLoop={(on) => st.set({ loop: on })}
        view={view} onView={setView} focus={focus ? 1 : 0} level={bothMine(st) ? 0 : undefined} hotkeys sameCamera={bothMine(st)} />
    </div>
  )
}
/** Two laps of one recording differ by what they differ by; between people 0.07 s says nothing. */
const bothMine = (st: Studio): boolean => { const k = st.s.pair.map((i) => st.s.slots[i]?.key ?? ''); return k.every((x) => x.startsWith('open-')) }
