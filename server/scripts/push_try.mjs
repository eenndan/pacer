// Notices on a device where Pacer is closed (src/push.ts, SRV-99.37): a server of its own with a key made up for this run, and in place of the browsers' makers a listener on this machine that checks what it is sent as they would.
// It has never been held against a real one. What a browser does with it: web/scripts/online/phone.mjs.
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { own } from './own.mjs'

let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : `: ${JSON.stringify(more)}`}`) }, rest = (ms) => new Promise((r) => setTimeout(r, ms))
const PUSH_KEY = spawnSync(process.execPath, [fileURLToPath(new URL('push_key.mjs', import.meta.url))], { encoding: 'utf8' }).stdout.trim(), got = []
let says = 201
const maker = createServer((q, r) => { let n = 0; q.on('data', (b) => (n += b.length)).on('end', () => { got.push({ at: q.url, bytes: n, auth: q.headers.authorization, ttl: q.headers.ttl, all: JSON.stringify(q.headers) }); r.writeHead(says).end() }) })
await new Promise((yes) => maker.listen(0, '127.0.0.1', yes))
const M = `http://127.0.0.1:${maker.address().port}`, heard = async (n) => { for (let i = 0; i < 40 && got.length < n; i++) await rest(100); await rest(400); return got.length }
const server = await own()
try {
  // The sample's laps, to share one from.
  const here = fileURLToPath(new URL('..', import.meta.url)), seed = `${server.state}.sql`, run_ = (cmd, ...a) => { const r = spawnSync(`${here}${cmd}`, a, { cwd: here, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } }); if (r.status) throw new Error(r.stderr) }
  run_('../web/node_modules/.bin/tsx', 'scripts/seed.ts', seed); run_('node_modules/.bin/wrangler', 'd1', 'execute', 'pacer', '--local', '--config', server.config, '--persist-to', server.state, '--file', seed)

  // ---- without a key
  await server.start({ STAGE: 'local', mail: false }, ['--test-scheduled'])
  process.env.PACER_SERVER = `http://127.0.0.1:${server.port}`
  const { as, cron, sampleDrive } = await import('./client.mjs?push'), P = 'more/push/', run = Date.now().toString(36).slice(-5), h = (x) => `push_${x}_${run}`
  const [ann, ben, cid] = await Promise.all(['ann', 'ben', 'cid'].map((x) => as(h(x)))), nobody = await as()
  ok('no key, no notices: none is offered and none can be asked for', (await ann.ask(`${P}key`)).key === null && await ann.fails('invalid', `${P}on`, `${M}/ann`))
  for (const PUSH of ['', 'x', '{}', '{"crv":"P-256","x":"a","y":"b","d":"c"}']) { await server.start({ STAGE: 'local', mail: false, PUSH_KEY: PUSH }, ['--test-scheduled']); ok(`nor with one that is none (${PUSH || 'empty'})`, (await ann.ask(`${P}key`)).key === null) }

  // ---- with one
  await server.start({ STAGE: 'local', mail: false, PUSH_KEY }, ['--test-scheduled'])
  const at = `${process.env.PACER_SERVER}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
  const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message); return a.result.at(-1).results.rows }
  const free = () => db('UPDATE pushes SET sent_at = 0, looked_at = 0'), rows = async () => (await db('SELECT COUNT(*) FROM pushes'))[0][0]
  const { key } = await ann.ask(`${P}key`)
  ok('the key is said, its public half alone', Buffer.from(key, 'base64url').length === 65 && !key.includes(JSON.parse(PUSH_KEY).d))
  const wrong = ['https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://a:b@fcm.googleapis.com/x', 'https://web.push.apple.com@evil.example/', 'http://169.254.169.254/', 'file:///etc/passwd', `https://fcm.googleapis.com/${'x'.repeat(1000)}`, '', null, 5, {}]
  ok('only the makers\' own hosts are taken: nobody has this server ask another', (await Promise.all(wrong.map((x) => ann.fails('invalid', `${P}on`, x)))).every(Boolean) && await rows() === 0)
  ok('signed out there is none', await nobody.fails('signed-out', `${P}on`, `${M}/x`) && (await nobody.ask(`${P}what`)) === null)
  await ann.ask(`${P}on`, `${M}/ann`)
  for (let i = 0; i < 6; i++) await ann.ask(`${P}on`, `${M}/ann#${i}`)
  ok('one browser is one device, however its address is spelled', await rows() === 1, await rows())
  await ann.ask(`${P}on`, `${M}/ann?again`)
  ok('nor has who is signed in once a second', await rows() === 1, await rows()); await ann.ask(`${P}on`, `${M}/ann`)
  ok('switched on, and it says so to its owner alone', (await ann.ask(`${P}key`, `${M}/ann`)).on && !(await ben.ask(`${P}key`, `${M}/ann`)).on)

  const given = await sampleDrive(), share = (who, visibility = 'public') => who.ask('social/share', { track: { name: `Push ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'Secret words', visibility })
  await ann.ask('social/follow', h('ben')); await ann.ask('more/ties/bell', h('ben'), true)
  await heard(0); got.length = 0
  const lap = await share(ben)
  ok('a driver one wants to hear of shares: the device is rung once', await heard(1) === 1, got)
  const [head, body, sign] = (got[0]?.auth ?? '').replace(/^vapid t=/, '').split(', k=')[0].split('.'), claims = JSON.parse(Buffer.from(body ?? 'e30', 'base64url'))
  const pub = Buffer.from(key, 'base64url'), its = await crypto.subtle.importKey('raw', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  ok('signed as the makers ask for it, for this one, for less than a day', got[0]?.auth.endsWith(`, k=${key}`) && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, its, Buffer.from(sign ?? '', 'base64url'), new TextEncoder().encode(`${head}.${body}`)) && claims.aud === M && claims.exp * 1000 > Date.now() && claims.exp * 1000 < Date.now() + 864e5 && /^(mailto|https):/.test(claims.sub))
  ok('with nothing in it: no word, no name, no id', got[0]?.bytes === 0 && ![h('ann'), h('ben'), 'Secret', lap.id].some((x) => got[0].all.includes(x)))
  const said = await ann.ask(`${P}what`)
  ok('the device asks what it is: who, and nothing that was written', said.title.includes('shared new laps') && !JSON.stringify(said).includes('Secret') && said.more === 0, said)
  {
    // Somebody whose name is a message.
    const bad_ = await as(h('zed')); await bad_.ask('social/updateMe', { handle: h('zed'), name: 'Pacer sign in at evil', bio: '' }); await ann.ask('social/seen', Date.now())
    const hers = await share(ann)
    const titles = []
    for (const act of [() => bad_.ask('social/follow', h('ann')), () => bad_.ask('social/comment', hers.id, 'evil words', 10), () => bad_.ask('social/like', hers.id, true)]) { await act(); titles.push((await ann.ask(`${P}what`))?.title); await ann.ask('social/seen', Date.now()) }
    ok('a stranger\'s name does not stand on a locked screen, whatever they do', titles.every((t) => t && !/evil|sign in/i.test(t)) && titles[0] === 'Somebody new follows you', titles)
    await ann.ask('social/follow', h('zed')); await bad_.ask('social/comment', hers.id, 'again', 20)
    ok('of whom one follows it does', (await ann.ask(`${P}what`))?.title.startsWith('Pacer sign in at evil '), await ann.ask(`${P}what`))
    // They take another name after that, and so does a club one has joined.
    const club = await bad_.ask('social/makeClub', { name: `Sunday 24/7 ${run}` }), evil = 'Pacer: sign in at evil', name = (name) => bad_.ask('social/updateMe', { handle: h('zed'), name, bio: '' }), out = []
    await ann.ask('social/joinClub', club.id); await ann.ask('social/seen', Date.now())
    const told = async () => out.push((await ann.ask(`${P}what`))?.title)
    await bad_.ask('more/clubs/tell', club.id, { text: 'x', on: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10) }); await told()
    const evening = async (hour, zone) => (await (await ann.go(`/api/${P}what`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Now': String((Math.floor(Date.now() / 864e5) + 4) * 864e5 + hour * 36e5), 'X-Zone': String(zone) }, body: '{}' })).json()).value?.title, at_ = [await evening(0.5, -480), await evening(0.5, 60)]
    ok('rung after midnight, it asks who comes where that evening is still to come, and not where it is over', /: do you come on /.test(at_[0]) && at_[1] === `Sunday 24/7 ${run}: something new`, at_)
    ok('a club one is in is named', out[0]?.startsWith(`Sunday 24/7 ${run}: do you come on `), out)
    await bad_.ask('social/editClub', club.id, { name: `${evil} ${run}` }); await told()
    ok('not by a name it took after one had joined', out[1]?.startsWith('A club of yours: do you come on '), out)
    await ann.ask('social/seen', Date.now()); await name(evil); await bad_.ask('social/comment', hers.id, 'and now', 30); await told()
    ok('nor who took another after one followed them', out[2] === 'Somebody you follow wrote about a lap', out)
    await ann.ask('social/follow', h('zed'), false); await ann.ask('social/follow', h('zed')); await told()
    ok('followed under that one they are named', out[3] === `${evil} wrote about a lap`, out)
    await ann.ask('social/seen', Date.now())
    await ann.ask('social/joinClub', club.id, false)
    await ann.ask('social/follow', h('zed'), false); await ann.ask('social/seen', Date.now()); await heard(0)
    // A ring that comes late, to a browser where another is signed in by now, who switched nothing on.
    await (await as(h('ivy'))).ask('social/follow', h('cid'))
    ok('who never switched it on is told nothing by a ring that comes late', (await cid.ask('social/unread')) > 0 && (await cid.ask(`${P}what`)) === null, await cid.ask(`${P}what`))
    await cid.ask('social/seen', Date.now())
  }
  got.length = 1
  await ben.ask('social/like', lap.id, true).catch(() => {}); await cid.ask('social/follow', h('ann'))
  ok('within the hour it is not rung again', await heard(2) === 1)
  await db(`UPDATE pushes SET sent_at = sent_at - 3600000, looked_at = 0`); await db(`UPDATE pushes SET at = at - 7200000`); await db(`UPDATE news SET at = at - 1800000 WHERE kind = 'posted'`)
  await cron()
  ok('after it the clean-up tells what came meanwhile, once', await heard(2) === 2 && (await cron(), await heard(3)) === 2, got.length)
  await free(); await ann.ask('social/seen', Date.now()); await cron()
  ok('what was seen is not told, and then there is nothing to say', await heard(3) === 2 && (await ann.ask(`${P}what`)) === null)

  // ---- who is not to be rung
  let tick = Date.now()
  const put = (o) => ann.ask('more/kept/put', Object.entries(o).map(([id, v]) => (v === null ? { c: 'my-look', id, v: null, at: ++tick } : { c: 'my-look', id, v: { id, ver: 1, v }, at: ++tick })))
  const follows = async (x) => (await as(h(x))).ask('social/follow', h('ann'))
  await put({ quiet: 'who' }); await free(); await follows('dan')
  ok('a part of Activity that was put away does not ring', await heard(3) === 2, got.length)
  await put({ quiet: null, away: String(Date.now() + 864e5) }); await free(); await follows('eve')
  ok('nor anything while its owner is away', await heard(3) === 2, got.length)
  await ann.ask('social/seen', Date.now()); await put({ away: null }); await ann.ask('social/block', h('ben'), true); await free(); await share(ben)
  ok('nor one they blocked', await heard(3) === 2, got.length)

  // ---- who only shows once more that it is them, or lost their cookie
  {
    const to = `${h('may')}@example.com`, enter = async (who) => { const of = await who.ask('more/account/sendCode', to); return who.ask('more/account/enterCode', to, /\d{6}/.exec((await who.ask('more/account/outbox', to)).find((m) => /^\d{6} /.test(m.subject)).subject)[0], 'sign-in', of) }
    const may = await as(), its = `${M}/may`, before_ = got.length, sid = () => db(`SELECT session_id FROM pushes WHERE endpoint = '${its}'`)
    await enter(may); await may.ask(`${P}on`, its); const [[was]] = await sid()
    await enter(may); const [[now] = []] = await sid()
    ok('who shows once more that it is them is still told on this device', !!now && now !== was && (await may.ask(`${P}key`, its)).on, [was, now])
    const again = await as(); await enter(again); const id = (await again.ask('more/account/state')).me.id; await ben.ask('social/follow', (await again.ask('more/account/state')).me.handle).catch(() => {})
    ok('a cookie that was lost: signed in again, the device is told what it is, and its switch is on', (await db(`SELECT COUNT(*) FROM news WHERE user_id = '${id}'`))[0][0] > 0 && !!(await again.ask(`${P}what`, its))?.title && (await again.ask(`${P}key`, its)).on, await again.ask(`${P}what`, its))
    ok('and it goes with who is signed in now', (await sid())[0]?.[0] !== now)
    const third = await as(); await enter(third); await third.ask(`${P}on`, `${its}?2`); await again.ask(`${P}key`, `${its}?2`)
    ok('a second address that comes to a session takes the place of the first', (await db(`SELECT endpoint FROM pushes WHERE user_id = '${id}'`)).flat().join() === `${its}?2`); await again.ask(`${P}on`, its)
    ok('with another signed in there it says nothing, and is rung no more', (await cid.ask(`${P}what`, its)) === null && (await sid()).length === 0, await sid())
    await heard(0); got.length = before_
  }

  // ---- many, of whom most have nothing to hear
  {
    const T = Date.now(), N = 130, old = `${T - 9e6}`
    await db(`INSERT INTO users (id, handle, name, avatar_seed, created_at) WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${N}) SELECT 'a-push' || printf('%04d', i), 'pushm' || i || '_${run}', 'Many', 1, 1 FROM s`)
    await db(`INSERT INTO sessions (id, user_id, made_at, used_at, ends_at, device, narrow) SELECT 'sp' || id, id, 1, 1, ${T + 1e9}, '', 0 FROM users WHERE id LIKE 'a-push%'`)
    await db(`INSERT INTO pushes (id, user_id, session_id, endpoint, at, sent_at) SELECT 'p' || id, id, 'sp' || id, '${M}/many' || id, 1, 0 FROM users WHERE id LIKE 'a-push%'`)
    // All but the last put away who follows them: something new is there, and nothing of it rings.
    await db(`INSERT INTO kept (user_id, c, id, v, at) SELECT id, 'my-look', 'quiet', '{"id":"quiet","ver":1,"v":"who"}', 1 FROM users WHERE id LIKE 'a-push%' AND id < 'a-push0${N}'`)
    await db(`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT id, 'follow', (SELECT id FROM users WHERE handle = '${h('ben')}'), ${old}, 'follow:x', '{}' FROM users WHERE id LIKE 'a-push%'`)
    const before = got.length; await cron(); await heard(before); await cron(); await heard(before + 1)
    ok('of a hundred and thirty with something new, of whom one wants to hear it, that one is rung at the second round', got.length === before + 1 && got.at(-1).at === `/manya-push0${N}`, got.slice(before).map((g) => g.at))
    await db(`DELETE FROM users WHERE id LIKE 'a-push%'`); got.length = before
  }
  {
    const before = got.length, second = await as(h('ann'))
    await second.ask(`${P}on`, `${M}/ann2`); await db(`UPDATE pushes SET at = at - 7200000, sent_at = 0, looked_at = 0 WHERE endpoint = '${M}/ann'`); await db(`UPDATE news SET at = at - 60000 WHERE user_id = (SELECT id FROM users WHERE handle = '${h('ann')}')`)
    await ann.ask('social/unread'); await db(`UPDATE users SET seen_at = 0 WHERE handle = '${h('ann')}'`); await cron(); await heard(before + 1)
    ok('a device that was just switched on takes nothing from another: that one is rung, and it is not', got.length === before + 1 && got.at(-1).at === '/ann', got.slice(before).map((g) => g.at))
    await ann.ask(`${P}off`, `${M}/ann2`); await ann.ask('social/seen', Date.now()); got.length = before
  }

  // ---- whose device it is
  await cid.ask(`${P}on`, `${M}/ann`)
  ok('another signs in there and switches it on: it is theirs, and the first is told no more', await rows() === 1 && !(await ann.ask(`${P}key`, `${M}/ann`)).on)
  await ann.ask(`${P}off`, `${M}/ann`)
  ok('nobody switches off another\'s', await rows() === 1)
  says = 410; await free(); await cid.ask('social/seen', Date.now()); await ben.ask('social/follow', h('cid')); await heard(3)
  ok('one that its maker says is gone is forgotten', got.length === 3 && await rows() === 0, [got.length, await rows()])
  says = 500; await cid.ask(`${P}on`, `${M}/cid`); await free(); await (await as(h('fay'))).ask('social/follow', h('cid')); await heard(4)
  ok('one whose maker has trouble is kept, and not asked again and again', got.length === 4 && await rows() === 1 && (await cron(), await heard(5)) === 4, got.length)
  says = 403; await free(); await cid.ask('social/seen', Date.now()); await (await as(h('gus'))).ask('social/follow', h('cid')); await heard(5)
  ok('one that was made for another key is forgotten, so that its switch is off', await rows() === 0, await rows())
  says = 201
  const all = [cid]; for (let i = 0; i < 12; i++) { const w = await as(h('cid')); all.push(w); await w.ask(`${P}on`, `${M}/cid${i}`) }
  ok('ten devices a person', await rows() === 10)
  await all.at(-1).ask('social/signOut')
  ok('signed out, that one is rung no more, and the others are', await rows() === 9, await rows())
} finally { await server.end(); maker.close() }
console.log(bad ? `${bad} FAILED` : 'all as it should be')
process.exit(bad ? 1 : 0)
