// What one tab has sent, for the others of this browser in which the same stands ready to go (SRV-101): a tab that was doubled, or one link opened twice, sent it a second time.
interface Went { what: string; said: string; at?: string }
const line = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('pacer.went')
/** `what`: the field or form it was in; `said`: what stood in it; `at`: where it is now. */
export const went = (what: string, said: unknown, at?: string): void => line?.postMessage({ what, said: JSON.stringify(said), at } satisfies Went)
/** `f` hears what another tab sent. Answers with how to stop. */
export function onWent(f: (what: string, said: string, at?: string) => void): () => void {
  const on = ({ data: { what, said, at } }: MessageEvent<Went>) => f(what, said, at)
  line?.addEventListener('message', on)
  return () => line?.removeEventListener('message', on)
}
/** Sends it, and tells the others. While another tab is sending the very same this one waits, and is told where that is now instead; where it did not get there it goes from here. A lap over a slow line was there twice. */
export async function alone<T extends object>(what: string, said: unknown, send: () => Promise<T>, at: (x: T) => string): Promise<T | string> {
  let gone = ''
  const is = JSON.stringify(said), stop = onWent((w, s, a) => { if (w === what && s === is) gone = a ?? '' }), name = `pacer-went ${what} ${is}`
  const go = async (): Promise<T | string> => { if (gone) return gone; const x = await send(); went(what, said, at(x)); return x }
  try {
    if (!navigator.locks) return await go()
    // What the other said may come a moment after it let go of the lock.
    return (await navigator.locks.request(name, { ifAvailable: true }, (free) => (free ? go() : null))) ?? await navigator.locks.request(name, async () => { await new Promise((ok) => setTimeout(ok, 100)); return go() })
  } finally { stop() }
}
