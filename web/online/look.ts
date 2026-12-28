// One's own page and laps as others see them (SRV-102.8): the app itself, opened anew at `?as=follower` or `?as=anybody`, with what the server answers to such a reader (server/src/look.ts) and nothing of
// this browser's. Whoever is signed in here stays so. First of all modules (instead.mjs): what this page would keep or read goes to memory of its own, so that no other tab, no draft and no recording knows of it.
export type As = 'follower' | 'anybody'
const said = new URLSearchParams(location.search).get('as')
export const AS: As | null = said === 'follower' || said === 'anybody' ? said : null
export const ONLY = 'You are only looking. Press Done to be yourself again'

/** How the page looks is this browser's here too. */
const LOOKS = ['pacer.theme', 'pacer.units', 'pacer.cues', 'pacer.small-video']
function memory(from?: Storage): Storage {
  const all = new Map<string, string>()
  try { for (const k of LOOKS) { const v = from?.getItem(k); if (v) all.set(k, v) } } catch { /* storage off */ }
  const own: Record<string, unknown> = { getItem: (k: string) => all.get(String(k)) ?? null, setItem: (k: string, v: string) => void all.set(String(k), String(v)), removeItem: (k: string) => void all.delete(k), clear: () => all.clear(), key: (n: number) => [...all.keys()][n] ?? null }
  return new Proxy(own, { get: (o, k) => (k === 'length' ? all.size : typeof k === 'string' ? o[k] ?? all.get(k) : undefined), ownKeys: () => [...all.keys()], getOwnPropertyDescriptor: (_, k) => (all.has(k as string) ? { value: all.get(k as string), enumerable: true, configurable: true } : undefined) }) as unknown as Storage
}
if (AS) {
  const put = (on: object, name: string, value: unknown): void => { Object.defineProperty(on, name, { value, configurable: true }) }
  const none = (): object => { const q: { onerror?: ((e: Event) => void) | null; error: Error } = { error: new Error('Nothing is kept here') }; setTimeout(() => q.onerror?.(new Event('error'))); return q }
  put(window, 'localStorage', memory(localStorage))
  put(window, 'sessionStorage', memory())
  put(window, 'indexedDB', { open: none, deleteDatabase: none, databases: async () => [] })
  put(window, 'BroadcastChannel', class extends EventTarget { postMessage(): void {} close(): void {} })
  // The clips of this browser: a sweep that finds no lap for them would take them away.
  if (typeof StorageManager !== 'undefined') put(StorageManager.prototype, 'getDirectory', async () => { throw new Error('Nothing is kept here') })
  addEventListener('storage', (e) => e.stopImmediatePropagation(), true)
  document.documentElement.dataset.as = AS
  void import('./lookBar').then((m) => m.bar(AS))
}
/** The address of a page, or of a lap of one's own, as others see it. `of`: whose, and how many laps they have. */
export const lookHref = (as: As, hash: string, of: string): string => `${location.pathname}?as=${as}&of=${encodeURIComponent(of)}${hash}`
