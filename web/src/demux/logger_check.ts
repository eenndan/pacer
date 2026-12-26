/// <reference types="node" />
// Another logger's file (WEB-285): what it is read as against the recording it was made of, files that are odd, broken or made to do harm, and what
// its laps are worth at each rate, on laps whose truth is known (compare/truth.ts). Every file is made here: nobody's is in the repo.
//
//   npm run check -- logger      (LOGGER_ALL=1: more laps of each rate)

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyzeDetailed } from '../analysis/index';
import { LAP_LEVELS } from '../compare/level';
import { measure, rms } from '../compare/partTruth';
import { type Receiver, TRACKS } from '../compare/truth';
import { SLOW_MS, levelOf } from '../compare/types';
import type { ChapterFile, RawTelemetry } from '../contracts';
import { loadCore } from '../core/index';
import { decodeDemo } from '../demo/format';
import { LoggerError, looksLogged, numberOf, readLogger, rowsOf, telemetryOf, cellsOf, isLogger } from './logger';
import { bare, bind, byClocks, clipEnd, covers, filmless, filmSpan, lay, movesOff } from '../analysis/beside';
import { ownTime } from '../analysis/ownLaps';
import { framesOf } from '../compare/plainFile';
import { refsOf } from '../store/sessions';
import { aimOf, filmOf, gpxOf, plainOf, raceChrono2Of, raceChronoOf, vboOf, type Track } from './logger_synth';

const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)));
const bin = readFileSync(new URL('../demo/demo.bin', import.meta.url)), demo = decodeDemo(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
const at = Array.from(demo.t.keys()).filter((i) => Number.isFinite(demo.t[i]) && demo.fix[i] === 3), of = (a: Float64Array) => Float64Array.from(at, (i) => a[i]!);
const truth: Track = { t: of(demo.t), lat: of(demo.lat), lon: of(demo.lon), alt: of(demo.alt), speed: of(demo.speed) }, N = truth.t.length;
const file = (text: string | Uint8Array, name: string): ChapterFile => ({ file: new File([text as BlobPart], name), name });
const read = (text: string | Uint8Array, name = 'a.vbo') => readLogger(file(text, name));
let failed = 0, held = 0;
const must = (ok: boolean, what: string) => { if (!ok) throw new Error(what) };
const lapsOf = (raw: RawTelemetry) => analyzeDetailed(raw, core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0 }).session;
const { loggerG: _none, ...straight } = { loggerG: 0, ...demo };
const own = lapsOf(straight).laps.filter((l) => l.valid).map((l) => l.timeS);
/** The laps of the file against those of the recording it was made of, ms. */
function same(raw: RawTelemetry, within: number, what = ''): number {
  const s = lapsOf(raw), got = s.laps.filter((l) => l.valid).map((l) => l.timeS);
  must(got.length === own.length, `${what} ${got.length} laps, not ${own.length}`);
  const off = Math.max(...got.map((v, i) => 1000 * Math.abs(v - own[i]!)));
  must(off <= within, `${what} a lap is ${off.toFixed(1)} ms off`);
  must(s.timing!.logger === true && s.timing!.media, 'its laps must ask for the wide limits');
  return off;
}
const refused = async (text: string | Uint8Array, name: string, says: RegExp) => {
  const r = await read(text, name).then((v) => `read, ${v.t.length} fixes`, (e: unknown) => (e instanceof LoggerError ? e.message : `threw ${String(e)}`));
  must(says.test(r), `"${r}", not ${says}`);
};
const lines = (s: string) => s.split('\r\n');
const part = (n: number, step = 1): Track => { const k = Array.from({ length: Math.floor(n / step) }, (_, i) => i * step), p = (a: Float64Array) => Float64Array.from(k, (i) => a[i]!); return { t: p(truth.t), lat: p(truth.lat), lon: p(truth.lon), alt: p(truth.alt), speed: p(truth.speed) } };
const few = ((p) => ({ ...p, t: p.t.map((v) => v - p.t[0]!) }))(part(600)), vbo = vboOf(few), rc = raceChronoOf(few);
/** The demo's data rows changed one by one. */
const rows = (text: string, f: (c: string[], i: number) => string[] | null, sep = ' ') => { const l = lines(text), from = l.indexOf('[data]') + 1; return [...l.slice(0, from), ...l.slice(from).flatMap((x, i) => { if (!x) return [x]; const c = f(x.split(sep), i); return c ? [c.join(sep)] : [] })].join('\r\n') };
const mss = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;
const near = (a: ArrayLike<number>, b: ArrayLike<number>, by: number, what: string) => { must(a.length === b.length, `${what}: ${a.length}, not ${b.length}`); for (let i = 0; i < a.length; i++) if (!(Math.abs(a[i]! - b[i]!) <= by)) throw new Error(`${what} ${i}: ${a[i]}, not ${b[i]}`) };
const is = (r: RawTelemetry, w: Track = few) => { near(r.lat, w.lat, 2e-7, 'latitude'); near(r.lon, w.lon, 2e-7, 'longitude'); near(r.speed, w.speed, 0.002, 'speed'); near(r.t, w.t.map((v) => v - w.t[0]!), 0.0011, 'time') };

const cases: Record<string, () => Promise<unknown> | unknown> = {
  async 'the sample session, as each kind of file'() {
    const kinds: [string, string, string, number][] = [['VBO', vboOf(truth), 'a.vbo', 5], ['RaceChrono', raceChronoOf(truth), 'a.csv', 5], ['AiM', aimOf(truth), 'a.csv', 5],
      ['RaceChrono v2', raceChrono2Of(truth), 'a.csv', 5], ['a plain table', plainOf(truth), 'a.csv', 5], ['GPX 1.1', gpxOf(truth), 'a.gpx', 5], ['GPX 1.0', gpxOf(truth, { speed: '1.0' }), 'a.gpx', 5], ['GPX without a speed', gpxOf(truth, { speed: 'none' }), 'a.gpx', 25]];
    console.log(`logger: laps off by, ms, at the most: ${(await Promise.all(kinds.map(async ([k, text, name, by]) => `${k} ${same(await read(text, name), by, k).toFixed(1)}`))).join(', ')}, of ${own.length}`);
  },
  async 'GPX: its parts, its odd ones, what it is not'() {
    const g = gpxOf(few), one = g.replace(/\n/g, ''), pts = (f: (p: string, i: number) => string) => { let i = 0; return g.replace(/<trkpt[\s\S]*?<\/trkpt>/g, (p) => f(p, i++)) };
    is(await read(g, 'a.gpx'));
    is(await read(one, 'A.GPX'));
    is(await read(g.replace(/<(\/?)(gpx|trk|trkseg|trkpt|time|ele)(?=[\s>])/g, '<$1g:$2'), 'a.gpx'));
    is(await read(pts((p, i) => (i % 50 ? p : `<!-- <trkpt lat="1" lon="2"><time>x</time></trkpt> --><![CDATA[<trkpt lat="1" lon="2"/>]]>${p}`)), 'a.gpx'));
    is(await read(g.replace(/lat="([^"]+)" lon="([^"]+)"/g, "\n lon='$2'\tlat='$1' "), 'a.gpx'));
    is(await read(g.replace(/T(\d\d):(\d\d):([\d.]+)Z<\/time><ext/g, (_, h, m, s) => `T${String(+h + 2).padStart(2, '0')}:${m}:${s}+02:00</time><ext`), 'a.gpx'));
    const r = await read(g, 'a.gpx'), d = await read(gpxOf(few, { speed: 'none' }), 'a.gpx');
    must(r.logger!.at === Date.UTC(2026, 11, 24, 10) && !r.logger!.derived && d.logger!.derived === true, 'its day, and where its speed is from');
    // Once a second and with no speed, as a watch or a phone writes it.
    same(await read(gpxOf(part(N, 10), { speed: 'none' }), 'a.gpx'), 150, 'GPX at 1 Hz:');
    // Two tracks with a break between them, a point without a time, one nowhere.
    is(await read(pts((p, i) => (i === 300 ? `</trkseg><trkseg>${p}` : i === 301 ? `<trkpt lat="4" lon="5"/><trkpt lat="x" lon="y"><time>2026-12-24T10:00:01Z</time></trkpt>${p}` : p)), 'a.gpx'));
    must((await read(g.slice(0, g.length - 90), 'a.gpx')).t.length === few.t.length - 1, 'cut in its last point');
    await refused(g.replace(/<time>[^<]*<\/time>/g, ''), 'a.gpx', /points have no times/);
    await refused(g.replaceAll('trkpt', 'rtept'), 'a.gpx', /no track that was driven/);
    await refused('<gpx></gpx>', 'a.gpx', /no track in it/);
    await refused('<kml></kml>', 'a.gpx', /not a GPX file/);
    await refused('time,lat\n1,2\n', 'a.gpx', /not a GPX file/);
    // By the processor's time, not the clock's: all checks run at once, and a wait for one's turn is not the reader's slowness.
    const t0 = process.cpuUsage(), took = () => { const c = process.cpuUsage(t0); return (c.user + c.system) / 1000; };
    await refused(`<gpx ${'x'.repeat(2e5)}`, 'a.gpx', /tag too long/);
    await refused(`<gpx><!-- ${'x'.repeat(9e6)}`, 'a.gpx', /tag too long/);
    await refused(`<gpx>${'<'.repeat(6e6)}`, 'a.gpx', /tag too long/);
    await refused(`<gpx>${'<a>'.repeat(3e6)}`, 'a.gpx', /no track in it/);
    await refused(`<gpx><trkpt lat="1" lon="1"><time>${'1'.repeat(9e6)}`, 'a.gpx', /too few|no track/);
    await refused('<!DOCTYPE gpx [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><gpx><trkpt lat="&b;" lon="&b;"><time>&b;</time></trkpt></gpx>', 'a.gpx', /too few|cannot/);
    must(took() < 5000, `slow: ${took()} ms of the processor`);
    must((await looksLogged(file(g, 'a.gpx'))) && !(await looksLogged(file('<html>', 'a.gpx'))), 'what a folder holds');
  },
  async 'its own timer\'s laps, beside ours'() {
    const mine = lapsOf(straight).laps.filter((l) => l.valid), marks = [mine[0]!.startT, ...mine.map((l) => l.endT)].map((t) => t + 1.5);
    for (const [what, text, dp] of [['AiM', aimOf(truth, { marks }), 3], ['RaceChrono', raceChronoOf(truth, { marks }), 1], ['RaceChrono v2', raceChrono2Of(truth, { marks }), 1]] as const) {
      const raw = await read(text, 'a.csv'), s = lapsOf(raw);
      same(raw, 5, what);
      // The first is AiM's way out of the pits, no lap of ours.
      must(raw.logger!.own!.dp === dp && raw.logger!.own!.laps.length >= mine.length - 1, `${what}: ${JSON.stringify(raw.logger!.own)}`);
      const told = s.laps.filter((l) => l.valid).map((l) => ownTime(s, l)), truly = mine.map((_, i) => marks[i + 1]! - marks[i]!);
      told.forEach((v, i) => { if (v === null && what !== 'AiM' && i === mine.length - 1) return; must(v !== null, `${what}: lap ${i + 1} has none`); const [m, sec] = v!.split(':'); must(Math.abs(60 * +m! + +sec! - truly[i]!) < (dp === 3 ? 0.002 : 0.16), `${what}: lap ${i + 1} is ${v}, not ${truly[i]}`) });
    }
    const v = await read(vboOf(truth, { marks }));
    must(v.logger!.own!.best !== null && Math.abs(v.logger!.own!.best! - Math.min(...mine.map((_, i) => marks[i + 1]! - marks[i]!))) < 0.006, `VBO: ${v.logger!.own!.best}`);
    must((await read(vbo)).logger!.own === undefined && (await read(rc, 'a.csv')).logger!.own === undefined, 'a file without has none');
    const d = await read(aimOf(few, { marks: [10, 20] }), 'a.csv');
    must(new Date(d.gpsMs![0]!).getHours() === 10 && new Date(d.gpsMs![0]!).getMinutes() === 12 && d.logger!.at === undefined, 'AiM\'s day, by the clock at the track');
    for (const bad of ['5,4,3', 'x,y', '1e400,2', `${'9'.repeat(400)}`]) await read(aimOf(few).replace('"61.2","121.9"', bad), 'a.csv');
  },
  async 'a film beside it: its place, the laps it has, the files it is kept by'() {
    const raw = await read(vboOf(truth, { marks: [] })), s = lapsOf(raw), laps = s.laps.filter((l) => l.valid), zone = () => 60, made = (ms: number) => ms / 1000 + 2_082_844_800;
    const at = raw.logger!.at!, end = raw.t[raw.t.length - 1]!, len = 400;
    // Greenwich's or the wall's time, of its beginning or its end; one of another day; one never set; no stamp; no clock in the log.
    for (const [what, ms] of [['UTC', at + 20_000], ['the wall', at + 20_000 + 3_600_000], ['its end', at + 420_000], ['its end, the wall', at + 420_000 + 3_600_000]] as const) must(Math.abs(byClocks(made(ms), len, at, end, zone)! - 20) < 1e-6, `${what}: ${byClocks(made(ms), len, at, end, zone)}`);
    for (const ms of [at + 86_400_000, at - 86_400_000 * 300, Date.UTC(1970, 0, 1)]) must(byClocks(made(ms), len, at, end, zone) === null, 'placed by a clock that is wrong');
    must(byClocks(null, len, at, end, zone) === null && byClocks(made(at), len, undefined, end, zone) === null, 'placed by no clock');
    const f = await framesOf(new Blob([new Uint8Array(filmOf())])), none = await framesOf(new Blob([new Uint8Array(filmOf(null))]));
    must(byClocks(f!.made, f!.end, at, end, zone) === -truth.t[0]! && none!.made === null, `the drawn film is at ${byClocks(f!.made, f!.end, at, end, zone)}, not ${-truth.t[0]!}`);

    must(filmless(s) && !covers(s, laps[0]), 'covered by no film');
    const before = JSON.stringify([s.laps, s.summary, [...s.mediaT.slice(0, 9)]]), table = { ...s.raw };
    lay(s, laps[1]!.startMediaT - 3, 'hand', [60, 150]);
    must(!filmless(s) && laps.map((l) => covers(s, l)).join() === laps.map((l) => l.n >= laps[1]!.n && l.endMediaT <= laps[1]!.startMediaT + 207).join() && laps.some((l) => covers(s, l)), 'which laps it has');
    must(s.raw.chapterMediaStartS[1] === s.raw.chapterMediaStartS[0]! + 60 && clipEnd(s, laps[0]) === Infinity && clipEnd(s, laps[1]) === filmSpan(s)[1] - 0.1, 'its parts');
    must(JSON.stringify([s.laps, s.summary, [...s.mediaT.slice(0, 9)]]) === before, 'a film changed the laps');
    const again = lapsOf(s.raw as typeof raw);
    must(again.laps.every((l, i) => l.startT === s.laps[i]!.startT && l.endMediaT === s.laps[i]!.endMediaT), 'worked out anew, with a film: other laps');
    must(JSON.stringify([bare(s.raw).chapterDurationS, bare(s.raw).logger]) === JSON.stringify([table.chapterDurationS, table.logger]), 'taken off again');
    // Kept by the log first; opened again as the film; the film gone: the log alone.
    const of = (n: string) => ({ file: new File(['x'], n, { lastModified: 5 }), name: n }), files = ['a.vbo', 'b1.mp4', 'b2.mp4'].map(of), bound = bind(files, s);
    must(bound.map((b) => b.name).join() === 'b1.mp4,b2.mp4' && refsOf(bound).map((b) => b.name).join() === 'a.vbo,b1.mp4,b2.mp4' && bind(bound, s) === bound, 'the files it is kept by');
    must(bind([files[0]!], s).map((b) => b.name).join() === 'a.vbo' && filmless(s), 'its film is gone');

    // It stood in the paddock; and one that never does.
    must(movesOff(s) === null, 'it moves from the start');
    const v = s.speed.slice(), off = laps[0]!.startIdx - 100;
    v.fill(0.3, 0, off);
    must(movesOff({ ...s, speed: v } as typeof s) === s.mediaT[off - 1], `moves off at ${movesOff({ ...s, speed: v } as typeof s)}, not ${s.mediaT[off - 1]}`);
  },
  async 'every unit of speed, said or not'() {
    for (const unit of ['km/h', 'mph', 'knots', 'm/s'] as const) {
      is(await read(vboOf(few, { unit })));
      is(await read(aimOf(few, { unit }), 'a.csv'));
      // What it is called is not what it is: the places decide.
      is(await read(vboOf(few, { unit }).replace(/velocity (kmh|mph|knots|m\/s)/, 'velocity kmh')));
      is(await read(aimOf(few, { unit }).replace(`"${unit}"`, '""'), 'a.csv'));
    }
    await refused(rows(vbo, (c) => [...c.slice(0, 4), String(Number(c[4]) * 9), ...c.slice(5)]), 'a.vbo', /do not belong together/);
  },
  async 'both signs of longitude, and minutes, minutes × 100 000 or degrees'() {
    const l = (k: number) => rows(vbo, (c) => [...c.slice(0, 3), String(k * Number(c[3])), ...c.slice(4)]);
    is(await read(l(-1)));
    for (const by of [1e5, 1 / 60]) { const r = await read(rows(vbo, (c) => [...c.slice(0, 2), String(by * Number(c[2])), String(by * Number(c[3])), ...c.slice(4)])); near(r.lat, few.lat, 3e-7, 'latitude') }
  },
  async 'decimal commas, semicolons, tabs, line ends, encodings'() {
    is(await read(vbo.replace(/(\d)\.(\d)/g, '$1,$2')));
    for (const sep of [';', '\t']) for (const point of ['.', ',']) { is(await read(raceChronoOf(few, { sep, point }), 'a.csv')); is(await read(aimOf(few, { sep, point }), 'a.csv')) }
    is(await read(aimOf(few, { point: ',' }), 'a.csv'));                                  // quoted, so there is no doubt
    await refused(raceChronoOf(few, { point: ',' }), 'a.csv', /parts its columns by a comma and its decimals too/);
    for (const eol of ['\n', '\r', '\r\n']) { is(await read(vboOf(few, { eol }))); is(await read(raceChronoOf(few, { eol }), 'a.csv')) }
    is(await read(`\ufeff${vbo}`));
    const wide = (le: boolean, mark: boolean) => { const s = (mark ? '\ufeff' : '') + rc, b = new Uint8Array(2 * s.length); for (let i = 0; i < s.length; i++) { b[2 * i + (le ? 0 : 1)] = s.charCodeAt(i) & 255; b[2 * i + (le ? 1 : 0)] = s.charCodeAt(i) >> 8 } return b };
    for (const le of [true, false]) for (const mark of [true, false]) is(await read(wide(le, mark), 'a.csv'));
    is(await read(Uint8Array.from(Buffer.from(vbo.replace('Synthetic', 'Kartbahn Überall'), 'latin1'))));
  },
  async 'a line that lies over the piece the file is read in'() { same(await read(vboOf(truth).replace('Synthetic', 'x'.repeat(30_000))), 5) },
  async 'over midnight, and with its date'() {
    const r = await read(vboOf(few, { at: 86_400 - 20 }));
    is(r);
    must(r.gpsMs![0] === Date.UTC(2026, 11, 24, 23, 59, 40) && r.gpsMs![r.gpsMs!.length - 1]! > Date.UTC(2026, 11, 25), 'its date');
    is(await read(vbo.replace(/File created.*/, '')));
    must((await read(raceChronoOf(few), 'a.csv')).gpsMs![0] === Date.UTC(2026, 11, 24, 10), 'the time since 1970');
    is(await read(raceChrono2Of(few), 'a.csv')); is(await read(plainOf(few, { unit: 'mph' }), 'a.csv'));
    is(await read(plainOf(few).replace('speed (km/h)', 'KPH'), 'a.csv')); is(await read(plainOf(few, { unit: 'mph' }).replace('speed (mph)', 'MPH'), 'a.csv'));
    is(await read(plainOf(few).replace(/2026-12-24T([\d:.]+)Z/g, '24/12/2026 $1'), 'a.csv')); is(await read(plainOf(few).replace(/2026-12-24T([\d:.]+)Z/g, '2026/12/24 $1'), 'a.csv'));
    must((await read(aimOf(few), 'a.csv')).gpsMs === undefined && lapsOf(await read(aimOf(truth), 'a.csv')).stats !== undefined, 'a file with no date has none');
  },
  async 'times of other kinds in a CSV'() {
    const as = (f: (s: number) => string, head = 'Time') => [`${head},Latitude,Longitude,Speed (km/h)`, ...Array.from(few.t, (t, i) => [f(t), few.lat[i]!.toFixed(7), few.lon[i]!.toFixed(7), (3.6 * few.speed[i]!).toFixed(3)].join(',')), ''].join('\n');
    const ms = (t: number) => Date.UTC(2026, 11, 24, 10) + Math.round(1000 * t);
    is(await read(as((t) => String(Math.round(1000 * t)), 'Time (ms)'), 'a.csv'));
    is(await read(as((t) => String(ms(t)), 'Timestamp'), 'a.csv'));
    is(await read(as((t) => new Date(ms(t)).toISOString()), 'a.csv'));
    is(await read(as((t) => new Date(ms(t)).toISOString().replace('Z', '+01:00')), 'a.csv'));
    is(await read(as((t) => new Date(ms(t)).toISOString().slice(11, -1)), 'a.csv'));
  },
  // WEB-298: what a file says of its day and its heights is a stranger's word too.
  async 'days nobody drove on, and heights nowhere on earth'() {
    const as = (f: (s: number) => string) => ['Timestamp,Latitude,Longitude,Speed (m/s),Altitude (m)', ...Array.from(truth.t, (t, i) => [f(t), truth.lat[i]!.toFixed(7), truth.lon[i]!.toFixed(7), truth.speed[i]!.toFixed(3), i % 50 === 7 ? '1e308' : i % 50 === 9 ? '-1e300' : truth.alt[i]!.toFixed(2)].join(',')), ''].join('\r\n');
    const from = truth.t[0]!, day = Date.UTC(2026, 11, 24, 10), long = (r: RawTelemetry) => lapsOf(r).laps.find((l) => l.valid)!.distanceM;
    for (const [what, f] of [['9e15 ms', (t) => String(9e15 + Math.round(1000 * (t - from)))], ['1e14 s', (t) => String(1e10 + (t - from))], ['1973', (t) => String(1.1e8 + (t - from))], ['the year 9999', (t) => new Date(Date.UTC(9999, 11, 1) + 1000 * (t - from)).toISOString()]] as [string, (s: number) => string][]) {
      const r = await read(as(f), 'a.csv');
      must(r.gpsMs === undefined, `${what}: its day is taken, ${r.gpsMs?.[0]}`);
      same(r, 5, `${what}:`);
    }
    const r = await read(as((t) => String(day + Math.round(1000 * (t - from)))), 'a.csv');
    must(r.gpsMs !== undefined && r.gpsMs[0] === day, 'a right day');
    must(r.alt.every((v) => Math.abs(v) < 1e4), `a height of ${Math.max(...r.alt)}`);
    same(r, 5, 'heights:');
    // Millimetres, or nonsense: a lap is no longer by it.
    const high = await read(vboOf({ ...truth, alt: truth.alt.map(() => 1e7) }));
    must(Math.abs(long(high) - long(r)) < 5, `a lap of ${long(high).toFixed(0)} m, not ${long(r).toFixed(0)}`);
  },
  async 'rows twice, rows gone, damaged rows, no fix yet'() {
    const all = vboOf(truth);
    same(await read(rows(all, (c, i) => (i % 7 ? c : [c.join(' ') + '\r\n' + c.join(' ')]))), 5, 'twice:');
    same(await read(rows(all, (c, i) => (i % 97 === 5 ? null : c))), 60, 'one in 97 gone:');
    same(await read(rows(all, (c, i) => (i % 89 ? c : ['#', '##', 'no', ...c.slice(3)]))), 60, 'damaged:');
    same(await read(rows(all, (c, i) => (i % 101 === 50 ? [c[0]!, '235959.000', ...c.slice(2)] : c))), 60, 'a time that leaps:');
    same(await read(rows(all, (c, i) => (i < 40 ? ['000', c[1]!, '+00000.00000', '+00000.00000', ...c.slice(4)] : c))), 5, 'before its fix:');
  },
  // SRV-52: each of these lost laps, or timed one wrong, and said nothing.
  async 'a clock that is set as it runs, one damaged number, fast cars, minutes past the hour, dates with no zone'() {
    const as = (f: (t: number, i: number) => string, w: Track = truth, k = 1, head = 'speed (m/s)') => [`time,lat,lon,${head}`, ...Array.from(w.t, (t, i) => [f(t, i), w.lat[i]!.toFixed(7), w.lon[i]!.toFixed(7), (k * w.speed[i]!).toFixed(3)].join(',')), ''].join('\n');
    for (const by of [1, -1, 0.35, 30, 3600, -3600, 86_400]) same(await read(as((t, i) => (5000 + t + (i > N / 3 ? by : 0)).toFixed(3)), 'a.csv'), 5, `set by ${by} s:`);
    // The kart does not go on there as it did: that much time went by.
    const gap = await read(as((t, i) => (i > N / 3 ? t + 1 : t).toFixed(3), { ...truth, lat: truth.lat.map((v, i) => (i > N / 3 ? v + 2e-4 : v)) }), 'a.csv');
    must(Math.abs(gap.t.at(-1)! - (truth.t[N - 1]! - truth.t[0]! + 1)) < 0.002, 'a real gap is closed');
    const at = lines(vboOf(truth)), k = at.indexOf('[data]') + 900;
    at[k] = at[k]!.replace(/([+-]\d+)\.(\d+)/, '$1$2');
    same(await read(at.join('\r\n')), 5, 'one latitude without its point:');
    same(await read(as((t, i) => (i === N - 1 ? '9000000' : t.toFixed(3))), 'a.csv'), 5, 'the last time damaged:');
    const fast: Track = { ...truth, t: truth.t.map((t) => t / 2.6), speed: truth.speed.map((v) => 2.6 * v) }, secs = (t: number) => t.toFixed(3), said = await read(as(secs, fast), 'a.csv');
    is(await read(as(secs, fast, 3.6, 'speed'), 'a.csv'), { t: said.t, lat: said.lat, lon: said.lon, alt: said.alt, speed: said.speed });
    same(await read(as((t) => mss(3300 + t)), 'a.csv'), 5, '61:02.5:');
    const wall = await read(plainOf(few).replace(/Z,/g, ','), 'a.csv');
    is(wall);
    must(wall.gpsMs![0] === new Date(2026, 11, 24, 10).getTime() && wall.logger!.at === undefined, `a date with no zone is ${new Date(wall.gpsMs![0]!)}`);
  },
  async 'cut short in its last line, which is not half read'() {
    const r = await read(vbo.slice(0, vbo.length - 14));
    must(r.t.length === few.t.length - 1, `${r.t.length}`);
    await refused(vbo.slice(0, 120), 'a.vbo', /cut short|too few/);
    await refused(vbo.slice(0, vbo.indexOf('[data]') + 8), 'a.vbo', /no samples|cut short/);
  },
  async 'its own sideways g, whatever its sign and unit, and none that is no g'() {
    const s = lapsOf(await read(vboOf(truth)));
    const meter = s.g!, mine = (i: number) => { const t = truth.t[i]! - truth.t[0]!; let k = 0; const a = meter.t; let lo = 0, hi = a.length - 1; while (hi - lo > 1) { k = (lo + hi) >> 1; if (a[k]! <= t) lo = k; else hi = k } return meter.lat[lo]! };
    must(!s.g!.note || !/logger's own/.test(s.g!.note), 'none was in the file');
    for (const k of [1, -1, 9.80665]) {
      const g = lapsOf(await read(vboOf(truth, { g: (i) => k * mine(i) + 0.02 * Math.sin(i) }))).g!;
      must(/logger's own/.test(g.note ?? ''), `its g × ${k} is not used`);
      let off = 0; for (let i = 0; i < g.t.length; i++) off += Math.abs(g.lat[i]! - meter.lat[i]!) / g.t.length;
      must(off < 0.06, `g × ${k} is ${off.toFixed(3)} off`);
    }
    must(/logger's own/.test(lapsOf(await read(raceChronoOf(truth, { g: mine }), 'a.csv')).g!.note ?? ''), 'on rows of its own');
    must(!/logger's own/.test(lapsOf(await read(vboOf(truth, { g: (i) => Math.sin(i / 9) }))).g!.note ?? ''), 'one that is no g');
  },
  async 'less or more than ten a second goes to ten, over no hole'() {
    for (const step of [2, 5]) {
      const r = await read(vboOf(part(N, step)));
      must(Math.abs(r.logger!.hz - 10 / step) < 0.11, `${r.logger!.hz} Hz`);
      for (let i = 1; i < r.t.length; i++) { const d = r.t[i]! - r.t[i - 1]!; must(Math.abs(d - 0.1) < 1e-3 || d > 0.14 * step, `a step of ${d}`) }
    }
  },
  async 'files that are no log'() {
    await refused('', 'a.csv', /empty/);
    await refused('hello\r\nthere\r\n', 'a.vbo', /not a VBO file/);
    await refused('a,b,c,d\n1,2,3,4\n', 'a.csv', /no table with latitude/);
    await refused('Time,Latitude,Longitude,Altitude\n' + '1,2,3,4\n'.repeat(99), 'a.csv', /no speed/);
    await refused(vbo.replace('velocity kmh', 'throttle').replace(' velocity', ' thr'), 'a.vbo', /no speed/);
    await refused(Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) & 255), 'a.csv', /not a text file/);
    await refused(vboOf(part(12)), 'a.vbo', /too few/);
    await refused(rows(vbo, (c, i) => (i % 25 ? null : c)), 'a.vbo', /less than one position a second/);
    await refused(rows(vbo, (c, i) => [c[0]!, `1000${String(59 - (i % 60)).padStart(2, '0')}.00`, ...c.slice(2)]), 'a.vbo', /runs backwards|less than one/);
    must(!(await looksLogged(file('name,price\nx,1\n', 'a.csv'))) && (await looksLogged(file(rc, 'a.csv'))) && (await looksLogged(file(vbo, 'a.vbo'))), 'what a folder holds');
    must(isLogger('A.VBO') && isLogger('b.Csv') && !isLogger('c.csv.mp4') && isLogger('e.gpx') && !isLogger('d.xrk'), 'names');
  },
  async 'files made to do harm'() {
    const t0 = performance.now();
    await refused('x'.repeat(3e6), 'a.csv', /line too long/);
    await refused('\n'.repeat(4e6), 'a.csv', /no table/);
    await refused('a\n'.repeat(3e6), 'a.csv', /no table/);
    await refused('[header]\r\n' + 'x\r\n'.repeat(3e5), 'a.vbo', /no samples|too many/);
    await refused('"'.repeat(30_000) + '\n' + ','.repeat(30_000) + '\n', 'a.csv', /no table|too many/);
    await refused('time,lat,lon,speed' + ',x'.repeat(5000) + '\n', 'a.csv', /too many columns/);
    await refused('Time,Latitude,Longitude,Speed\n' + 'a,b,c,d\n'.repeat(2e5), 'a.csv', /no positions/);
    await refused('Time,Latitude,Longitude,Speed\n' + '1,1e308,1e308,1e308\n'.repeat(1e5), 'a.csv', /too few|cannot/);
    await refused('Time,Latitude,Longitude,Speed\n' + Array.from({ length: 300 }, (_, i) => `${i * 1000},46.${i},7,10`).join('\n') + '\n', 'a.csv', /more than a day|less than one/);
    await refused('Time,Latitude,Longitude,Speed\n' + '1,46,7,10\n'.repeat(1.6e6), 'a.csv', /more than 1,500,000/);
    const huge = { size: 300e6, slice: () => { throw new Error('read') } } as unknown as File;
    await readLogger({ file: huge, name: 'a.vbo' }).then(() => must(false, 'read'), (e: Error) => must(/larger than/.test(e.message), e.message));
    // Every cut and a few hundred random changes: read or refused, never anything else.
    let seed = 7;
    const u = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32, base = [vboOf(part(80)), raceChronoOf(part(80)), aimOf(part(80), { marks: [2, 4, 6] }), gpxOf(part(80))];
    for (let k = 0; k < 800; k++) {
      const s = base[k % 4]!.split(''), name = ['a.vbo', 'a.csv', 'a.csv', 'a.gpx'][k % 4]!;
      if (k & 1) s.length = Math.floor(u() * s.length);
      for (let j = 0; j < 1 + 30 * u(); j++) s[Math.floor(u() * s.length)] = '0,;.-+e"\n\r \t9NaN[]<>/'[Math.floor(u() * 22)]!;
      const r = await read(s.join(''), name).catch((e: unknown) => { if (!(e instanceof LoggerError)) throw e; return null });
      if (r) { for (const c of [r.t, r.lat, r.lon, r.speed, r.alt]) for (const v of c) must(Number.isFinite(v), `case ${k}: a figure that is none`); for (let i = 1; i < r.t.length; i++) must(r.t[i]! > r.t[i - 1]!, `case ${k}: its time does not go on`); try { lapsOf(r) } catch (e) { must((e as { code?: string }).code !== undefined || /line|lap/i.test(String(e)), `case ${k}: ${String(e)}`) } }
    }
    must(performance.now() - t0 < 60_000, 'too long');
  },
  'numbers and cells'() {
    for (const [s, v] of [['12.5', 12.5], ['12,5', 12.5], ['+01.50', 1.5], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['1e3', 1000]] as const) must(numberOf(s) === v, s);
    for (const s of ['', ' ', 'x', '1x', '0x10', 'NaN', 'Infinity', '--1', '1e9999', undefined]) must(!Number.isFinite(numberOf(s)), String(s));
    must(JSON.stringify(cellsOf('"a,""b""",c,', ',')) === '["a,\\"b\\"","c",""]', 'cells');
  },
  async 'what its laps are worth at each rate, against known laps'() {
    // The receiver of a GoPro's defects at other rates, written to a file and read back. What another logger's own defects are, nobody measured.
    const SETS = process.env.LOGGER_ALL ? 6 : 1, lap = 1000 * LAP_LEVELS[3], corner = levelOf(SLOW_MS + 1, 3), slow = levelOf(SLOW_MS - 1, 3);
    for (const hz of [1, 2, 5, 10, 20, 25, 50, 100]) for (const noise of process.env.LOGGER_ALL ? [1.9, 4, 8, 14] : [4]) {
      const on: Receiver = { gps: 'GPS9', noise, driftS: 90, lagS: 0, hz, through: (r) => telemetryOf(rowsNow(vboOf(r as Track))) };
      const laps: number[] = [], big: number[] = [], small: number[] = [], each: number[] = [];
      let unmatched = 0;
      for (const legs of Object.values(TRACKS)) for (let k = 0; k < SETS; k++) {
        const m = measure(core, legs, 100 * k + 7, on, 3, 3);
        unmatched += m.unmatched;
        for (const v of m.laps) laps.push(v[0]);
        for (const v of m.lapErr) each.push(v);
        for (const v of m.seen) if (v.corner && !v.same) (v.slow ? small : big).push(v.shown - v.truth);
      }
      const two = (v: number[]) => 2 * rms(v), says = `${hz} Hz, noise ${noise}: a lap time ${rms(each).toFixed(0)} ms (σ); 2σ of a difference (the limit): a lap ${two(laps).toFixed(0)} (${lap}), a corner ${two(big).toFixed(0)} (${corner}), a slow one ${two(small).toFixed(0)} (${slow})`;
      console.log(`logger: ${says}${unmatched ? `, ${unmatched} laps not matched` : ''}`);
      if (!process.env.LOGGER_ALL && (two(laps) > lap || two(big) > corner || two(small) > slow)) throw new Error(`past its limit: ${says}`);
    }
  },
};
/** A file read at once, for the truth's own synchronous way. */
function rowsNow(text: string) {
  const l = lines(text), from = l.indexOf('[data]') + 1, n = l.length - from - 1, f = (k: number, by = 1) => Float64Array.from({ length: n }, (_, i) => by * Number(l[from + i]!.split(' ')[k])), t = f(1).map((v) => 3600 * Math.floor(v / 1e4) + 60 * (Math.floor(v / 100) % 100) + (v % 100));
  return { format: 'VBO' as const, t, clock: true, lat: f(2, 1 / 60), lon: f(3, -1 / 60), speed: f(4, 1 / 3.6), heading: f(5), alt: f(6), unitSaid: true, g: { t: new Float64Array(0), across: new Float64Array(0) }, day: null, utc: true, own: null, bad: 0 };
}

if (!process.argv.includes('--in')) {
  // An endless loop cannot be caught from inside: the cases run in a process of their own.
  const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), '--in'], { stdio: 'inherit', timeout: process.env.LOGGER_ALL ? 1_800_000 : 240_000 });
  if (r.error) console.error(`logger: stopped, ${r.error.message}`);
  process.exit(r.status ?? 1);
}
{
  // The quick reader above is the file's own.
  const a = rowsNow(vbo), b = await rowsOf(file(vbo, 'a.vbo').file, 'a.vbo');
  near(a.t, b.t, 1e-6, 'time'); near(a.lat, b.lat, 1e-12, 'latitude'); near(a.speed, b.speed, 1e-12, 'speed'); near(a.heading, b.heading, 0, 'heading');
}
const only = process.env.LOGGER_ONLY;
for (const [name, run] of Object.entries(cases)) if (!only || name.includes(only)) await Promise.resolve().then(run).then(() => held++, (e: Error) => { failed++; console.error(`logger: ${name}: ${e.message}`) });
console.log(`logger: ${held} cases held`);
process.exit(failed ? 1 : 0);
