// The Compare studio (WEB-212; docs/next/compare.md §3-§7): `#/compare` the way in (CompareStart.tsx), `#/compare/<reference>/<lap>…` one to four laps on the table.
import { gently } from '../kit/theme'
import { Fragment } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { CompareStage, awaits } from '../compare/CompareStage'
import { nameIn } from '../compare/names'
import { Charts, CornerCards, QuickMap, inSight } from '../compare/parts'
import { First, Headline } from '../compare/Losses'
import { Studio, useStudio } from '../compare/store'
import { besides, fits, outlineFor, remember, slotOf, telemetryFor } from '../compare/storeLaps'
import { aimAt, openTalk } from '../talk/live'
import { noteCompared } from '../messages/compared'
import { attachOf, post } from '../compare/attachOf'
import { Share, Setups, Tray } from '../compare/Tray'
import { hrefOf, restore } from '../compare/address'
import { isSlow } from '../kit/slow'
import { breath } from '../social/localApi'
import { laid } from '../compare/laid'
import { copyLink } from '../compare/CopyLink'
import { openRows } from '../compare/Rows'
import { tryable } from '../compare/names'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { soon } from '../kit/soon'
import { TEXT } from '../kit/textSize'
import { toast } from '../kit/toast'
import { Icon } from '../kit/Icon'
import { nameOf } from '../compare/names'
import { api } from '../social/api'
import { postOf } from '../social/kept'
import { parseRoute, to } from '../social/routes'
import { lapSeen } from '../compare/lastSeen'
import { askFilm, near } from '../compare/pick'
import { Failed, Later, lineOf } from '../social/ui'
import type { Tab } from '../compare/types'
import type { PageProps } from './index'
import '../compare/Compare.css'
import '../compare/Desk.css'

const keyOf = (args: readonly string[], q: string): string => `${args.join(' ')}?${q}`
/** Of the address as it stands; one that is no comparison is like none. */
const keyNow = (): string => { const r = parseRoute(location.hash); return r.page === 'more' ? keyOf(r.args, r.q) : '\0' }
/** The laps the address names, and the state it holds. With none it is the way in (compare.route.ts). */
export default function ComparePage({ args, q }: PageProps) {
  const st = useMemo(() => new Studio(), []), [state, say] = useState<'loading' | 'ready' | 'none'>('loading'), [no, refuse] = useState<string | null>(null), [lost, lose] = useState<string | null>(null)
  useEffect(() => { if (!phone.matches) inSight() }, [])
  // The very address the page was given last, gone to once more after it wrote its own over it: to the app that is no other page, and here it was lost (SRV-104.42).
  const [again, more] = useState(0), given = useRef('')
  given.current = keyOf(args, q)
  useEffect(() => { const on = (): void => { if (keyNow() === given.current) { st.read = ''; more((n) => n + 1) } }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on) }, [])
  useEffect(() => {
    const key = keyOf(args, q)
    refuse(null)
    lose(null)
    // An address this page wrote itself is where it is already.
    if (state === 'ready' && args.join(' ') === st.s.slots.map((x) => x.key).join(' ')) {
      const p = new URLSearchParams(q), part = p.get('p'), f = Number(p.get('f'))
      if (/(^|&)(ch|p|at|w|f|t|r)=/.test(q) && location.hash !== hrefOf(st)) {
        if (f) st.look(f)
        if (part && part !== st.partName()) st.want(part)
        else if (!part && st.s.part !== null) st.whole()
        restore(st, p)
      }
      if (/(^|&)post\b/.test(q) && attachOf(st)) post(st, true)
      st.read = key
      return
    }
    let live = true
    st.read = ''
    const p = new URLSearchParams(q), of = p.get('of') ?? ''
    void (async () => {
      const got = await Promise.all(args.map((x) => slotOf(x, postOf))), here = got.flatMap((x) => x ?? [])
      if (!live) return
      if (!here.length) return say('none')
      if (here.length < args.length) toast(here.length > 1 ? 'One of these laps is not shared with you.' : 'The other lap is not shared with you.')
      // Two laps that are no comparison are not shown as one, and nobody else's lap is put in the place of either.
      const why = here.slice(1).map((x) => fits(here[0]!, x))
      if (why.length && why.every(Boolean)) return refuse(why[0]!)
      // The track is known before the other lap is: on a slow line its outline was a round of its own (SRV-96).
      const track = here.some((x) => x.post.track.id) ? outlineFor(here) : null
      const slots = args.length === 1 || here.length === 1 ? await besides(here[0]!) : here, [outline, l] = await Promise.all([track ?? outlineFor(slots), of ? laid(of).catch(() => null) : null])
      if (!live) return
      // By the laps the address names, not by those that came: where one is not shown to this reader the others move up (SRV-104).
      const named = Number(p.get('f')) > 0 ? args[Number(p.get('f'))] : undefined, focus = named ? here.findIndex((x) => x.key === named) : -1
      st.wanted = p.get('p')
      st.of = of
      st.posted = l
      st.set({ outline })
      st.setSlots(slots, focus > 0 && focus < slots.length ? focus : undefined)
      st.base = p.get('on') ?? ''   // it asks once this is done
      restore(st, p)
      st.read = key
      say('ready')
    })().catch((e) => { if (live) lose(lineOf(e)) })
    return () => { live = false }
  }, [args.join(' '), q, again])
  if (lost) return <Failed line={lost} retry={() => more((n) => n + 1)} />
  if (no) return <Empty icon="path" title="These laps can't be compared" line={no} action={{ label: 'Compare other laps', href: to.compare() }} />
  if (state === 'none') return <Empty icon="lock-simple" title="This lap isn't shared with you" line="Or it is gone." action={{ label: 'Compare other laps', href: to.compare() }} />
  return state === 'loading' ? <Waiting /> : <Table st={st} q={q} />
}
const Waiting = () => (
  <div class="cs" aria-busy="true" aria-label="Loading the laps"><div class="cs-tray wait"><Skeleton h={56} radius={12} /><Skeleton h={56} radius={12} /></div>
    <div class="cs-main"><Skeleton ratio="32 / 9" radius={18} /><Skeleton h={300} radius={12} /></div><div class="cs-side"><Skeleton h={90} /><Skeleton ratio="1.2" radius={18} /></div></div>
)

const list = () => import('../compare/LossList'), arrive = () => import('../compare/Arrive'), friend = () => import('../friends/StudioHead'), aim = () => import('../compare/TryIt')
// A phone on its side is one still: the page is not made anew under a lap that plays.
const phone = matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)'), small = matchMedia('(max-width: 1179px)'), desk = matchMedia('(min-width: 1200px) and (min-height: 700px) and (pointer: fine)'), upright = matchMedia('(max-width: 959px)')
const corner = () => import('../compare/Desk')
/** All of them asked at once: each heard by itself, a window that grew was another page on its way, and who had begun to draw lost it (SRV-103).
 *  The desk neither comes nor goes while a film has the whole screen: that is taller than the window, and the page made anew for it took the film out of it. `data-going`: the window has grown for the film and does not say yet that it has it (ComparePlayer.tsx). */
const layout = (was?: string): string => { const full = !!document.fullscreenElement || !!document.querySelector('.cmp[data-going]'); return [phone, small, upright].map((m) => +m.matches).join('') + (full && was ? was[3] : +desk.matches) }
function useLayout(): [boolean, boolean, boolean, boolean] {
  const [is, set] = useState(() => layout())
  useEffect(() => {
    const f = () => set(layout), all = [phone, small, upright, desk]
    f()
    for (const m of all) m.addEventListener('change', f)
    document.addEventListener('fullscreenchange', f)
    return () => { for (const m of all) m.removeEventListener('change', f); document.removeEventListener('fullscreenchange', f) }
  }, [])
  return [is[0] === '1', is[1] === '1', is[2] === '1', is[3] === '1']
}
const sends = () => import('../compare/SendTop'), tools = () => import('../compare/DriveStage').then((m) => ({ default: m.DriveTools }))

function Table({ st, q }: { st: Studio; q: string }) {
  const slots = useStudio(st, (s) => s.slots), [isPhone, isSmall, isTall, wide] = useLayout(), isDesk = wide && TEXT < 1.2 /* larger letters need a page that is as long as they are */, pressed = useStudio(st, (s) => s.tab), tab = pressed ?? 'losses', turned = pressed !== null, two = slots.length > 1
  const ids = slots.map((x) => x.key).join(' '), film = slots.some((x, i) => st.s.pair.includes(i) && awaits(x.post))
  // The laps in full, behind the first picture made of their traces.
  useEffect(() => {
    let live = true
    for (const x of slots) if (!x.tele && !x.failed) void telemetryFor(x).then((tele) => { if (live) st.update(x.key, { tele }) }, () => { if (live) st.update(x.key, { failed: 'no telemetry' }) })
    // A list has a lap without its film's address.
    for (const x of slots) if (!x.local && !x.whole) void api.post(x.key).then((p) => { if (live) st.update(x.key, { post: p, whole: true }) }, () => {})
    remember(slots.flatMap((x) => (x.pass ? [] : [x.key])))
    document.title = `${slots.map((x) => nameIn(slots, x, slots[st.s.focus])).join(' v ')} at ${slots[0]!.post.track.name} — Pacer`
    return () => { live = false }
  }, [ids])
  // Another page's "Post comparison" leads here with `?post`.
  const answer = useStudio(st, (s) => s.answer), asked = useRef(/(^|&)post\b/.test(q))
  useEffect(() => { if (asked.current && answer && attachOf(st)) { asked.current = false; post(st, true) } }, [answer])
  const talk = useRef(/(^|&)talk\b/.test(q))
  useEffect(() => { if (talk.current && answer && st.s.focus) { talk.current = false; aimAt(st, new URLSearchParams(q)); openTalk(st) } }, [answer])
  const focus = useStudio(st, (s) => s.focus), low = useRef(innerHeight <= 700).current   // as it was come to: a browser's bars leave as one scrolls, and the page would jump
  useEffect(() => { const w = attachOf(st); if (w?.kind === 'compare') void noteCompared(w.a, w.b).catch(() => {}) }, [ids, focus])
  useAddress(st)
  useKeys(st)
  // An address that names a place is obeyed; else the films play the biggest loss over and over (WEB-329).
  const named = useRef(/(^|&)(p|at|w|race|sync|post|talk)\b/.test(q)).current
  // What a tab holds is seen, not only chosen: its row goes right under the pictures that stay (WEB-334).
  const page = useRef<HTMLDivElement>(null), show = (tab: Tab) => { st.set({ tab }); requestAnimationFrame(() => { const [row, pin] = ['.k-tabs', '.cs-pin, .cs-hold'].map((q) => page.current?.querySelector<HTMLElement>(q)); if (!row || !pin) return; const s = getComputedStyle(pin); scrollTo({ top: scrollY + row.getBoundingClientRect().top - (s.position === 'sticky' ? pin.offsetHeight + (parseFloat(s.top) || 0) : 0), behavior: gently() }) }) }
  // Keyed: a `Later` keeps what it first loaded, and another layout has another of them in its place.
  const both = st.s.pair.every((i) => slots[i] && awaits(slots[i]!.post))
  const map = <QuickMap st={st} race={film && !both} />, stage = <CompareStage st={st} compact={isSmall && !isPhone ? (isTall ? 'tall' : 'wide') : undefined} onCorners={isPhone ? () => show('corners') : undefined} />, losses = <Later key="losses" load={list} with={{ st }} />, under = film ? null : <Later key="tools" hold={<div style={{ height: 44 }} />} load={tools} with={{ st }} />, alone = slots.length < 2, tips = two && tryable(slots, focus), tip = tips ? <Later key="try" quiet hold={isPhone ? <div class="ti" /> : undefined} load={aim} with={{ st }} /> : null
  // A slow phone has the laps and their pictures first, and what is under them in the next task (SRV-99): all in one it stood still for a quarter of a second.
  const [under_, more] = useState(() => !isSlow())
  useEffect(() => { const t = requestAnimationFrame(() => void breath().then(() => more(true))); return () => cancelAnimationFrame(t) }, [])
  // Who has no lap here came to look at a friend's; what they have is a film, and it was asked for under all the drivers of a sheet (SRV-104.44).
  const beside = document.documentElement.dataset.mine !== undefined /* a lap or a recording of one's own (social/nav.ts) */ || slots.some((x) => x.post.mine || x.local) ? null : slots.find((x) => x.key === lapSeen()) ?? slots[0]!
  const from = <>{beside ? <button type="button" class="k-chip cs-film" {...near} onClick={() => { if (st.engine?.playing) st.toggle(); askFilm(beside) }}><Icon name="video-camera" size={18} />Your own film beside {nameOf(beside.post)}’s lap</button> : null}{slots.some((x) => x.post.source) ? <Later key="friend" quiet load={friend} with={{ st }} /> : null}{two && !named ? <Later key="arrive" quiet load={arrive} with={{ st }} /> : null}</>
  if (isPhone) {
    const tabs = [...(two ? [{ value: 'losses', label: 'Losses' }] : []), ...(film ? [{ value: 'map', label: 'Map' }] : []), { value: 'charts', label: 'Charts' }, { value: 'corners', label: 'Corners' }] as { value: Tab; label: string }[], on = tabs.some((t) => t.value === tab) ? tab : tabs[0]!.value
    const told = <Fragment key="told">{two ? <Headline st={st} first={false}><Share st={st} phone /></Headline> : null}<Setups st={st} /></Fragment>, held = <div key="held" class="cs-tab">{on === 'losses' ? losses : on === 'map' ? map : on === 'charts' ? <Charts st={st} phone /> : <CornerCards st={st} row />}</div>
    return (
      <div ref={page} class="cs cs-phone" data-tips={tips || undefined} data-short={low || undefined}>
        {from}
        <Tray st={st} bare />
        {two ? <div class="cs-top" data-send={!slots.some((x) => x.local) || undefined}><First st={st} /><Later key="send" quiet load={sends} with={{ st }} /></div> : null}
        <div class="cs-pin" data-wait={(!answer && st.wanted !== null) || undefined}>{stage}</div>
        {under_ ? <>{under}
        {tip}
        {/* Right under what to try, before anything that grows as it comes in (SRV-95): what else there is was 300 px under the first screen. What is told of the laps comes first as one arrives; once a tab is pressed, what that one holds. */}
        <Segmented label="Show" look="tabs" options={tabs} value={on} onChange={show} />
        {on === 'losses' && !turned ? [told, held] : [held, told]}</> : null}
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
        {two ? <First st={st} /> : null}
        <div class="cs-hold" style={answer ? undefined : { paddingBottom: 64 }}>{stage}</div>{under}
        {two ? <div class="cs-tell"><Headline st={st} first={false} /><Share st={st} /></div> : null}{tip}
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
        <aside class="cs-side">{two ? <Headline st={st}><Share st={st} /></Headline> : null}{tip}{alone ? null : losses}{film ? map : null}</aside></div>
    </div>
  )
  // A computer's window holds the films, the map, the curves and the corner's figures together (SRV-103); the rest is under it.
  if (isDesk && two) return (
    <div class="cs cs-desk">
      {from}
      <div class="cs-fold">
        <div class="cs-bar"><Tray st={st} /><Share st={st} /></div>
        <div class="cs-main">{stage}<Charts st={st} /></div>
        {/* Without films they are driven on the track, close by: the whole of it is here, and with it the race and who leads. */}
        <aside class="cs-side"><First st={st} /><QuickMap st={st} race={!both} />{tip}<Later key="desk" quiet load={corner} with={{ st }} /></aside>
      </div>
      <div class="cs-below"><div class="cs-main"><CornerCards st={st} beside /></div><aside class="cs-side"><Setups st={st} /><Headline st={st} first={false} />{losses}</aside></div>
    </div>
  )
  // What is told of it stands over all that comes in later: under the map and the losses it went 430 px down while the page came in, and a press on Send
  // was one on a corner (SRV-77).
  return (
    <div class="cs">
      {from}
      <div class="cs-bar"><Tray st={st} /></div>
      <div class="cs-main">{stage}{under}<Charts st={st} /><CornerCards st={st} /></div>
      <aside class="cs-side">{two ? <Headline st={st}><Share st={st} /></Headline> : null}{tip}{film ? map : null}{alone ? null : losses}</aside>
    </div>
  )
}

/** The whole state, in the address: said when it rests, never as a step to go back over. */
function useAddress(st: Studio): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, was = -1, known = location.hash
    /** The address that was gone to last. Until the page has read it and its laps are on the table (`st.read`), the ones before them were written over it on a busy machine, however long one waited, and the link was lost (SRV-104.42). */
    let asked: string | null = keyNow()
    // A link was followed and the page has not heard of it yet: its own address written over that one would lose the link (WEB-315).
    const heard = (): void => { known = location.hash }, gone = (): void => { heard(); asked = keyNow(); soon() }
    const write = (): void => {
      if (asked !== null) { if (asked !== st.read) return soon(); asked = null }
      // The options of the player have an entry of their own while they are open (ComparePlayer.tsx): written over that one, what was chosen there would go with it.
      if ((history.state as { sheet?: true } | null)?.sheet) return soon()
      const href = hrefOf(st)
      if (location.hash === known && /^#\/(compare\/|lap\/[^/]+\/vs\/)/.test(known) && known !== href) { history.replaceState(history.state, '', href); heard() }
    }
    const soon = (): void => { clearTimeout(timer); timer = setTimeout(write, 300) }
    const off = [st.on(soon), st.onCursor(() => { if (!st.s.playing && st.hover === null && st.at !== was) { was = st.at; soon() } })]
    soon()
    addEventListener('hashchange', gone)
    return () => { clearTimeout(timer); removeEventListener('hashchange', gone); for (const f of off) f() }
  }, [st])
}

const keys = soon(() => import('../compare/Keys'))
/** The page's own keys; the player has the rest (ComparePlayer.tsx). */
function useKeys(st: Studio): void {
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || el.matches?.('input:not([type=range]), textarea, select, [contenteditable]')) return
      const corner = (by: 1 | -1) => void import('../compare/lit').then((m) => m.nextCorner(st, by), console.error), loss = (by: 1 | -1) => void import('../compare/walk').then((m) => m.step(st, by), console.error)
      const run = ({ ArrowDown: () => (e.shiftKey ? corner(1) : loss(1)), ArrowUp: () => (e.shiftKey ? corner(-1) : loss(-1)), n: () => loss(1), p: () => loss(-1), t: () => st.lookNext(), h: () => st.along(st.s.axis === 'm' ? 's' : 'm'), i: () => openRows(st), y: () => void copyLink(st), r: () => { if (e.shiftKey) st.refer(st.s.focus); else if (st.s.slots.length > 1) st.runRace(!st.s.race) }, Escape: () => (st.s.race ? st.runRace(false) : st.whole()),
        '?': () => void keys().then((m) => m.openKeys(), console.error) } as Record<string, () => void>)[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!run || (e.key.startsWith('Arrow') && el.closest?.('[role=radiogroup], input'))) return
      e.preventDefault()
      run()
    }
    const at: EventTarget = document.querySelector('.cs')?.closest('#social') ?? window
    at.addEventListener('keydown', on as (e: Event) => void)
    return () => at.removeEventListener('keydown', on as (e: Event) => void)
  }, [st])
}
