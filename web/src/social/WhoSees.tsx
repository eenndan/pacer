// Who a lap is shown to, in whole sentences, wherever it is chosen (SRV-101). "Followers" was a word alone, with an eye beside it as "Public" had: a mother could not say who sees her
// daughter, nor that whoever presses Follow is one of them.
import { Icon, type IconName } from '../kit/Icon'
import { api } from './api'
import { to } from './routes'
import { VISIBILITIES, type Visibility } from './contracts'
import { WHO, plural, useAsync } from './ui'
import { SheetRow, openSheet } from '../kit/Sheet'

const online = !!import.meta.env.VITE_ONLINE
export const SEES: Record<Visibility, string> = online
  ? { public: 'Anybody, signed in or not. It counts on leaderboards and can hold a record', followers: 'Whoever follows you, now or later. Anybody can follow; you can block them. It is on no leaderboard, and others see the best of your public laps there', private: 'Nobody but you. It is on no leaderboard, and others see the best of your public laps there' }
  : { public: 'It counts on leaderboards and can hold a record', followers: 'It counts on no leaderboard', private: 'It counts on no leaderboard' }
/** What is said once it is chosen: where the lap still counts, and where no more (SRV-102). */
export const SAID: Record<Visibility, string> = { public: 'Everybody can see it, and it counts on leaderboards', followers: 'Only your followers can see it. It stays among your own times, and is on no leaderboard', private: 'Only you can see it. It stays among your own times, and is on no leaderboard' }
export const SIGN: Record<Visibility, IconName> = { public: 'eye', followers: 'users', private: 'lock-simple' }

/** To choose from. Online with how many follow one now: "Followers" of nobody is nobody. */
export function WhoSees(props: { now: Visibility; pick: (v: Visibility) => void }) {
  const many = useAsync(async () => { const me = online ? await api.me() : null; return me ? (await api.user(me.handle)).followers : null }, [], 'still')
  return <>{VISIBILITIES.map((v) => <SheetRow key={v} icon={<Icon name={SIGN[v]} size={20} />} title={v === 'followers' && many.data !== null ? `${WHO[v]} (${many.data ? plural(many.data, 'driver') : 'nobody yet'})` : WHO[v]} line={SEES[v]} on={v === props.now} onClick={() => props.pick(v)} />)}</>
}

/** The page at `hash` as somebody else has it (SRV-102; web/online/look.ts): the server answers as it would them. Not in the app without one, where there is nobody else. */
function AsOthers(props: { hash: string; /** Whose it is, and how many laps they have where it is their page. */ of: string; n?: number; /** Who may see it at all. */ by?: Visibility }) {
  const go = (as: string) => `${location.pathname}?as=${as}&of=${encodeURIComponent(props.of)}${props.n === undefined ? '' : `&n=${props.n}`}${props.hash}`
  return props.by === 'private' ? null : <>
    {props.by === 'followers' ? null : <SheetRow icon={<Icon name="eye" size={20} />} title="As anybody" line="Signed in or not, who does not follow you" href={go('anybody')} />}
    <SheetRow icon={<Icon name="users" size={20} />} title="As a follower" line="Whoever follows you" href={go('follower')} />
  </>
}
export const openAsOthers = (handle: string, n: number): void => void openSheet({ title: 'See it as others do' }, () => <AsOthers hash={to.user(handle)} of={handle} n={n} />)
/** Who sees one lap, chosen; and how it looks to them. */
export const openWhoSees = (post: { id: string; visibility: Visibility; author: { handle: string } }, whole: boolean, pick: (v: Visibility) => void): void => void openSheet({ title: 'Who can see it' }, (close) => <>
  <WhoSees now={post.visibility} pick={(v) => { close(); if (v !== post.visibility) pick(v) }} />
  {online && post.visibility !== 'private' ? <><h3 class="k-head ws-as">See it as others do</h3><AsOthers hash={whole ? to.session(post.id) : to.lap(post.id)} of={post.author.handle} by={post.visibility} /></> : null}
</>)
