// What the page of one's own drivers says, and where a review begins (SRV-97.9, SRV-97.10): npm run check -- mine
import type { MyBest, MyDriver, Thread } from '../community/types'
import type { Between } from '../messages/between'
import { asked } from '../messages/asked'
import { beginsAt, namedAll } from '../reviews/facts'
import { behindSaid, placesOf, rowsAt, sharedSaid, weekSaid } from './words'
import { waiting, type Still } from './waiting'

let bad = 0
const same = (is: unknown, should: unknown, what: string): void => { if (JSON.stringify(is) !== JSON.stringify(should)) { bad++; console.log(`FAIL ${what}: ${JSON.stringify(is)}, not ${JSON.stringify(should)}`) } }
const lap = (id: string, lapTimeS: number, createdAt = 0) => ({ id, lapTimeS, createdAt }), best = (track: string, now: ReturnType<typeof lap>, was?: ReturnType<typeof lap>, cls = 'Senior'): MyBest => ({ track: { id: track, name: track }, vehicleClass: cls as MyBest['vehicleClass'], lap: now, ...(was ? { was } : {}) })
const driver = (id: string, ...bests: MyBest[]): MyDriver => ({ user: { id, handle: id, name: id } as MyDriver['user'], bests })

const a = driver('a', best('X', lap('a1', 51))), b = driver('b', best('X', lap('b1', 50.5)), best('Y', lap('b2', 40, 9))), c = driver('c'), all = [a, c, b]
same(placesOf(all).map((p) => [p.name, p.n]), [['X', 2], ['Y', 1]], 'first where most of them drive')
same(rowsAt(all, 'X Senior').map((r) => r.d.user.id), ['b', 'a', 'c'], 'the quickest first, and who has no lap there last')
same(placesOf([driver('a', best('X', lap('1', 9)), best('X', lap('2', 9), undefined, 'Junior'))]).length, 2, 'a class of its own is a board of its own')
same(weekSaid(best('X', lap('n', 50))), { says: 'First lap here this week', news: true }, 'none a week ago')
same(weekSaid(best('X', lap('n', 50), lap('n', 50))).news, false, 'the same lap as a week ago is no news')
same(weekSaid(best('X', lap('n', 50), lap('o', 50.4))), { says: '0.400\u00a0s quicker than a week ago', news: true }, 'quicker')
same(weekSaid(best('X', lap('n', 50), lap('o', 50.01))).news, false, 'too close for GPS is no news')
same(/too close for GPS/.test(behindSaid(best('X', lap('n', 50.01)), best('X', lap('o', 50)), 'Mia')), true, 'nor a distance')
same(behindSaid(best('X', lap('n', 50.5)), best('X', lap('o', 50)), 'Mia'), '0.500\u00a0s behind Mia', 'how far behind')
same([sharedSaid('now'), sharedSaid('2 d')], ['shared just now', 'shared 2 d ago'], 'an age has its word')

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

const rows = [1, 2, 9].map((n) => ({ n })), at = (tips: number[], summary = '', chosen?: number, itself: number[] = []) => beginsAt({ tips: [...tips.map((corner) => ({ corner, said: true })), ...itself.map((corner) => ({ corner }))], summary, chosen }, rows)
same(namedAll('Turn 2, then C9, and T2 again, corner 12', rows), [2, 9], 'the corners words name, each once, and none that is not there')
same([at([]), at([1]), at([1, 1]), at([1, 2]), at([1], '', 9)], [null, 1, 1, null, 9], 'by the tips, or by what was pressed')
same([at([], '', undefined, [2]), at([1], '', undefined, [2]), at([], 'Turn 2 first', undefined, [2])], [null, null, 2], 'a tip where the page began says nothing by itself, and is one all the same')
same([at([], 'Turn 2 was perfect'), at([2, 1], 'Turn 2 first'), at([1], 'Turn 2 first'), at([1], 'C2 and C9'), at([1], 'Well driven')], [null, 2, null, null, 1], 'by the line, where a tip stands')
if (bad) process.exit(1)
console.log('ok   one\'s own drivers, and where a review begins')
