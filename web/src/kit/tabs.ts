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
