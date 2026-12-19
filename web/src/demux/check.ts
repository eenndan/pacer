/// <reference types="node" />
// WEB-12's acceptance check: the TypeScript demux against the desktop's own reader on the same file.
// Generates a synthetic two-chapter GoPro (studio/dev/synth_gopro.py) into a fresh `mktemp -d`,
// dumps what `pacer.GPMFSource` chained by `studio.ingest.chain_sources` gives (the desktop's
// read path, `_read_gps_over`), reads the same files with `readRecording`, and compares every
// column. Exit 0 only when every channel is equal (max|Δ| = 0).
//
//   cd web && npx tsx src/demux/check.ts [--python /path/to/python] [--keep] [--laps N] [files...]
//
// With files given, they are read instead of a synthetic recording (they are only ever READ).

import { execFileSync } from 'node:child_process';
import { mkdtempSync, openAsBlob, readFileSync, rmSync, readdirSync, statSync } from 'node:fs';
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
const python = opt('--python', '/Users/daniil/Developer/pacer/.pixi/envs/default/bin/python');
const laps = opt('--laps', '4');
const keep = flag('--keep');
const env = { ...process.env, PACER_APP_SUPPORT_JAIL: '1', QT_QPA_PLATFORM: 'offscreen' };

const tmp = mkdtempSync(join(tmpdir(), 'pacer-web12-'));
let code = 1;
try {
  let paths = args.map(p => resolve(p));
  if (!paths.length) {
    const out = join(tmp, 'rec');
    execFileSync(python, ['-m', 'studio.dev.synth_gopro', '--out', out, '--laps', laps, '--chapters', '2'],
      { cwd: repo, env, stdio: ['ignore', 'ignore', 'inherit'] });
    paths = readdirSync(out).filter(f => /\.mp4$/i.test(f)).sort().map(f => join(out, f));
  }
  console.log('files:', paths.map(p => basename(p)).join(' '));

  // ---- the desktop's read (native)
  const dumpPy = `
import json, sys
from studio import chapters, ingest
paths = chapters.load_order(sys.argv[2:])
head, owners, durations, meta = ingest.chain_sources(paths)
samples, spans, naive = ingest._read_gps_over(head)
cols = {k: [] for k in ("lat","lon","alt","speed","speed3d","gpsMs","dop","fix","mediaT")}
for s, m in zip(samples, naive):
    cols["lat"].append(s.lat); cols["lon"].append(s.lon); cols["alt"].append(s.altitude)
    cols["speed"].append(s.ground_speed); cols["speed3d"].append(s.full_speed)
    cols["gpsMs"].append(s.timestamp_ms); cols["dop"].append(s.dop); cols["fix"].append(s.fix)
    cols["mediaT"].append(m)
cols["durations"] = list(durations); cols["camera"] = head.device_name(); cols["paths"] = paths
for k, c in (("gyro", head.read_gyro_columns()), ("grav", head.read_grav_columns())):
    cols[k] = {"t": list(c.times), "x": list(c.xs), "y": list(c.ys), "z": list(c.zs)}
json.dump(cols, open(sys.argv[1], "w"))
`;
  const dumpPath = join(tmp, 'native.json');
  execFileSync(python, ['-c', dumpPy, dumpPath, ...paths], { cwd: repo, env, stdio: ['ignore', 'inherit', 'inherit'] });
  const nat = JSON.parse(readFileSync(dumpPath, 'utf8'));

  // ---- ours
  const files: ChapterFile[] = await Promise.all(paths.map(async p => {
    const blob = await openAsBlob(p);
    const file = Object.assign(blob, { name: basename(p), lastModified: statSync(p).mtimeMs, webkitRelativePath: '' }) as unknown as File;
    return { file, name: basename(p) };
  }));
  const recs = groupRecordings(files);
  if (recs.length !== 1) throw new Error(`expected 1 recording, grouped ${recs.length}`);
  const order = recs[0].chapters.map(c => c.name);
  const natOrder = (nat.paths as string[]).map(p => basename(p));
  console.log('chapter order:', order.join(' '), order.join() === natOrder.join() ? '(= desktop)' : `(desktop: ${natOrder.join(' ')})`);
  let progressCalls = 0, lastProgress = '';
  const tg = performance.now();
  await readRecording(recs[0]);
  const msGpsOnly = performance.now() - tg;
  const t0 = performance.now();
  const web = await readRecording(recs[0], (d, t) => { progressCalls++; lastProgress = `${d}/${t}` }, { imu: true });
  const ms = performance.now() - t0;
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
  // GYRO / GRAV (WEB-28): every column equal to pacer's read_gyro_columns / read_grav_columns.
  for (const k of ['gyro', 'grav'] as const) {
    const ref = nat[k], got = web.imu?.[k];
    if (!got || got.t.length !== ref.t.length) {
      ok = false; console.log(`${k}: native ${ref.t.length} samples, web ${got?.t.length ?? 'none'}`); continue;
    }
    let m = 0;
    for (const c of ['t', 'x', 'y', 'z'] as const) {
      for (let i = 0; i < ref.t.length; i++) { const d = Math.abs(got[c][i] - ref[c][i]); if (!(d <= m)) m = Number.isNaN(d) ? Infinity : d }
    }
    report[`${k}(${ref.t.length})`] = m; if (m !== 0) ok = false;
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
