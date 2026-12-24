// A talk in the composer (WEB-252): as it will be given, and the words of it, for whoever can't hear or doesn't want to.
import type { Pair } from '../analyses/usePair'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { WORDS_MAX, clockOf, type Talk } from './clock'
import { Replay } from './Replay'

export default function Kept(props: { pair: Pair; talk: Talk; sound: () => Promise<Blob | null>; onWords: (s: string) => void; onRemove: () => void }) {
  const { talk } = props
  return (
    <section class="tk-keep" aria-label="Your talk">
      <div class="tk-kept"><Icon name={talk.sound ? 'microphone' : 'play'} size={20} fill /><b>Your talk</b><span class="k-meta">{clockOf(talk.ms)}</span>
        <button type="button" class="k-btn small" onClick={() => void openSheet({ title: 'Your talk', kind: 'wide', class: 'tk-sheet' }, () => <Replay {...props} />)}>{talk.sound ? 'Listen' : 'Watch'}</button>
        <button type="button" class="k-icon-btn" aria-label="Remove the talk" onClick={props.onRemove}><Icon name="trash" size={20} /></button></div>
      <label class="an-field"><span>What is said</span><textarea rows={3} maxLength={WORDS_MAX} value={talk.words} placeholder={talk.sound ? 'For those who read' : 'Say it in words'} onInput={(e) => props.onWords(e.currentTarget.value)} /></label>
    </section>
  )
}
