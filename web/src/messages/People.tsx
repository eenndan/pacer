// Choosing whom to write to, or whom to ask (WEB-220): those written to last, then those I follow, then everyone; found by a word of the name.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Skeleton } from '../kit/controls'
import { withCircle } from '../community/reader'
import { threads } from '../community/api/messages'
import type { User } from '../community/types'
import { byFile } from '../friends/names'
import { clubPeople, myClubs } from '../social/lists'
import { matches } from '../social/maths'
import './people.css'

/** `of`: the clubs they are in with me, by whose name they are found too. */
interface One { user: User; line: string; of?: string }
const lineFor = (u: User): string => `@${u.handle}${u.vehicleClass ? ` · ${u.vehicleClass}` : ''}`
/** Who drives in a club of mine: to its head of thirty it was said that nobody was here (SRV-101). */
async function mates(): Promise<One[]> {
  const all = new Map<string, One>()
  for (const c of await myClubs()) for (const user of await clubPeople(c.id)) { const was = all.get(user.id); all.set(user.id, { user, line: `${lineFor(user)} · ${c.name}`, of: was ? `${was.of} ${c.name}` : c.name }) }
  return [...all.values()]
}
async function everyone(): Promise<One[]> {
  const [r, t] = await Promise.all([withCircle(), threads().catch(() => ({ items: [] }))])
  const last = new Map(t.items.filter((x) => x.people.length === 1 && !x.group && !x.request).map((x, i) => [x.people[0]!.id, i]))
  const follows = (u: User) => r.follows(r.id, u.id), rank = (u: User) => (last.has(u.id) ? last.get(u.id)! : byFile(u) ? 50 : follows(u) ? 100 : 200)
  const known = new Map([...t.items.filter((x) => !x.request).flatMap((x) => x.people), ...r.people].map((u) => [u.id, u]))
  return [...known.values()].filter((u) => u.id !== r.id && !r.blocked(u.id)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).map((user) => ({ user, line: byFile(user) ? 'Gets it as a file' : `${lineFor(user)}${r.sample(user.id) ? ' · Sample' : ''}` }))
}

/** `picked`: handles. `max`: so many at most. `only`: these alone may be picked, with the reason for the others. */
export function People(props: { picked: readonly string[]; onPick: (handles: string[]) => void; max: number; only?: (u: User) => string | null; /** Whoever it is about comes first. */ near?: readonly User[]; class?: string }) {
  const [all, set] = useState<One[] | null>(null), [q, ask] = useState('')
  // Those of my clubs come after those I know, and are left out where they are among them; `more`: whoever is not there yet.
  const add = (more: readonly One[]) => set((was) => { const got = new Map(more.map((x) => [x.user.id, x])), had = (was ?? []).map((x) => (x.of || !got.get(x.user.id)?.of ? x : { ...x, of: got.get(x.user.id)!.of })), ids = new Set(had.map((x) => x.user.id)); return [...had, ...more.filter((x) => !ids.has(x.user.id))] })
  useEffect(() => { void Promise.all([everyone().catch(() => []), mates().catch(() => [])]).then(([known, club]) => withCircle().then((r) => { set(known); add(club.filter(({ user: u }) => u.id !== r.id && !r.blocked(u.id))) })) }, [])
  useEffect(() => { if (all && props.near?.length) add(props.near.map((user) => ({ user, line: lineFor(user) }))) }, [props.near, !all])
  // Online there are more people than the page knows.
  if (import.meta.env.VITE_ONLINE) useEffect(() => {
    let off: (() => void) | undefined, on = true
    void import('../../online/find').then((m) => { if (on) off = m.finding(q, (more) => add(more.map((user) => ({ user, line: lineFor(user) })))) }, () => {})
    return () => { on = false; off?.() }
  }, [q, !all])
  const { picked, max } = props
  const shown = useMemo(() => { const near = new Set(props.near?.map((u) => u.id)); return (all ?? []).filter(({ user: u, of }) => matches(u.name, q) || matches(u.handle, q) || matches(of ?? '', q)).sort((a, b) => +near.has(b.user.id) - +near.has(a.user.id)) }, [all, q, props.near])
  // Whoever is found is chosen, and the next one looked for: the last name had to be taken out by hand.
  const toggle = (h: string) => { if (max > 1 && !picked.includes(h)) ask(''); props.onPick(picked.includes(h) ? picked.filter((x) => x !== h) : max === 1 ? [h] : [...picked, h].slice(0, max)) }
  return (
    <div class={`pp ${props.class ?? ''}`}>
      <label class="pp-find"><Icon name="magnifying-glass" size={20} /><input type="search" placeholder="Search drivers" aria-label="Search drivers" autocomplete="off" value={q} onInput={(e) => ask(e.currentTarget.value)} /></label>
      {/* There from the start: coming with the first name it pushed the list down, and the next press took that name out again (SRV-101). */}
      {max > 1 ? <div class="pp-picked" aria-label="Chosen">{picked.length ? null : <span class="k-meta">Up to {max} drivers</span>}{picked.map((h) => { const u = all?.find((x) => x.user.handle === h)?.user; return u ? <button key={h} type="button" class="pp-one" aria-label={`Leave out ${u.name}`} onClick={() => toggle(h)}><Avatar user={u} size={24} />{u.name.split(' ')[0]}<Icon name="x" size={14} /></button> : null })}</div> : null}
      <div class="pp-list" role="group" aria-label="Drivers">
        {all ? null : [0, 1, 2, 3].map((i) => <div key={i} class="pp-row"><Skeleton w={44} h={44} radius="50%" /><Skeleton w="50%" h={14} /></div>)}
        {shown.map(({ user: u, line }) => {
          const on = picked.includes(u.handle), no = props.only?.(u) ?? null
          return (
            <button key={u.id} type="button" class="pp-row" aria-pressed={on} disabled={!!no || (!on && max > 1 && picked.length >= max)} onClick={() => toggle(u.handle)}>
              <Avatar user={u} size={44} /><span class="pp-who"><b>{u.name}</b><span class="k-meta">{no ?? (!on && max > 1 && picked.length >= max ? `${max} at most` : line)}</span></span>
              <span class="pp-tick" aria-hidden="true">{on ? <Icon name="check" size={16} /> : null}</span>
            </button>
          )
        })}
        {all && !shown.length ? <p class="k-meta pp-none">Nobody by that name.</p> : null}
      </div>
    </div>
  )
}
