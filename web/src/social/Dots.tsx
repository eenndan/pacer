// "⋯" beside what somebody said, where nothing else can be done with it (SRV-98): mute, block or report. Of the online build alone: in a browser by itself nobody would read the report.
import { Icon } from '../kit/Icon'
import type { User } from './contracts'
import type { Said } from './Moderate'

export const Dots = (props: { user: User; thing: Said }) => (import.meta.env.VITE_ONLINE ? <button type="button" class="k-icon-btn" style="grid-column:3;align-self:start;margin-left:auto" aria-label={`Mute, block or report ${props.user.name}`} title="Mute, block or report" aria-haspopup="dialog" onClick={(e) => { const from = e.currentTarget; void import('./Moderate').then((m) => m.openModeration(from, props, () => {})) }}><Icon name="dots-three" size={18} /></button> : null)
