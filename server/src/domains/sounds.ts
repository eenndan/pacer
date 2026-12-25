// Who may hear a talk's sound: whoever may see what it belongs to. `kind`: 'analysis', 'message', 'review'.
import type { Ctx } from '../ctx'
import { hears } from './talk/messages'

export async function mayHear(c: Ctx, kind: string, id: string): Promise<boolean> { return kind === 'message' && hears(c, id) }
