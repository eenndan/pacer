// NotHerePage.tsx, for the pages that hope never to show it (WEB-348): its picture and its styles come when there is something to say.
import type { GoneProps } from './NotHerePage'
import { Later } from './ui'

const gone = () => import('./NotHerePage')
export const NotHere = (props: GoneProps) => <Later load={gone} with={props} />
