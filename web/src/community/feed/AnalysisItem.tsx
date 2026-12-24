// A published comparison in the feed. Its owner may redraw it: the file is the whole card.
import { useState } from 'preact/hooks'
import { Icon } from '../../kit/Icon'
import { toast } from '../../kit/toast'
import { to } from '../../social/routes'
import { lineOf } from '../../social/ui'
import { openSend } from '../actions'
import { likeAnalysis } from '../api/analyses'
import { CompareCard } from '../CompareCard'
import type { CardProps } from '../timeline'
import { Head } from './Head'

export default function AnalysisItem({ item: { analysis: x }, i, n }: CardProps<'analysis'>) {
  const [like, set] = useState({ likedByMe: x.likedByMe, likeCount: x.likeCount })
  const press = () => {
    const was = like, on = !like.likedByMe
    set({ likedByMe: on, likeCount: like.likeCount + (on ? 1 : -1) })
    likeAnalysis(x.id, on).then(set, (e) => { set(was); toast(lineOf(e), { bad: true }) })
  }
  return (
    <article class="ci" aria-posinset={i + 1} aria-setsize={n} aria-label={`${x.author.name}, a comparison: ${x.title}`}>
      <Head user={x.author} at={x.createdAt} what="Comparison" sample={x.sample} />
      <CompareCard of={{ ref: { kind: 'compare', a: x.a.id, b: x.b.id }, laps: [x.a, x.b], title: x.title }} onOpen={() => { location.hash = to.analysis(x.id) }} />
      <div><h3><a href={to.analysis(x.id)}>{x.title}</a></h3>{x.text ? <p>{x.text}</p> : null}</div>
      <div class="ci-acts">
        <button type="button" aria-pressed={like.likedByMe} aria-label="Like" onClick={press}><Icon name="heart" fill={like.likedByMe} />{like.likeCount || null}</button>
        <a href={to.analysis(x.id)} aria-label="Comments"><Icon name="chat-circle" />{x.commentCount || null}</a>
        <button type="button" aria-label="Send" onClick={(e) => void openSend({ kind: 'analysis', id: x.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
      </div>
    </article>
  )
}
