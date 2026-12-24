// A published comparison on Home (WEB-213; community.md §4.2): both laps, whose words they are, and the first of the notes.
import { useState } from 'preact/hooks'
import { Icon } from '../../kit/Icon'
import { toast } from '../../kit/toast'
import { Caption, Heart, PostHead, count, signIn } from '../../social/Card'
import { to } from '../../social/routes'
import { failed, plural } from '../../social/ui'
import { likeAnalysis } from '../api/analyses'
import type { CardProps } from '../timeline'
import { PairActs, PairPicture } from './PairCard'
import type { Extra } from './kinds'

export default function AnalysisCard(props: CardProps<'analysis'> & Extra) {
  const x = props.item.analysis, href = to.analysis(x.id), [like, set] = useState({ on: x.likedByMe, n: x.likeCount })
  const press = (on: boolean) => {
    if (on === like.on) return
    set({ on, n: like.n + (on ? 1 : -1) })
    likeAnalysis(x.id, on).then((r) => { Object.assign(x, r); set({ on: r.likedByMe, n: r.likeCount }) }, (e) => { set(like); toast(failed(e), { bad: true, ...signIn(e) }) })
  }
  return (
    <article class="fd-card fd-post" tabIndex={-1} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label={`${x.author.name}: ${x.title}`}>
      <PostHead user={x.author} at={x.createdAt} who={props.who ?? null} mine={x.mine} line={x.a.track.name} />
      <div class="fd-media"><PairPicture a={x.a} b={x.b} href={href} leave={props.leave} onLike={() => press(true)} tag={x.notes.length ? plural(x.notes.length, 'note') : 'Comparison'} /></div>
      <PairActs what={{ kind: 'analysis', id: x.id }} href={href} leave={props.leave} label="See where">
        <Heart on={like.on} n={like.n} press={() => press(!like.on)} />
        <a class="fd-act" href={href} onClick={props.leave} aria-label={plural(x.commentCount, 'comment')}><Icon name="chat-circle" /><span class="tnum">{count(x.commentCount)}</span></a>
      </PairActs>
      <Caption by={x.mine ? 'You' : x.author.name} long={x.title.length + x.text.length > 90}>{x.title}{x.text ? `. ${x.text}` : ''}</Caption>
    </article>
  )
}
