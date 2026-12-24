// The sound of a talk (WEB-252) as a file: one track and nothing else, with its length and an index, whoever wrote it. A browser's recorder leaves
// both out, so that its own <audio> can neither say how long it is nor go to a place in it; and what came in a friend's file is a stranger's.
// The packets are copied, not made again. Its own chunk: mediabunny is fetched when something is recorded or taken in, never to listen.
import { BlobSource, BufferTarget, EncodedAudioPacketSource, EncodedPacketSink, Input, MP4, Mp4OutputFormat, OGG, OggOutputFormat, Output, WEBM, WebMOutputFormat } from 'mediabunny'
import { undated } from '../social/lapFile'
import { SOUND_MAX, TALK_MAX_MS, soundKind, type SoundType } from './clock'

const MAKES = { 'audio/mp4': () => new Mp4OutputFormat({ fastStart: 'in-memory' }), 'audio/webm': () => new WebMOutputFormat(), 'audio/ogg': () => new OggOutputFormat() }
/** The shortest packets there are last 2.5 ms. */
const PACKETS_MAX = 25_000, MOST_S = (TALK_MAX_MS + 2000) / 1000
const no = (why: string): never => { throw new Error(why) }

/** Throws where it is no such sound. */
export async function clean(b: Blob): Promise<{ bytes: Blob; type: SoundType }> {
  const type = (b.size > 0 && b.size <= SOUND_MAX ? soundKind(new Uint8Array(await b.slice(0, 16).arrayBuffer())) : null) ?? no('not a sound')
  const input = new Input({ source: new BlobSource(b), formats: [MP4, WEBM, OGG] })
  try {
    const all = await input.getTracks(), track = all.length === 1 ? await input.getPrimaryAudioTrack() : null, codec = await track?.getCodec(), config = await track?.getDecoderConfig()
    if (!track || !config || (codec !== 'aac' && codec !== 'opus')) return no('not one voice')
    const target = new BufferTarget(), output = new Output({ format: MAKES[type](), target }), to = new EncodedAudioPacketSource(codec)
    output.addAudioTrack(to)
    await output.start()
    let n = 0
    for await (const p of new EncodedPacketSink(track).packets()) {
      if (++n > PACKETS_MAX || p.timestamp + p.duration > MOST_S) no('longer than a minute')
      if (p.timestamp >= 0) await to.add(p, { decoderConfig: config })
    }
    if (!n) no('empty')
    await output.finalize()
    const bytes = new Blob([target.buffer!], { type })
    return { bytes: type === 'audio/mp4' ? await undated(bytes) : bytes, type }
  } finally { input.dispose() }
}
