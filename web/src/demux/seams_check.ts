// SRV-103: `npm run check -- seams`: whether files that a name joins are of one camera, on ends written down here and on the committed recording, whole and beside another kart's.
import { readFileSync } from 'node:fs'
import type { ChapterFile } from '../contracts'
import { takeApart } from './apart'
import { groupRecordings, readRecording, parseGoProName } from './index'
import { otherKart } from './otherKart'
import { dealt, endsOf, follows, isMixed, type Ends } from './seams'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string) => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`seams: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }

// A chapter of 600 s: from `from` s by the clock, its first and last place in metres to the north.
const ch = (from: number, first: number, last: number, durS = 600): Ends => ({ durS, head: { ms: 1e12 + (from + 0.3) * 1000, lat: 47 + first / 111_200, lon: -32, v: 20, s: 0.3 }, tail: { ms: 1e12 + (from + durS - 0.3) * 1000, lat: 47 + last / 111_200, lon: -32, v: 20, s: 0.3 } })
const on = (a: Ends, b: Ends, step = 1): boolean | null => { const f = follows(a, b, step); return f === null ? null : f < Infinity }
is(on(ch(0, 0, 100), ch(600, 112, 300)), true, 'the next file of a camera')
const dark = (e: Ends): Ends => ({ ...e, tail: { ...e.tail!, ms: e.tail!.ms - 20_000, s: 20.3 } })
is(on(dark(ch(0, 0, 100)), ch(618, 900, 300)), true, 'the sky lost for 20 s at the end, and the clock set right by the leap seconds')
is(on(ch(0, 0, 100), ch(612, 112, 300)), false, 'one that was started 12 s later and is near')
is(on(ch(0, 0, 100), ch(640, 112, 300)), false, 'a camera that was started 40 s later')
is(on(ch(0, 0, 100), ch(604, 250, 300)), false, 'one started 4 s later, 150 m on')
is(on({ ...ch(0, 0, 100), tail: null }, ch(900, 900, 0)), null, 'no sky at the end: nothing is said')
is(on(ch(0, 0, 100), ch(1200, 900, 0), 2), true, 'a file between them is missing')
is(on(ch(0, 0, 100), ch(900, 900, 0), 2), false, 'none that long can be')
is(on(ch(0, 0, 100), ch(86_400, 900, 0), 2), false, 'another day')
const names = (all: [string, number, Ends | null][]): string[] => dealt(all.map(([id, n, ends]) => ({ id, n, ends }))).map((g) => g.map((x) => x.id).join())
is(names([['a1', 1, ch(0, 0, 100)], ['b1', 1, ch(50, 0, 220)], ['a2', 2, ch(600, 112, 0)], ['b2', 2, ch(650, 232, 0)]]), ['a1,a2', 'b1,b2'], 'two karts, two files each')
is(names([['a1', 1, ch(0, 0, 100)], ['b1', 1, ch(3, 0, 130)], ['b2', 2, ch(603, 142, 0)], ['a2', 2, ch(600, 112, 0)]]), ['a1,a2', 'b1,b2'], 'started 3 s and 30 m from each other: to the nearer')
is(names([['a1', 1, ch(0, 0, 100)], ['a2', 2, null], ['a3', 3, ch(1200, 0, 0)]]), ['a1,a2,a3'], 'one that cannot be read stays where its name puts it')

const read = (n: string): File => new File([readFileSync(new URL(`fixtures/${n}`, import.meta.url))], n, { lastModified: 1000 })
const files = (all: File[]): ChapterFile[] => all.map((file) => ({ file, name: file.name })), A = [read('GX019001.MP4'), read('GX029001.MP4')]
const B = await Promise.all(A.map(async (f) => new File([otherKart(new Uint8Array(await f.arrayBuffer()), 70, 0.002)], f.name, { lastModified: 5000 })))
const mixed = async (all: File[]): Promise<boolean> => { const raw = await readRecording(groupRecordings(files(all))[0]!); return isMixed(raw, raw.chapterNames!.map((n) => parseGoProName(n)!.chapter)) }
is([await mixed(A), await mixed(B), await mixed([A[0]!, B[1]!]), await mixed([B[0]!, A[1]!])], [false, false, true, true], 'the recording itself is one, and with the other kart\'s file it is not')
const whose = (f: ChapterFile): string => ('ab')[+B.includes(f.file as File)]! + parseGoProName(f.name)!.chapter
const apart = async (kept: File[], twins: File[]): Promise<string[]> => (await takeApart({ key: 'GX9001', chapters: files(kept) }, files(twins), new Map())).map((r) => r.chapters.map(whose).join())
is(await apart(A, B), ['b1,b2', 'a1,a2'], 'four files by two names')
is(await apart([A[0]!, B[1]!], [B[0]!, A[1]!]), ['b1,b2', 'a1,a2'], 'the larger of each name was not of one kart')
is(await apart([A[0]!, B[1]!], []), ['b2', 'a1'], 'one of each')
is(await apart(A, [read('GX019001.MP4')]), ['a1,a2'], 'a second copy')
is(await apart(A, [new File([await A[1]!.slice(0, A[1]!.size >> 1).arrayBuffer()], 'GX029001.MP4', { lastModified: 1 })]), ['a1,a2', 'a2'], 'half a copy, or half of another\'s: by itself, to be named')
// An older camera: no lock of each fix, but of each second, and until then neither its clock nor its place is one.
const five = await readRecording(groupRecordings(files(A))[0]!), end = five.chapterMediaStartS[1]!
five.fix.fill(255)
for (let i = 0; i < five.mediaT.length; i++) if (five.mediaT[i]! >= end - 20 && five.mediaT[i]! < end) { five.lat[i]! += 0.003; five.gpsMs[i]! -= 7_200_000 }
is([isMixed(five, [1, 2]), isMixed({ ...five, unlocked: [[end - 20, end]] }, [1, 2])], [true, false], 'the sky lost at the seam, by a camera that says so by the second')
is(endsOf(await readRecording({ key: '', chapters: files([A[0]!]) }), 0).tail !== null, true, 'the committed file knows where it ends')
console.log(failed ? `seams: ${failed} of ${held} failed` : `seams: ${held} hold`)
process.exit(failed ? 1 : 0)
