// What came of the last advice, as the page after the recording said it, for Home (SRV-97.31). It stays with this browser, on the shelf of whoever is signed in: nothing is worked out on Home.
import { collection, type Kept } from '../community/store'
export const LAST = '~last-came'
/** `last`: what came of it. `said`: what was advised since, as Home saw it last: it stands there at once, and nothing moves. */
export interface Last extends Kept { /** When it was driven. */ at: number; n: number; by: string; says: string; tone: string; against: string; track: string; /** Of what was advised. */ review: string; /** And which answer to it: of two who answered one may take theirs back, or be muted (SRV-98). */ answer?: string }
export const lasts = collection<Last>('~last-came')
