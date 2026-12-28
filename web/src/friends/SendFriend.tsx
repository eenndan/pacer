// "Send to a friend" (WEB-229, after WEB-115's lap file): one file with my lap, whatever stands beside it, a note, and an analysis if there is one.
// What is in it and what is not is on the sheet before anything is made; its size is the real one, of the file as it stands. The app sends
// nothing: the system's own share sheet, or a file to be sent any way one likes.
import { isLevel, lapLevel, ownLevel } from '../compare/level'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { asNamed } from '../community/asMe'
import { analyses, analysis } from '../community/api/analyses'
import type { Analysis, Attach } from '../community/types'
import type { Slot } from '../compare/store'
import { slotOf, sourceOf } from '../compare/storeLaps'
import { keep } from '../export/saveTo'
import { Avatar } from '../kit/Avatar'
import { Icon, type IconName } from '../kit/Icon'
import { Chip } from '../kit/controls'
import { DeltaPill, LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { openSheet } from '../kit/Sheet'
import { TrackArt } from '../kit/TrackArt'
import { api } from '../social/api'
import { CONDITIONS, VEHICLE_CLASSES, type Conditions, type LapPost, type SharedLap, type User, VISIBILITIES, type VehicleClass, type Visibility } from '../social/contracts'
import { MANIFEST_MAX, fileName, heard, idOf, writeLapFile } from '../social/lapFile'
import { sourcesOf } from '../social/mine'
import { WHO, lineOf, plural, preparing, useMedia } from '../social/ui'
import { keepLap, postOf } from './keepLap'
import { NOTE_MAX, OTHERS_MAX, type Letter } from './letter'
import { letterOf, noteAnswered } from './letters'
import { type MyLap, moreLaps, plain } from './more'
import { type Reader, withOwn } from '../community/reader'
import { and, friendsIn, mayGo } from './names'
import type { Exchange } from './exchange'
import { insideOf, staysOf } from './inside'
import { type KeptTalk, about, keepSent, lapsFor, newTurn, noteSent, othersIn, pack, saidAway, saidHere, talks as allTalks, talksOver, within } from './talks'
import { clockOf, type Talk } from '../talk/clock'
import { soundOf } from '../talk/keep'
import { shareWords } from './shareWords'
import './sendFriend.css'
import './friendTalk.css'

/** What is said over the two laps: an analysis, or a talk that is in no post (WEB-287), whose sound comes with it. */
type Told = Pick<Analysis, 'title' | 'text' | 'notes' | 'talk'> & { id?: string; a: { id: string }; b: { id: string }; bytes?: Blob }
export interface ToSend {
  /** Mine: its video can go too. A friend's, where none is mine: a coach sends the laps back to their drivers (WEB-287). */
  post: LapPost
  vs?: LapPost | null
  analysis?: Told | null
  /** Names of those it is for; none: whoever's laps these are. */
  to?: readonly string[]
  /** What the note begins as. */
  note?: string
  /** The friend's lap this one answers. */
  reply?: LapPost | null
  /** The talk it goes on with; none: the last one about these laps. */
  talk?: KeptTalk
}
const DAY_MS = 864e5, TYPE = 'application/x-pacerlap'
const mb = (n: number): string => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`)
/** The day the recording's own clock says, where it has one. */
async function dayOf(id: string): Promise<string | null> {
  const token = (await sourcesOf([id])).get(id), { kept, pbOf } = await import('../social/libraryWork'), k = token && (await kept()).find((x) => x.token === token)
  return k ? pbOf(k.rec).date : null
}

function Switch(props: { icon: IconName; title: string; line?: string; on: boolean; off?: boolean; set: (v: boolean) => void }) {
  return <button type="button" class="save-row" role="switch" aria-checked={props.on} disabled={props.off} onClick={() => props.set(!props.on)}><Icon name={props.icon} size={22} /><span><b>{props.title}</b>{props.line ? <span class="k-meta">{props.line}</span> : null}</span><i /></button>
}

/** Whom it is for, by name. */
const forWhom = ({ to, reply, post, vs }: ToSend): readonly string[] => to ?? (reply ? [reply.author.name] : friendsIn(vs ? [post, vs] : [post]).map((u) => u.name))
/** Of these laps, those that all of them have already (WEB-308): in what they said themselves, or in a file the reader says went. */
async function had(names: readonly string[], laps: readonly string[]): Promise<string[]> {
  const all = names.length ? (await allTalks()).filter((k) => names.every((n) => k.people.some((p) => p.name === n))).flatMap((k) => k.turns.filter((t) => !t.mine || t.out === 'sent').flatMap(about)) : []
  return laps.filter((id) => all.includes(id))
}

function Send(props: ToSend & { me: User; /** They have these laps. */ had: readonly string[]; r: Reader; talks: readonly KeptTalk[]; close: () => void; onDone: () => void }) {
  const { post, vs, reply, me, close } = props, coach = !post.mine, whom = and(forWhom(props)), it = whom || 'your friend', { media, fraction } = useMedia(post), film = media?.state === 'ready'
  // A friend's lap goes back to that friend; to anybody else only where the user says so (WEB-235).
  // What was said before goes on to those who are in it already; to anybody else only after it was looked at (WEB-287).
  const { r, talks } = props, names = forWhom(props), same = talks.length === 1 && within(r, talks[0]!, names)
  const before = talks.flatMap((k) => k.turns.map((t) => ({ t, who: k.people[t.by]! }))).filter(({ t }, i, a) => a.findIndex((y) => y.t.id === t.id) === i)
  const [along, setAlong] = useState(same), [less, setLess] = useState(0)
  const x = props.analysis, notes = !!x && mayGo(vs), other = mayGo(vs) && vs!.id !== reply?.id, back = same || coach || !!vs?.mine || (!!reply && vs?.author.id === reply.author.id)
  const [note, write] = useState(props.note ?? ''), [video, setVideo] = useState(!props.had.includes(post.id)), [both, setBoth] = useState(coach || !!vs?.mine || (notes && back)), [said, setSaid] = useState(notes && back), [dated, setDated] = useState(false), [weight, setWeight] = useState(false), beside_ = (both && other) || said
  const { media: its, fraction: part2 } = useMedia(vs ?? post), film2 = !!vs?.mine && its?.state === 'ready', [video2, setVideo2] = useState(!!vs && !props.had.includes(vs.id))
  // A voice is somebody's own: it goes along only while its switch is on.
  const [spoken, setSpoken] = useState(true), [voice, setVoice] = useState<Blob | null>(null), talks_ = !!x?.talk && (!x.talk.sound || !!voice)
  useEffect(() => { if (x?.bytes) setVoice(x.bytes); else if (x?.talk?.sound && x.id) void soundOf(x.id).then(setVoice, console.error) }, [])
  const [day, setDay] = useState<string | null>(null), [file, setFile] = useState<File | null>(null), [says, tell] = useState<{ inside: string[]; stays: string[] } | null>(null), [error, say] = useState<string | null>(null), [saved, setSaved] = useState<string | null>(null), [busy, hold] = useState(false)
  const ids_ = useMemo(() => ({ turn: newTurn(), fresh: newTurn().replace('t-', 'x-') }), []), sent = useRef<{ x: Exchange; a: Parameters<typeof keepSent>[3]; sound?: Blob } | null>(null)
  const ref = useRef(''), turn = useRef(0), name = useMemo(() => fileName(post, `${lapTime(post.lapTimeS)} ${me.name}`), [])
  useEffect(() => { if (!coach) void dayOf(post.id).then(setDay, () => {}) }, [])
  // More of my laps (WEB-284): with several a friend sees what I always do.
  const [laps, setLaps] = useState<MyLap[]>([]), [picked, pick] = useState<readonly MyLap[]>([]), theirs = along ? lapsFor(r, before.map((b) => b.t), [post.id, ...(beside_ ? [vs!.id] : [])], OTHERS_MAX - (beside_ ? 1 : 0)) : [], room = OTHERS_MAX - (beside_ ? 1 : 0) - theirs.length, more = picked.slice(0, room)
  // A weight is personal (WEB-283): in the file only while its switch is on, and nobody else's ever.
  const kgs = [...[post, ...(beside_ && vs ? [vs] : [])].filter((p) => p.mine).map((p) => p.setup?.weightKg), ...more.map((l) => l.setup?.weightKg)].filter((x) => x !== undefined)
  useEffect(() => { if (!coach) void moreLaps(post, vs?.mine ? [vs] : []).then(setLaps, console.warn) }, [])
  // The file as it stands, so that its size is true and a share opens at the press. Before the page is painted: no press is of the file before.
  useLayoutEffect(() => {
    const now = ++turn.current, person = { handle: me.handle, name: me.name, avatarSeed: me.avatarSeed }
    setFile(null)
    const t = setTimeout(() => void (async () => {
      try {
        const sharedAt = Math.floor(Date.now() / DAY_MS) * DAY_MS, { lap: { clip, ...bare }, ...got }: Awaited<ReturnType<typeof api.exportPost>> = coach ? { lap: await plain(post, sharedAt, false) } : await api.exportPost(post.id, weight), lap: SharedLap = { ...bare, sharedAt, visibility: 'private' }   // who may see it here is nobody else's to know
        const beside = (both && other) || said ? [await plain(vs!, sharedAt, weight)] : [], itsFilm = beside.length && film2 && video2 ? await api.exportPost(vs!.id) : null, answers = reply || coach ? (await letterOf((reply ?? post).id))?.ref : undefined
        const carried = await Promise.all(theirs.map((p) => plain(p, sharedAt, false))), ids = [post.id, ...(beside.length ? [vs!.id] : []), ...theirs.map((p) => p.id)], at = (id: string) => { const i = ids.indexOf(id); return i < 0 ? undefined : String(i) }
        const letter: Letter = { note: note.trim(), ...(dated && day ? { drivenOn: day } : {}), ...(answers ? { answers } : {}), ...(coach ? { from: person } : {}), others: [...beside, ...carried, ...(await Promise.all(more.map((l) => l.make(sharedAt, weight))))], ...(itsFilm?.clip && itsFilm.lap.clip ? { clip: itsFilm.lap.clip } : {}),
          ...(said && x ? { analysis: saidAway({ ...x, talk: talks_ && spoken ? x.talk : undefined, a: x.a.id, b: x.b.id }, at) } : {}) }
        const talk: Talk | undefined = letter.analysis?.talk
        const packed = await pack(along ? talks : [], person, along && same ? othersIn(talks[0]!, me) : friendsIn([post, ...(vs ? [vs] : [])]).filter((u) => names.includes(u.name) || (beside.length && u.id === vs!.author.id) || (coach && u.id === post.author.id)).map((u) => ({   // nobody whom it is not for, and whose lap is not in it (WEB-298)
           handle: u.id.split(':')[1] ?? u.handle, name: u.name, avatarSeed: u.avatarSeed })), ids_.turn, ids_.fresh, at, MANIFEST_MAX - 8192 - new TextEncoder().encode(JSON.stringify([lap, letter])).length)
        letter.exchange = packed.exchange
        const sound = talk?.sound && voice ? { sound: voice } : {}
        const other_ = letter.clip ? { other: { clip: itsFilm!.clip, poster: itsFilm!.poster } } : {}
        const what: Parameters<typeof writeLapFile>[0] = { ...(video && clip && got.clip ? { lap: { ...lap, clip }, ...got } : { lap }), letter, ...other_, ...sound, voices: packed.voices }, blob = await writeLapFile(what)
        // Said of what was packed, and of nothing else (WEB-308).
        const films = [{ p: post, went: !!what.clip }, ...(beside.length ? [{ p: vs!, went: !!what.other?.clip }] : []), ...theirs.map((p) => ({ p, went: false }))].filter(({ p }) => /^(ready|preparing)$/.test(p.media?.state ?? '')).map(({ p, went }) => ({ mine: !!p.mine, went }))
        const inside = await insideOf(what, me, heard), stays = staysOf(what, { films, weight: kgs.length > 0, day: !!day })
        ref.current = await idOf(lap)
        if (now !== turn.current) return
        const kept = letter.analysis && saidHere(letter.analysis, [post, ...(beside.length ? [vs!] : []), ...theirs])
        sent.current = { x: packed.exchange, a: { id: ids_.turn, at: sharedAt, note: letter.note, ...(coach ? {} : { lap: post.id }), ...(kept ? { analysis: kept } : {}) }, ...(sound.sound ? { sound: sound.sound } : {}) }
        setLess(packed.less)
        tell({ inside, stays })
        setFile(new File([blob], name, { type: TYPE }))
        say(null)
      } catch (e) { if (now === turn.current) { tell(null); say(lineOf(e)) } }
    })(), note ? 350 : 0)
    return () => clearTimeout(t)
  }, [note, video, video2, weight, both, said, spoken, voice, dated, day, film, film2, more.map((l) => l.ms).join(), along])
  const can = useMemo(() => { try { return !!file && !!navigator.canShare?.({ files: [file] }) } catch { return false } }, [file])
  // Painted before the press: a share has to begin with it. Of one's own lap alone, as every picture is.
  const [picture, paint] = useState<File | null>(null), said_ = said || !!note.trim()
  useEffect(() => { if (can && !coach) void import('../cards/Picture').then((m) => m.storyOf(post)).then((b) => paint(new File([b], 'pacer-lap.png', { type: 'image/png' })), console.error) }, [can])
  const out = async (how: () => Promise<string | null>) => {
    if (!file || busy) return
    hold(true)
    say(null)
    try { const f = file, done = await how(), went = done === null ? 'shared' as const : 'saved' as const; await noteSent(ref.current, post.id); if (reply && !coach) await noteAnswered(reply.id, post.lapTimeS, went).catch(console.error); const s = sent.current; if (s) await keepSent(s.x, along ? talks : [], { handle: me.handle, name: me.name, avatarSeed: me.avatarSeed }, { ...s.a, out: went }, s.sound).catch(console.error); props.onDone(); setSaved(done ? `${done}, ${mb(f.size)}` : '') } catch (e) {
      if ((e as Error).name !== 'AbortError') say(e instanceof DOMException ? `The file couldn't be saved: ${e.message}` : lineOf(e))
    }
    hold(false)
  }
  // First of all, while the click still counts as one; 'documents', never where the footage is.
  const save = () => out(async () => { const f = file!, to = await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'documents', types: [{ description: 'Pacer lap', accept: { [TYPE]: ['.pacerlap'] } }] }); await keep(f, name, to ?? null); return to?.name ?? name })
  const words = () => shareWords({ by: me.name, lapTimeS: post.lapTimeS, is: coach ? 'laps' : reply ? 'answer' : 'lap', notes: said_ }, location)
  const share = () => out(async () => {
    const said = { title: name, text: words() }, takes = (d: ShareData) => { try { return navigator.canShare(d) } catch { return false } }
    // The most the system takes: with a picture, with words, or the file alone.
    await navigator.share([...(picture ? [{ ...said, files: [file!, picture] }] : []), { ...said, files: [file!] }].find(takes) ?? { files: [file!] })
    return null
  })
  if (saved !== null) return (
    <div class="save">
      <span class="save-ok"><Icon name="check" size={32} /></span>
      <div role="status"><h3 class="save-h save-name">{saved ? `File saved. Send it to ${it} yourself` : 'Handed to the app you chose'}</h3></div>
      {saved ? <p class="save-name"><b>{saved}</b></p> : null}
      <p>{saved ? 'By mail or any messenger. In Pacer it is opened with Create, then Open a lap file (on a phone: Add video).' : `Once it is sent there, ${it} can open it in Pacer.`}</p>
      {saved ? <button type="button" class="k-btn big wide" onClick={() => void navigator.clipboard.writeText(words()).then(() => toast('Copied. Paste it beside the file.'), (e) => toast(lineOf(e), { bad: true }))}><Icon name="chat-circle" size={20} />Copy words to go with it</button> : null}
      <button type="button" class="k-btn primary big wide" ref={(b) => b?.focus()} onClick={close}>Done</button>
    </div>
  )
  // It goes with the talk, whatever its own switch says.
  const alone = !!x && !x.notes.length && !x.text, withOther = beside_, inTalk = theirs.some((p) => p.id === vs?.id)
  return (
    <form class="save" onSubmit={(e) => { e.preventDefault(); void (can ? share() : save()) }}>
      <div class="save-lap"><span class="save-art" data-theme="dark"><TrackArt line={post.trace} foot={0} /></span>
        <div><span class="save-who"><Avatar user={coach ? post.author : me} size={28} /><b>{coach ? post.author.name : me.name}</b></span><LapTime s={post.lapTimeS} size="l" /><p class="k-meta">{post.track.name}</p>
          {vs ? <p class="save-vs"><DeltaPill s={post.lapTimeS - vs.lapTimeS} level={vs.mine ? ownLevel(post, vs) || undefined : lapLevel(post, vs)} size="s" /><span class="k-meta">{isLevel(post.lapTimeS - vs.lapTimeS, vs.mine ? ownLevel(post, vs) : lapLevel(post, vs)) ? 'with' : 'to'} {vs.mine ? 'your other lap' : vs.author.name}</span></p> : null}</div></div>
      <label class="save-note"><span class="soc-sr">A note</span><textarea rows={2} maxLength={NOTE_MAX} placeholder={whom ? `Say something to ${whom}` : 'Say something'} value={note} onInput={(e) => write(e.currentTarget.value)} /></label>
      <div class="save-rows">
        {media && !coach && media.state !== 'still' ? <Switch icon="film-slate" title="Video" line={film ? `${mb(media.video?.bytes ?? 0)}${props.had.includes(post.id) ? ', they have this lap' : ''}` : media.state === 'preparing' ? preparing(fraction) : 'There is none on this lap'} on={film && video} off={!film} set={setVideo} /> : null}
        {notes && (!talks_ || x!.notes.length || x!.text) ? <Switch icon="pencil-simple" title="Notes and drawings" line={x!.title} on={said} set={setSaid} /> : null}
        {notes && talks_ && (said || alone) ? <Switch icon={voice ? 'microphone' : 'play'} title={voice ? 'Your voice' : 'Your talk'} line={`${clockOf(x!.talk!.ms)}${voice ? `, ${mb(voice.size)}` : ''}`} on={said && spoken} set={(v) => { setSpoken(v); if (alone) setSaid(v) }} /> : null}
        {other ? <Switch icon="square-split-horizontal" title={vs!.mine ? 'My other lap' : `${vs!.author.name}'s lap`} line={said ? 'The notes are about it' : inTalk ? 'The talk is about it' : vs!.mine || coach ? lapTime(vs!.lapTimeS) : back ? 'They sent it to you' : `Only ${vs!.author.name}, or who has it, can open it`} on={withOther || inTalk} off={said || inTalk} set={setBoth} /> : null}
        {withOther && vs?.mine && its && its.state !== 'still' ? <Switch icon="film-slate" title="Video of my other lap" line={film2 ? `${mb(its.video?.bytes ?? 0)}${props.had.includes(vs.id) ? ', they have this lap' : ''}` : its.state === 'preparing' ? preparing(part2) : 'There is none on this lap'} on={film2 && video2} off={!film2} set={setVideo2} /> : null}
        {kgs.length ? <Switch icon="lock-simple" title="My weight" line={`${[...new Set(kgs)].join(' and ')} kg with the kart`} on={weight} set={setWeight} /> : null}
        {day ? <Switch icon="clock" title="The day I drove it" on={dated} set={setDated} /> : null}
        {before.length ? <Switch icon="chat-circle" title="The talk so far" line={same ? `With ${whom}` : 'Look first at what goes with it'} on={along} set={setAlong} /> : null}
      </div>
      {before.length ? <details class="save-talk" open={!same}><summary>What was said</summary><ul>{before.map(({ t, who }) => { const a = t.analysis, with__ = [a?.notes.length ? plural(a.notes.length, 'note') : '', a?.notes.some((n) => n.drawing) || a?.talk?.ink ? 'drawings' : '', a?.talk ? (a.talk.sound ? 'voice' : 'a talk') : '', t.more ? 'something a newer Pacer wrote' : ''].filter(Boolean); return <li key={t.id}><b>{t.mine ? 'You' : who.name}</b> {[t.note, a?.text, a?.talk?.words, ...(a?.notes.map((n) => n.text) ?? [])].filter(Boolean).map((w) => `“${w}”`).join(' ')} {with__.length ? <span class="k-meta">{and(with__)}</span> : t.note ? null : <span class="k-meta">a lap</span>}</li> })}</ul>{along && less ? <p class="k-meta">{plural(less, 'part')} of it won't fit whole.</p> : null}</details> : null}
      {laps.length ? <div><h3 class="save-h">More of my laps <span class="k-meta">{more.length} of {room}</span></h3><div class="k-chips">{laps.map((l) => {
        const on = more.includes(l)
        return <Chip key={l.ms} on={on} onClick={() => (on || more.length < room ? pick(on ? more.filter((x) => x !== l) : [...more, l]) : toast(`${OTHERS_MAX + 1} laps is the most in one file`))}>{lapTime(l.timeS)}</Chip>
      })}</div></div> : null}
      <div class="save-says" aria-busy={!says && !error}>{says ? <><p><Icon name="file-arrow-up" size={18} /><span><b>In it</b> {says.inside.join(', ')}.</span></p>
        <p><Icon name="lock-simple" size={18} /><span><b>Stays here</b> {says.stays.join(', ')}.</span></p></> : null}
        {coach && withOther ? <p><Icon name="users" size={18} /><span>Whoever gets the file sees both laps.</span></p> : null}</div>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="save-go">
        {can ? <button type="submit" class="k-btn primary big" disabled={busy}><Icon name="share-network" size={20} />Share</button> : null}
        <button type="button" class={`k-btn big ${can ? '' : 'primary'}`} disabled={!file || busy} onClick={() => void save()}><Icon name="download-simple" size={20} />Save file<span class="save-size tnum">{file ? mb(file.size) : '…'}</span></button>
      </div>
    </form>
  )
}

/** A lap nobody shared yet: what a lap says of its kart and the day is asked first, then it is mine and only mine. */
function About(props: { slot: Slot; /** Others are to see it (WEB-268). */ others?: boolean; done: (is: { vehicleClass: VehicleClass; conditions: Conditions; visibility: Visibility }) => Promise<void> }) {
  const [who, setWho] = useState<Visibility>(props.others ? 'public' : 'private'), [cls, setCls] = useState<VehicleClass>(props.slot.post.vehicleClass), [sky, setSky] = useState<Conditions>('Dry'), [busy, hold] = useState(false), [error, say] = useState<string | null>(null)
  useEffect(() => { const id = props.slot.post.track.id; if (id) void api.myLaps(id).then((l) => { if (l[0]) setCls(l[0].vehicleClass) }, () => {}) }, [])
  // The class it has may be past the edge of a phone: brought into sight, or none seems chosen (WEB-345).
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => { for (const b of form.current?.querySelectorAll<HTMLElement>('.k-chips [aria-pressed=true]') ?? []) { const row = b.parentElement!, over = b.getBoundingClientRect().right - row.getBoundingClientRect().right; if (over > 0) row.scrollLeft += over + 24 } }, [cls])
  return (
    <form class="save" ref={form} onSubmit={(e) => { e.preventDefault(); hold(true); props.done({ vehicleClass: cls, conditions: sky, visibility: who }).catch((x: Error) => { say(x instanceof DOMException ? 'That did not work. Try again.' : x.message); hold(false) }) }}>
      <div class="save-lap"><span class="save-art" data-theme="dark"><TrackArt line={props.slot.post.trace} foot={0} /></span><div><LapTime s={props.slot.post.lapTimeS} size="l" /><p class="k-meta">{props.slot.post.track.name}</p></div></div>
      <div><h3 class="save-h">Class</h3><div class="k-chips">{VEHICLE_CLASSES.map((c) => <Chip key={c} on={c === cls} onClick={() => setCls(c)}>{c}</Chip>)}</div></div>
      <div><h3 class="save-h">Track was</h3><div class="k-chips">{CONDITIONS.map((c) => <Chip key={c} on={c === sky} onClick={() => setSky(c)}>{c}</Chip>)}</div></div>
      {props.others ? <div><h3 class="save-h">Who sees your laps</h3><div class="k-chips">{VISIBILITIES.filter((v) => v !== 'private').map((v) => <Chip key={v} on={v === who} onClick={() => setWho(v)}>{WHO[v]}</Chip>)}</div></div> : null}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      {props.others ? null : <p class="k-meta save-in"><Icon name="lock-simple" size={18} />Kept with your laps. Only you see it here.</p>}
      <button type="submit" class="k-btn primary big wide" disabled={busy}>{busy ? 'One moment…' : 'Next'}</button>
    </form>
  )
}

/** Laps of a recording as posts of mine, for a talk over them (WEB-268); asked about once. Null: closed without an answer. */
export async function keepSlots(slots: readonly Slot[], others: boolean): Promise<LapPost[] | null> {
  let out: LapPost[] | null = null
  const had = await Promise.all(slots.map(async (x) => { if (!x.local) return api.post(x.key); const from = await sourceOf(x.key); return from && postOf(from.s, from.lap) }))
  if (had.every((p) => p)) return had as LapPost[]
  await asNamed(null, async () => {
    const about = slots.find((x) => x.local)!
    await openSheet({ title: slots.filter((x) => x.local).length > 1 ? 'About these laps' : 'About this lap' }, (close) => <About slot={about} others={others} done={async (is) => { const all: LapPost[] = []; for (const x of slots) all.push(await keepLap(x, is)); out = all; close() }} />)
  })
  return out
}
/** The analysis I wrote of these two, the last one. */
const writtenOf = async (a: string, b: string): Promise<Analysis | null> => (await analyses({ lapId: a }).catch(() => ({ items: [] as Analysis[] }))).items.find((x) => x.mine && [x.a.id, x.b.id].includes(b)) ?? null

/** Whether a file was made of it. */
export async function openSendFriend(from: HTMLElement | null, what: ToSend): Promise<boolean> {
  let done = false
  await asNamed(from, async () => {
    const me = (await api.me())!, vs = what.vs ?? null, r = await withOwn(), over = what.talk ? [what.talk] : await talksOver([what.reply, what.post, vs].flatMap((p) => p ?? [])), to = what.to ?? (what.talk ? othersIn(what.talk, me).map((p) => p.name) : undefined), x = what.analysis === undefined && vs ? await writtenOf(what.post.id, vs.id) : what.analysis, have = await had(forWhom({ ...what, ...(to ? { to } : {}) }), [what.post, vs].flatMap((p) => (p?.mine ? p.id : [])))
    await openSheet({ title: what.reply && !what.talk ? `Answer ${what.reply.author.name}` : to?.length ? `Send to ${and(to)}` : sendTitle(what) }, (close) => <Send {...what} {...(to ? { to } : {})} analysis={x} had={have} me={me} r={r} talks={over} close={close} onDone={() => { done = true }} />)
    if (from?.isConnected) from.focus({ preventScroll: true })
  })
  return done
}
const quickest = <T extends { post: LapPost }>(all: readonly T[]): T | undefined => [...all].sort((a, b) => a.post.lapTimeS - b.post.lapTimeS)[0]
const sendTitle = ({ post, vs }: ToSend): string => { const who = post.mine ? [] : friendsIn(vs ? [post, vs] : [post]); return who.length ? `Send to ${and(who.map((u) => u.name))}` : 'Send to a friend' }
/** Out of the studio: the lap in focus if it is mine, else another of mine, and the one it is compared with. */
export async function sendSlots(from: HTMLElement | null, slots: readonly Slot[], focus: number, reply?: LapPost | null, talk?: KeptTalk | null): Promise<void> {
  // Two of my own laps: a friend races the quicker one, whichever is looked at here (WEB-345).
  const own = slots.every((x) => x.post.mine) ? quickest(slots) : slots[focus]?.post.mine ? slots[focus]! : slots.find((x) => x.post.mine)
  if (!own) {
    const [post, vs] = [slots[focus], ...slots.filter((_, i) => i !== focus)].flatMap((x) => (x && !x.local && mayGo(x.post) ? x.post : []))
    if (post) await openSendFriend(from, { post, vs, ...(talk ? { talk } : {}) })
    return
  }
  const other = slots.find((x) => x !== own && x === slots[0]) ?? slots.find((x) => x !== own)
  const go = async (post: LapPost, beside: LapPost | null): Promise<void> => void await openSendFriend(from, { post, vs: beside, reply, ...(talk ? { talk } : {}) })
  if (!own.local) return go(await api.post(own.key), other && !other.local ? other.post : null)
  let post: LapPost | null = null, beside = other && !other.local ? other.post : null
  await openSheet({ title: 'About this lap' }, (close) => <About slot={own} done={async (is) => { post = await keepLap(own, is); if (other?.local) beside = await keepLap(other, is); close() }} />)
  if (post) setTimeout(() => void go(post!, beside), 220)
}
/** From the send sheet, on a lap, a comparison or an analysis. `more`: whom it is for, words for its note, and a talk over the two laps. */
export async function sendWhat(from: HTMLElement | null, w: Attach, more: Pick<ToSend, 'to' | 'note'> & { talk?: Talk; sound?: Blob } = {}): Promise<boolean> {
  const x = w.kind === 'analysis' ? await analysis(w.id) : undefined, ids = x ? [x.a.id, x.b.id] : w.kind === 'lap' ? [w.postId] : w.kind === 'compare' ? [w.a, w.b] : []
  const laps = await Promise.all(ids.map((id) => api.post(id))), post = quickest(laps.filter((p) => p.mine).map((post) => ({ post })))?.post ?? laps.find((p) => mayGo(p)), { talk, sound, ...rest } = more
  const told: Told | null | undefined = talk && w.kind === 'compare' ? { title: laps.every((p) => p.mine) ? `${lapTime(laps[0]!.lapTimeS)} and ${lapTime(laps[1]!.lapTimeS)}` : `${laps[0]!.author.name} and ${laps[1]!.author.name}`.slice(0, 80), text: '', notes: [], talk, a: laps[0]!, b: laps[1]!, ...(sound ? { bytes: sound } : {}) } : x && (x.mine ? x : null)
  const vs = laps.find((p) => p !== post) ?? null, reply = post?.mine && vs && !vs.mine && mayGo(vs) && (!rest.to || rest.to.includes(vs.author.name)) ? vs : null   // mine beside a friend's, to that friend: it answers theirs, whichever button it left by (WEB-345)
  return !!post && openSendFriend(from, { ...rest, post, vs, reply, ...(told === undefined ? {} : { analysis: told }) })
}
/** My best lap to somebody who came here in a file, against theirs. */
export async function sendMine(from: HTMLElement | null, them: User): Promise<void> {
  const { friendLaps } = await import('./letters'), theirs = (await friendLaps()).filter((p) => p.author.id === them.id), { fromPost, myBestBeside } = await import('../compare/storeLaps')
  for (const p of theirs) { const own = await myBestBeside(fromPost(p)); if (own) return sendSlots(from, [own], 0, p) }
  const { toast } = await import('../kit/toast')
  toast(theirs[0] ? `You have no lap at ${theirs[0].track.name} yet` : `${them.name} has no lap here any more`)
}
/** One by its name in an address: a post, a lap of the open recording or of the library. */
export async function sendKey(from: HTMLElement | null, key: string): Promise<void> { const x = await slotOf(key); if (x) await sendSlots(from, [x], 0) }
