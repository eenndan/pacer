// A driver's picture (WEB-203): their helmet (WEB-207, world/face.ts), drawn from the seed their profile carries.
import { faceFor } from '../world/face'
import { Icon } from './Icon'
import './Avatar.css'

export interface Face { name: string; avatarSeed: number }
const GROUNDS = ['#8f4a2a', '#7a5a1e', '#4d5f66', '#6b4a55', '#3f5a5a', '#5a5148']
export const groundOf = (seed: number): string => GROUNDS[Math.floor((((seed % 360) + 360) % 360) / 60)]!
export function initialsOf(name: string): string {
  const w = name.split(/\s+/).filter(Boolean), first = (s = '?') => String.fromCodePoint(s.codePointAt(0)!)   // not half an emoji
  return (first(w[0]) + (w.length > 1 ? first(w[w.length - 1]) : '')).toUpperCase()
}

export function Avatar(props: {
  user: Face
  /** The picture's width, px; a ring lies outside it. */
  size?: number
  /** Hot laps: not seen yet, a record among them, or seen. */
  ring?: 'new' | 'record' | 'seen'
  /** The flame "+" at its corner. */
  plus?: boolean
  class?: string
}) {
  const { user, size = 36, ring } = props
  return (
    <span class={`k-av ${ring ? `ring ${ring}` : ''} ${props.class ?? ''}`} aria-hidden="true" style={{ '--av': `${size}px` }}>
      <span class="k-av-in"><img src={faceFor(user)} alt="" width={size} height={size} draggable={false} /></span>
      {props.plus ? <span class="k-av-plus"><Icon name="plus" size={12} /></span> : null}
    </span>
  )
}
