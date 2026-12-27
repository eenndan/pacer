// Drivers to write to, by their faces (WEB-260): those I follow, then those there is something to say to. One press and the conversation is open.
import { useLayoutEffect, useState } from 'preact/hooks'
import { asMe } from '../community/asMe'
import { MESSAGES, startThread, threads } from '../community/api/messages'
import { people } from '../community/cards/home'
import { withCircle } from '../community/reader'
import type { User } from '../community/types'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'

async function who(): Promise<User[]> {
  const [r, t, near] = await Promise.all([withCircle(), threads(), import.meta.env.VITE_ONLINE ? [] : people(12)])   /* online they are strangers: a mother took fright at them, and an organiser looked for their own people (SRV-101) */, had = new Set(t.items.flatMap((x) => (x.people.length === 1 ? x.people.map((u) => u.id) : [])))
  const all = [...r.people.filter((u) => u.id !== r.id && r.follows(r.id, u.id) && !r.blocked(u.id)), ...near.map((p) => p.user)]
  return [...new Map(all.map((u) => [u.id, u])).values()].filter((u) => !had.has(u.id))
}
/** `onReady`: who they are is known, or that nobody is. The list below comes with them, so that nothing in it moves under a finger (WEB-268). */
export function Starters(props: { look: 'strip' | 'wall'; onReady?: () => void }) {
  const { data: all, error } = useLive(who, [], MESSAGES), known = !!all || !!error, [busy, set] = useState(false), wall = props.look === 'wall'
  const write = (u: User) => (e: MouseEvent) => void asMe(e.currentTarget as HTMLElement, async () => {
    set(true)
    try { location.hash = to.messages((await startThread([u.handle])).id) } catch (x) { toast(lineOf(x), { bad: true }) }
    set(false)
  })
  useLayoutEffect(() => { if (known) props.onReady?.() }, [known])
  if (!known && !wall) return <div class="st-to st-strip" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} class="st-to-wait"><Skeleton w={60} h={60} radius="50%" /><Skeleton w={40} h={12} /></span>)}</div>
  if (!all?.length) return null
  return (
    <ul class={`st-to ${wall ? 'wall' : 'st-strip'}`} aria-label="Write to">
      {all.slice(0, wall ? 8 : 10).map((u) => <li key={u.id}><button type="button" disabled={busy} aria-label={`Write to ${u.name}`} onClick={write(u)}><Avatar user={u} size={wall ? 88 : 60} /><span>{wall ? u.name : u.name.split(' ')[0]}</span></button></li>)}
    </ul>
  )
}
