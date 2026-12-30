// Who answers what. A domain adds its methods in its own file; nothing is named here twice (scripts/try.mjs says what is still missing).
import type { Ctx } from '../ctx'
import * as account from './account'
import * as laps from './laps'
import * as feeds from './feeds'
import * as tracks from './tracks'
import * as people from './people'
import * as activity from './activity'
import * as groups from './groups'
import * as study from './study'
import * as talk from './talk'
import * as circle from './circle'
import { late as lateNotices, push } from '../push'
import type { SocialPart, Table } from './table'

export const social: SocialPart = { ...account.social, ...laps.social, ...feeds.social, ...tracks.social, ...people.social, ...activity.social, ...groups.social }
export const community: Record<string, Table> = { ...study.community, ...talk.community, ...people.community }
export const more: Record<string, Table> = { ...account.more, ...laps.more, ...people.more, ...talk.more, ...circle.more, ...groups.more, ...tracks.more, ...study.more, undo: { ...talk.more.undo, ...study.more.undo }, push }
export const due: ((c: Ctx) => Promise<unknown>)[] = [...account.due, ...laps.due, ...feeds.due, ...tracks.due, ...people.due, ...activity.due, ...groups.due, ...study.due, ...talk.due, ...circle.due, lateNotices]
