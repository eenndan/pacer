// The line of a lap on its way to the page (SRV-85, src/lines.ts): to a page that says it reads them, a quarter of the size and the very same numbers; to any other the numbers themselves.
import { isDeepStrictEqual as eq } from 'node:util'
import { as, done, ok, sampleLap } from '../client.mjs'
import { ASKS_LINES, READS_WHOLE, answerIn, packed, packedWhole, packing, unpackedIn, wholeAnswer } from '../../src/lines.ts'

const me = await as(`lines_${Date.now().toString(36)}`), given = await sampleLap(1)
const text = async (path, args, headers = {}) => (await me.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).text()
for (const [path, ...args] of [['social/userLaps', given.author.handle, null, 100], ['social/userFront', given.author.handle], ['social/explore'], ['social/post', 's1'], ['social/leaderboard', given.track.id]]) {
  // Others write meanwhile, so the two may be of another moment.
  let plain, short, same = false
  for (let n = 0; n < 8 && !same; n++) { [plain, short] = await Promise.all([text(path, args), text(path, args, { [ASKS_LINES]: '1' })]); same = eq(unpackedIn(JSON.parse(short)), JSON.parse(plain)) }
  ok(`${path}: the very numbers, and shorter`, same && plain.includes('"speed":[') && !plain.includes('"line":"201') && !short.includes('"speed":[') && short.length < plain.length * 0.55)
}
ok('another word in the header is no request for it', (await text('social/post', ['s1'], { [ASKS_LINES]: 'yes' })).includes('"speed":['))

// ---- a telemetry in full, to a page that reads those too (SRV-99); one from before, which reads lines alone, is sent the numbers as ever
const wave = (n) => given.trace.t.map((_, i) => Math.round(300 * Math.sin(i / n)) / 100 + 0), g = { across: wave(7), along: wave(3), source: 'accl' }
const own = await me.ask('social/share', { track: { id: given.track.id }, lapTimeS: given.lapTimeS, trace: given.trace, telemetry: { ...given.trace, g }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private' }), ids = [own.id, 's1', 's2', 'nobody-has-this']
for (const [path, ...args] of [['social/telemetry', own.id], ['social/telemetry', 's1'], ['more/circle/telemetries', ids]]) {
  const plain = await text(path, args), short = await text(path, args, { [ASKS_LINES]: READS_WHOLE }), back = answerIn(JSON.parse(short))
  ok(`${path}: the very numbers in full, and a third`, eq(back.value, JSON.parse(plain).value) && plain.includes('"speed":[') && !/"(speed|across)":\[/.test(short) && short.length < plain.length * 0.4)
  ok(`${path}: the numbers to a page from before`, (await text(path, args, { [ASKS_LINES]: '1' })) === plain)
}
ok('with its g, and only laps that are there', eq((await me.ask('more/circle/telemetries', ids))[own.id].g, g) && Object.keys(answerIn(JSON.parse(await text('more/circle/telemetries', [ids], { [ASKS_LINES]: READS_WHOLE }))).value).length === 3)
ok('nobody else has it in either form', !(await (await as()).ask('more/circle/telemetries', [own.id]))[own.id] && (await (await as()).fails('not-found', 'social/telemetry', own.id)))
// The clocks of a board, which are the largest answer a lap's page asks for.
{
  let plain, old, short, same = false
  for (let n = 0; n < 8 && !same; n++) { [plain, old, short] = await Promise.all([{}, { [ASKS_LINES]: '1' }, { [ASKS_LINES]: READS_WHOLE }].map((h) => text('social/lapClocks', [given.track.id, given.vehicleClass], h))); same = eq(answerIn(JSON.parse(short)), { ...JSON.parse(plain), whole: 'clocks' }) && old === plain }
  ok(`the clocks of a board: the very numbers in ${Math.round((100 * short.length) / plain.length)} % of the room, and to a page from before as ever`, same && JSON.parse(plain).value.length > 0 && short.length < plain.length * 0.5)
}
ok('a clock that cannot be said so goes as it is', eq(answerIn(JSON.parse(wholeAnswer('[{"id":"x","t":[0,0.00012]},{"id":"y","t":"3 0abc"}]', 'clocks'))).value[0].t, [0, 0.00012]))
const again = (t) => answerIn(JSON.parse(wholeAnswer(JSON.stringify(packedWhole(t)), 'one'))).value
for (const [what, of] of [['g with more digits', { ...g, across: g.across.map((v) => v + 0.001234) }], ['g of two lengths', { ...g, along: g.along.slice(1) }], ['g of nothing', { across: [], along: [], source: 'gps' }], ['a line in the g', { ...g, line: '3 0abc' }], ['a g that is none', { ...g, along: 'x' }], ['no g', undefined], ['g of the wildest', { ...g, across: g.across.map((_, i) => (i % 2 ? 900 : -900)) }]]) {
  const t = JSON.parse(JSON.stringify({ ...given.trace, g: of }))
  ok(`${what}: the same again`, eq(again(t), t) && eq(again({ ...t, x: t.x.map((v) => v + 0.012345) }).g, t.g))
}
ok('an answer that says nothing of it is left alone', eq(answerIn({ value: { line: '1 0a' } }).value, { line: '1 0a' }))

// ---- lines that are none
const back = (trace) => unpackedIn(JSON.parse(JSON.stringify({ trace }, packing))).trace, line = given.trace
ok('a line of two places, of none, of one that stands still', [{ t: [0, 1], speed: [3, 3], x: [0, -7.5], y: [0, 0] }, { t: [], speed: [], x: [], y: [] }, { t: [0, 0], speed: [0, 0], x: [1, 1], y: [2, 2] }].every((l) => eq(back({ ...l, lengthM: 5 }), { ...l, lengthM: 5 })))
ok('far and fast', eq(back({ ...line, x: line.x.map((v, i) => (i % 2 ? 9999.9 : -9999.9)) }).x, line.x.map((v, i) => (i % 2 ? 9999.9 : -9999.9))))
for (const [what, l] of [['more digits', { ...line, x: line.x.map((v) => v + 0.012345) }], ['columns of two lengths', { ...line, y: line.y.slice(1) }], ['a number that is none', { ...line, t: line.t.map(() => null) }], ['out of all measure', { ...line, x: line.x.map((v, i) => (i % 2 ? 1e9 : 0)) }], ['a column missing', { t: line.t }]]) ok(`${what}: as it is`, packed(l) === l && eq(back(l), JSON.parse(JSON.stringify(l))))
ok('a line somebody wrote into theirs is left alone, and stops nobody from reading', eq(back({ ...line, line: 'x' }), { ...line, line: 'x' }))
done()
