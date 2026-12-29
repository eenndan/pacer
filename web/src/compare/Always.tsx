// Under a corner in full (WEB-284, WEB-306), and in a sheet of its own: how both drivers go through it on every lap there is of them here, and how the
// quicker drivers do, one lap each.
// In the chunk of Usual.tsx; the figures: passes.ts, habit.ts.
import { ofName } from './names'
import { useState } from 'preact/hooks'
import { U, hundredths, kmh, lapTime } from '../app/format'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { to } from '../social/routes'
import { type Pass, type Table, DRIVERS_MOST, passOf, quickerLaps, theirLaps } from './passes'
import { AGREE, LAPS_MOST, byMin, minLevel, spreadOf, tally, unusual, unusualSays } from './habit'
import { compareHref } from './href'
import { nameOf } from './names'
import { filmed, playPass } from './playPass'
import { slower } from './say'
import { type Slot, type Studio, useStudio } from './store'
import { type CornerCard, partLevel } from './types'
import './Always.css'

/** Whose passes are shown, each beside the other's lap: both drivers', the reference first; of two laps of one driver theirs once. */
function whose(slots: readonly Slot[], focus: number): { them: number; base: number | null }[] {
  const one = !focus || slots[0]!.post.author.id === slots[focus]!.post.author.id || (slots[0]!.post.mine && slots[focus]!.post.mine)
  return one ? [{ them: focus, base: null }] : [{ them: 0, base: focus }, { them: focus, base: 0 }]
}
/** Whose quicker drivers are looked for: my lap, where its class and conditions are known; with none of mine here, the slower of the two. */
function ahead(slots: readonly Slot[], focus: number): number | null {
  const mine = [focus, ...slots.keys()].filter((i) => slots[i]!.post.mine)
  return mine.length ? mine.find((i) => !slots[i]!.local) ?? null : slots[focus]!.post.lapTimeS > slots[0]!.post.lapTimeS ? focus : 0
}

/** What the grey is. */
const NEAR = (passes: readonly Pass[], base: Pass): string => `Grey: level, nearer than ${kmh(levelAmong(passes, base), 1)} ${U.speed}`
/** What the least known of them asks for. */
const levelAmong = (passes: readonly Pass[], base: Pass): number => Math.max(...passes.map((p) => minLevel(p, base)))
const pct = (v: number): string => `${(100 * v).toFixed(2)}%`
/** The slowest point of each pass on one scale of speed. The grey is what GPS cannot tell from the lap they are held against. */
function Strip(props: { passes: readonly Pass[]; on?: Pass | null; ink?: number; base: Pass | null; baseInk: number; baseName: string; /** A press plays the pass nearest to it. */ play?: (p: Pass) => void }) {
  const { passes, base } = props, level = base ? levelAmong(passes, base) : 0, v = [...passes, ...(base ? [base] : [])].map((p) => p.min), mid = (Math.min(...v) + Math.max(...v)) / 2, half = Math.max(1.5, (Math.max(...v) - Math.min(...v)) / 2) * 1.15
  const at = (x: number) => (x - mid + half) / (2 * half), last: number[] = [], rows = [...passes].sort((a, b) => a.min - b.min).map((p) => {
    // Beside one another where they would lie on one another.
    let row = 0
    while (row < 7 && at(p.min) - (last[row] ?? -1) < 0.045) row++
    last[row] = at(p.min)
    return { p, row }
  }), high = Math.max(...rows.map((r) => r.row)) + 1
  const near = (e: MouseEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect(), x = e.clientX - box.left, y = box.bottom - e.clientY, far = (r: (typeof rows)[number]) => Math.hypot(at(r.p.min) * box.width - x, r.row * 16 + 10 - y)
    const to = [...rows].sort((a, b) => far(a) - far(b))[0]
    if (to && far(to) < 28) props.play!(to.p)
  }
  return (
    <div class="hb-strip" data-slot={props.ink} role="img" aria-label={`Slowest point: ${rows.map(({ p }) => kmh(p.min)).join(', ')} ${U.speed}${base ? `; ${props.baseName}: ${kmh(base.min)}` : ''}`}>
      <div class={props.play ? 'hb-dots go' : 'hb-dots'} onClick={props.play && near} style={{ height: `${high * 16 + 8}px` }}>
        {base ? <><i class="hb-band" style={{ left: pct(Math.max(0, at(base.min - level))), right: pct(Math.max(0, 1 - at(base.min + level))) }} /><i class="hb-base" data-slot={props.baseInk} style={{ left: pct(at(base.min)) }} /></> : null}
        {rows.map(({ p, row }) => <i key={p.post.id} class={p === props.on ? 'hb-dot on' : 'hb-dot'} style={{ left: pct(at(p.min)), bottom: `${row * 16 + 4}px` }} />)}
      </div>
      <p class="hb-scale tnum"><span>{kmh(mid - half)}</span>{base ? <b data-slot={props.baseInk} style={{ left: pct(Math.min(0.8, Math.max(0.2, at(base.min)))) }}>{props.baseName} {kmh(base.min)}</b> : null}<span>{kmh(mid + half)} {U.speed}</span></p>
    </div>
  )
}
/** Speed through the corner, every pass on the reference's places. */
function Traces(props: { st: Studio; c: CornerCard; passes: readonly Pass[]; on: Pass; ink: number; base: Pass | null; baseInk: number }) {
  const { passes, on, base } = props, n = on.speed.length - 1, [a, b] = props.st.stretchOf(props.c.part), i0 = Math.max(0, Math.floor(a * n)), i1 = Math.min(n, Math.ceil(b * n))
  const all = [...passes, ...(base ? [base] : [])].map((p) => p.speed.slice(i0, i1 + 1)), hi = Math.max(...all.flat()), lo = Math.min(...all.flat()), span = hi - lo || 1
  const line = (p: Pass) => p.speed.slice(i0, i1 + 1).map((v, i) => `${i ? 'L' : 'M'}${((300 * i) / (i1 - i0)).toFixed(1)} ${(96 - (92 * (v - lo)) / span).toFixed(1)}`).join('')
  return (
    <div class="hb-plot" role="img" aria-label={`Speed through C${props.c.n} on each lap`}>
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true" data-slot={props.ink}>
        <line class="hb-apex" x1={(300 * (props.c.apex * n - i0)) / (i1 - i0)} x2={(300 * (props.c.apex * n - i0)) / (i1 - i0)} y1="0" y2="100" />
        {passes.filter((p) => p !== on).map((p) => <path key={p.post.id} class="hb-more" d={line(p)} />)}
        <path class="hb-on" d={line(on)} />
        {base ? <path class="hb-own" data-slot={props.baseInk} d={line(base)} /> : null}
      </svg>
      <span class="hb-hi tnum">{kmh(hi)}</span><span class="hb-lo tnum">{kmh(lo)}</span>
    </div>
  )
}
const Count = (props: { n: number; of: number; children: string }) => <p class="hb-n"><b class="tnum">{props.n} of {props.of}</b><span>{props.children}</span></p>

const FIRST = 5
/** The passes, the quickest first, each to be played beside the reference (WEB-333). */
function Passes(props: { passes: readonly Pass[]; on: Pass; ref_: Pass | null; name: string; play: (p: Pass) => void }) {
  const { passes, on, ref_, name } = props, [open, show] = useState(false), all = [...passes].sort((a, b) => a.ms - b.ms), best = all[0]!, by = on.ms - best.ms, told = by >= partLevel({ level: [on.level, best.level] })
  return <>
    <div class="hb-best"><button type="button" class="k-btn small" onClick={() => props.play(best)}><Icon name="play" fill size={16} />{name === 'You' ? 'Your' : `${name}'s`} best here</button>
      <span class="k-meta">{best.key === ref_?.key ? 'It is the reference' : best === on ? 'It is this lap' : told ? `${hundredths(by)} s quicker than this lap` : 'Level with this lap'}</span></div>
    <ul class="hb-list" aria-label={`${name}: each pass`}>{all.slice(0, open ? all.length : FIRST).map((p) => {
      const d = ref_ && p.key !== ref_.key ? p.ms - ref_.ms : null, even = d !== null && Math.abs(d) < partLevel({ level: [p.level, ref_!.level] }), film = filmed(p)
      return <li key={p.key}>
        <b class="tnum">{lapTime(p.post.lapTimeS)}<small>{[p === on ? 'This lap' : '', film ? '' : 'No film here'].filter(Boolean).join(' \u00b7 ')}</small></b>
        <span class="tnum" data-is={d === null || even ? 'level' : d < 0 ? 'gain' : 'loss'}>{d === null ? 'Reference' : even ? 'Level' : `${d > 0 ? '+' : '\u2212'}${hundredths(d)} s`}</span>
        {d === null ? null : <button type="button" class="k-btn small" onClick={() => props.play(p)} aria-label={`Play the pass of the ${lapTime(p.post.lapTimeS)}${film ? '' : ', without a film'}`}><Icon name="play" fill size={16} />Play</button>}
      </li>
    })}</ul>
    {all.length > FIRST ? <button type="button" class="k-btn small" aria-expanded={open} onClick={() => show(!open)}>{open ? 'Fewer' : `All ${all.length}`}</button> : null}
  </>
}
function Theirs(props: { t: Table; st: Studio; c: CornerCard; them: number; base: number | null; close?: () => void }) {
  const { t, c, them, base } = props, d = useLive(() => theirLaps(t, them, base ?? them), [t.answer, them, base]).data
  const on = passOf(t, them, c), own = base === null ? null : passOf(t, base, c)
  if (!d || !on) return null
  const post = t.slots[them]!.post, name = nameOf(post), passes = [on, ...d.at(c, t.answer.parts[c.part]!)], n = passes.length, than = base === null ? '' : nameOf(t.slots[base]!.post), says = own && tally(passes, own), s = spreadOf(passes), odd = unusual(on, passes.slice(1))
  const play = (p: Pass) => { props.close?.(); void playPass(props.st, c, p.key) }
  return (
    <section class="hb-part" aria-label={ofName(name, `laps in C${c.n}`)}>
      <header><Avatar user={post.author} size={28} /><h3>{name}</h3><span class="k-meta">{n === 1 ? '1 lap here' : d.there > LAPS_MOST ? `${n} laps, evenly from ${d.there}` : `${n} laps here`}</span></header>
      {n === 1 ? <p class="hb-one">One pass: no telling whether it is a habit.</p> : <>
        {odd ? <p class="hb-odd">{unusualSays(name, odd, d.there)}.</p> : null}
        <Traces st={props.st} c={c} passes={passes} on={on} ink={them} base={own} baseInk={base ?? 0} />
        <Strip passes={passes} on={on} ink={them} base={own} baseInk={base ?? 0} baseName={than} play={play} />
        {says ? <><Count n={says.faster} of={n}>{`quicker than ${than === 'You' ? 'you' : than} at the slowest point`}</Count><Count n={says.quicker} of={n}>quicker through the corner</Count></> : null}
        <p class="k-meta">{s.level ? `About ${kmh((s.lo + s.hi) / 2)} ${U.speed} at the slowest point each time` : `${kmh(s.lo)} to ${kmh(s.hi)} ${U.speed} at the slowest point`}{own ? ` · ${NEAR(passes, own)}` : ''}</p>
        <Passes passes={passes} on={on} ref_={passOf(t, 0, c)} name={name} play={play} />
      </>}
    </section>
  )
}

function Quicker(props: { t: Table; c: CornerCard; i: number }) {
  const { t, c, i } = props, d = useLive(() => quickerLaps(t, i), [t.answer, i]).data, own = passOf(t, i, c), [open, show] = useState(false)
  const all = d && own ? d.at(c, t.answer.parts[c.part]!).sort((a, b) => b.min - a.min) : []
  if (!d || !own || all.length < AGREE) return null
  const x = t.slots[i]!, name = nameOf(x.post), of = all.length, n = tally(all, own).faster
  return (
    <section class="hb-part" aria-label={`Quicker laps in C${c.n}`}>
      <header><h3>Quicker laps</h3><span class="k-meta">{x.post.vehicleClass}, {x.post.conditions.toLowerCase()}, one lap per driver{d.there > DRIVERS_MOST ? `, the ${of} nearest` : ''}</span></header>
      <Count n={n} of={of}>{`quicker than ${name === 'You' ? 'yours' : `${name}'s`} at the slowest point`}</Count>
      <Strip passes={all} base={own} baseInk={i} baseName={name} />
      <p class="k-meta">{NEAR(all, own)}</p>
      <ul class="hb-list">{all.slice(0, open ? of : FIRST).map((p) => {
        const by = byMin(p, own)
        return (
          <li key={p.post.id}>
            <a href={to.user(p.post.author.handle)} aria-label={`${p.post.author.name}'s profile`}><Avatar user={p.post.author} size={32} /></a>
            <b>{p.post.author.name}</b><span class="tnum" data-is={by ? (by > 0 ? 'gain' : 'loss') : 'level'}>{by ? `${by > 0 ? '+' : '−'}${slower(p.min, own.min)} ${U.speed}` : 'Level'}</span>
            <a class="k-btn small" href={`${compareHref(x.key, p.post.id)}?p=c${c.n}`} aria-label={`Watch both in C${c.n}: ${p.post.author.name}`}><Icon name="play" fill size={16} />Watch</a>
          </li>
        )
      })}</ul>
      {of > FIRST ? <button type="button" class="k-btn small" aria-expanded={open} onClick={() => show(!open)}>{open ? 'Fewer' : `All ${of}`}</button> : null}
    </section>
  )
}

export default function Always(props: { st: Studio; corner: CornerCard; /** Its title is another's: a sheet's. */ bare?: boolean; /** Shuts that sheet. */ close?: () => void }) {
  const { st, corner: c } = props, slots = useStudio(st, (s) => s.slots), answer = useStudio(st, (s) => s.answer), outline = useStudio(st, (s) => s.outline), focus = useStudio(st, (s) => s.focus)
  if (!answer || answer.laps.length !== slots.length || slots.some((x) => !x.tele)) return null
  const t = { slots, answer, outline }, i = ahead(slots, focus)
  return <div class="hb">{props.bare ? null : <h3 class="hb-top">Every lap through C{c.n}</h3>}{whose(slots, focus).map((w) => <Theirs key={slots[w.them]!.key} t={t} st={st} c={c} them={w.them} base={w.base} close={props.close} />)}{i === null ? null : <Quicker t={t} c={c} i={i} />}</div>
}
