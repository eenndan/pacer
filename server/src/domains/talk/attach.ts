// What was put in a message or a story, as this reader may see it: many at once, a question for each kind. Missing, closed or blocked is `gone`, all the same.
import { lapTime } from '../../../../web/src/app/format'
import { bareOf, tableSeen, type Attach, type Attached, type Stood } from '../../../../web/src/community/types'
import type { LapPost } from '../../../../web/src/social/contracts'
import { Ctx } from '../../ctx'
import { lapsBy, peopleOf, tracksOf } from '../../dress'
import { ANALYSES, ASKS, open, seesAnalysis, seesAsk, stays, unblocked } from '../../see'
import { list, sql } from '../../sql'
import { duelsBy } from './duels'

interface Found { laps: string[]; title: string | ((laps: LapPost[]) => string); /** Nothing without all of these. */ all?: boolean; /** Of a posted comparison: the table it was posted from. */ stood?: Stood; /** Whoever drove the second has their own first: as on the post's page (web/src/analyses/turned.ts `turns`). */ turns?: boolean }
/** `bare`: the laps without their lines, where it is only told whether they are there. */
export async function attached(c: Ctx, refs: readonly Attach[], bare = false): Promise<Attached[]> {
  const of = (k: Attach['kind']): string[] => [...new Set(refs.flatMap((r) => (r.kind === k && 'id' in r ? r.id : [])))], found = new Map<string, Found>(), done = new Map<string, Attached>()
  const put = (k: Attach['kind'], id: string, f: Found) => found.set(`${k}:${id}`, f), key = (r: Attach): string => ('id' in r ? `${r.kind}:${r.id}` : r.kind === 'lap' ? `lap:${r.postId}` : `compare:${r.a}|${r.b}`)
  for (const r of refs) {
    if (r.kind === 'lap') found.set(key(r), { laps: [r.postId], title: ([p]) => `${lapTime(p!.lapTimeS)} at ${p!.track.name}`, all: true })
    if (r.kind === 'compare') found.set(key(r), { laps: [r.a, r.b], title: ([a, b]) => `${a!.author.name} and ${b!.author.name} at ${a!.track.name}`, all: true })
  }
  const analyses = of('analysis'), duels = of('duel'), reviews = of('review'), collections = of('collection'), stories = of('story'), challenges = of('challenge').slice(0, 10)
  await Promise.all([
    analyses.length && c.all<{ id: string; a_id: string; b_id: string; title: string; stood: string | null; author_id: string; spoken: number }>(sql`SELECT x.id, x.a_id, x.b_id, x.title, x.stood, x.author_id, x.talk IS NOT NULL AS spoken FROM ${ANALYSES} WHERE x.id IN ${list(analyses)} AND ${seesAnalysis(c)}`)
      .then((l) => l.forEach((x) => put('analysis', x.id, { laps: [x.a_id, x.b_id], title: x.title, all: true, turns: !x.spoken && x.author_id !== c.who && !x.stood?.includes('"more"'), ...(x.stood?.includes('"seat"') ? { stood: JSON.parse(x.stood) as Stood } : {}) }))),
    duels.length && duelsBy(c, duels).then((l) => l.forEach((d) => put('duel', d.id, { laps: [d.from.lap?.id, d.to.lap?.id].flatMap((x) => x ?? []), title: `${d.from.user.name} against ${d.to.user.name}` }))),
    reviews.length && c.all<{ id: string; lap_id: string; vs_id: string | null; ask: string }>(sql`SELECT k.id, k.lap_id, k.vs_id, k.ask FROM ${ASKS} WHERE k.id IN ${list(reviews)} AND ${seesAsk(c)}`)
      .then((l) => l.forEach((x) => put('review', x.id, { laps: [x.lap_id, ...(x.vs_id ? [x.vs_id] : [])], title: x.ask }))),
    collections.length && c.all<{ id: string; title: string; laps: string }>(sql`SELECT id, title, (SELECT json_group_array(lap_id) FROM (SELECT lap_id FROM collection_items WHERE collection_id = x.id ORDER BY at, lap_id LIMIT 6)) AS laps FROM collections x WHERE id IN ${list(collections)} AND ${open(c, sql`x.owner_id`, sql`x.visibility`)} AND ${stays(sql`x.owner_id`)}`)
      .then((l) => l.forEach((x) => put('collection', x.id, { laps: JSON.parse(x.laps) as string[], title: x.title }))),
    // A story holds an attachment itself, but never another story: one step is all.
    stories.length && c.all<{ id: string; by_id: string; body: string }>(sql`SELECT id, by_id, body FROM stories s WHERE id IN ${list(stories)} AND (until > ${c.now} OR by_id = ${c.who}) AND (hidden_at IS NULL OR by_id = ${c.who}) AND ${unblocked(c, sql`s.by_id`)}`).then(async (l) => {
      const bodies = l.map((s) => JSON.parse(s.body) as { attach?: Attach }), [who, inside] = await Promise.all([peopleOf(c, l.map((s) => s.by_id)), attached(c, bodies.flatMap((b) => (b.attach && b.attach.kind !== 'story' ? b.attach : [])))])
      let i = 0
      l.forEach((s, n) => { const a = bodies[n]!.attach ? inside[i++] : undefined, u = who.get(s.by_id); if (u) done.set(`story:${s.id}`, { ref: { kind: 'story', id: s.id }, laps: a && !a.gone ? a.laps : [], title: `A story by ${u.name}`, ...(a && !a.gone && a.turned ? { turned: true } : {}), ...(a && !a.gone && a.seat ? { seat: a.seat } : {}) }) })
    }),
    // In index.ts, which has this file too: asked for when it is needed.
    ...(challenges.length ? [import('../index').then(({ social }) => Promise.all(challenges.map((id) => Promise.resolve(social.challenge?.(c, id)).then((x) => { if (x) done.set(`challenge:${id}`, { ref: { kind: 'challenge', id }, laps: x.standings.slice(0, 2).map((e) => e.post), title: x.title }) }, () => {}))))] : []),
  ])
  const [laps, further] = await Promise.all([lapsBy(c, [...[...found.values()].flatMap((f) => f.laps), ...refs.flatMap((r) => (r.kind === 'compare' && r.more) || [])], false, bare), tracksOf(c, [...refs.flatMap((r) => (r.kind === 'compare' && r.more) || []), ...[...found.values()].flatMap((f) => f.stood?.more ?? [])])])
  return refs.map((ref): Attached => {
    const k = key(ref), whole = done.get(k), f = found.get(k)
    if (whole && !whole.gone) return { ...whole, ref }
    const got = f?.laps.flatMap((id) => laps.get(id) ?? []) ?? []
    // A request for a review is about its first lap: without it there is nothing to show.
    if (!f || (f.all && got.length < f.laps.length) || (ref.kind === 'review' && !laps.has(f.laps[0]!))) return { ref: bareOf(ref), gone: true }
    const turned = !!f.turns && !!got[1]?.mine && !got[0]!.mine
    if (turned) got.reverse()
    // Of further laps on the table a reader hears only where they may see them.
    if (ref.kind === 'compare' && (ref.more || ref.standsM !== undefined)) ref = { ...bareOf(ref), ...tableSeen(ref, further, laps.get(ref.b)!.track.id) } as Attach
    const { seat } = f.stood ? tableSeen(f.stood, further, got[1]!.track.id) : {}
    return { ref, laps: got, ...(ref.kind === 'compare' && ref.more ? { more: ref.more.flatMap((id) => laps.get(id) ?? []) } : {}), title: typeof f.title === 'string' ? f.title : f.title(got), ...(seat ? { seat } : {}), ...(turned ? { turned } : {}) }
  })
}
export const attachedOne = async (c: Ctx, ref: Attach): Promise<Attached> => (await attached(c, [ref]))[0]!
