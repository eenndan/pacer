// A day (SRV-46; docs/BACKEND-PLAN.md): everybody's laps of one track on one date. Who was there, the best of each, the quickest four in a film, corner by corner who
// has it and what one could learn from whom, what was said; once it is over, the picture of it first.
import { onward } from '../boards/onward'
import { useMemo, useState } from 'preact/hooks'
import { asMe } from '../community/asMe'
import { DAYS, day, dayTalk, joinDay, makeDay, sayInDay, unsayInDay as unsay } from '../community/api/days'
import { ago } from '../community/feed/Head'
import { Shot } from '../community/Shot'
import { DAY_WORDS_MAX, type DayPage as Day } from '../community/types'
import { useLive } from '../community/use'
import { linesOf } from '../compare/apart'
import { isLevel, placeLevel } from '../compare/level'
import { MAX_LAPS } from '../compare/types'
import '../boards/board.css'
import '../boards/cards.css'
import { Corners, useCorners } from '../days/Corners'
import '../days/days.css'
import { called, dayText, names } from '../days/when'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { api } from '../social/api'
import type { LapPost, User } from '../social/contracts'
import { Dots } from '../social/Dots'
import { going, useDraft } from '../social/draft'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { shareALap } from '../social/shareALap'
import { Failed, Heading, Later, failed, plural, useAsync } from '../social/ui'
import type { PageProps } from './index'

const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }
/** Gone, and said: nobody who does not see the list knew it (SRV-105). */
const unsayInDay = async (word: string): Promise<void> => { await unsay(word); toast('Taken back') }

export default function DayPage({ args: [id = ''], q }: PageProps) {
  const key = new URLSearchParams(q).get('k') ?? undefined, d = useLive(() => day(id, key), [id, key], DAYS)
  if (d.error) return <Empty icon="flag-checkered" title={d.error.replace(/\.$/, '')} action={{ label: 'All days', href: to.days() }} />
  return d.data ? <One d={d.data} link={key} set={d.set} /> : <div class="bd" aria-busy="true" aria-label="Loading the day"><Skeleton h={200} radius={18} /><Skeleton h={420} radius={18} /></div>
}

const groupOf = (p: LapPost): string => `${p.vehicleClass}|${p.conditions}`
function One({ d, link, set }: { d: Day; link?: string; set: (d: Day) => void }) {
  const who = useAsync(() => api.me(), []), me = who.data?.id ?? '', [chosen, choose] = useState<string | null>(null), [all, every] = useState(false)
  const groups = useMemo(() => { const g = new Map<string, LapPost[]>(); for (const p of d.bests) g.set(groupOf(p), [...(g.get(groupOf(p)) ?? []), p]); return [...g].sort(([a, x], [b, y]) => Number(y.some((p) => p.mine)) - Number(x.some((p) => p.mine)) || y.length - x.length || (a < b ? -1 : 1)) }, [d.bests])
  const at = groups.find(([k]) => k === chosen) ?? groups[0], laps = at?.[1] ?? [], corners = useCorners(laps, me, all)
  const go = (e: MouseEvent, act: () => Promise<unknown>) => void asMe(e.currentTarget as HTMLElement, () => act().catch(oops))
  const share = () => void Promise.all([import('../duels/PictureSheet'), import('../days/recap')]).then(([p, r]) => {
    const own = laps.find((x) => x.mine && x.visibility === 'public')
    return p.openPicture({ name: 'day', label: `${d.track.name}, ${dayText(d.date)}`, paint: (c, h) => r.paintDay(c, h, d, laps, corners.t), ...(own ? { story: { kind: 'lap' as const, postId: own.id }, words: `Our day at ${d.track.name}` } : {}) })
  }).catch(oops)
  const make = (e: MouseEvent) => go(e, async () => { const now = await makeDay(d.track.id, d.from, d.to); location.replace(to.day(now.id)) })
  const ask = () => void import('../days/Sheets').then((m) => m.openAsk(d, set)).catch(oops)
  const pick = () => void import('../days/Sheets').then((m) => m.openLaps(d, set)).catch(oops)
  const join = (e: MouseEvent, yes: boolean) => go(e, async () => { const now = await joinDay(d.id, yes, link); if (now) { set(now); if (link) history.replaceState(history.state, '', to.day(d.id)) } else location.hash = to.days() })
  const isIn = d.me === 'in', /** In it without a lap of theirs: what comes first is theirs. */ bare = isIn && !d.own.some((l) => l.within), art = laps[0]?.trace ?? d.bests[0]?.trace, out = d.made && !isIn && !d.sample
  /** The page's own button stands first. */
  const alone = d.drivers < 2 && !bare, missing = isIn && d.state === 'over' ? <button type="button" class={`k-btn ${d.drivers > 1 || bare ? '' : 'primary'}`} onClick={ask}><Icon name="users" size={18} />Somebody missing?</button> : null
  return (
    <div class="bd dy">
      <header class="dy-top" data-theme="dark">
        {art ? <TrackArt line={art} foot={0.1} bare /> : null}
        <div>
          <p class="k-meta">{dayText(d.date)}{d.sample ? <Chip>Sample</Chip> : null}{d.state === 'over' && d.made ? <Chip>Over</Chip> : null}</p>
          <Heading title={d.track.name} />
          <p class="dy-who"><span class="bd-faces">{d.people.slice(0, 6).map((u) => <Avatar key={u.id} user={u} size={36} />)}</span><span>{d.drivers === 1 && isIn ? 'Only you so far' : d.people.length ? `${names([...d.people].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((u) => called(u, me)))}${d.more ? ' and others' : ''}` : ''}</span></p>
        </div>
      </header>
      {out ? <Invited d={d} me={who.data} join={join} /> : (
        <div class="bd-acts">
          {!d.made ? <button type="button" class="k-btn primary" onClick={make}><Icon name="plus" size={18} />Save this day</button> : null}
          {bare ? <button type="button" class="k-btn primary" onClick={d.own.length ? pick : shareALap}><Icon name="plus" size={18} />{d.own.length ? 'Put your lap in' : 'Add your lap'}</button> : null}
          {isIn && d.state === 'open' ? <button type="button" class={`k-btn ${bare ? '' : 'primary'}`} onClick={ask}><Icon name="users" size={18} />Who was there too?</button> : null}
          {alone ? missing : null}
          {laps.length ? <button type="button" class={`k-btn ${d.state === 'over' && d.made && !bare && d.drivers > 1 ? 'primary' : ''}`} onClick={share}><Icon name="images" size={18} />{d.state === 'over' ? 'The day in a picture' : 'Picture'}</button> : null}
          {alone ? null : missing}
          {isIn && d.own.length && !bare ? <button type="button" class="k-btn" onClick={pick}><Icon name="rows" size={18} />My laps</button> : null}
          {d.sample ? <a class="k-btn" href={to.days()}>All days</a> : null}
        </div>
      )}
      {!d.made ? <p class="k-meta">{d.drivers > 1 ? 'Found by laps you can see. Nobody was told, and only you see this page.' : 'Only you see this page. Save this day, and ask who was there too.'}</p> : null}
      {d.waiting.length ? <p class="k-meta">Asked, no answer yet: {names(d.waiting.map((u) => u.name))}.</p> : null}
      {groups.length > 1 ? <div class="k-chips" role="group" aria-label="Class and weather">{groups.map(([k, g]) => <Chip key={k} on={k === at?.[0]} onClick={() => choose(k)}>{g[0]!.vehicleClass}{g[0]!.conditions === 'Dry' ? '' : `, ${g[0]!.conditions.toLowerCase()}`} {g.length}</Chip>)}</div> : null}
      {laps.length ? (
        <div class="dy-two">
          <div class="dy-side"><Bests d={d} laps={laps} me={me} />{laps.length < 2 && isIn ? <p class="dy-alone"><b>One lap makes no day.</b> {bare ? 'Add yours, and they stand side by side, corner by corner.' : 'Ask who was there: their laps come beside yours, corner by corner.'}</p> : null}{isIn || d.sample ? <Talk key={d.id} d={d} /> : null}</div>
          <div class="dy-main">
            {laps.length > 1 ? <Four key={laps.slice(0, MAX_LAPS).map((p) => p.id).join(' ')} laps={laps.slice(0, MAX_LAPS)} /> : null}
            {laps.length > 1 ? <Corners laps={laps} me={me} t={corners.t} error={corners.error} all={all} more={() => every(true)} /> : null}
          </div>
        </div>
      ) : <><Empty icon="flag-checkered" title={out ? 'You will see their laps once you are in' : 'No lap of this day yet'} line={out ? 'Those that they share with you.' : 'What was in it was taken back, or is not shared with you.'} action={isIn && !bare ? { label: 'Post a lap', onClick: shareALap } : undefined} />{isIn ? <Talk key={d.id} d={d} /> : null}</>}
      {isIn ? <Leave d={d} /> : null}
    </div>
  )
}

/** All that whoever is asked needs in one screen, without an account too: who asks, what comes of a yes, and who learns of it. */
function Invited({ d, me, join }: { d: Day; me: User | null; join: (e: MouseEvent, yes: boolean) => void }) {
  return (
    <section class="dy-ask-me" aria-label="Were you there too?">
      <header>{d.by ? <Avatar user={d.by} size={48} /> : null}<h2>{d.me === 'left' ? 'Back to this day?' : d.by ? `${d.by.name} asks: were you there too?` : 'Were you there too?'}</h2></header>
      <div><p>Say yes and add your lap: it stands beside theirs, corner by corner.</p><p class="k-meta">Those in it see that you were there. Who sees your laps, you choose.{me ? '' : ' Your name and e-mail are enough, no password.'}</p>
        <div class="bd-acts"><button type="button" class="k-btn primary big" onClick={(e) => join(e, true)}>I was there</button>{d.me === 'asked' ? <button type="button" class="k-btn big" onClick={(e) => join(e, false)}>No</button> : null}</div></div>
    </section>
  )
}
function Leave({ d }: { d: Day }) {
  const [sure, set] = useState(false)
  const go = () => { if (!sure) return set(true); joinDay(d.id, false).then(() => { location.hash = to.days(); toast(d.drivers > 1 ? 'You left the day' : 'Day taken away') }, oops) }
  return <p class="dy-leave"><button type="button" class="k-btn small quiet" onClick={go} onBlur={() => set(false)}>{sure ? (d.drivers > 1 ? 'Leave, with your laps and words?' : 'Take it away for good?') : d.drivers > 1 ? 'Leave this day' : 'Take this day away'}</button></p>
}

function Bests({ d, laps, me }: { d: Day; laps: LapPost[]; me: string }) {
  const [all, more] = useState(false), first = laps[0]!, level = (p: LapPost) => isLevel(p.lapTimeS - first.lapTimeS, placeLevel(p, first, linesOf(p, first))), absent = d.people.filter((u) => u.id !== me && !d.bests.some((p) => p.author.id === u.id))
  // The reader's own is in sight, however far down it stands.
  const shown = all ? laps : laps.filter((p, i) => i < 8 || p.author.id === me), even = laps.length > 1 && level(laps[1]!)
  return (
    <section aria-labelledby="dy-bests">
      <h2 id="dy-bests">Everybody's best</h2>
      <ol class="dy-bests">
        {shown.map((p) => { const i = laps.indexOf(p), same = even && level(p); return (
          <li key={p.id} class={p.author.id === me ? 'me' : undefined}><a href={to.lap(p.id)}>
            <span class="bd-pos">{same ? '=' : i + 1}</span><Avatar user={p.author} size={40} />
            <span class="dy-n"><b>{called(p.author, me)}</b><span class="k-meta">{[p.media ? 'Film' : null, p.mine && p.visibility !== 'public' ? (p.visibility === 'private' ? 'Only you see it' : 'Your followers see it') : null].filter(Boolean).join(' · ')}</span></span>
            <span class="dy-t"><LapTime s={p.lapTimeS} size="m" /><span class="k-meta tnum">{i ? `+${(p.lapTimeS - first.lapTimeS).toFixed(3)}${same ? ', level' : ''}` : even ? 'Level' : laps.length > 1 ? 'Quickest' : ''}</span></span>
          </a></li>
        ) })}
      </ol>
      {laps.length > shown.length ? <button type="button" class="k-btn small" onClick={(e) => onward(e, () => more(true))}>Show all {laps.length}</button> : null}
      {absent.length && d.me === 'in' ? <p class="k-meta">{names(absent.map((u) => called(u, me)))} {absent.length === 1 ? 'was' : 'were'} there too: no lap in it that you can see.</p> : null}
    </section>
  )
}

const film = () => import('../days/Film')
function Four({ laps }: { laps: LapPost[] }) {
  const [on, play] = useState(false), films = laps.filter((p) => p.media && p.media.state !== 'failed').length, what = laps.length === 2 ? 'Both laps' : `The quickest ${laps.length === 3 ? 'three' : 'four'}`
  return (
    <section aria-labelledby="dy-film">
      <div class="bd-top"><h2 id="dy-film">{what} together</h2><a class="k-btn small" href={to.compare(...laps.map((p) => p.id))}><Icon name="square-split-horizontal" size={18} />Compare</a></div>
      {on ? <Later load={film} with={{ laps }} /> : (
        <button type="button" class={`dy-four n${laps.length}`} data-theme="dark" onClick={() => play(true)} aria-label={`Play ${what.toLowerCase()} together`}>
          {laps.map((p) => <span key={p.id}><Shot post={p} ratio="16:9" /><b>{p.author.name}</b><LapTime s={p.lapTimeS} size="m" /></span>)}
          <i><Icon name="play" size={32} fill /></i>
        </button>
      )}
      {films < laps.length ? <p class="k-meta">{films ? `${plural(films, 'lap')} of ${laps.length} ${films === 1 ? 'has' : 'have'} a film; the others drive on the map.` : 'None of them has a film: they drive on the map.'}</p> : null}
    </section>
  )
}

function Talk({ d }: { d: Day }) {
  const said = useLive(() => dayTalk(d.id), [d.id], DAYS), [told, tell] = useState(''), [text, type, sent] = useDraft(`day ${d.id}`), [busy, wait] = useState(false), [key] = useState(() => requestKey(`day ${d.id}`))
  const send = async (e: SubmitEvent) => {
    e.preventDefault()
    if (!text.trim() || busy) return
    // Its button goes with the words. After it the first thing to stop at was "Take this day away". By a key alone: a finger's would bring up the keyboard.
    const form = e.currentTarget as HTMLFormElement
    wait(true)
    tell('')
    try { await going(`day ${d.id}`, sayInDay(d.id, text, key.of([d.id, text]))); key.forget(); sent(text); tell('Sent'); if (form.querySelector('button')?.matches(':focus-visible')) form.querySelector('input')!.focus() } catch (err) { oops(err) }
    wait(false)
  }
  if (d.sample && !said.data?.length) return null
  return (
    <section class="dy-talk" aria-labelledby="dy-talk">
      <h2 id="dy-talk">What was said</h2>
      {said.data?.length ? <ul>{said.data.map((w) => <li key={w.id}><Avatar user={w.author} size={32} /><div><p class="k-meta"><b>{w.mine ? 'You' : w.author.name}</b> {ago(w.at)}</p><p>{w.text}</p></div>{w.mine ? <button type="button" class="k-icon-btn" aria-label="Take this back" title="Take this back" onClick={() => void unsayInDay(w.id).catch(oops)}><Icon name="trash" size={18} /></button> : <Dots user={w.author} thing={{ kind: 'day-word', id: w.id }} />}</li>)}</ul> : said.error ? <Failed line={said.error} retry={said.retry} /> : said.data ? <p class="k-meta">Nothing yet.</p> : <Skeleton h={48} />}
      <p class="soc-sr" role="status">{told}</p>
      {d.me === 'in' ? <form onSubmit={(e) => void send(e)}><input aria-label="Say something" placeholder="Say something" maxLength={DAY_WORDS_MAX} value={text} onInput={(e) => type(e.currentTarget.value)} />{text.trim() ? <button type="submit" class="k-icon-btn" aria-label="Send" aria-disabled={busy || undefined}><Icon name="paper-plane-tilt" fill /></button> : null}</form> : null}
    </section>
  )
}
