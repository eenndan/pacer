// The Compare studio (WEB-212; docs/next/compare.md §3-§7): `#/compare` the way in, `#/compare/<reference>/<lap>…` one to four laps on the table.
import { partLevel } from '../compare/types'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Charts } from '../compare/Charts'
import { CompareStage, awaits, nameIn } from '../compare/CompareStage'
import { CompareStart } from '../compare/CompareStart'
import { CornerCards } from '../compare/CornerCards'
import { Headline, Losses } from '../compare/Losses'
import { QuickMap } from '../compare/QuickMap'
import { Studio, useStudio } from '../compare/store'
import { besides, fits, outlineFor, remember, slotOf, telemetryFor } from '../compare/storeLaps'
import { aimAt, openTalk } from '../talk/live'
import { noteCompared } from '../messages/compared'
import { Share, Tray, attachOf, post } from '../compare/Tray'
import type { Channel, Lock, View } from '../compare/types'
import { WHOLE, held } from '../compare/chartDraw'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import { to } from '../social/routes'
import { Later } from '../social/ui'
import type { PageProps } from './index'
import '../compare/Compare.css'

const VIEWS: readonly View[] = ['side', 'stack', 'wipe', 'ghost', 'pip']
export default function ComparePage({ args, q }: PageProps) {
  useEffect(() => { if (!args.length) { document.title = 'Compare — Pacer'; document.querySelector<HTMLElement>('.cv h1')?.focus({ preventScroll: true }) } }, [args.length])
  return args.length ? <Loaded args={args} q={q} /> : <CompareStart />
}

/** The laps the address names, and the state it holds. */
function Loaded({ args, q }: PageProps) {
  const st = useMemo(() => new Studio(), []), [state, say] = useState<'loading' | 'ready' | 'none'>('loading'), [no, refuse] = useState<string | null>(null)
  useEffect(() => {
    refuse(null)
    // An address this page wrote itself is where it is already.
    if (state === 'ready' && args.join(' ') === st.s.slots.map((x) => x.key).join(' ')) {
      const part = new URLSearchParams(q).get('p')
      if (part && part !== st.partName()) st.want(part)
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
      const at = Number(p.get('at')), focus = Number(p.get('f')), m = slots[0]!.post.trace.lengthM
      st.wanted = p.get('p')
      st.set({ outline })
      st.setSlots(slots, focus > 0 && focus < slots.length ? focus : undefined)
      if (at > 0) st.moveTo(at > 1 ? at / m : at)
      const w = p.get('w')?.split('-').map(Number), ch = p.get('ch')?.split('.') as Channel[] | undefined
      if (w?.length === 2 && w.every(Number.isFinite) && !st.wanted) { const s = held([w[0]!, w[1]!]); st.set({ window: s, stretch: s }) }
      st.set({ sync: (p.get('sync') === 'moment' ? 'moment' : 'place') satisfies Lock, ...(ch?.length ? { channels: ch } : {}), ...(VIEWS.includes(p.get('v') as View) ? { view: p.get('v') as View } : {}), ...(p.get('r') === '0.5' || p.get('r') === '0.25' ? { rate: Number(p.get('r')) } : {}) })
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

const friend = () => import('../friends/StudioHead')
// A phone on its side is one still: the page is not made anew under a lap that plays.
const phone = matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)'), small = matchMedia('(max-width: 1179px)')
function useMedia(m: MediaQueryList): boolean {
  const [on, set] = useState(m.matches)
  useEffect(() => { const f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [m])
  return on
}
type Tab = 'losses' | 'map' | 'charts' | 'corners'

function Table({ st, q }: { st: Studio; q: string }) {
  const slots = useStudio(st, (s) => s.slots), isPhone = useMedia(phone), isSmall = useMedia(small), [tab, turn] = useState<Tab>('losses'), two = slots.length > 1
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
  const map = <QuickMap st={st} />, stage = <CompareStage st={st} />, losses = <Losses st={st} />, alone = slots.length < 2
  const from = slots.some((x) => x.post.source) ? <Later quiet load={friend} with={{ st }} /> : null
  if (isPhone) {
    const tabs = [...(two ? [{ value: 'losses', label: 'Losses' }] : []), ...(film ? [{ value: 'map', label: 'Map' }] : []), { value: 'charts', label: 'Charts' }, { value: 'corners', label: 'Corners' }] as { value: Tab; label: string }[], on = tabs.some((t) => t.value === tab) ? tab : tabs[0]!.value
    return (
      <div class="cs cs-phone">
        {from}
        <Tray st={st} />
        <div class="cs-pin">{stage}</div>
        {two ? <Headline st={st} /> : null}
        <Segmented label="Show" look="tabs" options={tabs} value={on} onChange={turn} />
        <div class="cs-tab">{on === 'losses' ? losses : on === 'map' ? map : on === 'charts' ? <Charts st={st} phone /> : <CornerCards st={st} />}</div>
        <Share st={st} />
      </div>
    )
  }
  if (isSmall) {
    const tabs = [...(two ? [{ value: 'losses', label: 'Losses' }] : []), ...(film ? [{ value: 'map', label: 'Map' }] : [])] as { value: Tab; label: string }[], on = tabs.some((t) => t.value === tab) ? tab : tabs[0]?.value
    return (
      <div class="cs cs-mid">
        {from}
        <div class="cs-bar"><Tray st={st} /></div>
        {stage}
        <div class="cs-two"><div class="cs-main"><Charts st={st} />{two ? <Share st={st} /> : null}</div>
          <aside class="cs-side">{two ? <Headline st={st} /> : null}{tabs.length > 1 ? <Segmented label="Show" options={tabs} value={on!} onChange={turn} /> : null}{on === 'map' ? map : losses}</aside></div>
        <CornerCards st={st} />
      </div>
    )
  }
  return (
    <div class="cs">
      {from}
      <div class="cs-bar"><Tray st={st} /></div>
      <div class="cs-main">{stage}<Charts st={st} /><CornerCards st={st} /></div>
      <aside class="cs-side">{two ? <><Headline st={st} /><Share st={st} /></> : null}{film ? map : null}{alone ? null : losses}</aside>
    </div>
  )
}

/** The whole state, in the address: said when it rests, never as a step to go back over. */
function useAddress(st: Studio): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, was = -1
    const write = (): void => {
      const { s } = st, p = new URLSearchParams(), part = st.partName(), usual = s.slots.findIndex((x, i) => i > 0 && x.post.mine)
      if (part) p.set('p', part)
      if (st.at > 0.0005) p.set('at', st.at.toFixed(3))
      if (s.focus > 0 && s.focus !== (usual > 0 ? usual : 1)) p.set('f', String(s.focus))
      if (!part && s.window !== WHOLE && s.window[1] - s.window[0] < 0.999) p.set('w', s.window.map((x) => x.toFixed(3)).join('-'))
      if (s.sync === 'moment') p.set('sync', 'moment')
      if (s.view) p.set('v', s.view)
      if (s.rate !== 1 && s.rate < 1 && !part) p.set('r', String(s.rate))
      const q = p.toString(), href = to.compare(...s.slots.map((x) => x.key)) + (q && `?${q}`)
      if (/^#\/(compare\/|lap\/[^/]+\/vs\/)/.test(location.hash) && location.hash !== href) history.replaceState(history.state, '', href)
    }
    const soon = (): void => { clearTimeout(timer); timer = setTimeout(write, 300) }
    const off = [st.on(soon), st.onCursor(() => { if (!st.s.playing && st.hover === null && st.at !== was) { was = st.at; soon() } })]
    soon()
    return () => { clearTimeout(timer); for (const f of off) f() }
  }, [st])
}

const KEYS = [['Space', 'Play or pause'], ['← →', 'One frame; with Shift 1 % of the lap'], ['↓ ↑', 'Next or previous loss'], ['1 – 9', 'That corner; 0 the whole lap'], ['L', 'Loop'], ['[ ]', 'Slower or faster'], ['< >', 'Corner before or after'], ['G', 'Brake point, apex, exit of the corner'], ['S', 'Same place or race'], ['R', 'Race the whole lap'], ['V', 'Swap the videos'], ['W', 'Next view'], ['A', 'Line up the pictures'], ['+ −', 'Zoom; Alt and arrows move it, U each its own'], ['C', 'Save a picture'], ['M', 'Sound'], ['F', 'Full screen'], ['Esc', 'The whole lap']] as const
/** The page's own keys; the player has the rest (ComparePlayer.tsx). */
function useKeys(st: Studio): void {
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || el.matches?.('input:not([type=range]), textarea, select, [contenteditable]')) return
      const loss = (by: 1 | -1): void => {
        const all = st.byLoss().filter((i) => st.lossMs(i) >= partLevel(st.s.answer!.parts[i]!, 0, st.s.focus)), at = all.indexOf(st.s.part ?? -1), i = all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length]
        if (i !== undefined) st.select(i)
      }
      const run = ({ ArrowDown: () => loss(1), ArrowUp: () => loss(-1), n: () => loss(1), p: () => loss(-1), r: () => { if (st.s.slots.length > 1) st.runRace(!st.s.race) }, Escape: () => (st.s.race ? st.runRace(false) : st.whole()),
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
