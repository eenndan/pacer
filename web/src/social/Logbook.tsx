// WEB-172: two panels of the library, fetched when one is asked for: the chart of best laps at a track over time (studio/library_dialog.py's, by
// analysis/pbChart.ts's rules and words), and the tracks the user saved (studio/track_dialog.py).

import { focusBack } from '../kit/back'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import './logbook.css'
import { gap, lapTime } from '../app/format'
import { store } from '../app/store'
import { bestOne, bothWays, byDay, dayTicks, level, oneWay, pbChart, wayWord, type PbChart, type PbSession } from '../analysis/pbChart'
import { type Circuit, NAME_MAX, NoTrack, builtIn, circuits, putCircuit, removeCircuit, renameCircuit } from '../store/tracks'
import { type SessionRecord, nameOf } from '../store/sessions'
import { drivenAt, pbOf } from './libraryWork'
import { Empty } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Poster } from './LibraryCard'
import { day, plural } from './ui'

interface Props { what: 'chart' | 'tracks'; recs: SessionRecord[]; track: string; onDone: () => void; /** To the runs of a point's day. */ onDay?: (r: SessionRecord) => void }
export default function Logbook(p: Props) {
  return p.what === 'chart' ? <Charts {...p} /> : <Tracks {...p} />
}

function Charts({ recs, track, onDay }: Props) {
  const all = recs.map(pbOf), ways = bothWays(all, track) ? [1, -1] : [0], name = new Map(recs.map((r) => [r.id, nameOf(r)]))
  const them = recs.filter((r) => r.driver), who = new Set(them.map((r) => r.driver))
  return <>{ways.map((w) => <Chart key={w} all={all} track={track} way={w} name={name} others={them.length && ways.length < 2 ? `without ${who.size > 1 ? 'your friends’' : `${them[0]!.driver}’s`} ${them.length}` : ''} onPoint={(id) => { const r = recs.find((x) => x.id === id); if (r) if (onDay) onDay(r); else void import('./Library').then((m) => m.seek(r)) }} />)}</>
}

const H = 190, LEFT = 62, RIGHT = 10, TOP = 12, FOOT = 26, DAY_S = 86400
/** Lap times on the axis: 3 to 6 of them, at round steps. */
function yTicks([lo, hi]: [number, number]): number[] {
  const step = [0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600].find((s) => (hi - lo) / s <= 5) ?? 1800, out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v)
  return out
}
/** Months, or years, that fit; each at its first day. */
function monthTicks([a, b]: [number, number], w: number, label: number): [x: number, text: string][] {
  const from = new Date(a * 1000), all: [number, string][] = []
  for (let m = from.getUTCFullYear() * 12 + from.getUTCMonth() + 1; ; m++) {
    const x = Date.UTC(Math.floor(m / 12), m % 12) / 1000
    if (x > b) break
    all.push([x, new Date(x * 1000).toISOString().slice(0, 7)])
  }
  const every = Math.max(1, Math.ceil(label / Math.max(1, (w * 30.4 * DAY_S) / (b - a)))), step = [1, 2, 3, 6, 12, 24, 60, 120].find((s) => s >= every) ?? 120
  return all.filter(([, t]) => ((Number(t.slice(0, 4)) * 12 + Number(t.slice(5)) - 1) % step) === 0)
}
const dated = (d: string): string => day(Date.parse(`${d}T12:00`))
function Chart({ all, track, way, name, others, onPoint }: { all: PbSession[]; track: string; way: number; name: Map<string, string>; others: string; onPoint: (id: string) => void }) {
  const [rows, called] = oneWay(all, track, way), c: PbChart = pbChart(rows, called), box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, label: 80 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => { const g = document.createElement('canvas').getContext('2d')!; g.font = getComputedStyle(el).font; setSize({ w: el.clientWidth, label: g.measureText('0000-00-00').width + 8 }) }
    fit()
    const o = new ResizeObserver(fit)
    o.observe(el)
    return () => o.disconnect()
  }, [c.empty])
  const w = Math.max(0, size.w - LEFT - RIGHT), h = H - TOP - FOOT, x = (v: number) => LEFT + ((v - c.x[0]) / (c.x[1] - c.x[0])) * w, y = (v: number) => TOP + (1 - (v - c.y[0]) / (c.y[1] - c.y[0])) * h
  const days: [number, string][] = byDay(c) ? dayTicks(c, w, size.label).map((d) => [(d + 0.5) * DAY_S, new Date(d * DAY_S * 1000).toISOString().slice(0, 10)]) : monthTicks(c.x, w, size.label)
  const best = Math.min(...c.points.map((p) => p.y)), title = c.title.split(' — ')
  // SRV-100: whether one got quicker, over all of it: the first day's best and the best.
  const day1 = c.points.filter((p) => p.date === c.points[0]!.date), won = c.empty ? 0 : Math.min(...day1.map((p) => p.y)) - best, came = won > 0 && !level(won) ? `${won.toFixed(2)} s quicker than on the first day, ${dated(day1[0]!.date)}` : ''
  // Of the desktop's summary, which stands elsewhere there, only what the title does not say already.
  const more = [/\((\d{4}-\d\d-\d\d)\)/.exec(c.summary)?.[1]?.replace(/^.*$/, dated), came, { off: 'the last run was slower', level: 'the last run as good', improving: 'the last run the best' }[/(off|level|improving)(?: with)?(?: your PB)?$/.exec(c.summary)?.[1] ?? ''], c.empty ? '' : others].filter(Boolean).join('  ·  ')
  return (
    <figure class="pb-chart" data-way={way ? wayWord(way) : undefined}>
      <figcaption>{called.startsWith(track) || title[1]?.startsWith(track) ? <><b class="k-head">{track}</b><span class="k-meta">{title[0]}: {title.slice(1).join(' — ').slice(track.length).trim().replace(/^\((.*?)\)/, '$1')}</span></> : <><b>{title[0]} — </b>{title.slice(1).join(' — ')}</>}{more ? <span class="k-meta" title={c.summary}>best on {more}</span> : null}</figcaption>
      {c.empty ? <p class="k-meta pb-none">{c.empty}</p> : (
        <div ref={box}>
          {w > 0 ? (
            <svg width={size.w} height={H} role="group" aria-label={c.title}>
              {yTicks(c.y).map((v) => <g key={v}><line x1={LEFT} x2={size.w - RIGHT} y1={y(v)} y2={y(v)} /><text x={LEFT - 6} y={y(v)} dy=".35em" text-anchor="end">{lapTime(v).replace(/00$/, '')}</text></g>)}
              {days.map(([v, t]) => { const at = x(v), half = size.label / 2 - 4; return <text key={t} x={Math.min(size.w - half, Math.max(half, at))} y={H - 8} text-anchor="middle">{t}</text> })}
              <polyline points={c.points.map((p) => `${x(p.x)},${y(p.y)}`).join(' ')} />
              {c.points.map((p) => {
                const said = `${p.date}: ${lapTime(p.y)}${p.y === best ? ', the best here' : `, ${gap(p.y - best)} s`}${p.pb ? ', a PB' : ''}${p.wet ? ', wet' : ''} — ${name.get(p.id)}`
                return (
                  <a key={p.id} href="#/library" aria-label={said} data-point={p.id} onClick={(e) => { e.preventDefault(); const li = document.querySelector<HTMLElement>(`.lib-grid > [data-id="${CSS.escape(p.id)}"]`); if (!li) return onPoint(p.id); li.scrollIntoView({ block: 'center' }); li.querySelector<HTMLElement>('.lib-poster')?.focus({ preventScroll: true }) }}>
                    <title>{said}</title>
                    <circle class="hit" cx={x(p.x)} cy={y(p.y)} r="12" />
                    {p.pb ? <circle class="ring" cx={x(p.x)} cy={y(p.y)} r="8" /> : null}
                    <circle class={p.wet ? 'dot wet' : 'dot'} cx={x(p.x)} cy={y(p.y)} r="4" />
                  </a>
                )
              })}
            </svg>
          ) : null}
        </div>
      )}
    </figure>
  )
}

function Tracks({ recs, onDone, onDay }: Props) {
  const [all, set] = useState<Circuit[] | null>(null), [naming, name] = useState(''), [gone, setGone] = useState<Circuit | null>(null), [said, say] = useState(''), box = useRef<HTMLElement>(null)
  const load = () => circuits().then(set, () => { set([]); say("Your tracks couldn't be read.") })
  useEffect(() => { void load(); const on = () => { if (!document.hidden && !document.querySelector('.your-tracks form')) void load() }; document.addEventListener('visibilitychange', on); addEventListener('pacer-restored', on); return () => { document.removeEventListener('visibilitychange', on); removeEventListener('pacer-restored', on) } }, [])
  const failed = (e: unknown) => { if (!(e instanceof NoTrack)) console.error(e); say(e instanceof NoTrack ? e.message : "That wasn't kept: this browser's store refused it. Try again.") }
  const back = (sel: string, of: Element | null = box.current) => queueMicrotask(() => focusBack(box.current?.querySelector(sel) ?? box.current, of, {}))
  const rename = (old: string) => (e: SubmitEvent) => {
    e.preventDefault()
    say('')
    const form = e.currentTarget as HTMLFormElement
    renameCircuit(old, String(new FormData(form).get('name'))).then(async (now) => {
      const { session: s, late } = store.get()
      if (s?.track.name === old) { s.track = { ...s.track, name: now }; store.set({ late: (late ?? 0) + 1 }) }
      name('')
      back(`[data-track="${CSS.escape(old)}"] button`, form)   // the form goes now, the new name comes with the list
      await load()
      onDone()
      back(`[data-track="${CSS.escape(now)}"] button`, null)
    }, failed)
  }
  const drop = (c: Circuit) => { const from = document.activeElement; say(''); removeCircuit(c.name).then(async () => { setGone(c); await load(); back('.track-undo', from) }, failed) }
  return (
    <section class="your-tracks" aria-label="Your tracks" ref={box} tabIndex={-1}>
      <div role="status">
        {gone ? <p>{builtIn(gone.name) ? `Put Pacer's own line for ${gone.name} back.` : `Deleted ${gone.name}. Your recordings keep their lap times and their best under this name.`} <button type="button" class="k-btn small track-undo" onClick={() => { const c = gone; setGone(null); putCircuit(c).then(load, () => { say(`${c.name} couldn't be put back: a track of that name was saved meanwhile.`); void load() }) }}>Undo</button></p> : null}
      </div>
      {said ? <p class="soc-err" role="alert">{said}</p> : null}
      {all && !all.length && !gone ? <Empty icon="map-trifold" title="No track saved yet" line="Open a recording and press Name the track at its head: Pacer then knows the next ones there." /> : null}
      {all?.length ? (
        <ul>
          {all.map((c) => { const top = bestOne(recs.filter((x) => x.track === c.name).map(pbOf))?.id, r = recs.find((x) => x.id === top); return (
            <li key={c.name} data-track={c.name}>
              {naming === c.name ? (
                <form class="lib-name" onSubmit={rename(c.name)} onKeyDown={(e) => { if (e.key === 'Escape') { name(''); back(`[data-track="${CSS.escape(c.name)}"] button`) } }}>
                  <input name="name" aria-label={`Name of ${c.name}`} maxLength={NAME_MAX} defaultValue={c.name} autocomplete="off" ref={(i) => { if (i && !i.dataset.on) { i.dataset.on = '1'; i.focus(); i.select() } }} />
                  <button type="submit" class="k-btn primary">Save</button>
                  <button type="button" class="k-btn" onClick={() => { name(''); back(`[data-track="${CSS.escape(c.name)}"] button`) }}>Cancel</button>
                </form>
              ) : (
                <>
                  {r ? <span class="track-art"><Poster rec={r} foot={0} /></span> : <span class="track-art none"><Icon name="map-pin" /></span>}
                  <p><b>{c.name}</b>{r?.fastestS ? <a href="#/library" onClick={(e) => { e.preventDefault(); onDay?.(r) }}>Your best {lapTime(r.fastestS)}, {day(drivenAt(r))}</a> : null}<span class="k-meta">{plural(recs.filter((r) => r.track === c.name).length, 'recording')} · {c.sectors?.length ? plural(c.sectors.length, 'sector line') : 'no sector lines'} · saved {day(c.savedAt)}{builtIn(c.name) ? ' · over Pacer’s own line' : ''}</span></p>
                  <span class="track-acts">
                    {builtIn(c.name) ? null : <button type="button" class="k-icon-btn" aria-label={`Rename ${c.name}`} onClick={() => { say(''); name(c.name) }}><Icon name="pencil-simple" size={20} /></button>}
                    <button type="button" class="k-icon-btn" aria-label={`Delete ${c.name}`} title="Recordings you make there are no longer known by it. Your recordings keep their lap times and their best under this name." onClick={() => drop(c)}><Icon name="trash" size={20} /></button>
                  </span>
                </>
              )}
            </li>
          ) })}
        </ul>
      ) : null}
    </section>
  )
}
