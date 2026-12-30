// tsx src/clubs/race_check.ts: who came where on a race day, and what is read out of a list (SRV-98).
import assert from 'node:assert/strict'
import { besides, blank, cameOn, changed, fixOps, FIXED, heatsOf, movedOn, oddOnes, otherwise, STOOD, doubles, joined, moved, strays, kartAt, dayOf, driverId, goodOp, heatOf, kartOf, linesOf, msOf, opsOf, otherNames, sinceFinal, step, tidy, type Race, type RaceOp } from './race'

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

// A table with a time for each heat (SRV-98): not a line of it is read before it is said which, and what stands in another heat, or may, is never this one's.
const T = 'Kart\tDriver\tHeat 1\tHeat 2\n12\tHana Ito\t44.905\t44.105\n8\tMilo\t\t43.905\n32\tPia\t43.391\tDNS\n7\tBo\t45.1\t45.2\t46.3\n5\tKim\t44.0', col = (s: string, n?: number) => { const { rows, bad } = linesOf(s, n); return [rows.map((x) => `${x.kart} ${x.name} ${x.ms ?? '-'}`), bad] }
const cols = (s: string) => linesOf(s).table?.cols.map((c) => [c.name, c.eg].filter(Boolean).join(' ')) ?? null
assert.deepEqual([cols(T.replace('\t46.3', '')), col(T)[0]], [['Heat 1 44.905', 'Heat 2 44.105'], []])
assert.deepEqual(col(T, 1), [['12 Hana Ito 44905', '8 Milo -', '32 Pia 43391', '7 Bo 45100', '5 Kim 44000'], ['Kart Driver Heat 1 Heat 2']])
assert.deepEqual(col(T.replace('\t46.3', ''), 1)[1], [])   // where they name each column its headings stand on the choices
assert.deepEqual(col(T, 2)[0], ['12 Hana Ito 44105', '8 Milo 43905', '32 Pia -', '7 Bo 45200', '5 Kim -'])
assert.deepEqual(col(T, 0)[0], ['12 Hana Ito -', '8 Milo -', '32 Pia -', '7 Bo -', '5 Kim -'])   // the drivers alone
// What the second reader found put into another heat without a word. An empty cell is one, whatever is between them; where that cannot be seen, the line is not read.
assert.deepEqual([1, 2, 3].map((n) => col('12;Hana;44,9;44,1;44,0\n8;Milo;;43,8;43,7\n7;Bo;43,1;;43,3', n)[0]), [['12 Hana 44900', '8 Milo -', '7 Bo 43100'], ['12 Hana 44100', '8 Milo 43800', '7 Bo -'], ['12 Hana 44000', '8 Milo 43700', '7 Bo 43300']])
assert.deepEqual(col('12,Hana,44.9,44.1,44.0\n8,Milo,,43.8,43.7', 2)[0], ['12 Hana 44100', '8 Milo 43800'])
assert.deepEqual(col('12 Hana 44.9 44.1 44.0\n8 Milo 43.8 43.7\n7 Bo 43.1 43.2', 2), [['12 Hana 44100'], ['8 Milo 43.8 43.7', '7 Bo 43.1 43.2']])
assert.deepEqual([cols('Kart\tDriver\tHeat 1\tHeat 2\n12\tHana\t44.905\t\n8\tMilo\t\t43.8'), cols('12\tHana\tDNS\t44.905\n8\tMilo\t43.8\tDNS'), cols('12 Hana DNS 44.905\n8 Milo 43.8 DNS')], [['Heat 1 44.905', 'Heat 2 43.8'], ['43.8', '44.905'], ['44.9', '44.905'].slice(0, 0).concat(['DNS', '44.905'])])
const L = 'Heat 1\n12 Hana 44.9\n8 Milo 43.8\n\nHeat 2\n12 Hana 44.1\n8 Milo 43.9'
assert.deepEqual([cols(L), col(L)[0], col(L, 2)[0], col(L, 0)[0]], [['Heat 1', 'Heat 2'], [], ['12 Hana 44100', '8 Milo 43900'], ['12 Hana -', '8 Milo -', '12 Hana -', '8 Milo -']])
// One odd line is an odd line, and the others are read as ever.
assert.deepEqual([cols('12 Hana 44.905\n8 Milo 43.8\n7 Bo 43.1 43.4\n5 Kim 44.4'), col('12 Hana 44.905\n8 Milo 43.8\n7 Bo 43.1 43.4\n5 Kim 44.4')], [null, [['12 Hana 44905', '8 Milo 43800', '5 Kim 44400'], ['7 Bo 43.1 43.4']]])
// Places in front are counted over all lines; what stands behind the time is no time of a heat; and a table with one time in it asks nothing.
assert.deepEqual(col('1\t12\tHana\t44.9\t43.512\t\n2\t8\tMilo\t45\t44.105\t+0.593\n3\t7\tBo\t44.8\t44.912\t+1.4', 2)[0], ['12 Hana 43512', '8 Milo 44105', '7 Bo 44912'])
assert.deepEqual([cols('1;12;Hana;43.512;-\n2;8;Milo;44.105;0.593'), col('1;12;Hana;43.512;-\n2;8;Milo;44.105;0.593')[0]], [null, ['12 Hana 43512', '8 Milo 44105']])
assert.deepEqual(col('1 12 Hana 43.512\n2 8 Milo 44.105 0.593\n3 7 Bo 44.2 0.7')[0], ['12 Hana 43512'])
assert.deepEqual([one('12 Hana DNS 43.5'), cols('12 Hana - 43.5\n8 Milo 44.1')], ['bad', null])
assert.deepEqual([one('12\tAda dq\t43.5'), one('12 Ada nc 43.5'), one('12 Kim Nt\n8 Bo dns')], ['12|Ada dq|43500', '12|Ada nc|43500', '12|Kim Nt|0 8|Bo dns|0'])   // names, too
// Of heats on one surface alone, the best against the first.
assert.deepEqual([[[1, 38412, 'Dry'], [2, 37650, 'Dry'], [3, 37120, 'Dry']], [[1, 38412, 'Wet'], [2, 37650, 'Dry']], [[1, 37120, 'Dry'], [2, 38412, 'Dry']], [[2, 38412, 'Dry']], []].map((x) => cameOn(x.map(([heat, ms, is]) => ({ heat: heat as number, ms: ms as number, is: is as 'Dry' })))), ['1.292 s quicker in heat 3 than in heat 1', '', '', '', ''])

{
// A timekeeper's list that comes again, put right (SRV-98): the wrong time was the quicker one, and won under every list that was to correct it; and a time that is in the list no more was not spoken of at all.
const V1 = '12\tHana\t45.405\n21\tLeon\t42.261\n8\tMilo\t34.238\n19\tDana\t44.201\n29\tMaja\tDNS\n30\tJarl\t43.695\n5\tMina\t43.821', V2 = V1.replace('45.405', '42.261').replace('Leon\t42.261', 'Leon\t45.405').replace('34.238', '43.238').replace('Dana\t44.201', 'Dana\tDNS').replace('Maja\tDNS', 'Maja\t44.201')
const lay = (r: Race, ops: readonly RaceOp[], now = 1): Race => ops.reduce((x, o) => step(x, o, now), r), order = (r: Race) => heatOf(r, 1).map((x) => `${x.d.id} ${x.ms}`).join(), rows = (x: string) => linesOf(x).rows
let w = lay({ ...blank('rc-0000000000', 'c'), heats: ['Dry'] }, opsOf(blank('rc-0000000000', 'c'), rows(V1), 1))
const odd = (r: Race) => oddOnes(r, 1).map((x) => x.d.id).join(); assert.equal(odd(w), '8'); assert.equal(odd(lay(w, [{ k: 'strike', driver: '8', heat: 1, ms: 34238, why: 'x' }])), ''); assert.equal(odd(lay(w, [{ k: 'time', driver: '30', heat: 1, ms: 34100 }])), '30,8')   // two slips do not hide each other
assert.deepEqual(otherwise(w, rows(V1), 1), []); assert.deepEqual(otherwise(w, rows(V2), 1).map((x) => `${x.d.id} ${x.had} ${x.ms}`), ['8 34238 43238', '12 45405 42261', '19 44201 null', '21 42261 45405'])
assert.equal(heatOf(lay(w, opsOf(w, rows(V2), 1)), 1)[0]!.ms, 34238)   // both kept: the quicker one counts, as it says
w = lay(w, [{ k: 'final', on: true }], 10)
const v2 = lay(w, fixOps(w, rows(V2), 1), 20); assert.equal(order(v2), '12 42261,8 43238,30 43695,5 43821,29 44201,21 45405'); assert.deepEqual(otherwise(v2, rows(V2), 1), []); assert.deepEqual(fixOps(v2, rows(V2), 1), [])
assert.deepEqual(changed(v2).map((x) => [x.d.id, x.was, x.is, x.why].join()), ['8,34238,43238,' + FIXED, '12,45405,42261,' + FIXED, '19,44201,,' + FIXED, '21,42261,45405,' + FIXED, '29,,44201,'])
assert.deepEqual(movedOn(v2).map((x) => `${x.d.id} ${x.was} ${x.place}`), ['12 6 1', '8 1 2', '29 null 5', '21 2 6'])
assert.equal(order(lay(v2, fixOps(v2, rows(V1), 1), 30)), order(w))   // the first list was right after all: what the second struck out counts again
// What a person struck out for a reason stays so, and what they put in its place stands, whatever list comes.
const cutOff = lay(v2, [{ k: 'strike', driver: '30', heat: 1, ms: 43695, why: 'Cut the track' }, { k: 'time', driver: '30', heat: 1, ms: 44655 }], 25); assert.deepEqual(otherwise(cutOff, rows(V2), 1), []); assert.deepEqual(fixOps(cutOff, rows(V2), 1), [])
// The second half of a list says nothing of the first; a line that says "DNS" does.
assert.deepEqual(otherwise(v2, rows('40 Ada 44.1\n41 Bo 44.2\n42 Kim 44.3'), 1), []); assert.deepEqual(otherwise(v2, rows('12\tHana\tDNS\t'), 1).length, 0)
assert.deepEqual(otherwise(v2, linesOf('12;Hana;DNS;44.1\n40;Ada;44.1;44.2', 1).rows, 1).map((x) => `${x.d.id} ${x.ms}`), ['12 null'])
// Which column is which heat: by headings that say so, or by their order where there are none. A best lap, a sector or a total is no heat.
const say = (h: string, n = 2) => { const k = h.split('\t').length, line = (x: number) => Array.from({ length: k }, (_, i) => `43.${x}${i}`).join('\t'); return heatsOf(linesOf(`${h.trim() ? `Kart\tName\t${h}\n` : ''}1\tA\t${line(1)}\n2\tB\t${line(2)}`).table!, n) }
assert.deepEqual([say('Heat 2\tHeat 1'), say('Lauf 1\tLauf 2'), say(' \t '), say('Heat 2 (10 laps)\tHeat 1 (10 laps)')], [[2, 1], [1, 2], [1, 2], [2, 1]])
assert.deepEqual([say('Best\tLast'), say('Sector 1\tSector 2'), say('Heat 1\tTotal'), say('Heat 2\tHeat 3'), say('Heat 1\tHeat 2\tBest', 3), say('Heat 1\tHeat 2', 3)], Array(6).fill(null))
// Final, taken back after people had read it, and final again: what was changed since the first time is still said. Pressed too early it is not.
const again = lay(lay(v2, [{ k: 'final', on: false }], 10 + STOOD + 1), [{ k: 'final', on: true }], 10 + STOOD + 2); assert.equal(changed(again).length, 5); assert.equal(changed(lay(lay(v2, [{ k: 'final', on: false }], 30), [{ k: 'final', on: true }], 31)).length, 0)
// Under protest it counts, till it is struck out or said to be settled; and who wants their name out stands there by the kart, whatever is pasted.
const doubt = lay(v2, [{ k: 'doubt', driver: '30', heat: 1, ms: 43695, why: 'Cut the track' }]); assert.equal(order(doubt), order(v2)); assert.equal(doubt.times.filter((t) => t.doubt).length, 1)
for (const why of ['Cut the track', null]) assert.equal(lay(doubt, [{ k: why ? 'strike' : 'doubt', driver: '30', heat: 1, ms: 43695, why }]).times.filter((t) => t.doubt).length, 0)
const gone = lay(v2, [{ k: 'driver', id: '19', kart: '19', name: '', bare: true }]), still = lay(gone, [...fixOps(gone, rows(V1), 1), { k: 'driver', id: '19', kart: '19', name: 'Dana' }]); assert.deepEqual(still.drivers.find((d) => d.id === '19'), { id: '19', kart: '19', name: '', bare: true }); assert.equal(order(gone), order(v2))
assert.equal(lay(gone, [{ k: 'driver', id: '19', kart: '19', name: 'Dana', bare: false }]).drivers.find((d) => d.id === '19')!.name, 'Dana'); assert.deepEqual([true, false].map((bare) => goodOp({ k: 'driver', id: '1', kart: '1', name: 'A', bare })), [false, true])
}
{
  // What the second reader broke.
  const lay = (r: Race, ops: readonly RaceOp[], now = 1): Race => ops.reduce((x, o) => step(x, o, now), r), rows = (x: string) => linesOf(x).rows, none = blank('rc-0000000000', 'c')
  const list = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `${i + from} D${String.fromCharCode(97 + i)} 43.${100 + i + from}`).join('\n'), full = lay({ ...none, heats: ['Dry'] }, opsOf(none, rows(list(20)), 1))
  const broken = linesOf(list(20).replace('43.108', '43.2 ?')); assert.equal(broken.bad.length, 1); assert.deepEqual(otherwise(full, broken.rows, 1, broken.bad.length), [])   // a line that could not be read is not "no time"
  assert.deepEqual(otherwise(full, rows(list(10)), 1), []); assert.equal(otherwise(full, rows(list(16)), 1).length, 4)   // half a list says nothing of the other half
  // Taken away by one list, and in the next one again.
  const less = lay(full, fixOps(full, rows(list(19)), 1)); assert.equal(heatOf(less, 1).length, 19); assert.deepEqual(otherwise(less, rows(list(20)), 1).map((x) => [x.d.id, x.had.length, x.ms]), [['20', 0, 43120]]); assert.equal(heatOf(lay(less, fixOps(less, rows(list(20)), 1)), 1).length, 20)
  // Struck out before it was final, let count after, and struck out again: what counted then is not known any more, and is not said.
  const it: RaceOp = { k: 'strike', driver: '1', heat: 1, ms: 43101, why: 'x' }, thrice = lay(lay(lay(lay(full, [it], 5), [{ k: 'final', on: true }], 10), [{ ...it, why: null }], 20), [it], 30); assert.deepEqual([changed(thrice), movedOn(thrice)], [[], []])
  const both = lay(thrice, [{ k: 'strike', driver: '2', heat: 1, ms: 43102, why: 'y' }], 40); assert.deepEqual(changed(both).map((x) => x.d.id), ['2'])   // of the others it is
  // Since they were told last, and not since it was final.
  const two = lay(lay(lay(full, [{ k: 'final', on: true }], 10), [it], 20), [{ k: 'strike', driver: '2', heat: 1, ms: 43102, why: 'y' }], 40); assert.deepEqual([changed(two).length, changed(two, 30).map((x) => x.d.id), movedOn(two, 30)[0]], [2, ['2'], { d: two.drivers[2], was: 2, place: 1 }])
  assert.equal(changed(lay(two, [{ k: 'out', id: '9' }], 50)).length, 2); assert.deepEqual(movedOn(lay(two, [{ k: 'out', id: '9' }], 50)), [])
  // A name that went stands in no reason, and comes back by no list that knows the kart they began with.
  const gone = lay(full, [{ k: 'strike', driver: '2', heat: 1, ms: 43102, why: 'It was Da’s' }, { k: 'kart', driver: '1', heat: 1, kart: '41' }, { k: 'driver', id: '1', kart: '1', name: '', bare: true }]); assert.ok(!JSON.stringify(gone).includes('Da')); assert.deepEqual(opsOf(gone, rows('1 Da 44.0'), 1).map((o) => o.k), ['time'])
}
console.log('clubs, a list put right: ok')
