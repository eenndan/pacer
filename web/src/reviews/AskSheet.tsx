// "Ask for a review" (WEB-220): one of my own laps, one question, some of its corners, and whom.
import { hundredths } from '../app/format'
import { readMine } from './mine'
import { useEffect, useRef, useState } from 'preact/hooks'
import { useCaret } from '../kit/caret'
import { openSheet } from '../kit/Sheet'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { toast } from '../kit/toast'
import { CompareCard } from '../community/CompareCard'
import { askReview } from '../community/api/reviews'
import { resolve } from '../community/attach'
import type { Attached, LapPost, Place } from '../community/types'
import { LapRow } from '../messages/LapRow'
import { byFile } from '../friends/names'
import { withOwn } from '../community/reader'
import { People } from '../messages/People'
import { spotsOf, type Spot } from '../messages/places'
import { api } from '../social/api'
import { cornersAt } from './facts'
import type { Club, Visibility } from '../social/contracts'
import { dayOf } from '../social/dayOf'
import { requestKey } from '../social/kept'
import { myClubs } from '../social/lists'
import { shareALap } from '../social/shareALap'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { ASKED_MOST } from './limits'
import './reviews.css'

const QUESTIONS = ['Where do I lose the most?', 'Am I braking too early?', 'Is my line right here?', 'What would you change first?']
type Whom = 'anyone' | 'drivers' | 'club'

function Laps(props: { onPick: (p: LapPost) => void; close: () => void }) {
  const [laps, set] = useState<LapPost[] | null>(null)
  useEffect(() => { void api.me().then((me) => (me ? api.userLaps(me.handle).then((p) => p.items) : [])).then((all) => set(all.filter((p) => !p.source && !p.demo)), () => set([])) }, [])
  if (laps && !laps.length) return <Empty title="Post a lap first" line="Then ask a quicker driver about it." icon="path" action={{ label: 'Post a lap', onClick: () => { props.close(); shareALap() } }} />
  return <div>{laps ? laps.map((p) => <LapRow key={p.id} post={p} onClick={() => props.onPick(p)} />) : [0, 1, 2].map((i) => <div key={i} class="pp-row lr"><Skeleton w={56} h={56} radius={12} /><Skeleton w="45%" h={16} /></div>)}</div>
}

function Ask(props: { lap?: string; vs?: string; to?: string; corners?: number[]; since?: boolean; at?: Place; own?: boolean; done: (id: string) => void; file: (f: { lap: string; vs: string | null; to: string[]; note: string }) => void; close: () => void }) {
  const [lap, setLap] = useState<LapPost | null>(null), [vs, setVs] = useState<string | null>(props.vs ?? null), [card, setCard] = useState<Attached | null>(null), [spots, setSpots] = useState<Spot[]>([])
  const [ask, write] = useState(''), [corners, setCorners] = useState<number[]>(props.corners ?? []), [whom, setWhom] = useState<Whom>(props.to ? 'drivers' : 'anyone'), [people, pick] = useState<string[]>(props.to ? [props.to] : []), [clubs, setClubs] = useState<Club[]>([]), [club, setClub] = useState<string | null>(null), [busy, hold] = useState(false), [seen, setSeen] = useState<Visibility | null>(null), key = useRef(requestKey()).current
  useEffect(() => { if (props.lap) void api.post(props.lap).then(setLap, () => {}); void myClubs().then((mine) => { setClubs(mine); setClub(mine[0]?.id ?? null) }, () => {}) }, [])
  // Whom it was opened for, by name on its button; not there any more: nobody is chosen.
  const [toWhomName, call] = useState(''), touched = useRef(false), first = useRef(props.to)
  useEffect(() => { if (props.to) void api.user(props.to).then((u) => call(u.user.name), () => pick((was) => was.filter((h) => h !== props.to))) }, [])
  // Whom one asked the last time, by name on the button: every evening it stood at "Anyone", and a coach was looked for by their letters (SRV-97.30).
  useEffect(() => { if (!props.to) void readMine().then(async (all) => { const u = all.find((q) => !q.offered)?.to.users?.[0]; if (!u || touched.current || !(await api.user(u.handle)).user) return; if (!touched.current) { first.current = u.handle; call(u.name); setWhom('drivers'); pick([u.handle]) } }).catch(() => {}) }, [])
  // A friend out of a file is asked by one (WEB-287).
  const [friends, know] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => { void withOwn().then((r) => know(new Map(r.people.filter(byFile).map((u) => [u.handle, u.name]))), () => {}) }, [])
  // Against the nearest quicker lap to learn from, unless another was given.
  useEffect(() => {
    if (!lap) return
    let on = true
    setSeen(lap.visibility)
    void (async () => {
      const other = props.vs ?? (await api.learnFrom(lap.id).catch(() => null))?.laps[0]?.post.id ?? null, c = await resolve(other ? { kind: 'compare', a: lap.id, b: other } : { kind: 'lap', postId: lap.id })
      if (!on) return
      setVs(other)
      setCard(c)
      if (!c.gone) { const s = await spotsOf(c.laps).catch(() => []); if (on) { setSpots(s); if (s.length) setCorners((was) => was.filter((n) => s.some((x) => x.n === n))) /* what cannot be seen here could not be taken away */; /* The place that was looked at, or the first corners of a stretch: in the metres of the other lap, as a comparison tells it. */ const there = props.at ? cornersAt(await spotsOf(c.laps, !props.own).catch(() => []), props.at) : []; if (on && there.length) setCorners((was) => (was.length ? was : there)) } }
    })()
    return () => { on = false }
  }, [lap])
  // Of the corners that are chosen, the first that is offered is about them; written already, it goes with them as they change.
  const askedOf = (of: readonly number[]): string => (of.length > 1 ? 'What could I do better there?' : of.length ? `What could I do better in C${of[0]}?` : QUESTIONS[0]!), asks = [askedOf(corners), ...QUESTIONS.slice(1)]
  const about = (next: number[]) => { if (ask === askedOf(corners)) write(askedOf(next)); setCorners(next) }
  const field = useCaret<HTMLTextAreaElement>(!!lap)
  if (!lap) return props.lap ? <Skeleton h={240} radius={18} /> : <Laps onPick={setLap} close={props.close} />
  const toWhom = whom === 'anyone' || (whom === 'drivers' ? people.length > 0 : !!club), files = whom === 'drivers' ? people.filter((h) => friends.has(h)) : [], here = people.filter((h) => !friends.has(h)), alone = files.length > 0 && !here.length, ready = !!ask.trim() && toWhom && (alone || seen !== 'private')
  const go = async () => {
    hold(true)
    try {
      const d = { postId: lap.id, ...(vs ? { vs } : {}), ask, corners, to: whom === 'anyone' ? { anyone: true as const } : whom === 'club' ? { clubId: club! } : { handles: here } }, q = alone ? null : await askReview({ ...d, key: key.of(d) })
      key.forget()
      if (files.length) props.file({ lap: lap.id, vs, to: files.map((h) => friends.get(h)!), note: ask.trim() })
      props.done(q?.id ?? '')
    } catch (e) { hold(false); toast(lineOf(e), { bad: true }) }
  }
  return (
    <form class="rq" onPointerDownCapture={() => { touched.current = true }} onKeyDownCapture={() => { touched.current = true }} onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void go() }}>
      {card ? <span inert class="rq-card"><CompareCard of={card} look="row" corner={corners.length === 1 ? corners[0] : undefined} /></span> : <Skeleton h={104} radius={12} />}
      {props.since ? <p class="k-meta">Your quickest since, of {dayOf(lap).on}</p> : null}
      <label class="rq-ask"><span class="k-head">Your question</span><textarea ref={field} rows={2} maxLength={200} placeholder="One question gets the best answer" value={ask} onInput={(e) => write(e.currentTarget.value)} /></label>
      {/* They stay: gone with the first letter, all under them moved up, and "Anyone" was pressed for C2. */}<div class="rw-hints">{asks.map((q) => <Chip key={q} on={ask === q} onClick={() => write(q)}>{q}</Chip>)}</div>
      {spots.length ? <section><h3 class="k-head">Corners <span class="k-meta">up to {ASKED_MOST}</span></h3><div class="rw-hints">{spots.map((s) => { const on = corners.includes(s.n); return <button key={s.n} type="button" class="k-chip" aria-pressed={on} disabled={!on && corners.length >= ASKED_MOST} onClick={() => about(on ? corners.filter((n) => n !== s.n) : [...corners, s.n].sort((a, b) => a - b))}>C{s.n}{s.dMs !== null && s.dMs >= s.levelMs ? <small class="rq-loss">+{hundredths(s.dMs)}</small> : null}</button> })}</div></section> : null}
      <section><h3 class="k-head">Whom to ask</h3>
        <Segmented label="Whom to ask" value={whom} onChange={setWhom} options={[{ value: 'anyone', label: 'Anyone' }, { value: 'drivers', label: 'Drivers' }, ...(clubs.length ? [{ value: 'club' as const, label: 'My club' }] : [])]} />
        {whom === 'anyone' ? <p class="k-meta">Every driver finds it under Reviews and can answer, whatever they drive.</p> : null}
        {whom === 'drivers' ? <People class="rq-people" picked={people} onPick={pick} max={3} /> : null}
        {whom === 'club' && clubs.length > 1 ? <div class="rw-hints">{clubs.map((c) => <Chip key={c.id} on={club === c.id} onClick={() => setClub(c.id)}>{c.name}</Chip>)}</div> : null}
      </section>
      {seen === 'private' && !alone ? <div class="rq-private"><span>Only you can see this lap.</span><button type="button" class="k-btn small" onClick={() => void api.setVisibility(lap.id, 'followers').then(() => setSeen('followers'), (e) => toast(lineOf(e), { bad: true }))}>Let followers see it</button></div> : null}
      <div class="nm-foot"><button type="submit" class="k-btn primary big wide" disabled={!ready || busy}>{alone ? 'Make the file' : whom === 'anyone' ? 'Ask any driver' : whom === 'club' ? `Ask ${clubs.find((c) => c.id === club)?.name ?? 'my club'}` : people.length === 1 && people[0] === first.current && toWhomName ? `Ask ${toWhomName}` : people.length ? `Ask ${people.length} ${people.length > 1 ? 'drivers' : 'driver'}` : 'Ask for a review'}</button></div>
    </form>
  )
}
/** `to`: whom, by handle, and `corners`: which, where that is known as it opens. */
export function openAsk(o: { lap?: string; vs?: string; to?: string; corners?: number[]; /** It is the quickest since an answer. */ since?: boolean; at?: Place; /** `at` is in the metres of one's own lap, and not of the other. */ own?: boolean } = {}): Promise<void> {
  let id = '', file: { lap: string; vs: string | null; to: string[]; note: string } | null = null as never
  return openSheet({ title: 'Ask for a review', tall: 0.92, typed: true }, (close) => <Ask {...o} close={close} file={(f) => { file = f }} done={(x) => { id = x; close() }} />).then(async () => {
    if (file) await import('../friends/SendFriend').then(async (m) => { const vs = file!.vs && await api.post(file!.vs); return m.openSendFriend(null, { post: await api.post(file!.lap), vs: vs || null, analysis: null, to: file!.to, note: file!.note }) }).catch((e) => toast(lineOf(e), { bad: true }))
    if (id) location.hash = to.review(id)
  })
}
