// The owner's texts, for who looks for them before or after signing in (SRV-101, web/docs/walks/2026-12-29-twelve.md): they stood beside the tick alone, and a father looked through five pages for from what age his daughter may.
import { Icon, type IconName } from '../src/kit/Icon'
import { useAsync } from '../src/social/ui'
import { type State, state } from './account'

const Row = (p: { icon: IconName; title: string; line: string; href: string; set?: boolean }) => (
  <a class={p.set ? 'st-line' : 'k-row'} href={p.href} target="_blank" rel="noopener noreferrer">
    {p.set ? <Icon name={p.icon} size={22} /> : <span class="k-row-icon"><Icon name={p.icon} /></span>}
    <span class={p.set ? undefined : 'k-row-what'}><b>{p.title}</b>{p.set ? <small>{p.line}</small> : <span class="k-meta">{p.line}</span>}</span>
    {p.set ? <Icon name="caret-right" size={18} class="st-go" /> : null}
  </a>
)
/** `set`: among the lines of Settings. */
export const Rules = ({ of, set }: { of: NonNullable<State['rules']>; set?: boolean }) => <>
  <Row set={set} icon="info" title="Rules of use" line={`An account is for people of at least ${of.age}`} href={of.terms} />
  <Row set={set} icon="lock-simple" title="Privacy text" line="What is kept, who sees it, how it is deleted" href={of.privacy} />
</>
/** On "About Pacer", signed in or not. */
export const AboutRules = () => { const s = useAsync(state, [], 'still'); return s.data?.rules ? <Rules of={s.data.rules} /> : null }
