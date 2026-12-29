// Before each online walk (scripts/online.mjs): a wait that waits for nothing is an error there too (wait-guard.mjs). `another` waited so for who was signed in, and ran into the page's own fresh start (#1695).
// And a Chrome that draws nothing more is woken (not one with a folder of its own, as `homescreen` has), as beside the walks of the app alone (awake.mjs).
import { chromium } from 'playwright'
import { AWAKE, awake } from './awake.mjs'
import { guardWaits, tellsWhy } from './wait-guard.mjs'

const launch = chromium.launch.bind(chromium)
let times = 0
/** Once in a walk is Chrome's; more is what its pages ask of it, and it is red however it ends. online.mjs shows both lines. */
const woke = (page) => {
  times++
  console.log(`woken: Chrome drew nothing more at ${page.url().replace(/^https?:\/\/[^/]+/, '')}, and its drawing was begun anew (awake.mjs)`)
  if (times > 1) console.log(`FAIL Chrome stopped drawing ${times} times in this walk alone: once is Chrome's, more is what the pages ask of it`)
}
process.on('exit', () => { if (times > 1) process.exitCode ||= 1 })
/** A picture that goes into a file is for people to look at, and no walk judges by it. On a slow machine one ran out of its eight seconds and a walk that had been well was red (`club`, #1723):
 *  it is told of, and the walk goes on; so is one that was under way as another page was woken. One without a file is read by the walk, and is a fault as before. */
const keepsake = (page) => {
  const take = page.screenshot.bind(page)
  page.screenshot = (o = {}) => take(o).catch((e) => { if (!o.path || !(e.name === 'TimeoutError' || /Unable to capture screenshot/.test(e.message))) throw e; console.log(`told: no picture ${o.path.split('/').slice(-2).join('/')}: ${e.message.split('\n')[0]}`) })
}
/** `npm run online -- --throttle 8`: each page has an eighth of a processor, as beside the walks of the app alone. */
const slow = Number(process.env.PACER_THROTTLE ?? 1), slowed = async (p) => { if (slow > 1) await p.context().newCDPSession(p).then((c) => c.send('Emulation.setCPUThrottlingRate', { rate: slow })).catch(() => {}) }
chromium.launch = async (o = {}) => {
  const b = await launch({ ...o, args: [...(o.args ?? []), ...AWAKE] }), look = awake(b, woke, 3, 2000), open = b.newContext.bind(b)
  b.newContext = async (...a) => { const c = await open(...a); c.on('page', (p) => { keepsake(p); void look(p); void slowed(p) }); return c }
  const p = await b.newPage()
  tellsWhy(guardWaits(p))
  await p.close()
  return b
}
