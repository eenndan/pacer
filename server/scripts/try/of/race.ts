// A race day of a club (SRV-98): forty drivers, three heats, most of them without an account. Who keeps it, who reads it, what is struck out, that steps sent twice or in pieces come to the same, and what is left of whoever leaves.
import { as, done, monthOld, ok } from '../../client.mjs'
import { besides, moved, strays, dayOf, sinceFinal, heatOf, linesOf, opsOf, step, blank } from '../../../../web/src/clubs/race.ts'

const run = Date.now().toString(36), h = (x) => `rc_${x}_${run}`, R = (m) => `more/races/${m}`, S = (m) => `social/${m}`, [ruth, hana, milo, twin, far] = await Promise.all(['ruth', 'hana', 'milo', 'twin', 'far'].map((x) => as(h(x)))), nobody = await as()
await monthOld(ruth, hana, milo, twin, far)
const called = { ruth: `Ruth ${run}`, hana: `Hana ${run}`, milo: `Milo ${run}`, twin: `Milo ${run}` }; await Promise.all(Object.entries({ ruth, hana, milo, twin }).map(([k, w]) => w.ask(S('updateMe'), { handle: h(k), name: called[k], bio: '' })))
const club = await ruth.ask(S('makeClub'), { name: `Race club ${run}`, about: '' }); for (const w of [hana, milo]) await w.ask(S('joinClub'), club.id)
const id = `rc-${run}-aaaaaaaaaa`, on = '2026-12-27', sheet = Array.from({ length: 40 }, (_, i) => ({ kart: String(i + 1), name: i === 11 ? called.hana.toUpperCase() : i === 7 ? called.milo : `Guest-${run} ${'abcdefgh'[i % 8]}${'klmnopqrst'[i >> 2]}` }))
const list = (heat) => sheet.map((d, i) => `${d.kart}\t${d.name}\t${(43 + ((i * 7 + heat * 11) % 40) * .137 + (heat === 2 ? 6 : 0)).toFixed(3)}`).join('\n')

const day: any = { k: 'day', title: 'Race day', on, heats: 3 }, bare = ({ drivers, times, heats, title, out, karts }: any) => JSON.stringify([title, heats, out?.n ?? 0, karts.map((k) => `${k.driver} ${k.heat} ${k.kart}`).sort(), [...drivers].map((d) => [d.id, d.kart, d.name]).sort(), [...times].map((t) => [t.driver, t.heat, t.ms, t.struck?.why ?? null, !!t.back]).sort()])
let mine = blank(id, club.id); const all = [], add = (...ops) => { all.push(...ops); mine = ops.reduce((r, o) => step(r, o, 1), mine) }
add(day, ...opsOf(mine, linesOf(sheet.map((d) => `${d.kart} ${d.name}`).join('\n')).rows, null))
ok('a race day begins with its day', await ruth.fails('not-found', R('put'), club.id, id, all.slice(1)))
let is = await ruth.ask(R('put'), club.id, id, all); ok('forty drivers in one go', is.drivers.length === 40 && is.heats.join() === 'Dry,Dry,Dry' && is.mine && bare(is) === bare(mine))
ok('who of the club has that very name is known by it, and nobody else', is.drivers.filter((d) => d.user).length === 2 && !!is.drivers.find((d) => d.kart === '12').user && !!is.drivers.find((d) => d.kart === '8').user)
const from = all.length; for (const heat of [1, 2, 3]) add(...opsOf(mine, linesOf(list(heat)).rows, heat)); add({ k: 'heat', heat: 2, is: 'Wet' })
is = await ruth.ask(R('put'), club.id, id, all.slice(from)); ok('three heats, the second in the rain', is.times.length === 120 && is.heats[1] === 'Wet' && bare(is) === bare(mine))
const lead = heatOf(is, 1)[0], next = lead.ms + 50, was = all.length
add({ k: 'strike', driver: lead.d.id, heat: 1, ms: lead.ms, why: 'Cut the track' }, { k: 'time', driver: lead.d.id, heat: 1, ms: 47905 }, { k: 'driver', id: '17', kart: '17', name: 'John Smith' }, { k: 'final', on: true })
await Promise.all([0, 1, 2].map(() => ruth.ask(R('put'), club.id, id, all.slice(was)))); is = await hana.ask(R('at'), id)
ok('sent three times at once it is there once, as the page has it', bare(is) === bare(mine) && !!is.final && is.times.length === 121, `${is.times.length}`)
ok('the lap that was struck out stays, with why, and counts for nothing', is.times.find((t) => t.struck)?.struck.why === 'Cut the track' && heatOf(is, 1).find((x) => x.d.id === lead.d.id).ms === 47905 && heatOf(is, 1)[0].d.id !== lead.d.id && next > lead.ms)
ok('all of it once more from the start changes nothing', bare(await ruth.ask(R('put'), club.id, id, all)) === bare(mine))
const kept = (await hana.ask(R('at'), id)).final; await ruth.ask(R('put'), club.id, id, [{ k: 'final', on: true }]); ok('it is final since the first time', (await hana.ask(R('at'), id)).final === kept)
add({ k: 'out', id: '40' }, { k: 'driver', id: '40', kart: '40', name: 'Another' }, { k: 'heat', heat: 5, is: 'Damp' }, { k: 'strike', driver: lead.d.id, heat: 1, ms: lead.ms, why: null }); is = await ruth.ask(R('put'), club.id, id, all.slice(-4))
ok('taken out with their times, a fifth heat, and a lap that counts again: as the page has it', bare(is) === bare(mine) && is.heats.join() === 'Dry,Wet,Dry,Dry,Damp' && dayOf(is).length === 39)

// What the second reader broke (SRV-98).
const sec = `${id}-sec`, pre = [day, { k: 'driver', id: '5', kart: '5', name: `Guest-${run} Five` }, { k: 'driver', id: '6', kart: '6', name: called.hana }, { k: 'time', driver: '5', heat: 1, ms: 43000 }]; await ruth.ask(R('put'), club.id, sec, pre)
is = await ruth.ask(R('put'), club.id, sec, [{ k: 'driver', id: '5', kart: '9', name: '' }, { k: 'time', driver: '5', heat: 1, ms: 42000 }]); ok('another phone that was not told the names wipes none, and the time is there', is.drivers.find((d) => d.id === '5').name.endsWith('Five') && is.drivers.find((d) => d.id === '5').kart === '5' && is.times.length === 2)
is = await ruth.ask(R('put'), club.id, sec, [{ k: 'final', on: true }, { k: 'strike', driver: '5', heat: 1, ms: 42000, why: 'Cut' }]); ok('final and struck out while there was no line: seen to be changed since', sinceFinal(is).length === 1)
is = await ruth.ask(R('put'), club.id, sec, [{ k: 'strike', driver: '5', heat: 1, ms: 42000, why: null }]); ok('and that it counts again', sinceFinal(is).length === 1 && !!sinceFinal(is)[0].back)
await hana.ask(R('me'), sec, '6', false); is = await ruth.ask(R('put'), club.id, sec, [{ k: 'driver', id: '6', kart: '66', name: called.hana }]); ok('who said that it is not them is not found by the name again', !is.drivers.find((d) => d.id === '6').user)
is = await ruth.ask(R('put'), club.id, sec, [{ k: 'out', id: '6' }]); ok('that somebody was taken out since, without their name', is.out.n === 1 && is.drivers.length === 1)
ok('one too many is refused, and puts nobody out', await ruth.fails('invalid', R('put'), club.id, sec, Array.from({ length: 300 }, (_, i) => ({ k: 'driver', id: `x${i}`, kart: `${i + 100}`, name: 'x' }))) && (await ruth.ask(R('at'), sec)).drivers.length === 1)
await ruth.ask(S('block'), h('hana'), true); ok('who is blocked is not told by whom it is kept', !(await hana.ask(R('at'), sec)).by && !!(await milo.ask(R('at'), sec)).by); await ruth.ask(S('block'), h('hana'), false); await ruth.ask(R('drop'), sec)

// ---- two who type, and karts that change
const pair = `${id}-pair`, start = [day, { k: 'driver', id: '12', kart: '12', name: called.hana }, { k: 'driver', id: '8', kart: '8', name: called.milo }, { k: 'driver', id: '30', kart: '30', name: 'Jarl' }], hidOf = async (w) => (await w.ask(S('me'))).id, hanaId = await hidOf(hana), farId = await hidOf(far)
await ruth.ask(R('put'), club.id, pair, start); ok('nobody types but who runs the club, nor lets themselves', await hana.fails('forbidden', R('put'), club.id, pair, [day]) && await hana.fails('forbidden', R('hand'), pair, hanaId, true) && await milo.fails('forbidden', R('hand'), pair, hanaId, true))
ok('nobody is let type who is not in the club', await ruth.fails('invalid', R('hand'), pair, farId, true) && await far.fails('not-found', R('hand'), pair, farId, true)); is = await ruth.ask(R('hand'), pair, hanaId, true); ok('one is let type', is.hands.length === 1 && is.hands[0].name === called.hana && !(await milo.ask(R('at'), pair)).may && (await hana.ask(R('at'), pair)).may && !(await hana.ask(R('at'), pair)).mine)
const T = (driver, heat, ms) => ({ k: 'time', driver, heat, ms })
await Promise.all([hana.ask(R('put'), club.id, pair, [T('12', 1, 40000), T('8', 1, 41386), T('30', 1, 42000)]), ruth.ask(R('put'), club.id, pair, [T('12', 1, 40000), T('8', 1, 41368)])]); is = await milo.ask(R('at'), pair)
ok('two at once: every time is there, the same one once, and by whom', is.times.length === 4 && is.hands[is.times.find((t) => t.ms === 41386).by].id === hanaId && is.times.find((t) => t.ms === 41368).by === undefined && besides(is, '8', 1).length === 1)
is = await hana.ask(R('put'), club.id, pair, [{ k: 'strike', driver: '8', heat: 1, ms: 41368, why: 'Cut' }]); ok('who struck it out is known too', is.hands[is.times.find((t) => t.ms === 41368).cut].id === hanaId); is = await ruth.ask(R('put'), club.id, pair, [{ k: 'strike', driver: '8', heat: 1, ms: 41368, why: 'Cut the track' }]); ok('another reason is said by whoever gave it', is.times.find((t) => t.ms === 41368).cut === undefined && is.times.find((t) => t.ms === 41368).struck.why === 'Cut the track')
is = await ruth.ask(R('put'), club.id, pair, [{ k: 'strike', driver: '8', heat: 1, ms: 41368, why: null }]); ok('let count again by who runs the club', is.times.find((t) => t.ms === 41368).cut === undefined && !!is.times.find((t) => t.ms === 41368).back)
const swap = [{ k: 'kart', driver: '8', heat: 3, kart: '30' }, { k: 'kart', driver: '30', heat: 3, kart: '8' }, { k: 'kart', driver: '12', heat: 2, kart: '40' }, { k: 'kart', driver: '12', heat: 2, kart: '41' }, { k: 'kart', driver: '99', heat: 2, kart: '9' }], laid = [...start, ...swap].reduce((r, o: any) => step(r, o, 1), blank(pair, club.id)); is = await hana.ask(R('put'), club.id, pair, swap)
ok('karts from a heat on, as the page has it', JSON.stringify(is.karts.map((k) => `${k.driver} ${k.heat} ${k.kart}`).sort()) === JSON.stringify(laid.karts.map((k) => `${k.driver} ${k.heat} ${k.kart}`).sort()) && is.karts.length === 3)
is = await ruth.ask(R('hand'), pair, hanaId, false); ok('not any more: what they typed stays, and by whom', await hana.fails('forbidden', R('put'), club.id, pair, [T('12', 2, 40000)]) && !(await hana.ask(R('at'), pair)).may && is.hands[0].off && is.times.some((t) => t.by === 0))
await ruth.ask(R('hand'), pair, hanaId, true); await hana.ask(S('joinClub'), club.id, false); ok('nor once they left the club', await hana.fails('forbidden', R('put'), club.id, pair, [T('12', 2, 40000)])); await hana.ask(S('joinClub'), club.id); ok('nor by coming back', await hana.fails('forbidden', R('put'), club.id, pair, [T('12', 2, 40000)]))
await ruth.ask(R('hand'), pair, hanaId, true); await ruth.ask(S('block'), h('hana'), true); ok('nor who is blocked', await hana.fails('forbidden', R('put'), club.id, pair, [T('12', 2, 40000)]) && !(await hana.ask(R('at'), pair)).may); await ruth.ask(S('block'), h('hana'), false)
const cut = [{ k: 'strike', driver: '12', heat: 1, ms: 40000, why: 'Cut' }]; await hana.ask(R('put'), club.id, pair, cut, 'k-first-sending'); await ruth.ask(R('put'), club.id, pair, [{ ...cut[0], why: null }]); await Promise.all([1, 2].map(() => hana.ask(R('put'), club.id, pair, cut, 'k-first-sending'))); ok('one whose answer was lost comes again, and undoes nothing', !(await ruth.ask(R('at'), pair)).times.find((t) => t.driver === '12' && t.ms === 40000).struck)
const twice = await Promise.all([1, 2, 3].map(() => hana.ask(R('put'), club.id, pair, [T('12', 1, 40700)], 'k-three-at-once'))); ok('and three at the same moment are one', twice.every((r) => r.times.filter((t) => t.ms === 40700).length === 1))
is = await hana.ask(R('put'), club.id, pair, [{ ...T('8', 3, 43100), kart: '8' }]); ok('typed for a kart that is another\'s in that heat: it is asked who drove it', strays(is, 3).length === 1 && strays(is, 3)[0].is.id === '8' && strays(is, 3)[0].other.id === '30')
is = await ruth.ask(R('put'), club.id, pair, moved(strays(is, 3)[0].t, strays(is, 3)[0].other)); ok('and it goes to who did', !strays(is, 3).length && heatOf(is, 3)[0].d.id === '30' && is.times.some((t) => t.driver === '8' && t.ms === 43100 && t.struck)); ok('who helps deletes no race day', await hana.fails('forbidden', R('drop'), pair))
ok('by the address of another club nobody who helps types', await hana.fails('forbidden', R('put'), club.id, `${pair}-no`, [day])); const helper = await as(h('help')), hx = await hidOf(helper); await helper.ask(S('joinClub'), club.id); await ruth.ask(R('hand'), pair, hx, true); await helper.ask(R('put'), club.id, pair, [T('30', 2, 43000)]); await helper.ask('more/account/close', h('help'), true); is = await ruth.ask(R('at'), pair)
ok('who helped and is gone: the time stays, and is nobody\'s', is.times.find((t) => t.ms === 43000)?.by === -1 && !JSON.stringify(is).includes(hx)); await ruth.ask(R('drop'), pair)

// ---- who reads, who writes
const outside = [[far, 'forbidden', 'not-found'], [nobody, 'signed-out', 'signed-out']]
for (const [w, a, b] of outside) ok(`${w === far ? 'somebody outside' : 'somebody signed out'} reads none of it, and is not told that it is there`, await w.fails(a, R('of'), club.id) && await w.fails(b, R('at'), id) && await w.fails(b, R('me'), id, '1', true) && await w.fails(b, R('drop'), id))
const open = JSON.stringify(await Promise.all([far, nobody].flatMap((w) => [[S('club'), club.id], ['more/clubs/top', club.id], ['more/clubs/people', club.id], ['more/clubs/days', club.id], [S('search'), `Guest-${run}`]].map(([q, a]) => w.raw(q, a)))))
ok('nor any name of it anywhere else', !open.includes(`Guest-${run}`) && !open.includes(id))
ok('a driver writes nothing in it', await hana.fails('forbidden', R('put'), club.id, id, [day]) && await hana.fails('forbidden', R('drop'), id))
const own = await far.ask(S('makeClub'), { name: `Other club ${run}`, about: '' }); ok('nor does who runs another club, by its address', await far.fails('not-found', R('put'), own.id, id, [day]) && (await hana.ask(R('at'), id)).title === 'Race day')
ok('what cannot be read is refused, and changes nothing', (await Promise.all([[], [{ k: 'x' }], [{ ...day, on: 'soon' }], [{ k: 'time', driver: '1', heat: 1, ms: 1.5 }], [{ k: 'time', driver: '1', heat: 99, ms: 43000 }], [{ k: 'driver', id: "1'", kart: '1', name: 'x' }], [{ k: 'driver', id: '1', kart: '1', name: 'x'.repeat(61) }], [{ k: 'strike', driver: '1', heat: 1, ms: 43000, why: '' }], 'x', Array(401).fill(day)].map((o) => ruth.fails('invalid', R('put'), club.id, id, o)))).every(Boolean) && bare(await ruth.ask(R('at'), id)) === bare(mine))

// ---- "that is me"
const me = (r, k) => r.drivers.find((d) => d.kart === k)?.user, hid = (await hana.ask(S('me'))).id, mid = (await milo.ask(S('me'))).id
ok('one stands there once, and nobody takes the place of another', await hana.fails('taken', R('me'), id, '3', true) && await milo.fails('taken', R('me'), id, '12', true))
is = await hana.ask(R('me'), id, '12', false); ok('one can say that it is somebody else', !me(is, '12')); is = await hana.ask(R('me'), id, '3', true); ok('and who it is instead', me(is, '3') === hid)
is = await ruth.ask(R('me'), id, '3', false); ok('who keeps the race can say so too', !me(is, '3') && await milo.ask(R('me'), id, '8', false).then((r) => !me(r, '8'))); await hana.ask(R('me'), id, '12', true); await milo.ask(R('me'), id, '8', true)
await twin.ask(S('joinClub'), club.id); is = await ruth.ask(R('put'), club.id, `${id}-2`, [day, { k: 'driver', id: '8', kart: '8', name: called.milo }]); ok('two of one name: neither is taken for the driver', !me(is, '8'))
await ruth.ask(S('block'), h('milo'), true); ok('who is blocked is not named by it', !me(await ruth.ask(R('at'), id), '8')); await ruth.ask(S('block'), h('milo'), false); void mid

// ---- one's own, for one's own page (SRV-101)
const hers = await hana.ask(R('mine')), at12 = hers.find((x) => x.id === id), full = await hana.ask(R('at'), id)
ok('one\'s own races: where one came and in what time, and of others not a word', hers.length > 0 && at12?.of === new Set(full.times.filter((t) => !t.struck).map((t) => t.driver)).size && at12.heats.every((x) => full.times.some((t) => t.driver === '12' && t.heat === x.heat && t.ms === x.ms)) && !JSON.stringify(hers).includes(called.milo) && JSON.stringify(await ruth.ask(R('mine'))) === '[]')
for (let i = 1; i <= 4; i++) await ruth.ask(R('put'), club.id, `${id}-plan${i}`, [{ ...day, on: `2027-01-0${i}` }, { k: 'driver', id: '12', kart: '12', name: called.hana }])
ok('what is planned, or driven without a time, takes the place of none', JSON.stringify(await hana.ask(R('mine'))) === JSON.stringify(hers)); for (let i = 1; i <= 4; i++) await ruth.ask(R('drop'), `${id}-plan${i}`)
await hana.ask(S('joinClub'), club.id, false); ok('and none of a club one has left', JSON.stringify(await hana.ask(R('mine'))) === '[]'); await hana.ask(S('joinClub'), club.id)

// ---- the list, a page at a time; and what is left
for (let i = 3; i <= 9; i++) await ruth.ask(R('put'), club.id, `${id}-${i}`, [{ ...day, on: `2026-11-0${i}` }])
const one = await hana.ask(R('of'), club.id), two = await hana.ask(R('of'), club.id, one.next); ok('the last first, six at a time', one.items.length === 6 && two.items.length === 3 && !two.next && one.items[0].on === on && two.items.at(-1).on === '2026-11-03' && new Set([...one.items, ...two.items].map((x) => x.id)).size === 9)
const cal = await hana.ask(R('of'), club.id, null, '2026-11-05'); ok('a season that is planned hides neither the last race nor the next', cal.items.map((x) => x.on).join() === '2026-11-05,2026-11-04,2026-11-03' && cal.ahead[0].on === '2026-11-06' && cal.ahead.length === 6 && !cal.next && await hana.fails('invalid', R('of'), club.id, null, 'soon'))
await hana.ask(S('joinClub'), club.id, false); ok('who left the club reads it no more', await hana.fails('not-found', R('at'), id) && await hana.fails('forbidden', R('of'), club.id)); await hana.ask(S('joinClub'), club.id)
const out = JSON.stringify(await hana.ask('more/account/takeOut').catch(() => null)); if (out !== 'null') ok('taken out: where one stood, and no name of another', out.includes(called.hana.toUpperCase()) && !out.includes(`Guest-${run}`))
await milo.ask(R('me'), `${id}-2`, '8', false).catch(() => {}); await ruth.ask(R('put'), club.id, `${id}-3`, [{ k: 'driver', id: '1', kart: '1', name: 'Guest Five' }]); await milo.ask(R('me'), `${id}-3`, '1', true)
await milo.ask('more/account/close', h('milo')); is = await ruth.ask(R('at'), id)
ok('closed, and not deleted yet: their name is out of sight, and their places are not', is.drivers.find((d) => d.kart === '8')?.name === '' && !me(is, '8') && is.times.some((t) => t.driver === '8') && (await ruth.ask(R('at'), `${id}-3`)).drivers[0].name === 'Guest Five')
const back = await as(h('milo')); await back.ask('more/account/comeBack'); is = await ruth.ask(R('at'), id); ok('and there again with them', is.drivers.find((d) => d.kart === '8')?.name === called.milo && !!me(is, '8'))
await back.ask('more/account/close', h('milo'), true); is = await ruth.ask(R('at'), id)
ok('an account that is closed keeps its places and not its name', is.drivers.find((d) => d.kart === '8')?.name === '' && !me(is, '8') && is.times.some((t) => t.driver === '8'))
ok('and takes no name along that is somebody else\'s', (await ruth.ask(R('at'), `${id}-3`)).drivers[0].name === 'Guest Five')
await ruth.ask(R('drop'), id); ok('taken away with every name in it', await ruth.fails('not-found', R('at'), id))
await ruth.ask(S('closeClub'), club.id); ok('and the others with their club', await ruth.fails('not-found', R('at'), `${id}-2`))
done()
