// Asks a running server as somebody, for trying things: `const a = await as('amy_test'); await a.ask('social/feed', null, { trackId })`.
// `a.fails('invalid', 'social/share', {})` answers whether it was refused so. `a.put(bytes)` sends a file ahead: give its answer as an argument.
export const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787'
/** An address of its own for every run, as Cloudflare would name it: limits by address then do not add up over runs. */
const from = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`
export async function as(handle) {
  let cookie = ''
  const go = async (path, init) => {
    const r = await fetch(BASE + path, { ...init, headers: { Origin: BASE, 'CF-Connecting-IP': from, ...(cookie ? { Cookie: cookie } : {}), ...init?.headers } })
    const c = r.headers.get('set-cookie')
    if (c) cookie = c.split(';')[0]
    return r
  }
  const once = async (path, ...args) => (await go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) })).json()
  // Everybody signed out here has one address, and its questions a minute are counted (src/index.ts): told so, the next minute is waited for, once.
  const raw = async (path, ...args) => { const a = await once(path, ...args); if (a.error?.code !== 'unavailable' || !a.error.message.startsWith('That was a lot at once')) return a; await new Promise((r) => setTimeout(r, 6e4 - (Date.now() % 6e4) + 500)); return once(path, ...args) }
  const ask = async (path, ...args) => { const a = await raw(path, ...args); if (a.error) throw Object.assign(new Error(`${path}: ${a.error.code}: ${a.error.message}`), { code: a.error.code }); return a.value }
  const me = { ask, raw, once, go, cookie: () => cookie, fails: async (code, path, ...args) => (await raw(path, ...args)).error?.code === code,
    put: async (bytes) => { const a = await (await go('/api/blob', { method: 'PUT', body: bytes })).json(); if (a.error) throw new Error(a.error.message); return { $blob: a.value.key } } }
  if (handle) await ask('more/account/local', handle)
  return me
}
/** A lap of the sample's (scripts/seed.ts), for what is said and counted on one: the newest in the feed is another part's, who may take it away meanwhile. */
export const sampleLap = async (n) => (await as()).ask('social/post', `s${n}`)
let bad = 0
export const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
export const done = () => process.exit(bad ? 1 : 0)
