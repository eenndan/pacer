// Conversations the sample drivers begin with the user, and how they answer. What needs a figure says `about`: api/messages.ts words it.
import type { Attach } from '../types'
import { DAY, HOUR, MIN, boards, dice, pairs, type Moment, type Scene } from '../scenes'

export interface SampleThread { people: string[]; name?: string; request?: true }
export interface SampleMessage { thread: string; text?: string; attach?: Attach; /** Two laps to say something about. */ about?: { a: string; b: string }; n?: number }

export const threadsScene: Scene<SampleThread> = (w) => w.me ? [
  { id: 'th-coach', at: w.since - 26 * HOUR, by: 's-10', it: { people: ['s-10'] } },
  { id: 'th-rival', at: w.since - 5 * HOUR, by: 's-2', it: { people: ['s-2'] } },
  { id: 'th-team', at: w.since - 2 * DAY, by: 's-6', with: [], it: { people: ['s-6', 's-3', 's-9'], name: 'Sunday crew' } },
  { id: 'th-ask', at: w.since + 2 * MIN, by: 's-7', it: { people: ['s-7'], request: true } },
  { id: 'th-old', at: w.since - 19 * DAY, by: 's-12', it: { people: ['s-12'] } },
] : []

/** `acts`: what the user wrote, oldest first, and who is in that thread. */
export interface Wrote { id: string; thread: string; at: number; text: string; attach?: Attach; people: string[] }
export const messagesScene: Scene<SampleMessage, readonly Wrote[]> = (w, wrote) => {
  if (!w.me) return []
  const out: Moment<SampleMessage>[] = [], say = (key: string, by: string, at: number, it: Omit<SampleMessage, 'thread'>, laps?: string[]) => { const thread = key.slice(0, key.indexOf('/')); out.push({ id: key.replace('/', '-'), by, at, it: { thread, ...it }, ...(laps ? { laps } : {}) }) }   // `key`: thread/name, the same whatever else is said
  const all = pairs(w.laps), coach = all.find(([, b]) => b.author.id === 's-5' || b.author.id === 's-10') ?? all[0], mine = w.mine[0]
  const ahead = mine && boards(w.laps).get(`${mine.track.id}|${mine.vehicleClass}`)?.filter((p) => p.lapTimeS < mine.lapTimeS).pop()
  if (coach) {
    const [a, b] = coach, ids = [a.id, b.id]
    say('th-coach/1', 's-10', w.since - 26 * HOUR, { text: 'Before your next day out, have a look at these two laps together.', attach: { kind: 'compare', a: a.id, b: b.id } }, ids)
    say('th-coach/2', 's-10', w.since - 26 * HOUR + 2 * MIN, { about: { a: a.id, b: b.id } }, ids)
    say('th-coach/3', 's-10', w.since - 25 * HOUR, { text: 'Which corner would you work on first, and why that one?' })
  }
  const best = w.laps.filter((p) => p.author.id === 's-2').sort((a, b) => a.lapTimeS - b.lapTimeS)[0]
  if (best) say('th-rival/best', 's-2', w.since - 5 * HOUR, { text: 'That one is still standing, by the way.', attach: { kind: 'lap', postId: best.id } }, [best.id])
  if (mine && ahead) say('th-rival/ahead', 's-2', mine.createdAt + 6 * MIN, { about: { a: mine.id, b: ahead.id }, attach: { kind: 'compare', a: mine.id, b: ahead.id } }, [mine.id, ahead.id])
  say('th-team/1', 's-6', w.since - 2 * DAY, { text: 'Who is in for Marrow Bay on Sunday?' })
  say('th-team/2', 's-3', w.since - 2 * DAY + 14 * MIN, { text: 'Me. Kart 7 if nobody else wants it.' })
  say('th-team/3', 's-9', w.since - 2 * DAY + 31 * MIN, { text: 'In. Can somebody show me how to take the first corner?' })
  say('th-team/4', 's-6', w.since - 40 * MIN, { text: 'Easy. Late, then later. Then into the tyres.' })
  say('th-ask/1', 's-7', w.since + 2 * MIN, { text: 'Hi! May I ask you something about gearing at Marrow Bay?' })
  say('th-old/1', 's-12', w.since - 19 * DAY, { text: 'Good racing with you. Same again when it is dry?' })
  // Answers: 20 to 90 s after the last of what was written in one go.
  wrote.forEach((m, i) => {
    const again = wrote.slice(i + 1).find((x) => x.thread === m.thread)
    if (again && again.at - m.at < 20_000) return
    const d = dice(`answer ${m.id}`), by = d.pick(m.people.filter((id) => w.people.some((u) => u.id === id))), at = m.at + d.int(20, 90) * 1000
    if (!by) return
    const theirs = m.attach?.kind === 'lap' ? w.laps.find((p) => m.attach?.kind === 'lap' && p.id === m.attach.postId) ?? w.mine.find((p) => m.attach?.kind === 'lap' && p.id === m.attach.postId) : undefined
    const beside = theirs && w.laps.filter((p) => p.track.id === theirs.track.id && p.vehicleClass === theirs.vehicleClass && p.lapTimeS < theirs.lapTimeS).sort((p, q) => q.lapTimeS - p.lapTimeS)[0]
    const it: Omit<SampleMessage, 'thread'> = m.attach?.kind === 'compare' ? { about: { a: m.attach.a, b: m.attach.b }, n: 0 }
      : theirs && beside ? { about: { a: theirs.id, b: beside.id }, attach: { kind: 'compare', a: theirs.id, b: beside.id } }
      : { text: m.text.includes('?') ? d.pick(['Good question. Send me the two laps and I will look.', 'I would try it on one lap, then compare.', 'Not sure. What does the speed trace say?']) : d.pick(['Sounds good.', 'Ha. See you at the track.', 'Send me the lap when you have it.']) }
    out.push({ id: `re-${m.id}`, by, at, it: { thread: m.thread, ...it } })
  })
  return out
}
