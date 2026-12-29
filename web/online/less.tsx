// Under a lap of one's own whose film goes, or went, because nobody had looked at it for long (SRV-44): what is left, and the way to keep it or to have it back.
import { LANG } from '../src/kit/lang'
import { useState } from 'preact/hooks'
import { store } from '../src/app/store'
import type { LapPost } from '../src/social/contracts'
import { lineOf } from '../src/social/ui'
import { ask } from './wire'
import './less.css'

export function Less({ post }: { post: LapPost }) {
  const { less, leaves } = post.media!, [line, say] = useState(''), [busy, set] = useState(false), [stays, stay] = useState(false)
  const go = (f: () => Promise<unknown>) => () => { set(true); say(''); f().catch((e: unknown) => say(lineOf(e))).finally(() => set(false)) }
  const back = async () => { const { session, files } = store.get(); await (await import('../src/social/clips')).retryClip(post, session, files) }
  const keep = async () => { await ask('more/films/keep', [post.id]); stay(true) }
  if (stays) return <p class="less" role="status">This video stays.</p>
  return (
    <div class="less">
      <p>{leaves ? `Nobody has watched this video for a long time. From ${new Date(leaves.at).toLocaleDateString(LANG, { day: 'numeric', month: 'long' })} only ${leaves.to === 'small' ? 'a small version' : 'its cover'} stays.`
        : `${less === 'small' ? 'Only a small version of this video is left' : 'This video was put away'}: nobody had watched it for a long time. Your recording can bring it back.`}</p>
      <button type="button" class="k-btn small" disabled={busy} onClick={go(leaves ? keep : back)}>{leaves ? 'Keep the video' : 'Make the video again'}</button>
      {line ? <p class="soc-err" role="alert">{line}</p> : null}
    </div>
  )
}
