// Comparisons, collections, reviews, the puzzle (SRV-8), by the sample's drivers, whose laps are there from the start. What needs `social/block` and
// `social/setVisibility` is tried once somebody answers those.
import { as, done, ok, sampleLap, samplePair, unbroken } from '../client.mjs'
import { webm } from '../files.mjs'
const run = Date.now().toString(36), nobody = await as(), eve = await as('study_eve')
const pair = await samplePair(), [a, b] = pair, far = (await Promise.all(Array.from({ length: 12 }, (_, i) => sampleLap(i + 1)))).find((p) => p.track.id !== a.track.id)
const amy = await as(a.author.handle), bob = await as(b.author.handle), has = async (m) => (await nobody.raw(m)).error?.message !== 'There is no such question.'
const S = (n) => `community/analyses/${n}`, R = (n) => `community/reviews/${n}`, C = (n) => `community/collections/${n}`, P = (n) => `community/puzzle/${n}`

// ---- comparisons
const look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }
const talk = { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [{ at: 900, f: 0.2, playing: false }], words: 'Here.', sound: 'audio/webm' }
const sound = () => webm()
const draft = { a: a.id, b: b.id, title: `Brakes ${run}`, text: 'Look at C1', notes: [{ atM: 90, text: 'later' }, { atM: 12, toM: 30, text: 'here', mark: { shape: 'ring', x: 1, y: 2, evil: 1 } }], visibility: 'public' }
const key = `study-${run}`, posted = await Promise.all([1, 2].map(async () => amy.ask(S('postAnalysis'), { ...draft, key, talk, sound: await amy.put(sound()) }))), x = posted[0]
ok('the same key at once makes one', posted[0].id === posted[1].id && x.mine && x.talk.words === 'Here.')
ok('its notes in their order, and no more than they have', x.notes.map((n) => n.text).join() === 'here,later' && !('evil' in x.notes[0].mark))
ok('anybody finds it: by lap, driver, track', (await Promise.all([{ lapId: b.id }, { handle: a.author.handle }, { trackId: a.track.id }, {}].map((q) => nobody.ask(S('analyses'), q)))).every((p) => p.items.some((y) => y.id === x.id)))
ok('about whose lap it is', (await bob.ask(S('analyses'), { aboutMe: true })).items.some((y) => y.id === x.id) && !(await amy.ask(S('analyses'), { aboutMe: true })).items.some((y) => y.id === x.id))
const heard = await eve.go(`/media/talk/analysis/${x.id}`)
ok('its sound is heard by who may see it', heard.status === 200 && heard.headers.get('content-type') === 'audio/webm' && (await heard.arrayBuffer()).byteLength === webm().length)
ok('refused', (await Promise.all([{ b: a.id }, { b: far.id }, { title: '  ' }, { visibility: 'x' }, { more: 1 }, { notes: Array(9).fill({ atM: 1, text: 'x' }) }, { notes: [{ atM: 5, toM: 2, text: 'x' }] }, { notes: [{ atM: 'x', text: 'x' }] }, { talk }, { talk: { ...talk, ms: 1e9 } }, { title: {} }, { key: '../x' }].map((o) => amy.fails('invalid', S('postAnalysis'), { ...draft, ...o })))).every(Boolean))
ok('no such lap; signed out; no such answer', await amy.fails('not-found', S('postAnalysis'), { ...draft, a: 'nope' }) && await nobody.fails('signed-out', S('postAnalysis'), draft) && await amy.fails('not-found', S('postAnalysis'), { ...draft, answers: 'an-x' }))
ok("another's is not changed", await bob.fails('forbidden', S('editAnalysis'), x.id, { title: 'x' }) && await bob.fails('forbidden', S('removeAnalysis'), x.id))
const likes = await Promise.all([bob, bob, eve].map((w) => w.ask(S('likeAnalysis'), x.id)))
ok('liked by two, once each, and one takes it back', Math.max(...likes.map((l) => l.likeCount)) === 2 && (await eve.ask(S('likeAnalysis'), x.id, false)).likeCount === 1)
const said = await Promise.all([1, 2].map(() => bob.ask(S('commentAnalysis'), x.id, 'True', 20, key)))
ok('a comment, once', said[0].id === said[1].id && (await nobody.ask(S('analysisComments'), x.id)).length === 1 && (await nobody.ask(S('analysis'), x.id)).commentCount === 1 && await bob.fails('invalid', S('commentAnalysis'), x.id, ' '))
{ const more = await bob.ask(S('commentAnalysis'), x.id, 'Too much')
  ok('taken back by who wrote it, and by nobody else', await amy.fails('not-found', S('unsayAnalysis'), more.id) && await nobody.fails('signed-out', S('unsayAnalysis'), more.id) && await bob.ask(S('unsayAnalysis'), more.id).then(() => true) && await bob.fails('not-found', S('unsayAnalysis'), more.id) && (await nobody.ask(S('analysisComments'), x.id)).map((k) => k.text).join() === 'True' && (await nobody.ask(S('analysis'), x.id)).commentCount === 1) }
const re = await bob.ask(S('postAnalysis'), { ...draft, a: b.id, b: a.id, answers: x.id })
ok('answered with a lap of their own', (await nobody.ask(S('answersTo'), x.id))[0].id === re.id && (await nobody.ask(S('analysis'), x.id)).answerCount === 1)
const e = await amy.ask(S('editAnalysis'), x.id, { title: 'Mine', visibility: 'private', talk: { ...talk, words: 'There.', ms: 1 } })
ok('its words anew, and of the talk nothing else', e.title === 'Mine' && e.editedAt && e.talk.words === 'There.' && e.talk.ms === 4000)
ok('private: nobody else has it, nor its sound', await bob.fails('not-found', S('analysis'), x.id) && await bob.fails('not-found', S('likeAnalysis'), x.id) && await bob.fails('not-found', S('commentAnalysis'), x.id, 'x') && (await bob.go(`/media/talk/analysis/${x.id}`)).status === 404 && (await amy.go(`/media/talk/analysis/${x.id}`)).status === 200)
await amy.ask(S('editAnalysis'), x.id, { visibility: 'followers', talk: null })
ok('followers alone; the talk is gone', await eve.fails('not-found', S('analysis'), x.id) && !(await amy.ask(S('analysis'), x.id)).talk && (await amy.go(`/media/talk/analysis/${x.id}`)).status === 404)
await amy.ask(S('editAnalysis'), x.id, { visibility: 'public' })

// ---- collections
const set = await amy.ask(C('putCollection'), { title: `Best ${run}`, visibility: 'private' }), full = await amy.ask(C('collect'), set.id, b.id, true, 'the line')
ok('a lap with a note, which stays', full.items[0].note === 'the line' && (await amy.ask(C('collect'), set.id, b.id)).items[0].note === 'the line' && !(await amy.ask(C('collect'), set.id, b.id, true, '')).items[0].note)
ok('private is nobody else’s', await bob.fails('not-found', C('collectionOf'), set.id) && await bob.fails('not-found', C('collect'), set.id, a.id) && !(await bob.ask(C('collections'), a.author.handle)).some((s) => s.id === set.id))
await amy.ask(C('putCollection'), { id: set.id, title: 'All', visibility: 'public' })
ok('public is everybody’s to see, not to change', (await nobody.ask(C('collectionOf'), set.id)).items.length === 1 && (await nobody.ask(C('collections'))).some((s) => s.id === set.id) && await bob.fails('forbidden', C('removeCollection'), set.id) && await bob.fails('forbidden', C('putCollection'), { id: set.id, title: 'x', visibility: 'public' }))
{
  await amy.ask(C('collect'), set.id, a.id); const [p1, p2] = [b.id, a.id], ids = (s) => s.items.map((i) => i.post.id).join()
  ok('put in another order; what is not named stays in its place', ids(await amy.ask(C('orderLaps'), set.id, [p2, 'no-such', p1])) === [p2, p1].join() && ids(await nobody.ask(C('collectionOf'), set.id)) === [p2, p1].join() && ids(await amy.ask(C('orderLaps'), set.id, [p1])) === [p2, p1].join())
  ok('by whose it is alone, and of nothing else', await bob.fails('forbidden', C('orderLaps'), set.id, [p1]) && await amy.fails('invalid', C('orderLaps'), set.id, 'x') && await amy.fails('invalid', C('orderLaps'), set.id, [{ a: 1 }]))
  const said = await bob.ask(C('looked'), set.id), hers = await amy.ask(C('collectionOf'), set.id)
  ok('who says that they looked: told to whose it is, and to nobody else', said.looked === true && !said.lookers && hers.lookers.length === 1 && hers.lookers[0].user.id === b.author.id && !JSON.stringify([await eve.ask(C('collectionOf'), set.id), await nobody.ask(C('collectionOf'), set.id), await eve.ask(C('collections'), a.author.handle)]).match(/looked|lookers/))
  ok('opened is not looked; nor by whose it is, nor signed out', await amy.fails('forbidden', C('looked'), set.id) && await nobody.fails('signed-out', C('looked'), set.id) && (await amy.ask(C('collectionOf'), set.id)).lookers.length === 1)
  const eveIs = await eve.ask('social/me'); await eve.ask(C('looked'), set.id); const eves = async () => (await amy.ask(C('collectionOf'), set.id)).lookers.some((w) => w.user.id === eveIs.id), is = [await eves()]
  await amy.ask('social/block', eveIs.handle, true); is.push(await eves()); await amy.ask('social/block', eveIs.handle, false); await eve.ask('social/block', a.author.handle, true); is.push(await eves()); await eve.ask('social/block', a.author.handle, false); is.push(await eves())
  await amy.ask(C('putCollection'), { id: set.id, title: 'All', visibility: 'followers' }); is.push(await eves()); await amy.ask(C('putCollection'), { id: set.id, title: 'All', visibility: 'public' })
  ok('blocked either way, or not to see it any more: not named', is.join() === 'true,false,false,true,false', is.join())
  await eve.ask('social/removeAll'); ok('all of hers taken back: that word too', !(await eves()))
  await amy.ask(C('orderLaps'), set.id, [p1, p2]); const t = await amy.ask('community/messages/startThread', [eveIs.handle]), first = async () => (await amy.ask('community/messages/messages', t.id)).items.find((m) => m.attach?.ref.id === set.id).attach.laps.map((l) => l.id).join()
  await amy.ask('community/messages/send', t.id, { text: 'Look', attach: { kind: 'collection', id: set.id } }); const was = await first(); await amy.ask(C('orderLaps'), set.id, [p2, p1])
  ok('its card in a message goes by its order', was === [p1, p2].join() && await first() === [p2, p1].join())
  await amy.ask(C('putCollection'), { id: set.id, title: 'All', visibility: 'private' })
  ok('no more to be seen: said it cannot be, taken back it can', await eve.fails('not-found', C('looked'), set.id) && await bob.fails('not-found', C('looked'), set.id, false) && !(await amy.ask(C('collectionOf'), set.id)).lookers.length)
}
await amy.ask(C('removeCollection'), set.id)
ok('gone', await amy.fails('not-found', C('collectionOf'), set.id))

// ---- reviews
const ask = { postId: a.id, vs: b.id, ask: `Where? ${run}`, to: { handles: [b.author.handle] } }, q = await amy.ask(R('askReview'), { ...ask, key })
ok('asked once, of one', q.state === 'open' && q.mine && q.to.users[0].id === b.author.id && q.corners.length <= 2 && (await amy.ask(R('askReview'), { ...ask, key })).id === q.id && (await bob.ask(R('reviews'), 'asked')).items.some((k) => k.id === q.id))
{ const five = await amy.ask(R('askReview'), { ...ask, ask: `Five? ${run}`, corners: [1, 2, 3, 4, 5], key: crypto.randomUUID() }); ok('SRV-104.35: of a stretch, five corners', five.corners.join() === '1,2,3,4,5'); await amy.ask(R('closeReview'), five.id) }
ok('nobody else has it', await eve.fails('not-found', R('reviewRequest'), q.id) && await eve.fails('not-found', R('sendReview'), q.id, { notes: [{ atM: 1, kind: 'try', text: 'x' }], first: 1, summary: '' }) && !(await eve.ask(R('reviews'), 'open')).items.some((k) => k.id === q.id))
ok('refused', (await Promise.all([{ to: {} }, { to: { handles: [a.author.handle] } }, { corners: [0] }, { corners: [1, 2, 3, 4, 5, 6] }, { ask: '' }, { vs: far.id }].map((o) => amy.fails('invalid', R('askReview'), { ...ask, ...o })))).every(Boolean) && await bob.fails('forbidden', R('askReview'), ask) && await amy.fails('not-found', R('askReview'), { ...ask, to: { clubId: 'nope' } }))
const over = { a: a.id, b: b.id, talk }, v = await bob.ask(R('sendReview'), q.id, { notes: [{ atM: 40, kind: 'try', text: 'Later' }, { atM: 10, kind: 'keep', text: 'Good' }], first: 2, summary: 'Start there', spoken: over, sound: await bob.put(sound()) })
ok('answered, by voice too', (await amy.ask(R('reviewRequest'), q.id)).reviews[0].spoken.talk.words === 'Here.' && (await amy.go(`/media/talk/review/${v.id}`)).status === 200 && (await eve.go(`/media/talk/review/${v.id}`)).status === 404)
ok('not one’s own; no note, no corner', await amy.fails('forbidden', R('sendReview'), q.id, { notes: [], first: 1, summary: '' }) && await bob.fails('invalid', R('sendReview'), q.id, { notes: [], first: 1, summary: '' }) && await bob.fails('invalid', R('sendReview'), q.id, { notes: [{ atM: 1, kind: 'try', text: 'x' }], first: 0, summary: '' }))
const before = await nobody.ask(R('helped'), b.author.handle)
await amy.ask(R('noteDone'), v.notes[0].id); await amy.ask(R('markHelped'), v.id)
const seen = (await amy.ask(R('reviewRequest'), q.id)).reviews[0]
ok('done and helped, by who asked alone', seen.notes[0].done && !seen.notes[1].done && seen.helped && (await nobody.ask(R('helped'), b.author.handle)) >= Math.max(1, before) && await bob.fails('forbidden', R('markHelped'), v.id) && await amy.fails('not-found', R('noteDone'), `${v.id}-7`))
await bob.ask('more/undo/removeReview', v.id)
ok('taken away', !(await amy.ask(R('reviewRequest'), q.id)).reviews.length && await amy.fails('not-found', 'more/undo/restoreReview', v.id) && (await amy.go(`/media/talk/review/${v.id}`)).status === 404)
await bob.ask('more/undo/restoreReview', v.id)
const again = await amy.ask(R('reviewRequest'), q.id)
ok('and back as it was', again.reviews[0].helped && again.reviews[0].notes[0].done && again.state === 'answered')
await amy.ask(R('closeReview'), q.id)
ok('closed: no more answers', await bob.fails('forbidden', R('sendReview'), q.id, { notes: [{ atM: 1, kind: 'try', text: 'x' }], first: 1, summary: '' }) && (await amy.ask(R('reviewRequest'), q.id)).state === 'closed')
const any = await amy.ask(R('askReview'), { ...ask, to: { anyone: true } })
ok('anyone: also for who is signed out to read', (await nobody.ask(R('reviews'), 'open')).items.some((k) => k.id === any.id) && await nobody.fails('signed-out', R('sendReview'), any.id, { notes: [], first: 1, summary: '' }))
await amy.ask(R('closeReview'), any.id)

{ // Put right after it was sent (SRV-97.20).
  const k = await amy.ask(R('askReview'), { ...ask, key: `right-${run}` }), v = await bob.ask(R('sendReview'), k.id, { key: `right-${run}`, notes: [{ atM: 40, kind: 'try', text: 'Brake later' }, { atM: 200, kind: 'try', text: 'Look up' }], first: 1, summary: 'Two things' }), [n0, n1] = v.notes, change = (d) => ({ notes: [{ atM: 40, kind: 'try', text: 'Brake earlier' }, { atM: 200, kind: 'try', text: 'Look up' }, { atM: 300, kind: 'try', text: 'And C5' }], first: 1, summary: 'Three things', ...d })
  await amy.ask(R('noteDone'), n0.id); await amy.ask(R('noteDone'), n1.id)
  ok('nobody else changes it', await amy.fails('forbidden', R('changeReview'), v.id, change()) && await eve.fails('not-found', R('changeReview'), v.id, change()) && await nobody.fails('signed-out', R('changeReview'), v.id, change()))
  ok('nor to nothing, to no corner, or with more than there is', (await Promise.all([{ notes: [] }, { first: 0 }, { notes: Array(21).fill({ atM: 1, kind: 'try', text: 'x' }) }, { more: 1 }, { notes: [{ atM: 1, kind: 'x', text: 'x' }] }].map((d) => bob.fails('invalid', R('changeReview'), v.id, change(d))))).every(Boolean))
  await bob.ask(R('changeReview'), v.id, change()); const is = (await amy.ask(R('reviewRequest'), k.id)).reviews[0], news = async () => (await amy.ask('social/activity')).items.find((i) => i.id === `reviewed:${v.id}`)
  ok('changed, and it says so', is.changed > is.at && is.summary === 'Three things' && is.notes.map((n) => n.text).join() === 'Brake earlier,Look up,And C5' && (await news())?.review?.changed === true, JSON.stringify(is))
  ok('what stays keeps its mark, and what is said anew has none', !is.notes[0].done && is.notes[1].done === true && is.notes[1].id === n1.id && is.notes[0].id !== n0.id && !is.notes[2].done)
  await amy.ask(R('noteDone'), is.notes[2].id); ok('a new note can be marked', (await amy.ask(R('reviewRequest'), k.id)).reviews[0].notes[2].done === true)
  const at = is.changed; await bob.ask(R('changeReview'), v.id, change()); ok('the same again is no change', (await amy.ask(R('reviewRequest'), k.id)).reviews[0].changed === at)
  // Of two at once one is told that it was not written.
  const both = await Promise.all(['A', 'B'].map((x) => bob.raw(R('changeReview'), v.id, change({ summary: x })))), last = (await amy.ask(R('reviewRequest'), k.id)).reviews[0].summary
  ok('of two changes at once none is lost without a word', both.filter((r) => !r.error).length >= 1 && both.every((r) => !r.error || r.error.code === 'invalid') && ['A', 'B'].includes(last), JSON.stringify(both.map((r) => r.error ?? 'ok')))
  await amy.ask(R('markHelped'), v.id); await bob.ask(R('changeReview'), v.id, change({ summary: 'Still' })); const kept_ = (await amy.ask(R('reviewRequest'), k.id)).reviews[0].helped
  await bob.ask(R('changeReview'), v.id, change({ notes: [{ atM: 70, kind: 'try', text: 'All else' }] })); ok('that it helped stays with its notes, and goes with them', kept_ === true && !(await amy.ask(R('reviewRequest'), k.id)).reviews[0].helped)
  await bob.ask('more/undo/removeReview', v.id); ok('taken back, it is not changed', await bob.fails('not-found', R('changeReview'), v.id, change()))
  await amy.ask(R('closeReview'), k.id)
}
{ // Of a lap whose driver did not ask (SRV-97.21).
  const d = { key: `offer-${run}`, notes: [{ atM: 40, kind: 'try', text: 'Unasked' }], first: 1, summary: '' }, [k, twice] = await Promise.all([1, 2].map(() => bob.ask(R('reviewLap'), a.id, d))), sees = async (w) => (await w.raw(R('reviewRequest'), k.id)).value
  ok('a lap is reviewed unasked, once', k.id === twice.id && k.offered === true && k.reviews.length === 1 && k.ask === '')
  ok('its driver has it, and nobody else', (await sees(amy))?.mine === true && (await sees(amy)).reviews[0].by.id === b.author.id && !(await sees(eve)) && !(await sees(nobody)) && !(await nobody.ask(R('reviews'), 'open')).items.some((x) => x.id === k.id) && !(await eve.ask(R('reviews'), 'open')).items.some((x) => x.id === k.id))
  ok('one that was offered is one review, and its driver never asked', await bob.fails('forbidden', R('sendReview'), k.id, { notes: [{ atM: 1, kind: 'try', text: 'More' }], first: 1, summary: '' }) && !(await amy.ask('more/account/takeOut')).reviewRequests.some((x) => x.id === k.id))
  ok('they hear of it as that', (await amy.ask('social/activity')).items.some((i) => i.id === `reviewed:${k.reviews[0].id}` && i.review?.offered === true))
  const two = await amy.ask('community/beside/beside', b.author.handle); ok('between the two there is a review, and no question nobody asked', two.some((x) => x.kind === 'review' && x.of === k.id) && !two.some((x) => x.kind === 'ask' && x.of === k.id))
  ok('not one\'s own, none without a note, none that is not there, not signed out', await amy.fails('invalid', R('reviewLap'), a.id, d) && await bob.fails('invalid', R('reviewLap'), a.id, { ...d, key: undefined, notes: [] }) && await bob.fails('not-found', R('reviewLap'), 'nope', d) && await nobody.fails('signed-out', R('reviewLap'), a.id, d))
  { // By who may see the lap alone.
    const mine = (await amy.ask('social/userLaps', a.author.handle)).items.find((p) => p.id !== a.id && p.visibility === 'public' && !p.demo) ?? null
    if (mine) { const n_ = { ...d, key: `offer4-${run}` }; await amy.ask('social/setVisibility', mine.id, 'private'); const shut = await bob.fails('not-found', R('reviewLap'), mine.id, n_); await amy.ask('social/setVisibility', mine.id, 'followers'); const strange = await eve.fails('not-found', R('reviewLap'), mine.id, n_); await amy.ask('social/setVisibility', mine.id, 'public'); ok('not of a lap that is shut to one', shut && strange) } else ok('not of a lap that is shut to one: she has a second one', false)
  }
  await bob.ask('more/undo/removeReview', k.reviews[0].id); ok('taken back, nothing of it is left to see', !(await sees(amy)) && !(await amy.ask(R('reviews'), 'mine')).items.some((x) => x.id === k.id) && !(await bob.ask(R('reviews'), 'asked')).items.some((x) => x.id === k.id))
  await bob.ask('more/undo/restoreReview', k.reviews[0].id); ok('and back', (await sees(amy))?.reviews.length === 1); await bob.ask('more/undo/removeReview', k.reviews[0].id)
  const was = (await amy.ask('social/privacy').catch(() => null))?.comments ?? 'everyone'; await amy.ask('social/setPrivacy', { comments: 'nobody' }); ok('nor of who takes no words from everybody', await bob.fails('forbidden', R('reviewLap'), a.id, { ...d, key: `offer2-${run}` })); await bob.ask('more/undo/restoreReview', k.reviews[0].id); ok('and then it is not changed either', await bob.fails('forbidden', R('changeReview'), k.reviews[0].id, { notes: [{ atM: 1, kind: 'try', text: 'Louder' }], first: 1, summary: '' })); await bob.ask('more/undo/removeReview', k.reviews[0].id); await amy.ask('social/setPrivacy', { comments: was })
}

// ---- the puzzle
await unbroken(864e5, 45)   // of one day, and none yet for the next
const fresh = await as(`study_${run}`), [p, o] = await Promise.all([fresh.ask(P('puzzle')), nobody.ask(P('puzzle'))])
ok('one for everybody', p.id === o.id && JSON.stringify(p.a) === JSON.stringify(o.a))
const half = Math.ceil(p.a.t.length * 0.55), g = (l) => l.t.at(-1) - l.t[half]
ok('no hint: no names, no answer, and the clocks do not say it', !p.answer && !p.guesses && !JSON.stringify({ ...p, a: 0, b: 0 }).match(/author|handle|lapTime/) && Math.abs(g(p.a) - g(p.b)) < 0.001)
const week = await Promise.all((await nobody.ask(P('puzzleDays'))).map(({ day }) => nobody.raw(P('puzzle'), day)))
ok('each of the last days has one', week.every((x) => !x.error))
ok('refused', await nobody.fails('signed-out', P('guess'), p.id, { quicker: 'a' }) && await fresh.fails('invalid', P('guess'), p.id, { quicker: 'c' }) && await fresh.fails('invalid', P('guess'), p.id, { quicker: 'a', corner: 99 }) && await fresh.fails('not-found', P('puzzle'), p.day + 1) && await fresh.fails('not-found', P('guess'), 'x', { quicker: 'a' }))
const corner = p.corners[0].n, told = await Promise.all(['a', 'b'].map((quicker) => fresh.ask(P('guess'), p.id, { quicker, corner })))
ok('the first guess stands, and is told', told[0].mine.quicker === told[1].mine.quicker && told[0].answer.laps[0].author.handle && told[0].guesses.of >= 1 && told[0].guesses.byCorner[corner] >= 1)
const [la, lb] = told[0].answer.laps
const by = await nobody.ask(P('answer'), p.id, { quicker: 'b', corner }), unsaid = await nobody.ask(P('puzzle'))
ok('signed out it is told the same, and nothing of it is kept', by.mine.quicker === 'b' && JSON.stringify(by.answer) === JSON.stringify(told[0].answer) && by.guesses.of === (await fresh.ask(P('puzzle'))).guesses.of && !unsaid.answer && !unsaid.mine && await nobody.ask(P('waiting')))
ok('not without a guess, not of a day to come, and not to who could guess after it', await nobody.fails('invalid', P('answer'), p.id, {}) && await nobody.fails('invalid', P('answer'), p.id, { quicker: 'a', corner: 99 }) && await nobody.fails('not-found', P('answer'), `d${p.day + 1}`, { quicker: 'a' }) && await fresh.fails('invalid', P('answer'), p.id, { quicker: 'a', corner }))
ok('the answer is true', (la.lapTimeS < lb.lapTimeS ? 'a' : 'b') === told[0].answer.quicker && Math.abs(Math.abs(la.lapTimeS - lb.lapTimeS) * 1000 - told[0].answer.totalMs) < 2)
ok('done for the day', !(await fresh.ask(P('waiting'))) && (await nobody.ask(P('waiting'))) && (await fresh.ask(P('puzzleDays')))[0].done)

// ---- who blocks, who narrows, who is shut out
const talkOf = async (who) => { const y = await who.ask(S('analysis'), x.id); return `${y.likeCount} ${y.commentCount}` }, was = await talkOf(nobody)
await eve.ask(S('likeAnalysis'), x.id); await eve.ask(S('commentAnalysis'), x.id, 'Mine')
const more = await talkOf(nobody)
await eve.ask('social/block', a.author.handle, true)
ok('blocked: what they did there is gone, and counted so', more !== was && (await talkOf(nobody)) === was && (await nobody.ask(S('analysisComments'), x.id)).length === 1 && await eve.fails('not-found', S('analysis'), x.id) && await eve.fails('not-found', S('likeAnalysis'), x.id) && (await talkOf(nobody)) === was)
await eve.ask('social/block', a.author.handle, false)
await bob.ask('social/block', a.author.handle, true)
ok('blocked: neither has what is about the other', await bob.fails('not-found', R('reviewLap'), a.id, { key: `offer3-${run}`, notes: [{ atM: 40, kind: 'try', text: 'Unasked' }], first: 1, summary: '' }) && await bob.fails('not-found', S('analysis'), x.id) && await amy.fails('not-found', S('analysis'), x.id) && await amy.fails('not-found', S('postAnalysis'), draft) && await bob.fails('not-found', R('reviewRequest'), q.id) && !(await amy.ask(R('reviewRequest'), q.id)).reviews.length)
await bob.ask('social/block', a.author.handle, false)
const boss = await as('ties_staff')
if (await boss.fails('not-found', 'more/staff/reports')) ok('ties_staff is staff (npm run try sees to it; one file by itself: scripts/staff.mjs)', false)
else {
  const name = `study_z${run}`, zoe = await as(name), y = await zoe.ask(S('postAnalysis'), { ...draft, talk, sound: await zoe.put(sound()) }), k = await amy.ask(R('askReview'), { ...ask, to: { anyone: true } }), n = await talkOf(nobody)
  const w = await zoe.ask(R('sendReview'), k.id, { notes: [], first: 1, summary: 'x', spoken: over, sound: await zoe.put(sound()) }), c = await zoe.ask(C('putCollection'), { title: 'Z', visibility: 'public' })
  await zoe.ask(S('likeAnalysis'), x.id); await zoe.ask(S('commentAnalysis'), x.id, 'Zoe')
  const m = await talkOf(nobody)
  await boss.ask('more/staff/ban', name, true, 'Not here')
  ok('shut out: comparisons, reviews, sounds, collections, words and likes are nowhere', m !== n && (await talkOf(nobody)) === n && await nobody.fails('not-found', S('analysis'), y.id) && !(await nobody.ask(S('analyses'), { lapId: b.id })).items.some((z) => z.id === y.id) && !(await nobody.ask(S('analysisComments'), x.id)).some((z) => z.text === 'Zoe')
    && !(await amy.ask(R('reviewRequest'), k.id)).reviews.length && (await amy.ask(R('reviewRequest'), k.id)).state === 'open' && (await amy.go(`/media/talk/review/${w.id}`)).status === 404 && (await amy.go(`/media/talk/analysis/${y.id}`)).status === 404 && await nobody.fails('not-found', C('collectionOf'), c.id))
  await boss.ask('more/staff/ban', name, false)
  ok('let in again: back, but for the like', (await nobody.ask(S('analysis'), y.id)).id === y.id && (await amy.ask(R('reviewRequest'), k.id)).reviews.length === 1 && (await talkOf(nobody)) === `${n.split(' ')[0]} ${+n.split(' ')[1] + 1}`)
  await (await as(name)).ask(S('removeAnalysis'), y.id); await amy.ask(R('closeReview'), k.id)
}
if (await has('social/setVisibility')) {
  await bob.ask('social/setVisibility', b.id, 'private')
  ok('no wider than its laps', await nobody.fails('not-found', S('analysis'), x.id) && await amy.fails('not-found', S('analysis'), x.id))
  await bob.ask('social/setVisibility', b.id, 'followers')
  ok('followers of both alone', await eve.fails('not-found', S('analysis'), x.id))
  await bob.ask('social/setVisibility', b.id, 'public')
} else console.log('later: social/setVisibility')
await amy.ask(S('removeAnalysis'), x.id); await bob.ask(S('removeAnalysis'), re.id)
ok('gone', await nobody.fails('not-found', S('analysis'), x.id))
done()
