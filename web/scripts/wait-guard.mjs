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
  let was, from = 0, looks = 0
  for (const end = Date.now() + timeout; ;) {
    // Between two pages there is nobody to ask, and nothing stands.
    const now = await page.evaluate(f, arg).then((v) => [v], (e) => { if (/Execution context was destroyed|navigation|Cannot find context/i.test(e.message)) return null; throw e })
    if (now && JSON.stringify(now) === was) { if (++looks >= 5 && Date.now() - from >= ms) return now[0] } else { was = now ? JSON.stringify(now) : undefined; from = Date.now(); looks = 0 }
    if (Date.now() > end) throw new Error(`does not come to rest in ${timeout / 1000} s, last ${was}: ${what}`)
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))).catch(() => {})
  }
}
