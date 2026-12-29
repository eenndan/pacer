// "Hot laps" at the top of Home (WEB-213): my own picture first, then the drivers with a story, those with something new before the rest.
import { useEffect, useState } from 'preact/hooks'
import { STORIES, rings } from '../community/api/stories'
import { whoReads } from '../community/reader'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import type { User } from '../social/contracts'
import { to } from '../social/routes'
import { plural } from '../social/ui'
import './row.css'

const NOBODY = { name: 'You', avatarSeed: 210 }
export const openAdd = () => void import('./AddStory').then((m) => m.openAddStory())

export default function StoryRow() {
  const { data } = useLive(rings, [], STORIES), [me, set] = useState<User | null | undefined>(undefined)   // null: signed out, with nothing of one's own to show or add (SRV-82)
  const [asked, end] = useState(false)   // until then nobody is told of a story of theirs: signed out, one was for a moment (SRV-94)
  useEffect(() => { void whoReads().then((r) => set(r.me), () => {}).then(() => end(true)) }, [])
  const own = data?.find((r) => r.mine), rest = data?.filter((r) => r !== own)
  const waits = (i?: number) => <li key={i} aria-hidden="true"><span class="st-wait"><i class="k-skel" /></span></li>
  return (
    <ul class="st-row" aria-label="Hot laps" aria-busy={!data || !asked}>
      {me === null ? null : !asked ? waits() : <li>{own ? (
        <a href={to.stories(own.author.handle)} aria-label="Your story"><Avatar user={own.author} size={60} ring="seen" /><span>Your story</span></a>
      ) : <button type="button" onClick={openAdd} aria-label="Add to your story" aria-haspopup="dialog"><span class="st-own"><Avatar user={me ?? NOBODY} size={60} plus /></span><span>Your story</span></button>}</li>}
      {rest ? rest.map((r) => (
        <li key={r.author.id}><a href={to.stories(r.author.handle)} aria-label={`${r.author.name}, ${r.unseen ? `${r.unseen} new` : `${plural(r.count, 'story', 'stories')}, seen`}`}>
          <Avatar user={r.author} size={60} ring={r.unseen ? (r.record ? 'record' : 'new') : 'seen'} /><span>{r.author.name}</span>
        </a></li>
      )) : [0, 1, 2, 3, 4].map(waits)}
    </ul>
  )
}
