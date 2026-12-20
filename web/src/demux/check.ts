/// <reference types="node" />
// WEB-12's acceptance check, WEB-25's demux gate: the TypeScript demux against the desktop's own
// reader on the same files — what `pacer.GPMFSource` chained by `studio.ingest.chain_sources`
// gives (the desktop's read path, `_read_gps_over`). Exit 0 only when every channel is equal
// (max|Δ| = 0); 1 = a difference, 2 = could not run.
//
//   cd web && npx tsx src/demux/check.ts                    # CI: the committed fixture, no Python
//   cd web && npx tsx src/demux/check.ts --live [--laps N] [--keep] [--python PY]
//       # a fresh synthetic two-chapter GoPro (studio/dev/synth_gopro.py) in a `mktemp -d`,
//       # dumped through the desktop env's Python
//   cd web && npx tsx src/demux/check.ts --python PY files...  # those files (only ever READ)
//   cd web && npx tsx src/demux/check.ts --regen [--python PY]
//       # rebuild fixtures/: a 3-lap two-chapter synthetic GoPro with its VIDEO PAYLOAD STRIPPED
//       # (the moov still describes the picture; its chunk offsets point at the start of mdat,
//       # since neither reader reads a video byte), and reference.json from pacer.GPMFSource.
//       # Run from the repo root's main-checkout env:
//       #   cd web && npx tsx src/demux/check.ts --regen \
//       #     --python <main checkout>/.pixi/envs/default/bin/python
//
// fixtures/reference.json stores every GPS column as base64 of little-endian float64 (the exact
// bits), and each GYRO/GRAV column as the sha256 of those bytes (size: see dumpPy).

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import type { ChapterFile } from '../contracts';
import { groupRecordings, readRecording } from './index';

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => {
  const i = args.indexOf(name);
  if (i < 0) return dflt;
  const v = args[i + 1]; args.splice(i, 2); return v;
};
const flag = (name: string) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true };

const repo = resolve(import.meta.dirname, '../../..');
const fixtures = join(import.meta.dirname, 'fixtures');
// Default: the main checkout's pixi env (a worktree has none of its own).
const python = opt('--python', '') || (() => {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: repo, encoding: 'utf8' }).trim();
    return resolve(common, '..', '.pixi/envs/default/bin/python');
  } catch { return resolve(repo, '.pixi/envs/default/bin/python') }
})();
const laps = opt('--laps', '4');
const keep = flag('--keep');
const live = flag('--live');
const regen = flag('--regen');
const env = { ...process.env, PACER_APP_SUPPORT_JAIL: '1', QT_QPA_PLATFORM: 'offscreen' };
const COLS = ['lat', 'lon', 'alt', 'speed', 'speed3d', 'gpsMs', 'dop', 'fix', 'mediaT'] as const;

// The desktop's read, dumped as reference.json's shape.
const dumpPy = `
import base64, hashlib, json, os, sys
import numpy as np
from studio import chapters, ingest
digest = sys.argv[2] == "digest"
paths = chapters.load_order(sys.argv[3:])
head, owners, durations, meta = ingest.chain_sources(paths)
samples, spans, naive = ingest._read_gps_over(head)
cols = {k: [] for k in ${JSON.stringify(COLS)}}
for s, m in zip(samples, naive):
    cols["lat"].append(s.lat); cols["lon"].append(s.lon); cols["alt"].append(s.altitude)
    cols["speed"].append(s.ground_speed); cols["speed3d"].append(s.full_speed)
    cols["gpsMs"].append(s.timestamp_ms); cols["dop"].append(s.dop); cols["fix"].append(s.fix)
    cols["mediaT"].append(m)
b64 = lambda v: base64.b64encode(np.asarray(v, dtype="<f8").tobytes()).decode()
# GYRO / GRAV (WEB-28): pacer's read_gyro_columns / read_grav_columns. ~50 000 samples on the
# fixture, 2.6 MB as base64: the committed reference keeps each column's sha256 of its float64
# bytes (still an exact test), a --live dump the values themselves (so a failure shows max|Δ|).
imu = {}
for k, c in (("gyro", head.read_gyro_columns()), ("grav", head.read_grav_columns()),
             ("accl", head.read_accl_columns())):
    imu[k] = {"n": len(c.times)}
    for ck, v in (("t", c.times), ("x", c.xs), ("y", c.ys), ("z", c.zs)):
        a = np.asarray(v, dtype="<f8")
        imu[k][ck] = hashlib.sha256(a.tobytes()).hexdigest() if digest else b64(a)
json.dump({"camera": head.device_name(), "paths": [os.path.basename(p) for p in paths],
           "durations": list(durations), "cols": {k: b64(v) for k, v in cols.items()},
           "imu_digest": digest, "imu": imu},
          open(sys.argv[1], "w"), indent=1)
`;

// Rewrite a chaptered MP4 as ftyp + mdat (the GPMF payloads only) + moov: the meta trak's chunk
// offsets moved onto the new mdat, the video trak's pointed at its first byte.
const stripPy = `
import struct, sys
def boxes(b, s, e):
    while s < e:
        n, t = struct.unpack(">I4s", b[s:s + 8])
        if n == 1: n = struct.unpack(">Q", b[s + 8:s + 16])[0]
        yield t, s, n
        s += n
for src, dst in zip(sys.argv[1::2], sys.argv[2::2]):
    d = bytearray(open(src, "rb").read())
    top = {t: (s, n) for t, s, n in boxes(d, 0, len(d))}
    fs, fn = top[b"ftyp"]; ms, mn = top[b"moov"]
    moov = bytearray(d[ms:ms + mn])
    body0 = fn + 8
    payload = bytearray()
    def stbl_of(trak):
        for t, s, n in boxes(moov, trak + 8, trak + struct.unpack(">I", moov[trak:trak + 4])[0]):
            if t in (b"mdia", b"minf"): return stbl_of(s)
            if t == b"stbl": return s
    for t, s, n in boxes(moov, 8, len(moov)):
        if t != b"trak": continue
        hdlr = moov.find(b"hdlr", s, s + n)
        kind = bytes(moov[hdlr + 12:hdlr + 16])
        st = stbl_of(s); stn = struct.unpack(">I", moov[st:st + 4])[0]
        sub = {t2: s2 for t2, s2, n2 in boxes(moov, st + 8, st + stn)}
        co = sub[b"stco"]; cnt = struct.unpack(">I", moov[co + 12:co + 16])[0]
        if kind == b"meta":
            z = sub[b"stsz"]; ss, zc = struct.unpack(">II", moov[z + 12:z + 20])
            sizes = struct.unpack(">%dI" % zc, moov[z + 20:z + 20 + 4 * zc]) if ss == 0 else [ss] * zc
            assert zc == cnt, "one GPMF sample per chunk expected"
            for i in range(cnt):
                off = struct.unpack(">I", moov[co + 16 + 4 * i:co + 20 + 4 * i])[0]
                struct.pack_into(">I", moov, co + 16 + 4 * i, body0 + len(payload))
                payload += d[off:off + sizes[i]]
        else:
            for i in range(cnt): struct.pack_into(">I", moov, co + 16 + 4 * i, body0)
    with open(dst, "wb") as f:
        f.write(d[fs:fs + fn]); f.write(struct.pack(">I4s", 8 + len(payload), b"mdat"))
        f.write(payload); f.write(moov)
`;

type Ref = { camera: string; paths: string[]; durations: number[]; cols: Record<string, string>;
  imu_digest: boolean; imu: Record<'gyro' | 'grav' | 'accl', { n: number } & Record<'t' | 'x' | 'y' | 'z', string>> };
const f64 = (b64: string) => { const b = Buffer.from(b64, 'base64'); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
const mp4s = (dir: string) => readdirSync(dir).filter(f => /\.mp4$/i.test(f)).sort().map(f => join(dir, f));
const synth = (out: string, n: string) => execFileSync(python, ['-m', 'studio.dev.synth_gopro', '--out', out, '--laps', n, '--chapters', '2'],
  { cwd: repo, env, stdio: ['ignore', 'ignore', 'inherit'] });
const dump = (out: string, paths: string[], imu: 'digest' | 'values') => execFileSync(python, ['-c', dumpPy, out, imu, ...paths], { cwd: repo, env, stdio: ['ignore', 'inherit', 'inherit'] });

const tmp = mkdtempSync(join(tmpdir(), 'pacer-web12-'));
let code = 1;
try {
  let paths = args.map(p => resolve(p));
  let refPath: string;
  if (regen) {
    synth(join(tmp, 'rec'), '3');
    const src = mp4s(join(tmp, 'rec'));
    mkdirSync(fixtures, { recursive: true });
    for (const f of mp4s(fixtures)) rmSync(f);
    const dst = src.map(p => join(fixtures, basename(p)));
    execFileSync(python, ['-I', '-c', stripPy, ...src.flatMap((p, i) => [p, dst[i]])], { stdio: 'inherit' });
    dump(join(fixtures, 'reference.json'), dst, 'digest');
    for (const p of dst) console.log(`wrote ${basename(p)} (${statSync(p).size} bytes)`);
    paths = dst; refPath = join(fixtures, 'reference.json');
  } else if (live || paths.length) {
    if (!paths.length) { synth(join(tmp, 'rec'), laps); paths = mp4s(join(tmp, 'rec')) }
    refPath = join(tmp, 'native.json');
    const td = performance.now();
    dump(refPath, paths, 'values');
    console.log(`desktop read (python, incl. start-up + JSON): ${(performance.now() - td).toFixed(0)} ms`);
  } else {
    paths = mp4s(fixtures); refPath = join(fixtures, 'reference.json');
  }
  console.log('files:', paths.map(p => basename(p)).join(' '));
  const ref0 = JSON.parse(readFileSync(refPath, 'utf8')) as Ref, ref = ref0;
  const nat: Record<string, any> = { durations: ref.durations, camera: ref.camera, paths: ref.paths };
  for (const k of COLS) nat[k] = Array.from(f64(ref.cols[k]));

  // ---- ours
  // Not fs.openAsBlob: Node 22's file-backed Blob keeps its size modulo 2^32, so a real 11.9 GB
  // GoPro chapter came back as 3.3 GB and its tail moov "missing". A read-only handle behind the
  // two Blob calls the demux makes (size, slice().arrayBuffer()) — counting what it reads.
  const io = { slices: 0, bytes: 0 };
  const handles: FileHandle[] = [];
  const files: ChapterFile[] = await Promise.all(paths.map(async p => {
    const fh = await open(p, 'r'); handles.push(fh);
    const st = statSync(p);
    const slice = (s = 0, e = st.size) => ({
      async arrayBuffer() {
        const a = Math.max(0, Math.min(s, st.size)), n = Math.max(0, Math.min(e, st.size) - a);
        const buf = Buffer.alloc(n);
        let got = 0;
        while (got < n) { const r = await fh.read(buf, got, n - got, a + got); if (!r.bytesRead) break; got += r.bytesRead }
        io.slices++; io.bytes += got;
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + got);
      },
    });
    const file = { size: st.size, name: basename(p), lastModified: st.mtimeMs, webkitRelativePath: '', slice } as unknown as File;
    return { file, name: basename(p) };
  }));
  const recs = groupRecordings(files);
  if (recs.length !== 1) throw new Error(`expected 1 recording, grouped ${recs.length}`);
  const order = recs[0].chapters.map(c => c.name);
  const natOrder = nat.paths as string[];
  console.log('chapter order:', order.join(' '), order.join() === natOrder.join() ? '(= desktop)' : `(desktop: ${natOrder.join(' ')})`);
  let progressCalls = 0, lastProgress = '';
  const tg = performance.now();
  await readRecording(recs[0]);
  const msGpsOnly = performance.now() - tg;
  const t0 = performance.now();
  const web = await readRecording(recs[0], (d, t) => { progressCalls++; lastProgress = `${d}/${t}` }, { imu: true });
  const ms = performance.now() - t0;
  console.log(`io: ${io.slices} slices, ${io.bytes} bytes read over both reads`);
  for (const fh of handles) await fh.close();
  console.log(`read: GPS only ${msGpsOnly.toFixed(1)} ms, GPS + GYRO/GRAV ${ms.toFixed(1)} ms (same payload reads)`);
  console.log(`readRecording: ${web.lat.length} fixes in ${ms.toFixed(1)} ms, gps=${web.gps}, camera="${web.camera}", progress calls ${progressCalls} (last ${lastProgress})`);
  console.log('video:', JSON.stringify(web.video));
  console.log('chapterFirstIdx', Array.from(web.chapterFirstIdx), 'chapterMediaStartS', Array.from(web.chapterMediaStartS), 'chapterDurationS', Array.from(web.chapterDurationS));

  let ok = order.join() === natOrder.join();
  const n = nat.lat.length;
  console.log(`native fixes ${n}, web fixes ${web.lat.length}`);
  if (n !== web.lat.length) ok = false;
  const fixAsNative = (v: number) => (v === 255 ? -1 : v);
  const cols: [string, ArrayLike<number>, (v: number) => number][] = [
    ['lat', web.lat, v => v], ['lon', web.lon, v => v], ['alt', web.alt, v => v],
    ['speed', web.speed, v => v], ['speed3d', web.speed3d, v => v], ['gpsMs', web.gpsMs, v => v],
    ['dop', web.dop, v => v], ['fix', web.fix, fixAsNative], ['mediaT', web.mediaT, v => v],
  ];
  const report: Record<string, number> = {};
  for (const [k, arr, conv] of cols) {
    let m = 0;
    const ref: number[] = nat[k];
    // DOP: the native value is a double; ours is the contract's Float32 — compare at float32.
    const cast = k === 'dop' ? Math.fround : (v: number) => v;
    for (let i = 0; i < Math.min(n, arr.length); i++) {
      const d = Math.abs(conv(arr[i]) - cast(ref[i]));
      if (!(d <= m)) m = Number.isNaN(d) ? Infinity : d;
    }
    report[k] = m;
    if (m !== 0) ok = false;
  }
  // t = GPS clock seconds from the first stamped fix, derived from gpsMs: check the derivation.
  let tm = 0;
  const g0 = (nat.gpsMs as number[]).find(v => v > 0) ?? NaN;
  for (let i = 0; i < Math.min(n, web.t.length); i++) {
    const want = nat.gpsMs[i] > 0 ? (nat.gpsMs[i] - g0) / 1000 : NaN;
    const d = Number.isNaN(want) && Number.isNaN(web.t[i]) ? 0 : Math.abs(web.t[i] - want);
    if (!(d <= tm)) tm = Number.isNaN(d) ? Infinity : d;
  }
  report.t = tm; if (tm !== 0) ok = false;
  // GYRO / GRAV (WEB-28), ACCL (WEB-33): every column equal to pacer's read_*_columns —
  // by value (--live, files), or by the sha256 of its float64 bytes (the committed reference).
  for (const k of ['gyro', 'grav', 'accl'] as const) {
    const ref = ref0.imu[k], got = web.imu?.[k];
    if (!got || got.t.length !== ref.n) {
      ok = false; console.log(`${k}: native ${ref.n} samples, web ${got?.t.length ?? 'none'}`); continue;
    }
    let m = 0;
    for (const c of ['t', 'x', 'y', 'z'] as const) {
      const mine = Float64Array.from(got[c]);
      if (ref0.imu_digest) {
        if (createHash('sha256').update(new Uint8Array(mine.buffer)).digest('hex') !== ref[c]) m = Infinity;
        continue;
      }
      const want = f64(ref[c]);
      for (let i = 0; i < ref.n; i++) { const d = Math.abs(mine[i] - want[i]); if (!(d <= m)) m = Number.isNaN(d) ? Infinity : d }
    }
    report[`${k}(${ref.n})${ref0.imu_digest ? ' sha256' : ''}`] = m; if (m !== 0) ok = false;
  }
  let dm = 0;
  (nat.durations as number[]).forEach((d, i) => { dm = Math.max(dm, Math.abs(d - web.chapterDurationS[i])) });
  report.chapterDurationS = dm; if (dm !== 0) ok = false;
  console.log('max|Δ|:', JSON.stringify(report));
  if (nat.camera !== web.camera) { ok = false; console.log(`camera: native "${nat.camera}" web "${web.camera}"`) }
  else console.log(`camera: "${web.camera}" (= native)`);
  console.log(ok ? 'PASS: equal to pacer.GPMFSource' : 'FAIL');
  code = ok ? 0 : 1;
} catch (e) {
  console.error(e);
  code = 2;
} finally {
  if (keep) console.log('kept', tmp); else rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
