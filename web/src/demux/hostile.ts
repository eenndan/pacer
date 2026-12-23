/// <reference types="node" />
// WEB-152: files that a camera did not write, made here byte by byte, through the demux as a drop goes. Each ends within
// seconds, reads no more than the file holds and keeps no more fixes than it has bytes for. An endless loop cannot be caught from
// inside, so the cases run in a process of their own (`--in`) that is stopped when it takes too long. Exit 0: all held.
//
//   cd web && npx tsx src/demux/hostile.ts

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { ChapterFile } from '../contracts';
import { decodeImu, decodePayload, Fixes, Quats, Vec3s } from './gpmf';
import { groupRecordings, readRecording, UnreadError } from './index';

const u32 = (...v: number[]) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, 4 * i)); return b };
const box = (type: string, ...parts: Buffer[]) => { const b = Buffer.concat(parts); return Buffer.concat([u32(b.length + 8), Buffer.from(type, 'latin1'), b]) };
const zero = (n: number) => Buffer.alloc(n);

interface Table { stsz?: Buffer; stsc?: Buffer; stco?: Buffer; stts?: Buffer }
/** An MP4 with one metadata track over `data`, `t` its tables where they are not one sample, one chunk, all of the data. */
function mp4(data: Buffer, t: Table = {}): Buffer {
  const at = 24, n = t.stts ? 0 : 1;
  const stbl = box('stbl', box('stsd', u32(0, 1), u32(16), Buffer.from('gpmd'), zero(8)), box('stts', t.stts ?? u32(0, 1, n, 1000)),
    box('stsz', t.stsz ?? u32(0, 0, 1, data.length)), box('stsc', t.stsc ?? u32(0, 1, 1, 1, 1)), box('stco', t.stco ?? u32(0, 1, at)));
  const mdia = box('mdia', box('mdhd', u32(0, 0, 0, 1000, 1000)), box('hdlr', u32(0, 0), Buffer.from('meta'), zero(13)), box('minf', stbl));
  return Buffer.concat([box('ftyp', Buffer.from('mp41'), zero(4)), box('mdat', data), box('moov', box('mvhd', u32(0, 0, 0, 1000, 1000)), box('trak', mdia))]);
}
/** One GPMF entry; `size` × `rep` need not be what it holds. */
function klv(key: string, type: string | number, size: number, rep: number, data: Buffer): Buffer {
  const h = Buffer.alloc(8);
  h.write(key, 'latin1'); h[4] = typeof type === 'number' ? type : type.charCodeAt(0); h[5] = size; h.writeUInt16BE(rep, 6);
  return Buffer.concat([h, data, zero(-data.length & 3)]);
}
function nest(key: string, ...kids: Buffer[]): Buffer {
  const b = Buffer.concat(kids);
  return klv(key, 0, 4, b.length / 4, b);
}
const view = (b: Buffer) => new DataView(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);

/** Reads it as a drop is read; how many bytes were asked of the file, and what came of it. */
async function read(b: Buffer): Promise<{ bytes: number; fixes: number; error: string }> {
  let bytes = 0;
  const slice = (s = 0, e = b.length) => ({ async arrayBuffer() { const c = b.subarray(s, e); bytes += c.length; return c.buffer.slice(c.byteOffset, c.byteOffset + c.length) } });
  const file = { size: b.length, name: 'GX010001.MP4', lastModified: 1, slice } as unknown as File;
  const [rec] = groupRecordings([{ file, name: file.name } as ChapterFile]);
  return readRecording(rec!, undefined, { imu: true }).then((r) => ({ bytes, fixes: r.lat.length, error: '' }), (e: Error) => ({ bytes, fixes: 0, error: e instanceof UnreadError ? e.chapters.map((c) => c[1]).join() : e.message }));
}
const must = (ok: boolean, what: string) => { if (!ok) throw new Error(what) };
const SMALL = klv('DVNM', 'c', 1, 4, Buffer.from('cam '));

const cases: Record<string, () => Promise<unknown> | unknown> = {
  async 'one that is well made, so the maker of these is not what refuses them'() {
    const row = Buffer.alloc(20); [515e6, 1e7, 1e5, 1e4, 1e4].forEach((v, i) => row.writeInt32BE(v, 4 * i));
    const r = await read(mp4(nest('DEVC', SMALL, nest('STRM', klv('SCAL', 'l', 4, 5, u32(1e7, 1e7, 1e3, 1e3, 1e3)), klv('GPS5', 'l', 20, 2, Buffer.concat([row, row]))))));
    must(r.fixes === 2 && !r.error, JSON.stringify(r));
  },
  // Chunks of no samples, over chunk numbers up to 2^32 and back again: 64 entries were 2.7e11 turns.
  'chunks of no samples, without end': () => read(mp4(SMALL, { stsz: u32(0, 0, 3, 4, 4, 4), stsc: u32(0, 64, ...Array.from({ length: 64 }, (_, i) => [i % 2 ? 0xffffffff : 1, 0, 1]).flat()) })),
  async 'a hundred thousand payloads that are each the whole file'() {
    const n = 100_000, data = zero(200_000), r = await read(mp4(data, { stsz: u32(0, data.length, n), stts: u32(0, 1, n, 1), stsc: u32(0, 1, 1, 1, 1), stco: u32(0, n, ...Array<number>(n).fill(24)) }));
    must(r.bytes < 4e6 && r.error === 'incomplete', `${r.bytes} bytes read of a file of ${(1.2e6).toFixed()}: ${r.error}`);
  },
  'fixes of no bytes'() {
    const strm = nest('STRM', klv('TYPE', 'c', 1, 9, Buffer.from('lllllllSS')), klv('GPS9', '?', 0, 65535, zero(0)), zero(0));
    const f = new Fixes(), dv = view(Buffer.concat([...Array<Buffer>(50).fill(strm), zero(64)]));
    decodePayload(dv, 0, 1, f);
    must(f.n <= dv.byteLength, `${f.n} fixes out of ${dv.byteLength} bytes`);
  },
  'a type repeated 300 million times'() {
    const type = Buffer.from('l[300000000]'), one = (key: string) => nest('STRM', klv('TYPE', 'c', 1, type.length, type), klv(key, '?', 4, 1, zero(4)));
    decodePayload(view(one('GPS9')), 0, 1, new Fixes());
    decodeImu(view(one('GYRO')), 0, 1, { GYRO: new Vec3s() });
  },
  'a row of ten thousand elements that weigh nothing'() {
    const type = Buffer.from(`s${'z'.repeat(9999)}`), sink = { CORI: new Quats() }, before = process.memoryUsage().arrayBuffers;
    const dv = view(nest('STRM', klv('TYPE', 'c', 100, 100, type), klv('CORI', '?', 2, 5000, zero(10000))));
    const t0 = performance.now();
    decodeImu(dv, 0, 1, sink);
    const ms = performance.now() - t0, mb = (process.memoryUsage().arrayBuffers - before) / 1e6;
    must(mb < 50, `${mb.toFixed()} MB and ${ms.toFixed()} ms for ${dv.byteLength} bytes`);
  },
  async 'a payload that lasts sixteen days'() {
    const r = await read(mp4(SMALL, { stts: u32(0, 1, 1, 1e10) }));
    must(r.error === 'incomplete', JSON.stringify(r));
  },
  async 'boxes in boxes, 100 000 deep'() {
    const deep = Buffer.alloc(8 * 100_000);
    for (let i = 0; i < 100_000; i++) { const words = Math.min(65535, (deep.length - 8 * i - 8) / 4); deep.write('DEVC', 8 * i, 'latin1'); deep[8 * i + 5] = 4; deep.writeUInt16BE(words, 8 * i + 6) }
    const r = await read(mp4(deep));
    must(r.fixes === 0, JSON.stringify(r));
  },
};

if (process.argv.includes('--in')) {
  let bad = 0;
  for (const [name, f] of Object.entries(cases)) {
    const t0 = performance.now();
    console.log(`… ${name}`);
    try { await f(); console.log(`ok   ${name} (${(performance.now() - t0).toFixed()} ms)`) } catch (e) { bad++; console.log(`FAIL ${name}: ${(e as Error).message}`) }
  }
  process.exit(bad ? 1 : 0);
}
const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), '--in'], { stdio: 'inherit', timeout: 120_000, killSignal: 'SIGKILL' });
if (r.signal) console.log('FAIL the case begun last did not end, or took all the memory');
process.exit(r.status === 0 ? 0 : 1);
