// What is written of a review before its kept words have been read (SRV-97.38). Loaded by ../smoke.mjs, which says how to run them.

import { expect } from '../smoke-kit.mjs'

const ADD = "[...document.querySelectorAll('.rw button')].find((x) => /^Add note at/.test(x.textContent.trim())).click()"
/** The kept ones are read 2.5 s later than they were asked for, as in a slow browser. */
const slow = () => { const get = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function (k) { const r = get.call(this, k); if (!/review/.test(String(k?.[0])) || r.transaction.mode !== 'readonly' /* one inside a write is answered before that ends, or it is no write */) return r; return { get result() { return r.result }, get error() { return r.error }, set onsuccess(f) { r.onsuccess = () => setTimeout(f, 2500) }, set onerror(f) { r.onerror = f } } } }

export default {
  /** The one new note was written alone over all the kept ones, and they were gone with the tab: a person's, in any browser. */
  'words-before-the-kept-are-read': { as: { viewport: { width: 1280, height: 800 } }, walk: async ({ page, go: to, step }) => {
    await to('?social-as=chicane_moth#/reviews')
    const base = page.url().split('#')[0].split('?')[0], ctx = page.context(), lost = []
    const open = async (init) => { const p = await ctx.newPage(); if (init) await p.addInitScript(init); await p.goto(`${base}?social-as=chicane_moth#/review/rq-s9`); await p.getByRole('textbox', { name: /^Note at/ }).waitFor(); return p }
    const has = (p, text) => p.waitForFunction((t) => document.querySelector('.rn')?.textContent.includes(t), text, { timeout: 15_000 }).then(() => true, () => false)
    const add = async (p, text) => { await p.getByRole('textbox', { name: /^Note at/ }).fill(text); await p.evaluate(ADD) }
    const gone = {
      'the tab closed': (p) => p.close(),
      'loaded anew': async (p) => { await p.reload(); await p.close() },
      'another lap opened': async (p) => { await p.evaluate("location.hash = '#/lap/s3'"); await p.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith('pacer.at-once.')), null, { timeout: 15_000 }).catch(() => lost.push('nothing is kept once the page is left')); await p.close() },
      'stayed on': async (p, kept) => { if (!(await has(p, kept))) lost.push('the kept one, on the page itself'); await p.close() },
    }
    for (const [name, go] of Object.entries(gone)) {
      step(name)
      const kept = `Kept, ${name}`, early = `Early, ${name}`, a = await open()
      await add(a, kept); await a.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith('pacer.at-once.')), null, { timeout: 15_000 }); await a.close()
      const p = await open(slow); await add(p, early); await go(p, kept)
      const q = await open(); for (const text of [kept, early]) if (!(await has(q, text))) lost.push(text); await q.close()
    }
    expect(!lost.length, `the words of a review are lost: ${lost.join('; ')}`)
  } },
}
