// Who a conversation is with (WEB-220): one face, or two of a group laid over each other, and its name.
import { Avatar } from '../kit/Avatar'
import type { Thread, User } from '../community/types'
import './faces.css'

export const first = (u: User): string => u.name.split(' ')[0]!
export const nameOf = (t: Pick<Thread, 'people' | 'name' | 'group'>): string => t.name ?? (t.people.length === 1 ? `${t.group ? 'Group with ' : ''}${t.people[0]!.name}` : t.people.length ? t.people.map(first).join(', ') : 'Nobody here')
export function Faces(props: { people: readonly User[]; size: number }) {
  const { people, size } = props, [a, b] = people
  if (!a) return <Avatar user={{ name: '?', avatarSeed: 0 }} size={size} />
  if (!b) return <Avatar user={a} size={size} />
  const s = Math.round(size * 0.68)
  return <span class="ms-faces" aria-hidden="true" style={{ width: `${size}px`, height: `${size}px` }}><Avatar user={b} size={s} /><Avatar user={a} size={s} /></span>
}
