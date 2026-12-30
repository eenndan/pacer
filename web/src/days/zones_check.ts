// By whose clock it was yesterday (SRV-99.39): in Los Angeles, Berlin and Auckland, on both sides of the world's midnight. The clock of the program is set for each.
import assert from 'node:assert/strict'
import { dayAgo, dayNow, sentOn } from '../friends/faces'
import { sinceIts } from '../reviews/since'
import { isoOf } from './when'

/** So many minutes after midnight of the 14th of January there. */
const at = (h: number, m = 0, d = 14): number => new Date(2027, 0, d, h, m).getTime()
for (const zone of ['America/Los_Angeles', 'Europe/Berlin', 'Pacific/Auckland']) {
  process.env.TZ = zone
  assert.equal(isoOf(at(23, 59)), '2027-01-14', zone)
  // A lap file: sent at each hour, looked at later that day, and the next morning.
  for (let h = 0; h < 23; h++) { assert.equal(dayAgo(dayNow(at(h)), at(23, 30)), 'Today', `${zone}: sent at ${h}`); assert.equal(dayAgo(dayNow(at(h)), at(0, 30, 15)), 'Yesterday', `${zone}: sent at ${h}, the day after`) }
  assert.equal(dayAgo(dayNow(at(12)), at(12, 0, 17)), '3 days ago', zone)
  // Opened within the first hours of a day by who sent it; and from further east, on the evening before: it was cut to now (friends/talks.ts), and is of that day.
  assert.equal(dayAgo(Math.min(dayNow(at(0, 30)), Math.max(at(0, 30), dayNow(at(0, 30)))), at(0, 40)), 'Today', zone)
  const cut = Math.min(dayNow(at(12, 0, 15)), Math.max(at(21), dayNow(at(21)))); assert.equal(dayAgo(cut, at(21, 5)), 'Today', zone)
  assert.equal(dayAgo(cut, at(12, 0, 16)), zone === 'America/Los_Angeles' ? 'Yesterday' /* there it was the 15th in London already: nothing was cut */ : '2 days ago', zone)
  assert.match(sentOn(dayNow(at(16))), /14/, zone)
  // What was driven since it was said: that day or later, not the day before, at whatever hour it was said.
  const lap = (id: string, droveOn?: string) => ({ id, createdAt: at(12, 0, 16), droveOn, lapTimeS: 40, conditions: 'Dry' }) as never as Parameters<typeof sinceIts>[0][number]
  for (let h = 0; h < 24; h++) assert.deepEqual(sinceIts([lap('before', '2027-01-13'), lap('that', '2027-01-14'), lap('after', '2027-01-15'), lap('none')], 'x', at(h)).map((l) => l.id), ['that', 'after', 'none'], `${zone}: said at ${h}`)
}
console.log('zones: a day is the reader\'s own in three places')
