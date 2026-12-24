// 4 Messages (community.md §4.4). Collections: `threads`, `messages`, `thread-read`.
import type { Message, MessageDraft, Page, Reacted, Reaction, Thread } from '../types'
import { soon } from './stub'

/** The last spoken in first; requests are among them, marked. */
export const threads = (_cursor?: string | null): Promise<Page<Thread>> => Promise.resolve({ items: [], next: null })
export const thread = (_id: string): Promise<Thread> => soon()
/** Newest first. */
export const messages = (_threadId: string, _cursor?: string | null): Promise<Page<Message>> => Promise.resolve({ items: [], next: null })
/** The thread with exactly these people: the one there is, or a new one. */
export const startThread = (_handles: string[], _key?: string): Promise<Thread> => soon()
export const send = (_threadId: string, _m: MessageDraft): Promise<Message> => soon()
export const unsend = (_messageId: string): Promise<void> => soon()
export const reactToMessage = (_id: string, _what: Reaction | null): Promise<Reacted> => soon()
export const readThread = (_id: string, _at: number): Promise<void> => soon()
export const muteThread = (_id: string, _on = true): Promise<void> => soon()
export const leaveThread = (_id: string): Promise<void> => soon()
export const answerRequest = (_id: string, _accept: boolean): Promise<void> => soon()
/** Threads with something unread: the count on the navigation. */
export const unreadThreads = (): Promise<number> => Promise.resolve(0)
