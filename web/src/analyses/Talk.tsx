// What is said under a comparison (WEB-222), at a place of it or about all of it.
import { useState } from 'preact/hooks'
import { ANALYSES, analysisComments, commentAnalysis, unsayAnalysis, type AnalysisComment } from '../community/api/analyses'
import { useLive } from '../community/use'
import type { CompareAnswer } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Chip } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { Dots } from '../social/Dots'
import { going, useDraft } from '../social/draft'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { day, failed, plural } from '../social/ui'
import { ago, noteAt, placeName, spanOf } from './model'

export function Talk(props: { id: string; cmp: CompareAnswer; /** Whom it doesn't reach: they came in a lap file. */ alone?: string; place: () => number; onGo: (f: number) => void }) {
  const { cmp } = props, got = useLive(() => analysisComments(props.id), [props.id], ANALYSES), all: AnalysisComment[] = got.data ?? []
  const [text, setText, sent] = useDraft(`analysis ${props.id}`), [key] = useState(() => requestKey(`analysis ${props.id}`)), [at, setAt] = useState<number | null>(null), [busy, setBusy] = useState(false), [error, say] = useState<string | null>(null)
  // Where the films stand is offered as it is, to the metre, and nothing is chosen by itself: "C1" was on, though nobody had pressed it (three of three).
  const [stand, ask] = useState<number | null>(null), here = stand === null ? '' : placeName(cmp, { atM: stand + 0.1 }), corners = cmp.corners.map((c) => ({ name: `C${c.n}`, atM: noteAt(cmp, c.apex).atM })), places = stand === null ? [] : [...(corners.some((c) => c.name === here) ? [] : [{ name: here, atM: stand }]), ...corners.map((c) => (c.name === here ? { ...c, atM: stand } : c))]
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try { await going(`analysis ${props.id}`, commentAnalysis(props.id, text, at ?? undefined, key.of([props.id, text, at]))); key.forget(); sent(text); setAt(null); ask(null) } catch (err) { say(failed(err)) }
    setBusy(false)
  }
  const unsay = async (id: string) => { say(null); try { await unsayAnalysis(id); toast('Taken back') } catch (err) { say(failed(err)) } }
  return (
    <section class="an-talk" aria-labelledby="an-talk">
      <h2 class="k-head" id="an-talk">{all.length ? plural(all.length, 'comment') : 'Comments'}</h2>
      {all.length ? <ul>{all.map((c) => (
        <li key={c.id}>
          <Avatar user={c.author} size={36} />
          <div><p class="an-by"><a href={to.user(c.author.handle)}>{c.author.name}</a><span class="k-meta" title={day(c.at)}>{ago(c.at)}</span></p>
            <p class="k-body">{c.text}</p>
            {c.atM === undefined ? null : <Chip icon="play" onClick={() => props.onGo(spanOf(cmp, { atM: c.atM! })[0])}>{placeName(cmp, { atM: c.atM })}</Chip>}</div>
          {c.mine ? <button type="button" class="k-icon-btn" aria-label="Take this back" title="Take this back" onClick={() => void unsay(c.id)}><Icon name="trash" size={18} /></button> : <Dots user={c.author} thing={{ kind: 'analysis-comment', id: c.id }} />}
        </li>
      ))}</ul> : got.data ? <p class="k-meta">Nobody has said anything yet.</p> : null}
      {/* Only under the comments: they came, moved the row down, and a press that was under way was lost (SRV-104). */}
      {got.data || got.error ? <>
      <form onSubmit={send}>
        <input type="text" value={text} maxLength={500} aria-label="Your comment" placeholder="What do you see?" onInput={(e) => setText(e.currentTarget.value)} />
        <button type="submit" class="k-icon-btn" aria-label="Send" disabled={busy || !text.trim()}><Icon name="paper-plane-tilt" fill={!!text.trim()} /></button>
      </form>
      {props.alone ? <p class="k-meta">Kept here. {props.alone} won't see it.</p> : null}
      {/* Where the films stand, and any corner instead: "At this place" became C1 with no way to C3, but by way of the films (dear for two of two, SRV-104.28). */}
      {stand === null ? <div class="k-chips"><Chip icon="map-pin" onClick={() => ask(noteAt(cmp, props.place()).atM)}>At a place</Chip></div>
        : <div class="k-chips an-where" role="group" aria-label="At which place">{places.map((p) => <Chip key={p.name} on={p.atM === at} {...(p.name === here ? { icon: 'map-pin' as const, label: `${p.name}, where the films stand` } : {})} onClick={() => setAt(p.atM === at ? null : p.atM)}>{p.name}</Chip>)}</div>}
      </> : null}
      {error ? <p class="an-refused" role="alert">{error}</p> : null}
    </section>
  )
}
