// A club is told something, and who comes on Saturday (SRV-97): from its head to each of its drivers, for nobody else to read, not where it is not wanted, and not without end.
import { as, done, ok } from '../client.mjs'

const run = Date.now().toString(36), names = ['head', 'ann', 'bo', 'cy', 'dee', 'out', 'eve'], h = names.map((x) => `told_${x}${run}`), [head, ann, bo, cy, dee, out, eve] = await Promise.all(h.map((x) => as(x))), nobody = await as()
const C = 'more/clubs/', club = await head.ask('social/makeClub', { name: `Told ${run}`, homeTrackId: 'quillmere' }), track = club.homeTrack.id
for (const p of [ann, bo, cy, dee, eve]) await p.ask('social/joinClub', club.id, true)
await Promise.all([bo.ask('social/mute', h[0], true), cy.ask('social/block', h[0], true), dee.ask('social/hide', 'club', club.id, true).catch(() => dee.ask('social/hideGroup', 'club', club.id, true))])
const news = async (p) => (await p.ask('social/activity')).items.filter((i) => i.kind === 'club'), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), key = (n) => `${track}~Senior~Dry~${day(n)}~${day(n)}`

ok('only its head tells it', await ann.fails('forbidden', `${C}tellAll`, club.id, 'Hello') && await out.fails('forbidden', `${C}tellAll`, club.id, 'Hello') && !(await nobody.once(`${C}tellAll`, club.id, 'Hello')).value)
ok('nothing, or too much, is not said', await head.fails('invalid', `${C}tellAll`, club.id, '  ') && await head.fails('invalid', `${C}tellAll`, club.id, 'x'.repeat(501)))
await head.ask(`${C}tellAll`, club.id, 'Gates open at eight.', 'word-key-000001')
await head.ask(`${C}tellAll`, club.id, 'Gates open at eight.', 'word-key-000001')
const [first] = await news(ann)
ok('one who is in it reads it in Activity, once, and it counts', (await news(ann)).length === 1 && first.text === 'Gates open at eight.' && first.club.name === club.name && first.href === `#/club/${club.id}` && (await ann.ask('social/unread')) === 1)
ok('whoever muted or blocked its head, or hid the club, is left alone; so is who told it, and who is not in it', (await Promise.all([bo, cy, dee, head, out].map(news))).every((l) => !l.length))
const [w] = await ann.ask(`${C}words`, club.id)
ok('it is on the club\'s page, for its drivers alone', w.text === 'Gates open at eight.' && !(await out.ask(`${C}words`, club.id)).length && !(await nobody.ask(`${C}words`, club.id)).length && !(await cy.ask(`${C}words`, club.id)).length)
ok('its head is not told who does not hear', (await head.ask(`${C}words`, club.id))[0].told === (await head.ask('social/club', club.id)).members - 1)

await Promise.all([ann, dee].map((p) => p.ask(`${C}pinNote`, club.id, { track, vehicleClass: 'Senior', corner: 1, text: 'Brake later.' })))
await ann.ask('social/block', h[4], true)
ok('a note of whom one blocked is not read, those of others are, whoever else blocked whom', (await ann.ask(`${C}notes`, club.id)).length === 1 && (await dee.ask(`${C}notes`, club.id)).length === 1 && (await bo.ask(`${C}notes`, club.id)).length === 2)
await ann.ask(`${C}planDay`, club.id, { day: key(9) })
ok('a day of any driver\'s is on the page, and nobody is told', (await ann.ask(`${C}days`, club.id)).length === 1 && (await news(bo)).length === 0 && !(await news(head)).length)
ok('an hour is one', await head.fails('invalid', `${C}planDay`, club.id, { day: key(5), time: '25:00' }))
await head.ask(`${C}planDay`, club.id, { day: key(5), title: 'Winter test', time: '09:30' })
const plan = (await head.ask(`${C}days`, club.id)).find((d) => d.title === 'Winter test'), [told] = await news(ann)
ok('the head\'s day is told, with its hour', told.trackName === 'Winter test' && told.time === '09:30' && told.on === key(5) && !told.answered)
await head.ask(`${C}planDay`, club.id, { day: key(-30), title: 'Long ago' })
ok('one that is over is not', (await news(ann)).length === 2 && !(await head.ask(`${C}days`, club.id)).find((d) => d.title === 'Long ago').told)
await ann.ask(`${C}come`, plan.id, true); await eve.ask(`${C}come`, plan.id, false)
const at = async (p) => (await p.ask(`${C}coming`, club.id))[plan.id]
const [hers, his, anns] = [await at(head), await at(eve), await at(ann)]
ok('the head sees who comes and who does not', hers.yes[0].handle === h[1] && hers.no[0].handle === h[6] && hers.nos === 1)
ok('the others who comes, and how many do not', his.yes.length === 1 && his.nos === 1 && !his.no && his.me === false && anns.me === true)
ok('nobody else sees who will be where', !Object.keys(await out.ask(`${C}coming`, club.id)).length && !Object.keys(await nobody.ask(`${C}coming`, club.id)).length && await out.fails('forbidden', `${C}come`, plan.id, true))
ok('answered is answered in Activity', (await news(ann)).find((i) => i.on)?.answered === true)
await eve.ask(`${C}come`, plan.id, true); await eve.ask(`${C}come`, plan.id, null)
ok('an answer is changed, and taken back', (await at(head)).yes.length === 1 && (await at(head)).nos === 0)
ok('a day that is over has no answer', await ann.fails('invalid', `${C}come`, (await head.ask(`${C}days`, club.id)).find((d) => d.title === 'Long ago').id, true))
await head.ask(`${C}drop`, plan.id)
const off = await news(ann)
ok('called off: who said yes hears of it, and the day is gone from Activity', off.some((i) => i.off && i.trackName === 'Winter test') && !off.some((i) => i.on) && !(await news(eve)).some((i) => i.on || i.off))

await head.ask(`${C}tellAll`, club.id, 'Third.')
ok('three times a day, and no more', (await head.raw(`${C}tellAll`, club.id, 'Fourth.')).error?.message.startsWith('This club was told something 3 times') && (await news(ann)).filter((i) => i.text).length === 2)
await head.ask(`${C}planDay`, club.id, { day: key(6), title: 'Quiet' })
ok('a day can be planned all the same, quietly', !(await head.ask(`${C}days`, club.id)).find((d) => d.title === 'Quiet').told && !(await news(ann)).some((i) => i.trackName === 'Quiet'))
await out.ask('social/report', 'club', club.id, 'Not a real lap')
ok('what it said is in a report of the club', JSON.stringify(await out.ask('social/reports')).includes('Gates open'))
const third = (await head.ask(`${C}words`, club.id))[0]
await head.ask(`${C}drop`, third.id)
ok('a word is taken back everywhere', !(await news(ann)).some((i) => i.text === 'Third.') && !(await ann.ask(`${C}words`, club.id)).some((x) => x.text === 'Third.'))
await ann.ask('social/joinClub', club.id, false)
ok('whoever left hears nothing more of it, and reads nothing', !(await news(ann)).length && !(await ann.ask(`${C}words`, club.id)).length)
await Promise.all([head, ann, bo, cy, dee, out, eve].map((p, i) => p.ask('more/account/close', h[i])))
done()
