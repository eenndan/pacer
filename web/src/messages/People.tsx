// Choosing whom to write to, or whom to ask (WEB-220): those written to last, then those I follow, then everyone; found by a word of the name.
// Where words are sent, the groups one is in stand among them, by their name and by who is in them (SRV-101).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { typedSoFar, useCaret } from '../kit/caret'
import { Icon } from '../kit/Icon'
import { Skeleton } from '../kit/controls'
import { withCircle } from '../community/reader'
import { threads } from '../community/api/messages'
import type { Thread, User } from '../community/types'
import { byFile } from '../friends/names'
import { api } from '../social/api'
import { clubPeople, myClubs } from '../social/lists'
import { matches } from '../social/maths'
import { Faces, first, nameOf } from './faces'
import { Failed, lineOf } from '../social/ui'
import './people.css'

/** A driver. `of`: the clubs they are in with me, by whose name they are found too. */
interface One { user: User; line: string; of?: string }
/** Or a group. */
interface Many { t: Thread; line: string }
type Any = One | Many
/** So many pages of older conversations are gone through for a group. */
const PAGES = 10
const idOf = (x: Any): string => ('t' in x ? x.t.id : x.user.id), called = (x: Any): string => ('t' in x ? nameOf(x.t) : x.user.name)
const groupsOf = (all: readonly Thread[]): Many[] => all.filter((t) => t.group && !t.request && t.people.length).map((t) => ({ t, line: `${t.name ? t.people.map(first).join(', ') : 'Group'}${t.sample ? ' · Sample' : ''}` }))
/** By a name of its own, and not by who is in it: a group without one is called by its people. */
const named = (x: Any, q: string): boolean => !!matches('t' in x ? x.t.name ?? '' : x.user.name, q) || ('user' in x && !!matches(x.user.handle, q))
const found = (x: Any, q: string): boolean => named(x, q) || ('t' in x ? x.t.people.some((u) => named({ user: u, line: '' }, q)) : !!matches(x.of ?? '', q))
const lineFor = (u: User): string => `@${u.handle}${u.vehicleClass ? ` · ${u.vehicleClass}` : ''}`
/** Who drives in a club of mine: to its head of thirty it was said that nobody was here (SRV-101). */
async function mates(): Promise<One[]> {
  const all = new Map<string, One>()
  for (const c of await myClubs()) for (const user of await clubPeople(c.id)) { const was = all.get(user.id); all.set(user.id, { user, line: `${lineFor(user)} · ${c.name}`, of: was ? `${was.of} ${c.name}` : c.name }) }
  return [...all.values()]
}
/** `next`: where the older conversations begin, for whoever looks for one. */
async function everyone(): Promise<{ all: Any[]; next: string | null }> {
  const [r, t] = await Promise.all([withCircle(), threads().catch(() => ({ items: [], next: null }))])
  // The last spoken in first, of a group as of one driver.
  const last = new Map(t.items.filter((x) => (x.people.length === 1 || x.group) && !x.request).map((x, i) => [x.group ? x.id : x.people[0]!.id, i]))
  const follows = (u: User) => r.follows(r.id, u.id), rank = (x: Any) => last.get(idOf(x)) ?? ('t' in x ? 0 : byFile(x.user) ? 50 : follows(x.user) ? 100 : 200)
  const known = new Map([...t.items.filter((x) => !x.request).flatMap((x) => x.people), ...r.people].map((u) => [u.id, u]))
  const one = [...known.values()].filter((u) => u.id !== r.id && !r.blocked(u.id)).map((user): Any => ({ user, line: byFile(user) ? 'Gets it as a file' : `${lineFor(user)}${r.sample(user.id) ? ' · Sample' : ''}` }))
  return { all: [...one, ...groupsOf(t.items)].sort((a, b) => rank(a) - rank(b) || called(a).localeCompare(called(b))), next: t.next }
}

/** `picked`: handles. `max`: so many at most. `only`: these alone may be picked, with the reason for the others. */
export function People(props: { picked: readonly string[]; onPick: (handles: string[]) => void; max: number; only?: (u: User) => string | null; /** Whoever it is about comes first. */ near?: readonly User[]; class?: string; /** One came to choose somebody: the search has the caret. */ caret?: boolean; /** A group was pressed; without it none is shown. */ onGroup?: (t: Thread) => void; /** Those chosen, where they are chosen beside drivers. */ groups?: readonly Thread[]; /** What is to be known of them first; they may be chosen all the same. */ note?: (of: readonly User[]) => string | null }) {
  const [all, set] = useState<Any[] | null>(null), [q, ask] = useState(''), [older, look] = useState<string | null>(null)
  const find = useCaret<HTMLInputElement>(!!props.caret)
  // Asked for once the field has the caret: between the two a letter was lost.
  useEffect(() => { const t = props.caret ? typedSoFar() : ''; if (t) ask((q) => t + q) }, [])
  // Those of my clubs come after those I know, and are left out where they are among them; `more`: whoever is not there yet.
  const add = (more: readonly Any[]) => set((was) => { const got = new Map(more.map((x) => [idOf(x), x])), had = (was ?? []).map((x) => { const y = got.get(idOf(x)); return 't' in x || x.of || !y || 't' in y || !y.of ? x : { ...x, of: y.of } }), ids = new Set(had.map(idOf)); return [...had, ...more.filter((x) => !ids.has(idOf(x)))] })
  const [lost, lose] = useState<string | null>(null), [turn, anew] = useState(0)
  useEffect(() => { lose(null); void Promise.all([everyone().catch(() => ({ all: [], next: null })), mates().catch(() => [])]).then(([known, club]) => withCircle().then((r) => { set(known.all); look(known.next); add(club.filter(({ user: u }) => u.id !== r.id && !r.blocked(u.id))) })).catch((e) => lose(lineOf(e))) }, [turn])
  useEffect(() => { if (all && props.near?.length) add(props.near.map((user) => ({ user, line: lineFor(user) }))) }, [props.near, !all])
  // The older conversations, once somebody is looked for: a group of last summer is found by its name too.
  const seeks = !!props.onGroup && !!q.trim(), read = useRef(0)
  useEffect(() => {
    if (!seeks || !older || read.current >= PAGES) return
    let on = true
    void threads(older).then((t) => { if (on) { read.current++; add(groupsOf(t.items)); look(t.next) } }, () => { if (on) look(null) })
    return () => { on = false }
  }, [seeks, older])
  // Online there are more people than the page knows.
  if (import.meta.env.VITE_ONLINE) useEffect(() => {
    let off: (() => void) | undefined, on = true
    void import('../../online/find').then((m) => { if (on) off = m.finding(q, (more) => add(more.map((user) => ({ user, line: lineFor(user) })))) }, () => {})
    return () => { on = false; off?.() }
  }, [q, !all])
  // Who was chosen as this opened need be nobody one knows: they would have been asked, and nothing here said so (SRV-97.16).
  useEffect(() => { if (all) for (const h of props.picked) if (!all.some((x) => 'user' in x && x.user.handle === h)) void api.user(h).then(({ user }) => add([{ user, line: lineFor(user) }]), () => {}) }, [!all])
  const { picked, max, groups } = props, many = picked.length + (groups?.length ?? 0), full = max > 1 && many >= max
  const shown = useMemo(() => { const near = new Set(props.near?.map((u) => u.id)); return (all ?? []).filter((x) => (props.onGroup || 'user' in x) && found(x, q)).sort((a, b) => +near.has(idOf(b)) - +near.has(idOf(a)) || (q ? +named(b, q) - +named(a, q) : 0)) }, [all, q, props.near, !props.onGroup])
  // Whoever is found is chosen, and the next one looked for: the last name had to be taken out by hand.
  const toggle = (h: string) => { if (max > 1 && !picked.includes(h)) ask(''); props.onPick(picked.includes(h) ? picked.filter((x) => x !== h) : max === 1 ? [h] : full ? [...picked] : [...picked, h]) }
  const group = (t: Thread) => { if (groups && !groups.includes(t)) ask(''); props.onGroup!(t) }
  return (
    <div class={`pp ${props.class ?? ''}`}>
      <label class="pp-find"><Icon name="magnifying-glass" size={20} /><input ref={find} type="search" placeholder={props.onGroup ? 'Search drivers and groups' : 'Search drivers'} aria-label={props.onGroup ? 'Search drivers and groups' : 'Search drivers'} autocomplete="off" value={q} onInput={(e) => ask(e.currentTarget.value)} /></label>
      {/* There from the start: coming with the first name it pushed the list down, and the next press took that name out again (SRV-101). */}
      {max > 1 ? <div class="pp-picked" aria-label="Chosen">{many ? null : <span class="k-meta">Up to {max} {groups ? 'drivers or groups' : 'drivers'}</span>}{groups?.map((t) => <button key={t.id} type="button" class="pp-one" aria-label={`Leave out ${nameOf(t)}`} onClick={() => group(t)}><Faces people={t.people} size={24} />{nameOf(t)}<Icon name="x" size={14} /></button>)}{picked.map((h) => { const x = all?.find((x) => 'user' in x && x.user.handle === h), u = x && 'user' in x ? x.user : null; return u ? <button key={h} type="button" class="pp-one" aria-label={`Leave out ${u.name}`} onClick={() => toggle(h)}><Avatar user={u} size={24} />{u.name.split(' ')[0]}<Icon name="x" size={14} /></button> : null })}</div> : null}
      <div class="pp-list" role="group" aria-label={props.onGroup ? 'Drivers and groups' : 'Drivers'}>
        {all ? null : lost ? <Failed line={lost} retry={() => anew(turn + 1)} /> : [0, 1, 2, 3].map((i) => <div key={i} class="pp-row"><Skeleton w={44} h={44} radius="50%" /><Skeleton w="50%" h={14} /></div>)}
        {shown.map((x) => {
          if ('t' in x) {
            // One that is opened and not chosen is for itself: drivers chosen already are not in it.
            const { t, line } = x, on = groups?.some((g) => g.id === t.id) ?? false, no = !groups && picked.length ? 'A group by itself' : !on && full ? `${max} at most` : null
            return (
              <button key={t.id} type="button" class="pp-row" aria-pressed={groups ? on : undefined} disabled={!!no} onClick={() => group(groups?.find((g) => g.id === t.id) ?? t)}>
                <Faces people={t.people} size={44} /><span class="pp-who"><b>{nameOf(t)}</b><span class="k-meta">{no ?? props.note?.(t.people) ?? line}</span></span>
                {groups ? <span class="pp-tick" aria-hidden="true">{on ? <Icon name="check" size={16} /> : null}</span> : <Icon name="caret-right" size={18} />}
              </button>
            )
          }
          const { user: u, line } = x, on = picked.includes(u.handle), no = props.only?.(u) ?? null
          return (
            <button key={u.id} type="button" class="pp-row" aria-pressed={on} disabled={!!no || (!on && full)} onClick={() => toggle(u.handle)}>
              <Avatar user={u} size={44} /><span class="pp-who"><b>{u.name}</b><span class="k-meta">{no ?? (!on && full ? `${max} at most` : props.note?.([u]) ?? line)}</span></span>
              <span class="pp-tick" aria-hidden="true">{on ? <Icon name="check" size={16} /> : null}</span>
            </button>
          )
        })}
        {all && !shown.length && !(seeks && older && read.current < PAGES) ? <p class="k-meta pp-none">Nobody by that name.</p> : null}
      </div>
    </div>
  )
}
