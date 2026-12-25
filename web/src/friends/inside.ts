// What a lap file has in it, in words (WEB-308): read off the very laps, letter and films that are packed, never off the switches that asked for them.
// The sheet said "the video with its sound" of a file of 98 KB. The same words come out of a file that is read (check.ts holds the two to each other). Pure.
import type { SharedLap } from '../social/contracts'
import type { Letter, Person } from './letter'
import { and } from './names'

/** As writeLapFile takes it, and readLapFile gives it. */
export interface Packed { lap: SharedLap; letter?: Letter; clip?: Blob; other?: { clip?: Blob }; sound?: Blob }
type Who = Pick<Person, 'handle' | 'name'>
/** `heard`: whether a film has a sound. */
export async function insideOf(f: Packed, me: Who, heard: (clip: Blob) => Promise<boolean>): Promise<string[]> {
  const { lap, letter: l } = f, others = l?.others ?? [], all = [lap, ...others], x = l?.analysis, talk = l?.exchange
  const isMe = (p: Who) => p.handle === me.handle && p.name === me.name, own = isMe(lap.author), mine = others.filter((o) => isMe(o.author)), theirs = others.filter((o) => !isMe(o.author)), names = [...new Set(theirs.map((o) => o.author.name))]
  const film = async (b?: Blob): Promise<string> => (b ? (await heard(b) ? 'video with its sound' : 'video, which has no sound') : ''), first = await film(f.clip), second = await film(f.other?.clip), rest = mine.length - (second ? 1 : 0)
  // Somebody it is for, who says nothing in it and drove none of its laps: their name is in it all the same.
  const only = (talk?.people ?? []).filter((p, i) => !isMe(p) && !all.some((o) => o.author.name === p.name) && !talk!.turns.some((t) => t.by === i)).map((p) => `${p.name}'s`)
  return [
    'your name, handle and face', own ? '' : `${lap.author.name}'s lap, with their name and face`, 'the track, class and conditions',
    all.some((o) => o.setup?.kartType || o.setup?.tyres) ? 'the kart type and tyre age typed with it' : '', all.some((o) => o.setup?.weightKg !== undefined) ? 'your weight with the kart' : '',
    all.some((o) => o.telemetry?.g) ? 'lap time, line, speeds and g-forces' : 'lap time, line and speeds', lap.session ? 'the times of all laps that day' : '', all.some((o) => o.caption) ? 'the captions of its laps' : '',
    first && `the ${first}`, second && `your other lap, and its ${second}`, rest ? (rest > 1 || second ? `${rest} more of your laps, without video` : 'your other lap') : '',
    theirs.length ? `${and(names.map((n) => `${n}'s`))} ${theirs.length > 1 ? 'laps' : 'lap'}` : '',
    talk?.turns.length ? 'what was said before' : '', only.length ? `${and(only)} ${only.length > 1 ? 'names' : 'name'}` : '',
    x && (x.notes.length || x.text) ? (x.notes.some((n) => n.drawing || n.mark) ? 'your notes and drawings' : 'your notes') : '', x?.talk ? (f.sound ? 'your talk, with your voice' : 'your talk') : '',
    l?.note ? 'your note' : '', l?.drivenOn ? 'the day you drove it' : '', 'the day you send it',
  ].filter(Boolean)
}
/** What there is here beside it. `films`: whose, of each lap of the file that has one here, and whether it went with it. */
export interface Here { films: readonly { mine: boolean; went: boolean }[]; weight: boolean; day: boolean }
export function staysOf(f: Packed, here: Here): string[] {
  const left = here.films.filter((x) => !x.went), whose = left.every((x) => x.mine) ? 'your' : left.some((x) => x.mine) ? 'the' : 'their'
  return ['GPS positions', 'the recording and its name', left.length ? `${whose} ${left.length > 1 ? 'videos' : 'video'}` : '',
    here.weight && ![f.lap, ...f.letter?.others ?? []].some((o) => o.setup?.weightKg !== undefined) ? 'your weight' : '', here.day && !f.letter?.drivenOn ? 'the day you drove it' : ''].filter(Boolean)
}
