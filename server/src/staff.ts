// What staff are shown of a report (domains/people/reports.ts), for the server and the page both (web/online/staff.tsx): types alone.
import type { Report, User } from '../../web/src/social/contracts'

export type Outcome = 'nothing' | 'hide' | 'ban'
/** The thing as it is by now; `gone`: deleted, `closed`: its driver alone sees it by their own choice, so staff read no more of it than was reported. */
export interface AsNow { gone?: true; closed?: true; /** Out of sight, by staff. */ hidden?: true; /** Its author's account is shut. */ shut?: true; text?: string; name?: string; who?: User }
/** Everything said about one thing, as one: `key` names it in `decide` and `undo`; the rest is the latest report's. */
export interface StaffReport extends Report { key: string; aboutId: string; times: number; reasons: string[]; now: AsNow; /** Who reported it last. */ by?: string; doneAt?: number; outcome?: Outcome; doneBy?: string }
export interface StaffPage { items: StaffReport[]; next: string | null }
