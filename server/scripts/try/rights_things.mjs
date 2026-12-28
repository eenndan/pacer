// Who sees what of all that is not a lap (SRV-91; the laps: rights.mjs): comparisons, collections, messages, days, reviews, duels, drafts and addresses, each with a word of its own
// in it, against every question that is read, for seven readers. Among them one who was in the group, the day and the club and has left, one who followed and was blocked, and the browser of an
// account that is closed. A word that is not theirs is in no answer, and an id that is not theirs is answered as one that never was.
import { readFileSync } from 'node:fs'
import { as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), name = (x) => `rtt_${x}_${run}`, WHO = ['author', 'fan', 'other', 'left', 'shut', 'gone'], [author, fan, other, left, shut, leaving] = await Promise.all(WHO.map((x) => as(name(x)))), stranger = await as()
// Closed further down; asked with what its browser still has.
const gone = await as(undefined, leaving.cookie())
const people = { stranger, fan, other, left, shut, gone, author }, given = await sampleDrive(), word = (x) => `${x}word${run}`, HOUR = 36e5, DAY = 864e5
const share = (who, more = {}) => who.ask('social/share', { track: { name: `Things ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
await Promise.all([fan, shut, leaving].map((p) => p.ask('social/follow', name('author')))); await Promise.all(['fan', 'other', 'left'].map((x) => author.ask('social/follow', name(x)))); await Promise.all([other, left].map((p) => p.ask('social/follow', name('author'))))
const lap = await share(author), next = await share(author), his = await share(other, { track: { id: lap.track.id } }), track = lap.track.id
await share(left, { track: { id: track } })

/** What is there: its word, who may read it, and its id, by the part that knows it. */
const things = [], add = (what, id, may, part) => things.push({ what, id, may: [...may, 'author'], part, says: word(what) }), ALL = Object.keys(people), KNOWN = ALL.filter((x) => x !== 'shut'), FOLLOW = ['fan', 'other', 'left']
for (const [visibility, may] of [['public', KNOWN], ['followers', FOLLOW], ['private', []]]) {
  add(`an-${visibility}`, (await author.ask('community/analyses/postAnalysis', { a: lap.id, b: next.id, title: word(`an-${visibility}`), text: '', notes: [], visibility })).id, may, 'analyses')
  const id = (await author.ask('community/collections/putCollection', { title: word(`set-${visibility}`), about: '', visibility })).id
  await author.ask('community/collections/collect', id, lap.id, true, 'kept')
  add(`set-${visibility}`, id, may, 'collections')
}
const M = 'community/messages/', two = await author.ask(`${M}startThread`, [name('other')]), group = await author.ask(`${M}startThread`, ['other', 'left', 'shut'].map(name)), say = (t, x) => author.ask(`${M}send`, t.id, { text: word(x) })
const m2 = await say(two, 'two'), before = await say(group, 'before')
add('two', two.id, ['other'], 'messages'); add('two', m2.id, ['other'], 'messages')
await Promise.all([other, left, shut].map((p) => p.raw(`${M}answerRequest`, group.id, true)))
await left.ask(`${M}leaveThread`, group.id)
// One who came later reads what is said from then on, and the name, which nobody outside does: not who has left either.
await author.ask(`${M}addToThread`, group.id, [name('fan')])
await author.ask(`${M}nameThread`, group.id, word('named'))
const after = await say(group, 'after')
add('named', group.id, ['other', 'fan'], 'messages')
add('before', before.id, ['other'], 'messages'); add('after', after.id, ['other', 'fan'], 'messages'); add('after', group.id, ['other', 'fan'], 'messages')
const D = 'community/days/', from = Date.now() - 6 * HOUR, day = await author.ask(`${D}makeDay`, { trackId: track, from, date: new Date(from + 12 * HOUR).toISOString().slice(0, 10) })
await author.ask(`${D}askToDay`, day.id, [name('other'), name('left')]); await Promise.all([other, left].map((p) => p.ask(`${D}joinDay`, day.id, true)))
await author.ask(`${D}sayInDay`, day.id, word('day')); await left.ask(`${D}joinDay`, day.id, false)
const said = (await author.ask(`${D}dayTalk`, day.id))[0]
add('day', day.id, ['other'], 'days'); add('day', said.id, ['other'], 'days')
const club = await author.ask('social/makeClub', { name: `Things ${run}`, homeTrackId: track }); await left.ask('social/joinClub', club.id); await other.ask('social/joinClub', club.id)
// Asked of the club: whoever is in it. Asked of one: that one.
add('ask-club', (await author.ask('community/reviews/askReview', { postId: lap.id, ask: word('ask-club'), to: { clubId: club.id } })).id, ['other'], 'reviews')
const ask = await author.ask('community/reviews/askReview', { postId: next.id, ask: word('ask-one'), to: { handles: [name('other')] } })
add('ask-one', ask.id, ['other'], 'reviews')
await other.ask('community/reviews/sendReview', ask.id, { notes: [{ atM: 10, kind: 'try', text: word('review') }], first: 1, summary: word('review') })
add('review', ask.id, ['other'], 'reviews')
// To everybody in the club, and what one of them answers: whoever is in it, and nobody with a block between them and who said it.
await shut.ask('social/joinClub', club.id)
const told = await author.ask('more/clubs/tell', club.id, { text: word('told') })
await left.ask('more/clubs/answer', told.id, { text: word('told-left') }); await other.ask('more/clubs/answer', told.id, { text: word('told-other') })
const toldBy = (who) => author.ask('more/clubs/posts', club.id).then((x) => x.items[0].answers.find((a) => a.user.handle === name(who)).id)
add('told', told.id, ['other'], 'clubs'); add('told-other', await toldBy('other'), ['other'], 'clubs')
// Whoever left took their answer out of sight with them; it is in what they take with them, and nowhere else.
things.push({ what: 'told-left', id: await toldBy('left'), may: ['left'], part: 'clubs', says: word('told-left') })
await left.ask('social/joinClub', club.id, false)
await other.ask('community/duels/askDuel', { handle: name('author'), trackId: track, vehicleClass: 'Senior', format: 'best', days: 7 }).then(async (d) => { await other.ask('community/duels/sayInDuel', d.id, word('duel')); add('duel', d.id, ['other'], 'duels') })
// The author's alone: a draft and an address.
await author.ask('more/kept/put', [{ c: 'session-cards', id: 'me|x', v: { id: 'me|x', n: 1, text: word('draft') }, at: Date.now() }])
const mail = `${word('mail')}@example.test`, of = await author.ask('more/account/sendCode', mail, 'email'); await author.ask('more/account/enterCode', mail, /^\d{6}/m.exec((await author.ask('more/account/outbox', mail))[0].text)[0], 'email', of)
for (const x of ['draft', 'mail']) add(x, 'none', [], '')
await author.ask('social/block', name('shut'))
await leaving.ask('more/account/close', name('gone'), true)
ok('the browser of a closed account is signed in as nobody', leaving.cookie() !== gone.cookie() && (await gone.ask('social/me')) === null && (await gone.ask('more/account/state')).me === null && await gone.fails('signed-out', 'more/account/takeOut') && await gone.fails('signed-out', 'social/share', {}))

// ---- every question that is read
const src = readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const reads = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.entries(t).map(([m, how]) => [`${k}/${a}/${m}`, how])))].filter(([, how]) => how === 'reads').map(([p]) => p)
const h = name('author'), more = {
  'social/search': [[word('')], ['word']], 'more/boards/found': [[run]], 'community/analyses/analyses': [[{}], [{ handle: h }], [{ lapId: lap.id }], [{ trackId: track }], [{ aboutMe: true }]], 'community/collections/collections': [[{}], [{ handle: h }], [{ lapId: lap.id }]], 'community/collections/shelf': [['', null], [run, null]],
  'community/reviews/reviews': [['open'], ['asked'], ['mine'], [{ lapId: lap.id }]], [`${D}days`]: [[[from - DAY, from]]], [`${D}dayNear`]: [[[from], {}], [[from], { track }], [[from], { lap: lap.id }]], 'more/circle/lapsAt': [[{ track }], [{ handle: h }], [{ club: club.id }]], 'social/club': [[club.id]], 'more/clubs/posts': [[club.id]], 'more/clubs/top': [[club.id]], 'more/clubs/people': [[club.id]],
}
const leaks = [], seen = new Set()
let asked = 0
for (const [who, p] of Object.entries(people)) {
  // Each from an address of their own: two of them are signed out, and an answer that was held back for being one too many would prove nothing.
  const from_ = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`, all = reads.flatMap((path) => { const part = path.split('/')[1]; return [[], [h], [lap.id], ...(more[path] ?? []), ...(path.startsWith('community/') ? things.filter((t) => t.part === part).map((t) => [t.id]) : [])].map((a) => [path, a]) })
  for (let i = 0; i < all.length; i += 12) await Promise.all(all.slice(i, i + 12).map(async ([path, a]) => {
    const r = await p.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': from_ }, body: JSON.stringify(Object.fromEntries(a.map((v, n) => [n, v]))) }), text = await r.text()
    asked++
    if (r.status >= 500) leaks.push(`${who} ${path} ${JSON.stringify(a)}: ${r.status} ${text.slice(0, 80)}`)
    for (const t of things) if (text.includes(t.says)) { seen.add(`${who} ${t.what}`); if (!t.may.includes(who)) leaks.push(`${who} reads ${t.what} in ${path} ${JSON.stringify(a).slice(0, 80)}`) }
  }))
}
if (leaks.length) console.log(`     ${[...new Set(leaks)].join('\n     ')}`)
ok(`nothing of it shows in ${asked} answers to seven readers`, !leaks.length)
const missed = things.flatMap((t) => t.may.filter((w) => !seen.has(`${w} ${t.what}`)).map((w) => `${w} ${t.what}`))
if (missed.length) console.log(`     not read by who may: ${[...new Set(missed)].join(', ')}`)
ok('and whoever may read it does', !missed.length)

// ---- by its id
const NEVER = { analyses: 'an-never', collections: 'co-never', messages: 'ms-never', days: 'dy-never', reviews: 'rv-never', duels: 'du-never', clubs: 'cp-never' }
const ways = {
  analyses: [['analysis'], ['analysisComments'], ['answersTo'], ['likeAnalysis', true], ['commentAnalysis', 'x'], ['editAnalysis', { title: 'x' }], ['removeAnalysis']],
  collections: [['collectionOf'], ['collect', lap.id, true], ['removeCollection']],
  messages: [['thread'], ['messages'], ['nameThread', 'x'], ['addToThread', [name('gone')]], ['addToThread', [name('other')]], ['send', { text: 'x' }], ['readThread', 1], ['muteThread', true], ['leaveThread'], ['answerRequest', true], ['typing'], ['reactToMessage', 'fire']],
  days: [['day'], ['day', 'x'.repeat(24)], ['joinDay', true], ['joinDay', true, 'x'.repeat(24)], ['joinDay', false], ['askToDay', [name('other')]], ['dayLink'], ['putInDay', his.id, true], ['dayTalk'], ['sayInDay', 'x'], ['unsayInDay']],
  reviews: [['reviewRequest'], ['closeReview'], ['sendReview', { notes: [{ atM: 10, kind: 'try', text: 'x' }], first: 1, summary: 'x' }], ['noteDone', 0, true], ['markHelped', name('other')]],
  duels: [['duel'], ['duelTalk'], ['sayInDuel', 'x'], ['answerDuel', true], ['dropDuel']],
  clubs: [['answer', { text: 'x' }], ['answer', { yes: null }], ['change', { text: 'x' }], ['dropPost']],
}, odd = []
/** Their own mark on a group they were in is theirs to set, and says nothing. Whoever left a day may come back while the one who asked them is in it, and is told no word of it (day.mjs). */
const own = (who, t, m) => (['left', 'shut'].includes(who) && t.id === group.id && ['readThread', 'muteThread', 'leaveThread', 'answerRequest'].includes(m)) || (who === 'left' && t.id === day.id)
for (const [who, p] of Object.entries(people)) for (const t of things) if (!t.may.includes(who) && ways[t.part]) for (const [m, ...a] of ways[t.part]) if (!own(who, t, m)) {
  const [is, never] = await Promise.all([t.id, NEVER[t.part]].map(async (id) => JSON.stringify(await p.raw(`${t.part === 'clubs' ? 'more' : 'community'}/${t.part}/${m}`, id, ...a))))
  if (is !== never) odd.push(`${who} ${m} ${t.what}: ${is.slice(0, 120)} / ${never.slice(0, 120)}`)
}
if (odd.length) console.log(`     ${odd.join('\n     ')}`)
ok('what is not theirs is answered as what never was, by every way in', !odd.length)
const still = await Promise.all(things.filter((t) => t.part && t.part !== 'clubs' && t.what !== 'day').map(async (t) => [t.what, JSON.stringify(await author.raw(`community/${t.part}/${{ analyses: 'analysis', collections: 'collectionOf', messages: t.what === 'named' ? 'thread' : 'messages', reviews: 'reviewRequest', duels: 'duelTalk' }[t.part]}`, t.what === 'two' ? two.id : ['before', 'after'].includes(t.what) ? group.id : t.id)).includes(t.says)]))
ok('and is as it was after all that', still.every(([, is]) => is) && (await author.ask('more/clubs/posts', club.id)).items[0].answers[0]?.text === word('told-other'))
done()
