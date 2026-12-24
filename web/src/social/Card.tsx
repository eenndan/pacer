// A lap's card on Home (WEB-98, WEB-114): the lap itself in its picture, by speed on the map or by its own video, its
// time and what the class record is quicker by. Every card is the same height at a given width (feed.css).

import { useEffect, useRef, useState } from 'preact/hooks'
import './feed.css'
import { U, kmh, lapTime } from '../app/format'
import type { LapPost } from './contracts'
import { drawDay, drawSpark } from './draw'
import { playOnOpen } from './kept'
import { to } from './routes'
import { countLaps } from './sessionLaps'
import { Byline, Canvas, LapMap, LikeButton, PLAY, SaveButton, Tags, Words, Poster, plural, preparing, useMedia } from './ui'
import { usePoster } from '../world/WorldPoster'

/** The lap's video, muted, over its picture from its first frame on. Its file is in this browser: nothing is fetched. */
function Preview(props: { url: string; onLive: () => void; onFail: () => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current!
    v.muted = v.defaultMuted = true
    v.src = props.url
    v.play().catch(() => {})
    // The decoder is given back; a moment later, for a drop on Home takes the page down before it is acknowledged.
    return () => { v.pause(); setTimeout(() => { v.removeAttribute('src'); v.load() }, 100) }
  }, [props.url])
  return <video ref={ref} playsInline loop disablePictureInPicture disableRemotePlayback tabIndex={-1} aria-hidden="true"
    onPlaying={(e) => { e.currentTarget.classList.add('live'); props.onLive() }} onError={(e) => { if (e.currentTarget.getAttribute('src')) props.onFail() }} />
}

/** What the card's video does: plays; may not, by the reader's own choice; or neither (null). */
export type Previewing = 'on' | 'off' | null

function Picture(props: { post: LapPost; preview: Previewing; onPreview: (on: boolean) => void; onFail: () => void }) {
  const { post, preview } = props, { session } = post
  const { media, fraction } = useMedia(post)
  const [live, setLive] = useState(false), still = usePoster(media?.posterUrl ? null : post, '16:9')
  const on = preview === 'on', ready = media?.state === 'ready' && !session
  useEffect(() => { if (!on) setLive(false) }, [on])
  const what = `the ${session ? 'session' : 'lap'}: ${lapTime(post.lapTimeS)} at ${post.track.name}`
  return (
    <div class="soc-media">
      <a class={media?.posterUrl || still ? 'soc-thumb film' : 'soc-thumb'} href={session ? to.session(post.id) : to.lap(post.id)} aria-label={`${ready && media.posterUrl ? 'Play' : 'Open'} ${what}`}
        onClick={() => { if (ready && media.posterUrl) playOnOpen(post.id) }}>
        {media?.posterUrl ? <Poster url={media.posterUrl} lazy /> : still ? <Poster url={still} /> : <LapMap trace={post.trace} class="soc-map" />}
        {on && media?.video ? <Preview url={media.video.url} onLive={() => setLive(true)} onFail={props.onFail} /> : null}
        {media?.posterUrl || still || live ? <LapMap trace={post.trace} class="soc-inset" width={2} /> : null}
        {media?.state === 'preparing' ? <span class="soc-badge">{preparing(fraction)}</span>
          // A sample's is drawn by this browser the first time its lap is opened (WEB-143): until then the picture is the map.
          : ready && !media.video ? <span class="soc-badge">Video: open to make it</span>
          : ready && media.posterUrl && !live ? <svg class="soc-play" viewBox="0 0 24 24" aria-hidden="true"><path d={PLAY} /></svg> : null}
      </a>
      <a class="soc-watch" href={to.watch(post.id)} aria-label={`Watch from this lap: ${lapTime(post.lapTimeS)} by ${post.author.name}`} title="Watch laps from this one"><span>Watch</span></a>
      {preview ? (
        <button type="button" class="soc-quiet" aria-label={on ? 'Stop video previews' : 'Play video previews'} title={on ? 'Stop video previews' : 'Play video previews'} onClick={() => props.onPreview(!on)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={on ? 'M7 5h4v14H7zM13 5h4v14h-4z' : PLAY} /></svg>
        </button>
      ) : null}
    </div>
  )
}

/** A session's lap times, each a dot, the best in the accent (WEB-109). */
function Day(props: { session: NonNullable<LapPost['session']> }) {
  const { laps, bestN } = props.session, { medianS } = countLaps(props.session)
  return (
    <>
      <Canvas class="soc-spark" deps={[props.session]} of={props.session} draw={(c, s) => drawDay(c, s, props.session)} label={`The times of ${laps.length} laps, the best in lap ${bestN}`} />
      <span class="note tnum">Best in lap {bestN} · typical {lapTime(medianS)}</span>
    </>
  )
}

/** A lap in the feed, or a session: its best lap, and the day around it. `i` of `n`: its place, n −1 while more follow. */
export function LapCard(props: { post: LapPost; i: number; n: number; preview: Previewing; onPreview: (on: boolean) => void; onFail: () => void }) {
  const { post } = props, { session, toRecordS: off } = post, href = session ? to.session(post.id) : to.lap(post.id)
  return (
    <article class="soc-card" tabIndex={-1} aria-posinset={props.i + 1} aria-setsize={props.n}
      aria-label={`${post.author.name}, ${session ? `a session of ${session.laps.length} laps, ` : ''}${lapTime(post.lapTimeS)} at ${post.track.name}`}>
      <Byline post={post} />
      <div class="soc-card-main">
        <Picture post={post} preview={props.preview} onPreview={props.onPreview} onFail={props.onFail} />
        <div class="soc-card-facts">
          <p class="soc-card-time"><a class="soc-time tnum" href={href}>{lapTime(post.lapTimeS)}</a>
            {off ? <span class="soc-gap slower tnum" title="Behind the record of its class there">+{off.toFixed(3)} <span class="note">to the record</span></span> : null}</p>
          <a class="soc-track" href={to.track(post.track.id)}>{post.track.name}</a>
          <Tags post={post} />
          {session ? <Day session={session} /> : (
            <>
              <Canvas class="soc-spark" deps={[post.trace]} of={post.trace} draw={(c, s) => drawSpark(c, s, post.trace)}
                label={`Speed over the lap, ${kmh(post.trace.minSpeed)} to ${kmh(post.trace.maxSpeed)} ${U.speed}`} />
              <span class="note tnum">{kmh(post.trace.minSpeed)}–{kmh(post.trace.maxSpeed)} {U.speed}</span>
            </>
          )}
          {post.caption ? <p class="soc-caption"><Words text={post.caption} mentions={post.mentions} /></p> : null}
        </div>
      </div>
      <div class="soc-acts">
        <LikeButton post={post} />
        <a class="soc-act" href={href}>{plural(post.commentCount, 'comment')}</a>
        <SaveButton post={post} small />
      </div>
    </article>
  )
}

/** The card before its lap is there: the same boxes, so the same height. */
export const CardSkeleton = () => (
  <div class="soc-skel card" aria-hidden="true">
    <i class="soc-by" />
    <div class="soc-card-main"><i class="soc-media" /><div class="soc-card-facts"><i /><i /><i /></div></div>
    <i class="soc-acts" />
  </div>
)
