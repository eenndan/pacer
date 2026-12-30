// By whose clock it was yesterday (SRV-99.39): in Los Angeles, Berlin and Auckland, on both sides of the world's midnight. The clock of the program is set for each.
import assert from 'node:assert/strict'
import { dayAgo, dayNow } from '../friends/faces'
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
  // What was driven since it was said: that day or later, not the day before, at whatever hour it was said.
  const lap = (id: string, droveOn?: string) => ({ id, createdAt: at(12, 0, 16), droveOn, lapTimeS: 40, conditions: 'Dry' }) as never as Parameters<typeof sinceIts>[0][number]
  for (let h = 0; h < 24; h++) assert.deepEqual(sinceIts([lap('before', '2027-01-13'), lap('that', '2027-01-14'), lap('after', '2027-01-15'), lap('none')], 'x', at(h)).map((l) => l.id), ['that', 'after', 'none'], `${zone}: said at ${h}`)
}
console.log('zones: a day is the reader\'s own in three places')
