// The page's side of sound.worker.ts: a recording, or what came in a friend's file, goes there to be looked through and written anew (WEB-267).
import { undated } from '../social/lapFile'
import type { SoundType } from './clock'
import type { SoundTold } from './sound.worker'

export { onSound } from './onSound'

/** Throws where it is no such sound. */
export async function clean(b: Blob): Promise<{ bytes: Blob; type: SoundType; ms: number }> {
  const w = new Worker(new URL('../export/media.worker.ts', import.meta.url), { type: 'module', name: 'sound' })
  const m = await new Promise<{ bytes: Blob; type: SoundType; ms: number }>((ok, no) => {
    w.onmessage = ({ data: m }: MessageEvent<SoundTold>) => ('line' in m ? no(new Error(m.line)) : ok(m))
    w.onerror = (e) => no(new Error(e.message || 'the worker stopped'))
    w.postMessage(b)
  }).finally(() => w.terminate())
  return m.type === 'audio/mp4' ? { ...m, bytes: await undated(m.bytes) } : m
}
