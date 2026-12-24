// What a requestVideoFrameCallback says of the picture, put right (WEB-147, WEB-160). Shared by the analysis player and the
// lap videos.

/** Where the frame named `mediaTime` stands in its file, s; null: it is not on the screen yet.
 *  With `loop`, Firefox's times run on past the file's end from the second time round. And 4 times in 929 frames of play it named
 *  a frame it had only decoded, 9 or 10 ahead of the picture (measured against numbered frames): the marker jumped 0.3 s, and
 *  a pass ended early. Such a one is 7 to 10 frames ahead of the video's own clock; one that is on the screen, 4.6 at most, as
 *  play starts after a seek, or 6 on a computer too busy to keep up. */
export function frameAt(v: Pick<HTMLVideoElement, 'duration' | 'loop' | 'currentTime' | 'paused' | 'seeking'>, mediaTime: number, frame: number): number | null {
  const d = v.duration
  // A tenth of a millisecond of grace: a first frame told a rounding short of the end is not the last one.
  const at = v.loop && mediaTime >= d ? Math.max(0, ((mediaTime + 1e-4) % d) - 1e-4) : mediaTime
  const ahead = (at - v.currentTime) / frame
  // Further ahead than that, a seek back has been asked for and this is still a frame of the old place.
  return v.paused || ahead < 6.5 || (v.seeking && ahead > 12) ? at : null
}
