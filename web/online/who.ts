// Who is signed in, as last heard: what this browser keeps is kept apart by it. No secret, and nothing is allowed by it: the server goes by the session alone.
const WHO = 'pacer.online.who', read = (): string => { try { return localStorage.getItem(WHO) ?? '' } catch { return '' } }
let now = read()
/** An id; '' for nobody. */
export const who = (): string => now
const turned = new Set<() => void>()
/** `f` hears that another person is here now, also when that was done in another tab. */
export const onWho = (f: () => void): void => void turned.add(f)
function turn(id: string): void { if (id !== now) { now = id; for (const f of turned) f() } }
export function setWho(id: string): void {
  try { if (id) localStorage.setItem(WHO, id); else localStorage.removeItem(WHO) } catch { /* storage off: known while the page is open */ }
  turn(id)
}
addEventListener('storage', (e) => { if (e.key === WHO) turn(e.newValue ?? '') })
