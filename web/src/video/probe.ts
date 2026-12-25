// The capability probe (WEB-PLAN §3.4), run at drop: can this browser play the original
// smoothly, and if not, can it make the 720p proxy? The exact codec string and decoder config
// come from the file through mediabunny, which lives only in the proxy worker: this module is
// small and stays in the video panel's chunk.
//
//   native: 'smooth' — MediaCapabilities says supported + smooth, and <video> says it can play
//           'rough'  — supported but not smooth (a 4K60 HEVC on a weak decoder, say)
//           'no'     — not supported at all (Firefox's HEVC): the proxy or the one line
//   canProxy: WebCodecs can decode the track's own config AND encode H.264 at 720p.

import type { ChapterVideo } from '../demux/index'
import type { ProbeReply, ProxyFromWorker } from './proxy.protocol'

export type NativeVerdict = 'smooth' | 'rough' | 'no'

export interface ProbeResult {
  native: NativeVerdict
  canProxy: boolean
  codecString: string
  /** What decodingInfo answered, for the perf box and the PR's numbers. */
  info?: { supported: boolean; smooth: boolean; powerEfficient: boolean }
  canPlayType?: string
}

/** A usable codec string from the 4cc alone, when the worker can't say (e.g. no WebCodecs). */
export function guessCodecString(v: ChapterVideo): string {
  const c = v.codec.toLowerCase()
  if (c === 'hvc1' || c === 'hev1') return `${c}.1.6.L${v.height > 1080 ? 153 : 123}.B0`
  if (c === 'avc1' || c === 'avc3') return `${c}.6400${v.height > 1080 ? '33' : '2a'}`
  return c
}

/** "HEVC", "H.264", what else a phone writes (WEB-313), or the 4cc. */
export function codecName(fourcc: string | undefined): string {
  const c = (fourcc ?? '').toLowerCase()
  if (c === 'hvc1' || c === 'hev1') return 'HEVC'
  if (c === 'avc1' || c === 'avc3') return 'H.264'
  if (/^dv[ha][1e]$/.test(c)) return 'Dolby Vision'
  if (/^ap(c[hnso]|4[hx])$/.test(c)) return 'ProRes'
  return fourcc || 'unknown codec'
}

/** The worker half: codec string, bitrate, WebCodecs support. Null when there is no worker. */
async function askWorker(file: File): Promise<ProbeReply | null> {
  if (typeof Worker === 'undefined') return null
  const w = new Worker(new URL('../export/media.worker.ts', import.meta.url), { type: 'module', name: 'proxy' })
  try {
    return await new Promise<ProbeReply | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 8000)
      w.onmessage = (ev: MessageEvent<ProxyFromWorker>) => {
        clearTimeout(timer)
        resolve(ev.data.type === 'probe' ? ev.data : null)
      }
      w.onerror = () => { clearTimeout(timer); resolve(null) }
      w.postMessage({ type: 'probe', file })
    })
  } finally {
    w.terminate()
  }
}

export async function probeVideo(file: File, info: ChapterVideo): Promise<ProbeResult> {
  const reply = await askWorker(file)
  const codecString = reply?.codecString ?? guessCodecString(info)
  const contentType = `video/mp4; codecs="${codecString}"`
  const bitrate = Math.round(reply?.bitrate || 30e6)
  const canPlayType = document.createElement('video').canPlayType(contentType)
  let mc: ProbeResult['info']
  try {
    if (navigator.mediaCapabilities?.decodingInfo) {
      // No answer in 3 s is none, as with the worker: the page must not stay without a word on a film that does not play (WEB-280).
      const r = await Promise.race([navigator.mediaCapabilities.decodingInfo({
        type: 'file',
        video: { contentType, width: info.width, height: info.height, bitrate, framerate: info.fps || 30 },
      }), new Promise<null>((ok) => setTimeout(ok, 3000, null))])
      if (r) mc = { supported: r.supported, smooth: r.smooth, powerEfficient: r.powerEfficient }
    }
  } catch {
    // An unparseable codec string throws: treat it as unknown, and let canPlayType decide.
  }
  let native: NativeVerdict
  if (mc) native = !mc.supported || canPlayType === '' ? 'no' : mc.smooth ? 'smooth' : 'rough'
  else native = canPlayType === '' ? 'no' : 'smooth'
  return { native, canProxy: !!reply && reply.canDecode && reply.canEncode, codecString, info: mc, canPlayType }
}
