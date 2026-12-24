// What can be done with a lap or a comparison (WEB-204): each is one file in actions/, `<name>.action.ts`. The send sheet lists them all, and a
// page may draw one by its id as a button of its own.
import type { Attach } from './types'

export interface Action {
  id: string
  label: string
  /** A name of web/src/kit's icons. */
  icon: string
  order: number
  /** Whether it is offered for this. */
  when: (what: Attach) => boolean
  /** `from`: the button that asked. It may open a sheet of its own or go to a page. */
  run: (what: Attach, from: HTMLElement) => void | Promise<void>
}
const all = Object.values(import.meta.glob<Action>('./actions/*.action.ts', { eager: true, import: 'default' })).sort((a, b) => a.order - b.order)
export const actionsFor = (what: Attach): Action[] => all.filter((a) => a.when(what))
export const action = (id: string): Action | undefined => all.find((a) => a.id === id)

/** Opens the send sheet: on every lap, comparison and corner. */
export const openSend = (what: Attach, from: HTMLElement): Promise<void> => import('./SendSheet').then((m) => m.openSendSheet(what, from))
