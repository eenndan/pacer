// The way to the send sheet (WEB-204), apart from the list of what can be done there (actions.ts): every card has this one, and that
// list brings duels, reviews and analyses with it (WEB-348).
import type { Attach } from './types'

/** Opens the send sheet: on every lap, comparison and corner. `words`: what stands in the message to begin with, to be changed before it goes. */
export const openSend = (what: Attach, from: HTMLElement, words?: string): Promise<void> => import('./SendSheet').then((m) => m.openSendSheet(what, from, words))
