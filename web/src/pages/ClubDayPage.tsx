// A club's telemetry day (WEB-256; community.md §4.12): everybody's best lap of it laid over each other, and corner by corner who is quickest. The
// map and the charts are the Compare studio's own, of the up to four that are picked, and lead straight into it.
import { linesOf } from '../compare/apart'
import { isLevel, placeLevel } from '../compare/level'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { useLive } from '../community/use'
import { Charts, QuickMap } from '../compare/parts'
import { Studio, useStudio } from '../compare/store'
import { fromPost, outlineFor, telemetryFor } from '../compare/storeLaps'
import { MAX_LAPS } from '../compare/types'
import '../compare/Compare.css'
import '../boards/board.css'
import '../boards/kings.css'
import { CLUBS, come, dayPage, dropDay, type DayPage } from '../clubs/data'
import { keyOf } from '../clubs/rules'
import { EVER, called, daysText, isEver, listed, secs } from '../clubs/words'
import '../clubs/clubs.css'
import { kingsOf } from '../friends/kings'
import { Avatar } from '../kit/Avatar'
import { Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { shareALap } from '../social/shareALap'
import { Heading, failed, plural } from '../social/ui'
import type { PageProps } from './index'

export default function ClubDayPage({ args }: PageProps) {
  const [club, key] = args as [string, string], d = useLive(() => dayPage(club, key), [club, key], CLUBS)
  if (d.error) return <Empty icon="flag-checkered" title={d.error.replace(/\.$/, '')} action={{ label: 'All clubs', href: '#/clubs' }} />
  return d.data ? <Day d={d.data} /> : <div class="bd" aria-busy="true" aria-label="Loading the day"><Skeleton h={56} /><Skeleton h={420} radius={18} /></div>
}

function Day({ d }: { d: DayPage }) {
  const { h, day, laps, times } = d, me = h.r.id, ever = isEver(day), back = to.club(h.club.id)
  const whole = keyOf({ ...day, ...EVER })
  const remove = () => void dropDay(day.id!).then(() => { location.hash = back; toast('Day taken away') }, (e) => toast(failed(e), { bad: true }))
  return (
    <div class="bd">
      <header class="k-top cd-head">
        <a class="k-icon-btn" href={back} aria-label={`Back to ${h.club.name}`}><Icon name="arrow-left" /></a>
        <div><Heading title={day.title ?? day.trackName} /><p class="k-meta"><a class="bd-by" href={back}>{h.club.name}</a> · {[day.title ? day.trackName : null, ever ? 'Best laps of all time' : `${daysText(day.from, day.to)}${day.time ? `, ${day.time}` : ''}`, day.vehicleClass, day.conditions].filter(Boolean).join(' · ')}</p></div>
        {h.club.sample ? <span class="k-chip tag">Sample</span> : null}
        {!ever && d.ever > 1 ? <a class="k-btn small" href={to.clubDay(h.club.id, whole)}>All time{d.ever > laps.length ? `, ${plural(d.ever, 'driver')}` : ''}</a> : null}
        {day.id ? <button type="button" class="k-icon-btn" aria-label="Take this day away" title="Take this day away" onClick={remove}><Icon name="trash" size={20} /></button> : null}
      </header>
      {day.next ? <Who d={d} next={day.next} /> : null}
      {laps.length > 1 && times?.ms.length ? <Laid key={laps.map((p) => p.id).join(' ')} d={d} me={me} />
        : laps.length ? <div class="cb-last"><Avatar user={laps[0]!.author} size={44} /><span><b>{called(laps[0]!.author, me)}</b><span class="k-meta">The only lap so far</span></span><LapTime s={laps[0]!.lapTimeS} size="m" /><a class="k-btn small" href={to.compare(laps[0]!.id)}>Compare</a></div>
          : day.next ? null : <Empty icon="flag-checkered" title="No lap of this day yet" action={h.club.member ? { label: 'Post a lap', onClick: shareALap } : { label: 'Back to the club', href: back }} />}
    </div>
  )
}

/** Before a day: who comes. Its drivers read it, nobody else. */
function Who({ d, next }: { d: DayPage; next: NonNullable<DayPage['day']['next']> }) {
  const { h, day } = d, c = next.coming, [busy, wait] = useState(false), rest = h.club.members - c.yes.length - c.nos
  const say = async (yes: boolean) => { wait(true); try { await come(h, next.id, c.me === yes ? null : yes) } catch (e) { toast(failed(e), { bad: true }) } wait(false) }
  const list = (of: typeof c.yes) => <ul class="gr-people">{of.map((u) => <li key={u.id}><a href={to.user(u.handle)}><Avatar user={u} size={44} /><span><b>{called(u, h.r.id)}</b></span></a></li>)}</ul>
  return (
    <section class="cd-who" aria-labelledby="cd-who">
      <h2 id="cd-who">{c.yes.length ? `${c.yes.length} coming` : 'Who comes?'}</h2>
      <div class="bd-acts" role="group" aria-label="Are you coming?">
        <button type="button" class={`k-btn ${c.me === undefined ? 'primary' : ''}`} aria-pressed={c.me === true} disabled={busy} onClick={() => void say(true)}>{c.me ? <Icon name="check" size={18} /> : null}I’m coming</button>
        <button type="button" class="k-btn" aria-pressed={c.me === false} disabled={busy} onClick={() => void say(false)}>{c.me === false ? <Icon name="check" size={18} /> : null}I can’t</button>
        <span class="k-meta">{[c.nos ? `${c.nos} can’t` : null, rest > 0 ? `${rest} did not say yet` : null, day.id && day.told ? `told ${plural(day.told, 'driver')}` : null].filter(Boolean).join(' · ')}</span>
      </div>
      {c.yes.length ? list(c.yes) : null}
      {c.no?.length ? <><h3>Can’t come</h3>{list(c.no)}</> : null}
    </section>
  )
}

function Laid({ d, me }: { d: DayPage; me: string }) {
  const { laps } = d, t = d.times!, st = useMemo(() => new Studio(), [])
  // The first four; the reader's own is always among them.
  const [on, pick] = useState<string[]>(() => { const four = laps.slice(0, MAX_LAPS), own = laps.find((p) => p.author.id === me); return (own && !four.includes(own) ? [...four.slice(0, MAX_LAPS - 1), own] : four).map((p) => p.id) })
  const [open, show] = useState<number | null>(null), part = useStudio(st, (s) => s.part), answer = useStudio(st, (s) => s.answer), ready = useStudio(st, (s) => s.slots.length > 0), there = part === null ? null : answer?.parts[part]?.corner ?? null
  useEffect(() => {
    let live = true
    const slots = on.flatMap((id) => { const p = laps.find((x) => x.id === id); return p ? [fromPost(p)] : [] }), was = st.partName()
    void outlineFor(slots).then(async (outline) => {
      const whole = await Promise.all(slots.map(async (x) => ({ ...x, tele: await telemetryFor(x) })))
      if (!live) return
      st.set({ outline })
      st.setSlots(whole)
      if (was) st.wanted = was
    }).catch((e) => { if (live) toast(failed(e), { bad: true }) })
    return () => { live = false }
  }, [on.join(' ')])
  const kings = kingsOf(t.corners.map((c, k) => ({ n: c.n, ms: t.ms.map((m) => m[2 * k + 1]!), level: t.level.map((l) => l[2 * k + 1]!) }))).map((k) => ({ ...k, by: k.by.map((i) => laps.findIndex((p) => p.id === t.laps[i]!.id)) })), won = laps.map((_, i) => kings.filter((k) => k.by.length === 1 && k.by[0] === i).length)
  const flip = (id: string) => {
    if (on.includes(id)) return on.length > 2 ? pick(on.filter((x) => x !== id)) : toast('Two laps at least')
    if (on.length === MAX_LAPS) return toast(`Up to ${MAX_LAPS} laps at once`)
    pick(laps.filter((p) => p.id === id || on.includes(p.id)).map((p) => p.id))
  }
  const go = (n: number) => { if (open === n) { show(null); st.whole() } else { show(n); st.want(`c${n}`) } }
  // A corner chosen on the map is the one that is open.
  useEffect(() => { if (there !== null) show(there); else if (part === null && answer) show((was) => (st.wanted ? was : null)) }, [there, part])
  const href = `${to.compare(...on)}${open ? `?p=c${open}` : ''}`, sum = won.map((n, i) => [n, i] as const).sort((a, b) => b[0] - a[0])[0]!, tied = won.filter((n) => n === sum[0]).length > 1
  return (
    <div class="cd">
      <div class="cd-left">
        <ul class="cd-laps" aria-label="Laps laid over each other">
          {laps.map((p, i) => {
            const slot = on.indexOf(p.id), gap = p.lapTimeS - laps[0]!.lapTimeS
            return (
              <li key={p.id}><button type="button" aria-pressed={slot >= 0} onClick={() => flip(p.id)}>
                <span class={slot >= 0 ? `cd-slot on s${slot}` : 'cd-slot'}>{slot >= 0 ? slot + 1 : ''}</span><Avatar user={p.author} size={40} />
                <span class="bd-who"><b>{called(p.author, me)}</b><span class="k-meta">{won[i] ? `Quickest in ${plural(won[i]!, 'corner')}` : 'No corner alone'}</span></span>
                <span class="bd-fig"><LapTime s={p.lapTimeS} size="m" /><span class="k-meta tnum">{!i ? 'Best' : `+${gap.toFixed(3)}${isLevel(gap, placeLevel(p, laps[0]!, linesOf(p, laps[0]!))) ? ', level' : ''}`}</span></span>
              </button></li>
            )
          })}
        </ul>
        <a class="k-btn primary big wide cd-go" href={href}><Icon name="square-split-horizontal" size={20} />Open in Compare{open ? ` at C${open}` : ''}</a>
        {ready ? <QuickMap st={st} /> : <Skeleton ratio="1 / .7" radius={18} />}
      </div>
      <div class="cd-main">
          <section aria-labelledby="cd-c">
            <h2 id="cd-c">{sum[0] ? (tied ? 'Corner by corner' : `${called(laps[sum[1]]!.author, me)} ${laps[sum[1]]!.author.id === me ? 'take' : 'takes'} ${sum[0]} of ${kings.length} corners`) : 'Level in every corner'}</h2>
            <ul class="kg-list">
              {kings.map((k, j) => {
                const even = k.by.length > 1, who = laps[k.by[0]!]!.author, rows = t.laps.map((p, i) => ({ p, ms: t.ms[i]![2 * j + 1]! })).sort((a, b) => a.ms - b.ms)
                return (
                  <li key={k.n}>
                    <div class={`kg-row ${open === k.n ? 'on' : ''} ${even ? 'even' : ''}`}>
                      <span class="kg-c">C{k.n}</span>{even ? <span class="bd-faces">{k.by.slice(0, 2).map((i) => <Avatar key={i} user={laps[i]!.author} size={22} />)}</span> : <Avatar user={who} size={36} />}
                      <span class="bd-who"><b>{even ? 'Level' : called(who, me)}</b><span class="k-meta">{even ? listed(k.by.map((i) => called(laps[i]!.author, me))) : k.ms ? `by ${secs(k.ms)}` : ''}</span></span>
                      <span class="kg-t">{(rows[0]!.ms / 1000).toFixed(2)} <small>s</small></span>
                      <button type="button" class="bd-go" aria-expanded={open === k.n} aria-label={`C${k.n}: everybody's time`} onClick={() => go(k.n)}><Icon name={open === k.n ? 'caret-up' : 'caret-down'} size={20} /></button>
                    </div>
                    {open === k.n ? <div class="cd-in"><ol>{rows.map(({ p, ms }) => <li key={p.id}><b>{called(p.author, me)}</b><span class="tnum">{(ms / 1000).toFixed(2)} s <span class="k-meta">+{((ms - rows[0]!.ms) / 1000).toFixed(2)}</span></span></li>)}</ol><a class="k-btn small" href={`${to.compare(...on)}?p=c${k.n}`}><Icon name="play" size={16} fill />Watch C{k.n} in Compare</a></div> : null}
                  </li>
                )
              })}
            </ul>
          </section>
        {ready ? <Charts st={st} phone={matchMedia('(max-width: 767px)').matches} /> : <Skeleton h={420} radius={18} />}
      </div>
    </div>
  )
}
