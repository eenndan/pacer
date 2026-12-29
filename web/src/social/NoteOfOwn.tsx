// One's own word on a corner, under the notes that everybody reads (SRV-97.19): it said "Write one only you see" again over the one that was written, and two of three doubted that it had been kept.
import { useState } from 'preact/hooks'
import { whoReads } from '../community/reader'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { allCards, CARDS } from '../store/card'
import type { LapPost } from './contracts'
import { ownNote, same } from './ownNote'
import { failed } from './ui'

export default function OwnNote({ post, row }: { post: LapPost; row: { n: number; left: boolean; apex: number } }) {
  const all = useLive(async () => allCards((await whoReads()).id), [], [CARDS]).data, [error, say] = useState<string | null>(null)
  const had = all?.find((c) => c.trackId === post.track.id && !c.id.startsWith('demo|'))?.corners.find((x) => !x.auto && same(row.left, row.apex)(x)), words = had?.words
  return <>
    {had ? <p class="k-meta"><Icon name="check" size={16} /> {words ? <>{had.theirs ? 'Kept for your next session' : 'Only you see'}: “{words}”</> : 'Kept for your next session, without a word yet'}</p> : null}
    <button type="button" class="k-btn lrn-own" onClick={() => void ownNote(post, row).catch((e) => say(failed(e)))}><Icon name="steering-wheel" size={20} />{had ? 'Change it' : 'Write one only you see'}</button>
    {error ? <p class="soc-err" role="alert">{error}</p> : null}
  </>
}
