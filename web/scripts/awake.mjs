// A Chrome that paints without a graphics chip (`--plain`) stops drawing now and then: the page asks for new tiles just as the painting of those before ends, they are never painted, and
// that page gets no frame any more, though its code and its films run on (SRV-94, taped; about once in 450 to 1,000 laps of Watch). That is Chrome's, and nothing in the page ends it, nor
// a picture taken, another size or scale, a window put away and back, or a call for memory. Its drawing process begun anew does, in half a second, for each page as it stands.
// Nothing is tried again and no wait is longer: the walk goes on in the same page, and the log says that it was so. It takes about three seconds until that is done: the name of
// a corner in Watch stands no longer than five. A wait shorter than those three is still red. A second time in one walk is the page's fault: it asks for more than can be painted (smoke.mjs).

/** What a browser is started with for this: otherwise it ends itself at the third time. */
export const AWAKE = ['--disable-gpu-process-crash-limit']

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
/** Whether a frame comes before twelve turns of a timer have gone by. A page whose own code is busy has no such turns either, and answers late or never: that is its own fault, and stays one. */
const FRAME = 'new Promise((ok) => { let n = 0; const t = setInterval(() => { if (++n > 12) { clearInterval(t); ok(false) } }, 100); requestAnimationFrame(() => { clearInterval(t); ok(true) }) })'
/** In a world beside the page's: a walk that takes requestAnimationFrame away means the page, and not this. */
async function draws(cdp) {
  const { frameTree } = await cdp.send('Page.getFrameTree'), { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'awake' })
  return (await cdp.send('Runtime.evaluate', { contextId, expression: FRAME, awaitPromise: true, returnByValue: true })).result.value
}

/** Looks after each page it is given, until that is closed. `woke(page)` is told of each time. */
export function awake(browser, woke) {
  let all, last = 0
  return async (page) => {
    const cdp = await page.context().newCDPSession(page).catch(() => null)
    for (let still = 0; cdp && !page.isClosed();) {
      // It went to another page in the middle of it, or is closed: no answer is none.
      still = await Promise.race([draws(cdp), wait(8000)]).catch(() => null) === false ? still + 1 : 0
      if (still > 1) {
        still = 0
        // One start is for all pages.
        if (Date.now() - last > 5000) { last = Date.now(); await (all ??= browser.newBrowserCDPSession()).then((s) => s.send('Browser.crashGpuProcess')).then(() => woke(page), () => {}) }
      }
      if (!still) await wait(500)
    }
  }
}
