// Who a lap is shown to, in whole sentences, wherever it is chosen (SRV-101). "Followers" was a word alone, with an eye beside it as "Public" had: a mother could not say who sees her
// daughter, nor that whoever presses Follow is one of them.
import { Icon, type IconName } from '../kit/Icon'
import { SheetRow } from '../kit/Sheet'
import { api } from './api'
import { VISIBILITIES, type Visibility } from './contracts'
import { WHO, plural, useAsync } from './ui'

const online = !!import.meta.env.VITE_ONLINE
export const SEES: Record<Visibility, string> = online
  ? { public: 'Anybody, signed in or not. It can hold a record', followers: 'Whoever follows you, now or later. Anybody can follow; you can block them', private: 'Nobody but you' }
  : { public: 'It can hold a record', followers: 'It counts for no record', private: 'It counts for no record' }
export const SIGN: Record<Visibility, IconName> = { public: 'eye', followers: 'users', private: 'lock-simple' }

/** To choose from. Online with how many follow one now: "Followers" of nobody is nobody. */
export function WhoSees(props: { now: Visibility; pick: (v: Visibility) => void }) {
  const many = useAsync(async () => { const me = online ? await api.me() : null; return me ? (await api.user(me.handle)).followers : null }, [], 'still')
  return <>{VISIBILITIES.map((v) => <SheetRow key={v} icon={<Icon name={SIGN[v]} size={20} />} title={v === 'followers' && many.data !== null ? `${WHO[v]} (${many.data ? plural(many.data, 'driver') : 'nobody yet'})` : WHO[v]} line={SEES[v]} on={v === props.now} onClick={() => props.pick(v)} />)}</>
}
