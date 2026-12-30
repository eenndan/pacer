// WEB-210: a recording's first page (studio/app.py _land_on_debrief, coaching_panel's DebriefHero and FindingCard): the best lap large, its line
// with the corners to work on ringed, how it stands at its track, the first finding in a sentence, every lap as a bar. A new recording opens
// on it once; the header's button brings it back. A <dialog> over the page, so what is under it goes on loading.

import { focusBack } from '../kit/back'
import { hid, MORE, NONE, usually } from './lead'
import { KeepSlot } from './KeepSlot'
import { render } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { modal } from '../kit/modal'
import { LEVEL_S } from '../analysis/quickest'
import { toSecond } from '../analysis/typical'
import { degraded } from '../analysis/timing'
import type { Session } from '../contracts'
import { recordingOf, standing, unsure, type Standing } from '../store/pbMark'
import type { SessionRecord } from '../store/sessions'
import { joinedOf, joinedSays } from '../analysis/joined'
import { cornersOver } from '../analysis/focus'
import { Icon } from '../kit/Icon'
import { prefill } from '../store/focus'
import { clockSays, roofed, stops, unalike, unseen, weakly } from '../analysis/unseen'
import { asGood, goodSays, rough } from './asGood'
import './debrief.css'
import { DayLine } from './DayLine'
import { lapArt } from './debriefArt'
import { DebriefFilm } from './DebriefFilm'
import { unkeptSays } from './Others'
import Elsewhere from './Elsewhere'
import { clockOf, SinceRun, useBefore } from './SinceRun'
import { LazyNewer, LazyPutIn } from './lazySlots'
import { landHere, landsHere, type Next, nextOf } from './debriefNext'
import { Focus, useFocus } from './Focus'
import { gapTo, hundredths, lapTime, U } from './format'
import { PhaseBar, phasesOf } from './PhaseBar'
import { store, usePlace, useStore } from './store'
import { phone, showTab, toSteadier } from './panels'
import { goToCorner, leadOf, topOf } from './WhereBody'
import { openWhere } from './WhereTime'
import { onBest } from './onBest'
import { matters, straightsOf, type Straight } from './finish'
import { to } from '../social/routes'
import type { Tried, Thank as ThankView, Worked as WorkedView } from './Worked'
import type { CameNow } from '../reviews/CameNow'
import type { Came } from '../reviews/today'
import { onKept } from '../community/store'
import { LAST, lasts } from '../reviews/last'
import { numberAt } from './numberAt'


/** One best to say, never more than was measured: closer than 0.07 s two times are level. */
function stands(p: Standing, levelS: number): [chip: string, words: string] {
  const s = Math.abs(p.gapS).toFixed(2), on = p.day ? ` from ${p.day}` : ''
  // Too near for its GPS (SRV-34): a new best is one, but by how much is not known; a slower lap is level.
  if (unsure(p, levelS)) {
    if (p.kind === 'new') return ['New personal best', `Quicker than your best${on}: too close for GPS to say by how much`]
    if (p.kind === 'best') return ['Personal best', 'Your quickest here, by less than GPS can tell']
    if (p.kind === 'behind') return stands({ ...p, kind: 'level' }, 0)
  }
  switch (p.kind) {
    case 'new': return ['New personal best', `${s} s quicker than your best${on}`]
    case 'first': return ['', 'Your first time on this track: the one to beat']
    case 'best': return ['Personal best', `Your quickest here by ${s} s`]
    case 'level': return ['', `Level with your best${on}, ${lapTime(p.bestS)}`]
    default: return ['', `${s} s off your best${on}, ${lapTime(p.bestS)}`]
  }
}

function Time({ s }: { s: number }) {
  const t = lapTime(s)
  return <p class="db-time">{t.slice(0, -4)}<small>{t.slice(-4)}</small></p>
}

/** Every timed lap: the taller, the quicker. A press opens the analysis on it. */
function Strip({ session: s, pick }: { session: Session; pick: (n: number) => void }) {
  const laps = s.laps.filter((l) => l.valid), best = s.summary.fastestS!, strip = useRef<HTMLOListElement>(null)
  // Many laps do not fit a phone: the best is in sight. Once the page is open: before that it has no width.
  useEffect(() => { const el = strip.current!, b = el.querySelector<HTMLElement>('.top')?.parentElement; if (b && el.scrollWidth > el.clientWidth) el.scrollLeft = b.offsetLeft - el.offsetLeft - el.clientWidth / 2 }, [s])
  const clean = laps.filter((l) => l.clean).map((l) => l.timeS).sort((a, b) => a - b), slow = Math.max(best + 0.3, clean[Math.floor((clean.length - 1) * 0.9)] ?? best)
  return (
    <ol class={`db-laps${laps.length > 30 ? ' many' : ''}`} aria-label="Laps" style={{ '--n': laps.length }} ref={strip}>
      {laps.map((l) => {
        const top = l.n === s.summary.fastestN, f = Math.max(0, Math.min(l.clean || top ? 1 : 0.3, (slow - l.timeS) / (slow - best)))
        return (
          <li key={l.n}>
            <button type="button" class={top ? 'top' : l.clean ? undefined : 'off'} title={`Lap ${l.n} · ${lapTime(l.timeS)} · ${top ? 'best' : gapTo(l.timeS, best)}${l.clean ? '' : ' · not counted'}`}
              aria-label={`Lap ${l.n}, ${lapTime(l.timeS)}${top ? ', your best' : l.clean ? '' : ', not counted'}`} onClick={() => pick(l.n)}>
              {laps.length <= 14 ? <em>{top ? lapTime(l.timeS) : gapTo(l.timeS, best)}</em> : null}
              <i style={{ height: `${Math.round(l.timeS - best > 2 * (slow - best) ? 4 : 12 + 60 * f)}%` }} />
              <span>{laps.length > 30 && !top && l.n % 5 ? '' : l.n}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function Page({ session: s, close, line: asked }: { session: Session; close: (then?: () => void) => void; /** Come to say where laps begin. */ line?: boolean }) {
  const late = useStore((x) => x.late)
  const pb = useStore((x) => x.pb), demo = useStore((x) => !!x.demo)
  const driver = useStore((x) => x.driver)   // not me: nothing here is a best of mine, or beside a run of mine
  const [stood, setStood] = useState<Standing | null>(null), [prev, setPrev] = useState<SessionRecord | null>(null)
  useEffect(() => {
    let live = true
    if (!pb) return
    void standing(s).then(async (p) => {
      if (!live) return
      setStood(p)
      const rec = p?.prev ? await recordingOf(p.prev, s.track.name!) : null
      if (live) setPrev(rec)
    }).catch((e) => console.warn('[debrief]', e))
    return () => void (live = false)
  }, [pb, s, late])

  const best = s.laps.find((l) => l.n === s.summary.fastestN)!, { lead, none, fades } = leadOf(s), first = lead?.row, look = useFocus(s)
  const mine = look?.items.flatMap((i) => cornersOver(i, look.ctx.corners) ?? []) ?? [], ringed = [...new Set(mine.length ? mine : lead ? [lead.n, ...topOf(s)] : usually(s)?.at ?? [])]   // those in focus, else those to start with
  // The film and the next step come once the page is there: they are asked of the social pages, which a recording does not wait for (WEB-289).
  const files = useStore((x) => x.files), [next, setNext] = useState<Next | null>(null), [filmless, noFilm] = useState(false), [more, setMore] = useState(false), now = useRef<(() => number | null) | null>(null)
  useEffect(() => {
    let live = true
    const t = setTimeout(() => void nextOf(best.n, lead?.n ?? null).catch((e): Next => { console.warn('[debrief]', e); return { film: null, rival: null } }).then((n) => { if (live) setNext(n) }), SEEN_MS)
    return () => { live = false; clearTimeout(t) }
  }, [s, best, files])
  // Whether what was tried since the last recording here did anything (SRV-43).
  const [worked, setWorked] = useState<{ all: Tried[]; View: typeof WorkedView; Thank: typeof ThankView; can: (t: Tried) => boolean } | null>(null)
  useEffect(() => {
    let live = true
    // Once the page is seen: a style sheet that is asked for before its first frame holds that back until it has come over the line (SRV-96).
    const t = setTimeout(() => { if (!demo) void import('./Worked').then(async (m) => { const all = await m.triedOf(s, () => live); if (live) setWorked(all.length ? { all, View: m.Worked, Thank: m.Thank, can: m.thanks } : null) }).catch((e) => console.warn('[debrief]', e)) }, SEEN_MS)
    return () => { live = false; clearTimeout(t) }
  }, [s, demo])
  // What a coach advised last, and what came of it: one figure of a corner, and no other one beside it (SRV-97.31).
  const [came, setCame] = useState<{ of: Came[] | 'wait'; View: typeof CameNow } | null>(null), [room, setRoom] = useState(false)
  useEffect(() => {
    let live = true, off = (): void => {}, late: ReturnType<typeof setTimeout> | undefined
    setCame(null); setRoom(false)
    if (!import.meta.env.VITE_ONLINE || demo || driver) return
    // Its room at once, where Home knows that something was advised here: it came seconds later, and what was being read moved away (SRV-96). An unnamed track may be the one; its clock comes later.
    let seen = false
    const known = (): void => void lasts.list().then((all) => { if (live && !seen) setRoom(all.some((x) => x.at < (s.stats?.report?.wall || Date.now()) && (!s.track.name || x.track === s.track.name))) }, () => {})
    known()
    const heard = onKept((names) => { if (names.includes(LAST)) known() })   // it was asked for while the recording was read (reviews/said.ts)
    const t = setTimeout(() => { seen = true; void import('../reviews/CameNow').then((m) => {
      if (live) off = m.watch(s, (of) => {
        clearTimeout(late)
        setCame(of.length ? { of, View: m.CameNow } : null)
        // Which track it is may be found only now, and then there is something.
        if (of.length || s.track.name || store.get().place?.s === s) setRoom(false); else late = setTimeout(() => setRoom(false), 4000)
      })
    }).catch((e) => { console.warn('[debrief]', e); if (live) setRoom(false) }) }, SEEN_MS)
    return () => { live = false; clearTimeout(t); clearTimeout(late); heard(); off() }
  }, [s, demo, driver])
  // Against an earlier run of the day; of its corners the list under it says no more ("can't say" for want of a note on the weather).
  const before = useBefore(s, !demo && !driver), told = new Set([...worked?.all.flatMap((x) => x.c.base?.enter ?? []) ?? [], ...(before && before !== 'wait' ? look?.items.filter((i) => i.fp === before.id).map((i) => i.enter) ?? [] : [])])
  // Until it is said whether it rained, nothing came of anything.
  const its = came && !(before && before !== 'wait' && before.rain) ? came : null, of_ = its && its.of !== 'wait' ? its.of.filter((c, i) => !i || c.days.length) : [], nOf = (t: Tried): number | undefined => numberAt(s.corners!, t.c.pair!.here), rest = worked?.all.filter((t) => !of_.some((c) => c.here === nOf(t))) ?? [], thank = of_[0]?.state === 'moved' ? worked?.all.find((t) => nOf(t) === of_[0]!.here && worked.can(t)) : undefined
  const space = room && !its && !(before && before !== 'wait' && before.rain)
  const film = files.length > 0 ? !filmless && (!next || !!next.film) : !filmless && !!next?.film   // without its files, that of the lap as it was posted
  // What the best lap did otherwise there: of a corner that was driven right once there is nothing else to go by (SRV-100). Read once the page is there.
  const [did, setDid] = useState<ReturnType<typeof onBest>>(null), [keeps, setKeeps] = useState<string | null>(null)
  useEffect(() => { setDid(null); if (!lead?.exit) return; const t = setTimeout(() => setDid(onBest(s, lead.n)), 30); return () => clearTimeout(t) }, [s, s.laps, lead?.n, lead?.exit])
  // Where laps begin, of a line that Pacer chose: said, with a press to put it right (SRV-100). "Pacer guessed the start line. Check it" stopped seven of eight, and none of them checked it.
  const [picking, pickLine] = useState<'' | 'pick' | 'busy'>(''), begins = useMemo(() => (s.track.provisional || asked || !s.track.name ? straightsOf(s) : []), [s, s.laps, s.track.provisional, s.track.name, asked]), now_ = begins.find((x) => x.here), wrong = matters(begins)
  useEffect(() => { let live = true; setKeeps(null); if (lead) void import('./keepNext').then((m) => m.keptAs(s, lead, did?.[1] ?? lead.why)).then((is) => { if (live) setKeeps(is) }, (e) => console.warn('[debrief]', e)); return () => { live = false } }, [s, lead?.n, did, picking])
  useEffect(() => { if (asked && begins.length) pickLine('pick') }, [])
  // On a phone the drawing is under what is said. And back to what is said of it, once it is done.
  const chose = useRef(false), fixed = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => { if (picking === 'pick') { chose.current = true; art.current?.scrollIntoView({ block: 'center' }); art.current?.querySelector('.db-ask')?.scrollIntoView({ block: 'nearest' }); (rings.current?.querySelector<HTMLElement>('.db-flag[aria-pressed=true]') ?? rings.current?.querySelector<HTMLElement>('.db-flag'))?.focus({ preventScroll: true }) } else if (!picking && chose.current) { chose.current = false; canvas.current?.closest('dialog')?.scrollTo({ top: 0 }); fixed.current?.querySelector('button')?.focus({ preventScroll: true }) } }, [picking])
  const begin = (x: Straight): void => {
    pickLine('busy')
    void import('./Sectors').then((m) => m.setLine(s, x.line, (ok) => { pickLine(ok === null ? 'pick' : ''); if (ok) return; void import('../kit/toast').then(({ toast }) => toast(ok === null ? 'The laps are still being timed. Try again in a moment.' : "Laps couldn't be timed from there. The line stays where it was.", { bad: true })) })).catch((e) => { pickLine(''); lost(e) })
  }
  // Said by the driver, it holds for this recording; under a name it holds for the next ones here too.
  const at = useStore((x) => (x.place?.s === s ? x.place : null))
  const name = (e: { currentTarget: HTMLElement }): void => { const from = e.currentTarget.closest('dialog')!.querySelector<HTMLElement>('.db-x')!; void import('./saveTrack').then((m) => m.saveAsTrack(s, from, true)).catch(lost) }
  const canvas = useRef<HTMLCanvasElement>(null), rings = useRef<HTMLDivElement>(null), art = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const place = (at: (x: number, y: number) => [number, number], [cx, cy]: [number, number]): void => {
      const all = [...rings.current?.children ?? []].flatMap((el) => { const { n, k, c: is } = (el as HTMLElement).dataset, c = is ? s.corners!.list.find((q) => `${q.n}` === is) : k === undefined ? s.corners!.list.find((q) => `${q.n}` === n) : begins[Number(k)]; if (!c) return []; const [x, y] = at(c.x, c.y), r = Math.atan2(y - cy, x - cx); return [{ el: el as HTMLElement, at: is ? [x + 20 * Math.cos(r), y + 20 * Math.sin(r)] as [number, number] : [x, y] as [number, number], is }] })
      const names: [number, number][] = [], wide = canvas.current!.clientWidth
      for (const { el, at: [x, y], is } of all) {
        if (is) { el.style.translate = `${x}px ${y}px`; continue }
        // Its name outside the track, unless a ring or a name is there already (two corners of a real hairpin are 30 px apart on a phone):
        // then the nearest side that is free (WEB-233).
        const out = Math.atan2(y - cy, x - cx), free = [0, 1, -1, 2, -2, 3, -3, 4].map((k) => out + (k * Math.PI) / 4).map((r) => ({ r, nx: x + 38 * Math.cos(r), ny: y + 34 * Math.sin(r) }))
          .find(({ nx, ny }) => nx > 20 && nx < wide - 20 && all.every((o) => o.el === el || Math.abs(o.at[0] - nx) > 34 || Math.abs(o.at[1] - ny) > 28) && names.every((n) => Math.abs(n[0] - nx) > 42 || Math.abs(n[1] - ny) > 26))
        const r = free?.r ?? out
        names.push([x + 38 * Math.cos(r), y + 34 * Math.sin(r)])
        el.style.translate = `${x}px ${y}px`
        el.style.setProperty('--ox', Math.cos(r).toFixed(3))
        el.style.setProperty('--oy', Math.sin(r).toFixed(3))
      }
    }
    const a = lapArt(canvas.current!, s, best, () => { const p = Math.max(62, art.current!.clientWidth * 0.1); return [p, p, p, p] }, place, () => now.current?.() ?? null)
    return () => a.stop()
  }, [s, best, ringed.join(), picking])

  const corner = (n: number) => { const c = s.corners?.list.find((x) => x.n === n); close(() => c && goToCorner(s, c.startDist)) }
  const bar = first && phasesOf(s, first[0])
  // The thirds are against the best lap; where the loss is not, what lies between the two is said as well (coaching.one_off_clause).
  const still = first && /one-off, ([\d.]+ s) quicker still/.exec(first[3])?.[1], offBest = still ? `Your best lap was ${still} quicker still here, once.` : ''
  const roof = roofed(s), weak = s.raw.absentChapters?.length || s.raw.unreadChapters?.length ? 'A part of this recording is missing: these are the laps of the rest' : s.track.provisional ? '' : s.timing ? weakly(s.timing, roof) : ''
  const good = asGood(s, true), gone = [...unseen(s.raw, s.laps, true, roof), ...stops(s), ...unalike(s), ...clockSays(s), ...(s.holed && lead ? [hid(s.holed)] : [])], [chip, words] = !stood || driver ? ['', ''] : stands(stood, rough(good) ? good.levelS : 0)
  // Whose laps these are, where another kart's were chosen with them.
  const unkept = useStore((x) => x.unkept), ran = useStore((x) => x.others?.length) && s.stats?.report?.wall ? ` of the run at ${clockOf(s.stats.report.wall)}` : ''
  const left = useStore((x) => x.left)
  const steady = rough(good) && !!s.steady
  const level = good && goodSays(good), missed = joinedSays(joinedOf(s.laps), best.timeS, lapTime)
  const speeds = (() => { let lo = Infinity, hi = 0; for (let i = best.startIdx; i <= best.endIdx; i++) { lo = Math.min(lo, s.speed[i]!); hi = Math.max(hi, s.speed[i]!) } return [lo, hi].map((v) => Math.round(v * U.kmh)) })()
  // The sheet itself, not by way of the page under this one: on a phone that has no button in sight, so "Share" opened the analysis and nothing else (SRV-101).
  const post = () => close(() => void import('../social/ShareSheet').then((m) => { const { files, view } = store.get(); m.openComposer({ session: s, files, lapN: best.n, whole: false, named: true, demo, shows: s.film ? 'film' : view || s.steadier !== undefined ? 'steady' : false }) }).catch((e) => { console.error(e); store.set({ error: "The share sheet didn't load. Try again." }) }))
  const compare = () => close(() => void import('./reference').then((m) => m.compareWith(prev!)).then((no) => no && store.set({ error: no })).catch((e) => { console.error(e); store.set({ error: "That comparison didn't open. Try again." }) }))
  const lost = (e: unknown): void => { console.error(e); store.set({ error: "That didn't load. Try again." }) }
  // One that is posted goes to drivers here; "Send to a friend" had no friend in it, only a file to be sent some other way (SRV-100: three of three closed it and went another way round).
  const [posted, setPosted] = useState<string | null>(null)
  useEffect(() => { let live = true; if (import.meta.env.VITE_ONLINE && !demo) void Promise.all([import('../social/mine'), import('../social/api')]).then(async ([m, { api }]) => {
    // By its time too: a start line that was moved since cuts other laps under the same numbers.
    for (const id of await m.postsOf(s, best.n)) { const p = await api.post(id).catch(() => null); if (p && (await m.lapOf(s, p))?.n === best.n) { if (live) setPosted(id); return } }
    if (live) setPosted(null)
  }).catch(() => {}); return () => { live = false } }, [s, best, demo])
  const sends = posted ? 'Send to a driver' : import.meta.env.VITE_ONLINE ? 'Send as a file' : 'Send to a friend'
  const send = () => close(() => posted ? void import('../community/send').then((m) => m.openSend({ kind: 'lap', postId: posted }, document.querySelector<HTMLElement>('.track-name') ?? document.body)).catch(lost) : void import('../friends/SendFriend').then((m) => m.sendKey(document.querySelector<HTMLElement>('.track-name'), `open-${best.n}`)).catch(lost))
  const pair = () => close(() => void import('../friends/Choices').then((m) => m.openChoices(`open-${best.n}`)).catch(lost)), /** With no corner to name it is the next thing to do. */ pairs = !demo && !!next && !next.rival && none.includes(NONE)
  const note = (): void => void import('./NoteNext').then((m) => m.openNote(s)).catch(lost)
  const keepIt = async (): Promise<void> => {
    const from = document.activeElement, m = await import('./keepNext').catch(lost)
    if (!m || !lead) return
    try { setKeeps(await m.keepNext(s, lead, did?.[1] ?? lead.why)); queueMicrotask(() => focusBack(document.querySelector('.db-kept a'), from)) } catch (e) {
      const { FULL } = await import('../store/card'), { toast } = await import('../kit/toast'), full = (e as Error).message === FULL
      if (!full) console.error(e)
      toast(full ? `${FULL}.` : "That wasn't kept. Try again.", { bad: true })
    }
  }
  const line = () => close(() => { const from = document.activeElement; if (phone.matches) showTab('track'); requestAnimationFrame(() => setTimeout(() => { const b = document.querySelector<HTMLElement>('.map-ask button'); b?.scrollIntoView({ block: 'center' }); focusBack(b, document.querySelector('main.session') ?? from) }, 60)) })
  return (
    <>
      <header class="db-top">
        <h2 id="db-h">{usePlace(s)}</h2>
        {demo ? <span class="db-tag">Sample</span> : s.track.name ? null : <button type="button" class="db-name" onClick={name}>{at ? 'Rename' : 'Name it'}</button>}
        <button type="button" class="db-x" aria-label="Close" onClick={() => close()}><Icon name="x" size={24} /></button>
      </header>
      {film ? <DebriefFilm film={next?.film ?? null} n={best.n} gone={() => noFilm(true)} now={now}><KeepSlot files={files} /></DebriefFilm> : null}
      <div class="db-art" ref={art}>
        <canvas ref={canvas} role="img" aria-label={`Lap ${best.n}, your best, drawn by its speed: ${speeds[0]} to ${speeds[1]} ${U.speed}`} />
        <div class="db-rings" ref={rings}>
          {picking ? s.corners!.list.map((c) => <b key={`c${c.n}`} class="db-cn" data-c={c.n} aria-hidden="true">C{c.n}</b>) : null}
          {picking ? begins.map((x, k) => (
            <button key={`k${k}`} type="button" class="db-flag" data-k={k} aria-pressed={x.here} disabled={picking === 'busy'} aria-label={`Laps begin between corner ${x.from} and corner ${x.to}: best lap ${lapTime(x.bestS)}${x.here ? ', as now' : ''}`} onClick={() => begin(x)}><i><Icon name="flag-checkered" size={18} /></i><span>{lapTime(x.bestS).slice(0, -1)}</span></button>
          )) : ringed.filter((n) => s.corners?.list.some((c) => c.n === n)).map((n) => (
            <button key={n} type="button" data-n={n} aria-label={`Show C${n} in the analysis`} onClick={() => corner(n)}><i /><span>C{n}</span></button>
          ))}
        </div>
        {picking ? <p class="db-ask" role="status">{picking === 'busy' ? 'Timing the laps from there…' : <>Tap the flag on the straight with the finish line. Beside it: your best lap from there, give or take a few hundredths. <button type="button" onClick={() => pickLine('')}>Leave it</button></>}</p> : null}
        <p class="db-key" aria-hidden="true">{speeds[0]}<i />{speeds[1]} {U.speed}</p>
      </div>
      <div class="db-lead">
        <LazyPutIn close={close} />
        {left ? <p class="db-weak">{left}</p> : null}
        {chip ? <p class={`db-chip ${stood!.kind}`}><span>{chip}</span></p> : <p class="db-label">Best lap{ran}{driver ? `, driven by ${driver}` : ''}</p>}
        <Time s={best.timeS} />
        <p class="db-stood">{words || `Lap ${best.n} of ${s.laps.length}`}</p>
        {before ? <SinceRun of={before} s={s} bare={its || space ? of_.map((c) => c.here) : undefined} but={new Set(rest.flatMap((t) => nOf(t) ?? []))} /> : null}
        {its ? <its.View s={s} of={its.of} close={close}>{thank && worked ? <worked.Thank of={thank} s={of_[0]!.s!} /> : null}</its.View> : space ? <section class="db-room" aria-busy="true" aria-label="Did it work?" /> : null}
        {level ? <p class="db-why">{level}{steady ? <> <button type="button" class="db-steady" onClick={() => close(toSteadier)}>Steadier times</button></> : null}</p> : null}
        {weak ? <p class="db-weak">{weak}</p> : null}
        {gone.map((t) => <p key={t} class="db-weak db-gone">{t}</p>)}
        <DayLine s={s} class="db-weak db-line" />
        {unkept ? <p class="db-weak db-line">{unkeptSays(unkept)}</p> : null}
        <div role="status"><LazyNewer class="db-weak db-line" close={close} /></div>
        {picking || (!s.track.provisional && (s.track.name || demo || !now_)) ? null : !s.track.provisional ? <p class="db-weak db-line db-said" ref={fixed}><span>Laps begin where you said, and corners are counted from there.</span> <button type="button" onClick={() => pickLine('pick')}>Change it</button></p> : now_ && begins.length > 1 ? <p class="db-weak db-line" ref={fixed}>Laps begin on the straight after corner {now_.from}{wrong ? '' : ', and another would change little'}. <button type="button" onClick={() => pickLine('pick')}>Not there?</button></p>
          : <p class="db-weak db-line">Laps begin at a line that Pacer chose. <button type="button" onClick={line}>See it</button></p>}
        {s.track.unlike && !s.track.name ? <p class="db-why">Another layout than {s.track.unlike}, which lies here too. Times on the two can’t be compared{before ? '' : `: ${lapTime(best.timeS)} is your best on this one`}.</p> : null}
        {at?.id && !demo ? <p class="db-weak db-line">{s.track.name && s.track.name !== at.name ? `Others here call it ${at.name}.` : `Others drive here, and call it ${at.name}.`} <a href={`#/track/${encodeURIComponent(at.id)}`}>See their laps</a></p> : null}
        {s.track.unpassed && !s.track.name ? <p class="db-weak db-line">GPS hardly ever caught the start line of {s.track.unpassed}, or this is another layout of it. Laps begin elsewhere here, and its best times stay apart from these.</p> : null}
        {s.track.provisional && !demo && !before && !s.track.unlike && !s.track.unpassed ? <Elsewhere s={s} best={lapTime(best.timeS)} /> : null}
        {worked && rest.length ? <worked.View all={rest} close={close} /> : null}
        {fades ? <p class="db-why db-fades">Your laps got slower towards the end, each by about {fades}.</p> : null}
        {lead ? (
          <section class="db-find" aria-label="Where to start">
            {lead.whole ? <p class="db-say"><b>Corner {lead.n}</b> and the way out of it cost you <b class="loss">{lead.lost}</b> a lap. Only your best lap got the corner right.</p>
              : first ? <p class="db-say"><b>Corner {lead.n}</b> costs you <b class="loss">{lead.lost}</b> a lap against your {still ? 'second-quickest pass' : toSecond(first[3]) ? 'two quickest passes' : 'best lap'}.</p>
              : <p class="db-say">The way out of <b>corner {lead.n}</b> costs you <b class="loss">{lead.lost}</b> a lap on the straight after it, against your best there.</p>}
            {did || lead.why ? <p class="db-why db-do">{did?.[0] ?? lead.why}</p> : null}
            {offBest ? <p class="db-why">{offBest}</p> : null}
            {bar && Math.max(...bar) >= LEVEL_S ? <PhaseBar of={bar} said /> : null}{/* none of its thirds told apart by GPS: three figures that say nothing (SRV-79) */}
            <p class="db-kept" role="status" hidden={!keeps}>{keeps ? <><Icon name="check" size={20} /><span>Kept for next time.</span> <a href={to.card(keeps)}>See it</a></> : null}</p>
            {keeps ? null : <button type="button" class="db-keep-it" onClick={() => void keepIt()}><Icon name="steering-wheel" size={20} />Keep this for next time</button>}
          </section>
        ) : none || s.coaching?.empty ? <p class="db-why db-none">{before && before !== 'wait' && none.includes(NONE) ? `Nothing else stands out: no corner is weak beside your own best lap. ${MORE}` : none || s.coaching!.empty!.title}</p> : null}
        {!lead && !demo && s.corners ? <button type="button" class="db-keep-it" onClick={note}><Icon name="steering-wheel" size={20} />Write a note for next time</button> : null}
        <Focus session={s} of={look} top={topOf(s)} told={told} />
        {missed ? <p class="db-weak db-missed">{missed}</p> : null}
        <div class="db-acts">
          {/* What somebody has just brought a film for (SRV-101): six of six looked for it here. */}
          {demo ? null : <button type="button" class="go" onClick={post}>Post this lap</button>}
          {!next ? <button type="button" class={demo ? 'go wait' : 'wait'} disabled>&nbsp;</button>
            : next.rival ? <button type="button" class={demo ? 'go' : 'db-rival'} onClick={() => close(() => (location.hash = next.rival!.href))}><span>{next.rival.at ? `See ${next.rival.name} in C${next.rival.at.n}` : `Compare with ${next.rival.name}`}</span><small>{next.rival.at ? `${hundredths(Math.round(1000 * next.rival.at.byS))} s quicker there than your best lap` : `${next.rival.byS.toFixed(3)} s quicker here`}{next.rival.sample ? ' · Sample' : ''}</small></button>
            : demo ? <button type="button" class="go" onClick={() => close(openWhere)}>See where the time is</button>
            : pairs ? <button type="button" onClick={pair}>Compare this lap</button> : posted ? <button type="button" onClick={send}>{sends}</button> : <button type="button" onClick={pair}>Compare this lap</button>}
          <button type="button" onClick={() => close()}>Open analysis</button>
          <button type="button" class="db-more" aria-expanded={more} aria-label={more ? 'Fewer' : 'More'} title={more ? 'Fewer' : 'More'} onClick={() => setMore(!more)}><Icon name={more ? 'caret-up' : 'dots-three'} size={22} /></button>
          {more ? <>
            {demo && next && !next.rival ? null : <button type="button" onClick={() => close(openWhere)}>Where the time is</button>}
            {!demo && (next?.rival || pairs || !posted) ? <button type="button" onClick={send}>{sends}</button> : null}
            {prev ? <button type="button" onClick={compare}>Compare with your previous best</button> : null}
            {pairs || (!posted && next && !next.rival) ? null : <button type="button" onClick={pair}>Compare this lap</button>}
            {demo || !lead ? null : <button type="button" onClick={note}>Write a note for next time</button>}
            <button type="button" onClick={() => close(() => (location.hash = '#/recap/open'))}>Recap</button>
            {demo ? <button type="button" onClick={post}>Share</button> : null}
          </> : null}
        </div>
        {demo || !more ? null : <label class="db-keep"><input type="checkbox" role="switch" defaultChecked={landsHere()} onChange={(e) => landHere(e.currentTarget.checked)} /><i aria-hidden="true" />New recordings open here</label>}
      </div>
      <Strip session={s} pick={(n) => close(() => store.set({ selectedLapN: n }))} />
    </>
  )
}

/** Its first frame is there, and it has come in (debrief.css db-in). */
const SEEN_MS = 300
/** Opens it over the page; `from` gets the focus back. */
export function openDebrief(from: HTMLElement | null = null, /** To say where laps begin. */ line = false): void {
  const s = store.get().session
  if (!s || s.summary.fastestN === null || document.querySelector('dialog[open]:not(.going)')) return   // a sheet on its way out (kit/Sheet) doesn't hold it up
  const box = document.createElement('dialog')
  box.className = 'debrief'
  box.dataset.theme = 'dark'
  box.setAttribute('aria-labelledby', 'db-h')
  // What one waited for, with the name of the page: who hears it had to read on for it (SRV-105).
  const best = s.laps.find((l) => l.n === s.summary.fastestN)
  if (best) box.setAttribute('aria-description', `Best lap ${lapTime(best.timeS)}, lap ${best.n} of ${s.laps.length}`)
  box.addEventListener('keydown', (e) => e.stopPropagation()) // the page's own keys stay out
  const off = store.subscribe((x) => { if (x.session !== s) shut() }), away = (): void => shut()
  addEventListener('hashchange', away)   // Back, or a link: it is a page of this recording, and does not stay over another (WEB-289)
  let over = false
  // In the step that shuts it: the browser says `close` a tenth of a second later, and seconds later while a recording is worked out. Until then the keys were on "Create" (SRV-105).
  const shut = (): void => {
    if (over) return
    over = true
    if (box.open) box.close()
    off()
    removeEventListener('hashchange', away)
    render(null, box)
    box.remove()
    if (from) return focusBack(from)
    // It came by itself, after a file was chosen from a menu: on with the recording, and not with that menu's button (SRV-105).
    // Not drawn yet on a slow machine it is waited for, as long as nobody went on by themselves (SRV-94).
    const was = document.activeElement, until = Date.now() + 10_000, lead = (): void => {
      if (document.activeElement !== was || store.get().session !== s || document.querySelector('dialog[open]') || !(was === document.body || was?.closest('#nav, #topbar'))) return
      const there = [...document.querySelectorAll<HTMLElement>('main.session :is(h1, [role=tab][aria-selected=true])')].find((e) => e.getClientRects().length)
      if (there) there.focus({ preventScroll: true }); else if (Date.now() < until) setTimeout(lead, 100)
    }
    lead()
  }
  box.addEventListener('close', shut)
  box.addEventListener('cancel', (e) => { if (e.target === box) { e.preventDefault(); shut() } })
  document.body.append(box)
  render(<Page session={s} line={line} close={(then) => { shut(); then?.() }} />, box)
  modal(box)
  box.focus()
}

/** A recording this browser did not have opens on it (LibraryController.landing), whatever there is to say of it: the switch on it says that new ones do,
 *  and one at a known track with no corner to name, of an estimated clock or with a part missing did not (WEB-307; unlike the desktop's). The page says
 *  what is weak. Elsewhere than on the recording, or where the driver chose the analysis, a new best is one line. */
/** True: it opens. */
export function land(s: Session): boolean {
  if (store.get().session !== s || s.summary.fastestN === null) return false
  const social = document.body.classList.contains('social')
  const opens = !social && landsHere()
  if (opens) openDebrief()
  else void import('./best').then((m) => m.moment(s)).catch((e) => console.warn('[best]', e))
  // No corner to keep in focus over a guess, a weak clock, a sky under which other corners seem to cost the most, or a part of the laps.
  if (social || s.track.provisional || !s.timing || degraded(s.timing) || s.raw.absentChapters?.length || s.raw.unreadChapters?.length || s.raw.cutChapters?.length || !s.coaching?.rows.length || rough(asGood(s))) return opens
  void prefill(s, topOf(s)).catch((e) => console.warn('[focus]', e))
  return opens
}

/** An unnamed track is looked for among those here (WEB-308); asked from here, for boot.ts has this one already. */
export const place = (s: Session): void => { if (!s.track.name && !s.videoOnly) void import('./findPlace').then((m) => m.findPlace(s)).catch(console.warn) }
