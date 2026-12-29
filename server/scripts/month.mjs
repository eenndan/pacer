// What a month comes to at Cloudflare's prices, for so many drivers (SRV-99): `node scripts/month.mjs [100 1000 20000]`. Every figure that is supposed stands here, once; the measured ones are from scripts/sunday.mjs, scripts/raceday.mjs and
// web/scripts/online/spent.mjs on a store of 20,000 drivers (docs/research/many-drivers.md, "A Sunday evening"). It asks nobody anything. A dollar figure is without VAT, domain and logs.
/** Supposed, of one driver in a month: nobody has counted a real one. */
const SAYS = { visits: 20, questions: 170 /* half an evening of spent.mjs */, files: 580 * 4 + 20 * 5 /* four new versions, and a few each visit */, films: 200 /* parts of films and pictures asked for */, laps: 10, mails: 2, likes: 60, words: 10 }
/** Of a hundred drivers: hours in which a race is on with sixty at the track and two who type. */
const RACE_HOURS = 2
/** Measured. Rows read a question, and written by those that only look; written by a lap, a like, a word; tellings a question. */
const IS = { read: 260, wrote: 0.08, lap: 110 /* 88 measured, the mean of 60 shared in four evenings (54 to 158 by evening; 285 to 620 where hundreds follow). The rest, of its clip, is supposed */, like: 11, word: 22, told: 0.04, cpuMs: 5 /* supposed */, race: { asked: 110_000, read: 17e6, wrote: 5400, told: 360_000 }, clean: { rounds: 96 * 30.4, read: 56_000, wrote: 500 }, lapKB: 5.9, clipMB: 39 /* with the small one, the cover and the sound */ }
const over = (n, free, price, per = 1e6) => (Math.max(0, n - free) / per) * price, m = (n) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} M`
export function month(d, after = 1) {
  const q = d * SAYS.visits * SAYS.questions, races = (d / 100) * RACE_HOURS, full = Math.min(1, d / 20_000), n = {
    requests: q + d * (SAYS.files + SAYS.films) + races * IS.race.asked,
    // A small store reads less for the same page: a list there is shorter. By half where there are few.
    read: q * IS.read * (0.5 + full / 2) + races * IS.race.read + IS.clean.rounds * IS.clean.read * full,
    wrote: q * IS.wrote + d * (SAYS.laps * IS.lap + SAYS.likes * IS.like + SAYS.words * IS.word) + races * IS.race.wrote + IS.clean.rounds * IS.clean.wrote * full,
    told: q * IS.told + d * SAYS.visits * 2 + races * IS.race.told, mails: d * SAYS.mails, dbGB: (d * SAYS.laps * IS.lapKB * after) / 1e6, clipsGB: (d * SAYS.laps * IS.clipMB * after) / 1000,
  }
  const usd = { plan: 5, requests: over(n.requests, 10e6, 0.3), CPU: over((q + races * IS.race.asked) * IS.cpuMs, 30e6, 0.02), 'rows read': over(n.read, 25e9, 0.001), 'rows written': over(n.wrote, 50e6, 1), database: over(n.dbGB, 5, 0.75, 1), 'live lines': over(n.told, 1e6, 0.15), mail: over(n.mails, 3000, 0.35, 1000), clips: over(n.clipsGB, 10, 0.0185, 1) + over(d * SAYS.laps * 8, 1e6, 4.5) + over(d * SAYS.films, 10e6, 0.36) }
  return { n, usd, all: Object.values(usd).reduce((a, b) => a + b, 0) }
}
const many = process.argv.slice(2).map(Number), D = many.length ? many : [100, 1000, 20_000], $ = (x) => (x < 0.05 ? '-' : `$${x < 10 ? x.toFixed(1) : x.toFixed(0)}`)
for (const after of [1, 12]) {
  const all = D.map((d) => month(d, after))
  console.log(`\n| ${after === 1 ? 'the first month' : `the ${after}th month`} | ${D.map((d) => `${d.toLocaleString('en')} drivers`).join(' | ')} |\n|---|${D.map(() => '---|').join('')}`)
  for (const k of Object.keys(all[0].usd)) console.log(`| ${k} | ${all.map((x) => $(x.usd[k])).join(' | ')} |`)
  console.log(`| **in all** | ${all.map((x) => `**${$(x.all)}**`).join(' | ')} |`)
  if (after === 1) for (const [k, f] of Object.entries({ requests: m, read: m, wrote: m, told: m })) console.log(`| (${k}) | ${all.map((x) => f(x.n[k])).join(' | ')} |`)
  console.log(`| (database, clips) | ${all.map((x) => `${x.n.dbGB.toFixed(1)} GB${x.n.dbGB > 10 ? ', more than one holds' : ''}; ${(x.n.clipsGB / 1000).toFixed(2)} TB`).join(' | ')} |`)
}
