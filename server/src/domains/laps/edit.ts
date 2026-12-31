// The words, the tags and the setup of a lap, and who may see it. What was driven never changes.
import { lapEdit } from '../../../../web/src/social/meanwhile'
import { CAPTION_MAX, CONDITIONS, SocialError, VEHICLE_CLASSES, VISIBILITIES, type LapPost, type LapSetup, type PostEdit, type Visibility } from '../../../../web/src/social/contracts'
import { changed, sameSetup, unweighed } from '../../../../web/src/social/setup'
import { need, no, type Ctx } from '../../ctx'
import { shown } from '../../hears'
import { tell } from '../../live'
import { limit } from '../../limit'
import { sql } from '../../sql'
import { atOf, isObject, mentioned, names, ownLap, typed, whole, type Named, type OwnRow } from './own'
import { rivalsOf } from '../talk/duels'
import { shownTo } from './remove'
import { NAMELESS } from './share'
import { hears, told } from './told'

const setupOf = (r: OwnRow): LapSetup | undefined => { const s = { ...(r.setup ? JSON.parse(r.setup) as LapSetup : {}), ...(r.weight_kg === null ? {} : { weightKg: r.weight_kg, weightFor: r.weight_for as Visibility }) }; return Object.keys(s).length ? s : undefined }

export async function editPost(c: Ctx, postId: string, asked: PostEdit): Promise<LapPost> {
  // Decided from what stands; where another page was quicker, it is decided anew.
  for (let n = 0; n < 5; n++) {
    const r = await ownLap(c, postId, 'Only its author can change a lap.')
    if (!isObject(asked) || (asked.setup !== undefined && !isObject(asked.setup))) throw no('Only the caption, the class, the conditions and the setup of a lap can be changed.')
    const { caption, vehicleClass, conditions, setup, droveOn, ...more } = lapEdit(asked as PostEdit, { caption: r.caption, vehicleClass: r.vehicle_class, conditions: r.conditions, setup: { kartType: null, tyres: null, weightKg: null, ...setupOf(r) } })
    if (Object.keys(more).length || (caption !== undefined && typeof caption !== 'string') || (vehicleClass !== undefined && !VEHICLE_CLASSES.includes(vehicleClass)) || (conditions !== undefined && !CONDITIONS.includes(conditions)) || (droveOn !== undefined && droveOn !== null)) {
      throw no('Only the caption, the class, the conditions and the setup of a lap can be changed.')
    }
    // The day it was driven can be taken back, and nobody is told that it was there.
    if (droveOn === null) await c.run(sql`UPDATE laps SET drove_on = NULL WHERE id = ${r.id}`)
    const had = setupOf(r), has = setup === undefined ? had : changed(had, setup), said = caption === undefined ? r.caption : typed(caption, CAPTION_MAX), now = { c: vehicleClass ?? r.vehicle_class, on: conditions ?? r.conditions }
    const tagged = now.c !== r.vehicle_class || now.on !== r.conditions
    if (said === r.caption && !tagged && sameSetup(has, had)) return whole(c, r.id)
    // As with one opened on and on (below): two boards are told anew each time, and the lap keeps a line of each class it was in.
    if (tagged && !n) await limit(c, 'tag-lap', 12, 36e5, r.id)
    // Who may not see the weight is not told that it changed.
    const edited = said !== r.caption || tagged || !sameSetup(unweighed(has), unweighed(had)), was = r.mentions ? JSON.parse(r.mentions) as Named[] : [], named = said === r.caption ? was : await names(c, said, was)
    const { weightKg, weightFor, ...drove } = has ?? {}
    const [done] = await c.batch([
      sql`UPDATE laps SET caption = ${said}, mentions = ${named.length ? JSON.stringify(named) : null}, vehicle_class = ${now.c}, conditions = ${now.on}, setup = ${Object.keys(drove).length ? JSON.stringify(drove) : null}, weight_kg = ${weightKg}, weight_for = ${weightFor ?? 'private'},
        edited_at = ${edited ? c.now : sql`edited_at`}, tags = ${tagged ? sql`json_insert(COALESCE(tags, '[]'), '$[#]', json_array(${c.now}, vehicle_class, conditions))` : sql`tags`}
        WHERE id = ${r.id} AND caption = ${r.caption} AND vehicle_class = ${r.vehicle_class} AND conditions = ${r.conditions} AND setup IS ${r.setup} AND weight_kg IS ${r.weight_kg} AND weight_for = ${r.weight_for}`,
      // What follows from the lap as its row then is. Where that was changed meanwhile, the next round puts it right.
      ...(said === r.caption ? [] : mentioned(c, r.id, named)), ...(now.c === r.vehicle_class ? [] : told(c, atOf(r))), ...(tagged ? told(c, { ...atOf(r), vehicleClass: now.c }) : []),
    ])
    if (!done) continue
    tell(c, await hears(c, r.id), { names: ['activity'] })
    if (tagged && shown(r, false)) tell(c, await rivalsOf(c, r.track_id), { names: ['duels'] })
    return whole(c, r.id)
  }
  throw new SocialError('unavailable', 'Another page is changing the same lap. Try again.')
}

export async function setVisibility(c: Ctx, postId: string, visibility: Visibility): Promise<LapPost> {
  const r = await ownLap(c, postId, 'Only its author can change who sees a lap.')
  if (!VISIBILITIES.includes(visibility)) throw no("That can't be chosen here.")
  if (r.demo && visibility !== 'private') throw no('A lap of the demo is nobody’s: it stays with you.')
  if (visibility === r.visibility) return whole(c, r.id)
  // Brought as one's own under a made-up name: whoever added the track names it before others see it.
  if (r.visibility === 'private') { const t = await c.one<{ name: string }>(sql`SELECT name FROM tracks WHERE id = ${r.track_id} AND added_by = ${c.who}`); if (t && NAMELESS.test(t.name)) throw no(`Give ${t.name} its own name first, on the page of the track.`) }
  const closes = VISIBILITIES.indexOf(visibility) > VISIBILITIES.indexOf(r.visibility as Visibility), who = closes ? await shownTo(c, r.id, visibility === 'followers') : []
  // Each time all it went past are told anew, and two hundred open pages read again: opened and closed four hundred times in eighteen seconds, for nothing (SRV-102). All of one's laps in an hour, and one of them a few times. To close one is never refused.
  if (!closes) { await limit(c, 'open-lap', 12, 36e5, r.id); await limit(c, 'open', 400, 36e5) }
  await c.batch([
    sql`UPDATE laps SET open_at = ${visibility === 'public' ? sql`COALESCE(open_at, CASE visibility WHEN 'public' THEN created_at END, ${c.now})` : sql`COALESCE(open_at, CASE visibility WHEN 'public' THEN created_at END)`}, visibility = ${visibility} WHERE id = ${r.id}`,
    ...told(c, { ...atOf(r), opens: r.visibility === 'private' }),
  ])
  if (closes && r.hidden_at === null) tell(c, who.filter((id) => id !== c.who), { names: ['activity'], gone: { all: [r.id] } })
  else tell(c, await hears(c, r.id), { names: ['activity'] })
  if (shown({ ...r, visibility }, false) || shown(r, false)) tell(c, await rivalsOf(c, r.track_id), { names: ['duels'] })
  return whole(c, r.id)
}

export const weighed = async (c: Ctx): Promise<number> => (c.me ? (await c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM laps WHERE author_id = ${c.who} AND kept_by IS NULL AND gone_at IS NULL AND weight_kg IS NOT NULL`))!.n : 0)
/** No lap counts as edited for it, or the mark would tell that there was a weight. */
// By the laps themselves: what D1 says it changed has what triggers wrote in it.
export async function unweigh(c: Ctx): Promise<number> { need(c); return (await c.all(sql`UPDATE laps SET weight_kg = NULL, weight_for = 'private' WHERE author_id = ${c.who} AND kept_by IS NULL AND gone_at IS NULL AND weight_kg IS NOT NULL RETURNING id`)).length }
