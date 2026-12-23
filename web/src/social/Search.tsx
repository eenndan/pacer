// Search (WEB-105): drivers and tracks by name, as it is typed; with nothing typed, everyone there is.

import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { lapTime, metres } from '../app/format'
import { api } from './api'
import type { SearchResults } from './contracts'
import { onGone, spared, standing } from './gone'
import { to } from './routes'
import { Avatar, Failed, Heading, TrackOutline, lineOf, plural } from './ui'

export default function Search(props: { q: string }) {
  const [text, setText] = useState(props.q)
  const [found, set] = useState<SearchResults | null>(null)
  const [error, say] = useState<string | null>(null), [turn, again] = useState(0)
  // The address follows the typing (one entry of the history, not one a letter), and Back the address.
  useEffect(() => { if (props.q !== text.trim()) setText(props.q) }, [props.q])
  useEffect(() => {
    let live = true
    say(null)
    standing(() => api.search(text)).then((r) => live && set(r), (e) => live && say(lineOf(e)))
    return () => void (live = false)
  }, [text, turn])
  useLayoutEffect(() => onGone((gone) => { set((was) => was && spared(was, gone)!); again((n) => n + 1) }), [])
  const type = (v: string) => {
    setText(v)
    location.replace(to.search(v.trim()))
  }
  return (
    <div class="soc-search">
      <header class="soc-head">
        <Heading title="Search" />
        <input type="search" aria-label="Search drivers and tracks" placeholder="A driver or a track" value={text} onInput={(e) => type(e.currentTarget.value)} />
      </header>
      {error ? <Failed line={error} /> : null}
      {found ? (
        <>
          <section class="soc-panel" aria-labelledby="soc-s-d" hidden={!found.drivers.length}>
            <h2 id="soc-s-d">{plural(found.drivers.length, 'driver')}</h2>
            <ul class="soc-people">
              {found.drivers.map(({ user, stats, followers, isMe }) => (
                <li key={user.id}><a class="soc-who" href={to.user(user.handle)}><Avatar user={user} />
                  <span><b>{user.name}</b> <span class="note">@{user.handle} · {plural(stats.laps, 'lap')}{isMe ? ' · you' : ` · ${plural(followers, 'follower')}`}</span></span></a></li>
              ))}
            </ul>
          </section>
          <section class="soc-panel" aria-labelledby="soc-s-t" hidden={!found.tracks.length}>
            <h2 id="soc-s-t">{plural(found.tracks.length, 'track')}</h2>
            <ul class="soc-people">
              {found.tracks.map(({ track, record, laps }) => (
                <li key={track.id}><a class="soc-who" href={to.track(track.id)}><TrackOutline track={track} class="soc-mini" />
                  <span><b>{track.name}</b> <span class="note">{[track.country, metres(track.lengthM), plural(laps, 'lap')].filter(Boolean).join(' · ')}{record ? ` · record ${lapTime(record.lapTimeS)}` : ''}</span></span></a></li>
              ))}
            </ul>
          </section>
          {found.drivers.length + found.tracks.length ? <p class="soc-sr" role="status">{plural(found.drivers.length, 'driver')}, {plural(found.tracks.length, 'track')}</p>
            : <p class="note soc-empty" role="status">Nobody and no track is called “{text.trim()}”.</p>}
        </>
      ) : error ? null : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
