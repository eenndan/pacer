// The writing of words for `localApi.ts` (WEB-117): what a comment or a caption may be, whom it names, and the changes the store is
// to make when one is edited, deleted or brought back. Its own chunk: Home only reads.

import { lapEdit, meanwhile } from './meanwhile'
import { CAPTION_MAX, COMMENT_MAX, CONDITIONS, SocialError, UNDO_S, VEHICLE_CLASSES, type Comment, type LapPost, type PostEdit, type User, type ProfileDraft } from './contracts'
import { has, invented, type KeptComment, type KeptPost, type Named, type Op, type State } from './localApi'
import { matches } from './maths'
import { handlesIn } from './mention'
import { plainText } from './outside'
import { changed, sameSetup, unweighed } from './setup'
export { changed }

/** What was typed, as it is kept (WEB-162). */
export const typed = (s: string, most: number): string => plainText(s.trim().slice(0, most))

type SignedIn = State & { me: User }
/** How many names are offered while one is typed. */
const OFFERED = 5

/** Somebody who is here, and not only in a file, with no block between them and the reader. */
const known = (s: SignedIn, u: User): boolean => !s.friends.includes(u) && !has(s.acts.block, s.me.id, u.id) && !has(s.acts.block, u.id, s.me.id)

/** Whom `text` names: those in `was` as they were, anybody else from now on. */
export function names(s: SignedIn, text: string, was: Named[] = []): { mentions?: Named[] } {
  const mentions = handlesIn(text).flatMap((handle): Named[] => {
    const kept = was.find((n) => n.handle === handle), u = kept ? null : s.people.find((p) => p.handle === handle)
    if (kept) return [kept]
    return u && known(s, u) ? [{ handle, id: u.id, at: was.find((n) => n.id === u.id)?.at ?? Date.now() }] : []
  })
  return mentions.length ? { mentions } : {}
}

export function mentionable(s: SignedIn, text: string): User[] {
  const follows = (u: User) => (has(s.acts.follow, s.me.id, u.id) ? 1 : 0)
  return s.people.flatMap((u) => {
    const m = Math.max(matches(u.handle, text), matches(u.name, text))
    return m && u.id !== s.me.id && known(s, u) && !has(s.acts.mute, s.me.id, u.id) ? [{ u, m }] : []
  }).sort((a, b) => follows(b.u) - follows(a.u) || b.m - a.m || a.u.name.localeCompare(b.u.name)).slice(0, OFFERED).map(({ u }) => u)
}

export function checked(text: string): string {
  const said = plainText(text)
  if (!said || said.length > COMMENT_MAX) throw new SocialError('invalid', `A comment is 1 to ${COMMENT_MAX} characters.`)
  return said
}
export function mayComment({ commentsFor, author }: LapPost): void {
  if (commentsFor) throw new SocialError('forbidden', commentsFor === 'nobody' ? `${author.name} takes no comments.` : `Only ${author.name}'s followers can comment.`)
}

/** A profile as its form was sent, over the one there is (server/src/domains/account.ts `keepProfile`). */
export const profileOf = (d: ProfileDraft, was: User): ProfileDraft => (d.was ? { handle: was.handle, name: was.name, ...meanwhile(d, was as Partial<Record<keyof ProfileDraft, unknown>>, { handle: 'the username', name: 'the name', bio: 'the bio', avatarSeed: 'the helmet', homeTrackId: 'the home track', vehicleClass: 'the class', kart: 'kart and engine' }) } : d)

export function editComment(s: SignedIn, c: Comment, p: LapPost, text: string, began?: string): Op[] {
  const said = checked(text)
  // What an invented driver said is in no record (`as`): there is nothing to change.
  if (c.author.id !== s.me.id || invented(c.id)) throw new SocialError('forbidden', 'Only its writer can change a comment.')
  mayComment(p)
  if (began !== undefined && said !== c.text) meanwhile({ text: said, was: { text: began } }, { text: c.text }, { text: 'the comment' })
  return said === c.text ? [] : [{ edit: [`comment:${c.id}`, ({ comment: { mentions, ...was }, ...r }: { id: string; comment: KeptComment }) =>
    ({ ...r, comment: { ...was, text: said, editedAt: Date.now(), ...names(s, said, mentions) } })] }]
}
export function deleteComment({ me }: SignedIn, c: Comment, p: LapPost): Op[] {
  if (c.author.id !== me.id && p.author.id !== me.id) throw new SocialError('forbidden', "Only its writer, or the lap's author, can delete a comment.")
  return [{ put: { id: `gone:${c.id}`, gone: c.postId, by: me.id, at: Date.now() } }]
}
export function restoreComment({ me, gone, buried, posts }: SignedIn, id: string): Op[] {
  const g = gone.get(id)
  // Nor where it would not be seen again (WEB-132): its lap closed meanwhile, or what it answers deleted.
  if (g?.by !== me.id || Date.now() - g.at > UNDO_S * 1000 || !buried.has(id) || !posts.some((p) => p.id === g.gone)) throw new SocialError('not-found', "That comment can't be brought back any more.")
  return [{ del: `gone:${id}` }]
}

/** The reader's weight off every lap they shared (WEB-292); no lap is marked as edited for it, or the mark would tell that there was one. */
export const weighed = (s: Pick<State, 'own' | 'recs'>): LapPost[] => { const kept = new Set(s.recs.flatMap((r) => ('post' in r ? r.post.id : []))); return s.own.filter((p) => p.setup?.weightKg !== undefined && kept.has(p.id)) }
export const unweigh = (s: SignedIn): Op[] => weighed(s).map((p) => ({ edit: [`post:${p.id}`, (r: { id: string; post: KeptPost }) => {
  const { setup, ...post } = r.post, left = unweighed(setup)
  return { ...r, post: { ...post, ...(left ? { setup: left } : {}) } }
}] }))

export function editPost(s: SignedIn, id: string, asked: PostEdit): Op[] {
  const p = s.own.find((x) => x.id === id), { caption, vehicleClass, conditions, setup, ...more } = lapEdit(asked, { caption: p?.caption, vehicleClass: p?.vehicleClass, conditions: p?.conditions, setup: { kartType: null, tyres: null, weightKg: null, ...p?.setup } })
  if (Object.keys(more).length || (vehicleClass && !VEHICLE_CLASSES.includes(vehicleClass)) || (conditions && !CONDITIONS.includes(conditions))) {
    throw new SocialError('invalid', 'Only the caption, the class, the conditions and the setup of a lap can be changed.')
  }
  if (setup !== undefined) changed(undefined, setup)   // refused before anything is written
  return [{ edit: [`post:${id}`, (r: { id: string; post: KeptPost }) => {
    const { mentions, setup: had, ...was } = r.post, has_ = setup ? changed(had, setup) : had, now = { caption: caption === undefined ? was.caption : typed(caption, CAPTION_MAX), vehicleClass: vehicleClass ?? was.vehicleClass, conditions: conditions ?? was.conditions }
    if (now.caption === was.caption && now.vehicleClass === was.vehicleClass && now.conditions === was.conditions && sameSetup(has_, had)) return r
    // Who may not see the weight is not told that it changed.
    const told = now.caption !== was.caption || now.vehicleClass !== was.vehicleClass || now.conditions !== was.conditions || !sameSetup(unweighed(has_), unweighed(had))
    const tagged = now.vehicleClass !== was.vehicleClass || now.conditions !== was.conditions
    return { ...r, post: { ...was, ...now, ...(has_ ? { setup: has_ } : {}), first: was.first ?? was.vehicleClass, ...(tagged ? { tags: [...was.tags ?? [], [Date.now(), was.vehicleClass, was.conditions]] } : {}), ...(told ? { editedAt: Date.now() } : {}), ...names(s, now.caption, mentions) } }
  }] }]
}
