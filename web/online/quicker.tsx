// The way to firstCorner.tsx, from a club's page and from a race's (SRV-101): what somebody asks between two heats.
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { Later } from '../src/social/ui'

const load = () => import('./firstCorner')
export const Quicker = ({ club }: { club: string }) => <button type="button" class="k-btn wide" aria-haspopup="dialog" onClick={() => void openSheet({ title: 'Where can I get quicker?' }, () => <Later load={load} with={{ club }} />)}><Icon name="map-pin" size={18} />Where can I get quicker?</button>
