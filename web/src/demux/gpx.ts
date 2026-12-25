// The points of a GPX file's tracks (SRV-41), by the schema's page (topografix.com/GPX/1/1): <trkpt lat lon> with <time> and <ele>. A speed is not in
// GPX 1.1; GPX 1.0 has <speed>, and watches and phones put one into <extensions>, by any prefix: both in m/s. A file may be one line of 100 MB, so
// it is taken in pieces and by its tags. Nothing is looked up, no entity is put in the place of another: what is not a point is passed over.

export interface GpxPoint { lat: string; lon: string; time: string; ele: string; speed: string; course: string }
type Word = 'time' | 'ele' | 'speed' | 'course'
const WORDS = new Set(['time', 'ele', 'speed', 'course']), MAX_TAG = 65_536, MAX_WORD = 64
const LAT = /\slat\s*=\s*["']([^"']{0,40})["']/i, LON = /\slon\s*=\s*["']([^"']{0,40})["']/i

export interface GpxReader { text(piece: string): void; /** Whether there was a <gpx> at all, and a track or a route in it. */ seen: { gpx: boolean; point: boolean; route: boolean } }
export function gpxReader(on: (p: GpxPoint) => void, tooLong: () => never): GpxReader {
  let rest = '', p: GpxPoint | null = null, word: Word | null = null, said = ''
  const seen = { gpx: false, point: false, route: false }
  const tag = (t: string): void => {
    const shut = t[0] === '/', name = /^\/?(?:[^\s:/>]{0,40}:)?([^\s/>]{0,40})/.exec(t)![1]!.toLowerCase(), empty = t.endsWith('/')
    if (word) { if (shut && name === word && p && !p[word]) p[word] = said.trim(); word = null; said = '' }
    if (name === 'gpx') seen.gpx = true
    else if (name === 'rtept' || name === 'wpt') seen.route = true
    else if (name === 'trkpt') {
      if (p) on(p)   // its end, or one that was never ended
      p = null
      if (shut) return
      seen.point = true
      p = { lat: LAT.exec(t)?.[1] ?? '', lon: LON.exec(t)?.[1] ?? '', time: '', ele: '', speed: '', course: '' }
      if (empty) { on(p); p = null }
    } else if (p && !shut && !empty && WORDS.has(name)) word = name as Word
  }
  return {
    seen,
    text(piece) {
      const s = rest + piece
      let i = 0
      for (;;) {
        const lt = s.indexOf('<', i)
        if (word && said.length < MAX_WORD) said += s.slice(i, Math.min(lt < 0 ? s.length : lt, i + MAX_WORD))
        if (lt < 0) { rest = ''; return }
        const end = s.startsWith('<!--', lt) ? '-->' : s.startsWith('<![CDATA[', lt) ? ']]>' : '>', gt = s.indexOf(end, lt)
        // Not all here yet; the two that end in more than one sign are told by their first nine.
        if (gt < 0 || (s[lt + 1] === '!' && s.length - lt < 9)) { rest = s.slice(lt); if (rest.length > MAX_TAG) tooLong(); return }
        if (end === '>') tag(s.slice(lt + 1, gt))
        i = gt + end.length
      }
    },
  }
}
