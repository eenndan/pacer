// What goes over the wire between httpApi.ts and server.ts (WEB-146): a question and its answer as JSON text, and the bytes in
// them (a clip, a poster) beside the text, as the parts of a form. The contract suite's 'local-over-json' target sends every
// call through this pair without a network, 'reference' with one.

import type { SocialApi } from '../../src/social/contracts'

/** Every address of the server is under this one. size.mjs looks for it in what ships: none of this may be there. */
export const PATH = '/pacer-reference/'

/** Every method there is, and whether it changes anything: a new one fails the type check here until it is named. */
export const METHODS: Record<keyof SocialApi, 'reads' | 'writes'> = {
  feed: 'reads', search: 'reads', activity: 'reads', unread: 'reads', seen: 'writes', records: 'reads', recordBook: 'reads', tracks: 'reads', trackPages: 'reads', track: 'reads', renameTrack: 'writes',
  trackLaps: 'reads', leaderboard: 'reads', regulars: 'reads', lapClocks: 'reads', explore: 'reads', user: 'reads', versus: 'reads', progress: 'reads', userLaps: 'reads', userFront: 'reads', follow: 'writes', post: 'reads',
  telemetry: 'reads', like: 'writes', comments: 'reads', comment: 'writes', editComment: 'writes', deleteComment: 'writes', restoreComment: 'writes', likeComment: 'writes', mentionable: 'reads',
  save: 'writes', saved: 'reads', lesson: 'reads', tryCorner: 'writes', lessons: 'reads', share: 'writes', setMedia: 'writes', editPost: 'writes', weighed: 'reads', unweigh: 'writes', setVisibility: 'writes', exportPost: 'reads',
  importPost: 'writes', myLaps: 'reads', remove: 'writes', removeAll: 'writes', mute: 'writes', block: 'writes', rival: 'writes', rivals: 'reads', goals: 'reads', setGoal: 'writes', dropGoal: 'writes',
  learnFrom: 'reads', standing: 'reads', clubs: 'reads', club: 'reads', makeClub: 'writes', joinClub: 'writes', challenges: 'reads', challenge: 'reads', makeChallenge: 'writes', dropChallenge: 'writes', editClub: 'writes', closeClub: 'writes', editChallenge: 'writes', closeChallenge: 'writes', hideGroup: 'writes', hiddenGroups: 'reads',
  challengesOf: 'reads', hidden: 'reads', report: 'writes', reports: 'reads', unreport: 'writes', privacy: 'reads', setPrivacy: 'writes', me: 'reads', updateMe: 'writes', signIn: 'writes', signOut: 'writes',
}

/** The ids of laps the reader may see no more (gone.ts), by the lists they are gone from. Never whose doing it was. */
export interface Gone { all: string[]; feed: string[]; following: string[] }

/** Arguments by their place: JSON has no `undefined`, and a `null` in its stead is another question (`comment(id, text, undefined, key)`). */
export const placed = (args: readonly unknown[]): Record<string, unknown> => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined))
export const inPlace = (o: Record<string, unknown>): unknown[] => Object.entries(o).reduce<unknown[]>((all, [i, v]) => { all[+i] = v; return all }, [])

export function pack(v: unknown): string | FormData {
  const parts: Blob[] = [], text = JSON.stringify(v, (_, x: unknown) => (x instanceof Blob ? { $blob: parts.push(x) - 1 } : x))
  if (!parts.length) return text
  const form = new FormData()
  form.append('json', text)
  parts.forEach((b, i) => form.append(`blob${i}`, b))
  return form
}
export async function unpack(r: Request | Response): Promise<unknown> {
  if (!r.headers.get('content-type')?.startsWith('multipart/')) return JSON.parse(await r.text())
  const form = await r.formData()
  return JSON.parse(String(form.get('json')), (_, x: { $blob?: number } | null) => (x && typeof x === 'object' && x.$blob !== undefined ? form.get(`blob${x.$blob}`) : x))
}
