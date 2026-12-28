// Who sees what is mine (SRV-102.9, .10): one's own best is one's best for oneself, also where only followers or nobody else see it; for others it is as if it were not there. And messages from nobody but
// whom one follows, who then cannot even ask.
import { as, done, monthOld, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), h = (x) => `min_${x}_${run}`, [me, riv, fan, other] = await Promise.all(['me', 'riv', 'fan', 'other'].map((x) => as(h(x)))), nobody = await as(), g = await sampleDrive()
await monthOld(me, riv, fan, other)
const share = (w, k, visibility = 'public', place = 'Mine') => { const s = Math.round((g.lapTimeS + k) * 1e3) / 1e3, f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f)
  return w.ask('social/share', { track: { name: `${place} ${run}` }, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility }) }
await share(other, -9); const slow = await share(me, 5), them = await share(riv, 2), best = await share(me, 0), mid = await share(me, 3), track = slow.track.id
await share(riv, 1, 'public', 'Alone'); const alone = await share(me, 0, 'followers', 'Alone')
await me.ask('social/rival', h('riv')); await riv.ask('social/rival', h('me')); await fan.ask('social/follow', h('me')); await me.ask('social/follow', h('riv'))
const key = (p) => p?.id, side = (v) => v.tracks.find((t) => t.track.id === track), honour = async (w, id) => { const p = (await w.raw('social/post', id)).value; return p?.honour ? `${p.honour.kind}${p.honour.stands ? '' : ' that was'}` : null }
/** Which of their laps each of the reader's own answers takes for their best there. */
const own = async () => ({ gaps: key(side((await me.ask('more/boards/gaps'))[0]).a), rivals: key(side((await me.ask('social/rivals'))[0]).a), table: key(side((await me.ask('more/boards/rivals'))[0]).a),
  versus: key(side(await me.ask('social/versus', h('me'), h('riv'))).a), other_way: key(side(await me.ask('social/versus', h('riv'), h('me'))).b), page: key((await me.ask('more/boards/versus', h('me'), h('riv'))).items.find((t) => t.track.id === track).a),
  bests: (await me.ask('more/circle/ownBests')).find((x) => x.track === track).id, learn: (await me.ask('social/learnFrom', slow.id)).mine.id })
for (const v of ['followers', 'private', 'public']) {
  await me.ask('social/setVisibility', best.id, v)
  const is = await own(); ok(`a best for ${v}: it is one's best in every answer of one's own`, Object.values(is).every((x) => x === best.id)); if (Object.values(is).some((x) => x !== best.id)) console.log('    ', is)
  ok('and has its badge, which no slower lap takes over', (await honour(me, best.id)) === 'best' && (await honour(me, mid.id)) === null)
}
await me.ask('social/setVisibility', best.id, 'followers')
ok('a track where one has no other lap is one of those both drove, for oneself', (await me.ask('social/versus', h('me'), h('riv'))).tracks.some((t) => t.a.id === alone.id))
ok('it ranks nowhere, and holds no record', (await me.ask('social/standing', best.id)).rank === null && (await me.ask('social/leaderboard', track)).every((r) => r.post.id !== best.id))

// ---- nobody else learns that there is one: what they are told is, to the letter, what they are told once it is gone
const asks = [['social/versus', h('me'), h('riv')], ['social/versus', h('riv'), h('me')], ['more/boards/versus', h('me'), h('riv')], ['social/user', h('me')], ['social/userFront', h('me')], ['social/userLaps', h('me')], ['social/progress', h('me')], ['social/post', slow.id], ['social/post', mid.id], ['social/post', best.id], ['social/post', them.id],
  ['social/leaderboard', track], ['social/regulars', track], ['more/boards/regulars', track], ['more/boards/top', track, {}], ['more/circle/badges', h('me')], ['more/boards/gaps'], ['more/boards/pinned'], ['social/rivals'], ['social/track', track], ['social/lapClocks', track, 'Senior'], ['social/standing', them.id], ['social/learnFrom', them.id]]
const told = async (w) => Promise.all(asks.map(async ([p, ...a]) => JSON.stringify(await w.raw(p, ...a)))), readers = { 'whoever pinned them': riv, 'a stranger': other, 'nobody signed in': nobody }
const [had, fans] = [await Promise.all(Object.values(readers).map(told)), await told(fan)]
ok('a follower sees the lap, and beside another the public one', fans[9].includes(best.id) && [0, 1, 2].every((i) => fans[i].includes(mid.id) && !fans[i].includes(best.id)))
await me.ask('social/remove', alone.id); await me.ask('social/remove', best.id)
const now = await Promise.all(Object.values(readers).map(told))
Object.keys(readers).forEach((who, i) => { const odd = asks.filter((_, j) => had[i][j] !== now[i][j]); ok(`${who} is told nothing by it`, !odd.length); if (odd.length) console.log('    ', odd.map(([p]) => p).join(' ')) })

// ---- who went past me
const hid = await share(me, 0.5, 'private'), news = async () => (await me.ask('social/activity')).items.filter((i) => i.kind === 'rival').map((i) => [i.lap.id, i.by?.id])
await share(riv, 1); ok('quicker than one\'s public lap and not than one\'s own best: nobody went past', (await news()).length === 0)
const past = await share(riv, 0.2), is = await news(); ok('quicker than that too: told, and of that lap', is.length === 1 && is[0][0] === hid.id && JSON.stringify(is).includes(past.id)); if (is.length !== 1) console.log('    ', is)
ok('who went past hears nothing of it', !JSON.stringify(await riv.ask('social/activity')).includes(hid.id))

await me.ask('social/setVisibility', hid.id, 'public'); await me.ask('social/setVisibility', hid.id, 'followers'); ok('it stays news when who sees that lap is another', (await news()).filter(([l]) => l === hid.id).length === 1)
await me.ask('social/remove', hid.id); ok('and goes with the lap', !(await news()).some(([l]) => l === hid.id))
// Somebody holds the record with one lap, and has a quicker one for themselves: who beats both is told of once.
const top = await share(me, 1, 'public', 'Twice'), under = await share(me, 0.5, 'private', 'Twice'), both = await share(riv, -1, 'public', 'Twice'); void top; void under
const twice = (await me.ask('social/activity')).items.filter((i) => ['beaten', 'rival'].includes(i.kind) && JSON.stringify(i).includes(both.id)); ok('who takes the record and passes one\'s best is told of once', twice.length === 1); if (twice.length !== 1) console.log('    ', twice.map((i) => i.kind))
// A follower sees two laps side by side, and the badge is on the quicker one.
const [q1, q2] = [await share(me, 5, 'public', 'Star'), await share(me, 4, 'followers', 'Star')]; await share(riv, -5, 'public', 'Star'); const q3 = await share(me, 4.5, 'public', 'Star')
ok('for a follower the quicker one is the best', (await honour(fan, q2.id)) === 'best' && (await honour(fan, q3.id)) === null)
ok('for others the best they see', (await honour(other, q3.id)) === 'best' && !(await other.raw('social/post', q2.id)).value); void q1

// ---- only whom I follow may write
const start = (w, ...to) => w.raw('community/messages/startThread', to.map(h)), say = (w, t, text) => w.raw('community/messages/send', t, { text }), M = 'community/messages/'
const opened = (await start(other, 'me')).value   // before the rule, and nothing said yet
const circle = (await start(other, 'me', 'fan')).value
ok('it is a rule there is', (await me.ask('social/setPrivacy', { messages: 'only' })).messages === 'only' && (await me.fails('invalid', 'social/setPrivacy', { messages: 'some' })))
const no = await start(fan, 'me'); ok('whom they do not follow cannot begin, and is told why', no.error?.code === 'forbidden' && /only from people they follow/.test(no.error.message))
ok('nor in a conversation that was opened before', (await say(other, opened.id, 'hello')).error?.code === 'forbidden')
ok('nor in a group that was opened before', (await say(other, circle.id, 'hello all')).error?.code === 'forbidden')
ok('nor by a group', (await start(fan, 'me', 'riv')).error?.code === 'forbidden')
const trio = (await start(fan, 'riv', 'other')).value; await say(fan, trio.id, 'three of us'); ok('nor by being put into one', (await fan.raw(`${M}addToThread`, trio.id, [h('me')])).error?.code === 'forbidden')
ok('nothing of it waits as a request', (await me.ask(`${M}threads`)).items.every((t) => !t.last))
const mine = (await start(riv, 'me')).value; await say(riv, mine.id, 'well driven'); const got = (await me.ask(`${M}threads`)).items.find((t) => t.id === mine.id)
ok('whom they follow writes, and it is no request', got?.last?.text === 'well driven' && !got.request)
const wrote = (await start(me, 'fan')).value; await say(me, wrote.id, 'hi'); ok('who is written to may answer', !(await say(fan, wrote.id, 'hi back')).error)
await me.ask('social/follow', h('riv'), false); ok('a conversation there is goes on', !(await say(riv, mine.id, 'and again')).error)
await me.ask('social/setPrivacy', { messages: 'following' }); ok('others may ask again after', !(await start(fan, 'me', 'other')).error)
done()
