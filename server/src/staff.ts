// What staff are shown of a report (domains/people/reports.ts), for the server and the page both (web/online/staff.tsx): types alone.
import type { Report, User } from '../../web/src/social/contracts'

/** `done`: something else was done about it, as with one told in words alone. */
export type Outcome = 'nothing' | 'hide' | 'ban' | 'done'
/** `tell`: it stays, and whoever it is of is written to; settled as `done`. */
export type Decision = Outcome | 'tell'
/** What whoever reported it hears: it may have gone by itself. */
export type Became = Outcome | 'gone'
/** What staff did: settled a report so, or by themselves hid, put back, shut or opened; took a decision back; left an account shut after an objection. */
export type Did = Decision | 'show' | 'unban' | 'undo' | 'stays'
export interface LogPage { items: { id: number; at: number; did: Did; kind: string; aboutId: string; /** Of staff. */ by?: string; /** Whose it was. */ who?: string; why?: string; /** Hidden, or shut, and so it is still: it can be taken back. */ on?: true }[]; next: string | null }
/** Somebody shut out who says that it is wrong. */
export interface Objection { id: string; who: User; at: number; text: string; shutAt: number; why?: string; shutBy?: string }
/** The thing as it is by now; `gone`: deleted, `closed`: its driver alone sees it by their own choice, so staff read no more of it than was reported. */
export interface AsNow { gone?: true; closed?: true; /** Out of sight, by staff. */ hidden?: true; /** Its author's account is shut. */ shut?: true; text?: string; name?: string; who?: User }
/** What staff decided about somebody so far and did not take back. */
export interface Past { hidden: number; shut: number; nothing: number; told: number; /** The last thing hidden, or shut. */ last?: { at: number; why?: string } }
/** `open`: things of theirs that are reported now. */
export interface Them extends Past { since: number; open: number }
/** The first five who reported it, how old their accounts are, and the club most of those are in who report this person. */
export interface Reporters { by: { handle: string; since: number; reason: string }[]; club?: { name: string; n: number; of: number } }
/** Everything said about one thing, as one: `key` names it in `decide` and `undo`; the rest is the latest report's. */
export interface StaffReport extends Report { key: string; aboutId: string; times: number; /** Of them without an account: one person can be many. */ guests?: number; /** It was settled before, last so. */ before?: { at: number; outcome: Outcome }; reasons: string[]; now: AsNow; /** Who reported it last. */ by?: string; /** In their own words (web/online/notice.tsx), with whom to answer. */ said: { words: string; /** Of a letter. */ ref?: string; /** Of one that is a word why beside a reason: which. */ of?: string; name?: string; mail?: string }[]; /** So many more wrote: `staff/said`. */ unread?: number; doneAt?: number; outcome?: Outcome; doneBy?: string; /** What staff wrote. */ why?: string
  /** It stands before the others: a child, somebody who did not agree, or told in words. */ first?: true
  /** What is known beside it (domains/people/before.ts). `same`: so often they said it, and so many others too; `twin`: the same time by somebody else, so many ms before; `named`: whom somebody's words name. */
  them?: Them; from?: Reporters; same?: { times: number; others: number }; twin?: { id: string; handle: string; before: number }; named?: { who: User; shut?: true; them: Them }[] }
/** `open`, with the first page of the open ones: how many things wait, and how many of them stand first. */
export interface StaffPage { items: StaffReport[]; next: string | null; open?: { all: number; first: number } }

/** How the server itself is (health.ts). No name and no id is in it. */
export interface Health {
  at: number
  /** What needs looking at, the worst first; none: all is well. `since`: from when on. */
  says: { bad: boolean; line: string; since?: number; /** It lasts until somebody does something, who is told by mail (health.ts `call`): one word for what it is. */ call?: string }[]
  cron: { at: number; ms: number; failed: string[] } | null
  backup: number | null
  restored: { at: number; /** When what was put back had been saved. */ of: number } | null
  /** Of the last 24 hours, the most often first. `hour`: in this hour and the last. */
  errors: { kind: string; what: string; n: number; hour: number; last: number }[]
  slow: { what: string; n: number; hour: number; worst: number; last: number }[]
  storage: { at: number; files: { type: string; n: number; bytes: number }[]; laps: number; drivers: number } | null
  /** Bytes, and the most there may be. */
  database: { bytes: number; most: number }
  films: { /** Being made or sent by somebody's page. */ making: number; oldest: number | null; /** Files let go of, whose bytes go next. */ going: number; goingSince: number | null; /** After how many days without a view a film is made small, or put away; null: never. */ small: number | null; cover: number | null; /** Whose driver was told. */ told: number }
  sweep: Swept | null
}
/** One look through all files (sweep.ts). `at`: when it was through; until then `after` is how far it is. */
export interface Swept { begun: number; at?: number; after: string; looked: number; /** Files nobody has a row for: taken away, and those too young for it. */ stray: number; strayBytes: number; young: number; /** Rows whose file is not there. */ lost: number; /** Too many of either at one place to be believed: left as they are. */ held: number }
