// The mixed feed as a plain list, page after page (WEB-204): for Home and for anywhere a few items are wanted. A long list that keeps its place on
// Back is social/FeedList.tsx's work.
import type { FunctionComponent } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import type { FeedQuery } from '../social/contracts'
import { Failed, Later, lineOf } from '../social/ui'
import { toast } from '../kit/toast'
import { cardOf, timeline } from './timeline'
import type { FeedItem } from './types'
import { useLive } from './use'

/** One item in its kind's card. */
export const Item = (props: { item: FeedItem; i: number; n: number }) => <Later load={cardOf(props.item.kind) as () => Promise<{ default: FunctionComponent<typeof props> }>} with={props} />

export function Timeline(props: { q?: FeedQuery; only?: readonly FeedItem['kind'][] }) {
  const key = JSON.stringify([props.q, props.only]), first = useLive(() => timeline(props.q, null, props.only), [key], ['analyses', 'duels'])
  const [more, add] = useState<{ key: string; items: FeedItem[]; next: string | null } | null>(null), rest = more?.key === key ? more : null
  const next = rest ? rest.next : first.data?.next ?? null, items = [...new Map([...(first.data?.items ?? []), ...(rest?.items ?? [])].map((x) => [`${x.kind} ${x.id}`, x])).values()]
  const go = useCallback(() => { if (next) timeline(props.q, next, props.only).then((p) => add({ key, items: [...(rest?.items ?? []), ...p.items], next: p.next }), (e) => toast(lineOf(e), { bad: true })) }, [next, key])
  if (first.error) return <Failed line={first.error} retry={first.retry} />
  return (
    <div role="feed" aria-busy={!first.data}>
      {items.map((x, i) => <Item key={`${x.kind} ${x.id}`} item={x} i={i} n={next ? -1 : items.length} />)}
      {next ? <button type="button" class="k-btn wide" onClick={go}>Show more</button> : null}
    </div>
  )
}
