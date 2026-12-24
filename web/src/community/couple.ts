// Two sample laps that show what a comparison is (WEB-260): the pair Home's card drives, asked for once by every picture of "two laps".
import { useEffect, useState } from 'preact/hooks'
import type { LapPost } from '../social/contracts'

let asked: Promise<[LapPost, LapPost] | null> | null = null
/** The quicker one first. */
export const couple = (): Promise<[LapPost, LapPost] | null> => (asked ??= import('../social/taste').then((m) => m.two()).catch((e) => { asked = null; console.warn('[couple]', e); return null }))
export function useCouple(): [LapPost, LapPost] | null {
  const [two, set] = useState<[LapPost, LapPost] | null>(null)
  useEffect(() => { let on = true; void couple().then((c) => { if (on) set(c) }); return () => void (on = false) }, [])
  return two
}
