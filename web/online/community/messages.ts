// Stands in for src/community/api/messages.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/messages'
import { lend } from '../laid'
import { ask } from '../wire'

export * from '../../src/community/api/messages'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/messages/${name}`, args)) as unknown as (typeof own)[K]
export const threads = q('threads')
export const thread = q('thread')
export const messages = q('messages')
export const startThread = q('startThread')
export const nameThread = q('nameThread')
export const addToThread = q('addToThread')
const say = q('send')
export const send: typeof own.send = async (id, d) => { const m = await say(id, d); if (d.attach?.kind === 'compare') lend(d.attach.b, d.attach.a); return m }
export const reactToMessage = q('reactToMessage')
export const readThread = q('readThread')
export const muteThread = q('muteThread')
export const leaveThread = q('leaveThread')
export const answerRequest = q('answerRequest')
export const unreadThreads = q('unreadThreads')
/** Who writes is told as it happens (../typing.ts); nobody is known to before. */
export const writing: typeof own.writing = async () => null
/** Answers with how to bring it back: the server can for a few minutes. */
export const unsend: typeof own.unsend = async (id) => { await ask('more/undo/unsend', [id]); return () => ask<void>('more/undo/resend', [id]) }
