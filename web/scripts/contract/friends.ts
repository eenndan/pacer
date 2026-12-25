// Laps, words and voices that go from friend to friend in files (WEB-298): the sheet of "Send to a friend" itself, over a real store. What the file
// has in it must be what the sheet says, and nothing of anybody the reader blocked, or whom the file is not for.
import { reader } from '../../src/community/reader'
import { collection, dump } from '../../src/community/store'
import { openSendFriend, type ToSend } from '../../src/friends/SendFriend'
import type { Exchange, Turn } from '../../src/friends/exchange'
import type { Letter, Person } from '../../src/friends/letter'
import { letterOf, noteAnswered, sentLaps } from '../../src/friends/letters'
import { TALKS, dropFromTalks, noteSent, othersIn, talk, talks, turnSound, type KeptTalk } from '../../src/friends/talks'
import { api } from '../../src/social/api'
import type { LapPost, SharedLap, SocialApi } from '../../src/social/contracts'
import { putSound, soundOf } from '../../src/talk/keep'
import { insideOf, type Packed } from '../../src/friends/inside'
import { heard, openLapFile, readLapFile, writeLapFile } from '../../src/social/lapFile'
import { lapsOf, ok, same, sharing } from './suite'
import type { Target } from './targets'

const id = (k: 't' | 'x', n: number): string => `${k}-${n.toString(16).padStart(32, '0')}`
const who = (name: string, avatarSeed: number): Person => ({ handle: name.toLowerCase(), name, avatarSeed })
const BOB = who('Bob', 2), CARL = who('Carl', 3), MIA = who('Mia', 4)
/** `lap` as `p` drove it: a clock of its own, so that it is no other. */
const of = (lap: SharedLap, p: Person, k: number, more: Partial<SharedLap> = {}): SharedLap => {
  const { session: _, clip: __, setup: ___, ...l } = lap, t = (v: number[]) => v.map((x, i) => (i && i < v.length - 1 ? x + k / 1000 : x))
  return { ...l, author: p, caption: '', trace: { ...l.trace, t: t(l.trace.t) }, ...(l.telemetry ? { telemetry: { ...l.telemetry, t: t(l.telemetry.t) } } : {}), ...more }
}
const file = async (lap: SharedLap, letter?: Letter): Promise<File> => new File([await writeLapFile({ lap, ...(letter ? { letter } : {}) })], 'a.pacerlap')
async function opened(lap: SharedLap, letter?: Letter): Promise<{ hash: string; by: string }> { const r = await openLapFile(await file(lap, letter)); if ('line' in r) throw new Error(r.line); return r }
const until = async <T,>(f: () => T | null | undefined | false, what: string): Promise<T> => { for (let i = 0; i < 400; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 25)) } throw new Error(`never: ${what}`) }
/** The sheet as it opens, its switches put as asked, and the file it saves. */
async function sent(what: ToSend, put: Record<string, boolean> = {}): Promise<{ says: string; talk: string; made: { lap: SharedLap; letter: Letter; text: string } }> {
  let bytes: Blob[] = []
  ;(window as { showSaveFilePicker?: unknown }).showSaveFilePicker = async () => ({ name: 'x.pacerlap', createWritable: async () => new WritableStream({ start: () => { bytes = [] }, write: (b: BlobPart) => void bytes.push(new Blob([b])) }) })
  const done = openSendFriend(null, what), form = await until(() => document.querySelector<HTMLFormElement>('form.save'), 'the sheet')
  const save = () => [...form.querySelectorAll<HTMLButtonElement>('.save-go button')].find((b) => b.textContent!.startsWith('Save file'))!
  await until(() => !save().disabled, 'a file')
  for (const [name, on] of Object.entries(put)) {
    const b = [...form.querySelectorAll<HTMLButtonElement>('[role=switch]')].find((x) => x.textContent!.startsWith(name))
    if (!b) throw new Error(`no switch ${name}`)
    if ((b.ariaChecked === 'true') !== on) { b.click(); await new Promise((r) => setTimeout(r, 100)) }
  }
  await until(() => !save().disabled, 'a file, as asked')
  const says = form.querySelector('.save-says')!.textContent!, talk = form.querySelector('.save-talk')?.textContent ?? ''
  save().click()
  const end = await until(() => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Done') ?? document.querySelector('.soc-err'), 'it is saved')
  if (!(end instanceof HTMLButtonElement)) throw new Error(end.textContent!)
  end.click()
  await done
  await until(() => !document.querySelector('form.save, .save-ok'), 'the sheet goes')
  const f = new Blob(bytes), got = await readLapFile(f), read = `In it ${(await insideOf(got as Packed, (await api.me())!, heard)).join(', ')}.`
  ok(says.startsWith(read), `the sheet says "${says}", the file has "${read}"`)   // of every file these cases make (WEB-308)
  return { says, talk, made: { lap: got.lap as SharedLap, letter: got.letter as Letter, text: await f.text() } }
}
const turn = (n: number, by: number, note: string, more: Partial<Turn> = {}): Turn => ({ id: id('t', n), by, at: Date.UTC(2026, 11, 20), note, ...more })
const said = (people: Person[], turns: Turn[], n = 1): Exchange => ({ id: id('x', n), turn: id('t', 100 + n), people, turns })

type Run = (api: SocialApi, target: Target) => Promise<string>
/** The app's own client and a lap of mine; the pages over it know no other. */
async function begun(): Promise<{ mine: LapPost; second: LapPost; lap: SharedLap }> {
  const like = (await lapsOf(api))[0]!
  await api.signIn({ handle: 'dan', name: 'Dan', avatarSeed: 1 })
  const mine = await sharing(api, like, 50, { caption: '' }), second = await sharing(api, like, 51, { caption: 'my own words' })
  return { mine, second, lap: (await api.exportPost(mine.id)).lap }
}
const here = (t: Target): string | null => (t.own && t.records ? null : 'SKIP: the target has no pages')

export const friends: Record<string, Run> = {
  async 'files: nothing of whom I blocked'(_, target) {
    const no = here(target)
    if (no) return no
    const { mine, lap } = await begun(), DAN = who('Dan', 1)
    await opened(of(lap, BOB, 1), { note: 'And you?', others: [of(lap, CARL, 2)], exchange: said([DAN, CARL, BOB], [turn(1, 1, 'Carl was here', { lap: 1 }), turn(2, 0, 'Said by no Dan of mine')]) })
    const bob = (await sentLaps()).find((f) => f.lap.author.name === 'Bob')!.lap
    // A turn that a file says is mine, and that I never sent, is not "You".
    const first = await sent({ post: mine, vs: bob, reply: bob }, { 'The talk so far': true })
    ok(/Carl was here/.test(first.talk) && !/You.{0,3}“Said by no Dan/.test(first.talk), `the sheet: ${first.talk}`)
    ok(first.made.text.includes('Carl was here'), 'what Carl said goes, while he is no stranger')
    const carl = (await sentLaps()).find((f) => f.lap.author.name === 'Carl')!.lap
    // Carl looks at a lap of Mia's too, and says so in a letter of his own.
    const mias = (await opened(of(lap, MIA, 4), { note: 'Carl on Mia', from: CARL, others: [of(lap, BOB, 1)] }), (await sentLaps()).find((f) => f.lap.author.name === 'Mia')!.lap)
    same((await letterOf(mias.id))?.note, 'Carl on Mia', 'his letter')
    await api.block(carl.author.handle)
    same([await letterOf(mias.id), JSON.stringify(await sentLaps()).includes('Carl')], [null, false], 'his letter, once he is blocked')
    const k = (await talks()).find((x) => x.turns.some((t) => t.note === 'And you?'))!
    same([k.turns.some((t) => t.note === 'Carl was here'), othersIn(k, (await api.me())!).map((p) => p.name), (await talk(k.talk))!.people.some((p) => p.name === 'Carl')], [false, ['Bob'], false], 'the talk, once he is blocked')
    const after = await sent({ post: mine, vs: bob, reply: bob, talk: k }, { 'The talk so far': true })
    same([/Carl/.test(after.says + after.talk), /Carl/i.test(after.made.text)], [false, false], 'the sheet and the file, once he is blocked')
    await api.block(carl.author.handle, false)
    ok((await talk(k.talk))!.turns.some((t) => t.note === 'Carl was here'), 'unblocked, he is back')
    return 'what a blocked person said is on no page and in no file, and is there again once they are not; words in my name are not mine'
  },
  async 'files: only whom they are for'(_, target) {
    const no = here(target)
    if (no) return no
    const { mine, second, lap } = await begun()
    await opened(of(lap, BOB, 1, { caption: 'Bob wrote this' }))
    const bob = (await sentLaps())[0]!.lap
    // To Carla, about my lap beside Bob's: his lap is off, and so is he.
    const alone = await sent({ post: mine, vs: bob, to: ['Carla'], analysis: null })
    same([/Bob/.test(alone.says), /bob/i.test(alone.made.text)], [false, false], 'a file that says nothing of Bob')
    const both = await sent({ post: mine, vs: bob, to: ['Carla'], analysis: null }, { "Bob's lap": true })
    same([/Bob's lap/.test(both.says), both.made.letter.exchange!.people.map((p) => p.name)], [true, ['Dan', 'Bob']], 'a file with his lap')
    // The words on another lap leave only where the sheet says so.
    ok(both.made.text.includes('Bob wrote this') === /caption/.test(both.says), `a caption: ${both.says}`)
    const own = await sent({ post: mine, vs: second, analysis: null })
    ok(own.made.text.includes('my own words') === /caption/.test(own.says), `my other lap's caption: ${own.says}`)
    const chip = await sent({ post: second, vs: null, analysis: null })
    ok(chip.made.text.includes('my own words') && /the caption/.test(chip.says), 'the caption of the lap itself')
    return 'a friend whose lap stays here is not named; each caption that goes is said'
  },
  async 'files: another name and a lap that is gone'(_, target) {
    const no = here(target)
    if (no) return no
    const { mine, second, lap } = await begun(), ref = `f-${'c'.repeat(32)}`
    await opened(of(lap, BOB, 1), { note: 'Yours?', others: [] })
    const bob = (await sentLaps())[0]!.lap
    await sent({ post: mine, vs: bob, reply: bob })
    await api.updateMe({ handle: 'daniel', name: 'Daniel' })
    const k = (await talks())[0]!, me = (await api.me())!
    same(othersIn(k, me).map((p) => p.name), ['Bob'], 'the others, under my new name')
    // An answer to a lap that I deleted since.
    await noteSent(ref, second.id)
    await api.remove(second.id)
    const r = await opened(of(lap, MIA, 3), { note: 'Quicker', others: [], answers: ref })
    ok(!r.hash.includes(second.id), `an answer goes to a lap that is not here: ${r.hash}`)
    const mia = (await sentLaps()).find((f) => f.lap.author.name === 'Mia')!.lap
    same((await letterOf(mia.id))!.answers, undefined, 'what it answers')
    // All that is mine goes: my lap times beside theirs too.
    await noteAnswered(bob.id, 50)
    await api.removeAll()
    const left = JSON.stringify((await dump()).filter((x) => x.c.startsWith('friend-')))
    same([/sentMs/.test(left), (await sentLaps()).length, (await reader()).posts.some((p) => p.mine)], [false, 2, false], 'after "Delete everything I shared"')
    return 'my old name is no second person; a deleted lap is answered by none; my times go with my laps, and what friends sent stays'
  },
  async 'files: a lap deleted as another tab opens a file'(_, target) {
    const no = here(target)
    if (no || !target.hold) return no ?? 'SKIP: the target cannot hold a client'
    const { lap } = await begun(), x = said([BOB, MIA], [turn(1, 1, 'First', { lap: 1 })])
    await opened(of(lap, BOB, 1), { note: 'One', others: [of(lap, MIA, 2)], exchange: x })
    const mia = (await sentLaps()).find((f) => f.lap.author.name === 'Mia')!.lap, r = await reader(), h = target.hold('records'), going = dropFromTalks(r, mia.id)
    await h.reached
    await opened(of(lap, BOB, 1), { note: 'Two', others: [of(lap, MIA, 2)], exchange: { ...x, turn: id('t', 777) } })
    h.go()
    await going
    const k = (await talks())[0]!
    same([k.turns.map((t) => t.note).sort(), k.turns.some((t) => t.lap === mia.id)], [['First', 'One', 'Two'], false], 'the talk, once both are done')
    return 'what the other tab took in stays, and the lap is out of the talk'
  },
  async 'files: a voice in two talks'(_, target) {
    const no = here(target)
    if (no) return no
    const { mine, second, lap } = await begun()
    await opened(of(lap, BOB, 1))
    await opened(of(lap, MIA, 2))
    const [bob, mia] = ['Bob', 'Mia'] as const, all = await sentLaps(), at = (n: string) => all.find((f) => f.lap.author.name === n)!.lap.id, r = await reader(), kept = collection<KeptTalk>(TALKS)
    // What I said over two laps of mine, sent on in a talk with Bob and in one with Mia.
    const words = { id: id('t', 5), by: 0, at: 1, note: '', mine: true as const, analysis: { title: 'C1', text: '', a: mine.id, b: second.id, notes: [], talk: { v: 1, ms: 9, events: [], words: '', sound: 'audio/webm' } as never } }
    for (const [n, who_] of [[1, bob], [2, mia]] as const) await kept.put({ id: `${r.id}|${id('x', n)}`, by: r.id, at: n, talk: id('x', n), people: [who('Dan', 1), BOB], turns: [words, { id: id('t', 50 + n), by: 1, at: 1, note: 'x', lap: at(who_) }] })
    await putSound(turnSound(words.id), r.id, new Blob(['a voice']))
    await dropFromTalks(r, at(bob))
    same([!!(await talk(id('x', 1))), !!(await talk(id('x', 2))), await (await soundOf(turnSound(words.id)))?.text()], [false, true, 'a voice'], "Bob's lap deleted")
    await dropFromTalks(r, at(mia))
    same(await soundOf(turnSound(words.id)), null, "and Mia's")
    return 'a voice goes with the last talk that has it'
  },
  async 'files: a talk that never ends'(_, target) {
    const no = here(target)
    if (no) return no
    const { lap } = await begun()
    // The same talk again and again, with eight new people each time.
    for (let n = 0; n < 30; n++) await opened(of(lap, BOB, 1), { note: `Again ${n}`, others: [], exchange: { ...said(Array.from({ length: 8 }, (_, i) => who(`P${n}x${i}`, i)), [turn(1000 + n, 0, 'x')]), turn: id('t', 2000 + n) } })
    const k = (await talks())[0]!
    ok(k.people.length <= 100 && k.turns.every((t) => k.people[t.by]), `${k.people.length} people in one talk`)
    same(k.people[k.turns.at(-1)!.by]!.name, 'Bob', 'who spoke last')
    return `60 files, ${k.people.length} people`
  },
}
