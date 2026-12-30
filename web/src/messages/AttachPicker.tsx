// What to put in a message (WEB-220): the laps of the two who talk, my own, those saved, those compared last. One lap, or two to four of one track: then
// it is a comparison, the slowest, or mine, being the one that learns.
import { Said } from '../kit/Said'
import { useEffect, useRef, useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { Icon } from '../kit/Icon'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { CompareCard } from '../community/CompareCard'
import { resolve } from '../community/attach'
import { lapsOf, visible, whoReads, withLaps } from '../community/reader'
import { BESIDE_MAX, type Attach, type Attached, type LapPost, type User } from '../community/types'
import { boardNear } from '../boards/places'
import { api } from '../social/api'
import type { Club } from '../social/contracts'
import { clubTop, myClubs } from '../social/lists'
import { matches } from '../social/maths'
import { askedOf, lapsFor, says } from './findLaps'
import { compared } from './compared'
import { LapRow } from './LapRow'
import { toast } from '../kit/toast'
import { Failed, lineOf } from '../social/ui'
import { byFile } from '../friends/names'
import './messages.css'

type Tab = 'both' | 'mine' | 'club' | 'saved' | 'last' | 'all'
/** The first two are who learns, me where one is mine, and from whom; the others lie on the same table (SRV-101: "Two laps are the most" was said to who had three to show). Three of others stay as they were chosen: they
 *  came out in an order that was nobody's. */
export function tableFor(laps: readonly LapPost[], me: string): Attach {
  const quick = [...laps].sort((p, q) => p.lapTimeS - q.lapTimeS), mine = quick.filter((p) => p.author.id === me).at(-1), [b, a, ...more] = mine || laps.length < 3 ? ((x) => { const [first, ...rest] = quick.filter((p) => p !== x); return [first!, x, ...rest] })(mine ?? quick.at(-1)!) : laps
  return { kind: 'compare', a: a!.id, b: b!.id, ...(more.length ? { more: more.map((p) => p.id) } : {}) }
}

/** As many as lie on one table. */
const MOST = 2 + BESIDE_MAX
interface Offer { laps: LapPost[]; pairs: Attached[] }
/** The best lap of each driver of one of my clubs, the quickest first, where the club is at home (SRV-101): "No lap like that" was said to the club's name. */
async function clubLaps(club: string): Promise<LapPost[]> {
  const c = await clubTop(club), at = c.boards.find((b) => b.track.id === c.homeTrack?.id)?.track ?? c.boards[0]?.track
  return at ? (await boardNear(at.id, { clubId: club }, { first: 40 })).rows.map((r) => r.post) : []
}
async function offer(tab: Tab, me: User, people: readonly User[], club: string | null): Promise<Offer> {
  if (tab === 'club') return { laps: club ? await clubLaps(club) : [], pairs: [] }
  if (tab === 'mine') return { laps: (await api.userLaps(me.handle)).items, pairs: [] }
  if (tab === 'saved') return { laps: (await api.saved()).items, pairs: [] }
  if (tab === 'last') return { laps: [], pairs: (await Promise.all((await compared()).map((c) => resolve(c)))).filter((x) => !x.gone) }
  if (tab === 'all') { const r = await withLaps(); if (import.meta.env.VITE_ONLINE) return { laps: [...(await lapsOf(r.posts.slice(0, 60).map((p) => p.id), r)).values()], pairs: [] }; return { laps: r.posts.filter((p) => visible(r, { by: p.author.id, laps: [p.id] })), pairs: [] } }
  const u = people[0]!, [v, theirs] = await Promise.all([api.versus(me.handle, u.handle).catch(() => null), api.userLaps(u.handle)])
  return { laps: theirs.items, pairs: await Promise.all((v?.tracks ?? []).slice(0, 4).map((t) => resolve({ kind: 'compare', a: t.a.id, b: t.b.id }))) }
}

function Picker(props: { people: readonly User[]; /** What is attached already: a second one goes with it, and does not take its place without a word (SRV-101). */ had: LapPost[]; done: (a: Attach) => void; duel: (u: User) => void }) {
  const one = props.people.length === 1 ? props.people[0]! : null
  const [me, setMe] = useState<User | null>(null), [tab, go] = useState<Tab>('mine'), [got, set] = useState<Offer | null>(null), [picked, pick] = useState<LapPost[]>(props.had), [q, find] = useState(''), [clubs, mine] = useState<Club[]>([]), [club, setClub] = useState<string | null>(null)
  // One too many took the place of the last and nothing said so (SRV-101): it is refused, and why.
  const [full, setFull] = useState(false), [taps, tap] = useState(0), toggle = (p: LapPost) => { tap((n) => n + 1); const on = picked.some((x) => x.id === p.id), no = !on && picked.length >= MOST; setFull(no); if (!no) pick(on ? picked.filter((x) => x.id !== p.id) : [...picked, p]) }
  const [lost, lose] = useState<string | null>(null), [turn, anew] = useState(0)
  useEffect(() => { lose(null); void whoReads().then((r) => { setMe(r.me); if (r.me) void myClubs().then((l) => { mine(l); setClub(l[0]?.id ?? null) }, () => {}) }, (e) => lose(lineOf(e))) }, [turn])
  useEffect(() => {
    if (!me) return
    let on = true
    set(null)
    offer(tab, me, props.people, club).then((o) => { if (!on) return; if (tab === 'mine' && one && !o.laps.length) go('both'); else set(o) }, () => { if (on) set({ laps: [], pairs: [] }) })
    return () => { on = false }
  }, [tab, me, tab === 'club' ? club : ''])
  useEffect(() => setFull(false), [tab, club])
  // What is asked for by name is looked for everywhere, a moment after the last letter; what is at hand stands there meanwhile.
  const [far, setFar] = useState<{ q: string; laps: LapPost[]; bad?: string } | null>(null), [again, retry] = useState(0), asks = tab === 'all' && q.trim().length > 1 ? q.trim() : ''
  useEffect(() => {
    if (!asks || !me) return
    let on = true
    const t = setTimeout(() => void lapsFor(asks, me.homeTrackId ?? undefined).then((laps) => { if (on) setFar({ q: asks, laps }) }, (e) => { if (on) setFar({ q: asks, laps: [], bad: lineOf(e) }) }), 300)
    return () => { on = false; clearTimeout(t) }
  }, [asks, me, again])
  const [a, b] = picked, apart = picked.some((p) => p.track.id !== a!.track.id)
  const use = () => { if (a && me && !apart) props.done(b ? tableFor(picked, me.id) : { kind: 'lap', postId: a.id }) }
  // What one has driven oneself is what one sends (SRV-101): theirs stood there first.
  const tabs = [{ value: 'mine' as const, label: 'My laps' }, ...(one ? [{ value: 'both' as const, label: `With ${one.name.split(' ')[0]}` }] : []), ...(clubs.length ? [{ value: 'club' as const, label: clubs.length === 1 ? 'My club' : 'My clubs' }] : []), { value: 'saved' as const, label: 'Saved' }, { value: 'last' as const, label: 'Compared' }, { value: 'all' as const, label: 'Find' }]
  const none = { both: 'No laps of theirs yet', mine: 'No laps of yours yet', club: 'No public lap of its drivers here', saved: 'Nothing saved yet', last: 'Nothing compared yet', all: 'No lap like that' }[tab]
  const near = tab !== 'all' ? got?.laps : got?.laps.filter((p) => says(p, askedOf(q))), there = asks && far?.q === asks ? far.laps : []
  const shown = near && (tab === 'all' ? [...new Map([...there, ...near].map((p) => [p.id, p])).values()].slice(0, 40) : near), seeks = !!asks && far?.q !== asks
  const called = tab === 'all' && q.trim().length > 1 ? clubs.filter((c) => matches(c.name, q)) : [], box = useRef<HTMLDivElement>(null)
  return (
    <div class="ap" ref={box}>
      <Said n={taps} text={full ? `${MOST} laps are the most: not chosen` : apart ? 'Laps of two tracks go one by one' : taps ? (picked.length ? `${picked.length === 1 ? '1 lap' : `${picked.length} laps`} chosen` : 'None chosen') : ''} />
      <Said wait={600} text={tab === 'all' && q.trim().length > 1 && shown && !seeks ? (shown.length ? `${shown.length === 1 ? '1 lap' : `${shown.length} laps`} found` : none) : ''} />
      {/* Every coach who wanted to challenge somebody looked behind this plus (SRV-101). */}
      {one && !byFile(one) ? <button type="button" class="k-btn wide" onClick={() => props.duel(one)}><Icon name="flag-checkered" size={20} />Challenge {one.name.split(' ')[0]} to a duel</button> : null}
      <Segmented options={tabs} value={tab} onChange={go} label="Which laps" look="tabs" />
      {tab === 'all' ? <label class="pp-find"><Icon name="magnifying-glass" size={20} /><input type="search" placeholder="Driver, track or class" aria-label="Find a lap" value={q} onInput={(e) => find(e.currentTarget.value)} /></label> : null}
      {tab === 'club' && clubs.length > 1 ? <div class="k-chips" role="group" aria-label="Which club">{clubs.map((c) => <Chip key={c.id} on={c.id === club} onClick={() => setClub(c.id)}>{c.name}</Chip>)}</div> : null}
      {called.map((c) => <button key={c.id} type="button" class="k-btn wide" onClick={() => { setClub(c.id); go('club'); queueMicrotask(() => box.current?.querySelector<HTMLElement>('[role=radio][aria-checked=true], [aria-current]')?.focus()) }}><Icon name="users" size={20} />Laps of {c.name}</button>)}
      {tab === 'club' && shown?.length ? <p class="k-meta">Best lap of each driver at {shown[0]!.track.name}</p> : null}
      <div class="ap-list">
        {got ? null : lost ? <Failed line={lost} retry={() => anew(turn + 1)} /> : [0, 1, 2, 3].map((i) => <div key={i} class="pp-row lr"><Skeleton w={56} h={56} radius={12} /><Skeleton w="45%" h={16} /></div>)}
        {got?.pairs.length ? <div class="ap-pairs">{got.pairs.map((p) => p.gone || p.laps.length < 2 ? null : (
          <button key={`${p.laps[0]!.id} ${p.laps[1]!.id}`} type="button" class="ap-pair" aria-label={`Attach: ${p.title}`} onClick={() => props.done(p.ref)}><span inert><CompareCard of={p} /></span></button>
        ))}</div> : null}
        {shown?.map((p) => <LapRow key={p.id} post={p} who={p.author.id !== me?.id} n={picked.findIndex((x) => x.id === p.id) + 1} onClick={() => toggle(p)} />)}
        {got && !shown!.length && seeks ? <p class="k-meta" role="status">Looking for it</p> : asks && far?.q === asks && far.bad ? <Failed line={far.bad} retry={() => { setFar(null); retry(again + 1) }} /> : got && !shown!.length && !got.pairs.length && !called.length ? <Empty title={none} icon="path" action={tab === 'all' ? undefined : { label: 'Find a lap', onClick: () => go('all') }} /> : null}
      </div>
      {a ? <div class="ap-foot"><span class="k-meta">{full ? `${MOST} laps are the most. ` : apart ? 'Laps of two tracks go one by one. ' : b ? `${picked.length} laps, compared` : picked === props.had ? 'Attached already. Tick another to add it. ' : ''}{full || apart || picked === props.had ? <button type="button" class="link" onClick={() => { pick([]); setFull(false) }}>Choose again</button> : null}</span><button type="button" class="k-btn primary" disabled={apart} onClick={use}>{b ? `Attach ${picked.length === 2 ? 'both' : `all ${picked.length}`}` : 'Attach lap'}</button></div> : null}
    </div>
  )
}

/** Null: closed without a choice. */
export function pickAttach(people: readonly User[], had: LapPost[] = []): Promise<Attach | null> {
  let got: Attach | null = null, duel: User | null = null as User | null
  return openSheet({ title: 'Attach', tall: 0.86 }, (close) => <Picker people={people} had={had} done={(a) => { got = a; close() }} duel={(u) => { duel = u; close() }} />).then(async () => {
    if (duel) await import('../duels/DuelForm').then((m) => m.openDuelForm({ handle: duel!.handle }), (e) => toast(lineOf(e), { bad: true }))
    return got
  })
}
