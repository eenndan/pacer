// A wait that waits for nothing (WEB-158, WEB-163): `page.waitForFunction` of this Playwright takes the promise its predicate gives for a
// yes, also when that promise comes to false, so such a wait is over at once. guardWaits() makes it an error that says so; what has to be
// asked of the store or the caches is waited for with answers().

const guarded = new WeakSet()

/** Every waitForFunction from now on, on any page of this process, throws when its predicate gives a promise. Resolves to `page`. */
export function guardWaits(page) {
  const proto = Object.getPrototypeOf(page.mainFrame())   // Page.waitForFunction is its main frame's
  if (guarded.has(proto)) return page
  guarded.add(proto)
  const wait = proto.waitForFunction
  proto.waitForFunction = function (f, ...rest) {
    if (typeof f !== 'function') return wait.call(this, f, ...rest)
    const held = () => {}
    held.toString = () => `(a) => { const r = (${f})(a); if (typeof r?.then === 'function') { r.then(() => {}, () => {}); throw new Error('waitForFunction was given a promise and would not have waited: use answers() of wait-guard.mjs') } return r }`
    return wait.call(this, held, ...rest)
  }
  return page
}

/** Why a press or a wait ran out of its time stands at the end of Playwright's message, many lines on, and most walks print its first three: "waiting for locator('.cm-send')" was said of a button that
 *  was there and could not be pressed (SRV-94). What was met on the way is put into the third line, each thing once, with how often. Resolves to `page`. */
export function tellsWhy(page) {
  const proto = Object.getPrototypeOf(page.locator('html'))
  if (guarded.has(proto)) return page
  guarded.add(proto)
  for (const name of ['check', 'click', 'dblclick', 'dragTo', 'fill', 'focus', 'getAttribute', 'hover', 'innerText', 'inputValue', 'press', 'pressSequentially', 'scrollIntoViewIfNeeded', 'selectOption', 'setChecked', 'setInputFiles', 'tap', 'textContent', 'uncheck', 'waitFor']) {
    const does = proto[name]
    proto[name] = async function (...a) { try { return await does.apply(this, a) } catch (e) { const was = e.message, why = whyOf(was), at = e.stack; e.message = why; e.stack = at?.replace(was, () => why); throw e } }
  }
  return page
}
/** The message with its log on one line. */
export function whyOf(message) {
  const [head, log] = message.replace(/\x1b\[\d+m/g, '').split(/\n?Call log:\n/)
  if (!log) return message
  const met = new Map()
  for (const l of log.split('\n')) { const [, n, what] = /^\s*(?:-\s*)?(?:(\d+) × )?(.*)$/.exec(l); if (what && !/^(retrying|waiting \d+ms|scrolling into view|done scrolling|attempting)/.test(what)) met.set(what, (met.get(what) ?? 0) + Number(n ?? 1)) }
  return `${head}\nCall log:\n  - ${[...met].map(([what, n]) => (n > 1 ? `${what} (${n} times)` : what)).join(' · ').slice(0, 900)}`
}

/** Waits until `f(arg)`, which may be async, comes to something true in the page; resolves to it. */
export async function answers(page, f, arg, { timeout = 30000, what = String(f).slice(0, 120) } = {}) {
  for (const until = Date.now() + timeout; ;) {
    const got = await page.evaluate(f, arg)
    if (got) return got
    if (Date.now() > until) throw new Error(`not so after ${timeout / 1000} s: ${what}`)
    await page.waitForTimeout(50)
  }
}

/** Waits until what `f(arg)` gives has been the same for `ms`, and for five looks of two drawn frames each: on a slow machine that is as much of the page's own work as on a quick one. Resolves to it. */
export async function stands(page, f, arg, { ms = 250, timeout = 20000, what = String(f).slice(0, 120) } = {}) {
  let was, from = 0, looks = 0, all = 0; const seen = []
  for (const end = Date.now() + timeout; ;) {
    // Between two pages there is nobody to ask, and nothing stands.
    const now = await page.evaluate(f, arg).then((v) => [v], (e) => { if (/Execution context was destroyed|navigation|Cannot find context/i.test(e.message)) return null; throw e })
    if (now && JSON.stringify(now) === was) { if (++looks >= 5 && Date.now() - from >= ms) return now[0] } else { was = now ? JSON.stringify(now) : undefined; seen.push(String(was).slice(0, 12)); from = Date.now(); looks = 0 }
    if (Date.now() > end) throw new Error(`does not come to rest in ${timeout / 1000} s, last ${was}, looked at ${all} times and other ${seen.length - 1} times (${seen.slice(-6).join(', ')}): ${what}`)   // looked at seldom: the page hardly draws; other often: it does change
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))).catch(() => {}); all++
  }
}
