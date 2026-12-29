// tsx src/clubs/race_check.ts: who came where on a race day, and what is read out of a list (SRV-98).
import assert from 'node:assert/strict'
import { besides, blank, doubles, joined, moved, strays, kartAt, dayOf, driverId, goodOp, heatOf, kartOf, linesOf, msOf, opsOf, otherNames, sinceFinal, step, tidy, type Race, type RaceOp } from './race'

assert.deepEqual(['43.512', '43,5', '1:03.250', '1.03.25', '61.2', '43', '1:73.2', '0.4', '12:3', 'x'].map(msOf), [43512, 43500, 63250, 63250, 61200, null, null, null, null, null])
assert.deepEqual(['7', '#07', '12a', '0', '', 'a b', '1234567'].map(kartOf), ['7', '7', '12A', '0', null, null, null])
const read = linesOf('Kart  Driver  Time\n12 Jon Smyth\n#7, Ada, 43,512\n8;Milo Hart;1:03.25\n9\t44.1\n10. Bo Brandt 44.300 s\n\n11\n43.512\n13 O’Neil-Ito Jr. 3rd 45.001\n14 1:99.000\n5 - Kim')
assert.deepEqual(read.rows, [{ kart: '12', name: 'Jon Smyth' }, { kart: '7', name: 'Ada', ms: 43512 }, { kart: '8', name: 'Milo Hart', ms: 63250 }, { kart: '9', name: '', ms: 44100 }, { kart: '10', name: 'Bo Brandt', ms: 44300 }, { kart: '13', name: 'O’Neil-Ito Jr. 3rd', ms: 45001 }, { kart: '5', name: 'Kim' }])
assert.deepEqual(read.bad, ['Kart Driver Time', '11', '43.512', '14 1:99.000'])   // never dropped without a word

// What the second reader found misread without a word: a time that is taken for another wins a heat.
const one = (s: string) => { const { rows, bad } = linesOf(s); return bad.length ? 'bad' : rows.map((x) => [x.kart, x.name, x.ms ?? 0].join('|')).join(' ') }
// On a phone in Arabic, Persian or Hindi, and with a Japanese keyboard (SRV-105).
assert.deepEqual([msOf('٤٣٫٥١٢'), msOf('۱:۰۳.۲۵'), msOf('４３．５'), kartOf('٠٧'), kartOf('१२'), one('٧ Omar ٤٣٫٥١٢')], [43512, 63250, 43500, '7', '12', '7|Omar|43512'])
assert.deepEqual(['1:03.250', '1:43.512', '12,43', '12,43.512', '12 Hana Ito 43.512 44.105', '12 Hana Ito 43.512 +0.345', '1 12 Hana Ito 43.512', '12 Hana Ito 43,512 + 1,2 s', '7 8 9'].map(one), ['bad', 'bad', 'bad', '12||43512', 'bad', '12|Hana Ito|43512', 'bad', '12|Hana Ito|43512', 'bad'])
assert.equal(one('1 12 Hana Ito 43.512\n2 8 Milo Hart 43.900 +0.388\n3 31 Sven 44.1'), '12|Hana Ito|43512 8|Milo Hart|43900 31|Sven|44100')   // places in front, counted down the list
assert.deepEqual(otherNames({ karts: [], drivers: [{ id: '12', kart: '12', name: 'Hana Ito' }, { id: '8', kart: '8', name: '' }] }, linesOf('12 Milo Hart 44.1\n8 Bo 44\n8 Bo 44.0').rows, 1), [{ kart: '12', list: 'Milo Hart', to: 'Hana Ito', toKart: '12' }])
const day: RaceOp = { k: 'day', title: 'Race', on: '2026-12-27', heats: 3 }, all = (r: Race, ops: readonly RaceOp[], now = 1): Race => ops.reduce((x, o) => step(x, o, now), r)
let r = all(blank('rc-1234567890', 'c'), [day]); r = all(r, opsOf(r, linesOf('1 Ada\n2 Bo\n3 Cleo\n4 Dan').rows, null))
const heat = (n: number, s: string): void => { r = all(r, opsOf(r, linesOf(s).rows, n)) }
heat(1, '1 40.1\n2 40.2\n3 40.2\n4 39.0'); heat(2, '1 Adda 46.3\n2 46.1\n3 46.2')
assert.equal(r.drivers[0]!.name, 'Ada')                                                           // a list does not rename who is there
assert.deepEqual(heatOf(r, 1).map((x) => [x.d.name, x.place]), [['Dan', 1], ['Ada', 2], ['Bo', 3], ['Cleo', 3]])
assert.deepEqual(dayOf(r).map((x) => [x.d.name, x.places, x.sum, x.place]), [['Bo', [3, 1], 4, 1], ['Dan', [1, null], 5, 2], ['Cleo', [3, 2], 5, 3], ['Ada', [2, 3], 5, 4]])   // who did not drive a heat comes after the last; level, the better single place, then the last heat
const n = r.times.length; heat(1, '1 40.1\n2 40.2'); assert.equal(r.times.length, n)              // the same list twice
r = all(r, [{ k: 'final', on: true }], 5); assert.deepEqual(sinceFinal(r), [])
const cut: RaceOp = { k: 'strike', driver: '4', heat: 1, ms: 39000, why: 'Cut the track' }
r = all(r, [cut, cut], 9); assert.equal(heatOf(r, 1)[0]!.d.name, 'Ada'); assert.deepEqual(sinceFinal(r).map((t) => [t.driver, t.struck!.at, t.struck!.why]), [['4', 9, 'Cut the track']])
assert.deepEqual(dayOf(r).map((x) => x.d.name), ['Bo', 'Ada', 'Cleo'])                            // with no lap that counts one is not in it
assert.equal(all(r, [{ ...cut, why: null } as RaceOp]).times.find((t) => t.ms === 39000)!.struck, undefined)
assert.equal(driverId(r, '4'), '4-2'); assert.equal(driverId(r, '9'), '9')
assert.equal(all(r, [{ k: 'time', driver: '77', heat: 1, ms: 40000 }]), r)                        // of somebody who is not there
assert.ok(![null, {}, { k: 'time', driver: '1', heat: 0, ms: 40000 }, { k: 'driver', id: '1', kart: '1', name: ' x' }, { k: 'day', title: '', on: '2026-12-27', heats: 3 }].some(goodOp))
assert.ok(!goodOp(tidy({ ...cut, why: '\u200b' })) && goodOp(tidy({ k: 'driver', id: '1', kart: '1', name: ' Ada  Abel\u200b' })))   // what only the server refused held up all that was typed after it
// A kart changed between heats, and two swapped: the driver is the same, and each heat goes by the karts that were driven in it.
let q = all(blank('rc-1234567890', 'c'), [day]); q = all(q, opsOf(q, linesOf('12 Hana\n8 Milo\n30 Jarl').rows, null)); q = all(q, [{ k: 'kart', driver: '12', heat: 3, kart: '41' }, { k: 'kart', driver: '8', heat: 3, kart: '30' }, { k: 'kart', driver: '30', heat: 3, kart: '8' }])
for (const [n, s] of [[1, '12 40\n8 41'], [2, '12 40.5\n8 41.0\n30 42.0'], [3, '41 40.1\n8 41.1\n30 42.1']] as const) q = all(q, opsOf(q, linesOf(s).rows, n))
assert.deepEqual([2, 3].map((n) => heatOf(q, n).map((x) => [x.d.name, kartAt(q, x.d, n)])), [[['Hana', '12'], ['Milo', '8'], ['Jarl', '30']], [['Hana', '41'], ['Jarl', '8'], ['Milo', '30']]])
assert.equal(q.drivers.length, 3)
// A list from before the change: nobody has 12 in heat 3, and Hana is Hana. What the kart and the name do not agree on is said.
assert.deepEqual([opsOf(q, linesOf('12 Hana 39.9').rows, 3), otherNames(q, linesOf('12 Hana 39.9\n8 Milo 39.8').rows, 3)], [[{ k: 'time', driver: '12', heat: 3, ms: 39900 }], [{ kart: '12', list: 'Hana', to: 'Hana', toKart: '41' }, { kart: '8', list: 'Milo', to: 'Jarl', toKart: '8' }]])
assert.deepEqual(opsOf(q, linesOf('12 39.9').rows, 3).map((o) => o.k), ['driver', 'time'])
q = all(q, [{ k: 'time', driver: '12', heat: 3, ms: 40200 }]); assert.deepEqual(besides(q, '12', 3).map((t) => t.ms), [40200])
// A number typed on a phone that had not heard of the change: it is asked who drove it, both ways round; and a nameless one is put with its driver.
q = all(q, [{ k: 'time', driver: '8', heat: 3, ms: 38000, kart: '8' }]); assert.deepEqual(strays(q, 3).map((x) => [x.t.ms, x.is.name, x.other.name]), [[38000, 'Milo', 'Jarl']])
assert.equal(strays(all(q, [{ k: 'time', driver: '8', heat: 3, ms: 38000, kart: '30' }]), 3).length, 0)
let w = all(q, moved(strays(q, 3)[0]!.t, strays(q, 3)[0]!.other)); assert.deepEqual([strays(w, 3).length, heatOf(w, 3)[0]!.d.name], [0, 'Jarl'])
w = all(q, [{ k: 'driver', id: '41', kart: '41', name: '' }, { k: 'time', driver: '41', heat: 3, ms: 37000, kart: '41' }]); assert.deepEqual(doubles(w, 3).map((x) => [x.kart, x.all.map((d) => d.name)]), [['41', ['Hana', '']]])
w = all(w, joined(w, w.drivers.find((d) => d.id === '41')!, w.drivers.find((d) => d.id === '12')!)); assert.deepEqual([doubles(w, 3).length, heatOf(w, 3)[0]!.d.name, w.drivers.length], [0, 'Hana', 3])
assert.deepEqual(step(q, { k: 'time', driver: '12', heat: 1, ms: 41000 }, 1, 2).times.at(-1)!.by, 2)
console.log('clubs, race day: ok')

// A table with a time for each heat (SRV-98): not a line of it is read before it is said which; an empty cell is no time, and moves none into its place.
const T = 'Kart\tDriver\tHeat 1\tHeat 2\n12\tHana Ito\t44.905\t44.105\n8\tMilo\t\t43.905\n32\tPia\t43.391\tDNS\n7\tBo\t45.1\t45.2\t46.3\n5 Kim 44.0', col = (s: string, n?: number) => { const { rows, bad } = linesOf(s, n); return [rows.map((x) => `${x.kart} ${x.name} ${x.ms ?? '-'}`), bad] }
assert.deepEqual([linesOf(T).table, col(T)], [{ n: 2, first: ['44.905', '44.105'] }, [[], ['12 Hana Ito 44.905 44.105', '8 Milo 43.905', '32 Pia 43.391 DNS', '7 Bo 45.1 45.2 46.3', '5 Kim 44.0', 'Kart Driver Heat 1 Heat 2']]])
assert.deepEqual(col(T, 1), [['12 Hana Ito 44905', '8 Milo -', '32 Pia 43391'], ['7 Bo 45.1 45.2 46.3', '5 Kim 44.0', 'Kart Driver Heat 1 Heat 2']])
assert.deepEqual(col(T, 2), [['12 Hana Ito 44105', '8 Milo 43905', '32 Pia -'], ['7 Bo 45.1 45.2 46.3', '5 Kim 44.0', 'Kart Driver Heat 1 Heat 2']])
assert.deepEqual(col(T, 0)[0], ['12 Hana Ito -', '8 Milo -', '32 Pia -', '7 Bo -', '5 Kim 44000'])   // the drivers alone
assert.deepEqual([col('12,Hana,44.9,44.1\n8,Milo,43.9,44.2', 2)[0], col('1 12 Hana 43,512 44,105 +0,5\n2 8 Milo - 43,9', 2)[0], linesOf('12 Hana - 43.5\n8 Milo 44.1').table], [['12 Hana 44100', '8 Milo 44200'], ['12 Hana 44105', '8 Milo 43900'], undefined])
