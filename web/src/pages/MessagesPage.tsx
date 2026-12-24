// Messages (WEB-220): the conversations and the open one beside them; on a phone one of the two.
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { asMe } from '../community/asMe'
import { MESSAGES, threads } from '../community/api/messages'
import { reader } from '../community/reader'
import type { Thread } from '../community/types'
import { useLive } from '../community/use'
import Chat from '../messages/Chat'
import { newMessage } from '../messages/NewMessage'
import { Starters } from '../messages/Starters'
import { Threads } from '../messages/Threads'
import '../messages/messages.css'
import type { PageProps } from './index'

/** The conversations, so many pages of them. */
async function read(pages: number) {
  const [r, all] = [await reader(), [] as Thread[]]
  let next: string | null = null
  for (let i = 0; i < pages && (!i || next); i++) { const p: Awaited<ReturnType<typeof threads>> = await threads(next); all.push(...p.items); next = p.next }
  return { all: [...new Map(all.map((t) => [t.id, t])).values()], more: !!next, me: !!r.me }
}

export default function MessagesPage({ args }: PageProps) {
  const id = args[0] ?? null, pages = useRef(1), live = useLive(() => read(pages.current), [], MESSAGES)
  const box = useRef<HTMLDivElement>(null), [, tick] = useState(0)
  const write = (from: HTMLElement) => void asMe(from, () => newMessage())
  // "5 min" grows old.
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t) }, [])
  // The page is as high as what the phone's keyboard leaves, and where it leaves it.
  useEffect(() => {
    const v = visualViewport, b = box.current!
    if (!v) return
    const fit = () => { const kb = innerHeight - v.height > 120; b.classList.toggle('kb', kb); b.style.setProperty('--vh', `${v.height}px`); b.style.setProperty('--vt', `${v.offsetTop}px`) }
    v.addEventListener('resize', fit)
    v.addEventListener('scroll', fit)
    return () => { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit) }
  }, [])
  return (
    <div ref={box} class={`ms ${id ? 'open' : ''}`}>
      <Threads all={live.data?.all ?? null} error={live.error} retry={live.retry} more={live.data?.more ? () => { pages.current = Math.ceil(live.data!.all.length / 20) + 1; live.retry() } : undefined} open={id} signedIn={live.data?.me ?? null} onNew={write} onJoin={() => void asMe(box.current!, () => live.retry())} />
      {id ? <Chat key={id} id={id} /> : <section class="ms-chat none"><div class="ms-idle"><p class="ms-idle-h">Write to a driver</p><Starters look="wall" /><button type="button" class="k-btn" onClick={(e) => write(e.currentTarget)}><Icon name="magnifying-glass" size={20} />Find a driver</button></div></section>}
    </div>
  )
}
