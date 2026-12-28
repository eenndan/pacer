// A published comparison on Home (WEB-213; community.md §4.2): both laps, whose words they are, and the first of the notes.
import { useState } from 'preact/hooks'
import { Icon } from '../../kit/Icon'
import { toast } from '../../kit/toast'
import { Caption, Heart, PostHead, count, signIn } from '../../social/Card'
import { to } from '../../social/routes'
import { Result } from '../../compare/Result'
import { failed, plural } from '../../social/ui'
import { clockOf } from '../../talk/clockOf'
import { likeAnalysis } from '../api/analyses'
import type { CardProps } from '../timeline'
import { LivePair, useFinding } from '../../analyses/FeedCard'
import { turned } from '../../analyses/turned'
import { PairActs } from './PairCard'
import type { Extra } from './kinds'

export default function AnalysisCard(props: CardProps<'analysis'> & Extra) {
  const x = props.item.analysis, shown = turned(x), finding = useFinding(x), href = to.analysis(x.id), [like, set] = useState({ on: x.likedByMe, n: x.likeCount })
  const press = (on: boolean) => {
    if (on === like.on) return
    set({ on, n: like.n + (on ? 1 : -1) })
    likeAnalysis(x.id, on).then((r) => { Object.assign(x, r); set({ on: r.likedByMe, n: r.likeCount }) }, (e) => { set(like); toast(failed(e), { bad: true, ...signIn(e) }) })
  }
  return (
    <article class="fd-card fd-post" tabIndex={-1} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label={`${x.author.name}: ${x.title}`}>
      <PostHead user={x.author} at={x.createdAt} who={props.who ?? null} mine={x.mine} line={x.talk ? `${x.a.track.name} · Talk, ${clockOf(x.talk.ms)}` : x.a.track.name} />
      <div class="fd-media"><LivePair of={x} leave={props.leave} /></div>
      <Result a={shown.a} b={shown.b} no={[1, (x.seat ?? 1) + 1]} class="an-result" />
      <PairActs what={{ kind: 'analysis', id: x.id }} href={href} leave={props.leave} label="See where">
        <Heart on={like.on} n={like.n} press={() => press(!like.on)} />
        <a class="fd-act" href={href} onClick={props.leave} aria-label={plural(x.commentCount, 'comment')}><Icon name="chat-circle" /><span class="tnum">{count(x.commentCount)}</span></a>
      </PairActs>
      <Caption by={x.mine ? 'You' : x.author.name} long={x.title.length + finding.length > 90}>{x.title}{finding ? `. ${finding}` : ''}</Caption>
    </article>
  )
}
