// WebKit and Firefox for the scripts, without a sound (SRV-68): Playwright mutes Chrome alone, and the other two played films aloud on the Mac they
// ran on. Import them from here, never from 'playwright' (`npm run check -- quiet`).
import { firefox as fx, webkit as wk } from 'playwright'

/** In the page. The volume is kept at 0 and said to be what was asked for; not `muted`, which would change what may start by itself. */
export function still() {
  const M = HTMLMediaElement.prototype, own = Object.getOwnPropertyDescriptor(M, 'volume'), asked = new WeakMap(), hush = (m) => { if (own.get.call(m)) own.set.call(m, 0) }
  Object.defineProperty(M, 'volume', { ...own, get() { return asked.get(this) ?? 1 }, set(v) { if (!(v >= 0 && v <= 1)) return own.set.call(this, v); asked.set(this, v); hush(this) } })
  const { play, load } = M
  M.play = function () { hush(this); return play.call(this) }
  M.load = function () { hush(this); return load.call(this) }
  for (const k of ['src', 'srcObject', 'autoplay', 'muted']) { const d = Object.getOwnPropertyDescriptor(M, k); if (d?.set) Object.defineProperty(M, k, { ...d, set(v) { hush(this); d.set.call(this, v) } }) }
  for (const e of ['loadstart', 'loadedmetadata', 'play', 'playing', 'volumechange']) addEventListener(e, ({ target: m }) => { if (m instanceof HTMLMediaElement) hush(m) }, true)
  if (typeof AudioNode === 'undefined') return
  const { connect, disconnect } = AudioNode.prototype, ends = new WeakMap()
  const end = (n) => {
    if (!(n instanceof AudioDestinationNode) || n.context instanceof OfflineAudioContext) return n
    if (!ends.has(n)) { const g = n.context.createGain(); g.gain.value = 0; connect.call(g, n); ends.set(n, g) }
    return ends.get(n)
  }
  AudioNode.prototype.connect = function (to, ...a) { connect.call(this, end(to), ...a); return to }
  AudioNode.prototype.disconnect = function (...a) { return disconnect.apply(this, a.map((x) => (x instanceof AudioNode ? end(x) : x))) }
}
const hushed = async (ctx) => { await ctx.addInitScript(still); return ctx }
const quiet = (type, more = {}) => ({
  launch: async (o = {}) => {
    const b = await type.launch({ ...o, ...more, ...(more.firefoxUserPrefs ? { firefoxUserPrefs: { ...o.firefoxUserPrefs, ...more.firefoxUserPrefs } } : {}) }), make = b.newContext.bind(b)
    b.newContext = async (c) => hushed(await make(c))
    b.newPage = async (c) => { const ctx = await b.newContext(c), p = await ctx.newPage(); p.on('close', () => void ctx.close().catch(() => {})); return p }
    return b
  },
  launchPersistentContext: async (dir, o = {}) => hushed(await type.launchPersistentContext(dir, { ...o, ...more, ...(more.firefoxUserPrefs ? { firefoxUserPrefs: { ...o.firefoxUserPrefs, ...more.firefoxUserPrefs } } : {}) })),
})
export const webkit = quiet(wk)
export const firefox = quiet(fx, { firefoxUserPrefs: { 'media.volume_scale': '0.0' } })
