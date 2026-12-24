import { hrefOf, waiting } from '../../friends/back'
import { lapBefore, sentLaps, visits } from '../../friends/letters'
import { levelFor } from '../../compare/level'
import type { News } from '../news'

/** A lap a friend sent as a file (WEB-288): each once, whatever came of it. What still waits leads where it is answered. */
export default (async (r) => {
  const all = visits(await sentLaps(undefined, r)).filter((f) => !r.muted(r.lap(f.lap.id)!.author.id))
  if (!all.length) return []
  const open = new Map((await waiting(r)).map((w) => [w.f.lap.id, w]))
  return all.map((f) => {
    const w = open.get(f.lap.id), before = lapBefore(all, f.lap.id), mine = f.letter?.answers && r.lap(f.letter.answers) ? f.letter.answers : undefined, on = (...ids: string[]) => `#/compare/${ids.map(encodeURIComponent).join('/')}`
    return { id: `friend:${f.lap.id}`, kind: 'friend' as const, at: f.at, who: f.lap.author, text: mine ? 'answered' : before ? 'back' : '', by: { id: f.lap.id, lapTimeS: f.lap.lapTimeS }, trackName: f.lap.track.name,
      ...(before && !mine ? { wasS: before.lap.lapTimeS, ...levelFor(f.lap, before.lap) } : {}), href: w ? hrefOf(w) : mine ? on(f.lap.id, mine) : before ? on(before.lap.id, f.lap.id) : on(f.lap.id), ...(w ? { waits: true as const } : {}) }
  })
}) satisfies News
