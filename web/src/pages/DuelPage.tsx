// One duel (WEB-221): the two of them, who leads and for how long still, corner by corner, both laps racing, the talk; at the end who won and why.
import { hundredths } from '../app/format'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { openSend } from '../community/send'
import { answerDuel, dropDuel, duel, duelLaps, duels, duelTalk, recordOf, sayInDuel, unsayInDuel } from '../community/api/duels'
import type { Duel } from '../community/types'
import { useLive } from '../community/use'
import { GoesBy } from '../compare/GoesBy'
import { restOn } from '../compare/spread'
import { Arena } from '../duels/Arena'
import { burst } from '../duels/burst'
import { CornerStrip } from '../duels/CornerStrip'
import { openDuelForm } from '../duels/DuelForm'
import { cutsOf, deciderOf, endOf, type Cut, type Face, faceOff, wayOf } from '../duels/faceOff'
import { SIDES } from '../duels/ink'
import { paintDuel } from '../duels/picture'
import { openPicture } from '../duels/PictureSheet'
import { RaceMap } from '../duels/RaceMap'
import { lapLevel } from '../compare/level'
import { LEVEL_S } from '../compare/types'
import { ago, FORMATS, headline, leadOf, leftOf, nameIn, otherOf, scored, span } from '../duels/words'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Empty, Skeleton } from '../kit/controls'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import { Dots } from '../social/Dots'
import { NotHere } from '../social/NotHere'
import { going, useDraft } from '../social/draft'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { shareALap } from '../social/shareALap'
import { lineOf } from '../social/ui'
import type { PageProps } from './index'
import '../duels/duels.css'

/** Now, moving: each second in the last hour, else twice a minute. */
function useNow(until: number): number {
  const [now, set] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => set(Date.now()), until - Date.now() < 36e5 ? 1000 : 30_000); return () => clearInterval(t) }, [until])
  return now
}
interface Got { face: Face; cuts: Cut[]; laps: [LapPost, LapPost] }

function Talk({ d }: { d: Duel }) {
  const said = useLive(() => duelTalk(d.id), [d.id, d.state], ['duel-talk', 'duels']), [told, tell] = useState(''), [text, type, sent] = useDraft(`duel ${d.id}`), [busy, set] = useState(false), [key] = useState(() => requestKey(`duel ${d.id}`))
  const send = async (e: SubmitEvent) => {
    e.preventDefault()
    if (!text.trim() || busy) return
    const form = e.currentTarget as HTMLFormElement
    set(true)
    tell('')
    try { await going(`duel ${d.id}`, sayInDuel(d.id, text, key.of([d.id, text]))); key.forget(); sent(text); tell('Sent'); if (form.querySelector('button')?.matches(':focus-visible')) form.querySelector('input')!.focus() } catch (err) { toast(lineOf(err), { bad: true }) }
    set(false)
  }
  return (
    <section class="du-talk" aria-label="Talk">
      <h2 class="du-h">Talk</h2>
      {said.data?.length ? <ul>{said.data.map((w) => <li key={w.id}><Avatar user={w.author} size={32} /><div><p class="k-meta"><b>{w.mine ? 'You' : w.author.name}</b> {ago(w.at)}</p><p class="k-body">{w.text}</p></div>{w.mine ? <button type="button" class="k-icon-btn" aria-label="Take this back" title="Take this back" onClick={() => void unsayInDuel(w.id).then(() => toast('Taken back'), (err: unknown) => toast(lineOf(err), { bad: true }))}><Icon name="trash" size={18} /></button> : <Dots user={w.author} thing={{ kind: 'duel-word', id: w.id }} />}</li>)}</ul> : said.data ? <p class="k-meta">Nothing said yet.</p> : <Skeleton h={48} />}
      <p class="soc-sr" role="status">{told}</p>
      {d.me ? <form class="du-say" onSubmit={(e) => void send(e)}><input aria-label="Say something" placeholder="Say something" maxLength={500} value={text} onInput={(e) => type(e.currentTarget.value)} />{text.trim() ? <button type="submit" class="k-icon-btn" aria-label="Send" aria-disabled={busy || undefined}><Icon name="paper-plane-tilt" fill /></button> : null}</form> : null}
    </section>
  )
}

export default function DuelPage({ args: [id = ''] }: PageProps) {
  // A lap of the other's that comes or goes is told as Activity, and turns who leads.
  const page = useLive(() => duel(id), [id], ['duels', 'activity']), d = page.data, now = useNow(d?.endsAt ?? 0)
  const past = useLive(() => duels(), [id], ['duels'])
  const left = d ? leftOf(d) : 'from', right = otherOf(left), a = d?.[left].lap?.id, b = d?.[right].lap?.id
  const [got, set] = useState<Got | null>(null), [lost, lose] = useState(false), [part, pick] = useState<number | null>(null), [busy, setBusy] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    set(null)
    lose(false)
    pick(null)
    if (!d || !a || !b) return
    let live = true
    void (async () => {
      const laps = await duelLaps(d), [x, y] = left === 'from' ? laps : [laps[1], laps[0]]
      if (!x || !y) { if (live) lose(true); return }
      const face = await faceOff(x.id, y.id, d.track.id, d.id)
      if (live) set({ face, cuts: cutsOf(face.answer), laps: [x, y] })
    })().catch((e) => { console.error(e); if (live) lose(true) })
    return () => void (live = false)
  }, [a, b])
  // The moment it is over is told once in a visit.
  useEffect(() => {
    if (d?.state !== 'finished' || !d.winner || d.winner === 'level' || !card.current) return
    const key = `pacer.duel.${d.id}`
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1') } catch { /* told again then */ }
    const w = d.winner === left ? 0 : 1
    return burst(card.current, [SIDES[w], '#ffb21e', '#f5f5f7'])
  }, [d?.state, d?.winner])
  // Out of time while it is looked at: the result.
  useEffect(() => { if (d?.state === 'running' && now >= d.endsAt) page.retry() }, [now, d?.endsAt])
  const names = useMemo(() => (d ? [nameIn(d, left), nameIn(d, right)] as const : ['', ''] as const), [d?.me, d?.from.user.name, d?.to.user.name])
  if (page.error) return <NotHere title="This duel isn't here any more" label="All duels" href={to.duels()} />
  if (!d) return <div class="du-page" aria-busy="true"><Skeleton h={420} radius={18} /></div>
  const done = d.state === 'finished', lead = leadOf(d), cut = got && part !== null ? got.cuts.find((c) => c.part === part) ?? null : null
  const act = async (f: () => Promise<unknown>, said?: string) => { setBusy(true); try { await f(); if (said) toast(said) } catch (e) { toast(lineOf(e), { bad: true }) } setBusy(false) }
  const won = lead?.who ? (lead.who === left ? 0 : 1) : null, best = got && won !== null ? deciderOf(got.cuts, won) : null
  /** "You: quicker in 0" stood under "You won by 0.140 s", and nothing said how. */
  const between = !best && won !== null && got && d.format === 'best' && 1000 * lead!.by - (won ? -1 : 1) * got.cuts.reduce((s, c) => s + c.ms, 0) >= 1000 * lead!.by && got.cuts.some((c) => c.by !== null)
  const way = !best && got && d.format === 'best' && won !== null ? wayOf(got.face.answer, won) : null
  /** Of laps that are gone, not read yet, or several to a side it says nothing of where. */
  const how = best ? `Biggest gain in C${best.corner}: ${hundredths(best.ms)} s` : d.winner === 'level' ? (lead?.by ? 'Too close for GPS to be sure' : 'To the thousandth') : way ? `Most of it: ${way}` : between ? 'Won between the corners' : got && won !== null && d.format === 'best' ? restOn(got.face.answer, 1 - won, won) : ''
  const rival = d.me ? d[otherOf(d.me)].user : null, vs = rival && past.data ? recordOf(past.data).find((r) => r.user.id === rival.id) : undefined
  /** How far ahead is ahead, where a lead is there to be won. */
  const asks = lead && !lead.who && d.format === 'best' ? d.levelS ?? LEVEL_S : 0
  const winLap = lead?.who ? d[lead.who].lap : null, loseLap = lead?.who ? d[otherOf(lead.who)].lap : null
  const share = () => openPicture({ name: 'duel', label: headline(d), story: { kind: 'duel', id: d.id }, words: headline({ ...d, me: undefined }), paint: (c, h) => paintDuel(c, h, d, got?.laps ?? [null, null], got?.cuts ?? []) })
  const rematch = () => openDuelForm(rival ? { handle: rival.handle, trackId: d.track.id, vehicleClass: d.vehicleClass, format: d.format, days: d.days } : { trackId: d.track.id, vehicleClass: d.vehicleClass })
  const compare = a && b && !lost ? <a class={`k-btn ${done || d.state === 'asked' ? '' : 'primary'}`} href={`${to.compare(a, b)}?of=${d.id}`}><Icon name="square-split-horizontal" size={20} />Compare the laps</a> : null
  return (
    <article class="du-page">
      <header class="k-top du-top">
        <a class="k-icon-btn" href={to.duels()} aria-label="All duels"><Icon name="arrow-left" /></a>
        <div><h1 class="k-title" tabIndex={-1}><a href={to.track(d.track.id)}>{d.track.name}</a></h1><p class="k-meta">{d.vehicleClass}{d.conditions ? ` · ${d.conditions}` : ''} · {FORMATS[d.format].title}</p></div>
        {d.sample ? <span class="k-chip tag">Sample</span> : null}
        <button type="button" class="k-icon-btn" aria-label="Send" onClick={(e) => void openSend({ kind: 'duel', id: d.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
      </header>
      <div class={`du-stage ${done ? 'over' : ''}`} ref={card}>
        <Arena duel={d} />
        <div class="du-lead" data-theme="dark">
          <strong class={won === null ? '' : `s${won}`}>{done && won !== null ? <Icon name="crown" size={24} fill /> : null}{headline(d)}</strong>
          {done ? <span class="k-meta">{how ? `${how} · ` : ''}{ago(d.endsAt, now)}</span>
            : d.state === 'running' ? <span class="du-clock"><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, (d.endsAt - now) / (d.endsAt - d.startsAt!)))})` }} /><span class="k-meta tnum"><Icon name="clock" size={16} />{span(d.endsAt - now)} left{asks ? <> · GPS can’t tell under {(Math.ceil(100 * asks - 1e-6) / 100).toFixed(2)}&nbsp;s</> : null}</span></span>
              : d.state === 'asked' ? <span class="k-meta">{d.days} days from the moment {d.me === 'to' ? 'you accept' : 'it is accepted'}</span> : null}
        </div>
      </div>
      <div class="du-acts">
        {d.state === 'running' ? compare : null}
        {d.state === 'asked' && d.me === 'to' ? <><button type="button" class="k-btn primary big" disabled={busy} onClick={() => void act(() => answerDuel(d.id, true), "It's on")}>Accept</button><button type="button" class="k-btn big" disabled={busy} onClick={() => void act(() => answerDuel(d.id, false), 'Declined')}>Decline</button><button type="button" class="k-btn big" disabled={busy} onClick={() => void openDuelForm({ handle: d.from.user.handle, trackId: d.track.id, vehicleClass: d.vehicleClass, format: d.format, days: d.days, instead: d.id })}>Suggest other terms</button></>
          : d.state === 'asked' && d.me === 'from' ? <><button type="button" class="k-btn" disabled={busy} onClick={() => void act(async () => { await dropDuel(d.id); location.hash = to.duels() }, 'Taken back')}>Take it back</button>{import.meta.env.VITE_ONLINE ? <p class="k-meta du-went">It stands in your messages with {d.to.user.name}. Once they accept, you read it in your Activity.</p> : null}</>
            : done ? <><button type="button" class="k-btn primary" onClick={() => void share()}><Icon name="share-network" size={20} />Share result</button><button type="button" class="k-btn" onClick={() => void rematch()}><Icon name="arrow-counter-clockwise" size={20} />{rival ? 'Rematch' : 'Start your own'}</button></>
              : d.state === 'running' && d.me ? <button type="button" class={`k-btn ${a && b ? '' : 'primary'}`} onClick={shareALap}><Icon name="plus" size={20} />Add my lap</button> : null}
        {d.state === 'running' ? null : compare}
        {done && a && b && !lost ? <button type="button" class="k-btn" onClick={(e) => { const from = e.currentTarget; void import('../cards/DuoClip').then((m) => m.duoOfIds(from, b, a)).catch((x) => toast(lineOf(x), { bad: true })) }}><Icon name="film-slate" size={20} />Save a clip</button> : null}
        {done && winLap && loseLap && !lost && lead?.who !== d.me ? <a class="k-btn" href={to.learn(winLap.id, loseLap.id)}><Icon name="lightning" size={20} />Learn from the winner</a> : null}
      </div>
      <div class="du-body">
        <div class="du-main">
          {lost ? <p class="du-gone k-meta">One of the laps is gone. The result stays.</p> : got ? (
            <>
              <CornerStrip cuts={got.cuts} names={names} on={part} pick={pick} lead={d.format === 'best' ? won : null} way={way} />
              <GoesBy laps={got.face.answer.laps} />
              <RaceMap face={got.face} users={[d[left].user, d[right].user]} names={names} part={part} window={cut ? [Math.max(0, cut.from - 0.01), Math.min(1, cut.to + 0.015)] : null} end={cut ? endOf(cut) : { s: got.laps[0].lapTimeS - got.laps[1].lapTimeS, level: d.format === 'best' && lead ? (lead.who ? 0.0005 : Infinity) : lapLevel(...got.laps) }} auto />
              {cut ? <p class="du-cut"><b>C{cut.corner}</b> {cut.by === null ? 'Too close for GPS to tell' : <><span class={`s${cut.by}`}>{names[cut.by]}</span> <span class="tnum">{hundredths(cut.ms)} s</span> quicker</>}<button type="button" class="k-btn small" onClick={() => pick(null)}>Whole lap</button></p> : null}
            </>
          ) : a && b ? <><Skeleton h={150} radius={18} /><Skeleton h={320} radius={18} /></> : d.state === 'running' || d.state === 'asked' ? <Empty title={d.me && !d[d.me].lap ? 'Your lap goes here' : 'Waiting for two laps'} line="Public laps count." icon="flag-checkered" /> : null}
        </div>
        <aside>
          {vs ? <p class="du-against"><Avatar user={vs.user} size={36} /><span>Your duels with {vs.user.name}</span><b class="tnum">{scored(vs)}</b></p> : null}
          {d.startsAt !== undefined ? <Talk d={d} /> : null}
        </aside>
      </div>
    </article>
  )
}
