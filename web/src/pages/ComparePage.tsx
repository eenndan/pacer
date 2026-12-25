// The Compare studio (WEB-212; docs/next/compare.md §3-§7): `#/compare` the way in, `#/compare/<reference>/<lap>…` one to four laps on the table.
import { runsOf } from '../compare/spread'
import { partLevel } from '../compare/types'
import { gently } from '../kit/theme'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Charts } from '../compare/Charts'
import { CompareStage, awaits, nameIn } from '../compare/CompareStage'
import { CornerCards } from '../compare/CornerCards'
import { Headline, Losses } from '../compare/Losses'
import { QuickMap } from '../compare/QuickMap'
import { Studio, useStudio } from '../compare/store'
import { besides, fits, outlineFor, remember, slotOf, telemetryFor } from '../compare/storeLaps'
import { aimAt, openTalk } from '../talk/live'
import { noteCompared } from '../messages/compared'
import { Share, Tray, attachOf, post } from '../compare/Tray'
import { hrefOf, restore } from '../compare/address'
import { copyLink } from '../compare/CopyLink'
import { openRows } from '../compare/Rows'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import { to } from '../social/routes'
import { Later } from '../social/ui'
import type { PageProps } from './index'
import '../compare/Compare.css'

/** The way in, apart: laps that an address names need none of it. */
const begin = () => import('../compare/CompareStart')

export default function ComparePage({ args, q }: PageProps) {
  return args.length ? <Loaded args={args} q={q} /> : <Later load={begin} with={{}} />
}

/** The laps the address names, and the state it holds. */
function Loaded({ args, q }: PageProps) {
  const st = useMemo(() => new Studio(), []), [state, say] = useState<'loading' | 'ready' | 'none'>('loading'), [no, refuse] = useState<string | null>(null)
  useEffect(() => {
    refuse(null)
    // An address this page wrote itself is where it is already.
    if (state === 'ready' && args.join(' ') === st.s.slots.map((x) => x.key).join(' ')) {
      const p = new URLSearchParams(q), part = p.get('p'), f = Number(p.get('f'))
      if (/(^|&)(ch|p|at|w|f)=/.test(q) && location.hash !== hrefOf(st)) {
        if (f) st.look(f)
        if (part && part !== st.partName()) st.want(part)
        else if (!part && st.s.part !== null) st.whole()
        restore(st, p)
      }
      if (/(^|&)post\b/.test(q) && attachOf(st)) post(st, true)
      return
    }
    let live = true
    const p = new URLSearchParams(q)
    void (async () => {
      const got = await Promise.all(args.map(slotOf)), here = got.flatMap((x) => x ?? [])
      if (!live) return
      if (!here.length) return say('none')
      if (here.length < args.length) toast(here.length > 1 ? 'One of these laps is not shared with you.' : 'The other lap is not shared with you.')
      // Two laps that are no comparison are not shown as one, and nobody else's lap is put in the place of either.
      const why = here.slice(1).map((x) => fits(here[0]!, x))
      if (why.length && why.every(Boolean)) return refuse(why[0]!)
      const slots = args.length === 1 || here.length === 1 ? await besides(here[0]!) : here, outline = await outlineFor(slots)
      if (!live) return
      const focus = Number(p.get('f'))
      st.wanted = p.get('p')
      st.set({ outline })
      st.setSlots(slots, focus > 0 && focus < slots.length ? focus : undefined)
      restore(st, p)
      say('ready')
    })()
    return () => { live = false }
  }, [args.join(' '), q])
  if (no) return <Empty icon="path" title="These laps can't be compared" line={no} action={{ label: 'Compare other laps', href: to.compare() }} />
  if (state === 'none') return <Empty icon="lock-simple" title="This lap isn't shared with you" line="Or it is gone." action={{ label: 'Compare other laps', href: to.compare() }} />
  return state === 'loading' ? <Waiting /> : <Table st={st} q={q} />
}
const Waiting = () => (
  <div class="cs" aria-busy="true" aria-label="Loading the laps"><div class="cs-tray"><Skeleton w={250} h={56} radius={12} /><Skeleton w={250} h={56} radius={12} /></div>
    <div class="cs-main"><Skeleton ratio="32 / 9" radius={18} /><Skeleton h={300} radius={12} /></div><div class="cs-side"><Skeleton h={90} /><Skeleton ratio="1.2" radius={18} /></div></div>
)

const arrive = () => import('../compare/Arrive')
const friend = () => import('../friends/StudioHead')
// A phone on its side is one still: the page is not made anew under a lap that plays.
const phone = matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)'), small = matchMedia('(max-width: 1179px)'), upright = matchMedia('(max-width: 959px)')
function useMedia(m: MediaQueryList): boolean {
  const [on, set] = useState(m.matches)
  useEffect(() => { const f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [m])
  return on
}
const tools = () => import('../compare/DriveStage').then((m) => ({ default: m.DriveTools }))
type Tab = 'losses' | 'map' | 'charts' | 'corners'

function Table({ st, q }: { st: Studio; q: string }) {
  const slots = useStudio(st, (s) => s.slots), isPhone = useMedia(phone), isSmall = useMedia(small), isTall = useMedia(upright), [tab, turn] = useState<Tab>('losses'), two = slots.length > 1
  const ids = slots.map((x) => x.key).join(' '), film = slots.some((x, i) => st.s.pair.includes(i) && awaits(x.post))
  // The laps in full, behind the first picture made of their traces.
  useEffect(() => {
    let live = true
    for (const x of slots) if (!x.tele && !x.failed) void telemetryFor(x).then((tele) => { if (live) st.update(x.key, { tele }) }, () => { if (live) st.update(x.key, { failed: 'no telemetry' }) })
    // A list has a lap without its film's address.
    for (const x of slots) if (!x.local && !x.whole) void api.post(x.key).then((p) => { if (live) st.update(x.key, { post: p, whole: true }) }, () => {})
    remember(slots.map((x) => x.key))
    document.title = `${slots.map((x) => nameIn(slots, x, slots[st.s.focus])).join(' v ')} — Pacer`
    return () => { live = false }
  }, [ids])
  // Another page's "Post analysis" leads here with `?post`.
  const answer = useStudio(st, (s) => s.answer), asked = useRef(/(^|&)post\b/.test(q))
  useEffect(() => { if (asked.current && answer && attachOf(st)) { asked.current = false; post(st, true) } }, [answer])
  const talk = useRef(/(^|&)talk\b/.test(q))
  useEffect(() => { if (talk.current && answer && st.s.focus) { talk.current = false; aimAt(st, new URLSearchParams(q)); openTalk(st) } }, [answer])
  const focus = useStudio(st, (s) => s.focus)
  useEffect(() => { const w = attachOf(st); if (w?.kind === 'compare') void noteCompared(w.a, w.b).catch(() => {}) }, [ids, focus])
  useAddress(st)
  useKeys(st)
  // An address that names a place is obeyed; else the films play the biggest loss over and over (WEB-329).
  const named = useRef(/(^|&)(p|at|w|race|sync|post|talk)\b/.test(q)).current
  // What a tab holds is seen, not only chosen: its row goes right under the pictures that stay (WEB-334).
  const page = useRef<HTMLDivElement>(null), show = (t: Tab) => { turn(t); requestAnimationFrame(() => { const [row, pin] = ['.k-tabs', '.cs-pin, .cs-hold'].map((q) => page.current?.querySelector<HTMLElement>(q)); if (!row || !pin) return; const s = getComputedStyle(pin); scrollTo({ top: scrollY + row.getBoundingClientRect().top - (s.position === 'sticky' ? pin.offsetHeight + (parseFloat(s.top) || 0) : 0), behavior: gently() }) }) }
  const both = st.s.pair.every((i) => slots[i] && awaits(slots[i]!.post))
  const map = <QuickMap st={st} race={film && !both} />, stage = <CompareStage st={st} compact={isSmall && !isPhone ? (isTall ? 'tall' : 'wide') : undefined} onCorners={isPhone ? () => show('corners') : undefined} />, losses = <Losses st={st} />, under = film ? null : <Later quiet load={tools} with={{ st }} />, alone = slots.length < 2
  const from = <>{slots.some((x) => x.post.source) ? <Later quiet load={friend} with={{ st }} /> : null}{two && !named ? <Later quiet load={arrive} with={{ st }} /> : null}</>
  if (isPhone) {
    const tabs = [...(two ? [{ value: 'losses', label: 'Losses' }] : []), ...(film ? [{ value: 'map', label: 'Map' }] : []), { value: 'charts', label: 'Charts' }, { value: 'corners', label: 'Corners' }] as { value: Tab; label: string }[], on = tabs.some((t) => t.value === tab) ? tab : tabs[0]!.value
    return (
      <div ref={page} class="cs cs-phone">
        {from}
        <Tray st={st} />
        <div class="cs-pin">{stage}</div>
        {under}
        {two ? <Headline st={st} /> : null}
        <Segmented label="Show" look="tabs" options={tabs} value={on} onChange={show} />
        <div class="cs-tab">{on === 'losses' ? losses : on === 'map' ? map : on === 'charts' ? <Charts st={st} phone /> : <CornerCards st={st} row />}</div>
        <Share st={st} />
      </div>
    )
  }
  // A tablet (WEB-272). Upright: the pictures stay in sight and everything else is one tab under them, as wide as the page. On its side: what is
  // said of the laps stands beside the charts.
  if (isSmall && isTall) {
    const tabs = [...(two ? [{ value: 'losses', label: 'Losses' }] : film ? [{ value: 'map', label: 'Map' }] : []), { value: 'charts', label: 'Charts' }, { value: 'corners', label: 'Corners' }] as { value: Tab; label: string }[], on = tabs.some((t) => t.value === tab) ? tab : tabs[0]!.value
    return (
      <div ref={page} class="cs cs-mid cs-tall">
        {from}
        <div class="cs-bar"><Tray st={st} /></div>
        <div class="cs-hold">{stage}</div>{under}
        {two ? <div class="cs-tell"><Headline st={st} /><Share st={st} /></div> : null}
        <Segmented label="Show" look="tabs" options={tabs} value={on} onChange={show} />
        <div class="cs-tab">{on === 'losses' ? <div class={film ? 'cs-pair' : ''}>{losses}{film ? <div class="cs-side">{map}</div> : null}</div> : on === 'map' ? map : on === 'charts' ? <Charts st={st} tight /> : <CornerCards st={st} />}</div>
      </div>
    )
  }
  if (isSmall) return (
    <div class="cs cs-mid cs-wide">
      {from}
      <div class="cs-bar"><Tray st={st} /></div>
      <div class="cs-hold">{stage}</div>{under}
      <div class="cs-two"><div class="cs-main"><Charts st={st} tight /><CornerCards st={st} /></div>
        <aside class="cs-side">{two ? <Headline st={st} /> : null}{two ? <Share st={st} /> : null}{alone ? null : losses}{film ? map : null}</aside></div>
    </div>
  )
  return (
    <div class="cs">
      {from}
      <div class="cs-bar"><Tray st={st} /></div>
      <div class="cs-main">{stage}{under}<Charts st={st} /><CornerCards st={st} /></div>
      <aside class="cs-side">{two ? <Headline st={st} /> : null}{film ? map : null}{alone ? null : losses}{two ? <Share st={st} /> : null}</aside>
    </div>
  )
}

/** The whole state, in the address: said when it rests, never as a step to go back over. */
function useAddress(st: Studio): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, was = -1, known = location.hash
    // A link was followed and the page has not heard of it yet: its own address written over that one would lose the link (WEB-315).
    const heard = (): void => { known = location.hash }
    const write = (): void => {
      const href = hrefOf(st)
      if (location.hash === known && /^#\/(compare\/|lap\/[^/]+\/vs\/)/.test(known) && known !== href) { history.replaceState(history.state, '', href); heard() }
    }
    const soon = (): void => { clearTimeout(timer); timer = setTimeout(write, 300) }
    const off = [st.on(soon), st.onCursor(() => { if (!st.s.playing && st.hover === null && st.at !== was) { was = st.at; soon() } })]
    soon()
    addEventListener('hashchange', heard)
    return () => { clearTimeout(timer); removeEventListener('hashchange', heard); for (const f of off) f() }
  }, [st])
}

const KEYS = [['Space', 'Play or pause'], ['← →', 'One frame; with Shift 1 % of the lap'], ['↓ ↑', 'Next or previous loss'], ['⇧ ↓ ↑', 'Next corner of the track, or the one before'], ['1 – 9', 'That corner; 0 the whole lap'], ['T', 'Losses of the next lap'], ['⇧ R', 'That lap is the reference'], ['H', 'Charts by distance or time'], ['I', 'Chart rows'], ['Y', 'Copy a link to this view'], ['L', 'Loop'], ['[ ]', 'Slower or faster'], ['< >', 'Corner before or after'], ['G', 'Brake point, apex, exit of the corner'], ['S', 'Same place or race'], ['R', 'Race the whole lap'], ['V', 'Swap the videos'], ['W', 'Next view'], ['A', 'Line up the pictures'], ['+ −', 'Zoom; Alt and arrows move it, U each its own'], ['C', 'Save a picture'], ['M', 'Sound'], ['F', 'Full screen'], ['Esc', 'The whole lap']] as const
/** The page's own keys; the player has the rest (ComparePlayer.tsx). */
function useKeys(st: Studio): void {
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || el.matches?.('input:not([type=range]), textarea, select, [contenteditable]')) return
      const loss = (by: 1 | -1): void => {
        const { answer, focus, part, stretch } = st.s, go = [...st.byLoss().filter((i) => st.lossMs(i) >= partLevel(answer!.parts[i]!, 0, focus)).map((i) => ({ ms: st.lossMs(i), on: part === i, to: () => st.select(i) })),
          ...(answer ? runsOf(answer, focus).filter((r) => r.ms > 0) : []).map((r) => ({ ms: r.ms, on: part === null && stretch[0] === r.span[0] && stretch[1] === r.span[1], to: () => st.play(r.span) }))].sort((p, q) => q.ms - p.ms), at = go.findIndex((x) => x.on)
        go[at < 0 ? (by > 0 ? 0 : go.length - 1) : (at + by + go.length) % go.length]?.to()
      }
      const run = ({ ArrowDown: () => (e.shiftKey ? st.corner(1) : loss(1)), ArrowUp: () => (e.shiftKey ? st.corner(-1) : loss(-1)), n: () => loss(1), p: () => loss(-1), t: () => st.lookNext(), h: () => st.along(st.s.axis === 'm' ? 's' : 'm'), i: () => openRows(st), y: () => void copyLink(st), r: () => { if (e.shiftKey) st.refer(st.s.focus); else if (st.s.slots.length > 1) st.runRace(!st.s.race) }, Escape: () => (st.s.race ? st.runRace(false) : st.whole()),
        '?': () => void openSheet({ title: 'Keys' }, () => <dl class="cs-keys">{KEYS.map(([k, what]) => <div key={k}><dt>{k}</dt><dd>{what}</dd></div>)}</dl>) } as Record<string, () => void>)[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!run || (e.key.startsWith('Arrow') && el.closest?.('[role=radiogroup], input'))) return
      e.preventDefault()
      run()
    }
    const at: EventTarget = document.querySelector('.cs')?.closest('#social') ?? window
    at.addEventListener('keydown', on as (e: Event) => void)
    return () => at.removeEventListener('keydown', on as (e: Event) => void)
  }, [st])
}
