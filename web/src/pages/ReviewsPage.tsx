// Requests for a review (WEB-220): those open to answer, those asked of me, and mine. `?ask=<lap>&vs=<lap>` opens the form.
import { lapLevel } from '../compare/level'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Apart, LapTime } from '../kit/marks'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { Duo, Shot } from '../community/Shot'
import { asMe } from '../community/asMe'
import { REVIEWS, reviews } from '../community/api/reviews'
import { whoReads } from '../community/reader'
import type { ReviewBox, ReviewRequest } from '../community/types'
import { useLive } from '../community/use'
import { to } from '../social/routes'
import { Heading } from '../social/ui'
import { ago, full } from '../messages/when'
import { openAsk } from '../reviews/AskSheet'
import { drafted } from '../reviews/drafts'
import '../messages/messages.css'
import '../reviews/reviews.css'
import type { PageProps } from './index'

async function all(box: ReviewBox): Promise<ReviewRequest[]> {
  const out: ReviewRequest[] = []
  for (let c: string | null = null, n = 0; n < 4; n++) { const p: Awaited<ReturnType<typeof reviews>> = await reviews(box, c); out.push(...p.items); if (!(c = p.next)) break }
  return out
}
interface Boxes { open: ReviewRequest[]; asked: ReviewRequest[]; mine: ReviewRequest[]; me: string; drafts: Set<string> }
export default function ReviewsPage({ q }: PageProps) {
  const [chosen, go] = useState<ReviewBox | null>(null), [track, setTrack] = useState<string | null>(null), [cls, setCls] = useState<string | null>(null), top = useRef<HTMLButtonElement>(null)
  const live = useLive(async (): Promise<Boxes> => { const [open, asked, mine, r, drafts] = await Promise.all([all('open'), all('asked'), all('mine'), whoReads(), drafted()]); return { open, asked, mine, me: r.id, drafts } }, [], REVIEWS), d = live.data
  // It opens where something is: "Nobody is asking just now" stood over two reviews of one's own (SRV-97.11).
  const box: ReviewBox = chosen ?? (!d || d.open.length ? 'open' : d.asked.length ? 'asked' : d.mine.length ? 'mine' : 'open')
  // And stays there, whoever asks meanwhile.
  useEffect(() => { if (d && !chosen) go(box) }, [d])
  const ask = (o: Parameters<typeof openAsk>[0] = {}) => void asMe(top.current, () => openAsk(o))
  useEffect(() => {
    const p = new URLSearchParams(q), lap = p.get('ask')
    if (!lap) return
    history.replaceState(null, '', to.reviews())   // Back does not open it once more
    ask({ lap, vs: p.get('vs') ?? undefined, to: p.get('of') ?? undefined, ...(p.get('at') ? { own: p.get('on') === 'own', at: { atM: Number(p.get('at')), ...(p.get('to') ? { toM: Number(p.get('to')) } : {}) } } : {}) })
  }, [q])
  const list = d?.[box] ?? [], tracks = [...new Map(list.map((x) => [x.lap.track.id, x.lap.track.name]))], classes = [...new Set(list.map((x) => x.lap.vehicleClass))], shown = list.filter((x) => (!track || x.lap.track.id === track) && (!cls || x.lap.vehicleClass === cls)).sort((a, b) => Number(!!a.sample) - Number(!!b.sample))   // real ones first (WEB-308)
  const mineTo = d?.asked.filter((x) => !x.reviews.some((v) => v.by.id === d.me)).length ?? 0
  return (
    <div class="k-page rvs">
      <header class="k-top"><Heading title="Reviews" class="k-title" /><button ref={top} type="button" class="k-btn" onClick={() => ask()}><Icon name="plus" size={20} />Ask for a review</button></header>
      <Segmented class="rvs-seg" label="Which requests" look="tabs" value={box} onChange={(b) => { go(b); setTrack(null); setCls(null) }} options={[{ value: 'open', label: 'Open' }, { value: 'asked', label: mineTo ? `Asked of me ${mineTo}` : 'Asked of me' }, { value: 'mine', label: 'Mine' }]} />
      {tracks.length > 1 || classes.length > 1 ? <div class="k-chips rvs-filter">
        {tracks.length > 1 ? tracks.map(([id, name]) => <Chip key={id} on={track === id} onClick={() => setTrack(track === id ? null : id)}>{name}</Chip>) : null}
        {classes.length > 1 ? classes.map((c) => <Chip key={c} on={cls === c} onClick={() => setCls(cls === c ? null : c)}>{c}</Chip>) : null}
      </div> : null}
      {live.error ? <Empty title={live.error} icon="warning-circle" action={{ label: 'Try again', onClick: live.retry }} /> : null}
      <div class="rvs-grid">
        {!d && !live.error ? [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} ratio="4 / 5" radius={18} />) : null}
        {shown.map((x) => <Tile key={x.id} q={x} me={d!.me} draft={d!.drafts.has(x.id)} />)}
      </div>
      {d && !shown.length ? <Empty icon="chat-circle-dots" title={{ open: 'Nobody is asking just now', asked: 'Nobody has asked you yet', mine: 'You have not asked yet' }[box]} action={box === 'mine' ? undefined : { label: box === 'asked' ? 'See the open ones' : 'Ask for a review', onClick: () => (box === 'asked' ? go('open') : ask()) }} /> : null}
    </div>
  )
}
function Tile(props: { q: ReviewRequest; me: string; draft: boolean }) {
  const { q, me } = props, own = q.reviews.some((v) => v.by.id === me), state = props.draft && !own ? 'Draft' : own ? 'You reviewed it' : q.state === 'closed' ? 'Closed' : q.reviews.length ? `${q.reviews.length} ${q.reviews.length === 1 ? 'review' : 'reviews'}` : null
  return (
    <a class="rt" href={to.review(q.id)}>
      <span class="rt-art" data-theme="dark">{q.vs ? <Duo a={q.lap} b={q.vs} /> : <Shot post={q.lap} />}
        {state ? <span class={`rt-state ${q.reviews.length ? 'has' : ''}`}>{q.reviews.length ? <Icon name="check" size={14} /> : null}{state}</span> : null}
        <span class="rt-over"><b>{q.ask || (q.mine ? 'Reviewed, though you had not asked' : 'Your review, not asked for')}</b><span class="rt-times"><LapTime s={q.lap.lapTimeS} size="m" />{q.vs ? <Apart s={q.lap.lapTimeS - q.vs.lapTimeS} size="s" level={lapLevel(q.lap, q.vs)} /> : null}{q.corners.map((n) => <span key={n} class="rt-c">C{n}</span>)}</span></span>
      </span>
      <span class="rt-by"><Avatar user={q.lap.author} size={36} /><span><b>{q.mine ? 'You' : q.lap.author.name}</b><span class="k-meta">{q.lap.track.name} · {q.lap.vehicleClass} · <time title={full(q.at)}>{ago(q.at)}</time></span></span>{q.sample ? <span class="k-chip tag">Sample</span> : null}</span>
    </a>
  )
}
