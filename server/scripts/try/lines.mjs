// The line of a lap on its way to the page (SRV-85, src/lines.ts): to a page that says it reads them, a quarter of the size and the very same numbers; to any other the numbers themselves.
import { isDeepStrictEqual as eq } from 'node:util'
import { as, done, ok, sampleLap } from '../client.mjs'
import { ASKS_LINES, packed, packing, unpackedIn } from '../../src/lines.ts'

const me = await as(`lines_${Date.now().toString(36)}`), given = await sampleLap(1)
const text = async (path, args, headers = {}) => (await me.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).text()
for (const [path, ...args] of [['social/userLaps', given.author.handle, null, 100], ['social/userFront', given.author.handle], ['social/explore'], ['social/post', 's1'], ['social/leaderboard', given.track.id]]) {
  // Others write meanwhile, so the two may be of another moment.
  let plain, short, same = false
  for (let n = 0; n < 8 && !same; n++) { [plain, short] = await Promise.all([text(path, args), text(path, args, { [ASKS_LINES]: '1' })]); same = eq(unpackedIn(JSON.parse(short)), JSON.parse(plain)) }
  ok(`${path}: the very numbers, and shorter`, same && plain.includes('"speed":[') && !plain.includes('"line":"201') && !short.includes('"speed":[') && short.length < plain.length * 0.55)
}
ok('another word in the header is no request for it', (await text('social/post', ['s1'], { [ASKS_LINES]: 'yes' })).includes('"speed":['))

// ---- lines that are none
const back = (trace) => unpackedIn(JSON.parse(JSON.stringify({ trace }, packing))).trace, line = given.trace
ok('a line of two places, of none, of one that stands still', [{ t: [0, 1], speed: [3, 3], x: [0, -7.5], y: [0, 0] }, { t: [], speed: [], x: [], y: [] }, { t: [0, 0], speed: [0, 0], x: [1, 1], y: [2, 2] }].every((l) => eq(back({ ...l, lengthM: 5 }), { ...l, lengthM: 5 })))
ok('far and fast', eq(back({ ...line, x: line.x.map((v, i) => (i % 2 ? 9999.9 : -9999.9)) }).x, line.x.map((v, i) => (i % 2 ? 9999.9 : -9999.9))))
for (const [what, l] of [['more digits', { ...line, x: line.x.map((v) => v + 0.012345) }], ['columns of two lengths', { ...line, y: line.y.slice(1) }], ['a number that is none', { ...line, t: line.t.map(() => null) }], ['out of all measure', { ...line, x: line.x.map((v, i) => (i % 2 ? 1e9 : 0)) }], ['a column missing', { t: line.t }]]) ok(`${what}: as it is`, packed(l) === l && eq(back(l), JSON.parse(JSON.stringify(l))))
ok('a line somebody wrote into theirs is left alone, and stops nobody from reading', eq(back({ ...line, line: 'x' }), { ...line, line: 'x' }))
done()
