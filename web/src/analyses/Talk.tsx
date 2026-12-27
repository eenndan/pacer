// What is said under a comparison (WEB-222), at a place of it or about all of it.
import { useRef, useState } from 'preact/hooks'
import { ANALYSES, analysisComments, commentAnalysis, type AnalysisComment } from '../community/api/analyses'
import { useLive } from '../community/use'
import type { CompareAnswer } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Chip } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Dots } from '../social/Dots'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { day, failed, plural } from '../social/ui'
import { ago, noteAt, placeName, spanOf } from './model'

export function Talk(props: { id: string; /** Begun elsewhere (Short.tsx). */ text?: string; cmp: CompareAnswer; /** Whom it doesn't reach: they came in a lap file. */ alone?: string; place: () => number; onGo: (f: number) => void }) {
  const { cmp } = props, got = useLive(() => analysisComments(props.id), [props.id], ANALYSES), all: AnalysisComment[] = got.data ?? []
  const [text, setText] = useState(props.text ?? ''), key = useRef(requestKey()).current, [at, setAt] = useState<number | null>(null), [busy, setBusy] = useState(false), [error, say] = useState<string | null>(null)
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try { await commentAnalysis(props.id, text, at ?? undefined, key.of([props.id, text, at])); key.forget(); setText(''); setAt(null) } catch (err) { say(failed(err)) }
    setBusy(false)
  }
  return (
    <section class="an-talk" aria-labelledby="an-talk">
      <h2 class="k-head" id="an-talk">{all.length ? plural(all.length, 'comment') : 'Comments'}</h2>
      {all.length ? <ul>{all.map((c) => (
        <li key={c.id}>
          <Avatar user={c.author} size={36} />
          <div><p class="an-by"><a href={to.user(c.author.handle)}>{c.author.name}</a><span class="k-meta" title={day(c.at)}>{ago(c.at)}</span></p>
            <p class="k-body">{c.text}</p>
            {c.atM === undefined ? null : <Chip icon="play" onClick={() => props.onGo(spanOf(cmp, { atM: c.atM! })[0])}>{placeName(cmp, { atM: c.atM })}</Chip>}</div>
          {c.mine ? null : <Dots user={c.author} thing={{ kind: 'analysis-comment', id: c.id }} />}
        </li>
      ))}</ul> : got.data ? <p class="k-meta">Nobody has said anything yet.</p> : null}
      <form onSubmit={send}>
        <input type="text" value={text} maxLength={500} aria-label="Your comment" placeholder="What do you see?" onInput={(e) => setText(e.currentTarget.value)} />
        <button type="submit" class="k-icon-btn" aria-label="Send" disabled={busy || !text.trim()}><Icon name="paper-plane-tilt" fill={!!text.trim()} /></button>
      </form>
      {props.alone ? <p class="k-meta">Kept here. {props.alone} won't see it.</p> : null}
      <div class="k-chips">{at === null ? <Chip icon="map-pin" onClick={() => setAt(noteAt(cmp, props.place()).atM)}>At this place</Chip> : <Chip icon="map-pin" on onClick={() => setAt(null)}>{placeName(cmp, { atM: at + 0.1 })}</Chip>}</div>
      {error ? <p class="an-refused" role="alert">{error}</p> : null}
    </section>
  )
}
