// One's own profile, made or changed (WEB-98, WEB-109; a sheet since WEB-216). No account: it is kept in this browser.
import { useEffect, useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { Chip } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { api } from './api'
import { KART_MAX, VEHICLE_CLASSES, type ProfileDraft, type Track, type User, type VehicleClass } from './contracts'
import './editProfile.css'
import { refreshFeed } from './kept'
import { failed } from './ui'

/** One of each ground the avatar has (kit/Avatar.tsx). */
const SEEDS = [30, 90, 150, 210, 270, 330]

export function ProfileForm(props: { user: User | null; onDone: () => void }) {
  const { user } = props, own = (user?.avatarSeed ?? SEEDS[0]!) % 360
  const [error, say] = useState<string | null>(null), [seed, setSeed] = useState(own), [name, setName] = useState(user?.name ?? ''), [handle, setHandle] = useState(user?.handle ?? ''), [typed, type] = useState(!!user)
  const [bio, setBio] = useState(user?.bio ?? ''), [kart, setKart] = useState(user?.kart ?? ''), [tracks, setTracks] = useState<Track[]>([]), [home, setHome] = useState(user?.homeTrackId ?? null), [cls, setCls] = useState<VehicleClass | null>(user?.vehicleClass ?? null), [busy, wait] = useState(false)
  useEffect(() => { api.tracks().then(setTracks, () => {}) }, [])   // without them the rest can still be edited
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    wait(true)
    const draft: ProfileDraft = { handle, name, bio, kart, homeTrackId: home, vehicleClass: cls, ...(seed === own && user ? {} : { avatarSeed: seed }) }
    try {
      await (user ? api.updateMe(draft) : api.signIn(draft))
      refreshFeed()
      props.onDone()
    } catch (err) { say(failed(err)) } finally { wait(false) }
  }
  // Until the handle is typed it follows the name.
  const named = (v: string) => { setName(v); if (!typed) setHandle(v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20)) }
  const ground = (s: number) => Math.floor((s % 360) / 60)
  return (
    <form class="ed-form" onSubmit={(e) => void save(e)}>
      <div class="ed-face">
        <Avatar user={{ name: name || '?', avatarSeed: seed }} size={88} />
        <div role="radiogroup" aria-label="Colour">
          {SEEDS.map((s, i) => <button key={s} type="button" role="radio" aria-checked={ground(s) === ground(seed)} aria-label={`Colour ${i + 1}`} onClick={() => setSeed(ground(s) === ground(own) && user ? own : s)}><Avatar user={{ name: ' ', avatarSeed: s }} size={32} /></button>)}
        </div>
      </div>
      <label>Name<input name="name" maxLength={40} required value={name} onInput={(e) => named(e.currentTarget.value)} autocomplete="off" /></label>
      <label>Handle<span class="ed-at"><i aria-hidden="true">@</i><input name="handle" maxLength={21} required value={handle} onInput={(e) => { type(true); setHandle(e.currentTarget.value) }} autocomplete="off" autocapitalize="none" spellcheck={false} /></span></label>
      <label>Bio<textarea name="bio" rows={2} maxLength={160} value={bio} onInput={(e) => setBio(e.currentTarget.value.replace(/\n/g, ' '))} /></label>
      <label>Kart and engine<input name="kart" maxLength={KART_MAX} value={kart} onInput={(e) => setKart(e.currentTarget.value)} autocomplete="off" /></label>
      <fieldset><legend>Class</legend><div class="k-chips">{VEHICLE_CLASSES.map((c) => <Chip key={c} on={cls === c} onClick={() => setCls(cls === c ? null : c)}>{c}</Chip>)}</div></fieldset>
      <fieldset><legend>Home track</legend><div class="k-chips">{tracks.map((t) => <Chip key={t.id} on={home === t.id} onClick={() => setHome(home === t.id ? null : t.id)}>{t.name}</Chip>)}</div></fieldset>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <button type="submit" class="k-btn primary big wide" disabled={busy}>{user ? 'Save' : 'Start'}</button>
    </form>
  )
}
export const openEditProfile = (user: User, onDone: () => void): void =>
  void openSheet({ title: 'Edit profile' }, (close) => <ProfileForm user={user} onDone={() => { close(); onDone() }} />)
