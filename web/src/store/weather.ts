// What the weather was, into the recording's own record (WEB-172), by one press where it matters: beside a day it cannot be held against, or as a lap of it is posted (SRV-97.24). The rest of the record stays.
import { type Diary, tidy } from '../analysis/diary'
import type { Session } from '../contracts'
import { change } from './db'
import { listSessions, type SessionRecord } from './sessions'

export async function weatherWas(s: Session, conditions: NonNullable<Diary['conditions']>): Promise<void> {
  const wall = s.stats?.report?.wall, rec = wall ? (await listSessions()).find((r) => r.wall === wall) : undefined
  if (!rec) return
  await change(['sessions'], [['sessions', rec.id]], (was?: SessionRecord) => (was ? [{ store: 'sessions' as const, put: { ...was, diary: tidy({ ...was.diary, conditions }, Date.now())! } }] : []))
  dispatchEvent(new Event('pacer-diary'))
}
