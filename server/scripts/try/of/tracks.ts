import { isDeepStrictEqual } from 'node:util'
import { rankLaps, recordBook } from '../../../../web/src/social/maths'
import { VEHICLE_CLASSES, type LapPost, type Track, type TrackPage } from '../../../../web/src/social/contracts'
// @ts-expect-error plain JavaScript
import { as, done, ok } from '../../client.mjs'

const amy = await as('tracks_amy'), nobody = await as()
const all = async (who: typeof amy): Promise<LapPost[]> => { const out: LapPost[] = []; let at: string | null = null; do { const p = await who.ask('social/feed', at); out.push(...p.items); at = p.next } while (at); return out }
/** The same, but for what is another part's or moves while others try: likes, comments. */
const bare = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (k, x) => (['likeCount', 'commentCount', 'likedByMe', 'goal'].includes(k) ? undefined : x)))
export const same = (what: string, a: unknown, b: unknown): void => { const is = isDeepStrictEqual(bare(a), bare(b)); ok(what, is); if (!is) console.log(JSON.stringify(bare(a)).slice(0, 600), '\n', JSON.stringify(bare(b)).slice(0, 600)) }

const laps = await all(amy), at = (id: string) => laps.filter((p) => p.track.id === id), tracks: Track[] = await amy.ask('social/tracks'), one = tracks.find((t) => at(t.id).length)!
same('the record book', await amy.ask('social/recordBook'), recordBook(laps))
same('the record book of a track', await amy.ask('social/recordBook', one.id), recordBook(at(one.id)))
same('the records', await amy.ask('social/records'), tracks.flatMap((t) => rankLaps(at(t.id))[0]?.post ?? []))
const pages: TrackPage[] = await amy.ask('social/trackPages')
same('the pages of the tracks', pages.map(({ mine: _, ...p }) => p), tracks.map((track) => ({ track, record: rankLaps(at(track.id))[0]?.post ?? null, laps: at(track.id).length, drivers: new Set(at(track.id).map((p) => p.author.id)).size, classes: VEHICLE_CLASSES.filter((v) => at(track.id).some((p) => p.vehicleClass === v)) })))
same('one page of them', await amy.ask('social/track', one.id), pages.find((p) => p.track.id === one.id))
same('a stranger has the same book', await nobody.ask('social/recordBook'), recordBook(await all(nobody)))
ok('no such track', await amy.fails('not-found', 'social/track', 'nowhere') && await amy.fails('not-found', 'social/track', { a: 1 }) && !(await amy.ask('social/recordBook', 'nowhere')).length)
done()
