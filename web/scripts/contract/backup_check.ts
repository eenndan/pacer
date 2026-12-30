/// <reference types="node" />
// WEB-164: nothing the app keeps is left out of a restore without a word. Every field of every kind (backup.ts, held to the types) goes through
// what a restore lets in (backupCheck.ts), and every name in localStorage is a setting it knows or on the list. Exit 0: all held.
//
//   cd web && npx tsx scripts/contract/backup_check.ts

import { readFileSync, readdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PlainMark } from '../../src/compare/plain'
import type { Kept } from '../../src/compare/plainKept'

// The modules bring their looks along.
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) })
Object.assign(globalThis, { self: globalThis, location: { search: '', hash: '' }, document: { title: '' }, ResizeObserver: class {}, devicePixelRatio: 1, matchMedia: () => ({ addEventListener: () => {} }), addEventListener: () => {} })   // what they ask a page for as they load
const { AS_RECORDS, LEFT, LEFT_SETTINGS, SAMPLES, lostIn, names, paths } = await import('./backup'), { FIELDS, SETTINGS, record } = await import('../../src/social/backupCheck')
let bad = 0
const fail = (line: string) => { bad++; console.log(`FAIL ${line}`) }

for (const [kind, v] of Object.entries(SAMPLES)) {
  for (const p of lostIn(kind, v)) fail(`${kind}: a restore loses ${p || 'all of it'}. Take it in backupCheck.ts, or say in LEFT (backup.ts) why not`)
  for (const p of Object.keys(LEFT[kind] ?? {})) if (!paths(v).has(p)) fail(`${kind}: ${p} is on the list and in no record`)
  if (FIELDS[kind] !== names(v)) fail(`${kind}: FIELDS in backupCheck.ts has '${FIELDS[kind]}', and the records have '${names(v)}'`)
}
for (const k of Object.keys(FIELDS)) if (!(k in SAMPLES)) fail(`${k}: no record of it in backup.ts`)

// WEB-187: a track named before a name was cleaned comes back, under the clean one.
{
  const was = 'Our\u200b field', got = record({ id: `circuit:${was}`, circuit: { name: was, centroid: [50, 14], start: [[50, 14], [50, 14.0001]], savedAt: 5 } }) as { id: string; circuit: { name: string } } | null
  if (got?.id !== 'circuit:Our field' || got.circuit.name !== 'Our field') fail(`a saved track with an unseen character in its name: ${JSON.stringify(got)}`)
}

// WEB-283: a field of a setup that does not hold costs itself, not the lap; a weight nobody was chosen for is its driver's alone; one of a newer build is told.
{
  const { lap, strange } = await import('../../src/social/backupCheck'), one = SAMPLES.lap as { post: Record<string, unknown> }, { source: _, by: __, ...own } = one.post, of = (setup: unknown) => JSON.stringify(lap({ ...one, post: { ...own, id: 'u-1', setup } })?.post.setup)
  for (const [setup, want] of [[undefined, undefined], [null, undefined], ['x', undefined], [{ weightKg: 1e9, kartType: 'Gearbox' }, { kartType: 'Gearbox' }], [{ tyres: { n: 2, of: 'laps', x: 1 }, weightKg: '9' }, { tyres: { n: 2, of: 'laps' } }], [{ weightKg: 160 }, { weightKg: 160, weightFor: 'private' }],
    [{ weightKg: 160, weightFor: 'all' }, { weightKg: 160, weightFor: 'private' }], [{ weightFor: 'public' }, undefined], [{ kartType: 'Hydrogen', weightKg: 160, weightFor: 'public' }, { weightKg: 160, weightFor: 'public' }]]) if (of(setup) !== JSON.stringify(want)) fail(`a setup of ${JSON.stringify(setup)} comes back as ${of(setup)}`)
  if (!strange('lap', { ...one, post: { ...own, setup: { heightCm: 180 } } }) || strange('lap', one)) fail('a field of a setup that only a newer build knows is not told')
}

// WEB-235: a stranger may have written the file. What the community's features keep comes back whole, and anything else than that does not.
{
  const { SHAPES, atTracks, shaped } = await import('../../src/community/shape'), at = 5, by = 'me', drawing = { v: 1, at: 0.4, holdS: 2, layers: [{ postId: 'u-1', clipS: 3, shapes: [{ k: 'pen', p: [[0.1, 0.1], [0.5, 0.5]], c: 'a', w: 0.009 }, { k: 'text', at: [0.2, 0.2], s: 'late', c: 'white' }] }] }
  const note = { atM: 5, toM: 9, id: 'n1', text: 'Later', mark: { shape: 'ring', x: 1, y: 2 }, drawing }, lap = { kind: 'lap', postId: 's1', at: { atM: 3 } }, side = { id: 'u-1', at, s: 50 }
  const talk = { v: 1, ms: 9000, first: { f: 0, playing: false, rate: 1, lock: 'place', span: [0, 1], look: { view: 'side', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'br', big: 0 }, zoom: { k: 1, x: 0, y: 0 } }, ink: [] }, events: [{ at: 5, f: 0.1, playing: true }, { at: 9, f: 0.2, ink: [0] }], ink: { ...drawing, layers: [{ ...drawing.layers[0], shapes: [drawing.layers[0]!.shapes[0]] }] }, words: 'Brake later', sound: 'audio/webm' }
  const KEPT: Record<string, object> = {
    'session-cards': { id: 'me|our field', by, at, name: 'Our field', trackId: 'q', home: [51.501, -0.142], corners: [{ id: 'c1', n: 4, left: true, at, auto: true, words: 'Wait', tip: 'Brake ~5 m later: ~28 m before the apex.', pair: { vs: 's1', own: 'rec:ab.3', apex: 0.4, here: 0.41 }, base: { cid: 4, direction: 1, enter: 0.38, exit: 0.44, median: 4.2, best: 3.9, iqr: 0.1, n: 9, of: 10, fp: 'GX010001:9:5', date: '2026-06-01', startMs: 5, lapTotal: 900, rotation: 1, verified: true, degraded: false } }, { id: 'c2', n: 6, left: false, at, words: 'Mine', spot: 0.6 }] },
    'my-drivers': { id: 'me|s-5', by, of: 's-5', at },
    analyses: { id: 'an-1', by, a: 'u-1', b: 's1', title: 'C4', text: 'x', notes: [note], at, visibility: 'public', answers: 'an-2', editedAt: at, talk, more: ['s2', 's3'], standsM: 172.4 }, 'analysis-likes': { id: 'me|~a.1', by, of: '~a.1', at }, 'analysis-saves': { id: 'me|an-1', by, of: 'an-1', at }, 'analysis-talk': { id: 'at-1', by, of: 'an-1', text: 'Yes', at, atM: 4 },
    sets: { id: 'co-1', by, title: 'Wet', about: '', visibility: 'private', at }, 'set-items': { id: 'co-1|s1', by, set: 'co-1', post: 's1', note: 'x', at }, 'place-reactions': { id: 'me|s1|3', by, postId: 's1', atM: 80, what: 'fire', at }, reactions: { id: 'me|comment:~q.s1.2', by, of: 'comment:~q.s1.2', what: 'how', at }, 'comment-more': { id: 'c-1', by, toM: 9, vs: 's2', drawing, answered: false },
    'friend-letters': { id: 'me|f-1', by, post: 'f-1', ref: 'f-2', at, note: 'Hi', drivenOn: '2026-12-20', answers: 'u-1', analysis: { title: 'C4', text: '', a: 'f-1', b: 'u-1', notes: [note], talk } }, 'friend-sent': { id: 'me|f-1', by, of: 'u-1' }, 'friend-more': { id: 'me|f-1', by, seed: 7, sentMs: 50123, out: 'saved', seen: at }, 'friend-same': { id: 'me|f:dan:Dan#7', by, as: 'f:dan:Dan' },
    'friend-talks': { id: `me|x-${'a'.repeat(32)}`, by, at, talk: `x-${'a'.repeat(32)}`, people: [{ handle: 'anna', name: 'Anna', avatarSeed: 1 }], turns: [{ id: `t-${'b'.repeat(32)}`, by: 0, at, note: 'Hi', lap: 'f-1', analysis: { title: 'C4', text: '', a: 'f-1', b: 'u-1', notes: [note], talk }, out: 'sent', more: '{}' }] },
    stories: { id: 'st-1', by, at, poll: { ask: 'Who?', a: lap, b: { kind: 'compare', a: 's1', b: 's2' }, votes: [1, 2] } }, votes: { id: 'me|st-1', by, of: 'st-1', side: 1 }, highlights: { id: 'hl-1', by, title: 'Best', stories: ['st-1'], at },
    'review-asks': { id: 'rq-1', by, postId: 'u-1', vs: 's1', ask: 'Where?', corners: [3], people: ['s-1'], clubId: 'c', anyone: true, at, closed: true }, reviews: { id: 'rv-1', by, a: 'u-1', b: 's1', talk, of: 'rq-1', at, first: 3, summary: 'x', notes: [{ atM: 1, toM: 2, id: 'rv-1-0', kind: 'try', text: 'x', done: true }] }, 'review-marks': { id: 'me|rv-1', by, of: 'rv-1', at },
    threads: { id: 'th-1', by, people: ['s-1'], name: 'Us', at }, messages: { id: 'ms-1', by, thread: 'th-1', at, text: 'Hi', attach: { kind: 'duel', id: 'du-1' }, replyTo: 'ms-0', deleted: true }, 'thread-marks': { id: 'me|th-1', by, thread: 'th-1', seen: at, muted: true, left: at, accepted: true },
    duels: { id: 'du-1', by, to: 's-1', trackId: 't', vehicleClass: 'Junior', conditions: 'Dry', format: 'improved', days: 7, askedAt: at, answer: { at, yes: true }, result: { from: side, to: null, scores: [0.2, null], starts: [50, null], winner: 'from', corners: { from: 1, to: 2, level: 3 } }, drove: 1 }, 'duel-talk': { id: 'dw-1', by, duelId: 'du-1', text: 'x', at },
    days: { id: 'dy-1', by, at, trackId: 'q', from: at }, 'day-asks': { id: 'dy-1 s-1', by, at, day: 'dy-1', user: 's-1' }, 'day-laps': { id: 'dy-1 l-1', by, at, day: 'dy-1', lap: 'l-1', within: false }, 'day-words': { id: 'dw-1', by, at, day: 'dy-1', text: 'Again' },
    'club-days': { id: 'cd-1', by, at, club: 'c-1', day: 'q~Senior~Dry~2026-12-20~2026-12-21', title: 'Sunday' }, 'club-corners': { id: 'c-1|3', by, at, club: 'c-1', week: 3, track: 'q', vehicleClass: 'Senior', corner: 4 }, 'club-notes': { id: 'cn-1', by, at, club: 'c-1', track: 'q', vehicleClass: 'Senior', corner: 4, text: 'Later' },
    'club-guests': { id: 'c-1|f:anna:Anna', by, at, club: 'c-1', user: 'f:anna:Anna' }, 'club-covers': { id: 'c-1', by, at, track: 'q' },
    guesses: { id: 'me w3', by, week: 3, a: 's1', b: 's2', quicker: 'a', corner: 4 },
  }
  const sorted = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x)), is = (c: string, v: unknown) => shaped({ c, v }, by)?.v
  for (const c of Object.keys(SHAPES)) if (!KEPT[c]) fail(`${c}: no record of it here`)
  let wrong = 0
  for (const [c, v] of Object.entries(KEPT)) {
    if (sorted(is(c, v)) !== sorted(v)) fail(`${c}: a restore makes ${sorted(is(c, v))} of ${sorted(v)}`)
    if (sorted(is(c, { ...v, html: '<b>', url: 'https://x' })) !== sorted(v)) fail(`${c}: what nobody named is kept`)
    if (shaped({ c, v: { ...v, by: 's-1' } }, by)) fail(`${c}: somebody else's is taken for one's own`)
    // Any field another thing than it is: refused, or the field alone is gone.
    for (const k of Object.keys(v)) for (const x of [{}, [], [[]], 1e300, -1, null, 'x'.repeat(1e5), { toString: 1 }]) { const got = is(c, { ...v, [k]: x }); wrong++; if (got && sorted((got as unknown as Record<string, unknown>)[k]) === sorted(x) && !(Array.isArray(x) && !x.length)) fail(`${c}: ${k} may be ${sorted(x).slice(0, 40)}`) }
  }
  // WEB-268: a talk in a message is over the comparison it brings, in a review over two laps; anywhere else there is none.
  const pair = { kind: 'compare', a: 'u-1', b: 's1', at: { atM: 3, toM: 9 }, more: ['s2'], standsM: 4.5 }, { deleted: _, ...sent } = KEPT.messages as { deleted: boolean }, spoken = { ...sent, attach: pair, talk }, { a: _a, ...half } = KEPT.reviews as { a: string }, { talk: _t, ...mute } = KEPT.reviews as { talk: object }
  if (sorted(is('messages', spoken)) !== sorted(spoken)) fail('a talk in a message does not come back')
  for (const [what, c, v] of [['in a deleted message', 'messages', { ...spoken, deleted: true }], ['over a duel', 'messages', { ...spoken, attach: { kind: 'duel', id: 'du-1' } }], ['over nothing', 'messages', { ...sent, attach: undefined, talk }], ['in a review, over one lap', 'reviews', half], ['in a review, over a lap and itself', 'reviews', { ...KEPT.reviews, b: 'u-1' }], ['of no words or sound, over two laps', 'reviews', mute]] as const) if (is(c, v)) fail(`a talk ${what} is let in`)
  if ((is('messages', { ...KEPT.messages, at: 9e12, text: 'An\u202ena' }) as unknown as { at: number; text: string }).at > Date.now()) fail('a message of tomorrow stands above all')
  if ((is('messages', { ...KEPT.messages, text: 'An\u202ena' }) as unknown as { text: string }).text !== 'Anna') fail('a sign that turns the text about is kept')
  { const { result: _, ...on } = KEPT.duels as { result: object; drove: number }; if ('drove' in (is('duels', on) as object)) fail('a duel that runs says its opponent has driven, and those laps are in no backup') }
  // WEB-256: what a club keeps at a track goes with it, and nothing else changes.
  const went = (v: object) => JSON.stringify(atTracks(v, new Map([['q', 'q2'], ['t', 'q2']]))), days = KEPT['club-days'] as { day: string }
  for (const k of ['days', 'club-days', 'club-corners', 'club-notes', 'club-covers', 'duels']) { const v = JSON.stringify(KEPT[k]); if (went(KEPT[k] as object) !== v.replace(/"[qt]"/, '"q2"').replace('"q~', '"q2~')) fail(`${k}: not at the track that is here`) }
  if (!days.day.startsWith('q~') || went(KEPT['club-guests'] as object) !== JSON.stringify(KEPT['club-guests'])) fail('a record with no track is changed')
  if (shaped({ c: 'later-kind', v: {} }, by) !== undefined || shaped({ c: '__proto__', v: {} }, by) !== null) fail('a collection nobody knows')
  const used = new Set(readdirSync(fileURLToPath(new URL('../../src', import.meta.url)), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).flatMap((f) => { const s = readFileSync(join(fileURLToPath(new URL('../../src', import.meta.url)), f), 'utf8'); return [...s.matchAll(/\bcollection<.*?>\(('[a-z-]+'|[A-Z]+)\)/g)].map(([, n]) => (n!.startsWith("'") ? n!.slice(1, -1) : new RegExp(`${n} = '([a-z-]+)'`).exec(s)![1]!)) }))
  // Which badges are hidden says nobody's `by`, so no backup has it.
  for (const c of used) if (c !== 'badge-off' && !SHAPES[c]) fail(`${c}: the community keeps it and a restore does not know its shape (community/shape.ts)`)
  if (used.size < 20) fail(`only ${used.size} collections found in the source`)
}
// Nor does it bring somebody who speaks for whoever is here: a friend, or a sample driver.
{
  Object.assign(globalThis, { IDBKeyRange: { upperBound: () => null } })
  const { plan } = await import('../../src/social/backup'), was = { id: 'f:anna:Anna', handle: 'anna_2', name: 'Anna', avatarSeed: 1, homeTrackId: null, bio: '' }, track = (SAMPLES.track as { track: object }).track, base = (SAMPLES.lap as { post: object }).post
  const post = (id: string, by: object) => ({ post: { ...base, id, by, media: undefined, holder: undefined } }), here = { recordings: [], best: [], settings: new Map(), marked: [], tracks: [track], handles: ['anna', 'bo'], torn: new Set(), recs: [{ id: 'post:f-0', ...post('f-0', was) }] }
  const held = { made: 0, community: [], recs: new Map([['profile', { id: 'profile', user: { ...was, id: 'me', handle: 'bo' } }]]), recordings: new Map(), best: new Map(), settings: new Map(), marked: new Map(), files: new Map(), parts: [], counts: {}, bad: 0, strange: 0, bytes: 0, laps: new Map([['f-1', post('f-1', { ...was, handle: 'x', name: 'Mallory' })], ['f-2', post('f-2', { ...was, id: 'f:bo:Bo', handle: 'bo', name: 'Bo' })]]) }
  const puts = (plan(here as never, held as never, false, () => false).writes as { put?: { post?: { by: { handle: string; name: string } }; user?: { handle: string } } }[]).flatMap((x) => (x.put?.post ? `${x.put.post.by.handle} ${x.put.post.by.name}` : x.put?.user ? x.put.user.handle : []))
  if (puts.sort().join() !== 'anna_2 Anna,bo_2 Bo,bo_3') fail(`who comes back out of a backup: ${puts}`)
  // WEB-261: all four rules of the privacy sheet are held against those here; and which track here is the file's is told, for a duel at it.
  const rules = { visibility: 'public', comments: 'everyone' }, more = { ...rules, compare: 'nobody', messages: 'nobody' }, told = (now: object, then: object) => plan({ ...here, recs: [{ id: 'privacy', privacy: now }] } as never, { ...held, laps: new Map(), recs: new Map([['privacy', { id: 'privacy', privacy: then }]]) } as never, false, () => false).differ.length
  if (told(rules, more) !== 1 || told(more, more) !== 0 || told(more, rules) !== 0) fail('a restore says nothing of who may compare and write, or asks for nothing')
  const ring = { ...track, name: 'Ring', lengthM: 628, outline: Array.from({ length: 100 }, (_, i) => [100 * Math.cos(i / 15.9), 60 * Math.sin(i / 15.9)]) }, twin = { ...ring, id: 'u-twin' }, moved = plan({ ...here, tracks: [], recs: [{ id: 'track:u-twin', track: twin }] } as never, { ...held, laps: new Map(), recs: new Map([['track:u-old', { id: 'track:u-old', track: { ...ring, id: 'u-old' } }]]) } as never, false, () => false)
  if (moved.tracks.get('u-old') !== 'u-twin') fail('a track that is here under another id is not told of')
}

// SRV-23: marks on videos without telemetry. A file may be anybody's, or an older one that has none; what is here stays, and no more are kept than there is room for.
{
  const { film } = await import('../../src/social/backupCheck'), { open, plan } = await import('../../src/social/backup'), { head, part, write } = await import('../../src/social/backupFile'), { MOST, keyOf } = await import('../../src/compare/plainKept')
  const one = SAMPLES.film as Kept, [a, b] = one.marks as [PlainMark, PlainMark], more = (n: number): Kept => ({ ...one, name: `${n}.mov` })
  for (const [what, v] of Object.entries({ 'no marks': { marks: [] }, 'one place twice': { marks: [a, a] }, 'a later place earlier': { marks: [a, { ...b, t: 1 }] }, 'a place off the lap': { marks: [{ ...a, at: 2 }] }, 'no time': { marks: [{ ...a, t: null }] }, 'five turns': { turn: 5 }, 'a name that turns the line about': { name: 'a\u202evom.exe' }, 'no lap': { lap: '<b>' }, 'half a byte': { size: 1.5 }, 'a thousand marks': { marks: Array(1000).fill(a) } })) if (film({ ...one, ...v })) fail(`marks on a video, ${what}: taken`)
  const file = async (...rows: unknown[]) => { const { blob } = await write((async function* () { yield head(); yield part('RECS', JSON.stringify([['made', 5], ...rows])); yield part('END ') })(), null, () => {}, new AbortController().signal); return open(blob!, () => {}, new AbortController().signal) }
  const here = (marked: Kept[]) => ({ recordings: [], best: [], recs: [], settings: new Map(), marked, tracks: [], handles: [], torn: new Set<string>() }), does = (h: Awaited<ReturnType<typeof file>>, is: Kept[], take = false) => { const p = plan(here(is), h, take, () => false); return `${p.marked.map((k) => k.name)} ${p.differ} ${p.out}` }
  const old = await file(), h = await file(['film', one], ['film', { ...one, marks: [] }]), moved = { ...one, marks: [a, { ...b, t: 22 }] }
  if (old.bad || old.strange || old.marked.size || does(old, [one]) !== '  0') fail('an older backup, without marks on videos')
  if (h.bad !== 1 || h.strange || h.marked.get(keyOf(one))?.marks[1]?.t !== b.t) fail(`marks on a video in a backup: ${h.bad} left out, ${h.strange} new`)
  for (const [what, got, want] of [['none here', does(h, []), `${one.name}  0`], ['the same here', does(h, [one]), '  0'], ['others here', does(h, [moved]), ' the marks on a video without telemetry 0'], ["the backup's taken", does(h, [moved], true), `${one.name} the marks on a video without telemetry 0`], ['no room', does(h, Array.from({ length: MOST }, (_, i) => more(i))), '  1']]) if (got !== want) fail(`marks on a video, ${what}: '${got}' and not '${want}'`)
}

const src = fileURLToPath(new URL('../../src', import.meta.url)), kept = new Set<string>(), files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(join(src, f), 'utf8')] as const)
for (const [f, s] of files) {
  for (const [, arg] of s.matchAll(/(?:local|session)Storage\.setItem\(([^,]+),/g)) {
    const name = /^['"`](.*)['"`]$/.exec(arg!)?.[1] ?? [s, ...files.map(([, t]) => t)].map((t) => new RegExp(`\\b${arg} = '(pacer[^']+)'`).exec(t)?.[1]).find(Boolean)
    if (name) kept.add(name)
    // DuelPage's: which duel's end was told of in this tab (sessionStorage). The composer's: what is typed and not sent, in this tab.
    // store.ts's: a draft for the moment until its record is written (atOnce), which is in no backup either.
    // draft.ts's: half a comment, one's own words in this tab alone (sessionStorage). No part of a backup, as half a message is none: it is gone with the tab, and signing out ends it.
    else if (!(f.endsWith('backup.ts') && arg === 'k') && !(f.endsWith('DuelPage.tsx') && arg === 'key') && !(f.endsWith('messages/Composer.tsx') && arg === 'KEY + id') && !(f.endsWith('CardPage.tsx') && arg === 'DRAFT + id') && !(f.endsWith('social/draft.ts') && arg === 'PRE + key') && !(f.endsWith('community/store.ts') && arg === 'key(v.id)')) fail(`${f}: localStorage gets a name this check can't read: ${arg}`)
  }
}
for (const n of kept) if (!(n in SETTINGS) && !(n in LEFT_SETTINGS) && !((AS_RECORDS[n] ?? '') in SAMPLES)) fail(`${n}: in localStorage, and neither in SETTINGS (backupCheck.ts) nor in LEFT_SETTINGS (backup.ts)`)
console.log(bad ? `${bad} failed` : `a restore: ${Object.keys(SAMPLES).length} kinds of record with ${Object.values(SAMPLES).reduce((n, v) => n + paths(v).size, 0)} fields, ${kept.size} names in localStorage: each is kept or on the list`)
process.exit(bad ? 1 : 0)
