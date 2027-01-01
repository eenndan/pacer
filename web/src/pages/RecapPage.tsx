// A recap (WEB-221): the day, the month or the season in five full screens, to be swiped through and posted. `#/recap/<session>`, `open`, `r.<recording>`,
// `2026-12`, `2026`; `?of=<handle>`: another driver's month.
import { hundredths } from '../app/format'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { action } from '../community/actions'
import { openSend } from '../community/send'
import { useLive } from '../community/use'
import { openDuelForm } from '../duels/DuelForm'
import { cutsOf, endOf } from '../duels/faceOff'
import { openPicture } from '../duels/PictureSheet'
import { RaceMap } from '../duels/RaceMap'
import { Shot } from '../community/Shot'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Empty } from '../kit/controls'
import { DeltaPill, LapTime, RankChip } from '../kit/marks'
import { heat, reducedMotion } from '../kit/theme'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { api } from '../social/api'
import type { SessionLaps } from '../social/contracts'
import { to } from '../social/routes'
import { shareALap } from '../social/shareALap'
import { lineOf } from '../social/ui'
import { numbers, paintRecap } from '../recap/picture'
import { type Tale, grewIn, taleOfSession, taleOfTime, timeOf } from '../recap/work'
import { againstSays, alone, type CardKind, cardsOf, gainLine, placeLine, whose } from '../recap/words'
import type { PageProps } from './index'
import '../duels/duels.css'
import '../recap/recap.css'

function Bars({ s, on }: { s: SessionLaps; on: boolean }) {
  const { laps, bestN } = s, good = laps.filter((l) => !l.off).map((l) => l.timeS), lo = Math.min(...good), hi = Math.max(...good)
  return (
    <div class={`rc-bars ${on ? 'on' : ''}`} role="img" aria-label={`Lap times in the order driven, the best on lap ${bestN}`}>
      {laps.map((l, i) => { const f = 1 - Math.min(1, (Math.min(l.timeS, hi) - lo) / (hi - lo || 1)); return <span key={l.n} class={l.n === bestN ? 'best' : l.off ? 'off' : undefined} title={`Lap ${l.n}`}><i style={{ height: `${12 + f * 88}%`, background: l.n === bestN ? undefined : heat(f * 0.72), transitionDelay: `${i * 40}ms` }} /><small>{laps.length < 16 || l.n === bestN || i === 0 ? l.n : ''}</small></span> })}
    </div>
  )
}

function Next({ t }: { t: Tale }) {
  const [goal, setGoal] = useState(false), n = t.near
  const aim = () => api.setGoal({ postId: n!.post.id }).then(() => { setGoal(true); toast(`Goal set: beat ${n!.user.name}`) }, (e) => toast(lineOf(e), { bad: true }))
  const duel = () => void openDuelForm(t.mine ? (n ? { handle: n.user.handle, trackId: n.post.track.id, vehicleClass: n.vehicleClass } : {}) : { handle: t.who.handle, ...(t.best?.post ? { trackId: t.best.post.track.id, vehicleClass: t.best.post.vehicleClass } : {}) })
  const review = action('review'), post = t.best?.post
  return (
    <div class="rc-next">
      {t.mine && n && !t.open ? <button type="button" class="k-btn" aria-pressed={goal} disabled={goal} onClick={() => void aim()}><Icon name={goal ? 'check' : 'flag-checkered'} size={22} />{goal ? 'Goal set' : `${n.level ? 'Aim for under' : 'Aim to beat'} ${n.timeS.toFixed(3)}`}</button> : null}
      <button type="button" class="k-btn" onClick={duel}><Icon name="lightning" size={22} />{t.mine ? (n ? `Challenge ${n.user.name}` : 'Challenge somebody') : `Challenge ${t.who.name}`}</button>
      {n && post ? <a class="k-btn" href={to.learn(n.post.id, post.id)}><Icon name="path" size={22} />Learn C{t.next?.corner ?? 1} from {n.user.name.split(' ')[0]}</a> : null}
      {review && post && t.mine ? <button type="button" class="k-btn" onClick={(e) => void review.run({ kind: 'lap', postId: post.id }, e.currentTarget)}><Icon name="chat-circle-dots" size={22} />Ask for a review</button> : null}
    </div>
  )
}

function Card(props: { t: Tale; kind: CardKind; on: boolean; near: boolean }) {
  const { t, kind, on } = props, b = t.best, n = t.near
  const head = (title: string, line?: ComponentChildren) => <header><h2>{title}</h2>{line ? <p>{line}</p> : null}</header>
  switch (kind) {
    case 'time': return <>
      {b?.post ? <span class="rc-back"><Shot post={b.post} ratio="9:16" /></span> : null}<header class="rc-time"><h2>{t.title}</h2></header>
      <div class="rc-art">{b && !b.post ? <TrackArt line={b.line} run={on} bare /> : null}</div>
      <dl class="rc-numbers">{numbers(t).map(([v, name]) => <div key={name}><dd class="tnum">{v}</dd><dt>{name}</dt></div>)}</dl></>
    case 'best': return <>
      {head(t.time ? `Best lap of ${t.title}` : `${whose(t)} best lap`, `${b!.post?.track.name ?? t.title}${b!.post ? ` · ${b!.post.vehicleClass}` : ''}`)}
      <div class="rc-art"><TrackArt line={b!.line} run={on} bare /></div>
      <div class="rc-foot"><LapTime s={b!.timeS} class="rc-hero" /><p class="rc-place">{t.place ? <RankChip rank={t.place.rank === 1 ? 'record' : 'off'}>P{t.place.rank}</RankChip> : null}{placeLine(t)}{t.place && t.place.rank > 1 && t.place.byS ? <span class="tnum">{t.place.byS.toFixed(3)} to the record</span> : null}</p></div></>
    case 'laps': { const s = t.session!, first = s.laps.find((l) => !l.off)!; return <>
      {head(`${s.laps.length} laps`, t.gain ? <><b class="tnum">{t.gain.byS.toFixed(3)} s</b> from lap {first.n} to the best</> : `Quickest on lap ${s.bestN}`)}
      <Bars s={s} on={on} />
      <div class="rc-foot rc-pair"><span><small>Lap {first.n}</small><LapTime s={first.timeS} /></span>{first.n === s.bestN ? null : <><Icon name="arrow-right" size={28} /><span><small>Lap {s.bestN}</small><LapTime s={b!.timeS} /></span></>}</div></> }
    case 'gain': { const g = t.gain, say = gainLine(t), part = g?.third ? [(g.third.n - 1) / 3, g.third.n / 3] as const : null; return <>
      {head(say.head, say.line)}
      <div class="rc-art">{g?.face && props.near ? <RaceMap face={g.face} users={[t.who, { name: `L ${g.firstN}`, avatarSeed: 250 }]} names={[`Lap ${b!.n}`, `Lap ${g.firstN}`]} window={g.cut ? [Math.max(0, g.cut.from - 0.01), Math.min(1, g.cut.to + 0.015)] : null} part={g.cut?.part ?? null} end={g.cut ? endOf(g.cut) : { s: b!.timeS - g.firstS, level: 0.0005 }} auto bare />
        : <TrackArt line={part && b ? { x: b.line.x, y: b.line.y, speed: b.line.x.map((_, i, all) => { const f = i / (all.length - 1); return f >= part[0] && f <= part[1] ? 1 : 0 }) } : b!.line} bare />}</div>
      {g ? <div class="rc-foot rc-pair"><span><small>Lap {g.firstN}</small><LapTime s={g.firstS} /></span><Icon name="arrow-right" size={28} /><span><small>Best</small><LapTime s={b!.timeS} /></span></div> : null}</> }
    case 'near': { const won = n!.face ? cutsOf(n!.face.answer).filter((c) => c.by === 0).length : 0, theirs = n!.face ? cutsOf(n!.face.answer).filter((c) => c.by === 1).length : 0; return <>
      {head(`${n!.user.name} is next`, <><b class="tnum">{n!.byS.toFixed(3)} s</b> {n!.level ? 'ahead, too close for GPS to be sure' : 'ahead'}{won || theirs ? ` · corners ${won} : ${theirs}` : ''}</>)}
      <div class="rc-art">{n!.face && props.near ? <RaceMap face={n!.face} users={[t.who, n!.user]} names={[t.mine ? 'You' : t.who.name, n!.user.name]} end={{ s: n!.byS, level: n!.level ? Infinity : 0.0005 }} auto bare /> : null}</div>
      <div class="rc-foot rc-duel">{([[t.who, b!.timeS, t.mine ? 'You' : t.who.name], [n!.user, n!.timeS, n!.user.name]] as const).map(([u, s, name], i) => <span key={i} class={`s${i}`}><Avatar user={u} size={84} /><small>{name}</small><LapTime s={s} /></span>)}</div>
      {b!.post ? <a class="k-btn rc-link" href={to.compare(n!.post.id, b!.post.id)}><Icon name="square-split-horizontal" size={20} />Compare the laps</a> : null}</> }
    case 'grounds': return <>
      {head('Track by track')}
      <ul class="rc-grounds">{t.time!.grounds.slice(0, 4).map((g) => <li key={`${g.id}${g.vehicleClass}`}><a href={to.track(g.id)}><TrackArt line={g.line} bare /><span><b>{g.name}</b><LapTime s={g.bestS} />{g.gainS ? <DeltaPill s={-g.gainS} size="s" bare /> : <small>{g.laps === 1 ? '1 lap' : `${g.laps} laps`}</small>}</span></a></li>)}</ul></>
    case 'next': { const c = t.next; return <>
      {head(c ? `Next: C${c.corner}` : n ? 'Next: the small ones' : alone(t).head, c ? <>{n!.user.name} is <b class="tnum">{hundredths(c.ms)} s</b> quicker there</> : n ? againstSays(n) : alone(t).line)}
      <div class="rc-art">{c && n?.face && props.near ? <RaceMap face={n.face} users={[t.who, n.user]} names={[t.mine ? 'You' : t.who.name, n.user.name]} window={[Math.max(0, c.from - 0.01), Math.min(1, c.to + 0.015)]} part={c.part} end={endOf(c)} auto bare /> : b ? <TrackArt line={b.line} run={on} bare /> : null}</div>
      <Next t={t} /></> }
  }
}

export default function RecapPage({ args: [id = ''], q }: PageProps) {
  const time = useMemo(() => timeOf(id), [id]), of = new URLSearchParams(q).get('of') ?? undefined
  const page = useLive(() => (time ? taleOfTime(...time, of) : taleOfSession(id)), [id, q]), t = page.data, cards = t ? cardsOf(t) : []
  const [at, set] = useState(0), row = useRef<HTMLDivElement>(null), touch = useRef(false)
  const go = (i: number) => { const el = row.current; if (el && i >= 0 && i < cards.length) el.scrollTo({ left: i * el.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' }) }
  const leave = () => { if (touch.current) history.back(); else location.hash = '#/me' }
  useEffect(() => { touch.current = history.length > 1; document.body.classList.add('rc-open'); return () => document.body.classList.remove('rc-open') }, [])
  // The keys are the page's while something in it has the focus (social/nav.ts).
  useLayoutEffect(() => { if (t && !row.current?.closest('.rc')?.contains(document.activeElement)) document.querySelector<HTMLElement>('.rc h1')?.focus({ preventScroll: true }) }, [!t])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'ArrowRight') go(at + 1)
      else if (e.key === 'ArrowLeft') go(at - 1)
      else if (e.key === 'Escape') leave()
      else return
      // The browser's own scroll by keys would stop ours.
      e.preventDefault()
      e.stopPropagation()
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  })
  const x = <button type="button" class="k-icon-btn" aria-label="Close" onClick={leave}><Icon name="x" /></button>
  // A year that has only begun has nothing in it, and the one before is what is looked for then.
  const before = !page.error && id === String(new Date().getFullYear()) ? String(+id - 1) : null
  if (page.error || (t && !cards.length)) return <div class="rc" data-theme="dark"><div class="rc-top">{x}</div><Empty title={page.error ?? (t!.mine ? `Nothing driven in ${t!.title} yet` : `No laps in ${t!.title}`)} icon="flag-checkered" action={page.error && time && !of ? { label: 'Make a profile', href: '#/me' } : before ? { label: `See ${before}`, href: `${to.recap(before)}${q ? `?${q}` : ''}` } : t?.mine ? { label: 'Add a lap', onClick: shareALap } : { label: 'Back', onClick: leave }} /></div>
  if (!t) return <div class="rc" data-theme="dark" aria-busy="true" aria-label="Loading the recap"><div class="rc-top">{x}</div></div>
  const kind = cards[Math.min(at, cards.length - 1)]!, post = t.best?.post
  const share = () => openPicture({ name: `recap-${kind}`, label: `${t.title}: ${kind}`, paint: (c, h) => paintRecap(c, h, t, kind), ...(post ? { story: { kind: 'lap' as const, postId: post.id }, words: t.time ? `${t.title} in laps` : `${whose(t)} day at ${t.title}` } : {}) })
  // What the card is about is what goes: of a month or a year in which they got quicker, the two laps that say so, the later as what became of the earlier. One lap alone went, and whoever got it saw a time (SRV-101).
  const send = async (from: HTMLElement) => { const grew = t.time && (kind === 'time' || kind === 'grounds') ? await grewIn(t).catch(() => null) : null; await openSend(grew?.what ?? { kind: 'lap', postId: post!.id }, from, grew?.words) }
  return (
    <article class="rc" data-theme="dark" aria-label={`Recap: ${t.title}`}>
      <div class="rc-stage">
        <div class="rc-top">
          <div class="rc-segs" aria-hidden="true">{cards.map((k, i) => <i key={k} class={i <= at ? 'on' : undefined} />)}</div>
          <h1 tabIndex={-1}>{t.title}<small>{t.sub}</small></h1>{t.sample || t.near ? <span class="k-chip tag">Sample{t.mine ? ' rival' : ''}</span> : null}{x}
        </div>
        <div class="rc-row" ref={row} tabIndex={0} role="group" aria-label={`Card ${at + 1} of ${cards.length}`} onScroll={(e) => { const el = e.currentTarget, i = Math.round(el.scrollLeft / el.clientWidth); if (i !== at) set(i) }}>
          {cards.map((k, i) => <section key={k} class={`rc-card ${k}`} aria-label={`${i + 1} of ${cards.length}`} {...(i === at ? {} : { inert: true })}><Card t={t} kind={k} on={i === at} near={i === at} /></section>)}
        </div>
        <div class="rc-bar">
          <button type="button" class="k-icon-btn rc-step" aria-label="Previous card" disabled={!at} onClick={() => go(at - 1)}><Icon name="caret-left" /></button>
          <button type="button" class="k-btn primary" onClick={() => void share()}><Icon name="share-network" size={20} />Share this</button>
          {post ? <button type="button" class="k-btn" onClick={(e) => void send(e.currentTarget)}><Icon name="paper-plane-tilt" size={20} />Send</button> : t.open ? <button type="button" class="k-btn" onClick={shareALap}><Icon name="plus-square" size={20} />Post</button> : null}
          <button type="button" class="k-icon-btn rc-step" aria-label="Next card" disabled={at >= cards.length - 1} onClick={() => go(at + 1)}><Icon name="caret-right" /></button>
        </div>
      </div>
      <button type="button" class="k-icon-btn rc-go prev" aria-label="Previous card" disabled={!at} onClick={() => go(at - 1)}><Icon name="caret-left" size={28} /></button>
      <button type="button" class="k-icon-btn rc-go next" aria-label="Next card" disabled={at >= cards.length - 1} onClick={() => go(at + 1)}><Icon name="caret-right" size={28} /></button>
    </article>
  )
}
