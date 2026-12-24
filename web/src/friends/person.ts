// Who two files are from (WEB-288). A file proves nobody: it says a name, a handle and a helmet, and the handle follows the name, so two people called
// Dan say the same twice. The helmet is drawn at random when a profile is made, one of four thousand million: the three alike are one person. Name and
// handle alike under another helmet may be the same one in a new helmet or another Dan; one helmet under two names may be somebody who took another name.
// Neither is decided here: they stay two until the reader says so, and that can be taken back. Pure, no DOM.
export interface Sent { /** The post. */ id: string; /** The driver as the store has them: one for each handle and name (lapFile.ts driverOf), in the helmet that came first. */ author: { id: string; name: string; avatarSeed: number }; /** The helmet this file came with; not noted before WEB-288. */ seed?: number }
/** What the reader said: `raw` is the one called `as`; the same twice: it is nobody else. */
export type Said = ReadonlyMap<string, string>
/** Nobody had a name in that file: nothing says that two of them are one. */
const nameless = (author: string): boolean => author.startsWith('f:you:')
/** What a file says by itself. The plain id of its driver wherever the helmet is the one that id is known by. */
export const rawOf = ({ id, author, seed }: Sent): string => (nameless(author.id) ? `${author.id}#${id}` : seed === undefined || seed === author.avatarSeed ? author.id : `${author.id}#${seed}`)
export function whoOf(raw: string, said: Said): string {
  let is = raw
  for (let i = 0; i < 8; i++) { const next = said.get(is); if (!next || next === is) break; is = next }
  return is
}
export interface Doubt { /** Who this may be. */ as: string; name: string; why: 'helmet' | 'name' }
/** Whether this file's driver may be one who sent something before it. `before`: what came earlier. Null: there is nothing to ask, or it was answered. */
export function doubtOf(x: Sent, before: readonly Sent[], said: Said): Doubt | null {
  const raw = rawOf(x)
  if (nameless(x.author.id) || said.has(raw)) return null
  const face = x.seed ?? x.author.avatarSeed, others = before.filter((o) => !nameless(o.author.id) && whoOf(rawOf(o), said) !== raw)
  const named = others.find((o) => o.author.id === x.author.id), worn = others.find((o) => (o.seed ?? o.author.avatarSeed) === face), o = named ?? worn
  return o ? { as: whoOf(rawOf(o), said), name: o.author.name, why: named ? 'helmet' : 'name' } : null
}
/** The order in which one driver's laps were driven, as far as it is known: by the day, of the driving where both say it, else of the sending; then as they came. */
export interface When { drivenOn?: string; createdAt: number; /** When it was opened here. */ at: number }
export const earlier = (a: When, b: When): number => (a.drivenOn && b.drivenOn ? a.drivenOn.localeCompare(b.drivenOn) : 0) || a.createdAt - b.createdAt || a.at - b.at
