// One's own profile, made or changed (WEB-98, WEB-109; a sheet since WEB-216). No account: it is kept in this browser.
import { learned } from './meanwhile'
import { handleOf } from './handle'
import { type Named, trackNames } from '../boards/names'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { Chip } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { api } from './api'
import { DRIVER_NAME_MAX, KART_MAX, VEHICLE_CLASSES, type ProfileDraft, type User, type VehicleClass } from './contracts'
import './editProfile.css'
import { refreshFeed } from './kept'
import { radioKeys, radioTab } from './radioKeys'
import { failed } from './ui'

/** A handful of helmets to choose from (world/face.ts draws one for every seed). */
const some = (): number[] => Array.from({ length: 5 }, () => Math.floor(Math.random() * 0xffffffff))

export function ProfileForm(props: { user: User | null; onDone: () => void }) {
  const { user } = props, own = useState(() => user?.avatarSeed ?? some()[0]!)[0], [faces, deal] = useState(some)
  const [error, say] = useState<string | null>(null), [seed, setSeed] = useState(own), [name, setName] = useState(user?.name ?? ''), [handle, setHandle] = useState(user?.handle ?? ''), [typed, type] = useState(!!user)
  const [bio, setBio] = useState(user?.bio ?? ''), [kart, setKart] = useState(user?.kart ?? ''), [tracks, setTracks] = useState<Named[]>([]), [home, setHome] = useState(user?.homeTrackId ?? null), [cls, setCls] = useState<VehicleClass | null>(user?.vehicleClass ?? null), [busy, wait] = useState(false)
  // What it began with goes along: only what is changed here is written, though the other device wrote meanwhile.
  const began = useRef<ProfileDraft['was']>(user ? { handle: user.handle, name: user.name, bio: user.bio, kart: user.kart ?? '', homeTrackId: user.homeTrackId, vehicleClass: user.vehicleClass ?? null, avatarSeed: user.avatarSeed } : undefined)
  useEffect(() => { trackNames().then(setTracks, () => {}) }, [])   // without them the rest can still be edited
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    wait(true)
    const draft: ProfileDraft = { handle, name, bio, kart, homeTrackId: home, vehicleClass: cls, ...(seed === own && user ? {} : { avatarSeed: seed }) }
    try {
      await (user ? api.updateMe({ ...draft, was: began.current }) : api.signIn(draft))
      refreshFeed()
      props.onDone()
    } catch (err) { if (began.current) began.current = learned(began.current, err); say(failed(err)) } finally { wait(false) }
  }
  // Until the handle is typed it follows the name.
  const named = (v: string) => { setName(v); if (!typed) setHandle(handleOf(v, seed)) }
  return (
    <form class="ed-form" onSubmit={(e) => void save(e)}>
      <div class="ed-face">
        <Avatar user={{ name: name || '?', avatarSeed: seed }} size={88} />
        <div role="radiogroup" aria-label="Helmet" onKeyDown={radioKeys}>
          {[own, ...faces].map((s, i) => <button key={s} type="button" role="radio" tabIndex={radioTab([own, ...faces], s, seed)} aria-checked={s === seed} aria-label={i ? `Helmet ${i + 1}` : 'Helmet as now'} onClick={() => setSeed(s)}><Avatar user={{ name: ' ', avatarSeed: s }} size={36} /></button>)}
          <button type="button" class="more" aria-label="Other helmets" onClick={() => deal(some)}><Icon name="arrow-counter-clockwise" size={20} /></button>
        </div>
      </div>
      <label>Name<input name="name" maxLength={DRIVER_NAME_MAX} required value={name} onInput={(e) => named(e.currentTarget.value)} autocomplete="off" /></label>
      <label>Username<span class="ed-at"><i aria-hidden="true">@</i><input name="handle" maxLength={21} required value={handle} onInput={(e) => { type(true); setHandle(e.currentTarget.value) }} autocomplete="off" autocapitalize="none" spellcheck={false} /></span></label>
      <label>Bio<textarea name="bio" rows={2} maxLength={160} value={bio} onInput={(e) => setBio(e.currentTarget.value.replace(/\n/g, ' '))} /></label>
      <label>Kart and engine<input name="kart" maxLength={KART_MAX} value={kart} onInput={(e) => setKart(e.currentTarget.value)} autocomplete="off" /></label>
      <fieldset><legend>Class</legend><div class="k-chips">{VEHICLE_CLASSES.map((c) => <Chip key={c} on={cls === c} onClick={() => setCls(cls === c ? null : c)}>{c}</Chip>)}</div></fieldset>
      <fieldset><legend>Home track</legend><div class="k-chips">{tracks.map((t) => <Chip key={t.id} on={home === t.id} onClick={() => setHome(home === t.id ? null : t.id)}>{t.name}</Chip>)}</div></fieldset>
      <div class="ed-save">{error ? <p class="soc-err" role="alert">{error}</p> : null}
        <button type="submit" class="k-btn primary big wide" disabled={busy}>{user ? 'Save' : 'Start'}</button></div>
    </form>
  )
}
export const openEditProfile = (user: User, onDone: () => void): void =>
  void openSheet({ title: 'Edit profile', typed: true }, (close) => <ProfileForm user={user} onDone={() => { close(); onDone() }} />)
