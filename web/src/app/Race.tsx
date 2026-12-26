// WEB-181: the lap race (R): studio/race_controller.py, race_ladder.py and map_view._RaceLayer. Its own chunk, fetched when it is
// first asked for. Every clean lap leaves the start line at once on the map; the card under the map says who leads and by how much, as
// far as the timing can tell (analysis/race.ts).
//   * Race time is the wall clock's × speed, never the video's: the video is paused on entry and stays where it was.
//   * The dots are on a canvas of their own over the map's, so the map is not redrawn for them; the video's dot is taken off meanwhile.
//   * The card has its place under the map, not over it as on the desktop: a browser's map is too narrow to give it a corner.
//   * It ends with R, Esc or ×, and by itself when what it is of goes: other laps, another recording, a comparison, the video played.

import { render } from 'preact'
import { useReducer } from 'preact/hooks'
import type { Session } from '../contracts'
import { CAPTION, clockLine, COLOURED_LAPS, durationOf, type Field, fieldOf, intervalText, listedOf, NO_RACE, outLine, PACKS_SHOWN, type RaceState,
  raceState, readout, rowsOf, spreadText, UNRANKED } from '../analysis/race'
import { FollowCam } from '../analysis/follow'
import { niceLength } from '../analysis/pass'
import { context2d } from './canvas'
import { TEXT } from '../kit/textSize'
import { FONT } from './ink'
import { HUE, lapTime } from './format'
import { tell } from './pass'
import './race.css'
import { pickedRef, store } from './store'
import type { TrackMapView } from './trackMapView'

/** The quickest five's hues (theme.CHART_SERIES), by lap and never by place; `best` follows the chosen cues. */
const hues = (): string[] => ['#FFB21E', '#5BC8E0', HUE.best, '#7FA8F5', '#E89B6B']
const GREY = '#7f8693', RATES = [0.25, 0.5, 1, 2], MAX_STEP_S = 0.25, REFRESH_MS = 100, TRAIL_S = 1.5, ROW_PX = 22
const $ = <E extends Element>(sel: string): E | null => document.querySelector<E>(sel)
const pauseButton = (): HTMLElement | null => $('.slot-video .player-btn[aria-label=Pause]')

interface Ui { state(): RaceState; playing(): boolean; speed(): number; selected(): number | null; rows: number; follows(): boolean; follow(): void; toggle(): void; restart(): void; faster(): void; scrub(t: number): void; end(): void }

const FOLLOW = 'pacer.follow', FOLLOW_TIP = 'Follow (⇧R): the map zooms in on the field and moves with it, with a scale bar. The dots show where each lap is; ' +
  'this card shows what the timing can tell apart — laps in one pack can sit visibly apart on the map and still read ≈ here.'
const followed = (): boolean => { try { return localStorage.getItem(FOLLOW) === '1' } catch { return false } }
let running: { end(): void } | null = null
export function toggleRace(): void {
  if (running) return running.end()
  const s = store.get().session, map = $<HTMLCanvasElement & { __map?: TrackMapView }>('.slot-map > canvas')
  if (!s || !map?.__map || !map.getClientRects().length) return
  const f = fieldOf(s)
  if (!f) return tell(NO_RACE, true)
  if (pickedRef(store.get()) !== null) store.set({ refLapN: null })   // one map, one story
  start(s, f, map, map.__map)
}

function start(s: Session, f: Field, map: HTMLCanvasElement, view: TrackMapView): void {
  const slot = map.parentElement!, laps = s.laps, dur = durationOf(f), back = document.activeElement as HTMLElement | null
  const inField = (n: number | null): number | null => (n === f.best.n || f.laps.some((l) => l.n === n) ? n : null)
  let t = 0, playing = true, last = performance.now(), told = 0, frame = 0, selected = inField(store.get().selectedLapN)
  let cam: FollowCam | null = followed() ? new FollowCam() : null
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let speed = RATES.find((r) => r === Number($<HTMLSelectElement>('.slot-video select')?.value)) ?? 1
  pauseButton()?.click()

  // The video's dot is off the map while the race is on it, and back where it should be afterwards.
  let dot = (view as unknown as { marker: number | null }).marker
  const setMarker = view.setMarker, own = Object.hasOwn(view, 'setMarker') // a loaded reference's, with its kart (reference.tsx)
  view.setMarker = (i) => { if (i !== null) dot = i; setMarker.call(view, null) }
  view.setMarker(null)

  const over = document.createElement('canvas'), box = document.createElement('section')
  over.className = 'race-dots'
  over.setAttribute('aria-hidden', 'true')
  box.className = 'race-card'
  box.setAttribute('aria-label', 'Lap race')
  box.tabIndex = -1
  // As many rows as leave the map more than half of its place; the phone's page has the room.
  const tall = matchMedia('(max-width: 767px)').matches, room = Math.floor((slot.clientHeight * 0.5 - 150) / ROW_PX)
  const rows = Math.min(f.laps.length, tall ? PACKS_SHOWN + 1 : Math.max(2, Math.min(PACKS_SHOWN + 1, room)))
  slot.classList.add('racing')
  slot.append(over, box)

  const paint = (st: RaceState): void => {
    const { w, h, dpr } = view.size, W = Math.round(w * dpr), H = Math.round(h * dpr)
    if (over.width !== W || over.height !== H) { over.width = W; over.height = H; over.style.width = `${w}px`; over.style.height = `${h}px` }
    const c = context2d(over, dpr), ink = view.ink, px = (x: number, y: number) => view.toPx(x, y), hue = hues()
    c.clearRect(0, 0, w, h)
    if (cam) {
      cam.step(st.t, st.x, st.y, w, h, !still.matches, st.over, f.laps.findIndex((l) => l.n === selected))
      // only these three: the map under the race is covered, and is drawn anew when Follow or the race ends
      view.k = w / cam.w
      view.ox = w / 2 - view.k * cam.cx
      view.oy = h / 2 + view.k * cam.cy
      over.dataset.view = [cam.cx, cam.cy, cam.w].map((v) => v.toFixed(2)).join(' ')
    }
    c.fillStyle = ink.sf1   // the map's own ground: what is on it goes quiet
    c.globalAlpha = cam ? 1 : 0.8
    c.fillRect(0, 0, w, h)
    c.globalAlpha = 1
    c.lineJoin = c.lineCap = 'round'
    c.strokeStyle = ink.sf3
    c.lineWidth = 9
    c.beginPath()
    f.best.x.forEach((x, i) => c.lineTo(...px(x, f.best.y[i]!)))
    c.stroke()
    const [x1, y1, x2, y2] = s.track.line
    c.strokeStyle = ink.fg
    c.lineWidth = 3
    c.lineCap = 'butt'
    c.beginPath()
    c.moveTo(...px(x1!, y1!))
    c.lineTo(...px(x2!, y2!))
    c.stroke()
    if (cam) {
      c.font = FONT
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillStyle = ink.fg2
      for (const q of s.corners?.list ?? []) { const [x, y] = px(q.x, q.y); c.fillText(`C${q.n}`, x + 16 * TEXT * Math.sign(x - w / 2 || 1), y) }
      const m = niceLength(96 / view.k), long = m * view.k, x = w - 12, y = h - 12
      c.fillStyle = ink.sf1
      c.fillRect(x - Math.max(long, 40 * TEXT) - 8, y - 12 - 12 * TEXT, Math.max(long, 40 * TEXT) + 16, 20 + 12 * TEXT)
      c.fillStyle = ink.fg
      c.textAlign = 'right'
      c.fillText(`${m} m`, x, y - 5 - 7 * TEXT)
      c.strokeStyle = ink.fg
      c.lineWidth = 1.5
      c.beginPath()
      for (const [a, b] of [[x - long, y - 4], [x - long, y], [x, y], [x, y - 4]] as const) c.lineTo(a, b)
      c.stroke()
    }
    const spot = (k: number, r: number, fill: string) => {
      c.beginPath()
      c.arc(...px(st.x[k]!, st.y[k]!), r, 0, 2 * Math.PI)
      c.fillStyle = fill
      c.fill()
      c.strokeStyle = ink.sf1
      c.lineWidth = 1
      c.stroke()
    }
    for (let k = f.laps.length - 1; k >= COLOURED_LAPS; k--) spot(k, 3.5, GREY)
    c.lineWidth = 2.5
    c.globalAlpha = 0.6
    const own = Math.min(COLOURED_LAPS, f.laps.length)
    for (let k = own - 1; k >= 0; k--) {
      const l = f.laps[k]!, now = Math.min(Math.max(t, 0), l.t[l.t.length - 1]!)
      c.strokeStyle = hue[k]!
      c.beginPath()
      l.t.forEach((v, i) => { if (v >= now - TRAIL_S && v < now) c.lineTo(...px(l.x[i]!, l.y[i]!)) })
      c.lineTo(...px(st.x[k]!, st.y[k]!))
      c.stroke()
    }
    c.globalAlpha = 1
    for (let k = own - 1; k >= 0; k--) spot(k, 5, hue[k]!)
    const k = f.laps.findIndex((l) => l.n === selected)
    if (k >= 0) {
      c.beginPath()
      c.arc(...px(st.x[k]!, st.y[k]!), (k < COLOURED_LAPS ? 5 : 3.5) + 3, 0, 2 * Math.PI)
      c.strokeStyle = ink.fg
      c.lineWidth = 1.5
      c.stroke()
    }
  }
  let redraw = (): void => {}, st = raceState(f, 0)
  const now = (): void => { st = raceState(f, t); told = performance.now(); paint(st); redraw() }
  const ui: Ui = { state: () => st, playing: () => playing, speed: () => speed, selected: () => selected, rows,
    follows: () => !!cam,
    follow: () => {
      cam = cam ? null : new FollowCam()
      if (!cam) { delete over.dataset.view; view.rebuild() }   // the view it was, a hand's or the whole track
      try { localStorage.setItem(FOLLOW, cam ? '1' : '0') } catch { /* storage off: this visit only */ }
      now()
    },
    toggle: () => { if (!playing && t >= dur) t = 0; playing = !playing; now() },
    restart: () => { t = 0; playing = true; now() },
    faster: () => { speed = RATES[(RATES.indexOf(speed) + 1) % RATES.length]!; now() },
    scrub: (v) => { t = Math.min(dur, Math.max(0, v)); now() }, end }

  const tick = (at: number): void => {
    frame = requestAnimationFrame(tick)
    const dt = Math.max(0, (at - last) / 1000)
    last = at
    if (at - told > REFRESH_MS && (pauseButton() || !map.getClientRects().length || $('.slot-video.fs'))) return end()
    if (!playing) return paint(st)   // a map that changed its size is drawn again
    t = Math.min(dur, t + Math.min(dt, MAX_STEP_S) * speed)
    if (t >= dur) playing = false
    // The numbers are of one instant, ten times a second; the dots are of every frame.
    if (!playing || at - told > REFRESH_MS) now()
    else paint(raceState(f, t))
  }
  const onKey = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement | null, k = e.key
    if (e.metaKey || e.ctrlKey || e.altKey || $('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? '') && !(k === 'Escape' && box.contains(el))) return
    if (e.shiftKey) { if (k.toLowerCase() !== 'r') return; if (!e.repeat) ui.follow() }
    else if (k === 'Escape' || k.toLowerCase() === 'r') { if (!e.repeat) end() }
    else if (k === ' ' && !el?.closest('button, summary, a[href]')) ui.toggle()
    else if (k === '[' || k === ']') { speed = RATES[Math.min(RATES.length - 1, Math.max(0, RATES.indexOf(speed) + (k === ']' ? 1 : -1)))]!; now() }
    else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  /** A click on a lap picks it out in the race; it does not play it. */
  const onClick = (e: MouseEvent): void => {
    const el = e.target as HTMLElement, row = el.closest<HTMLTableRowElement>('section.laps tbody tr')
    if (!row || el.closest('button')) return
    e.preventDefault()
    e.stopImmediatePropagation()
    store.set({ selectedLapN: Number(row.cells[0]!.firstChild!.textContent) })
  }
  const stop = store.subscribe((n) => {
    if (n.session?.laps !== laps || pickedRef(n) !== null || n.cross) return end()
    const sel = inField(n.selectedLapN)
    if (sel !== selected) { selected = sel; now() }
  })
  function end(): void {
    if (running !== me) return
    running = null
    cancelAnimationFrame(frame)
    stop()
    removeEventListener('keydown', onKey, true)
    removeEventListener('click', onClick, true)
    const held = box.contains(document.activeElement) || document.activeElement === document.body
    render(null, box)
    box.remove()
    over.remove()
    slot.classList.remove('racing')
    if (own) view.setMarker = setMarker
    else delete (view as { setMarker?: unknown }).setMarker
    if (map.isConnected) { if (cam) view.rebuild(); view.setMarker(dot) }
    if (held && back?.isConnected) back.focus({ preventScroll: true })
  }
  const me = { end }
  running = me
  addEventListener('keydown', onKey, true)
  addEventListener('click', onClick, true)
  render(<Card s={s} f={f} ui={ui} bind={(r) => { redraw = r }} />, box)
  box.focus({ preventScroll: true })
  if (tall) slot.scrollIntoView({ block: 'nearest' })
  now()
  frame = requestAnimationFrame((at) => { last = at; tick(at) })
}

const ICON = { play: 'M4 2.5v11l9-5.5z', pause: 'M4 2.5h3v11H4zM9 2.5h3v11H9z', follow: 'M8 1v3M8 12v3M1 8h3M12 8h3', again: 'M8 3a5 5 0 1 0 4.8 3.6l-1.5.4A3.5 3.5 0 1 1 8 4.5V7l3.5-3L8 1z', close: 'M3.5 4.6 4.6 3.5 8 6.9l3.4-3.4 1.1 1.1L9.1 8l3.4 3.4-1.1 1.1L8 9.1l-3.4 3.4-1.1-1.1L6.9 8z' }
const Icon = (p: { d: string }) => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={p.d} fill="currentColor" /></svg>

function Card({ s, f, ui, bind }: { s: Session; f: Field; ui: Ui; bind(redraw: () => void): void }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  bind(() => redraw(0))
  const st = ui.state(), sel = ui.selected(), hue = hues(), dur = durationOf(f), words = readout(f, st, sel), out = outLine(f, listedOf(s)), clock = clockLine(f)
  // The rows that fit: the first packs and, always, the selected lap's.
  let [rows, hidden] = rowsOf(f, st, sel)
  if (rows.length > ui.rows) {
    const mine = rows.findIndex((r) => r.selected), keep = rows.slice(0, ui.rows)
    if (mine >= ui.rows) keep[ui.rows - 1] = rows[mine]!
    hidden += rows.length - ui.rows
    rows = keep
  }
  const button = (name: string, d: string, on: () => void) => <button type="button" aria-label={name} title={name} onClick={on}><Icon d={d} /></button>
  return (
    <>
      <div class="race-top">
        <h2>Lap race <span class="tnum">{st.over ? 'final' : `${st.t.toFixed(1)} s`}</span></h2>
        <button type="button" class="race-follow" aria-label="Follow the field" aria-pressed={ui.follows()} aria-keyshortcuts="Shift+R" title={FOLLOW_TIP} onClick={ui.follow}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={ICON.follow} stroke="currentColor" stroke-width="1.5" /><circle cx="8" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
        </button>
        {button('Restart the race', ICON.again, ui.restart)}
        {button(ui.playing() ? 'Pause the race' : 'Run the race', ui.playing() ? ICON.pause : ICON.play, ui.toggle)}
        <button type="button" class="tnum" aria-label={`Race speed ${ui.speed()}×: change`} onClick={ui.faster}>{ui.speed()}×</button>
        {button('End the race (Esc)', ICON.close, ui.end)}
      </div>
      <p>{CAPTION}</p>
      <input type="range" min={0} max={Math.ceil(10 * dur) / 10} step={0.1} value={st.t} aria-label="Race time" aria-valuetext={`${st.t.toFixed(1)} of ${dur.toFixed(1)} s`} onInput={(e) => ui.scrub(Number(e.currentTarget.value))} />
      {f.ranked ? (
        <div class="race-rows" style={{ minHeight: `${(ui.rows + 2) * ROW_PX}px` }}>
          <table>
            <thead><tr><th scope="col">Pack</th><th scope="col">Laps</th><th scope="col">{st.over ? 'Time / interval' : 'To leader'}</th><th scope="col">Spread</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.laps[0]} class={r.selected ? 'on' : undefined}>
                  <td>{r.position}</td>
                  <td>{r.chips.map((n) => { const k = f.laps.findIndex((l) => l.n === n); return <span key={n} class={n === sel ? 'sel' : undefined}><i style={{ background: k < COLOURED_LAPS ? hue[k] : GREY }} />L{n} </span> })}{r.more ? `+${r.more}` : ''}</td>
                  <td>{intervalText(f, r, st.over, lapTime)}</td><td>{spreadText(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {hidden ? <p>{hidden} more pack{hidden === 1 ? '' : 's'}</p> : null}
        </div>
      ) : <p class="race-why">{UNRANKED}</p>}
      {f.ranked && sel !== null ? <p class={`race-sel tnum ${words && words[1] ? (words[1] > 0 ? 'slower' : 'faster') : ''}`}>{words?.[0]}</p> : null}
      {clock ? <p>{clock}</p> : null}
      {out ? <p>{out}</p> : null}
    </>
  )
}
