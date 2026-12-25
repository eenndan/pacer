// Under a lap of one's own whose film was put away because nobody had looked at it for long (SRV-44): what is left, and the way back.
import { useState } from 'preact/hooks'
import { store } from '../src/app/store'
import type { LapPost } from '../src/social/contracts'
import { lineOf } from '../src/social/ui'
import './less.css'

export function Less({ post }: { post: LapPost }) {
  const [line, say] = useState(''), [busy, set] = useState(false)
  const back = () => {
    const { session, files } = store.get()
    set(true)
    say('')
    import('../src/social/clips').then((m) => m.retryClip(post, session, files)).catch((e: unknown) => say(lineOf(e))).finally(() => set(false))
  }
  return (
    <div class="less">
      <p>{post.media?.less === 'small' ? 'Only a small version of this video is left: nobody had watched it for a long time.' : 'This video was put away: nobody had watched it for a long time.'} Your recording can bring it back.</p>
      <button type="button" class="k-btn small" disabled={busy} onClick={back}>Make the video again</button>
      {line ? <p class="soc-err" role="alert">{line}</p> : null}
    </div>
  )
}
