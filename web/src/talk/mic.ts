// The microphone (WEB-252): asked for at a press and never before, let go the moment the recording ends. Nothing it hears leaves the page.
// Opus first: a browser brings its own encoder for it. The system's for AAC is shared by all that runs, and did not start on a busy Mac.
const KINDS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/webm', 'audio/mp4']
/** A voice: a quarter of a megabyte for a minute. */
const BITS = 32_000, TRY_MS = 250

/** Why there is no sound, for the page. */
export class NoMic extends Error {}
export const canRecord = (): boolean => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/** The first kind this browser really writes: one that says it can may still find no encoder, which is only heard of once a recording runs.
 *  So each is tried for a moment. None: the browser's own choice. */
async function kindFor(stream: MediaStream): Promise<string | undefined> {
  for (const mimeType of KINDS.filter((k) => MediaRecorder.isTypeSupported(k))) {
    const some = await new Promise<boolean>((ok) => {
      try {
        const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: BITS })
        let bytes = 0
        rec.ondataavailable = (e) => { bytes += e.data.size }
        rec.onerror = () => ok(false)
        rec.onstop = () => ok(bytes > 0)
        rec.start()
        setTimeout(() => { if (rec.state !== 'inactive') rec.stop() }, TRY_MS)
        setTimeout(() => ok(false), TRY_MS + 1000)
      } catch { ok(false) }
    })
    if (some) return mimeType
  }
  return undefined
}

export class Mic {
  private readonly parts: Blob[] = []
  private readonly rec: MediaRecorder
  private readonly ctx: AudioContext | null
  private readonly ear: AnalyserNode | null = null
  private readonly wave = new Float32Array(1024)
  /** The microphone went away: it was pulled out, the permission was taken back, or the browser stopped writing. */
  onGone: (() => void) | null = null
  private constructor(private readonly stream: MediaStream, type?: string) {
    this.rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: BITS })
    this.rec.ondataavailable = (e) => { if (e.data.size) this.parts.push(e.data) }
    stream.getAudioTracks()[0]!.onended = () => this.onGone?.()
    this.ctx = typeof AudioContext === 'undefined' ? null : new AudioContext()
    if (this.ctx) { this.ear = this.ctx.createAnalyser(); this.ear.fftSize = 1024; this.ctx.createMediaStreamSource(stream).connect(this.ear); this.ctx.resume().catch(() => {}) } // let go before it had begun: no fault (WEB-270)
  }
  static async open(): Promise<Mic> {
    if (!canRecord()) throw new NoMic('This browser can’t record sound.')
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); return new Mic(s, await kindFor(s)) } catch (e) {
      const { name } = e as Error
      throw new NoMic(name === 'NotAllowedError' || name === 'SecurityError' ? 'The microphone is blocked for this page. Allow it in the browser’s settings for this site.' : name === 'NotFoundError' ? 'No microphone found. Connect one.' : 'The microphone didn’t start. Another app may have it.')
    }
  }
  /** 0..1, how loud it is now. */
  level(): number {
    if (!this.ear) return 0
    this.ear.getFloatTimeDomainData(this.wave)
    const rms = Math.sqrt(this.wave.reduce((s, v) => s + v * v, 0) / this.wave.length)
    return Math.min(1, Math.max(0, 1 + Math.log10(rms + 1e-6) / 2.6))
  }
  /** Ends when the first sound is taken: the talk's clock begins there. */
  start(): Promise<void> { return new Promise((ok, no) => { this.rec.onstart = () => ok(); this.rec.onerror = () => { no(new NoMic('The microphone didn’t start.')); this.onGone?.() }; this.rec.start() }) }
  stop(): Promise<Blob> {
    return new Promise((ok) => {
      const end = () => { this.close(); ok(new Blob(this.parts, { type: this.rec.mimeType })) }
      if (this.rec.state === 'inactive') return end()
      this.rec.onstop = end
      this.rec.stop()
    })
  }
  close(): void {
    this.onGone = null
    for (const t of this.stream.getTracks()) t.stop()
    void this.ctx?.close().catch(() => {})
  }
}
