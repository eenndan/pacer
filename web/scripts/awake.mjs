// A Chrome that paints without a graphics chip (`--plain`) stops drawing now and then: the page asks for new tiles just as the painting of those before ends, they are never painted, and
// that page gets no frame any more, though its code and its films run on (SRV-94, taped; about once in 450 to 1,000 laps of Watch). That is Chrome's, and nothing in the page ends it, nor
// a picture taken, another size or scale, a window put away and back, or a call for memory. Its drawing process begun anew does, in half a second, for each page as it stands.
// Nothing is tried again: the walk goes on in the same page, and the log says that it was so. It takes three to six seconds until that is done, so a wait shorter than that is still red. The
// name of a corner in Watch stands no longer than five. A second time in one walk is the page's fault: it asks for more than can be painted (smoke.mjs, online-waits.mjs, edge-cases.mjs).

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

/** The session of a page and what it says: a frame, none, or null: it went to another page in the middle of it, or is closed, or its code is busy. */
const looker = (page) => page.context().newCDPSession(page).then((cdp) => () => Promise.race([draws(cdp), wait(8000)]).catch(() => null), () => null)

/** Why nothing went on in a page whose walk ran out of its time, in words: a press waits for two frames, and says no more than that it waits. */
export const stands = async (page) => { const is = await (await looker(page))?.(); return is ? 'the page draws' : is === false ? 'the page gets no frame, and its own code has time: Chrome draws it no more' : 'the page did not say whether it draws: its own code is busy, or it was going to another page' }

/** Looks after each page it is given, until that is closed. `woke(page)` is told of each time. `most`: how many looks without a frame, of a good second each, are one too many.
 *  `rest`: ms from one look to the next while all is well; looking costs too, where the machine has more to do than it can. */
export function awake(browser, woke, most = 2, rest = 500) {
  const open = browser.newContext.bind(browser)
  let all, last = 0, other
  // An empty page beside them. Where that gets no frame either, all of the drawing is busy, with a picture or a recording that is worked through (six seconds seen), and it comes again by
  // itself. In the fault one page stands and the others are drawn: of 650 pictures on a machine with too much to do, none had that for two looks on end.
  // Opened with the first page looked after: opened when it is asked, it came to its frame only once a picture was over, and a healthy page was taken for one that stands.
  const beside = () => other.then((looks) => looks?.())
  return async (page) => {
    other ??= open().then((c) => c.newPage()).then(looker).catch(() => null)
    const looks = await looker(page)
    await other
    if (!looks) return
    for (let still = 0; !page.isClosed();) {
      const [here, there] = await Promise.all([looks(), still ? beside() : true])
      still = here !== false ? 0 : there ? still + 1 : 1
      if (still >= most) {
        still = 0
        // One start is for all pages.
        if (Date.now() - last > 5000) { last = Date.now(); await (all ??= browser.newBrowserCDPSession()).then((s) => s.send('Browser.crashGpuProcess')).then(() => woke(page), () => {}) }
      }
      if (!still) await wait(rest)
    }
  }
}
