// What each driver sees where they begin to brake (WEB-281): every lap stands at its own brake point, with the pictures a few metres either side, since
// the point is read from GPS. Over the page, with films of its own that go once their pictures are taken: the player stays where it is. A chunk of its own.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { U, kmh } from '../app/format'
import { sampleLap } from './storeLaps'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { colours } from '../kit/theme'
import { atFraction } from '../social/maths'
import { useFilm } from '../video/reels'
import { useSide } from './CompareStage'
import type { Frozen } from './FreezeCard'
import { type OwnBrake, STEP_M, ownBrake } from './ownBrake'
import { brakeSpread, noBrakeSays, speedsAt } from './say'
import type { Studio } from './store'
import { type CompareClip, type CornerCard } from './types'
import { PLAIN } from './pictureAlign'
import './OwnBrakes.css'

type Pics = Record<number, ImageBitmap>
const INKS = ['me', 'rival', 'third', 'fourth'] as const, PIC_W = 1080, dist = (m: number) => Math.round(m * U.m)
const placeSays = (m: number) => `~${dist(m)} ${U.dist} before the apex`
const offSays = (off: number) => (off ? `${dist(Math.abs(off))} ${U.dist} ${off < 0 ? 'before' : 'after'} the brake point` : 'the brake point')

/** Takes the pictures one after another, the brake point's own first, and then lets go of the film. */
function Take(props: { clip: CompareClip; at: OwnBrake; got: (off: number, pic: ImageBitmap) => void; bad: () => void; done: () => void }) {
  const { clip } = props, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(clip.url, one)
  useLayoutEffect(() => {
    const all = [one.current, two.current].flatMap((v) => v ?? []), left = [...props.at.frames].sort((p, q) => Math.abs(p.off) - Math.abs(q.off)), off = new AbortController(), c = document.createElement('canvas')
    let asked: HTMLVideoElement | null = null
    const ask = () => {
      const x = left[0]
      if (asked || !x) return
      // The middle of its frame, as the player's own pictures stand.
      const t = (Math.floor(atFraction(clip.t, x.f) * clip.fps + 1e-3) + 0.5) / clip.fps, i = clip.next && t >= clip.next.at ? 1 : 0, v = all[i]
      if (!v || v.readyState < 1) return
      asked = v
      v.currentTime = Math.max(0, t - (i ? clip.next!.at : 0))
    }
    const take = async (v: HTMLVideoElement) => {
      if (v !== asked || v.seeking || !v.videoWidth) return
      const x = left.shift()!
      c.width = Math.min(PIC_W, v.videoWidth)
      c.height = Math.round((c.width * v.videoHeight) / v.videoWidth)
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
      const pic = await createImageBitmap(c)
      if (off.signal.aborted) return
      props.got(x.off, pic)
      asked = null
      if (left.length) ask(); else props.done()
    }
    for (const v of all) {
      v.muted = true
      v.addEventListener('loadedmetadata', ask, { signal: off.signal })
      v.addEventListener('seeked', () => requestAnimationFrame(() => { if (!off.signal.aborted) take(v).catch(props.bad) }), { signal: off.signal })
      v.addEventListener('error', () => props.bad(), { signal: off.signal })
    }
    ask()
    return () => { off.abort(); for (const v of all) { v.removeAttribute('src'); v.load() } }
  }, [])
  const film = (el: typeof one, url: string | undefined) => <video ref={el} src={url} muted playsInline preload="auto" disableRemotePlayback disablePictureInPicture tabIndex={-1} />
  return <span class="own-take" aria-hidden="true">{film(one, src)}{clip.next ? film(two, clip.next.url) : null}</span>
}
function Pic(props: { of: ImageBitmap | undefined; label?: string }) {
  const el = useRef<HTMLCanvasElement>(null), { of } = props
  useLayoutEffect(() => { const c = el.current; if (!c || !of) return; c.width = of.width; c.height = of.height; c.getContext('2d')!.drawImage(of, 0, 0) }, [of])
  return of ? <canvas ref={el} {...(props.label ? { role: 'img', 'aria-label': props.label } : { 'aria-hidden': 'true' as const })} /> : <i class="own-wait" />
}

type Told = Frozen['sides'][number] & { moved: boolean }
function Lap(props: { st: Studio; c: CornerCard; slot: number; tell: (slot: number, side: Told) => void }) {
  const { st, c, slot } = props, answer = useRef(st.s.answer!).current, side = useSide(st, slot), at = ownBrake(answer, c, slot), lap = answer.laps[slot]!.lap, [sample] = useState(() => sampleLap(st.s.slots[slot]!))   // as it was opened: the studio has no answer while the sheet closes over another comparison
  const [pics, put] = useState<Pics>({}), [off, pick] = useState(0), [state, set] = useState<'taking' | 'done' | 'bad'>('taking')
  const name = side?.name ?? '', clip = side?.clip ?? null, f = at?.frames.find((x) => x.off === off)?.f ?? 0, speed = off ? atFraction(lap.speed, f) : speedsAt(answer, c, slot).onset ?? atFraction(lap.speed, f) /* as its corner has it */, brakes = at ? `Brakes ${placeSays(at.m)}` : noBrakeSays(answer, c, slot)
  useEffect(() => props.tell(slot, { name, moved: off !== 0, n: slot + 1, ink: colours('dark')[INKS[slot]!], sample, pic: pics[off] ?? null, s: at ? atFraction(lap.t, f) : null, speed: at ? speed : null, says: !at ? brakes : off ? `${offSays(off)[0]!.toUpperCase()}${offSays(off).slice(1)}` : `Brakes ~${dist(at.m)} ${U.dist} before apex` }))
  const none = !at ? brakes : state === 'bad' ? "The video can't be played" : !clip ? (side?.film ? 'Preparing the video' : 'No video') : null, wide = clip ? clip.width / clip.height : 16 / 9
  return (
    <figure class="own-lap" data-slot={slot}>
      {clip && at && state === 'taking' ? <Take key={clip.url} clip={clip} at={at} got={(o, pic) => put((p) => ({ ...p, [o]: pic }))} bad={() => set('bad')} done={() => set('done')} /> : null}
      <div class="own-pic" data-theme="dark" data-none={none && !pics[off] ? 1 : undefined} style={{ aspectRatio: `${wide}` }}>
        {none && !pics[off] ? <p>{none}</p> : <Pic of={pics[off]} label={`${name} at ${offSays(off)}, ${at ? placeSays(at.m - off) : ''}, ${kmh(speed)} ${U.speed}`} />}
        <figcaption><i class="cs-dot" data-slot={slot} aria-hidden="true">{slot + 1}</i><b>{name}</b>{sample ? <span class="k-tag">Sample</span> : null}</figcaption>
      </div>
      {clip && at && state !== 'bad' ? (
        <div class="own-strip" role="group" aria-label={`${name}: pictures either side of the brake point`}>
          {at.frames.map((x) => <button key={x.off} type="button" aria-pressed={x.off === off} aria-label={`${name}: ${offSays(x.off)}`} onClick={() => pick(x.off)}><Pic of={pics[x.off]} /><span>{x.off ? `${x.off < 0 ? '−' : '+'}${dist(Math.abs(x.off))} ${U.dist}` : 'Brakes'}</span></button>)}
        </div>
      ) : null}
      <p class="own-says">{at ? <><b class="tnum">{kmh(speed)} {U.speed}</b><span>{off ? `${placeSays(at.m - off)}, ${offSays(off)}` : brakes}</span></> : null}</p>
    </figure>
  )
}

function OwnBrakes(props: { st: Studio; c: CornerCard }) {
  const { st, c } = props, answer = useRef(st.s.answer!).current, sides = useRef<Record<number, Told>>({}), box = useRef<HTMLDivElement>(null), slots = useRef(st.s.slots).current, [ready, set] = useState(false), spread = brakeSpread(answer, { ...c, laps: c.laps.map((l, i) => (ownBrake(answer, c, i) ? l : { ...l, brakeM: null })) })
  const tell = (slot: number, s: Told) => { sides.current[slot] = s; set(Object.values(sides.current).some((x) => x.pic)) }
  const save = async () => {
    const card = await import('./FreezeCard'), all = slots.map((_, i) => sides.current[i]!), moved = all.some((s) => s.moved)
    card.freeze(box.current!, { track: (slots.find((x) => !x.local) ?? slots[0]!).post.track.name, where: `C${c.n} · Braking`, clock: false, sides: all, gap: null, align: PLAIN,
      apart: [`${moved ? 'Around' : 'At'} ${all.filter((s) => s.s !== null).length > 1 ? 'each one’s own' : 'the'} brake point`, `Read from GPS speed: it can be off by ${dist(STEP_M)} ${U.dist} or more`] }, 'both')
  }
  return (
    <div ref={box} class="own" data-n={slots.length}>
      <div class="own-laps">{slots.map((x, i) => <Lap key={x.key} st={st} c={c} slot={i} tell={tell} />)}</div>
      <div class="own-foot">
        <p>{spread ? <b>{spread.told ? `~${spread.apart} ${U.dist} between the ${slots.length > 2 ? 'first and the last' : 'two'}. ` : 'About the same place. '}</b> : null}Where braking starts is read from GPS speed and can be off by {dist(STEP_M)} {U.dist} or more. The small pictures are {dist(STEP_M)} {U.dist} apart.</p>
        <button type="button" class="k-btn" disabled={!ready} onClick={() => void save().catch(console.error)}><Icon name="camera" size={20} />Save a picture</button>
      </div>
    </div>
  )
}
/** Over the page. What plays stops. */
export function openOwnBrakes(st: Studio, c: CornerCard): void {
  if (!st.s.answer || document.querySelector('.own-sheet')) return
  if (st.engine?.playing) st.engine.toggle()
  void openSheet({ title: `C${c.n}: where each one brakes`, kind: 'wide', class: 'own-sheet' }, () => <OwnBrakes st={st} c={c} />)
}
