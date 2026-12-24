// One question, one answer, by its number (WEB-205): the page's side is ask.ts.

import { type Asks, answer } from '../social/cornerAsk'
import type { CompareAnswer, CompareAsk } from './types'
import { compareMany } from './work'

export interface Asked { id: number; q: CompareAsk }
export interface Said { id: number; answer?: CompareAnswer; error?: string }

onmessage = ({ data }: MessageEvent<Asked | Asks>) => {
  if (!('id' in data)) return postMessage(answer(data))   // social/askCorners.ts
  const { id, q } = data
  try {
    postMessage({ id, answer: compareMany(q) } satisfies Said)
  } catch (e) {
    postMessage({ id, error: e instanceof Error ? e.message : String(e) } satisfies Said)
  }
}
