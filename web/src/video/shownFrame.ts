// What a requestVideoFrameCallback says of the picture, put right (WEB-147, WEB-160). Shared by the analysis player and the
// lap videos.

/** Where the frame named `mediaTime` stands in its file, s; null: it is not on the screen yet, by this frame alone.
 *  With `loop`, Firefox's times run on past the file's end from the second time round. And 4 times in 929 frames of play it named
 *  a frame it had only decoded, 9 or 10 ahead of the picture (measured against numbered frames): the marker jumped 0.3 s, and
 *  a pass ended early. Such a one is 7 to 10 frames ahead of the video's own clock; one that is on the screen, 4.6 at most, as
 *  play starts after a seek, or 6 on a computer too busy to keep up. */
function named(v: Pick<HTMLVideoElement, 'duration' | 'loop' | 'currentTime' | 'paused' | 'seeking'>, mediaTime: number, frame: number): number | null {
  const d = v.duration
  // A tenth of a millisecond of grace: a first frame told a rounding short of the end is not the last one.
  const at = v.loop && mediaTime >= d ? Math.max(0, ((mediaTime + 1e-4) % d) - 1e-4) : mediaTime
  const ahead = (at - v.currentTime) / frame
  // Further ahead than that, a seek back has been asked for and this is still a frame of the old place.
  return v.paused || ahead < 6.5 || (v.seeking && ahead > 12) ? at : null
}

/** The same for one <video>, whose frames it is asked of one after the other. On a slow machine the picture is some frames behind the clock, and one named
 *  too early is then ahead of the clock by the rest alone: 5.4 frames where the picture was 3.6 late, and the marker jumped 0.3 s all the same (WEB-350). So
 *  one that has got ahead of the clock by more than SPRUNG frames since the last is passed over too; but a second one running is the picture itself. */
export function frameReader(): (v: Parameters<typeof named>[0] & Pick<HTMLVideoElement, 'addEventListener'>, mediaTime: number, frame: number) => number | null {
  let was: number | null = null, passed = false      // how far ahead of the clock the last one was, s
  let of: unknown = null
  return (v, mediaTime, frame) => {
    // What came before a pause is no frame before the next: no picture need be told of while it stands (SRV-94).
    if (of !== v) { of = v; v.addEventListener('pause', () => { was = null; passed = false }) }
    const at = named(v, mediaTime, frame)
    if (v.paused || v.seeking) { was = null; passed = false; return at }
    if (at === null) return null
    const ahead = at - v.currentTime
    // The first one since it plays has none before it: it is held against the clock itself. It was believed, and the marker jumped as one pressed play (SRV-94).
    if (!passed && ahead > SPRUNG * frame && ahead - (was ?? 0) > SPRUNG * frame) { passed = true; return null }
    was = ahead
    passed = false
    return at
  }
}
const SPRUNG = 2.5
