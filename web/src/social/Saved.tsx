// The Saved tab on Me: the laps being studied (WEB-120), those with a corner marked as tried, then the shelf (WEB-107).
// A chunk of its own; the first list is asked for before either is shown, so that nothing moves.

import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { api } from './api'
import type { StudiedLap } from './contracts'
import './saved.css'
import { to } from './routes'
import { Avatar, Failed, LapList, lineOf, useAsync } from './ui'

export default function Saved() {
  const first = useAsync(() => api.lessons(), [])
  const [more, setMore] = useState<{ items: StudiedLap[]; next: string | null } | null>(null)
  const [error, say] = useState<string | null>(null)
  const p = more ?? first.data
  const load = () => {
    say(null)
    api.lessons(p!.next).then((q) => { const had = new Set(p!.items.map((l) => l.post.id)); setMore({ items: [...p!.items, ...q.items.filter((l) => !had.has(l.post.id))], next: q.next }) }, (e) => say(lineOf(e)))
  }
  if (first.error) return <Failed line={first.error} retry={first.retry} />
  if (!p) return <div class="soc-skel head" aria-busy="true" aria-label="Loading" />
  return (
    <>
      {p.items.length ? (
        <section class="soc-panel soc-studied" aria-labelledby="soc-stu">
          <h3 id="soc-stu">Studying</h3>
          <ul>
            {p.items.map(({ post, tried, of }) => (
              <li key={post.id}>
                <a href={to.learn(post.id)}><Avatar user={post.author} /><span><b class="tnum">{lapTime(post.lapTimeS)}</b> {post.author.name} · {post.track.name}</span><span class="note tnum">{tried.length} of {of} corners tried</span></a>
              </li>
            ))}
          </ul>
          {p.next ? <button type="button" onClick={load}>More</button> : null}
          {error ? <p class="soc-err" role="alert">{error}</p> : null}
        </section>
      ) : null}
      <LapList key="saved" grid by="both" load={(c) => api.saved(c)}
        empty={<><p>Nothing saved yet. Save to study, on a lap or its card, keeps the lap here, in this browser.</p><p><a class="soc-btn" href="#/">See the laps</a></p></>} />
    </>
  )
}
