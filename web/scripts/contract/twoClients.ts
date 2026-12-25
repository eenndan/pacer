// Two clients at once (WEB-134): two tabs of one browser, or two requests to one server. Each case holds one of them between what it
// read and what it makes of it, lets the other finish meanwhile, and says what must stand after. Then what a page leaves that is closed
// half-way, what a full storage does to a change, and what each earlier build wrote.
//
// The stores that are no part of `SocialApi` (the best times, the recordings) are asked through the target's `own`.

import type { ChapterFile, Session } from '../../src/contracts'
import { RIVALS_MAX, UNDO_S, type LapPost, type SocialApi } from '../../src/social/contracts'
import { FILM, film, still } from './film'
import { SHAPES, session, writeAsOf } from './shapes'
import { agree, draftOf, ids, lapsOf, ok, refused, same, secs, sharing, twoOthers } from './suite'
import type { Target } from './targets'

/** `first` begins and has read `store`; `second` runs to its end; then `first` goes on. The hold takes the next look into the store, whoever's it is: if
 *  `first` ends in spite of it, another one was held, both went their own way and nothing was tested (WEB-350: a look the app takes 2.5 s after its first
 *  laps, once a machine was that slow). `whole`: `first` reads and writes in one change, which nothing can come into; held only if it ever looks before it. */
async function between<T>(target: Target, first: () => Promise<T>, second: () => Promise<unknown>, store?: string, whole = false): Promise<{ value?: T; error?: unknown }> {
  const h = target.hold!(store)
  let over = false
  const a = first().then((value) => ({ value }), (error: unknown) => ({ error })).finally(() => { over = true })
  const held = await Promise.race([h.reached.then(() => true), a.then(() => false)]), loose = () => { if (!whole && over) throw new Error(held ? 'the client that was to wait did not: another look into the store was held' : 'the client that was to wait never looked into the store') }
  if (!held) h.go()   // it was done before the other one began
  try { await second() } finally { h.go(); loose() }   // `loose` first of all: what went wrong because of it says less
  return a
}
const fine = <T>(r: { value?: T; error?: unknown }): T => { if (r.error) throw r.error; return r.value as T }
const refusal = (r: { value?: unknown; error?: unknown }, code: Parameters<typeof refused>[1], what: string) => refused(r.error ? Promise.reject(r.error) : Promise.resolve(), code, what)
const drivers = (laps: LapPost[], but: string) => [...new Map(laps.filter((p) => p.author.id !== but).map((p) => [p.author.id, p.author])).values()]

const HOUR = 36e5
const timing = { media: false, droppedFraction: 0, lapDropouts: [0, 2], dropoutWhere: [0, 0] }
const recording = (key: string, times: number[], wall = 0, more: object = {}) => session(key, times, { timing, raw: {}, stats: { report: { wall } }, ...more }) as unknown as Session
const file = (s: Session): ChapterFile[] => [{ name: s.name, file: new File(['x'], s.name, { lastModified: 5 }) }]

type Run = (api: SocialApi, target: Target) => Promise<string>
export const twoClients: Record<string, Run> = {
  async 'two clients: rivals'(api, target) {
    if (!target.hold) return 'SKIP: the target cannot hold a client'
    const b = target.open(), who = drivers(await lapsOf(api), (await api.me())!.id).map((u) => u.handle)
    await b.me()
    for (const h of who.slice(0, RIVALS_MAX - 1)) await api.rival(h)
    await refusal(await between(target, () => api.rival(who[RIVALS_MAX - 1]!), () => b.rival(who[RIVALS_MAX]!)), 'invalid', 'one rival too many')
    same((await api.rivals()).length, RIVALS_MAX, 'rivals')
    // And one that was blocked meanwhile is no rival.
    await b.rival(who[RIVALS_MAX]!, false)
    await refusal(await between(target, () => api.rival(who[5]!), () => b.block(who[5]!)), 'forbidden', 'a rival, blocked meanwhile')
    same([(await api.rivals()).length, (await api.user(who[5]!)).following], [RIVALS_MAX - 1, false], 'rivals after a block')
    return `${RIVALS_MAX} at most, whoever pins; none that was blocked`
  },

  async 'two clients: an undo and the erasing'(api, target) {
    if (!target.hold || !target.later || !target.holds) return 'SKIP: the target cannot hold a client, let time pass or show what it holds'
    const b = target.open(), like = (await lapsOf(api))[0]!, own = await sharing(api, like, secs(like.lapTimeS + 9))
    const back = await api.comment(own.id, 'brought back'), gone = await api.comment(own.id, 'left deleted')
    await api.deleteComment(back.id)
    await api.deleteComment(gone.id)
    // The other tab looks into the store within the minute, and gets to the erasing after it, the undo done meanwhile.
    fine(await between(target, () => b.comments(own.id), async () => { await api.restoreComment(back.id); target.later!(1000 * (UNDO_S + 1)) }))
    for (let i = 0; i < 100 && (await target.holds('left deleted')); i++) { await b.comments(own.id); await new Promise((r) => setTimeout(r, 30)) }
    same([await target.holds('left deleted'), ids(await api.comments(own.id)).filter((id) => !id.startsWith('~a.'))], [false, [back.id]], 'what is erased, and what is there')
    return 'the comment brought back stays, the other one goes'
  },

  async 'two clients: decided and changed'(api, target) {
    if (!target.hold || !target.holds) return 'SKIP: the target cannot hold a client or show what it holds'
    const b = target.open(), laps = await lapsOf(api), like = laps.find((p) => p.author.id !== 'me')!
    await b.me()
    // A lap deleted meanwhile takes what was being done about it along.
    const p = await sharing(api, like, secs(like.lapTimeS + 8)), later = async (what: string, f: (id: string) => Promise<unknown>) => {
      const q = await sharing(api, like, secs(like.lapTimeS + 8))
      await refusal(await between(target, () => f(q.id), () => b.remove(q.id)), 'not-found', `${what} a lap deleted meanwhile`)
      ok(!(await target.holds!(q.id)), `${what} a lap deleted meanwhile: something of it is left`)
    }
    await later('a comment on', (id) => api.comment(id, 'too late'))
    await later('saving', (id) => api.save(id))
    await later('liking', (id) => api.like(id))
    await later('a corner tried on', (id) => api.tryCorner(id, 1, 9))
    // One name is one track.
    const draft = await draftOf(api, like, secs(like.lapTimeS + 7), { track: { name: 'Twin Ring' } }), other = await draftOf(api, like, secs(like.lapTimeS + 6), { track: { name: 'twin ring' } })
    let theirs: LapPost | null = null
    const ours = fine(await between(target, () => api.share(draft), async () => { theirs = await b.share(other) }))
    same([ours.track.id, (await api.tracks()).filter((t) => t.name.toLowerCase() === 'twin ring').length], [theirs!.track.id, 1], 'a new track, named by two at once')
    // Two halves of one record.
    fine(await between(target, () => api.setPrivacy({ visibility: 'followers' }), () => b.setPrivacy({ comments: 'nobody' })))
    same(await api.privacy(), { visibility: 'followers', comments: 'nobody' }, 'two settings changed at once')
    fine(await between(target, () => api.updateMe({ handle: 'tab_a', name: 'Tab A' }), () => b.updateMe({ handle: 'tab_b', name: 'Tab B', bio: 'from the other tab' })))
    same([(await api.me())!.handle, (await api.me())!.bio], ['tab_a', 'from the other tab'], 'a profile changed at once')
    // How far Activity was read never goes back.
    const now = Date.now()
    fine(await between(target, () => api.seen(now - 5000), () => b.seen(now - 1000)))
    same((await api.activity()).seenAt, now - 1000, 'how far it was read')
    await agree(api, 'after')
    ok((await api.post(p.id)).id === p.id, 'a lap nobody touched')
    return 'comments, likes, saves and marks on a lap deleted meanwhile leave nothing; one new track for one name; two settings, both kept; Activity not read backwards'
  },

  async 'two clients: a club'(api, target) {
    if (!target.hold || !target.as) return 'SKIP: the target cannot hold a client or sign in as another'
    const b = target.open(), [x] = await twoOthers(target, await lapsOf(api), (await api.me())!)
    await b.me()
    await refusal(await between(target, () => api.makeClub({ name: 'Night Shift' }), () => b.makeClub({ name: 'night shift' })), 'taken', 'one name for two clubs')
    const c = (await api.clubs()).find((k) => k.name === 'night shift')!
    // The last member goes while somebody joins: the club stays theirs.
    same(fine(await between(target, () => api.joinClub(c.id, false), () => x.api.joinClub(c.id)))?.members, 1, 'the members of a club its last one left as another came')
    same((await x.api.club(c.id)).people.map((u) => u.id), [x.user.id], 'who is in it')
    // And one that went meanwhile takes no challenge.
    await api.joinClub(c.id)
    await x.api.joinClub(c.id, false)
    const like = (await lapsOf(api))[0]!
    await refusal(await between(target, () => api.makeChallenge({ title: 'Too late', trackId: like.track.id, vehicleClass: like.vehicleClass, clubId: c.id, endsAt: Date.now() + 2 * HOUR }), () => b.joinClub(c.id, false)), 'not-found', 'a challenge for a club that went')
    ok(!(await api.challenges()).some((h) => h.title === 'Too late'), 'the challenge is there')
    return 'one name, one club; the last one out leaves it to who came in; no challenge for one that is gone'
  },

  async 'two clients: a lap from a file'(api, target) {
    if (!target.hold || !target.fullAfter || !target.filesOf) return 'SKIP: the target cannot hold a client, fill its storage or list its files'
    const b = target.open(), like = (await lapsOf(api)).find((p) => !p.session)!, own = await sharing(api, like, 42.5, { video: true })
    await b.me()
    const figures = { ...FILM, bytes: film().length, t: own.trace.t.map((v) => (v / 42.5) * 1.9) }
    await api.setMedia(own.id, { state: 'preparing', poster: new Blob([still()], { type: 'image/jpeg' }) })
    await api.setMedia(own.id, { state: 'ready', video: await target.clip(own.id, film()), ...figures })
    const { lap } = await api.exportPost(own.id), files = () => ({ clip: new Blob([film()], { type: 'video/mp4' }), poster: new Blob([still()], { type: 'image/jpeg' }) })
    await api.remove(own.id)
    // No room for its record: its files go too.
    const n = (await lapsOf(api)).length, full = target.fullAfter(1)
    await refused(api.importPost(lap, files()), 'unavailable', 'a lap there is no room for')
    full.mend()
    same([(await lapsOf(api)).length, (await api.tracks()).length], [n, (await b.tracks()).length], 'laps after one there was no room for')
    // Twice at once: one lap with its files, and one of the two says it was there.
    let second = null as Awaited<ReturnType<SocialApi['importPost']>> | null, waiting: Promise<unknown> = Promise.resolve()
    const first = fine(await between(target, () => api.importPost(lap, files()), async () => { waiting = b.importPost(lap, files()).then((r) => (second = r)); await Promise.race([waiting, new Promise((r) => setTimeout(r, 300))]) }))
    await waiting
    same([first.post.id === second!.post.id, [first.added, second!.added].sort(), (await lapsOf(api)).length, (await target.filesOf(first.post.id)).length, (await api.post(first.post.id)).media?.state], [true, [false, true], n + 1, 2, 'ready'], 'one lap taken in twice at once')
    return 'no room: nothing of it is left; twice at once: one lap, its two files'
  },

  async 'storage full half-way'(api, target) {
    if (!target.fullAfter || !target.records) return 'SKIP: the target cannot fill its storage or show what it holds'
    const like = (await lapsOf(api))[0]!, was = JSON.stringify(await target.records())
    let n = 0
    for (; ; n++) {
      const draft = await draftOf(api, like, 50, { track: { name: 'Half Way' }, key: 'half-way' }), full = target.fullAfter(n), error = await api.share(draft).then(() => null, (e: unknown) => e)
      full.mend()
      if (!error) break
      await refused(Promise.reject(error), 'unavailable', `a share with room for ${n} of its records`)
      same(JSON.stringify(await target.records()) === was, true, `what is there after room for ${n} records`)
      ok(!(await api.tracks()).some((t) => t.name === 'Half Way'), 'the track of a lap that was not kept')
    }
    ok(n >= 3, `it was kept with room for ${n} records`)
    same((await lapsOf(api)).filter((p) => p.track.name === 'Half Way').length, 1, 'laps, the same request with room for all')
    return `a lap, its telemetry, its new track and its key: all or none, with room for 0 to ${n} of them`
  },

  async 'a page closed half-way'(api, target) {
    if (!target.sweep || !target.orphan || !target.busy || !target.filesOf || !target.lose || !target.later) return 'SKIP: the target has no files of its own to clean up'
    const like = (await lapsOf(api))[0]!, share = () => sharing(api, like, secs(like.lapTimeS + 9), { video: true })
    const own = await share(), t = own.trace.t, figures = { bytes: 64, width: 64, height: 36, durationS: own.lapTimeS, fps: 30, t }
    await api.setMedia(own.id, { state: 'preparing', poster: new Blob(['poster'], { type: 'image/jpeg' }) })
    await api.setMedia(own.id, { state: 'ready', video: await target.clip(own.id, new Uint8Array(64)), ...figures })
    const half = await share(), lost = await share()
    await api.setMedia(lost.id, { state: 'ready', video: await target.clip(lost.id, new Uint8Array(64)), ...figures })
    await target.orphan('u-nobody', 'mp4')        // of no lap: closed between a file and its record
    await target.orphan(half.id, 'mp4')           // of a lap whose video was never finished
    await target.orphan('f-coming', 'mp4')        // another tab is taking this one in
    const free = await target.busy('f-coming'), left = async () => Object.fromEntries(await Promise.all([own.id, half.id, 'u-nobody', 'f-coming'].map(async (id, i) => [['own', 'half', 'nobody', 'coming'][i], (await target.filesOf!(id)).length])))
    same([await target.sweep(), await left()], [0, { own: 2, half: 1, nobody: 1, coming: 1 }], 'files that are just written')
    target.later(2 * HOUR)
    same([await target.sweep(), await left()], [2, { own: 2, half: 0, nobody: 0, coming: 1 }], 'files left behind, two hours later')
    free()
    same([await target.sweep(), await left()], [1, { own: 2, half: 0, nobody: 0, coming: 0 }], 'the one nobody holds any more')
    same(await target.sweep(), 0, 'files deleted by one more')
    // The other way round: a record whose file has gone is told so, and the lap stays.
    await target.lose(lost.id)
    const p = await target.open().post(lost.id)
    ok(p.media?.state === 'failed' && p.media.line && !p.media.video, `a lap whose file has gone: ${JSON.stringify(p.media)}`)
    same((await target.open().post(own.id)).media?.state, 'ready', 'a lap with its files')
    return 'files of no lap and of no finished video go after an hour; not one just written, not one another tab holds; a lap without its file says so'
  },

  async 'two tabs: best times'(_, target) {
    if (!target.own || !target.hold || !target.records) return 'SKIP: the target has no best times'
    const { updatePb } = target.own.pbs, put = (s: Session, date = 5) => updatePb(s, `${s.key}:1:${date}`, date), best = async () => (await target.records!())['pbs Old Ring'] as { timeS: number; sessionId: string; rows: { key: string; timeS: number }[] }
    same(await put(recording('GX01', [50])), { kind: 'pb' }, 'the first')
    // A slower one is written over a quicker one that came between.
    const slow = fine(await between(target, () => put(recording('GX02', [49.5], 2e11)), () => put(recording('GX03', [48], 3e11)), 'pbs'))
    let b = await best()
    same([b.timeS, b.sessionId, b.rows.map((r) => r.key).sort()], [48, 'GX03:1:5', ['GX01', 'GX02', 'GX03']], 'the best, whose it is, and a row for each')
    same(slow, { kind: 'behind', bestS: 48, gapS: 1.5 }, 'what the slower one is told')
    // The session that holds the best comes out slower when it is read again.
    same(await put(recording('GX03', [49], 3e11)), { kind: 'pb' }, 'still the quickest')
    same(await put(recording('GX03', [49.7], 3e11)), { kind: 'behind', bestS: 49.5, gapS: 49.7 - 49.5 }, 'slower than another one')
    b = await best()
    same([b.timeS, b.sessionId.split(':')[0], b.rows.length], [49.5, 'GX02', 3], 'the best after it')
    return 'two at once keep both rows and the quicker time; the holder read anew as slower gives way to the next'
  },

  async 'two tabs: a recording'(api, target) {
    if (!target.own || !target.hold || !target.records || !target.fullAfter) return 'SKIP: the target keeps no recordings'
    const { sessions, library, mine } = target.own, s = recording('GX01', [50, 49]), id = sessions.sessionId(s.key, file(s)[0]!.file), rec = async (k = id) => (await target.records!())[`sessions ${k}`] as { title?: string; lineMode?: string; sectorLines?: unknown[] } | undefined
    const open = (r = s) => sessions.remember(r, file(r), {})
    await open()
    fine(await between(target, () => open(), () => library.rename(id, 'A name'), 'sessions', true))
    same((await rec())?.title, 'A name', 'a name given while it was opened again')
    fine(await between(target, () => sessions.saveLines({ ...s, sectorLines: [[0, 0, 1, 1]] }, file(s)), () => library.rename(id, 'Another'), 'sessions', true))
    fine(await between(target, () => sessions.saveLineMode({ ...s, lineMode: 'delta' }, file(s)), () => library.rename(id, 'A third'), 'sessions', true))
    same([(await rec())?.title, (await rec())?.lineMode, (await rec())?.sectorLines?.length], ['A third', 'delta', 1], 'lines, a mode and two names')
    // Taken out in the library as its lines are saved: it stays out.
    fine(await between(target, () => sessions.saveLines({ ...s, sectorLines: [] }, file(s)), async () => library.remove((await sessions.listSessions())[0]!), 'sessions', true))
    same(Object.keys(await target.records()).filter((k) => k.endsWith(id)), [], 'a recording taken out')
    // Undo brings back what was there when it went.
    await open()
    let there = false     // whether there was still something to name
    const [r] = await sessions.listSessions(), gone = fine(await between(target, () => library.remove(r!), async () => { there = !!(await rec()); await library.rename(id, 'At the last') }, 'sessions', true))
    await library.putBack(gone)
    const now = await target.records()
    same([(await rec())?.title, `cache ${id}` in now], [there ? 'At the last' : undefined, true], 'a recording brought back')
    // Over quota: the oldest computed Session goes, no record does.
    for (let i = 2; i < 5; i++) await open(recording(`GX0${i}`, [50 + i]))
    const full = target.fullAfter(0, 'cache'), next = recording('GX09', [60])
    await open(next)
    full.mend()
    same((await rec(sessions.sessionId(next.key, file(next)[0]!.file)) as { cached?: boolean } | undefined)?.cached, false, 'the one there was no room for')
    const all = await target.records(), rows = Object.entries(all).filter(([k]) => k.startsWith('sessions ')) as [string, { id: string; cached: boolean }][]
    same(rows.map(([, x]) => [x.id, x.cached]), rows.map(([, x]) => [x.id, `cache ${x.id}` in all]), 'whether each record knows its Session is kept')
    same(rows.length, 5, 'records')
    // What a shared lap came from goes with the lap, though it is noted after the lap was shared.
    const like = (await lapsOf(api))[0]!, p = await sharing(api, like, 50)
    await target.open().remove(p.id)
    await mine.remember(s, 1, p.id, like.track.id)
    ok(!(`social from:${p.id}` in await target.records()), 'where a deleted lap came from is noted')
    return 'a name, lines, a mode and a removal at once: each is kept, nothing taken out comes back; Undo has the last name; a full storage costs Sessions, not records'
  },

  ...Object.fromEntries(SHAPES.map((shape): [string, Run] => [`written by ${shape.name}`, async (_, target) => {
    if (!target.own || !target.records) return 'SKIP: the target has no older builds'
    // What a sample lap is, without a look into the store: that would open it.
    const like = (await import('../../src/social/synthetic')).makeWorld().posts.find((p) => p.vehicleClass !== 'Other')!, was = await writeAsOf(shape, { like, now: Date.now() })
    const api = target.open(), { sessions, library, pbs } = target.own, laps = await agree(api, 'as it was found'), own = [...was.keys()].filter((k) => k.startsWith('social post:')).map((k) => k.slice(12))
    same(own.filter((id) => !laps.some((p) => p.id === id)), [], 'laps of an older build that are not there')
    for (const id of own) { await api.comments(id); await api.telemetry(id); await api.challengesOf(id) }
    await Promise.all([api.activity(), api.goals(), api.rivals(), api.clubs(), api.challenges(), api.saved(), api.lessons(), api.reports(), api.hidden(), api.explore(), api.progress((await api.me())!.handle)])
    // Every kind of change over it, and no record of the older build is lost by them.
    await api.like(like.id, !(await api.post(like.id)).likedByMe)
    const mine = own.find((id) => id.startsWith('u-'))
    if (mine) { await api.editPost(mine, { caption: 'edited since' }); await api.setVisibility(mine, 'private'); await api.comment(mine, 'said since') }
    await api.setPrivacy({ comments: 'followers' })
    for (const r of await sessions.listSessions()) {
      await library.look(r)
      await library.rename(r.id, 'named since')
      const { session: s } = (await sessions.loadCached(r.id))!
      await sessions.saveLines({ ...s, sectorLines: [[1, 1, 2, 2]] }, [{ name: r.name, file: new File([new Uint8Array(1000)], r.name, { lastModified: 5 }) }])
      await library.putBack(await library.remove((await sessions.listSessions()).find((x) => x.id === r.id)!))
    }
    const behind = await pbs.updatePb(recording('GX990000', [90], 9e11), 'GX990000:1:5', 5), all = await target.records(), kept = all['pbs Old Ring'] as { timeS: number; rows: unknown[] }
    same([kept.timeS, behind!.kind], [(was.get('pbs Old Ring') as { timeS: number }).timeS, 'behind'], 'the best time')
    ok(kept.rows.length >= 2, 'a row for each recording')
    const like1 = `social like:${like.id}`
    same([...was.keys()].filter((k) => k !== like1 && !(k in all)), [], 'records of the older build that are gone')
    for (const [k, r] of Object.entries(all)) if (k.startsWith('sessions ')) same([(r as { title: string }).title, (r as { sectorLines: unknown }).sectorLines], ['named since', [[1, 1, 2, 2]]], k)
    if (mine) { await api.remove(mine); same(Object.keys(await target.records()).filter((k) => k.endsWith(`:${mine}`)), [], 'what is left of a lap that was deleted') }
    return `${was.size} records of a database of version ${shape.version}: read, changed and none lost`
  }])),
}
