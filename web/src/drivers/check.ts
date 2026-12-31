// What the page of one's own drivers says, and where a review begins (SRV-97.9, SRV-97.10): npm run check -- mine
import type { BesideRow, MyBest, MyDriver, MyTold, Thread, Review, ReviewRequest } from '../community/types'
import type { Between } from '../messages/between'
import { asked } from '../messages/asked'
import { across, againstSaid, becameSaid, dated, daysIn, gapSaid, heldOf, heldTo, saidThere, turned, verdictOf } from '../reviews/since'
import { type Draft, laid, met } from '../reviews/laid'
import type { LapPost } from '../social/contracts'
import { beginsAt, cornersAt, factsIn, namedAll, topOf } from '../reviews/facts'
import { nearer } from '../compare/say'
import type { CornerRow } from '../social/learn'
import { keepLines } from '../compare/apart'
import { type DayLap, daySaid, daysOf, firstAlike, lastSaid, sinceSaid, wayOf } from '../social/came'
import { behindSaid, placesOf, rowsAt } from './words'
import { does, withWhom } from './does'
import { daySaid as whenSaid, dueOf, headOf, nowOf } from './now'
import type { Told } from './told'
import { askedBack, waiting, type Still } from './waiting'
import type { Spot } from '../messages/places'

let bad = 0
const same = (is: unknown, should: unknown, what: string): void => { if (JSON.stringify(is) !== JSON.stringify(should)) { bad++; console.log(`FAIL ${what}: ${JSON.stringify(is)}, not ${JSON.stringify(should)}`) } }
const lap = (id: string, lapTimeS: number, day = 1, conditions = 'Dry', hour = 12): DayLap => ({ id, lapTimeS, createdAt: new Date(2026, 5, day, hour).getTime(), conditions }) as DayLap
const best = (track: string, laps: DayLap[], cls = 'Senior'): MyBest => ({ track: { id: track, name: track }, vehicleClass: cls as MyBest['vehicleClass'], laps })
const driver = (id: string, ...bests: MyBest[]): MyDriver => ({ user: { id, handle: id, name: id } as MyDriver['user'], bests })

const a = driver('a', best('X', [lap('a1', 51)])), b = driver('b', best('X', [lap('b1', 50.5)]), best('Y', [lap('b2', 40, 9)])), c = driver('c'), all = [a, c, b]
same(placesOf(all).map((p) => [p.name, p.n]), [['X', 2], ['Y', 1]], 'first where most of them drive')
same(rowsAt(all, 'X Senior').map((r) => r.d.user.id), ['b', 'a', 'c'], 'the quickest first, and who has no lap there last')
same(placesOf([driver('a', best('X', [lap('1', 9)]), best('X', [lap('2', 9)], 'Junior'))]).length, 2, 'a class of its own is a board of its own')
/** Laps whose lines are read, and say nothing. */
const way = (...l: DayLap[]) => { for (const x of l) for (const y of l) if (x !== y) keepLines(x.id, y.id, 0); return wayOf(l)! }, plain = (x: string | null) => x?.replaceAll('\u00a0', ' ') ?? null, says = (...l: DayLap[]) => [plain(sinceSaid(way(...l)).says), plain(lastSaid(way(...l)))], FAR = ', as far as GPS can tell', on = (l: DayLap) => way(l).first.on, d1 = on(lap('x', 1, 1)), d2 = on(lap('x', 1, 12)), d3 = on(lap('x', 1, 24))
keepLines('n', 'o', 0)
same(plain(behindSaid(way(lap('n', 50.5)), way(lap('o', 50)), 'Mia')), '0.500 s behind Mia', 'how far behind')
same(/too close for GPS/.test(behindSaid(way(lap('n', 50.01)), way(lap('o', 50)), 'Mia')), true, 'a distance too near to tell says so')
// How far somebody came (social/came.ts): the month of web/docs/walks/2026-12-28-better-now-tasks.md.
const mia = [lap('m0', 40.435, 1, 'Dry', 11), lap('m1', 40.108, 1), lap('m2', 39.769, 12), lap('mw', 42.73, 18, 'Wet'), lap('m3', 39.564, 24), lap('m4', 39.997, 24, 'Dry', 13)]
same(says(...mia), [`Best day, ${d3}: 0.544 s quicker than on ${d1}, the first day`, `Last time, ${d3}: 0.205 s quicker than on ${d2}`], 'from the best of the first day, not its slower lap')
same(firstAlike(mia)?.id, 'm1', 'and one\'s own page has the same one')
same(says(lap('1', 40.277, 1), lap('2', 40.326, 12), lap('3', 40.251, 24)), [`No quicker than on ${d1}, the first day${FAR}`, `Last time, ${d3}: as quick as on ${d1}${FAR}`], 'too near to tell is no way')
same(says(lap('w', 42.409, 1, 'Wet'), lap('2', 39.184, 12), lap('3', 39.152, 24)), [`No quicker than on ${d2}, the first dry day (${d1} was wet)${FAR}`, null], 'rain against dry is none')
same(says(lap('1', 40.576, 1), lap('2', 39.696, 12), lap('3', 39.991, 24)), [`Best day, ${d2}: 0.880 s quicker than on ${d1}, the first day`, `Last time, ${d3}: 0.295 s slower than on ${d2}`], 'and the last day may be slower')
same([says(lap('1', 40, 1)), says(lap('1', 40, 1), lap('w', 45, 12, 'Wet')), says(lap('1', 40, 1), lap('2', 41, 12))], [['One day here so far', null], ['Only one day here in the dry so far', null], [`No quicker since ${d1}, the first day`, null]], 'with little to go by')
same(says(lap('1', 40, 1), lap('2', 39, 12), lap('3', 38.5, 20), lap('w', 45, 24, 'Wet'))[1]?.startsWith('Last dry day, '), true, 'the last dry day is not the last time where it has rained since')
same(says(lap('p1', 40, 1), lap('p2', 39.6, 12), { ...lap('p3', 39.55, 24), levelS: 0.5 } as DayLap)[0], `${d2}: 0.400 s quicker than on ${d1}, the first day`, 'a best of a poor clock hides no day that is surely quicker, and that day is not called the best')
same(says(lap('w', 45, 1, 'Wet', 10), lap('2', 40, 1, 'Dry', 15), lap('3', 39, 12))[0], `Best day, ${d2}: 1.000 s quicker than on ${d1}, the first day`, 'a day that began wet and dried is not called wet')
same(sinceSaid(wayOf([lap('u1', 40, 1), lap('u2', 39, 12)])!).moved, false, 'and nobody is quicker by lines that were not read')
same(daysOf([lap('n1', 40, 3, 'Dry', 23), lap('n2', 39, 4, 'Dry', 0)]).length, 2, 'before and after midnight are two days')
{ const at = (d: number) => new Date(2026, 5, d, 12).getTime(), q = { id: 'q', conditions: 'Dry' }, all = [lap('q', 41, 1), lap('s0', 40.2, 8), lap('s1', 39.7, 10), lap('s1b', 39.9, 10), lap('s2', 39.8, 20), lap('sw', 45, 21, 'Wet')], held = (of: { id: string; conditions: string }, d: number, laps = all) => { const h = heldTo(laps, of, at(d)); return [h.was, h.since.map((l) => l.id).join(), h.other] }
  same([held(q, 5), held(q, 15), held(q, 22)], [['q', 's0,s1,s2', undefined], ['q', 's2', undefined], ['q', '', undefined]], 'the best of each of the last days since, and none since the last lap')
  same([held({ id: 'sw', conditions: 'Wet' }, 21.5, [...all, lap('s3', 39.5, 28)]), held(q, 20.5), held(q, 20.5, [lap('w0', 46, 2, 'Wet'), ...all])], [['s2', 's3', 'Dry'], ['q', '', 'Wet'], ['w0', 'sw', 'Wet']], 'said of a lap in the rain it is held against the last dry day before; only in the rain since, and with a wet day before')
  const list = (more: object, laps = all) => { const h = heldOf({ id: 'v', at: at(16), from: at(5), first: 4, lap: 'q', weather: 'Dry', track: 'X', vehicleClass: 'Senior', ...more } as MyTold, [best('X', laps)]); return [h.was, h.since.join()] }
  same([list({ since: 's1' }), list({}), list({ other: 'Wet' }), list({ other: 'Wet' }, [lap('w0', 46, 2, 'Wet'), ...all])], [['q', 's0,s1,s2'], ['q', ''], ['q', ''], ['w0', 'sw']], 'the list of one’s drivers says it of the same laps as Progress')
  same([list({ since: 's1' }, [...all, lap('old', 39.1, 19)]), list({ since: 'gone' }), list({ since: 's1', from: undefined, weather: undefined })], [['q', 's0,s1,s2'], ['q', 'gone'], ['q', 's1']], 'a quicker one that the server does not count was driven before; and what an older server says is enough')
  same([across([]), across([{ dMs: -160, levelMs: 140 }]), across([{ dMs: -160, levelMs: 140 }, { dMs: -138, levelMs: 140 }])].map((x) => x && [x.dMs, Math.round(x.levelMs)]), [undefined, [-160, 140], [-149, 121]], 'what one day showed is not taken back by the next, a few hundredths off')
  const said = (since: boolean, row?: [number, number], other?: 'Wet') => plain(becameSaid({ since, other, row: row && { dMs: row[0], levelMs: row[1] } }).says)
  same([said(true, [-352, 100]), said(true, [140, 100]), said(true, [-90, 100]), said(true), said(false, undefined, 'Wet'), said(false)], ['0.35 s quicker there since', '0.14 s slower there since', 'not sure yet: 0.09 s quicker there', 'no telling: GPS was not good enough there', 'here since only in the wet', 'no lap you can see here since'], 'what became of an advice, and that rain is no answer') }
{ const of = (n: number, dMs: number, levelMs = 145) => { const x = becameSaid({ since: true, n, weather: 'Dry', row: { dMs, levelMs } }); return [plain(x.says), plain(x.more), x.state] }, day = (on: string, dMs: number, levelMs = 145) => ({ on, dMs, levelMs })
  same([of(1, -90), of(2, 3), of(3, -90), of(4, 40), of(5, -150)], [['not sure yet: 0.09 s quicker there', 'GPS can tell from 0.15 s there. One more dry day says more.', 'unsure'], ['as quick as before there so far', 'GPS can tell from 0.15 s there. One more dry day says more.', 'unsure'],
    ['no gain there in 3 dry days since', '0.09 s quicker on the whole; GPS can tell from 0.15 s there.', 'none'], ['no gain there in 4 dry days since', '0.04 s slower on the whole; GPS can tell from 0.15 s there.', 'none'], ['0.15 s quicker there since', '', 'moved']], 'not sure says from how much on it is and what would make it so; from the third day on nothing came of it')
  const over = (...d: number[]) => { const v = verdictOf(d.map((x) => day('', x)))!; return [v.dMs, becameSaid({ since: true, n: d.length, row: v }).state] }
  same([over(-120, -120, -120), over(-300, -20, -190), over(-20, -30, -300, -290), over(-20, 10, -40), over(-200, -10, -210), over(-160, 40)], [[-120, 'moved'], [-170, 'moved'], [-295, 'moved'], [-17, 'none'], [-140, 'moved'], [-60, 'unsure']], 'three small gains are one, what came late is not hidden by the first weeks, and no gain rests on all the days')
  same([daysIn([day('a', -300), day('b', -300), day('c', -300)]), daysIn([day('a', -120), day('b', -120), day('c', -120)]), daysIn([day('a', -300)]), daysIn([])], [2, 3, 1, 0], 'how many days the figure is of goes with the verdict')
  same([againstSaid({ n: 1, today: true, sky: 'Dry', was: '1 Dec', by: 'Robin' }), againstSaid({ n: 2, today: true, sky: 'Dry', was: '1 Dec' }), againstSaid({ n: 1, today: false, sky: 'Dry', was: '1 Dec' }), dated('Today against your lap of 1 Dec.', '8 Dec'), dated('It was wet today, which says nothing of it.', '8 Dec')],
    ['Today against your lap of 1 Dec, which Robin began with.', 'Your last 2 dry days here against your lap of 1 Dec.', 'Your last dry day here against your lap of 1 Dec.', 'On 8 Dec against your lap of 1 Dec.', 'It was wet on 8 Dec, which says nothing of it.'], 'a figure says what it is held against, and on another day which day it was')
  same([gapSaid({ dMs: -149, levelMs: 149.5 }), gapSaid({ dMs: 0, levelMs: 140 }), gapSaid({ dMs: 160, levelMs: 150 })].map(plain), ['0.14 s quicker, not sure: GPS can tell from 0.15 s there', 'as quick as before, not sure: GPS can tell from 0.14 s there', '0.16 s slower'], 'what is not sure is cut and not rounded')
  same([turned([day('8 Dec', -200), day('22 Dec', -10)]), turned([day('8 Dec', -200), day('22 Dec', -210), day('29 Dec', -190)]), turned([day('8 Dec', -100), day('22 Dec', -300)], ['other tyres']), turned([day('8 Dec', -200)]), turned([])].map(plain),
    ['Until 8 Dec it was said to be quicker: 0.20 s quicker that day, and 0.01 s quicker on 22 Dec.', '', 'Until 8 Dec it was not sure: 0.10 s quicker that day, and 0.30 s quicker on 22 Dec, with other tyres.', '', ''], 'a verdict that turns says why, one that stays does not') }
{ const n = (atM: number, text: string, kind = 'try') => ({ id: text, atM, kind, text }) as Review['notes'][number], c2 = { enter: 0.4, exit: 0.5 }, says = (notes: Review['notes'], summary = '') => saidThere({ notes, summary }, c2, 1000)
  same([says([n(100, 'kerb'), n(450, 'later')]), says([n(100, 'kerb')], 'C2 first'), says([n(100, 'kerb')]), says([n(450, 'well done', 'keep'), n(500, 'later')]), saidThere({ notes: [n(100, 'kerb')], summary: 'C2 first' }, undefined, 1000)], ['later', 'C2 first', '', 'later', 'C2 first'], 'beside a corner stands what was said of it, or the review’s line, and no tip of another') }
same(plain(daySaid(way(lap('1', 39), lap('2', 40, 12)).days[0]!, way(lap('1', 39), lap('2', 40, 12)).days[1]!, false)), `1.000 s quicker than on ${d2}`, 'a day against another')

const t = (text: string, more: object = {}, last: object = {}): Thread => ({ id: 't', people: [{ id: 'a' }], unread: 0, last: { text, at: 10, mine: false, ...last }, ...more }) as unknown as Thread
same([t('When?'), t('https://a.test/watch?v=1'), t('When?', {}, { mine: true }), t('When?', { group: true }), t('When?', { request: true }), t('When?', {}, { deleted: true }), t('When?', {}, { reacted: { mine: 'yes' } })].map(asked), [true, false, false, false, false, false, false], 'what waits for an answer')
const x = (kind: string, mine: boolean, at: number, waits?: string): Between => ({ row: { kind, mine, waits, text: kind }, who: { id: 'a' }, at, href: '#' }) as unknown as Between
same(waiting([x('review', true, 11)], [t('Where do I lose it?')]).length, 0, 'a review sent after the question answers it')
same(waiting([x('review', true, 9)], [t('And now?')]).map((o) => o.says), ['Asked you'], 'one from before does not')
const all_: Still[] = [{ of: 't', text: 'Which tyres?', at: 10 }]
same(waiting([], [t('Training at ten.', {}, { id: 'w', mine: true, at: 12 })], all_).map((o) => o.text), ['Which tyres?'], 'a word to all answers nobody')
same(waiting([], [t('The soft ones.', {}, { id: 'v', mine: true, at: 13 })], []).length, 0, 'and one to them alone does')
same(waiting([x('review', true, 14)], [t('Training at ten.', {}, { id: 'w', mine: true, at: 12 })], all_).length, 0, 'nor waits what a review answered since')
same(waiting([x('ask', false, 12, 'me'), x('ask', true, 3, 'them')], [t('Hm?')]).map((o) => o.says), ['Asked you', 'Asks for your review'], 'the oldest first, and not what waits for them')

{ const D = 864e5, by = (id: string) => ({ id, handle: id, name: id }), v = (id: string, who: string, days: number, ...notes: [string, string, boolean?][]) => ({ id, by: by(who), at: 100 * D - days * D, notes: notes.map(([kind, text, done]) => ({ id: text, kind, text, atM: 1, ...(done ? { done } : {}) })) }), q = (id: string, ...reviews: object[]) => ({ id, reviews }) as unknown as ReviewRequest, now = 100 * D
  same(askedBack([q('q1', v('a', 'rob', 8, ['try', 'Later'], ['question', 'Which mark?'], ['question', 'Which gear?', true])), q('q2', v('b', 'rob', 20, ['question', 'Older?'])), q('q3', v('c', 'eve', 40, ['question', 'Long ago?'])), q('q4', v('d', 'ida', 9, ['question', 'And you?']))], now).all.map((o) => [o.of, o.text, o.note!.q]), [['ida', 'And you?', 'q4'], ['rob', 'Which mark?', 'q1']], 'what a review asks back: of each reviewer the newest, not what was answered, nor of last season')
  same([askedBack([q('q3', v('c', 'eve', 40, ['question', 'Long ago?']))], now).left, askedBack([q('q1', v('a', 'rob', 8, ['question', 'So?']))], now, (id) => id === 'rob'), askedBack([q('q1', v('a', 'rob', 8, ['try', 'Later']))], now).left], [true, { left: true, all: [] }, false], 'and what is left out is known, so that nobody reads "nothing"')
  same([t('“Which mark?” The board.'), t('“Which mark?” The board. Right?')].map(asked), [false, true], 'an answer that quotes the question asks nothing by it') }
// Against whom a review holds a lap (reviews/quickest.ts), and the corners of a place.
{ const p = (id: string, who: string, lapTimeS: number) => ({ id, author: { id: who, name: who }, lapTimeS }) as unknown as LapPost, mia = p('m', 'mia', 40.5), at = (...board: LapPost[]) => { const t = topOf(board, mia, { id: 'v' }); return t && [t.lap.id, t.first] }
  same([at(p('b', 'ben', 39), mia), at(p('m2', 'mia', 39.5), p('b', 'ben', 40)), at(p('v', 'rob', 39)), at(p('b', 'ben', 41)), at(mia), at()], [['b', true], ['b', false], null, null, null, null], 'the quickest other driver, the quickest of all only where the driver is no quicker themselves; not the lap beside it already')
  const s = [[1, 10, 50], [2, 53, 90], [3, 120, 160]].map(([n, fromM, toM]) => ({ n, fromM, toM }) as Spot)
  same([cornersAt(s, { atM: 60 }), cornersAt(s, { atM: 51 }), cornersAt(s, { atM: 53, toM: 90 }), cornersAt(s, { atM: 20, toM: 130 }), cornersAt(s, { atM: 105 })], [[2], [1], [2], [1, 2, 3], []], 'the corner that was looked at, and not its neighbour') }
const rows = [1, 2, 9].map((n) => ({ n })), at = (tips: number[], summary = '', chosen?: number, itself: number[] = []) => beginsAt({ tips: [...tips.map((corner) => ({ corner, said: true })), ...itself.map((corner) => ({ corner }))], summary, chosen }, rows)
same(namedAll('Turn 2, then C9, and T2 again, corner 12', rows), [2, 9], 'the corners words name, each once, and none that is not there')
same([namedAll('brake later in c2', rows), namedAll('TURN 9: later', rows), namedAll('abc2', rows)], [[2], [9], []], 'as one types on a phone, and no other word')
same([namedAll('Leave the corner 9 km/h quicker', rows), namedAll('Out of the corner 1.5 s', rows), namedAll('In corner 9 kerb', rows), namedAll('Turn 2, more', rows)], [[], [], [9], [2]], 'a speed or a time after the word is no corner')
same([at([]), at([1]), at([1, 1]), at([1, 2]), at([1], '', 9)], [null, 1, 1, null, 9], 'by the tips, or by what was pressed')
same([at([], '', undefined, [2]), at([1], '', undefined, [2]), at([], 'Turn 2 first', undefined, [2])], [null, null, 2], 'a tip where the page began says nothing by itself, and is one all the same')
same([at([], 'Turn 2 was perfect'), at([2, 1], 'Turn 2 first'), at([1], 'Turn 2 first'), at([1], 'C2 and C9'), at([1], 'Well driven'), at([1], 'C1 is good now. Begin with C2')], [null, 2, null, null, 1, null], 'by the line, where a tip stands')
// Who looks after drivers (does.ts).
const b_ = (kind: string, mine: boolean, who: string, at_ = 1, sample = false): BesideRow => ({ kind, mine, who: { id: who }, at: at_, text: '', ...(sample ? { sample } : {}) }) as unknown as BesideRow
same([does([], 0), does([b_('ask', false, 'a')], 0), does([b_('ask', false, 'a'), b_('ask', false, 'a')], 0), does([b_('ask', true, 'a'), b_('ask', true, 'b'), b_('review', false, 'a')], 2)], [false, false, false, false], 'who asks, or is asked by one friend, looks after nobody')
same([does([b_('review', true, 'a')], 0), does([b_('ask', false, 'a'), b_('ask', false, 'b')], 0), does([], 3), does([b_('review', true, 'a', 1, true)], 0)], [true, true, true, false], 'who reviewed, was asked by two, or held others against each other does; of the sample none')
same(withWhom([b_('ask', false, 'a', 5), b_('review', true, 'b', 1), b_('review', true, 'c', 3), b_('duel', true, 'd')]).map((u) => u.id), ['c', 'b', 'a'], 'those reviewed first')
// SRV-97.36: of one measurement, 39.36 m and 31.81 m before the apex, Compare said 7 m and the review 8.
{ const p = (brakeM: number) => ({ entry: 30, min: 20, exit: 25, brakeM }), r = { n: 5, enter: .5, apex: .55, exit: .6, left: true, turnDeg: 90, dMs: 300, levelMs: 100, a: p(39.36), b: p(31.81), is: { brakeM: 7.55, entry: 0, min: 0, exit: 0 } } as CornerRow
  same([factsIn(r)[1]!.text, nearer(r.a.brakeM, r.b.brakeM)], ['Brakes ~7 m earlier', 7], 'one brake point against another is one figure, in the review and in Compare') }
// SRV-97.33: whom a coach looks at first
{
  const NOW = new Date(2026, 5, 20, 21).getTime(), l = (id: string, day: number, s: number, hour = 12) => lap(id, s, day, 'Dry', hour), d = (id: string, laps: DayLap[], more: object = {}): MyDriver => ({ ...driver(id, best('q', laps)), ...more }) as MyDriver, at = (day: number, hour: number) => new Date(2026, 5, day, hour).getTime(), of = (x: MyDriver) => { const n = nowOf(x, 'q Senior', NOW); return [n.lap, n.due] }
  same([of(d('a', [l('old', 12, 40), l('new', 19, 41)], { spoke: { 'q Senior': at(13, 9) } })), of(d('a', [l('noon', 20, 40), l('five', 20, 41, 17)], { spoke: { 'q Senior': at(20, 13) } })), of(d('a', [l('x', 19, 40)], { spoke: { 'q Senior': at(19, 20) } })), of(d('a', [l('x', 19, 40)], { closed: true })), of(d('a', [l('x', 19, 40)], { spoke: { 'other Senior': at(20, 9) } })), of(d('a', [])), nowOf(d('a', [{ ...l('x', 1, 40), createdAt: NOW - 15 * 864e5 }]), 'q Senior', NOW).due],
    [['new', true], ['five', true], ['x', false], [null, false], ['x', true], [null, false], false], 'the lap to look at is of their newest day and was not answered yet; an old one waits for nothing')
  same(dueOf([d('a', [l('x', 18, 40)]), d('b', [l('y', 19, 40)]), d('c', [l('z', 19, 40)], { spoke: { 'q Senior': at(19, 20) } })], NOW).map((x) => x.d.user.id), ['b', 'a'], 'who drove last stands first, and who was answered is not among them')
  same([whenSaid(at(20, 1), NOW), whenSaid(at(19, 23), NOW), whenSaid(at(18, 23), NOW).startsWith('on ')], ['today', 'yesterday', true], 'the day by the calendar, and not by hours')
  const t = (x: Partial<Told>) => headOf({ waits: false, state: 'unknown', ...x } as Told).word
  same([t({ waits: true }), t({ state: 'moved' }), t({ state: 'none' }), t({ state: 'worse' }), t({ state: 'unsure' }), t({})], ['No lap since', 'Helped', 'No gain', 'No gain', 'Not known yet', 'Not known yet'], 'one word for what came of it')
}
{ // What was written before the kept words had been read (SRV-97.38).
  const n = (key: string, text = key) => ({ key, kind: 'try' as const, atM: Number(key.slice(1)), corner: 1, text }), of = (k: Draft, m: Partial<Draft>, base: ReturnType<typeof n>[] = []) => { const d = laid(k, m, base); return [d.notes.map((x) => x.text).join(' '), d.summary, d.writing, d.chosen] }, b1 = n('b1'), b2 = n('b2')
  same([of({ notes: [n('y5')], summary: 'Kept.', writing: 'half', chosen: 2 }, { notes: [n('x7')], writing: '' }), of({ notes: [], summary: 'Kept.', writing: 'half' }, { summary: 'New.', writing: 'other' }), of({ notes: [], summary: '', writing: 'half a' }, { writing: 'half a word' })],
    [['y5 x7', 'Kept.', 'half', 2], ['', 'Kept. New.', 'half other', undefined], ['', '', 'half a word', undefined]], 'nothing of either is lost')
  same([of({ notes: [n('b1', 'mended'), b2, n('y5')], summary: '' }, { notes: [b1, b2, n('x7')] }, [b1, b2])[0], of({ notes: [b1, b2, n('y5')], summary: '' }, { notes: [b2] }, [b1, b2])[0], of({ notes: [b2], summary: '' }, { notes: [b1, b2, n('x7')] }, [b1, b2])[0], of({ notes: [b1, b2], summary: '' }, { notes: [n('b1', 'anew'), b2] }, [b1, b2])[0]],
    ['mended b2 y5 x7', 'b2 y5', 'b2 x7', 'anew b2'], 'a review that was sent and is put right')
  // One draft in two tabs: what each added is there, what either took out is not, and nothing that was sent elsewhere comes back.
  const D = (notes: ReturnType<typeof n>[], more: Partial<Draft> = {}): Draft => ({ notes, summary: '', ...more }), m = (base: Draft, k: Draft, is: Draft) => { const d = met(base, k, is); return [d.notes.map((x) => x.text).join(' '), d.summary, d.writing || ''] }
  same([m(D([b1]), D([b1, n('x7')]), D([b1, n('y5')])), m(D([b1, b2]), D([b1]), D([b2, n('x7')])), m(D([b1]), D([]), D([b1])), m(D([b1]), D([]), D([b1, n('x7')])), m(D([b1]), D([b1], { writing: 'there', summary: 'S' }), D([n('b1', 'mended')], { writing: '' })), m(D([]), D([], { writing: 'there' }), D([], { writing: 'here' }))],
    [['b1 y5 x7', '', ''], ['x7', '', ''], ['', '', ''], ['x7', '', ''], ['mended', 'S', 'there'], ['', '', 'here']], 'one draft in two tabs') }
if (bad) process.exit(1)
console.log('ok   one\'s own drivers, and where a review begins')
