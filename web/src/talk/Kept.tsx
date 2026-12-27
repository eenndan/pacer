// A talk that waits to be sent (WEB-252): in the composer of a comparison, a message or a review. As it will be given, and the words of it, for
// whoever can't hear or doesn't want to.
import { useContext } from 'preact/hooks'
import { Seat } from '../analyses/seat'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { WORDS_MAX, clockOf, type Talk } from './clock'
import { soon } from '../kit/soon'
import { Later } from '../social/ui'
import './talk.css'

/** Two films and their player, for a press. */
const listen = soon(() => import('./Listen'))

export interface KeptProps { a: string; b: string; talk: Talk; sound: () => Promise<Blob | null>; onWords: (s: string) => void; onRemove?: () => void; /** There was no room for its sound: what leaves it out. */ onMute?: () => void }
export default function Kept(props: KeptProps) {
  const { a, b, talk, sound } = props, own = useContext(Seat), seat = own > 1 ? own : undefined
  return (
    <section class="tk-keep" aria-label="Your talk">
      <div class="tk-kept"><Icon name={talk.sound ? 'microphone' : 'play'} size={20} fill /><b>Your talk</b><span class="k-meta">{clockOf(talk.ms)}</span>
        <button type="button" class="k-btn small" {...listen.near} onClick={() => void openSheet({ title: 'Your talk', kind: 'wide', class: 'tk-sheet' }, () => <Later load={listen} with={{ a, b, talk, sound, seat }} hold={<div class="tk-wait" role="status" aria-label="Loading the laps" />} />)}>{talk.sound ? 'Listen' : 'Watch'}</button>
        {props.onRemove ? <button type="button" class="k-icon-btn" aria-label="Remove the talk" onClick={props.onRemove}><Icon name="trash" size={20} /></button> : null}</div>
      {props.onMute && talk.sound ? <div class="tk-full" role="alert"><p>This browser has no room for the sound. Free some space and send again, or go on without it.</p><button type="button" class="k-btn small" onClick={props.onMute}>Leave out the sound</button></div> : null}
      <label class="tk-said"><span>What is said</span><textarea rows={2} maxLength={WORDS_MAX} value={talk.words} placeholder={talk.sound ? 'For those who read' : 'Say it in words'} onInput={(e) => props.onWords(e.currentTarget.value)} /></label>
    </section>
  )
}
