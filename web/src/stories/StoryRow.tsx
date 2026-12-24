// "Hot laps" at the top of Home (WEB-213): my own picture first, then the drivers with a story, those with something new before the rest.
import { useEffect, useState } from 'preact/hooks'
import { STORIES, stories } from '../community/api/stories'
import { reader } from '../community/reader'
import type { StoryRing } from '../community/types'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import type { User } from '../social/contracts'
import { to } from '../social/routes'
import { plural } from '../social/ui'
import './stories.css'

const NOBODY = { name: 'You', avatarSeed: 210 }
const record = (r: StoryRing) => r.stories.some((s) => !s.seen && s.body.kind === 'attach' && !s.body.attach.gone && s.body.attach.laps.some((p) => p.author.id === r.author.id && (p.toRecordS === 0 || (p.honour?.kind === 'record' && p.honour.stands))))
export const openAdd = () => void import('./AddStory').then((m) => m.openAddStory())

export default function StoryRow() {
  const { data } = useLive(stories, [], STORIES), [me, set] = useState<User | null>(null)
  useEffect(() => { void reader().then((r) => set(r.me), () => {}) }, [])
  const own = data?.find((r) => r.stories[0]?.mine), rest = data?.filter((r) => r !== own)
  return (
    <ul class="st-row" aria-label="Hot laps" aria-busy={!data}>
      <li>{own ? (
        <a href={to.stories(own.author.handle)} aria-label="Your story"><Avatar user={own.author} size={60} ring="seen" /><span>Your story</span></a>
      ) : <button type="button" onClick={openAdd} aria-label="Add to your story" aria-haspopup="dialog"><span class="st-own"><Avatar user={me ?? NOBODY} size={60} plus /></span><span>Your story</span></button>}</li>
      {rest ? rest.map((r) => (
        <li key={r.author.id}><a href={to.stories(r.author.handle)} aria-label={`${r.author.name}, ${r.unseen ? `${r.unseen} new` : `${plural(r.stories.length, 'story', 'stories')}, seen`}`}>
          <Avatar user={r.author} size={60} ring={r.unseen ? (record(r) ? 'record' : 'new') : 'seen'} /><span>{r.author.name}</span>
        </a></li>
      )) : [0, 1, 2, 3, 4].map((i) => <li key={i} aria-hidden="true"><span class="st-wait"><i class="k-skel" /></span></li>)}
    </ul>
  )
}
