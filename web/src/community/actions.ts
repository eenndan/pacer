// What can be done with a lap or a comparison (WEB-204): each is one file in actions/, `<name>.action.ts`. The send sheet lists them all, and a
// page may draw one by its id as a button of its own.
import type { IconName } from '../kit/icons'
import type { Attach, LapPost } from './types'

export interface Action {
  id: string
  label: string
  /** Its name over these laps, where that says more. */
  name?: (laps: readonly LapPost[]) => string
  icon: IconName
  order: number
  /** Whether it is offered for this. `laps`: those of it that are there, for a comparison the learner's first. */
  when: (what: Attach, laps: readonly LapPost[]) => boolean
  /** `from`: the button that asked. It may open a sheet of its own or go to a page. */
  run: (what: Attach, from: HTMLElement) => void | Promise<void>
}
const all = Object.values(import.meta.glob<Action>('./actions/*.action.ts', { eager: true, import: 'default' })).sort((a, b) => a.order - b.order)
export const actionsFor = (what: Attach, laps: readonly LapPost[]): Action[] => all.filter((a) => a.when(what, laps))
export const action = (id: string): Action | undefined => all.find((a) => a.id === id)

/** Opens the send sheet: on every lap, comparison and corner. */
export const openSend = (what: Attach, from: HTMLElement): Promise<void> => import('./SendSheet').then((m) => m.openSendSheet(what, from))
