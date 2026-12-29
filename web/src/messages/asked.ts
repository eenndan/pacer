// A question in a conversation of two that the reader has read and not answered (SRV-97.9): in the list it looked like one that was settled. By its own mark alone, and not by one in an address, nor in what an answer quotes first (reviews/tell.tsx): what is no question asks for nothing. Pure.
import type { Thread } from '../community/types'

export const asked = (t: Thread): boolean => !t.group && !t.request && !t.sample && !!t.last && !t.last.mine && !t.last.deleted && !t.last.reacted?.mine && /\?/.test(t.last.text.replace(/^“[^”]*”/, '').replace(/\S+:\/\/\S+/g, ''))
