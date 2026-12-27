// What was put in a message, a story or a review, as this reader may see it (WEB-204). Anything missing, closed or blocked is `gone`.
import { lapTime } from '../app/format'
import { lapsOf, type Reader } from './reader'
import type { Attach, Attached } from './types'
import { to } from '../social/routes'
import { api } from '../social/api'

/** Each kind but a lap is asked for when there is one: Home's stories hold laps and comparisons (WEB-348), and a story holds an attachment itself. */
export async function resolve(ref: Attach, r?: Reader): Promise<Attached> {
  try {
    switch (ref.kind) {
      case 'lap': {
        const p = (await lapsOf([ref.postId], r)).get(ref.postId)
        return p ? { ref, laps: [p], title: `${lapTime(p.lapTimeS)} at ${p.track.name}` } : { ref, gone: true }
      }
      case 'compare': {
        const got = await lapsOf([ref.a, ref.b], r), a = got.get(ref.a), b = got.get(ref.b)
        return a && b ? { ref, laps: [a, b], title: `${a.author.name} and ${b.author.name} at ${a.track.name}` } : { ref, gone: true }
      }
      case 'analysis': { const x = await (await import('./api/analyses')).analysis(ref.id); return { ref, laps: [x.a, x.b], title: x.title } }
      case 'duel': {
        const d = await (await import('./api/duels')).duel(ref.id), got = await lapsOf([d.from.lap?.id, d.to.lap?.id].flatMap((id) => id ?? []), r)
        return { ref, laps: [...got.values()], title: `${d.from.user.name} against ${d.to.user.name}` }
      }
      case 'review': { const q = await (await import('./api/reviews')).reviewRequest(ref.id); return { ref, laps: q.vs ? [q.lap, q.vs] : [q.lap], title: q.ask } }
      case 'collection': { const c = await (await import('./api/collections')).collectionOf(ref.id); return { ref, laps: c.items.map((i) => i.post), title: c.title } }
      case 'challenge': { const c = await api.challenge(ref.id); return { ref, laps: c.standings.slice(0, 2).map((e) => e.post), title: c.title } }
      case 'story': { const s = await (await import('./api/stories')).story(ref.id); return { ref, laps: s.body.kind === 'attach' && !s.body.attach.gone ? s.body.attach.laps : [], title: `A story by ${s.author.name}` } }
    }
  } catch { return { ref, gone: true } }
}
/** Where it is opened in full. */
export function hrefOf(ref: Attach): string {
  switch (ref.kind) {
    case 'lap': return to.lap(ref.postId)
    case 'compare': return to.compare(ref.b, ref.a) + (ref.at ? `?at=${Math.round(ref.at.atM)}${ref.at.toM ? `&to=${Math.round(ref.at.toM)}` : ''}` : '')
    case 'analysis': return to.analysis(ref.id)
    case 'duel': return to.duel(ref.id)
    case 'challenge': return to.challenge(ref.id)
    case 'review': return to.review(ref.id)
    case 'collection': return to.collection(ref.id)
    case 'story': return to.stories(ref.id)
  }
}
