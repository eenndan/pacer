// The film library without what trim-plugin.mjs leaves out reads and writes a film as it does whole (SRV-100): every packet, what a decoder is told, and the files it writes, byte for byte; an encrypted film is refused.
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { parseAst } from 'rollup/parseAst'
import { trim } from './trim-plugin.mjs'

const web = fileURLToPath(new URL('..', import.meta.url)), lib = join(web, 'node_modules/mediabunny/dist/modules/src'), dir = mkdtempSync(join(tmpdir(), 'pacer-trim-'))
const ok = (what, is) => { console.log(`${is ? 'ok   ' : 'FAIL '} ${what}`); if (!is) process.exitCode = 1 }
const cut = { name: 'trim', setup: (b) => b.onLoad({ filter: /mediabunny[\\/]dist[\\/]modules[\\/]src[\\/].*\.js$/ }, (a) => ({ contents: trim(readFileSync(a.path, 'utf8'), /[\\/]src[\\/](.+)$/.exec(a.path)[1].replaceAll('\\', '/'), parseAst), loader: 'js' })) }
async function load(name, plugins) {
  const outfile = join(dir, `${name}.mjs`)
  await build({ entryPoints: [join(lib, 'index.js')], bundle: true, format: 'esm', platform: 'browser', logLevel: 'error', outfile, plugins })
  return { ...(await import(pathToFileURL(outfile).href)), size: readFileSync(outfile).length }
}
const hash = (b) => createHash('sha1').update(new Uint8Array(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength)).digest('hex')
const open = (m, film) => new m.Input({ source: new m.BlobSource(new Blob([film])), formats: [m.MP4, m.QTFF] })
async function* packets(m, track) { const sink = new m.EncodedPacketSink(track); for (let p = await sink.getFirstPacket(); p; p = await sink.getNextPacket(p)) yield p }
async function read(m, film) {
  const got = []
  for (const t of await open(m, film).getTracks()) {
    got.push([t.type, await t.getCodec(), await t.getDecoderConfig(), await t.computeDuration(), await t.computePacketStats(50)])
    for await (const p of packets(m, t)) got.push([p.timestamp, p.duration, p.type, hash(p.data)])
  }
  return JSON.stringify(got, (_, v) => (ArrayBuffer.isView(v) ? hash(v) : v))
}
async function write(m, film, fastStart) {
  const target = new m.BufferTarget(), out = new m.Output({ format: new m.Mp4OutputFormat({ fastStart }), target }), to = []
  for (const t of await open(m, film).getTracks()) {
    const codec = await t.getCodec(), video = t.type === 'video', s = video ? new m.EncodedVideoPacketSource(codec) : new m.EncodedAudioPacketSource(codec)
    out[video ? 'addVideoTrack' : 'addAudioTrack'](s, { maximumPacketCount: 20_000 }); to.push([s, t])
  }
  await out.start()
  await Promise.all(to.map(async ([s, t]) => { const decoderConfig = await t.getDecoderConfig(); for await (const p of packets(m, t)) await s.add(p, { decoderConfig }) }))
  await out.finalize()
  return target.buffer
}

const RealDate = Date, now = 1_798_000_000_000
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])) } }   // a file says when it was written
const { warn, error } = console
console.warn = console.error = () => {}   // it says that it is there twice
const whole = await load('whole', []), less = await load('less', [cut])
Object.assign(console, { warn, error })
ok(`smaller, before anything is minified: ${Math.round(whole.size / 1024)} KB, ${Math.round(less.size / 1024)} without`, less.size < whole.size - 50_000)
const demo = readFileSync(join(web, 'src/demo/demo.mp4')), films = {}
ok('the demo\'s film is read alike', await read(whole, demo) === await read(less, demo))
for (const how of ['in-memory', 'reserve', 'fragmented', false]) {
  const a = films[how] = await write(whole, demo, how), b = await write(less, demo, how)
  ok(`written alike, ${how || 'the index last'}: ${a.byteLength} bytes`, hash(a) === hash(b))
}
ok('a film in fragments is read alike', await read(whole, films.fragmented) === await read(less, films.fragmented))
// The box that says a film is encrypted, in place of the one that says how its pixels lie: enough for whoever reads it to have to ask for a key.
const locked = Buffer.from(demo), at = locked.indexOf('avcC') - 4, sinf = Buffer.concat([Buffer.from([0, 0, 0, 40]), Buffer.from('sinf'), Buffer.from([0, 0, 0, 12]), Buffer.from('frmaavc1'), Buffer.from([0, 0, 0, 20]), Buffer.from('schm'), Buffer.alloc(4), Buffer.from('cenc'), Buffer.from([0, 1, 0, 0])])
ok('the film has the box this needs, and room in it', at > 0 && locked.readUInt32BE(at) >= sinf.length + 8)
if (at > 0) { const room = locked.readUInt32BE(at); sinf.copy(locked, at); locked.writeUInt32BE(room - sinf.length, at + sinf.length); locked.write('free', at + sinf.length + 4) }
locked.write('encv', locked.indexOf('avc1', locked.indexOf('stsd')))
const says = await read(less, locked).then(() => 'read', (e) => e.message)
ok(`an encrypted film: "${says}"`, says === 'This film is encrypted.')
for (const [what, code, cases, bodies] of [['a case that is gone', 'switch (x) { case "b": break; }', ['a'], {}], ['a method that is gone', 'class A { b() {} }', [], { 'A.c': '{}' }], ['a case that runs on into the next', 'switch (x) { case "a": y(); case "b": break; }', ['a'], {}]]) {
  let stops = false
  try { trim(code, 'x.js', parseAst, cases, bodies) } catch { stops = true }
  ok(`the build stops at ${what}`, stops)
}
ok('one cut within another', trim('switch (x) { case "a": switch (y) { case "a": z(); break; } break; case "b": break; }', 'x.js', parseAst, ['a'], {}) === 'switch (x) {  case "b": break; }')
rmSync(dir, { recursive: true, force: true })
