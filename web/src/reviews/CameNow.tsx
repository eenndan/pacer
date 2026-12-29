// The one thing that was advised last, first on the page after a recording (SRV-97.31): one figure, with what it is against; everything that is held against another lap is a press away. It stood in grey at the end of
// seven bold lines, "you gained about 0.2 s there", over "Too close for GPS to tell" of the same corner.
import type { ComponentChildren } from 'preact'
import { store } from '../app/store'
import type { Session } from '../contracts'
import { Icon } from '../kit/Icon'
import { dayOf } from '../social/dayOf'
import { to } from '../social/routes'
import { listSessions } from '../store/sessions'
import { weatherWas } from '../store/weather'
import './cameNow.css'
import { lasts } from './last'
import { cameOf, type Came } from './today'

/** Told again: of the weather, once it is kept, and once its track or its drift is known. What stands there stays until the new one is in, also where that does not come. Answers with what ends it. */
export function watch(s: Session, tell: (of: Came[] | 'wait') => void): () => void {
  let live = true, last = 0, had = false, { late, place } = store.get()
  const look = (): void => {
    const nth = ++last, mine = (): boolean => live && nth === last, wall = s.stats?.report?.wall
    void listSessions().then((all) => { const r = all.find((x) => x.wall === wall); return r?.driver ? [] : cameOf(s, r?.diary?.conditions, mine, () => { if (mine() && !had) tell('wait') }) })
      .then((got) => { if (!mine()) return; had = !!got.length; tell(got); keep(got[0], wall ?? 0) }, (e) => { console.warn('[came]', e); if (mine() && !had) tell([]) })
  }
  look()
  const off = store.subscribe((x) => { if (x.session === s && (x.late !== late || x.place !== place)) { late = x.late; place = x.place; look() } })
  for (const e of ['pacer-diary', 'pacer-kept']) addEventListener(e, look)
  return () => { live = false; off(); for (const e of ['pacer-diary', 'pacer-kept']) removeEventListener(e, look) }
}
/** Home says it too, until something else is advised (LastSaid.tsx): with its day, for it is read on others. Not before it is known whether it rained; and what was said there of this drive goes when nothing is to be said any more. */
function keep(c: Came | undefined, wall: number): void {
  const day = (t: string): string => t.replace(/\bT?today\b/i, (x) => `${x[0] === 'T' ? 'On' : 'on'} ${dayOf({ createdAt: wall }).on}`)
  void lasts.change('last', (was) => (was && was.at > wall ? was : !c || c.ask ? (was?.at === wall ? undefined : was) : { id: 'last', at: wall, n: c.n, by: c.by, says: day(c.says), tone: tone(c), against: day(c.against || c.more), track: c.track, review: c.review })).catch((e) => console.warn('[came]', e))
}
/** So much of it stands there whole, on two lines of a phone. */
const SHORT = 80
const tone = (c: Came): string => (c.state === 'moved' ? 'gain' : c.state === 'worse' ? 'loss' : 'even')
/** `children`: what follows from it. */
export function CameNow({ s, of, close, children }: { s: Session; of: Came[] | 'wait'; close: (then?: () => void) => void; children?: ComponentChildren }) {
  const c = of === 'wait' ? undefined : of[0]
  if (of === 'wait') return <section class="cn wait" aria-busy="true" aria-label="Did it work?" />
  if (!c) return null
  const go = (href: string) => (e: MouseEvent) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); close(() => { location.hash = href }) }, words = c.own ?? c.words, others = of.slice(1).filter((x) => x.days.length)
  // Judged as dry it was "1.2 s slower there since".
  if (c.ask) return <section class="cn" aria-label="Did it work?"><h3>Did it work? <span>What {c.by} said for C{c.here}</span></h3><p>This is {c.ask.toFixed(1)} s off your best dry lap here. Was the track wet?</p><div class="cn-sky" role="group" aria-label="Was the track wet?">{(['wet', 'damp', 'dry'] as const).map((k) => <button key={k} type="button" class="k-btn small" onClick={() => void weatherWas(s, k).catch((e) => console.warn('[weather]', e))}>{{ wet: 'Wet', damp: 'Damp', dry: 'No, dry' }[k]}</button>)}</div></section>
  return (
    <section class={`cn ${tone(c)}`} aria-label="Did it work?">
      <h3>Did it work? <span>{c.own ? 'What you wanted to try' : `What ${c.by} said`} for C{c.here}</span></h3>
      {words ? <p class="cn-two">“{words}”</p> : null}
      <p class="cn-is"><b>C{c.here}</b> <strong>{c.says}</strong></p>
      {c.against ? <p>{c.against}</p> : null}
      {c.more ? <p>{c.more}</p> : null}
      {c.here !== c.n ? <p>It is C{c.n} on the track’s own map, and in what {c.by} wrote.</p> : null}
      {c.later && !c.own ? <p>{c.by} changed these words after you had driven.</p> : null}
      {children}
      <details class="cn-more"><summary>More on C{c.here}<Icon name="caret-down" size={16} /></summary>
        {words.length > SHORT ? <q>{words}</q> : null}
        {c.did ? <p>{c.did}</p> : null}
        {c.days.length > 1 ? <><h4>Each day against that lap</h4><ul>{c.days.map((d) => <li key={d.on}><b>{d.on}</b><span class={d.gain ? 'gain' : undefined}>{d.says}</span></li>)}</ul></> : null}
        {c.left ? <a href={c.left.href} onClick={go(c.left.href)}>{c.left.says}<Icon name="caret-right" size={16} /></a> : null}
        <a href={to.review(c.review)} onClick={go(to.review(c.review))}>All that {c.by} said<Icon name="caret-right" size={16} /></a>
      </details>
      {others.length ? <details><summary>{others.map((x) => `C${x.here}`).join(' and ')} from before<Icon name="caret-down" size={16} /></summary><ul>{others.map((x) => <li key={x.n}><b>C{x.here}</b><span class={x.state === 'moved' ? 'gain' : undefined}>{x.says}{x.against ? <small>{x.against}</small> : null}</span></li>)}</ul></details> : null}
      <a class="cn-all" href="#/me?progress" onClick={go('#/me?progress')}>All you were told, and what came of it<Icon name="caret-right" size={16} /></a>
    </section>
  )
}
