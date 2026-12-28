// Messages (WEB-220): the conversations and the open one beside them; on a phone one of the two.
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { keyboard } from '../kit/modal'
import { asMe } from '../community/asMe'
import { MESSAGES, threads } from '../community/api/messages'
import { whoReads } from '../community/reader'
import type { Thread } from '../community/types'
import { useLive } from '../community/use'
import { BETWEEN } from '../messages/Beside'
import { STILL, stillOf } from '../drivers/still'
import type { Between } from '../messages/between'
import Chat from '../messages/Chat'
import { newMessage } from '../messages/NewMessage'
import { Starters } from '../messages/Starters'
import { Threads } from '../messages/Threads'
import '../messages/messages.css'
import type { PageProps } from './index'

/** The conversations, so many pages of them, and what else stands between the reader and somebody: with them and not after, or the rows change places under a finger. It does not come: that of before. */
let had: { me: string; all: Between[] } | null = null
async function read(pages: number) {
  const r = await whoReads(), all: Thread[] = [], two = r.me ? import('../messages/between').then((m) => m.between()).then((x) => (had = { me: r.id, all: x }).all, () => (had?.me === r.id ? had.all : [])) : []
  let next: string | null = null
  for (let i = 0; i < pages && (!i || next); i++) { const p: Awaited<ReturnType<typeof threads>> = await threads(next); all.push(...p.items); next = p.next }
  const got = [...new Map(all.map((t) => [t.id, t])).values()], still = stillOf(got)
  return { all: got, more: !!next, me: !!r.me, two: await two, still: await still }
}

const ALL = [...MESSAGES, ...BETWEEN, ...STILL]
export default function MessagesPage({ args }: PageProps) {
  const id = args[0] ?? null, pages = useRef(1), live = useLive(() => read(pages.current), [], ALL)
  const box = useRef<HTMLDivElement>(null), [, tick] = useState(0)
  const write = (from: HTMLElement) => void asMe(from, () => newMessage())
  // "5 min" grows old.
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t) }, [])
  // The page is as high as what the phone's keyboard leaves, and where it leaves it.
  useEffect(() => keyboard(box.current!), [])
  return (
    <div ref={box} class={`ms ${id ? 'open' : ''}`}>
      <Threads all={live.data?.all ?? null} two={live.data?.two ?? []} still={live.data?.still ?? []} error={live.error} retry={live.retry} more={live.data?.more ? () => { pages.current = Math.ceil(live.data!.all.length / 20) + 1; live.retry() } : undefined} open={id} signedIn={live.data?.me ?? null} onNew={write} onJoin={() => void asMe(box.current!, () => live.retry())} />
      {id ? <Chat key={id} id={id} /> : <section class="ms-chat none"><div class="ms-idle"><p class="ms-idle-h">Write to a driver</p><Starters look="wall" /><button type="button" class="k-btn" onClick={(e) => write(e.currentTarget)}><Icon name="magnifying-glass" size={20} />Find a driver</button></div></section>}
    </div>
  )
}
