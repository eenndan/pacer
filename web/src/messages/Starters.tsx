// Drivers to write to, by their faces (WEB-260): those I follow, then those there is something to say to. One press and the conversation is open.
import { useState } from 'preact/hooks'
import { asMe } from '../community/asMe'
import { MESSAGES, startThread, threads } from '../community/api/messages'
import { people } from '../community/cards/home'
import { reader } from '../community/reader'
import type { User } from '../community/types'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'

async function who(): Promise<User[]> {
  const [r, t, near] = await Promise.all([reader(), threads(), people(12)]), had = new Set(t.items.flatMap((x) => (x.people.length === 1 ? x.people.map((u) => u.id) : [])))
  const all = [...r.people.filter((u) => u.id !== r.id && r.follows(r.id, u.id) && !r.blocked(u.id)), ...near.map((p) => p.user)]
  return [...new Map(all.map((u) => [u.id, u])).values()].filter((u) => !had.has(u.id))
}
export function Starters(props: { look: 'strip' | 'wall' }) {
  const all = useLive(who, [], MESSAGES).data, [busy, set] = useState(false), wall = props.look === 'wall'
  const write = (u: User) => (e: MouseEvent) => void asMe(e.currentTarget as HTMLElement, async () => {
    set(true)
    try { location.hash = to.messages((await startThread([u.handle])).id) } catch (x) { toast(lineOf(x), { bad: true }) }
    set(false)
  })
  if (!all?.length) return null
  return (
    <ul class={`st-to ${props.look}`} aria-label="Write to">
      {all.slice(0, wall ? 8 : 10).map((u) => <li key={u.id}><button type="button" disabled={busy} aria-label={`Write to ${u.name}`} onClick={write(u)}><Avatar user={u} size={wall ? 88 : 60} /><span>{wall ? u.name : u.name.split(' ')[0]}</span></button></li>)}
    </ul>
  )
}
