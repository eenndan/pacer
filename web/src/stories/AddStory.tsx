// A new story (WEB-213): one lap, or two against each other as a comparison or as a question, and a line of words.
import { useEffect, useRef, useState } from 'preact/hooks'
import { addStory } from '../community/api/stories'
import { lapsOf, widest, withLaps } from '../community/reader'
import { resolve } from '../community/attach'
import { CompareCard } from '../community/CompareCard'
import type { Attach, Attached, StoryDraft } from '../community/types'
import { Empty, Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { signIn } from '../social/Card'
import type { LapPost, Visibility } from '../social/contracts'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { shareALap } from '../social/shareALap'
import { failed } from '../social/ui'
import { useStill } from './StoryScene'
import './stories.css'

function Tile({ post, n, press }: { post: LapPost; n: number; press: () => void }) {
  const still = useStill(post)
  return (
    <button type="button" class="st-pick" aria-pressed={n > 0} aria-label={`${post.mine ? 'Your lap' : `${post.author.name}'s lap`} at ${post.track.name}`} onClick={press}>
      {still ? <img class="st-still" src={still} alt="" loading="lazy" draggable={false} /> : <TrackArt line={post.trace} foot={0.25} />}
      <span class="st-shade" />
      <span class="st-pick-in"><LapTime s={post.lapTimeS} size="m" /><span>{post.mine ? post.track.name : post.author.name}</span></span>
      <i aria-hidden="true">{n || ''}</i>
    </button>
  )
}

type Look = 'compare' | 'poll'
/** Asked by everybody who made one, and guessed wrong: a story is for all, but for who may not see what it shows (SRV-101). `some`: of another's lap, a duel, a review: theirs to say. */
const WHO_SEES: Record<Visibility | 'some', string> = { public: 'Everybody can see it', followers: 'Only your followers can see it', private: 'Only you can see it, as you do that lap', some: 'Whoever may see what it shows can see it' }
/** `what`: chosen already, where it was pressed. */
function Body({ what, close }: { what?: Attach; close: () => void }) {
  const [all, load] = useState<LapPost[] | null>(null), [picked, pick] = useState<LapPost[]>([]), [look, setLook] = useState<Look>('compare'), [words, say] = useState(''), [busy, hold] = useState(false), [seen, see] = useState<Attached | null>(null), [both, pair] = useState(false), key = useRef(requestKey()).current
  useEffect(() => {
    if (what) return void resolve(what).then(see, () => {})
    void (async () => {
      const r = await withLaps(), mine = r.posts.filter((p) => p.mine), rest = r.posts.filter((p) => !p.mine && !r.muted(p.author.id)), got = await lapsOf([...mine.slice(0, 60), ...rest.slice(0, 60)].map((p) => p.id), r)
      load([...got.values()].sort((a, b) => +!!b.mine - +!!a.mine))
    })().catch((e) => { toast(failed(e), { bad: true }); load([]) })
  }, [])
  const two = picked.length === 2, poll = two && look === 'poll'
  // After the first lap: those of the same track, which it can be held against, its own class first.
  // At first one's own alone, where there are any (SRV-101): fourteen strangers' laps stood around the one. Another's goes there from its Send.
  const own = all?.some((p) => p.mine), shown = all?.filter((p) => (picked[0] ? (both ? p.track.id === picked[0].track.id : p === picked[0]) : !own || p.mine)).sort((a, b) => (picked[0] ? +(b.vehicleClass === picked[0].vehicleClass) - +(a.vehicleClass === picked[0].vehicleClass) : 0)) ?? []
  const laps = what ? (seen && !seen.gone ? seen.laps : []) : picked, wide = widest(laps), narrow = (what && !['lap', 'compare'].includes(what.kind)) || !laps.length || (wide === 'followers' && laps.some((p) => !p.mine && p.visibility !== 'public')) ? 'some' : wide
  const press = (p: LapPost) => { if (picked.length === 1 && picked[0] === p) pair(false); pick(picked.includes(p) ? picked.filter((x) => x !== p) : [...picked.slice(0, 1), p]) }
  const share = async () => {
    const [a, b] = picked, lap = (p: LapPost): Attach => ({ kind: 'lap', postId: p.id })
    hold(true)
    try {
      const d: StoryDraft = poll ? { poll: { ask: words.trim() || 'Who is quicker here?', a: lap(a!), b: lap(b!) } } : { attach: what ?? (b ? { kind: 'compare', a: a!.id, b: b.id } : lap(a!)), ...(words.trim() ? { words: words.trim() } : {}) }, s = await addStory({ ...d, key: key.of(d) })
      key.forget()
      close()
      toast(import.meta.env.VITE_ONLINE ? `In your story for 24 hours. ${WHO_SEES[narrow]}` : 'Added to your story', { action: { label: 'View', run: () => { location.hash = to.stories(s.id) } } })
    } catch (e) { toast(failed(e), { bad: true, ...signIn(e) }); hold(false) }
  }
  if (all && !all.length) return <Empty title="Your first lap goes here" icon="film-slate" action={{ label: 'Post a lap', onClick: () => { close(); setTimeout(shareALap, 220) } }} />
  return (
    <div class="st-add">
      {what ? <div class="st-of" inert>{seen ? <CompareCard of={seen} /> : <span class="k-skel" />}</div> : null}
      {picked[0] ? <p class="k-meta">{picked[0].track.name}{two ? ' · both chosen' : ''}</p> : null}
      {what ? null : <div class="st-picks" aria-busy={!all}>{all ? shown.map((p) => <Tile key={p.id} post={p} n={picked.indexOf(p) + 1} press={() => press(p)} />) : [0, 1, 2, 3, 4, 5].map((i) => <span key={i} class="k-skel st-pick" />)}</div>}
      {what || picked.length ? (
        <div class="st-end">
          {two ? <Segmented label="Show the two as" value={look} onChange={setLook} options={[{ value: 'compare', label: 'Comparison' }, { value: 'poll', label: 'Poll' }]} /> : null}
          {what || both || !picked[0] || !all?.some((p) => p !== picked[0] && p.track.id === picked[0]!.track.id) ? null : <button type="button" class="k-btn small" onClick={(e) => { const box = e.currentTarget.closest('.st-add')!; pair(true); queueMicrotask(() => box.querySelector<HTMLElement>('.st-pick[aria-pressed=false]')?.focus()) }}><Icon name="square-split-horizontal" size={18} />Against another lap</button>}
          <textarea class="st-input" rows={2} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} value={words} maxLength={poll ? 80 : 140} onInput={(e) => say(e.currentTarget.value.replace(/\s*\n\s*/g, ' '))} placeholder={poll ? 'Who is quicker here?' : 'Say something'} aria-label={poll ? 'Your question' : 'Your words'} />
          <button type="button" class="k-btn primary big" disabled={busy} onClick={() => void share()}><Icon name="plus-circle" size={20} />Add to story</button>
          {import.meta.env.VITE_ONLINE ? <p class="k-meta">{WHO_SEES[narrow]}, for 24 hours.</p> : null}
        </div>
      ) : null}
    </div>
  )
}
export const openAddStory = (what?: Attach): Promise<void> => openSheet({ title: 'Add to your story', tall: what ? undefined : 0.85, kind: 'dialog' }, (close) => <Body what={what} close={close} />)
