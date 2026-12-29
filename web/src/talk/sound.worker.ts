// The sound of a talk (WEB-252) as a file: one track and nothing else, with its length and an index, whoever wrote it. A browser's recorder leaves
// both out, so that its own <audio> can neither say how long it is nor go to a place in it; and what came in a friend's file is a stranger's.
// The packets are copied, not made again. A WebM or an Ogg is ours (opus.ts), an MP4 mediabunny's, which is fetched when something is recorded or taken in, never to listen: export/media.worker.ts brings this in.
import { BlobSource, BufferTarget, EncodedAudioPacketSource, EncodedPacketSink, Input, MP4, Mp4OutputFormat, Output } from 'mediabunny'
import { SOUND_MAX, TALK_MAX_MS, soundKind, type SoundType } from './clock'
import { readVoice, writeVoice } from './opus'

/** The shortest packets there are last 2.5 ms. */
const PACKETS_MAX = 25_000, MOST_S = (TALK_MAX_MS + 2000) / 1000
/** `ms`: how long it is. */
export type SoundTold = { bytes: Blob; type: SoundType; ms: number } | { line: string }
const no = (why: string): never => { throw new Error(why) }

async function clean(b: Blob): Promise<{ bytes: Blob; type: SoundType; ms: number }> {
  const type = (b.size > 0 && b.size <= SOUND_MAX ? soundKind(new Uint8Array(await b.slice(0, 16).arrayBuffer())) : null) ?? no('not a sound')
  if (type !== 'audio/mp4') {
    const v = readVoice(new Uint8Array(await b.arrayBuffer()))
    if (!v.packets.length) no('empty')
    if (v.packets.length > PACKETS_MAX || v.end > MOST_S * 1000) no('longer than a minute')
    return { bytes: new Blob([writeVoice(v, type)], { type }), type, ms: v.end }
  }
  const input = new Input({ source: new BlobSource(b), formats: [MP4] })
  try {
    const all = await input.getTracks(), track = all.length === 1 ? await input.getPrimaryAudioTrack() : null, codec = await track?.getCodec(), config = await track?.getDecoderConfig()
    if (!track || !config || (codec !== 'aac' && codec !== 'opus')) return no('not one voice')
    const target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), to = new EncodedAudioPacketSource(codec)
    output.addAudioTrack(to)
    await output.start()
    let n = 0, end = 0
    for await (const p of new EncodedPacketSink(track).packets()) {
      if (++n > PACKETS_MAX || p.timestamp + p.duration > MOST_S) no('longer than a minute')
      if (p.timestamp >= 0) { await to.add(p, { decoderConfig: config }); end = p.timestamp + p.duration }
    }
    if (!n) no('empty')
    await output.finalize()
    return { bytes: new Blob([target.buffer!], { type }), type, ms: 1000 * end }
  } finally { input.dispose() }
}

self.onmessage = ({ data }: MessageEvent<Blob>) => void clean(data).catch((e) => ({ line: e instanceof Error ? e.message : String(e) })).then((m: SoundTold) => postMessage(m))
