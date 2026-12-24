// One question, one answer, by its number (WEB-205): the page's side is ask.ts.

import type { CompareAnswer, CompareAsk } from './types'
import { compareMany } from './work'

export interface Asked { id: number; q: CompareAsk }
export interface Said { id: number; answer?: CompareAnswer; error?: string }

onmessage = ({ data: { id, q } }: MessageEvent<Asked>) => {
  try {
    postMessage({ id, answer: compareMany(q) } satisfies Said)
  } catch (e) {
    postMessage({ id, error: e instanceof Error ? e.message : String(e) } satisfies Said)
  }
}
