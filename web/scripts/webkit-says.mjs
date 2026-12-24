// WEB-200: what a build of WebKit says of video, for the log of the web workflow's WebKit job: its Linux build has played none in any
// run. It asks, plays the demo's film once, and prints; it judges nothing.   node scripts/webkit-says.mjs [webkit|firefox]
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as playwright from 'playwright'

const name = process.argv[2] ?? 'webkit', assets = join(fileURLToPath(new URL('..', import.meta.url)), 'dist/assets')
const film = readFileSync(join(assets, readdirSync(assets).find((f) => /^demo-.*\.mp4$/.test(f)))).toString('base64')
const browser = await playwright[name].launch({ env: { ...process.env, GST_DEBUG: '2' } })
const page = await browser.newPage()
page.on('console', (m) => console.log(`console ${m.type()}: ${m.text()}`))
page.on('crash', () => console.log('the page crashed'))
console.log(name, browser.version())
const says = page.evaluate(async (film) => {
  const TYPES = ['video/mp4; codecs="avc1.64001f"', 'video/mp4; codecs="avc1.42E01E"', 'video/mp4; codecs="hvc1.1.6.L93.B0"', 'video/webm; codecs="vp8"', 'video/webm; codecs="vp9"', 'video/mp4; codecs="av01.0.04M.08"']
  const v = document.createElement('video'), out = { agent: navigator.userAgent, types: {} }
  for (const t of TYPES) {
    const codec = /"(.*)"/.exec(t)[1]
    let decoder = 'no VideoDecoder'
    if (globalThis.VideoDecoder) decoder = await VideoDecoder.isConfigSupported({ codec, codedWidth: 1280, codedHeight: 720 }).then((r) => r.supported, (e) => String(e))
    out.types[t] = { canPlayType: v.canPlayType(t), MediaSource: globalThis.MediaSource ? MediaSource.isTypeSupported(t) : 'no MediaSource', VideoDecoder: decoder }
  }
  out.frameCallback = 'requestVideoFrameCallback' in v
  const t0 = performance.now(), log = (out.events = [])
  const say = (what) => log.push(`${Math.round(performance.now() - t0)} ms ${what}: ready ${v.readyState}, network ${v.networkState}, at ${v.currentTime.toFixed(3)}, ${v.videoWidth} × ${v.videoHeight}`)
  for (const e of ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'playing', 'waiting', 'stalled', 'suspend', 'seeked', 'error', 'ended']) v.addEventListener(e, () => say(e))
  let frames = 0
  const frame = () => { if (!frames++) say('first frame'); v.requestVideoFrameCallback(frame) }
  v.requestVideoFrameCallback?.(frame)
  v.muted = true
  document.body.append(v)
  v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(film), (c) => c.charCodeAt(0))], { type: 'video/mp4' }))
  v.play().then(() => say('play() came through'), (e) => say(`play() refused, ${e.name}: ${e.message}`))
  await new Promise((ok) => setTimeout(ok, 8000))
  say('after 8 s')
  return { ...out, frames, error: v.error && { code: v.error.code, message: v.error.message } }
}, film)
const late = new Promise((ok) => setTimeout(ok, 30000, 'no answer in 30 s'))
console.log(JSON.stringify(await Promise.race([says, late]).catch(String), null, 2))
await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 5000))])
process.exit(0)
