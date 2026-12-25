// #/stories/<handle>: that driver's stories, then everybody else's. `?kept=<id>`: one of their highlights. An id of a story in the handle's
// place, as a message carries it: that story.
import { useEffect, useState } from 'preact/hooks'
import { highlights, stories, story } from '../community/api/stories'
import { reader } from '../community/reader'
import type { StoryRing } from '../community/types'
import { Empty } from '../kit/controls'
import { to } from '../social/routes'
import { who as askWho, type Who } from '../social/who'
import { Viewer } from '../stories/Viewer'
import '../stories/stories.css'
import type { PageProps } from './index'

interface Found { rings: StoryRing[]; at: number; who: Who }
async function find(of: string, kept: string | null): Promise<Found | null> {
  const who = await askWho()
  if (kept) {
    const [r, all] = await Promise.all([import.meta.env.VITE_ONLINE ? reader({ handle: of }) : reader(), highlights(of)]), h = all.find((x) => x.id === kept), author = r.byHandle(of)
    return h?.stories.length && author ? { rings: [{ author, stories: h.stories.map((s) => ({ ...s, seen: true })), unseen: 0 }], at: 0, who } : null
  }
  const rings = await stories(), at = rings.findIndex((r) => r.author.handle === of)
  if (at >= 0) return { rings, at, who }
  const s = await story(of).catch(() => null)
  return s && { rings: [{ author: s.author, stories: [s], unseen: 1 }], at: 0, who }
}
// Opened by its address there is nothing behind it to go back to.
const close = () => { if (history.length > 1) history.back(); else location.hash = '#/' }

export default function StoriesPage({ args, q }: PageProps) {
  const of = args[0]!, [is, set] = useState<Found | null | undefined>()
  useEffect(() => { let on = true; find(of, new URLSearchParams(q).get('kept')).then((x) => { if (on) set(x) }, (e) => { console.error(e); if (on) set(null) }); return () => { on = false } }, [])
  if (is === undefined) return <div class="st-dark" aria-busy="true" />
  return is ? <Viewer from={`${of}?${q}`} {...is} close={close} /> : <Empty title="No hot laps right now" line="A story is here for 24 hours." icon="clock" action={{ label: 'Open the profile', href: to.user(of) }} />
}
