// The card for the next session (WEB-282): one to three corners, each with the other driver's picture there, the measured difference and the driver's own
// words. To be read at arm's length: a corner to a swipe on a phone, side by side on a computer, all on one sheet of paper.
import { LANG } from '../kit/lang'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { whoReads } from '../community/reader'
import { useLive } from '../community/use'
import { measured, momentOf, type Measured, type Own, type Shown, type Since } from '../compare/cardMeasure'
import { nameOf } from '../compare/names'
import { Avatar } from '../kit/Avatar'
import { Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { DeltaPill, LapTime } from '../kit/marks'
import { change, toGo } from '../compare/cardSay'
import { gently } from '../kit/theme'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { Taken } from '../place/DrawnPicture'
import { api } from '../social/api'
import { to } from '../social/routes'
import { artOf } from '../social/LibraryCard'
import { drivenAt, kept, look } from '../social/libraryWork'
import { lineOf, useMedia } from '../social/ui'
import { trackAt } from '../store/sessions'
import { atOnce } from '../community/store'
import { allCards, CARDS, drop, putBack, WORDS, write, type Card } from '../store/card'
import { isSample } from '../world/poster'
import type { Slot } from '../compare/store'
import type { PageProps } from './index'
import './card.css'

const day = (ms: number) => new Date(ms).toLocaleDateString(LANG, { day: 'numeric', month: 'short' }), oops = (e: unknown) => void toast(lineOf(e), { bad: true })

/** Another lap of one's own may be on it too. */
const nameFor = ({ post, local }: Slot): string => (post.mine ? (local ? post.caption : 'Your other lap') : nameOf(post))
/** The other driver at the apex: the frame out of their lap's film; without one, and until it is there, their line through the corner. */
function Picture({ x }: { x: Shown }) {
  const vs = x.vs!, { post } = vs, name = nameFor(vs), el = useRef<HTMLCanvasElement>(null), [frame, set] = useState<HTMLCanvasElement | null>(null)
  useMedia(post)
  const m = momentOf(x), { trace } = post, n = trace.x.length - 1, a = Math.max(0, Math.floor((x.from - 0.02) * n)), b = Math.min(n + 1, Math.ceil((x.to + 0.02) * n) + 1), cut = (v: readonly number[]) => v.slice(a, b)
  useEffect(() => { if (frame && el.current) { el.current.width = frame.width; el.current.height = frame.height; el.current.getContext('2d')!.drawImage(frame, 0, 0) } }, [frame])
  return (
    <figure class="nc-pic" data-theme="dark">
      {frame ? <canvas ref={el} role="img" aria-label={`${name} at the apex of C${x.n}`} /> : <TrackArt line={{ x: cut(trace.x), y: cut(trace.y), speed: cut(trace.speed) }} piece foot={0.2} width={9} label={`${name}'s line through C${x.n}`} />}
      {m && !frame ? <Taken url={m.url} s={m.s} w={1280} onFrame={set} /> : null}
      <figcaption><Avatar user={post.author} size={32} /><b>{name}</b><LapTime s={post.lapTimeS} />{isSample(post) ? <span class="k-tag">Sample</span> : null}</figcaption>
    </figure>
  )
}
/** Where on the track it is, of a corner that is held against nobody's lap: "C4 Right" told nobody at the track which one that is (SRV-100). The line is that of my last recording there. */
function OnTrack({ card, x }: { card: Card; x: Shown }) {
  const { c } = x, at = c.spot ?? (c.base ? (c.base.enter + c.base.exit) / 2 : null), [line, set] = useState<ReturnType<typeof artOf>>(null)
  useEffect(() => {
    let live = true
    void kept().then(async (all) => {
      const there = all.filter((k) => k.rec.cached && (card.home ? !trackAt(k.rec) : (trackAt(k.rec) ?? 'My track').trim().toLowerCase() === card.name.trim().toLowerCase())).sort((a, b) => drivenAt(b.rec) - drivenAt(a.rec))
      let k: (typeof there)[number] | undefined = there[0]
      // Which of the recordings of no name are of this one, their fixes say.
      if (card.home) { const [{ liesAt }, { loadCached }] = await Promise.all([import('../store/cardFor'), import('../store/sessions')]); k = undefined; for (const o of there.slice(0, 6)) { const s = (await loadCached(o.rec.id, true))?.session; if (s && liesAt(card, s.raw)) { k = o; break } } }
      if (!k) return
      await look(k.rec)
      if (live) set(artOf(k.rec))
    }).catch((e) => console.warn('[card]', e))
    return () => { live = false }
  }, [card.name])
  return line && at !== null ? <figure class="nc-pic nc-map" data-theme="dark"><TrackArt line={line} at={at} label={`C${x.n} on the track`} /></figure> : null
}
const tone = (s: number, even: boolean) => (even ? 'even' : s < 0 ? 'gain' : 'loss')
/** Of the lap that came after, as after a review (reviews/Answer.tsx). Both figures are of one lap beside one lap and level by the
 *  limits of two laps, as in Compare (docs/DECISIONS.md WEB-334.1); the usual pass has its own (WEB-322.1). */
const After = ({ of, vs, name, was }: { of: Since; vs: string; name: string; was: boolean }) => (
  <a class="nc-next" href={`${to.compare(vs, of.x.key)}?p=c${of.n}`}>
    <span>Your lap since, {day(of.at)}</span>
    <b class={of.s === null ? 'even' : tone(of.s, Math.abs(of.s) < of.level)}>{of.s === null ? 'You: not measured' : `You: ${change(of.s, Math.abs(of.s) < of.level)}`}</b>
    {of.left === null || of.s === null ? null : <span class="nc-left">{toGo(of.left, of.leftLevel, name, was)}</span>}
    {of.why ? <small>{of.why}</small> : null}
  </a>
)
/** Of my usual pass there, on a later recording. */
function Usual({ of: { at, o, why } }: { of: Own }) {
  const moved = o.kind === 'improved' || o.kind === 'slower', now = o.now
  return (
    <div class="nc-next">
      <span>Your usual pass since, {day(at)}</span>
      <b class={o.kind === 'improved' ? 'gain' : o.kind === 'slower' ? 'loss' : 'even'}>{moved || o.kind === 'unchanged' ? `Usually: ${change(o.delta ?? 0, !moved)}` : "Can't say"}</b>
      <small>{o.delta !== null && now ? `${o.item.median.toFixed(2)} → ${now.median.toFixed(2)} s${now.best === undefined ? '' : `, best ${now.best.toFixed(2)} s`}` : why}</small>
    </div>
  )
}
/** What is typed there, until the card has it: in the very moment, and past the tab (SRV-97.39). `over`: what the card had then. Where that was written anew since, both stand, as far as there is room: nobody knows here which is meant. */
const typed = atOnce<{ id: string; t: string; over: string }>(CARDS)
const draft = (id: string, has: string): string | null => { const d = typed.get(id); if (!d || d.over === has || d.t.includes(has)) return d?.t ?? null; const both = `${has} ${d.t}`; return has.includes(d.t.trim()) || both.length > WORDS ? null : both }
function Words({ card, x }: { card: Card; x: Shown }) {
  const [text, set] = useState(() => draft(x.c.id, x.c.words ?? '') ?? x.c.words ?? ''), kept = useRef(x.c.words ?? ''), now = useRef(text)   // set as it is typed, not as it is drawn: a page that goes in between took the old text for the last, and dropped the draft
  const has = useRef(x.c.words ?? ''), wrote = useRef(text !== (x.c.words ?? '')), hold = (id: string, t: string | null): void => { if (t !== null) { wrote.current = true; typed.put({ id, t, over: has.current }) } else if (wrote.current || typed.get(id)?.over !== has.current) { wrote.current = false; typed.drop(id) } /* else it is of another tab, which is at it */ }
  const going = useRef(0), [done, say] = useState(false)   // nothing said that it was kept, and one went to look (SRV-101)
  // The draft goes when the store has the words, and not while they are on their way: a reload undoes a write that is not done.
  const save = () => { const t = now.current; if (t.trim() === kept.current.trim()) { if (!going.current) hold(x.c.id, null); return } const was = kept.current; kept.current = t; going.current++; write(card, x.c.id, t).then(() => { going.current--; has.current = t.trim(); if (now.current !== t) hold(x.c.id, now.current) /* what was typed since is over these words by now */; if (now.current === t) { hold(x.c.id, null); say(!!t.trim()) } }, (e) => { going.current--; kept.current = was; say(false); oops(e) }) }
  // Written in another tab meanwhile, and not here: what stood here was put over it with the next letter.
  useEffect(() => { const w = has.current = x.c.words ?? ''; if (going.current || now.current.trim() !== kept.current.trim() || w.trim() === kept.current.trim()) return; kept.current = now.current = w; set(w) }, [x.c.words])
  useEffect(() => { const t = setTimeout(save, 500); return () => clearTimeout(t) }, [text])
  useEffect(() => { const hide = () => { if (document.hidden) save() }; document.addEventListener('visibilitychange', hide); addEventListener('pagehide', save); return () => { document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', save); save() } }, [])
  return <><textarea class="nc-words" rows={2} maxLength={WORDS} value={text} placeholder="In your own words" aria-label={`C${x.n} in your own words`} onInput={(e) => { if (!e.currentTarget.value.trim()) say(false); hold(x.c.id, now.current = e.currentTarget.value); set(now.current) }} onBlur={save} /><small class="nc-kept" role="status">{done ? 'Saved. Only you see it.' : ''}</small><p class="nc-said" aria-hidden="true">{text}</p></>
}
function One({ card, x, of }: { card: Card; x: Shown; of: Measured }) {
  const { c } = x, own = of.own.get(c.id), base = own && own.o.delta !== null ? own.o.item : c.base, rival = of.rival.get(c.id), [busy, wait] = useState(false), usual = base ? <>Your usual <b class="tnum">{base.median.toFixed(2)} s</b>{base.best === undefined ? '' : <>, best <b class="tnum">{base.best.toFixed(2)} s</b></>}</> : null, off = () => void drop(card, c.id).then(() => toast(`C${x.n} is off your next session`, { action: { label: 'Undo', run: () => void putBack(card, c).catch(oops) } }), oops)
  return (
    <li class={`nc-one ${x.vs ? '' : 'alone'}`} aria-label={`C${x.n}`}>
      {x.vs ? <Picture x={x} /> : <OnTrack card={card} x={x} />}
      <div class="nc-in">
        <header><h2>C{x.n}</h2><span>{x.turn}</span>
          {x.s !== null ? <DeltaPill s={x.s} level={x.level} size="l" class="nc-by" /> : null}</header>
        {usual ? <p class="nc-beat">{usual}</p> : null}
        {x.tip ? <p class="nc-says">{x.vs && !x.vs.post.mine ? <small>To try, as {nameFor(x.vs).split(' ')[0]} does</small> : <small>To try</small>}{x.tip}</p> : null}{x.says && (!x.tip || x.s === null) ? <p class={x.tip ? 'nc-beat' : 'nc-says'}>{x.says}</p> : null}
        <Words card={card} x={x} />
        {x.next && x.vs ? <After of={x.next} vs={x.vs.key} name={x.vs.post.mine ? nameFor(x.vs).replace(/^Your/, 'your') : nameFor(x.vs).split(' ')[0]!} was={x.s !== null && x.s >= x.level} /> : null}
        {own ? <Usual of={own} /> : null}
        <div class="nc-foot">{x.vs && x.own ? <a class="k-btn nc-go" href={`${to.compare(x.vs.key, x.own.key)}?p=c${x.n}`}><Icon name="square-split-horizontal" size={20} />Both laps here</a>
          : rival ? <button type="button" class="k-btn nc-go" disabled={busy} onClick={() => { wait(true); rival.go(c).then((h) => { location.hash = h }, (e) => { wait(false); oops(e) }) }}><Icon name="square-split-horizontal" size={20} />Compare with {rival.name}</button>
          : !c.pair ? <a class="k-btn nc-go" href={to.compare()}><Icon name="square-split-horizontal" size={20} />Compare laps</a> : null}
          <button type="button" class="k-icon-btn nc-off" aria-label={`Take C${x.n} off`} title="Take it off" onClick={off}><Icon name="x" size={20} /></button></div>
      </div>
    </li>
  )
}

export default function CardPage({ args, q }: PageProps) {
  const asked = args[0]?.toLowerCase(), list = useRef<HTMLOListElement>(null), [at, turn] = useState(0)
  const live = useLive(async () => {
    const all = await allCards((await whoReads()).id), card = (asked ? all.find((c) => c.name.toLowerCase() === asked) : null) ?? all[0]
    const me = card?.trackId && card.corners.filter((c) => !c.auto).length < 3 ? (await whoReads()).me : null, lap = me && await api.userLaps(me.handle, null, 1, { trackId: card!.trackId! }).then((p) => p.items[0], () => undefined)
    return { all, card, of: card ? await measured(card) : null, more: lap ? to.learn(lap.id) : null }
  }, [asked], [CARDS]), d = live.data, card = d?.card
  useEffect(() => { document.title = `${card ? `${card.name}: next session` : 'Next session'} — Pacer` }, [card?.name])
  // Come to write on one corner (social/ownNote.ts): it is in front, with the caret in its words.
  const come = new URLSearchParams(q).get('c'), there = useRef(false)
  useLayoutEffect(() => {
    const el = come && d?.of && !there.current ? list.current?.children[d.of.shown.findIndex((x) => x.c.id === come)] as HTMLElement | undefined : undefined
    if (!el) return
    there.current = true
    list.current!.scrollTo({ left: el.offsetLeft - list.current!.offsetLeft })
    el.querySelector('textarea')?.focus({ preventScroll: true })
  }, [d, come])
  if (live.error) return <Empty icon="steering-wheel" title="This can't be read" line={live.error} action={{ label: 'Try again', onClick: live.retry }} />
  if (!d) return <div class="k-page nc" aria-busy="true"><Skeleton w={240} h={34} /><Skeleton ratio="16 / 9" radius={18} /><Skeleton h={120} radius={12} /></div>
  if (!card || !d.of) return <div class="k-page nc"><header class="k-top nc-top"><h1 class="k-title" tabIndex={-1}>Next session</h1></header><Empty icon="steering-wheel" title="Nothing kept yet" line="Up to three corners to work on, each with a note only you see. Compare your lap with a quicker one, or open Notes by corner on a lap of yours." action={{ label: 'Compare laps', href: to.compare() }} /></div>
  const { shown, dry } = d.of, n = shown.length, go = (i: number) => { const el = list.current?.children[i] as HTMLElement | undefined; if (el) list.current!.scrollTo({ left: el.offsetLeft - list.current!.offsetLeft, behavior: gently() }) }
  const names = [...new Set(shown.flatMap((x) => (x.vs && !x.vs.post.mine ? nameOf(x.vs.post) : [])))]
  return (
    <div class="k-page nc">
      <header class="k-top nc-top"><div><h1 class="k-title" tabIndex={-1}>Next session</h1><p class="k-meta">{card.name}{names.length ? `, against ${names.join(' and ')}` : ''}</p></div>
        <button type="button" class="k-btn" onClick={() => print()}>Print</button></header>
      {d.all.length > 1 ? <nav class="k-chips nc-tracks" aria-label="Tracks">{d.all.map((c) => <a key={c.id} class={`k-chip ${c === card ? 'on' : ''}`} aria-current={c === card ? 'page' : undefined} href={to.card(c.name)}>{c.name}</a>)}</nav> : null}
      <ol class="nc-list" data-n={n} ref={list} onScroll={(e) => { const l = e.currentTarget; turn(Math.min(n - 1, Math.round(l.scrollLeft / Math.max(1, l.clientWidth)))) }}>{shown.map((x) => <One key={x.c.id} card={card} x={x} of={d.of!} />)}</ol>
      {d.more ? <p class="nc-more"><a class="k-btn" href={d.more}><Icon name="plus" size={20} />Another corner</a></p> : null}
      {dry ? <p class="nc-dry"><span>{dry.ask}</span><button type="button" class="k-btn small" onClick={() => void import('../store/focus').then((m) => m.markDry(dry.ids)).then(live.retry).catch(oops)}>{dry.does}</button></p> : null}
      {n > 1 ? <nav class="nc-turn" aria-label="Corners">
        <button type="button" class="k-icon-btn" aria-label="Corner before" disabled={!at} onClick={() => go(at - 1)}><Icon name="caret-left" size={24} /></button>
        {shown.map((x, i) => <button key={x.c.id} type="button" class="nc-dot" aria-current={i === at ? 'true' : undefined} onClick={() => go(i)}>C{x.n}</button>)}
        <button type="button" class="k-icon-btn" aria-label="Next corner" disabled={at >= n - 1} onClick={() => go(at + 1)}><Icon name="caret-right" size={24} /></button>
      </nav> : null}
    </div>
  )
}
