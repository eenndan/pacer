// What stands beside a lap file in the system's share sheet (WEB-287): who sent it, what is in it, and how it is opened. Pure.
import { lapTime } from '../app/format'

/** An address that only this machine or this house can open: it would lead a friend nowhere. */
export const atHome = (host: string): boolean => /^(localhost|.*\.(localhost|local|test|internal)|127\.[\d.]+|0\.0\.0\.0|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+|169\.254\.[\d.]+|\[.*\])$/i.test(host)
export interface Told { /** Whoever sends it. */ by: string; lapTimeS: number; /** 'laps': others' laps, sent back with what is said of them. */ is: 'lap' | 'answer' | 'laps'; /** Something is said over the laps. */ notes?: boolean }
export function shareWords({ by, lapTimeS, is, notes }: Told, at: Pick<Location, 'hostname' | 'origin' | 'pathname'>): string {
  const what = is === 'laps' ? `${by} ${notes ? 'looked at your laps and has notes for you' : 'sent you two laps to compare'}.` : `${by}, ${lapTime(lapTimeS)}. ${is === 'answer' ? 'Your turn.' : 'Can you beat it?'}`
  // For somebody who has never seen Pacer too (WEB-308): what opens it, and where that is, or whom to ask.
  return `${what} The file opens in Pacer, an app in the browser that compares laps: ${atHome(at.hostname) ? `there choose Create (Add video on a phone), then Open a lap file. If you don't have it, ask ${by}.` : `${at.origin}${at.pathname} (there choose Create (Add video on a phone), then Open a lap file).`}`
}
