// A talk where people answer each other (WEB-268): in a message, in a review. A button with its length and what is said, until it is pressed; then
// the player in its place. One is open at a time, and only that one has a player.
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Later } from '../social/ui'
import { clockOf, type Talk } from './clock'
import { soundOf } from './keep'
import './voice.css'

const listen = () => import('./Listen')
let now: string | null = null
const heard = new Set<() => void>()
const open = (id: string | null): void => { now = id; for (const f of [...heard]) f() }

export function Voice(props: { /** Whose it is, as its sound is kept: a message's or a review's. */ id: string; a: string; b: string; seat?: number; talk: Talk; /** What stands in the player's place before. */ children?: ComponentChildren }) {
  // A list that is read again has the same talk in another object: it goes on.
  const { id, a, b } = props, key = JSON.stringify(props.talk), talk = useMemo(() => props.talk, [key]), [on, set] = useState(false)
  useEffect(() => { const f = () => set(now === id); heard.add(f); return () => { heard.delete(f); if (now === id) now = null } }, [id])
  if (on) return <div class="tv on"><Later load={listen} with={{ a, b, of: id, seat: props.seat, talk, sound: () => soundOf(id), auto: true, onClose: () => open(null) }} /></div>
  return (
    <div class="tv">
      {props.children}
      <button type="button" class="tv-go" aria-label={`Play the talk, ${clockOf(talk.ms)}`} onClick={() => open(id)}>
        <span class="tv-play"><Icon name="play" size={20} fill /></span>
        <span class="tv-what"><b>Talk</b>{talk.sound ? null : <span>No sound</span>}</span><span class="tv-ms">{clockOf(talk.ms)}</span>
      </button>
      {talk.words ? <p class="tv-words">{talk.words}</p> : null}
    </div>
  )
}
