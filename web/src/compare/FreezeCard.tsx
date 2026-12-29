// "Freeze pair" (WEB-255): the two pictures of one place as a picture to post, with what was measured there: each one's speed and clock, the gap, and
// at a corner's brake point, apex or exit what the corner's card says. The figures are the player's own; none is worked out here. A chunk of its own.
import { useEffect, useRef, useState } from 'preact/hooks'
import { THEME } from '../app/canvas'
import { U, kmh, lapTime } from '../app/format'
import { pngOf } from '../cards/Picture'
import { Act, ShareButton, mb, openSheet, why } from '../cards/dialog'
import { line, mark } from '../cards/paint'
import { alignedOn } from '../export/duo'
import { font } from '../export/overlay'
import { keep } from '../export/saveTo'
import { Segmented } from '../kit/controls'
import { toast } from '../kit/toast'
import type { Told } from './gapTold'
import { inWords, isWay } from './spread'
import type { Align } from './types'

export interface Frozen {
  track: string
  /** "C4 · Apex". */
  where: string
  /** Both from the line at once, not the same place. */ clock: boolean
  sides: { name: string; n: number; ink: string; sample: boolean; pic: ImageBitmap | null; s: number | null; speed: number | null; /** "Braked 42 m before the apex". */ says: string }[]
  gap: Told | null
  /** The gap is that of a part, and this is its name: before it is played the film says what it comes to, and no gap so far (SRV-82, SRV-104.37). */ part?: string
  /** Not one place: each at its own (OwnBrakes.tsx, up to four of them). What is said of that, two lines, where the gap would be. */ apart?: readonly [string, string]
  align: Align
}
type Kind = 'both' | 'wipe' | 'ghost'
type C = CanvasRenderingContext2D
const W = 1080, H = 1350, TOP = 132, M = 48, GAP = 8, BG = '#0b0b0d'

function number(c: C, x: number, y: number, r: number, n: number, ink: string): void {
  c.fillStyle = ink
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.fill()
  c.fillStyle = BG
  c.font = font(r * 1.25, 800)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(String(n), x, y + 2)
}
function sampleTag(c: C, right: number, y: number): void {
  c.font = font(36, 700)
  const w = c.measureText('Sample').width + 32
  c.fillStyle = '#ffffffeb'
  c.beginPath()
  c.roundRect(right - w, y - 38, w, 50, 25)
  c.fill()
  c.fillStyle = BG
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillText('Sample', right - w / 2, y)
}
/** Who, how fast, at what clock, and what is said of it. `x`, `w`: its room. */
function plate(c: C, s: Frozen['sides'][number], x: number, y: number, w: number): void {
  number(c, x + 24, y + 26, 24, s.n, s.ink)
  line(c, s.name, x + 62, y + 41, w - 62 - (s.sample ? 190 : 0), 42, THEME.fg, 700)
  if (s.sample) sampleTag(c, x + w, y + 40)
  let at = x
  if (s.speed !== null) { at += line(c, kmh(s.speed), x, y + 132, w, 84, THEME.fg, 800) + 12; at += line(c, U.speed, at, y + 132, 160, 38, THEME.fg, 600) + 28 }
  if (s.s !== null) line(c, lapTime(s.s), at, y + 132, x + w - at, 42, THEME.fg, 650)
}

/** Whose, and of what: it is the lap up to here, and not this corner's (SRV-97.7). */
const soFar = (q: Frozen, g: Told): [string, string] => { if (q.part) { const way = isWay(q.part), its = inWords(q.part); return g.first === null ? [`Level ${way ? 'from' : 'in'} ${its}`, 'Too close for GPS to be sure'] : [`${q.sides[g.first]!.name} quicker`, `${way ? 'From' : 'In'} ${its}`] } const tail = q.clock ? 'On the lap so far, started together' : 'On the lap so far'; return g.text === '0.000' ? ['Side by side', tail] : g.first === null ? ['Level so far', 'Too close for GPS to be sure'] /* the film's own words */ : [`${q.sides[g.first]!.name} ahead`, tail] }
export function paintFrozen(c: C, q: Frozen, kind: Kind): void {
  const filmed = q.sides.filter((s) => s.pic), many = q.sides.length > 2, over = !many && kind !== 'both' && filmed.length === 2, one = over || (!many && filmed.length < 2)
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.globalAlpha = 1
  c.fillStyle = BG
  c.fillRect(0, 0, W, H)
  const edge = mark(c, W - M, 66), t = line(c, q.track, M, 84, (edge - M) * 0.6, 48, THEME.fg, 700)
  line(c, q.where, M + t + 24, 84, edge - M - t - 48, 48, THEME.accent, 700)
  const paneH = one ? 700 : 520, put = (s: Frozen['sides'][number], y: number, clip: { x: number; w: number }, alpha: number, lay: Align | null) => {
    const p = s.pic!, a = q.sides[0]!.pic ?? p, k = Math.max(W / a.width, paneH / a.height), w = a.width * k, h = a.height * k, x0 = (W - w) / 2, y0 = y + (paneH - h) / 2
    c.save()
    c.beginPath()
    c.rect(clip.x, y, clip.w, paneH)
    c.clip()
    c.globalAlpha = alpha
    if (lay) alignedOn(c, { x: x0, y: y0, w, h }, lay, p.width, p.height, (x, yy, ww, hh) => c.drawImage(p, x, yy, ww, hh))
    else { const kk = Math.max(W / p.width, paneH / p.height); c.drawImage(p, (W - p.width * kk) / 2, y + (paneH - p.height * kk) / 2, p.width * kk, p.height * kk) }
    c.restore()
  }
  const shade = (y: number, h: number) => { const g = c.createLinearGradient(0, y + h, 0, y); g.addColorStop(0, '#0b0b0de0'); g.addColorStop(1, '#0b0b0d00'); c.fillStyle = g; c.fillRect(0, y, W, h) }
  let foot = TOP + paneH
  if (many) {
    // Two by two; the third of three in the middle.
    const w = (W - GAP) / 2
    q.sides.forEach((s, i) => {
      const x = q.sides.length === 3 && i === 2 ? W / 4 : (i % 2) * (w + GAP), y = TOP + (i > 1 ? paneH + GAP : 0), at = x + 24
      if (s.pic) { const k = Math.max(w / s.pic.width, paneH / s.pic.height); c.save(); c.beginPath(); c.rect(x, y, w, paneH); c.clip(); c.drawImage(s.pic, x + (w - s.pic.width * k) / 2, y + (paneH - s.pic.height * k) / 2, s.pic.width * k, s.pic.height * k); c.fillStyle = '#0b0b0d99'; c.fillRect(x, y + paneH - 226, w, 226); c.restore() }
      else { c.fillStyle = '#1d1d21'; c.fillRect(x, y, w, paneH); line(c, 'No picture', at, y + 72, w - 48, 38, THEME.dim, 600) }
      plate(c, s, at, y + paneH - 212, w - 48)
      line(c, s.says, at, y + paneH - 26, w - 48, 36, THEME.fg, 600)
      c.fillStyle = s.ink
      c.fillRect(x, y, w, 8)
    })
    foot = TOP + 2 * paneH + GAP
  } else if (!one) {
    q.sides.forEach((s, i) => {
      const y = TOP + i * (paneH + GAP)
      put(s, y, { x: 0, w: W }, 1, null)
      shade(y + paneH - 270, 270)
      plate(c, s, M, y + paneH - 212, W - 2 * M)
      line(c, s.says, M, y + paneH - 26, W - 2 * M, 38, THEME.fg, 600)
      c.fillStyle = s.ink
      c.fillRect(0, y, 10, paneH)
    })
    foot = TOP + 2 * paneH + GAP
  } else {
    if (over) {
      put(q.sides[0]!, TOP, { x: 0, w: W }, 1, null)
      if (kind === 'ghost') put(q.sides[1]!, TOP, { x: 0, w: W }, 0.5, q.align)
      else {
        put(q.sides[1]!, TOP, { x: W / 2, w: W / 2 }, 1, q.align)
        q.sides.forEach((s, i) => { c.fillStyle = s.ink; c.fillRect(W / 2 + (i ? 0 : -4), TOP, 4, paneH) })
      }
    } else if (filmed[0]) {
      put(filmed[0], TOP, { x: 0, w: W }, 1, null)
      // One picture, two names under it: whose it is.
      if (q.sides.length > 1) { c.fillStyle = filmed[0].ink; c.fillRect(0, TOP, 10, paneH); number(c, 58, TOP + paneH - 46, 28, filmed[0].n, filmed[0].ink) }
    }
    const half = (W - 2 * M - 40) / 2
    q.sides.forEach((s, i) => {
      const x = M + i * (half + 40)
      c.fillStyle = s.ink
      c.fillRect(x, foot + 24, half, 6)
      // The tag is up on the picture here: the names need their line.
      plate(c, { ...s, sample: false }, x, foot + 46, half)
      line(c, s.says, x, foot + 226, half, 36, THEME.dim, 600)
      if (s.sample) sampleTag(c, i ? W - 28 : 28 + 160, TOP + 66)
    })
    foot += 244
  }
  const g = q.gap, mid = foot + (H - foot) / 2
  if (q.apart) { line(c, q.apart[0], M, mid - 6, W - 2 * M, 44, THEME.fg, 700); line(c, q.apart[1], M, mid + 44, W - 2 * M, 36, THEME.dim, 600) }
  if (!g) return
  const w = line(c, `${g.text.replace(/^[+−]/, '')} s`, M, mid + 32, 480, 92, THEME.fg, 800)   // a name and no sign (SRV-97.7)
  const [who, what] = soFar(q, g)
  line(c, who, M + w + 32, mid - 2, W - 2 * M - w - 32, 44, THEME.fg, 700)
  line(c, what, M + w + 32, mid + 46, W - 2 * M - w - 32, 36, THEME.dim, 600)
}

const PNG = 'image/png', slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'lap'
function Freeze(props: { of: Frozen; first: Kind }) {
  const { of } = props, canvas = useRef<HTMLCanvasElement>(null), [kind, pick] = useState<Kind>(props.first), [busy, set] = useState(false)
  useEffect(() => { paintFrozen(canvas.current!.getContext('2d')!, of, kind) }, [kind])
  const png = () => pngOf(canvas.current!), name = `pacer-${of.sides.map((s) => slug(s.name)).join('-v-')}-${slug(of.where)}.png`
  const attempt = async (work: () => Promise<string>) => {
    try { toast(await work()) } catch (e) { if ((e as Error).name !== 'AbortError') toast(why(e), { bad: true }) }
    set(false)
  }
  const save = () => attempt(async () => {
    const to = (await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'pictures', types: [{ description: 'PNG picture', accept: { [PNG]: ['.png'] } }] })) ?? null
    set(true)
    const b = await png()
    await keep(b, name, to)
    return `Saved ${to?.name ?? name}, ${mb(b.size)}`
  })
  const copy = () => attempt(async () => { await navigator.clipboard.write([new ClipboardItem({ [PNG]: png() })]); return 'Copied' })
  return (
    <div class="card-both">
      <div class="card-view"><canvas ref={canvas} width={W} height={H} style={{ aspectRatio: `${W} / ${H}` }} role="img" aria-label={`${of.where}: ${of.sides.map((s) => `${s.name}${s.speed === null ? '' : ` ${kmh(s.speed)} ${U.speed}`}${s.says ? `, ${s.says}` : ''}`).join('; ')}${of.gap ? `; ${of.gap.text.replace(/^[+−]/, '')} s, ${soFar(of, of.gap).join(', ')}` : ''}`} /></div>
      <div class="card-set">
        {!of.apart && of.sides.filter((s) => s.pic).length === 2 ? <Segmented label="Pictures" value={kind} onChange={pick} options={[{ value: 'both', label: 'Both' }, { value: 'wipe', label: 'Wipe' }, { value: 'ghost', label: 'Ghost' }]} /> : null}
        <div class="card-acts">
          <Act main icon="download-simple" label="Save" off={busy} onClick={() => void save()} />
          {typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write ? <Act icon="images" label="Copy" onClick={() => void copy()} /> : null}
          <ShareButton name={name} type={PNG} file={png} />
        </div>
      </div>
    </div>
  )
}
export const freeze = (from: HTMLElement, of: Frozen, first: Kind): void => openSheet(from, 'Picture', () => <Freeze of={of} first={first} />)
