// What the maker of a club says to everybody in it, and what they answer (SRV-99, domains/groups/posts.ts): said once, read by those who are in it alone, answered once a person, quiet for who wants it so,
// hidden by a block and by staff, gone with who said it.
import { BASE, as, done, ok, monthOld, reportsOf, sampleDrive, samplePair, unbroken } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(JSON.stringify(a)); return a.result }
const same = (what, a, b) => { const is = JSON.stringify(a) === JSON.stringify(b); ok(what, is); if (!is) console.log('     is ', JSON.stringify(a), '\n     not', JSON.stringify(b)) }
const run = Date.now().toString(36).slice(-6), h = (x) => `told_${x}_${run}`, K = 'more/clubs/', began = Date.now(), day = (n) => new Date(began + n * 864e5).toISOString().slice(0, 10)
const [boss, ann, ben, cid, out] = await Promise.all(['boss', 'ann', 'ben', 'cid', 'out'].map(async (x) => { const p = await as(h(x)); return Object.assign(p, { h: h(x), id: (await p.ask('social/me')).id }) })), nobody = await as()
await monthOld(boss, ann, ben, cid, out)
const track = (await boss.ask('social/tracks'))[0].id, club = (await boss.ask('social/makeClub', { name: `Told ${run}`, homeTrackId: track })).id, posts = (p) => p.ask(`${K}posts`, club), join = (p, on) => p.ask('social/joinClub', club, on)
await Promise.all([ann, ben, cid].map((p) => join(p)))
/** What of the kind is in their Activity, of this club. */
const news = async (p, kind = 'club') => (await p.ask('social/activity')).items.filter((i) => i.kind === kind && i.club.id === club)
const tell = (what, key, p = boss) => p.ask(`${K}tell`, club, what, key), answer = (p, id, what) => p.ask(`${K}answer`, id, what), sees = async (id, ...who) => (await Promise.all(who.map(async (p) => (await posts(p)).items.some((x) => x.id === id)))).join()

// ---- said
same('nothing yet', await posts(ann), { items: [], next: null })
const ask = { text: '  Practice on Saturday, bring slicks. ', on: day(3), at: '09:30', trackId: track }
const [one, two] = await Promise.all([tell(ask, `told-${run}-1`), tell(ask, `told-${run}-1`)]), p1 = one.id
same('sent twice at once with one key it is said once', [two.id, (await posts(boss)).items.length, (await news(ann)).length], [p1, 1, 1])
same('and again later', [(await tell(ask, `told-${run}-1`)).id, (await posts(boss)).items.length], [p1, 1])
same('as it was meant', (({ text, day: d, of, mine, by }) => [text, d.on, d.at, d.track.id, d.yes, d.no, of, mine, by.id])((await posts(boss)).items[0]), ['Practice on Saturday, bring slicks.', ask.on, '09:30', track, 0, 0, 0, true, boss.id])
same('everybody in it is told, who said it is not, nor who is not in it', await Promise.all([ann, ben, cid, boss, out].map(async (p) => (await news(p)).length)), [1, 1, 1, 0, 0])
same('with what it says, that it asks, and where', (({ who, text, asks, on, onAt, club: k, href }) => [who.id, text, asks, on, onAt, k.name, href])((await news(ann))[0]), [boss.id, 'Practice on Saturday, bring slicks.', true, ask.on, '09:30', `Told ${run}`, `#/club/${club}?told=${p1}`])
ok('only who made it tells everybody', await ann.fails('forbidden', `${K}tell`, club, { text: 'x' }) && await out.fails('forbidden', `${K}tell`, club, { text: 'x' }) && await nobody.fails('signed-out', `${K}tell`, club, { text: 'x' }))
const wrong = [{}, { text: ' ' }, { text: 'x'.repeat(601) }, { text: 5 }, { text: 'x', on: '2026-02-30' }, { text: 'x', on: day(-5) }, { text: 'x', on: day(900) }, { text: 'x', at: '09:00' }, { text: 'x', on: day(1), at: '25:00' }, { text: 'x', trackId: track }, { text: 'x', on: day(1), trackId: 'nowhere' }, { text: 'x', more: 1 }, null, 'x', ['x']]
ok('what cannot be said', (await Promise.all(wrong.map((x) => boss.fails('invalid', `${K}tell`, club, x)))).every(Boolean) && await boss.fails('invalid', `${K}tell`, club, { text: 'x' }, 'a b'))

// ---- read by who is in it
ok('who is not in it reads none of it, and of one of them hears that it never was', await out.fails('forbidden', `${K}posts`, club) && await nobody.fails('signed-out', `${K}posts`, club) && await out.fails('not-found', `${K}answer`, p1, { yes: true }) && await out.fails('not-found', `${K}answer`, 'cp-never', { yes: true }) && await out.fails('not-found', 'social/report', 'club-post', p1, 'Spam'))

ok('and not without end', await boss.fails('invalid', `${K}tell`, club, { text: Array(40).fill('x').join('\n') }))

// ---- answered
await Promise.all([answer(ann, p1, { yes: true }), answer(ann, p1, { yes: true }), answer(ben, p1, { yes: false, text: 'At work' })])
const said = (await posts(boss)).items[0]
same('one answer a person', [said.day.yes, said.day.no, said.of, (await boss.ask(`${K}who`, p1)).map((a) => [a.user.id, a.yes, a.text]).sort()], [1, 1, 2, [[ann.id, true, ''], [ben.id, false, 'At work']].sort()])
same('who asked is told in one line, however many answer', (await news(boss, 'club-answer')).map((i) => [i.yes, i.of, i.on, i.href]), [[1, 2, ask.on, `#/club/${club}?told=${p1}`]])
same('changed: the words stay', (({ day: d, me }) => [d.yes, d.no, me])(await answer(ben, p1, { yes: true })), [2, 0, { yes: true, text: 'At work' }])
same('told once, and the row asks no more', (await news(ann)).map((i) => i.asks), [undefined])
same('taken back', (({ day: d, me, of }) => [d.yes, of, me])(await answer(ann, p1, { yes: null })), [1, 1, undefined])
ok('what is no answer', (await Promise.all([{ yes: 1 }, { text: 'x'.repeat(201) }, { text: 5 }, { no: true }, null].map((x) => ann.fails('invalid', `${K}answer`, p1, x)))).every(Boolean) && await nobody.fails('signed-out', `${K}answer`, p1, { yes: true }))
await answer(ann, p1, { yes: true })
const p2 = (await tell({ text: 'New colours' }, `told-${run}-2`)).id
ok('one that asks about no day is answered in words alone', await ann.fails('invalid', `${K}answer`, p2, { yes: true }) && (await answer(ann, p2, { text: ' Nice ' })).me.text === 'Nice')
await db(`UPDATE club_posts SET on_date = '${day(-4)}' WHERE id = '${p1}'`)
ok('a day that is over is answered no more', await cid.fails('invalid', `${K}answer`, p1, { yes: true }) && (await news(cid)).find((i) => i.text.startsWith('Practice')).on === day(-4))
await db(`UPDATE club_posts SET on_date = '${ask.on}' WHERE id = '${p1}'`)

// ---- what a second reader found (SRV-99)
await ann.ask(`${K}answer`, p2, { text: '' }); await answer(cid, p1, { yes: null, text: '' })
await Promise.all([answer(cid, p1, { yes: true }), answer(cid, p1, { text: 'With a trailer' })])
same('a tap and a line on their way at once: both are kept', (await posts(cid)).items.find((x) => x.id === p1).me, { yes: true, text: 'With a trailer' })
await answer(cid, p1, { yes: null, text: '' }); await answer(boss, p1, { yes: true })
same('who asked is not counted among the others who answered', (await news(boss, 'club-answer')).filter((i) => i.yes !== undefined).map((i) => [i.of, i.yes]), [[2, 3]])
await answer(cid, p1, { yes: true }); const last = async () => (await news(boss, 'club-answer')).find((i) => i.yes !== undefined).who.id, was = await last()
await answer(cid, p1, { yes: null })
same('the last who answered is named, and no more once it is taken back', [was, (await last()) === cid.id], [cid.id, false])
await answer(boss, p1, { yes: null }); await ann.ask(`${K}answer`, p2, { text: 'Nice' })
const elsewhere = (await boss.ask('social/makeClub', { name: `Told too ${run}`, homeTrackId: track })).id
ok('a key that said something in one club says nothing of another', await boss.fails('invalid', `${K}tell`, elsewhere, ask, `told-${run}-1`))
await ben.ask('social/hideGroup', 'club', club, true); const h1 = (await news(ben)).length
await tell({ text: 'Put away' }, `told-${run}-h`)
same('a club they put out of their lists says nothing in Activity, and what it said is there when it is back', [h1, (await news(ben)).length, await ben.ask('social/hideGroup', 'club', club, false) ?? 0, (await news(ben)).length, (await news(ann)).length], [0, 0, 0, 2, 3])
await boss.ask(`${K}dropPost`, (await posts(boss)).items[0].id)

const off = `cp-off-${run}`
await db(`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date) VALUES ('${off}', '${club}', '${boss.id}', ${Date.now()}, '', '${day(2)}')`)
await answer(ann, off, { yes: true }); await answer(cid, off, { yes: false })
await boss.ask(`${K}dropPost`, off)
same('a day called off: who said they come is told, once, and nobody else', await Promise.all([ann, ben, cid].map(async (p) => (await news(p)).filter((i) => i.off || i.on === day(2)).map((i) => [i.off, i.on]))), [[[true, day(2)]], [], []])

const again = `cp-again-${run}`
await db(`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date) VALUES ('${again}', '${club}', '${boss.id}', ${Date.now() - 864e5}, 'Again', '${day(2)}')`)
await answer(ann, again, { yes: false }); await answer(ben, again, { text: 'I will see' })
ok('nobody else reminds anybody', await ann.fails('forbidden', `${K}remind`, again) && await out.fails('not-found', `${K}remind`, again) && await boss.fails('invalid', `${K}remind`, p2))
const twice = await Promise.all([boss.raw(`${K}remind`, again), boss.raw(`${K}remind`, again)])
same('whoever has not said whether they come is reminded, once a day', [twice.filter((r) => r.error).length, (await db(`UPDATE club_posts SET asked_again_at = asked_again_at - 7200000 WHERE id = '${again}'`)).length, await Promise.all([ann, ben, cid].map(async (p) => (await news(p)).filter((i) => i.text === 'Again' && i.asks).length)), await boss.fails('invalid', `${K}remind`, again)], [0, 1, [0, 1, 1], true])
await db(`DELETE FROM club_posts WHERE id = '${again}'`)

// ---- changed where it stands (SRV-99.20)
const ch = `cp-ch-${run}`, fresh = () => db(`DELETE FROM limits WHERE key LIKE 'club-change%' AND instr(key, '|${boss.id}|')`), change = async (what) => { await fresh(); return boss.ask(`${K}change`, ch, what) }, row = async (p) => (await posts(p)).items.find((x) => x.id === ch)
/** What each hears of its being changed: when it is now, what it was as they knew it, whether they are asked, and whether it is new. */
const hears = async (p) => { const a = await p.ask('social/activity'); return a.items.filter((i) => i.kind === 'club' && i.changed && i.href.endsWith(ch)).map((i) => [i.on, i.onAt ?? null, i.changed.was ? [i.changed.was.yes, i.changed.was.on, i.changed.was.at ?? null] : null, !!i.asks, [i.changed.words && 'words', i.changed.laps && 'laps'].filter(Boolean).join()]) }
const unseen = async (p) => (await db(`SELECT COUNT(*) AS n FROM news JOIN users u ON u.id = user_id WHERE key = 'club-changed:${ch}' AND user_id = '${p.id}' AND at > u.seen_at`))[0].results.rows[0][0], look = (...all) => Promise.all(all.map((p) => p.ask('social/seen', Date.now())))
await db(`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date, at_time, track_id) VALUES ('${ch}', '${club}', '${boss.id}', ${Date.now()}, 'Bring slicks', '${day(5)}', '09:30', '${track}')`)
ok('only who said it changes it', await ann.fails('forbidden', `${K}change`, ch, { at: '10:00' }) && await out.fails('not-found', `${K}change`, ch, { at: '10:00' }) && await nobody.fails('signed-out', `${K}change`, ch, { at: '10:00' }) && (await row(ann)).day.at === '09:30')
ok('what it cannot become', (await Promise.all([{ on: null }, { on: day(-5) }, { on: day(900) }, { at: '25:00' }, { trackId: 'nowhere' }, { text: 'x'.repeat(601) }, { attach: { kind: 'duel', id: 'x' } }, { more: 1 }, null, 'x'].map((x) => boss.fails('invalid', `${K}change`, ch, x)))).every(Boolean) && await boss.fails('invalid', `${K}change`, p2, { on: day(3) }))
await answer(ann, ch, { yes: true, text: 'With a van' }); await answer(ben, ch, { yes: false })
await look(ann, ben, cid)
same('as it is already: nothing is said', [(await change({ on: day(5), at: '09:30', trackId: track, text: 'Bring slicks' })).post.changed, (await change({})).post.changed, await hears(ann)], [undefined, undefined, []])
const later = await change({ at: '11:00' })
same('another time: it stands there, and who said they come does so still', [later.post.id, later.post.at === (await row(ann)).at, later.post.day.at, later.post.day.yes, later.post.day.no, later.told, typeof later.post.changed], [ch, true, '11:00', 1, 1, true, 'number'])
same('who said they come is told what it was, and nobody else', await Promise.all([ann, ben, cid, boss].map(hears)), [[[day(5), '11:00', [true, day(5), '09:30'], false, '']], [], [], []])
same('and it is said on the club\'s page too', (await row(ann)).me, { yes: true, was: { yes: true, on: day(5), at: '09:30' }, text: 'With a van' })
await look(ann); await change({ at: '11:00' }); await change({})
same('sent again it is told no second time', [await unseen(ann), (await hears(ann)).length], [0, 1])
await change({ at: '12:00' }); await change({ at: '12:30' })
same('twice before they look: one line, with what they knew it as', [await unseen(ann), await hears(ann)], [1, [[day(5), '12:30', [true, day(5), '09:30'], false, '']]])
same('and no second line of the same day', (await news(ann)).filter((i) => i.href.endsWith(ch)).length, 1)
await look(ann)
const moved = await change({ on: day(6) })
same('another date: nobody comes to it yet, and it is seen who came to the other', [moved.post.day.yes, moved.post.day.no, moved.post.day.before, moved.post.of, (await boss.ask(`${K}who`, ch)).map((a) => [a.user.id === ann.id, a.yes ?? null, a.before, a.text]).sort((a) => (a[0] ? -1 : 1))], [0, 0, 1, 2, [[true, null, { yes: true, on: day(5) }, 'With a van'], [false, null, { yes: false, on: day(5) }, '']]])
same('both who answered are asked anew, and once', [await hears(ann), await hears(ben), await hears(cid), (await news(ann)).filter((i) => i.asks && i.href.endsWith(ch)).length], [[[day(6), '12:30', [true, day(5), '09:30'], true, '']], [[day(6), '12:30', [false, day(5), '09:30'], true, '']], [], 1])
ok('a yes to the date it was is none to this', await ann.fails('invalid', `${K}answer`, ch, { yes: true, on: day(5) }) && (await row(boss)).day.yes === 0)
await change({ on: day(5), at: '09:30' })
same('put back before Ben looked: there is nothing to tell them, and what was answered counts again', [await hears(ben), (await row(boss)).day.yes, (await row(boss)).day.no, (await row(ann)).me, (await row(boss)).day.before], [[], 1, 1, { yes: true, text: 'With a van' }, undefined])
await change({ on: day(6) }); await answer(ann, ch, { yes: true, on: day(6) })
same('the same answer once more is one to the new date', [(await row(boss)).day.yes, (await row(ann)).me, (await hears(ann)).map((x) => [x[2], x[3]])], [1, { yes: true, text: 'With a van' }, [[null, false]]])
await answer(ben, ch, { text: 'Maybe' })
same('words alone are no answer to it', [(await row(ben)).me.yes, (await row(ben)).me.was.on, (await row(boss)).day.no], [undefined, day(5), 0])
await look(ann, ben); await change({ text: 'Bring wets' })
same('other words: who comes is told once', [await unseen(ann), (await hears(ann))[0][4], await unseen(ben)], [1, 'words', 0])
await look(ann); await change({ text: 'Bring wets.' }); await change({ text: 'Bring wets!' })
same('and not of every letter after', [await unseen(ann), (await row(ann)).text], [0, 'Bring wets!'])
await change({ at: '13:00' }); await look(ann); await change({ text: 'Bring wets' })
same('nor after it was moved in between', await unseen(ann), 0)
const [w1, w2] = await samplePair(3); await change({ attach: { kind: 'compare', a: w1.id, b: w2.id } })
same('laps go with it, and are taken out', [(await row(ann)).attach?.laps.length, (await change({ attach: null })).post.attach], [2, undefined])
await db(`UPDATE club_posts SET at = at - 864e5 * 2 WHERE id = '${ch}'`); await look(ann, ben, cid); await boss.ask(`${K}remind`, ch)
same('reminded: who has not answered to this date, each in one line', await Promise.all([ann, ben, cid].map(async (p) => { const seen = (await db(`SELECT seen_at FROM users WHERE id = '${p.id}'`))[0].results.rows[0][0]; return (await news(p)).filter((i) => i.href.endsWith(ch) && i.at > seen).map((i) => [!!i.asks, !!i.changed]) })), [[], [[true, true]], [[true, false]]])
await ann.ask(`${K}setQuiet`, club, true); await look(ann); await change({ at: '08:00' })
same('who muted club news is told nothing', await unseen(ann), 0)
await ann.ask(`${K}setQuiet`, club, false)
await Promise.all([change({ at: '08:15' }), change({ at: '08:15' })])
same('twice at once: told once', [await unseen(ann), (await hears(ann)).length], [1, 1])
await change({ on: day(7) }); await boss.ask(`${K}dropPost`, ch)
same('called off after it was moved: they are told by the date they knew too, and nothing of the change is left', [(await news(ann)).filter((i) => i.off).map((i) => [i.on, i.had ?? null]).slice(0, 1), await hears(ann)], [[[day(7), day(6)]], []])
// What a second reader found: each of these was red.
const again2 = async (set = {}) => { await db(`DELETE FROM club_posts WHERE id = '${ch}'`); await db(`DELETE FROM news WHERE key IN ('club-changed:${ch}', 'club-off:${ch}')`); await db(`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date, at_time, track_id) VALUES ('${ch}', '${club}', '${boss.id}', ${Date.now() - 2 * 864e5}, 'Bring slicks', '${set.on ?? day(5)}', '09:30', ${set.track === null ? 'NULL' : `'${track}'`})`); await answer(ann, ch, { yes: true }); await answer(ben, ch, { yes: false }); await look(ann, ben) }
await again2(); await change({ on: day(6) }); await look(ann, ben); await change({ on: day(7) }); await change({ on: day(5) })
same('who read that it moved is told that it is back, though a second move went unread', [await unseen(ann), (await hears(ann)).map((x) => [x[0], x[2]]), await unseen(ben)], [1, [[day(5), null]], 1])
await again2(); await change({ on: day(6) }); await look(ann); await boss.ask(`${K}remind`, ch); await change({ on: day(5) })
same('and though they were reminded in between', [await unseen(ann), (await hears(ann)).length], [1, 1])
await again2(); await change({ on: day(6) }); await look(ann); await change({ at: '10:00' }); await change({ at: '09:30' })
same('back at what they read last, there is nothing new', [await unseen(ann), (await hears(ann)).length], [0, 1])
await again2(); await change({ at: '10:00', text: 'x' }); await change({ at: '09:30', text: 'Bring slicks' })
same('words and all put back unread: gone', await hears(ann), [])
await again2(); await change({ on: day(6), text: 'x' }); await change({ on: day(5) })
same('who cannot come hears of the date alone', [await hears(ben), (await hears(ann))[0][4]], [[], 'words'])
await again2(); await db(`UPDATE club_answers SET on_date = NULL, at_time = NULL, track_id = NULL WHERE post_id = '${ch}'`)
const old = await row(ann); await change({ on: day(6) })
same('an answer the Worker before this one wrote counts, and is one to the day it was', [old.day.yes, old.me, (await row(ann)).day.yes, (await row(ann)).me.was], [1, { yes: true, text: '' }, 0, { yes: true, on: day(5), at: '09:30' }])
await again2(); await change({ at: '07:00' })
ok('nor is an answer to another time than they saw, or a no to another date, taken', await cid.fails('invalid', `${K}answer`, ch, { yes: true, on: day(5), at: '09:30' }) && await cid.fails('invalid', `${K}answer`, ch, { yes: false, on: day(4) }) && (await answer(cid, ch, { yes: false, on: day(5), at: '07:00' })).me.yes === false)
await again2({ track: null }); await change({ trackId: track })
same('a track where there was none', (await row(ann)).me.was, { yes: true, on: day(5), at: '09:30', track: null })
await again2(); await db(`UPDATE club_answers SET track_id = 'gone-${run}' WHERE post_id = '${ch}'`); await db(`UPDATE club_posts SET track_id = NULL WHERE id = '${ch}'`)
same('a track that is no more is no change of anybody', (await row(ann)).me, { yes: true, text: '' })
await again2({ on: day(-1) })
same('yesterday can still be another hour here: it is today west of us', (await change({ at: '19:00' })).post.day.at, '19:00')
await again2(); const heardOf1 = await change({ at: '10:00' }), sentAgain = await change({ at: '10:00' }); await db(`UPDATE club_answers SET yes = NULL WHERE post_id = '${ch}'`)
same('sent again it says that they were told; with nobody who said yes it does not', [heardOf1.told, sentAgain.told, (await change({ at: '10:30' })).told], [true, true, false])
await db(`DELETE FROM club_posts WHERE id = '${ch}'`); await db(`DELETE FROM news WHERE key = 'club-changed:${ch}'`)

const past = `cp-past-${run}`
await db(`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date) VALUES ('${past}', '${club}', '${boss.id}', ${Date.now() - 9e8}, 'Past', '${day(-4)}')`)
const answerOld = () => db(`INSERT INTO club_answers (id, post_id, user_id, yes, text, at, on_date) VALUES ('ca-${past}', '${past}', '${ann.id}', 1, '', 1, '${day(-4)}')`)
same('of a day that is over the words can be put right, and not the date, and nobody is told', [await boss.fails('invalid', `${K}change`, past, { on: day(4) }), (await answerOld(), await boss.ask(`${K}change`, past, { text: 'Past.' })).post.text, (await ann.ask('social/activity')).items.some((i) => i.changed && i.href.endsWith(past))], [true, 'Past.', false])
await db(`DELETE FROM club_posts WHERE id = '${past}'`)

// ---- a day to come under all that was said since (SRV-101)
const put = (id, ago, on) => db(`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date) VALUES ('${id}-${run}', '${club}', '${boss.id}', ${began - ago * 6e4}, 'Late', ${on ? `'${on}'` : 'NULL'})`), late = ['cp-far', 'cp-near', 'cp-gone'].map((x) => `${x}-${run}`)
await Promise.all([put('cp-far', 90, day(20)), put('cp-near', 91, day(9)), put('cp-gone', 92, day(-6)), ...[1, 2, 3, 4, 5].map((n) => put(`cp-thanks${n}`, -n))])
const top = await posts(ann), under = await ann.ask(`${K}posts`, club, top.next), led = (id, p = ann) => p.ask(`${K}posts`, club, null, id)
same('one that is asked for goes along, however far down; of another club, or none, it does not', [((await led(late[2])).ahead ?? []).some((x) => x.id === late[2]), (await led('cp-never')).ahead.filter((x) => late.includes(x.id)).length, await out.fails('forbidden', `${K}posts`, club, null, late[2])], [true, 2, true])
same('the days to come that stand further down go along with the first page, the next first, and none that is over', [top.items.some((x) => late.includes(x.id)), (top.ahead ?? []).filter((x) => late.includes(x.id)).map((x) => x.id), 'ahead' in under], [false, [late[1], late[0]], false])
await db(`DELETE FROM club_posts WHERE text = 'Late' AND club_id = '${club}'`)

// ---- quiet, muted, blocked
await cid.ask(`${K}setQuiet`, club, true); await cid.ask(`${K}setQuiet`, club, true); await ben.ask('social/mute', boss.h, true)
const p3 = (await tell({ text: 'Third' }, `told-${run}-3`)).id
same('quiet, or muted who says it: nothing in Activity, and it is on the page', [await Promise.all([ann, ben, cid].map(async (p) => (await news(p)).some((i) => i.text === 'Third'))), await sees(p3, ann, ben, cid), (await posts(cid)).quiet], [[true, false, false], 'true,true,true', true])
await ben.ask('social/mute', boss.h, false); await cid.ask(`${K}setQuiet`, club, false)
ok('and again as before', !('quiet' in (await posts(cid))) && await out.fails('forbidden', `${K}setQuiet`, club, true) && await cid.fails('invalid', `${K}setQuiet`, club, 'x'))
await boss.ask('social/mute', ben.h, true)
same('words of who is muted are left out, that they come is not', (await posts(boss)).items.find((x) => x.id === p1).answers.filter((a) => a.user.id === ben.id).map((a) => [a.yes, a.text]), [[true, '']])
await boss.ask('social/mute', ben.h, false)
await ann.ask('social/block', ben.h)
same('blocked: of each other nothing, of a third all', await Promise.all([ann, ben, boss].map(async (p) => { const x = (await posts(p)).items.find((y) => y.id === p1); return [x.day.yes, x.answers.length] })), [[1, 1], [1, 1], [2, 2]])
await ann.ask('social/block', ben.h, false)
await cid.ask('social/block', boss.h)
const fourth = await tell({ text: '1. Ann\t0:32.5\r\n2. Ben +0.02\n\n\n\nWell driven\u0007' }, `told-${run}-4`), p4 = fourth.id   // five an hour: this one shows the lines too
same('a result keeps its lines, each as plain as any words', fourth.text, '1. Ann 0:32.5\n2. Ben +0.02\n\nWell driven')
same('who blocked who says it reads none of it', [await sees(p4, cid, ann), (await news(cid)).length, await cid.fails('not-found', `${K}answer`, p4, { text: 'x' })], ['false,true', 0, true])
await cid.ask('social/block', boss.h, false)

// ---- reported, and put away by staff
await ann.ask('social/report', 'club-post', p2, 'Spam'); await boss.ask('social/report', 'club-answer', (await posts(boss)).items.find((x) => x.id === p2).answers[0].id, 'Spam')
const staff = await as('ties_staff')
if (await staff.fails('not-found', 'more/staff/reports')) ok('ties_staff is staff (npm run try sees to it; one file by itself: scripts/staff.mjs)', false)
else {
  const open = await reportsOf(staff), a = open.find((r) => r.kind === 'club-post' && r.aboutId === p2), b = open.find((r) => r.kind === 'club-answer' && r.who?.id === ann.id)
  same('staff read what was said, and by whom', [a?.text, a?.who.id, b?.who.id], ['New colours', boss.id, ann.id])
  await staff.ask('more/staff/decide', a.key, 'hide', 'Not here'); await staff.ask('more/staff/decide', b.key, 'hide', 'Not here')
  same('hidden: its own writer sees it, nobody else', await sees(p2, boss, ann, ben), 'true,false,false')
  same('of an answer too', (await posts(boss)).items.find((x) => x.id === p2).answers.length, 0)
  await staff.ask('more/staff/hide', 'club-post', p2, false)
  same('and put back', await sees(p2, ann, ben), 'true,true')
  await answer(ann, p2, { text: 'Nice.' }); await answer(ann, p2, { text: '' }); await answer(ann, p2, { text: 'Nice' })
  same('the answer stays out of sight, whatever its writer makes of it; they see it', [(await posts(boss)).items.find((x) => x.id === p2).of, (await posts(ann)).items.length, (await db(`SELECT hidden_at IS NOT NULL AS h FROM club_answers WHERE post_id = '${p2}'`))[0].results.rows[0][0]], [0, 4, 1])
  await staff.ask('more/staff/hide', 'club', club, true)
  ok('a club that is hidden tells nobody anything', !(await ann.raw(`${K}posts`, club)).value?.items.length && !(await news(ann)).length)
  await staff.ask('more/staff/hide', 'club', club, false)
}

// ---- left, and gone
await join(ben, false)
ok('who left reads none of it, and is counted no more', await ben.fails('forbidden', `${K}posts`, club) && !(await news(ben)).length && (await posts(boss)).items.find((x) => x.id === p1).day.yes === 1)
await cid.ask(`${K}setQuiet`, club, true); await join(cid, false); await join(cid, true); await join(ben, true)
same('back in it: what was said is there, and it is not quiet', [(await posts(ben)).items.length, 'quiet' in (await posts(cid))], [4, false])
ok('taken back by who said it alone', (await ann.raw(`${K}dropPost`, p3), await sees(p3, ann)) === 'true')
await boss.ask(`${K}dropPost`, p3); await boss.ask(`${K}dropPost`, p3)
same('gone, from Activity too, with its answers', [await sees(p3, boss, ann), (await news(ann)).some((i) => i.text === 'Third'), await boss.fails('not-found', `${K}answer`, p3, { text: 'x' })], ['false,false', false, true])
const mine = JSON.stringify(await boss.ask('more/account/takeOut')), hers = JSON.stringify(await ann.ask('more/account/takeOut'))
ok('what they said is in what they take with them', mine.includes('New colours') && hers.includes('Nice') && !hers.includes('New colours'))
await boss.ask('social/block', cid.h); await boss.ask('social/block', cid.h, false)
// Four of this hour, whenever those above were said.
await unbroken(36e5, 10); const hour = Math.floor(Date.now() / 36e5), codeOf = async (n) => (await boss.once(`${K}tell`, club, { text: `No. ${n}` }, `told-${run}-${n}`)).error?.code ?? 'said'
await db(`INSERT INTO limits (key, n, ends_at) VALUES ('club-tell|${boss.id}|${hour}', 4, ${(hour + 1) * 36e5}) ON CONFLICT (key) DO UPDATE SET n = 4`)
same('five an hour, and no more', [await codeOf(5), ...await Promise.all([6, 7].map(codeOf))], ['said', 'unavailable', 'unavailable'])
same('and what was said before is answered all the same', (await tell(ask, `told-${run}-1`)).id, p1)
await db(`INSERT INTO club_posts (id, club_id, by_id, at, text) SELECT 'told-${run}-' || value, '${club}', '${boss.id}', value, 'old ' || value FROM json_each('[1,2,3,4,5,6,7,8,9,10,11,12]')`)
const first = await posts(ann), next = await ann.ask(`${K}posts`, club, first.next)
same('by pages', [first.items.length, next.items.length, new Set([...first.items, ...next.items].map((x) => x.id)).size, typeof next.next], [5, 5, 10, 'string'])

// ---- with laps
const own = await (async () => { const g = await sampleDrive(); return boss.ask('social/share', { track: { name: `Told ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private' }) })(), [la, lb] = await samplePair(7), hour2 = () => db(`DELETE FROM limits WHERE key LIKE 'club-tell%' AND instr(key, '|${boss.id}|')`)
await hour2()
const pairIn = await tell({ text: 'Look at the hairpin', attach: { kind: 'compare', a: la.id, b: lb.id } }, `told-${run}-w1`), at2 = async (who, id) => (await posts(who)).items.find((p) => p.id === id)
same('two laps go with it, and everybody has them', [pairIn.attach.laps.map((l) => l.id), (await at2(ben, pairIn.id)).attach.laps.map((l) => l.id), 'attach' in (await at2(ben, p2) ?? {})], [[la.id, lb.id], [la.id, lb.id], false])
const shut_ = await tell({ text: 'Mine', attach: { kind: 'lap', postId: own.id } }, `told-${run}-w2`), theirs = (await at2(ben, shut_.id)).attach
same('of one only its driver may see the others hear that it is not there, and no more', [shut_.attach.laps.length, theirs], [1, { ref: { kind: 'lap', postId: own.id }, gone: true }])
await ben.ask('social/report', 'club-post', pairIn.id, 'Spam'); const seenBy = (await reportsOf(await as('ties_staff'))).find((r) => r.aboutId === pairIn.id)
same('staff read that something went with it', [seenBy?.text ?? seenBy?.was?.text, seenBy?.now?.text ?? null], Array(2).fill('Look at the hairpin\n(with a compare)'))
await ben.ask('social/block', la.author.handle)
ok('nor has who is parted from a driver in it', (await at2(ben, pairIn.id)).attach.gone === true); await ben.ask('social/block', la.author.handle, false)
ok('what is not there, or is none of these, is refused, and takes nothing of the hour', await boss.fails('not-found', `${K}tell`, club, { text: 'x', attach: { kind: 'lap', postId: 'nothing' } }) && await boss.fails('invalid', `${K}tell`, club, { text: 'x', attach: { kind: 'duel', id: 'x' } }) && await boss.fails('invalid', `${K}tell`, club, { text: 'x', attach: 'x' }) && await boss.fails('invalid', `${K}tell`, club, { attach: { kind: 'compare', a: la.id, b: lb.id } })
  && (await db(`SELECT SUM(n) FROM limits WHERE key LIKE 'club-tell|%' AND instr(key, '|${boss.id}|')`))[0].results?.rows?.[0]?.[0] === 2)
await ann.ask('more/account/close', ann.h)
ok('nor is any of it left in what was reported', !(await db(`SELECT COUNT(*) AS n FROM reports WHERE kind = 'club-answer' AND was LIKE '%${ann.h}%'`))[0].results.rows[0][0])
ok('an account that is closed: its answers go with it', !(await posts(boss)).items.some((x) => x.answers.some((a) => a.user.id === ann.id)) && (await db(`SELECT COUNT(*) AS n FROM club_answers WHERE user_id = '${ann.id}'`))[0].results.rows[0][0] === 0)
await boss.ask('more/account/close', boss.h)
same('and its words', [(await db(`SELECT COUNT(*) AS n FROM club_posts WHERE by_id = '${boss.id}'`))[0].results.rows[0][0], (await news(ben)).length], [0, 0])
done()
