// "Learn this lap" (WEB-120): a shared lap one corner at a time, the one the reader loses most in first. Each step has that
// stretch alone: both lines, both speeds, what was measured, the video round and round, and what the lap's driver wrote about
// it. The driver writes those notes here: they are comments pinned to the corner (WEB-107). The figures and the locking of the
// videos are the lap page's own (cornerWork.ts in the worker, clipSync.ts, pairSync.ts). A chunk of its own.

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { api } from './api'
import { askCorners } from './askCorners'
import type { Clip, Stretch } from './clipSync'
import { cornerAt } from './CornersLater'
import { COMMENT_MAX, type Comment, type LapPost, type LapTelemetry } from './contracts'
import { M, drawChart, readout } from './draw'
import { patchFeed, requestKey } from './kept'
import type { CornerRow } from './learn'
import './learnLap.css'
import { drawBrakes, drawStretch } from './learnDraw'
import { factsOf, leadOf, sliceOf, stepsOf } from './lesson'
import { LapVideo } from './LapVideo'
import { atFraction } from './maths'
import { MentionInput } from './MentionInput'
import { Rewrite, Undo, typing, useDraft, type Gone } from './Rewrite'
import { type Ref, type Refs, bestBeside, chosen, laidOn, loadRefs, telemetryOf } from './refs'
import { to } from './routes'
import { Byline, Canvas, Edited, Failed, Heading, MyLaps, day, failed, follows, plural, useAsync, Words } from './ui'

const SWIPE = 60   // px sideways, and twice as far as up or down

/** The lap it is held to: the one the address names, or else the reader's quickest here. One's own lap is opened to write on it. */
function mineOf(d: Refs, vs: string | null): Ref | null {
  if (vs) return chosen(d, vs, null).picked
  return d.isMine ? null : d.mine[0] ?? (d.open.sure ? d.open.laps[0] : undefined) ?? null
}

/** Both speeds over the stretch, scrubbed as the lap page's chart is. */
function Speeds(props: { a: LapTelemetry; b: LapTelemetry | null; part: Stretch; row: CornerRow; notes: number[]; at: number; onAt: (f: number) => void; clip: () => Clip | null; film: boolean }) {
  const { a, b, part, row } = props, [from, till] = part, len = till - from
  const lap = useMemo(() => sliceOf(a, part), [a, part]), ref = useMemo(() => b && sliceOf(b, part), [b, part])
  const f = Math.min(1, Math.max(0, (props.at - from) / len)), go = (x: number) => props.onAt(from + Math.min(1, Math.max(0, x)) * len)
  const pins = useMemo(() => props.notes.filter((p) => p >= from && p <= till).map((p) => (p - from) / len), [props.notes, part])
  const brakes = [row.a, ...(b ? [row.b] : [])].map((p, i) => (p.brakeM === null ? null : (row.apex - p.brakeM / (i ? b! : a).lengthM - from) / len))
  const scrub = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    go((e.clientX - r.left - M.l) / Math.max(1, r.width - M.l - M.r))
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === ' ' && props.film) props.clip()?.toggle()
    else {
      const step = (e.shiftKey ? 10 : 1) / 100, x = { ArrowLeft: f - step, ArrowRight: f + step, Home: 0, End: 1 }[e.key]
      if (x === undefined) return
      go(x)
    }
    e.preventDefault()
  }
  return (
    <div class="soc-chart" role="slider" tabIndex={0} aria-label="Position in the corner" aria-valuemin={0} aria-valuemax={Math.round(lap.lengthM)}
      aria-valuenow={Math.round(f * lap.lengthM)} aria-valuetext={readout(lap, ref, f)} onKeyDown={key}
      onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) } }}
      onPointerMove={(e) => { if (follows(e, props.clip()?.playing)) scrub(e) }}>
      <Canvas class="soc-chart-c" deps={[lap, ref, f, pins]} label="Speed through the corner" draw={(c, s) => {
        drawBrakes(c, s, (row.enter - from) / len, (row.exit - from) / len, brakes)
        drawChart(c, s, lap, ref, f, pins)
      }} />
    </div>
  )
}

/** The driver's own words about a corner, and on their own lap the way to write them. */
function Notes(props: { post: LapPost; isMine: boolean; row: CornerRow; notes: Comment[]; onSaid: (c: Comment) => void; onGone: (id: string) => void }) {
  const { post, row, notes } = props
  const [text, setText, sent] = useDraft(`${post.id} ${row.n}`)
  const [error, say] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rewriting, rewrite] = useState<string | null>(null), [gone, setGone] = useState<Gone | null>(null)
  const box = useRef<HTMLDivElement>(null), head = useRef<HTMLHeadingElement>(null)
  const key = useRef(requestKey()).current
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try {
      const atM = row.apex * post.trace.lengthM
      props.onSaid(await api.comment(post.id, text, atM, key.of([post.id, text, atM])))
      key.forget()
      sent(text)
    } catch (err) {
      say(failed(err))
    }
    setBusy(false)
  }
  /** Puts the focus on a note's own button, once it is drawn. */
  const back = (id: string) => requestAnimationFrame(() => typing() || box.current?.querySelector<HTMLElement>(`[data-id="${id}"] button`)?.focus())
  const remove = async (c: Comment) => {
    say(null)
    try {
      await api.deleteComment(c.id)
      props.onGone(c.id)
      setGone({ id: c.id, line: 'Note deleted.' })
    } catch (err) {
      say(failed(err))
    }
  }
  const restore = async () => {
    try {
      const c = await api.restoreComment(gone!.id)
      props.onSaid(c)
      setGone(null)
      back(c.id)
    } catch (err) {
      setGone({ id: '', line: failed(err) })
    }
  }
  if (!notes.length && !props.isMine) return null
  return (
    <div class="soc-notes" ref={box}>
      <h3 ref={head} tabIndex={-1}>{props.isMine ? `Your notes on C${row.n}` : `${post.author.name} on C${row.n}`}</h3>
      {notes.map((c) => (
        <div key={c.id} data-id={c.id}>
          {rewriting === c.id ? <Rewrite c={c} done={(now) => { rewrite(null); if (now) props.onSaid(now); back(c.id) }} />
            : <p><Words {...c} /> <time class="note" dateTime={new Date(c.createdAt).toISOString()}>{day(c.createdAt)}</time><Edited at={c.editedAt} /></p>}
          {props.isMine && rewriting !== c.id ? (
            <div class="soc-does">
              <button type="button" aria-label="Edit your note" onClick={() => rewrite(c.id)}>Edit</button>
              <button type="button" aria-label="Delete your note" onClick={() => void remove(c)}>Delete</button>
            </div>
          ) : null}
        </div>
      ))}
      {props.isMine ? (
        <form class="soc-say" onSubmit={send}>
          <MentionInput up label={`A note on C${row.n}`} placeholder="Brake at the 50 board" max={COMMENT_MAX} value={text} onValue={setText} />
          <button type="submit" disabled={busy || !text.trim()}>Add note</button>
          <p class="note">Whoever sees this lap can read it, here and among its comments.</p>
        </form>
      ) : null}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <Undo gone={gone} onUndo={() => void restore()} onEnd={() => setGone(null)} back={head} />
    </div>
  )
}

export default function Learn(props: { id: string; vs: string | null; q: string }) {
  const page = useAsync(async () => {
    const [refs, said, lesson] = await Promise.all([loadRefs(props.id), api.comments(props.id).catch(() => [] as Comment[]), api.lesson(props.id)])
    // With no lap of the reader's to hold it to, somebody's (WEB-178).
    const beside = refs.isMine || mineOf(refs, null) ? null : await bestBeside(refs).catch(() => null)
    return { refs, beside, lesson, notes: said.filter((c) => c.atM !== undefined && c.author.id === refs.post.author.id).sort((a, b) => a.atM! - b.atM!) }
  }, [props.id])
  const latest = useRef<Comment[]>([])
  latest.current = page.data?.notes ?? []
  const d = page.data, refs = d?.refs ?? null, post = refs?.post, mine = refs && mineOf(refs, props.vs), vs = mine ?? (props.vs ? null : d?.beside ?? null)
  const walk = useAsync(async () => {
    if (!refs) return null
    const [a, b] = await Promise.all([api.telemetry(refs.post.id), vs ? telemetryOf(vs) : null])
    const w = await askCorners({ lap: a, mine: b, outline: refs.outline })
    return { ...w, a, b: w.b?.lap ?? null, beside: vs && w.b ? laidOn(vs, w.b) : null, of: vs?.id }
  }, [refs?.post.id, vs?.id], 'still')
  const w = walk.data && walk.data.of === vs?.id ? walk.data : null
  const [byTrack, setByTrack] = useState(false)
  const [n, setN] = useState(() => Number(new URLSearchParams(props.q).get('c')) || 0)
  const [tried, setTried] = useState<number[] | null>(null)
  const [error, say] = useState<string | null>(null)
  const video = useRef<Clip | null>(null), swipe = useRef<[number, number] | null>(null)

  const name = post?.author.name ?? '', held = w?.b ? vs : null, me = held ? (!mine ? held.label : refs!.isMine ? 'your other lap' : 'you') : null
  const its = mine || !vs ? 'your lap' : `${vs.label}'s lap`
  const rows = useMemo(() => {
    if (!w) return []
    return stepsOf(w, w.a.lengthM, byTrack || !w.b || !mine)
  }, [w, byTrack, !mine])
  const i = Math.max(0, rows.findIndex((r) => r.n === n)), row = rows[i]
  const part = useMemo((): Stretch | null => (row ? [row.part[0], row.part[1]] : null), [row?.part[0], row?.part[1]])
  const [at, setAt] = useState(0)
  useEffect(() => { if (part) setAt(part[0]) }, [part])
  const scrub = useCallback((f: number) => { setAt(f); video.current?.seek(f) }, [])

  // On a phone the corners are one row that scrolls (WEB-183): the open one is in its middle.
  const corners = useRef<HTMLElement>(null)
  useEffect(() => {
    const b = corners.current?.querySelector<HTMLElement>('[aria-current]')
    if (b) corners.current!.scrollLeft += b.getBoundingClientRect().left - corners.current!.getBoundingClientRect().left - (corners.current!.clientWidth - b.offsetWidth) / 2
  }, [row?.n, rows.length])

  const turn = useRef((_: number) => {})
  const open = (k: number) => {
    setN(k)
    say(null)
    // The corner is in the address, so that a reload or a copied link opens it; no step of the history for each.
    history.replaceState(history.state, '', `${to.learn(props.id, props.vs)}?c=${k}`)
  }
  turn.current = (by) => { const r = rows[i + by]; if (r) open(r.n) }
  useEffect(() => {
    // On its way up, as Home's R: on its way down a key is the analysis app's, and stopped (nav.ts).
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches?.('input, select, textarea, [role=slider]') || document.querySelector('dialog[open]')) return
      const by = { ArrowRight: 1, n: 1, ArrowLeft: -1, p: -1 }[e.key]
      if (by) turn.current(by)
    }
    addEventListener('keyup', key)
    return () => removeEventListener('keyup', key)
  }, [])
  const down = (e: PointerEvent) => { swipe.current = e.pointerType !== 'mouse' && e.isPrimary && !(e.target as Element).closest('.soc-chart, input, select') ? [e.clientX, e.clientY] : null }
  const up = (e: PointerEvent) => {
    if (!swipe.current || !e.isPrimary) return
    const x = e.clientX - swipe.current[0], y = Math.abs(e.clientY - swipe.current[1])
    swipe.current = null
    if (Math.abs(x) > SWIPE && Math.abs(x) > 2 * y) turn.current(x < 0 ? 1 : -1)
  }

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (walk.error) return <Failed line={walk.error} retry={walk.retry} />
  if (!d || !refs || !post || !w) return <div class="soc-learn" aria-busy="true" aria-label="Loading the lap"><div class="soc-skel head" /><div class="soc-skel map" /></div>

  const marked = tried ?? d.lesson.tried, isTried = !!row && marked.includes(row.n)
  const mark = () => {
    const was = marked, on = !isTried
    say(null)
    setTried(on ? [...was, row!.n] : was.filter((k) => k !== row!.n))   // shown at the click; put back if it fails
    api.tryCorner(post.id, row!.n, rows.length, on).then((l) => setTried(l.tried), (e) => { setTried(was); say(failed(e)) })
  }
  // From the notes as they are when an answer comes (WEB-132): another may have come while it was on its way.
  const noted = (id: string, now: Comment[]) => {
    latest.current = [...latest.current.filter((k) => k.id !== id), ...now].sort((a, b) => a.atM! - b.atM!)
    page.set((was) => ({ ...was, notes: latest.current }))
    void api.post(post.id).then((p) => patchFeed(p.id, { commentCount: p.commentCount }), () => {})
  }
  const here = d.notes.filter((c) => cornerAt(w.corners, c.atM! / w.a.lengthM, w.a.lengthM)?.n === row?.n)
  const away = d.notes.filter((c) => !cornerAt(w.corners, c.atM! / w.a.lengthM, w.a.lengthM)).length
  const lines = [
    w.mineTurned ? `${its[0]!.toUpperCase()}${its.slice(1)} goes round the other way, so the two are not compared.` : '',
    w.lapTurned ? "This lap goes round the other way than the track's outline: its corners are numbered along the lap itself." : '',
    props.vs && !mine ? 'The lap to compare with is not one of yours here, so this is one lap alone.' : '',
    held && !held.post && !refs.open.sure ? "Whether the open recording is from this track hasn't been checked." : '',
    refs.isMine || mine || props.vs ? '' : held ? `You have no lap here yet, so it is beside ${held.label}'s ${lapTime(held.lapTimeS)}, ${held === refs.record ? `the ${post.vehicleClass} record` : 'the next best'}.` : vs ? '' : `You have no lap here to compare, so this is ${name}'s alone.`,
  ].filter(Boolean)
  const whose = refs.isMine ? 'this lap' : `${name}'s lap`, blind = row && (row.blind[0] || row.blind[1])
  const timeS = row ? Math.round((atFraction(w.a.t, row.exit) - atFraction(w.a.t, row.enter)) * 1000) / 1000 : 0
  const own = refs.mine.length + refs.open.laps.length
  return (
    <article class={post.media ? 'soc-learn has-video' : 'soc-learn'} onPointerDown={down} onPointerUp={up} onPointerCancel={() => (swipe.current = null)}>
      <header class="soc-learn-head">
        <Byline post={post} />
        <Heading title={`${refs.isMine ? 'Notes on' : 'Learn'} ${lapTime(post.lapTimeS)} at ${post.track.name}`}>{refs.isMine ? 'Notes on' : 'Learn'} <span class="tnum">{lapTime(post.lapTimeS)}</span> at {post.track.name}</Heading>
        <div class="soc-acts">
          <a class="soc-act" href={to.lap(post.id, vs === refs.record ? null : vs?.id)}>Back to the lap</a>
          {own ? (
            <label class="soc-against">Compared with
              <select value={mine?.id ?? ''} onChange={(e) => (location.hash = to.learn(post.id, e.currentTarget.value || null) + (row ? `?c=${row.n}` : ''))}>
                {mine ? null : <option value="">{vs ? `${lapTime(vs.lapTimeS)} · ${vs.label}` : 'Nothing'}</option>}
                <MyLaps refs={refs} />
              </select>
            </label>
          ) : null}
        </div>
        {lines.map((l) => <p key={l} class="note">{l}</p>)}
      </header>
      {!row || !part ? <p class="soc-none">No corner stands out on this lap's line, so there is nothing to go through.</p> : (
        <>
          <div class="soc-steps">
            {held && mine ? (
              <div class="soc-filter" role="group" aria-label="Order">
                {([[false, 'Biggest loss first'], [true, 'Track order']] as const).map(([v, t]) => <button key={t} type="button" aria-pressed={byTrack === v} onClick={() => { open(row.n); setByTrack(v) }}>{t}</button>)}
              </div>
            ) : null}
            <nav aria-label="Corners" ref={corners}>
              {rows.map((r) => <button key={r.n} type="button" class={marked.includes(r.n) ? 'done' : undefined} aria-current={r === row ? 'step' : undefined} aria-label={`C${r.n}${marked.includes(r.n) ? ', tried' : ''}`} onClick={() => open(r.n)}>C{r.n}</button>)}
            </nav>
          </div>
          <div class="soc-step">
            <h2>C{row.n} <span class="note">{i + 1} of {rows.length}</span></h2>
            <p class="soc-lead" role="status"><span class="soc-sr">C{row.n}: </span>{blind ? `The GPS dropped out here on ${row.blind[0] ? whose : its}${row.blind[0] && row.blind[1] ? ` and on ${mine ? 'yours' : its}` : ''}, so there are no figures.` : leadOf(row, timeS, me)}</p>
            <div class="soc-turn">
              {refs.isMine ? null : <button type="button" class="soc-tried" aria-pressed={isTried} onClick={mark}>Tried it</button>}
              <button type="button" aria-disabled={i === 0} onClick={() => turn.current(-1)}>Previous</button>
              <button type="button" class="primary" aria-disabled={i === rows.length - 1} onClick={() => turn.current(1)}>Next</button>
            </div>
            {error ? <p class="soc-err" role="alert">{error}</p> : null}
          </div>
          <LapVideo post={post} isMine={refs.isMine} at={at} onAt={setAt} sync={video} vs={held && w.beside} vsName={mine ? 'Your lap' : held?.label ?? ''} mine={!!mine} stretch={part} />
          <section class="soc-panel soc-lap-map" aria-label="Map of the corner">
            <Canvas class="soc-map" deps={[w, part, at, here.length]} label={`C${row.n}: ${held ? 'both lines' : 'the line'} through it`}
              draw={(c, s) => drawStretch(c, s, { a: w.a, b: w.b, offset: w.offset, part, row, at, notes: here.map((k) => k.atM! / w.a.lengthM) })} />
          </section>
          <section class="soc-panel soc-lap-chart" aria-label="Speed">
            <p class="soc-legend">
              <span><i class="sw solid" />{refs.isMine ? 'This lap' : name}</span>
              {held ? <span><i class="sw dash" />{!mine ? held.label : refs.isMine ? 'Your other lap' : 'You'}, {lapTime(held.lapTimeS)}</span> : null}
            </p>
            <Speeds a={w.a} b={w.b} part={part} row={row} notes={here.map((k) => k.atM! / w.a.lengthM)} at={at} onAt={scrub} clip={() => video.current} film={!!post.media?.video} />
          </section>
          <section class="soc-panel soc-facts" aria-label={`What was measured in C${row.n}`}>
            {blind ? null : <dl>{factsOf(row, timeS, me).map((f) => <div key={f.what}><dt>{f.what}</dt><dd>{f.text}</dd></div>)}</dl>}
            <Notes key={row.n} post={post} isMine={refs.isMine} row={row} notes={here} onSaid={(c) => noted(c.id, [c])} onGone={(id) => noted(id, [])} />
            <p class="note">Shaded: the corner, entry to exit; a tick: where a lap starts to brake. {held ? 'Both lines are as GPS has them, true to a few metres: do not read their gap as one. ' : ''}{away ? `${plural(away, 'more note')} away from the corners on the lap's page.` : ''}</p>
          </section>
        </>
      )}
    </article>
  )
}
