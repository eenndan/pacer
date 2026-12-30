// What the online app says, where the app that stays on this machine says something else (SRV-11): [file of src/, its words there, the words here].
// Done to the source as `node online/build.mjs` reads it, so the default build has not a byte of it. Words that are no longer found stop that build and say where:
// change them here as well. More than words go this way only where a page needs a place for a piece of online/.
import { readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const HERE = 'this browser'
export const WORDS = [
  // ---- one's own page as others see it: before any other module (look.ts, SRV-102)
  ['main.ts', "import type { ChapterFile, Session } from './contracts'", "import '../online/look'\nimport type { ChapterFile, Session } from './contracts'"],
  // ---- the line: from the first file on, for each may be the one that does not come (offline.ts, SRV-94)
  ['social/nav.ts', "import { h, render } from 'preact'", "import '../../online/offline'\nimport { h, render } from 'preact'"],
  // ---- each person's own things on this device (home.ts)
  ['store/db.ts', "const NAME = 'pacer'", "import { home, settle } from '../../online/home'\nlet NAME = home()"],
  ['store/db.ts', '  if (opening) return opening\n', '  if (opening && NAME === home()) return opening\n  NAME = home()\n'],
  ['store/db.ts', '      resolve(db)\n', '      void settle(db).then(() => resolve(db))\n'],
  ['app/boot.ts', "new Worker(scanWorkerUrl, { type: 'module' })", "new Worker(scanWorkerUrl, { type: 'module', name: home() })"],
  // (With offline.ts: a page with a recording open is not loaded again for a file, SRV-94.)
  ['app/boot.ts', 'import scanWorkerUrl from', "import '../../online/offline'\nimport { home } from '../../online/home'\nimport scanWorkerUrl from"],
  ['app/reference.tsx', "new Worker(scanWorkerUrl, { type: 'module' })", "new Worker(scanWorkerUrl, { type: 'module', name: home() })"],
  ['app/reference.tsx', 'import scanWorkerUrl from', "import { home } from '../../online/home'\nimport scanWorkerUrl from"],
  ['app/Sectors.tsx', "new Worker(scanWorkerUrl, { type: 'module' })", "new Worker(scanWorkerUrl, { type: 'module', name: home() })"],
  ['app/Sectors.tsx', 'import scanWorkerUrl from', "import { home } from '../../online/home'\nimport scanWorkerUrl from"],
  // The laps are not in this store, so none is missed there: with that question nothing was ever noted, and a clip that broke off could not be made again (SRV-31).
  ['social/mine.ts', '(post?: unknown) => (post ? [{', '() => (postId ? [{'],
  // Nor does the library find them there: it asks the server (SRV-36).
  ['social/libraryWork.ts', "gets<{ post: Pick<LapPost, 'session'> }>('social', some.map((f) => `post:${f.id.slice(5)}`))", 'mineThere(some.map((f) => f.id.slice(5)))'],
  ['social/libraryWork.ts', "import { shapeOf } from './layouts'", "import { shapeOf } from './layouts'\nimport { mineThere } from '../../online/mineThere'"],
  // ---- what goes where
  ['social/ShareSheet.tsx', "import './shareSheet.css'", "import './shareSheet.css'\nimport { Goes } from '../../online/Goes'\nimport { Drove, dayOf, said as daySaid } from '../../online/Drove'"],
  // The day it was driven, where that is not today and its driver says so (SRV-64).
  ['social/ShareSheet.tsx', 'const key = useRef(requestKey()).current', 'const driven_ = useMemo(() => (demo ? null : dayOf(session, lap)), [session, lap]), [tells, setTells] = useState(daySaid), droveOn = tells ? driven_ : null\n  const key = useRef(requestKey()).current'],
  ['social/ShareSheet.tsx', "'Add', 'setup')}</>", "'Add', 'setup')}\n        {driven_ ? <Drove day={driven_} on={tells} set={(x) => { unfold(true); setTells(x) }} /> : null}</>"],
  ['social/ShareSheet.tsx', '|| !!noted\n', '|| !!noted || !!droveOn\n'],
  ['social/ShareSheet.tsx', '...(day ? { session: day } : {}) }', '...(day ? { session: day } : {}), ...(droveOn ? { droveOn } : {}) }'],
  ['social/ShareSheet.tsx', 'key.of([n, whole,', 'key.of([droveOn, n, whole,'],
  ['social/EditPost.tsx', "import { failed } from './ui'", "import { failed } from './ui'\nimport { dayText } from '../../online/Drove'"],
  ['social/EditPost.tsx', '[bad, setBad] = useState(false)', '[bad, setBad] = useState(false), [dated, setDated] = useState(true)'],
  ['social/EditPost.tsx', 'weightKg: null, ...setup } })', "weightKg: null, ...setup }, ...(post.droveOn && !dated ? { droveOn: null } : {}) })"],
  ['social/EditPost.tsx', "      {moved ? <p", "      {post.droveOn ? <Chip icon=\"calendar-blank\" on={dated} onClick={() => setDated(!dated)}>Counts on {dayText(post.droveOn)}</Chip> : null}\n      {moved ? <p"],
  ['social/Privacy.tsx', "'When it was recorded'", "'When it was recorded, unless you say the day'"],
  ['social/ShareSheet.tsx', '<div class="mk-body">{body}</div>', "<div class=\"mk-body\">{body}{panel ? null : <Goes video={film && v.video} picture={cover === 'picture'} whole={whole} busy={busy} last={step === 2} day={!!droveOn} />}</div>"],
  ['social/ShareSheet.tsx', "This browser didn't keep the picture.", "The picture didn't get there."],
  ['social/ShareSheet.tsx', 'unsafe = !demo && safe === false', 'unsafe = false'],   // a lap on the server is not this browser's to delete
  // A new track has its name for everybody: none is made up, and Post opens where it is given (SRV-15).
  ['social/ShareSheet.tsx', 'name: named || unnamed(all),', 'name: named,'],
  ['social/ShareSheet.tsx', 'const all = { ...startAt(mine &&', "if (there === NEW && !called) { setBusy(false); owe(true); return show('track') }\n      const all = { ...startAt(mine &&"],
  ['social/Settings.tsx', 'title="Everything stays in this browser" line="No server and no upload. The other drivers are invented, their laps simulated"', 'title="What you share is on the server" line="Your laps, their telemetry, your words, your settings, and a video if you add it. Recordings stay on this device"'],
  ['social/Settings.tsx', 'Your profile and laps stay here', 'Your laps stay on the server, your recordings on this device'],
  ['social/Settings.tsx', "name: 'Laps, telemetry and messages'", "name: 'Recordings and their telemetry'"],
  ['social/Settings.tsx', "ROOM_FILMS = 'Lap videos'", "ROOM_FILMS = 'Videos made here'"],
  ['social/Settings.tsx', "import { InstallEntry } from './Install'", "import { InstallEntry } from './Install'\nimport { BringLine } from '../../online/BringLine'"],
  ['social/Settings.tsx', '      <a class="st-line" href="#/library">', '      <BringLine />\n      <a class="st-line" href="#/library">'],
  ['social/Privacy.tsx', 'They stay in this browser: nobody else reads them.', 'We read them. Whoever it is about is not told by whom.'],
  ['social/Privacy.tsx', "const LEFT = ['The place on Earth'", "const LEFT = ['The recording itself', 'The place on Earth'"],
  ['social/Privacy.tsx', '<span>What a shared lap holds</span>', '<span>What goes to the server with a lap</span>'],
  ['pages/AboutPage.tsx', 'Your videos never leave this device.', 'Recordings stay here. Only what you share goes to the server.'],
  ['pages/AboutPage.tsx', '<b>Private</b><span>No upload, no tracking</span>', '<b>Yours</b><span>You choose who sees each lap. No tracking</span>'],
  ['pages/AboutPage.tsx', '<b>Kept</b><span>Laps, telemetry, tracks, posts and clips</span>', '<b>On the server</b><span>Laps you share, with telemetry, words and video</span>'],
  ['pages/AboutPage.tsx', '<b>Untouched</b><span>Your video files stay where they are</span>', '<b>On this device</b><span>Recordings, their file names and where you drove</span>'],
  ['pages/AboutPage.tsx', "To remove everything, clear this site's data in the browser's settings.", "What is here goes when you clear this site's data in the browser's settings. What you shared, and to take it along: Settings, Account."],
  ['social/Moderate.tsx', 'The report is kept in this browser. Nothing is sent anywhere in this version.', 'We read it. They are not told who reported them. Report it first; then, if you like, <a class="soc-link" href={props.at ? `#/notice?${encodeURIComponent(location.origin + location.pathname + props.at)}` : \'#/notice\'} onClick={(e) => e.currentTarget.closest(\'dialog\')?.close()}>say more in your own words</a>.'],
  ['social/Moderate.tsx', 'Kept with your reports. Nothing was sent anywhere: in this version nobody else reads them.', 'Thank you. We will look at it.'],
  ['social/Moderate.tsx', 'Kept on your page, in this browser.', 'Goes to us, not to them.', 2],
  ['social/Challenges.tsx', '<p class="k-meta">Kept in this browser</p>', '<p class="k-meta">Everyone can see it</p>'],
  ['social/Clubs.tsx', '<p class="k-meta">Kept in this browser</p>', '<p class="k-meta">Everyone can see it and join</p>'],
  ['social/Library.tsx', "'Every video you add, lap by lap.'", "'Every video you add, lap by lap. Recordings stay on the device they were opened on: those of another one come from the camera’s card, or from a backup made there.'"],
  ['social/OwnRecordings.tsx', 'In this browser alone: nobody sees them until you share a lap', 'On this device alone: nobody sees them until you share a lap'],
  ['app/Marks.tsx', `Yours stay in ${HERE}: a shared lap never carries them.`, 'Yours stay on this device: a shared lap never carries them.'],
  // ---- what a list asks once and not a card each (gather.ts)
  ['social/ChallengeList.tsx', 'api.club(props.club.id).then((c) => on && set(c.people)', 'facesOf(props.club.id).then((p) => on && set(p)'],
  ['social/ChallengeList.tsx', "import { useArt } from '../boards/lines'", "import { useArt } from '../boards/lines'\nimport { facesOf } from '../../online/gather'"],
  // Somebody who has been to many tracks: the eight they were on last, not a leaderboard each.
  ['compare/CompareStart.tsx', 'const mine = flat(await Promise.all(pages.map(async (t): Promise<Pair | null> => {', 'const last8 = new Set((await Promise.all(pages.map((t) => api.myLaps(t.track.id, { limit: 1 }).catch(() => [])))).flat().sort((a, b) => b.createdAt - a.createdAt).slice(0, 8).map((p) => p.track.id))\n  const mine = flat(await Promise.all(pages.filter((t) => last8.has(t.track.id)).map(async (t): Promise<Pair | null> => {'],
  // Nor every track, every record and whole leaderboards for it (SRV-70).
  ['compare/CompareStart.tsx', "import { soon } from '../kit/soon'", "import { soon } from '../kit/soon'\nimport { beenAt, closest, topTwo } from '../../online/gather'"],
  ['compare/CompareStart.tsx', 'me ? api.trackPages() : Promise.resolve([]), api.recordBook()', 'me ? beenAt().then((all) => all.map((track) => ({ track }))) : Promise.resolve([]), closest()'],
  ['compare/CompareStart.tsx', 'const tight = book.flatMap((t) => t.classes.flatMap((c) => (c.marginS !== null && c.marginS >= 0.15 ? [{ id: t.track.id, c }] : []))).sort((a, b) => a.c.marginS! - b.c.marginS!).slice(0, 7)', 'const tight = book.map((c) => ({ id: c.track, c }))'],
  ['compare/CompareStart.tsx', 'const [a, b] = await api.leaderboard(id', 'const [a, b] = await topTwo(id'],
  ['compare/CompareStart.tsx', 'const board = await api.leaderboard(t.track.id', 'const board = await topTwo(t.track.id'],
  ['social/Aside.tsx', "import { Pitch } from './Pitch'", "import { Pitch } from './Pitch'\nimport { front, pinned } from '../../online/gather'"],
  ['social/Aside.tsx', 'api.rivals()', 'pinned()'],
  ['social/Goals.tsx', "import { api } from './api'", "import { api } from './api'\nimport { rivalsBare } from '../../online/gather'"],
  ['social/Goals.tsx', '(): Promise<Gaps[]> => api.rivals()', '() => rivalsBare()'],
  ['social/Goals.tsx', 'standing(() => api.rivals())', 'standing(() => rivalsBare())'],
  ['social/Aside.tsx', 'api.records()', 'front()'],
  // ---- the small film where the picture is small or the line is slow (fit.ts, SRV-44)
  ['watch/Lap.tsx', "import { useFilm } from '../video/reels'", "import { useFilm } from '../video/reels'\nimport { fit } from '../../online/fit'"],
  ['watch/Lap.tsx', 'url = props.film ? video?.url : undefined', 'url = props.film ? fit(video) : undefined'],
  ['watch/Two.tsx', "import { useFilm } from '../video/reels'", "import { useFilm } from '../video/reels'\nimport { fit } from '../../online/fit'"],
  ['watch/Two.tsx', 'useFilm(both ? va!.url : null, ea)', 'useFilm(both ? fit(va) : null, ea)'],
  ['watch/Two.tsx', 'useFilm(both ? vb!.url : null, eb)', 'useFilm(both ? fit(vb) : null, eb)'],
  // A list says that there is a film and leaves its address out (server/src/dress.ts): Home took that for none and stood still. The card asks for the lap when it is to play.
  ['social/Card.tsx', "ready = media?.state === 'ready' && media.video", "ready = media?.state === 'ready'"],
  ['social/Card.tsx', "if (media?.state === 'ready' && media.video && !session)", "if (media?.state === 'ready' && !session)"],
  ['watch/begin.ts', 'return v ? { url: v.url,', 'return v ? { url: fit(v)!,'],
  ['watch/begin.ts', "import { gap } from '../app/format'", "import { gap } from '../app/format'\nimport { fit } from '../../online/fit'"],
  ['stories/StoryScene.tsx', "import { useFilm } from '../video/reels'", "import { useFilm } from '../video/reels'\nimport { fit } from '../../online/fit'"],
  ['stories/StoryScene.tsx', "=== 'ready' ? media.video?.url", "=== 'ready' ? fit(media.video)"],
  ['social/SideBySide.tsx', 'url: v.url, poster', 'url: fit(v)!, poster'],
  ['social/SideBySide.tsx', "import { lapLevel, ownLevel } from '../compare/level'", "import { lapLevel, ownLevel } from '../compare/level'\nimport { fit } from '../../online/fit'"],
  ['compare/CompareStage.tsx', 'url: v.url, next', 'url: fit(v)!, next'],
  ['compare/CompareStage.tsx', "import { lapLevel, ownLevel } from './level'", "import { lapLevel, ownLevel } from './level'\nimport { fit } from '../../online/fit'"],
  // The lap's own page is for looking closely: small only where the line would not carry the other. Its driver is told what became of a film put away, and can have it back.
  ['social/LapStage.tsx', "import { useFilm } from '../video/reels'", "import { useFilm } from '../video/reels'\nimport { fit } from '../../online/fit'"],
  ['social/LapStage.tsx', 'src = useFilm(film?.url, el)', 'src = useFilm(fit(film, true), el)'],
  ['social/LapPage.tsx', "import { LapStage } from './LapStage'", "import { LapStage } from './LapStage'\nimport { Less } from '../../online/less'"],
  // Its driver is told what becomes of a film nobody looks at, and can keep it or have it back.
  ['social/LapPage.tsx', '<div class="lp-acts">', '{isMine && (post.media?.less || post.media?.leaves) ? <Less key={post.id} post={post} /> : null}\n        <div class="lp-acts">'],
  // ---- there are only people here
  ['social/Explore.tsx', '<p class="ex-note"><span class="k-chip tag">Sample drivers</span></p>', ''],
  ['social/Search.tsx', 'Suggested for you <span class="k-chip tag">Sample drivers</span>', 'Suggested for you'],
  ['community/SendSheet.tsx', '<h3 class="k-meta sd-h">Sample drivers</h3>', '<h3 class="k-meta sd-h">Drivers</h3>'],
  ['messages/SendTo.tsx', "A sample driver\\'s lap goes in no file", 'Only your own laps go in a file'],
  ['messages/People.tsx', "${r.sample(user.id) ? ' · Sample' : ''}", ''],
  ['watch/Lap.tsx', '{post.mine || post.source ? null : <span class="w-tag">{post.demo ? \'Demo\' : \'Sample\'}</span>}', '{post.source ? <span class="w-tag">From a file</span> : post.demo && !post.mine ? <span class="w-tag">Demo</span> : null}'],
  // ---- without a camera (SRV-101)
  ['social/Film.tsx', '      <h3>At the track</h3>', '      <h3>With neither</h3>\n      <p>You can look at everybody’s laps and lay two over each other, say that you come, and have your places and times in a club’s race: who runs it types them. Corners of your own, Progress and a place on a leaderboard need one of the two above.</p>\n      <h3>At the track</h3>'],
  // ---- the owner's texts, and what of one's page anybody reads (rules.tsx)
  ['pages/AboutPage.tsx', "import './about.css'", "import { AboutRules } from '../../online/rules'\nimport './about.css'"],
  ['pages/AboutPage.tsx', '{lasting === false ? <SheetRow', '<AboutRules />\n      {lasting === false ? <SheetRow'],
  ['social/EditProfile.tsx', "setBio(e.currentTarget.value.replace(/\\n/g, ' '))} /></label>", "setBio(e.currentTarget.value.replace(/\\n/g, ' '))} /><span class=\"k-meta\">Anybody can read it, without an account too. Better not in it: where you will be, or a child’s age.</span></label>"],
  ['pages/AboutPage.tsx', 'line="Back up, restore, remove"', 'line="Open them, or make room"'],
  ['community/cards/PuzzleCard.tsx', ' <span class="k-chip tag">Sample</span>', ''],
  ['pages/PuzzlePage.tsx', ' · <span class="k-tag">Sample drivers</span>', ''],
  ['community/cards/home.tsx', 'Rivals to follow <span class="k-chip tag">Sample</span>', 'Drivers to follow'],
  ['social/Aside.tsx', 'Rivals to follow <span class="k-chip tag">Sample</span>', 'Drivers to follow'],
  ['social/Aside.tsx', "{byFile(v.b.user) ? '' : ' · Sample'}", ''],
  ['social/Activity.tsx', 'Drivers to follow <span class="k-chip tag">Sample</span>', 'Drivers to follow'],
  ['social/First.tsx', '<span class="k-chip tag fst-tag">Sample</span>', ''],
  ['social/Profile.tsx', '<span class="k-chip tag fst-tag">Sample</span>', ''],
  // "How do they get to my page?" (SRV-103): the code and the link stood in the menu alone.
  ['social/Profile.tsx', "Edit profile</button>{best", "Edit profile</button><button type=\"button\" class=\"k-btn small\" onClick={() => invite(undefined, 'Share your page')}>Share page</button>{best"],
  ['social/Profile.tsx', "import './profile.css'", "import './profile.css'\nimport { Bell } from '../../online/bell'\nimport { invite } from '../../online/first'"],
  ['social/Profile.tsx', ': own && !tab ? <>', ': own && !tab ? <>\n              {nameless(user) ? <Before /> : wasAway() ? <Later quiet key="since" load={since} with={{ line: true }} /> : null}\n              <Later quiet key="races" load={raced} with={{}} />'],
  ['social/Profile.tsx', "import { nearest, type Apart } from './discover'", "import { nearest, type Apart } from './discover'\nimport { Before, nameless } from '../../online/nameless'\nimport { wasAway } from './visit'"],
  ['social/Profile.tsx', 'export function Me(', "const since = () => import('../../online/since'), raced = () => import('../../online/ownRaces')\nexport function Me("],
  ['social/Profile.tsx', '<Actions p={p.data} set={p.set} again={again} apart={apart.data?.of ?? null} best={best} />}', '<><Actions p={p.data} set={p.set} again={again} apart={apart.data?.of ?? null} best={best} /><Bell p={p.data} set={p.set} /></>}'],
  ['social/SessionPage.tsx', '{!isMine && !post.source ? <> <span class="k-chip tag">Sample</span></> : null}', ''],
  ['pages/RecapPage.tsx', "{t.sample || t.near ? <span class=\"k-chip tag\">Sample{t.mine ? ' rival' : ''}</span> : null}", ''],
  ['recap/picture.ts', 'if (t.sample || t.near?.post)', 'if (t.sample)'],
  ['cards/duoFilm.ts', 'await read(isSample(x.post) ? sampleFile(x.key) : x.key)', 'await fetch(v.url).then((r) => (r.ok ? r.blob() : undefined), () => undefined)'],   // a shared lap's clip is the server's
  // ---- whoever only a lap file names is no account (SRV-20): their handle begins with ~, and no address leads to them. An <a> without one is no link.
  ['social/routes.ts', 'user: (handle: string) => `', "user: (handle: string) => handle[0] === '~' ? undefined! : `"],
  ['social/routes.ts', 'versus: (a: string, b: string) => `', "versus: (a: string, b: string) => a[0] === '~' || b[0] === '~' ? undefined! : `"],
  ['social/routes.ts', "stories: (handle: string) => at('stories', handle)", "stories: (handle: string) => handle[0] === '~' ? undefined! : at('stories', handle)"],
  ['social/ui.tsx', '@{author.handle}</span>', "{author.byFile ? 'From a file' : `@${author.handle}`}</span>"],
  ['social/Card.tsx', '{props.line ? <>{props.line} · </> : null}<When', "{user.byFile ? 'From a file · ' : null}{props.line ? <>{props.line} · </> : null}<When"],
  ['social/Card.tsx', '        {post.source ? <span class="fd-glass"><Icon name="file-arrow-up" size={14} />From a file</span> : null}\n', ''],
  ['social/LapPage.tsx', 'post.demo || post.source || post.trace.logger', 'post.demo || post.trace.logger'],
  ['social/LapPage.tsx', '<FromFile post={post} />', ''],
  ['social/SessionPage.tsx', ' <FromFile post={post} /></p>', '</p>'],
  ['social/Tile.tsx', '<b>{whose(post)}</b><span class="k-meta">{post.track.name}', "<b>{whose(post)}</b><span class=\"k-meta\">{post.source ? 'From a file · ' : ''}{post.track.name}"],
  ['social/LapMore.tsx', 'end={<a class="k-btn small" href={to.user(post.author.handle)}>All laps</a>}', 'end={post.source ? undefined : <a class="k-btn small" href={to.user(post.author.handle)}>All laps</a>}'],
  // Nor can they be written to, muted or reported; the copy is deleted on its page.
  ['messages/People.tsx', '[...known.values()].filter((u) => u.id !== r.id &&', '[...known.values()].filter((u) => u.id !== r.id && !byFile(u) &&'],
  ['social/LapPage.tsx', '<More about={{ user: post.author, post }} onHidden={onHidden} />', '(post.source ? null : <More about={{ user: post.author, post }} onHidden={onHidden} />)'],
  ['social/LapPage.tsx', '<SheetRow icon={<Icon name="eye-slash" size={22} />} title="Mute, block or report" onClick={moderate} />', '{post.source ? null : <SheetRow icon={<Icon name="eye-slash" size={22} />} title="Mute, block or report" onClick={moderate} />}'],
  ['social/FeedMore.tsx', '<SheetRow icon={<Icon name="eye-slash" />}', '{post.source ? null : <SheetRow icon={<Icon name="eye-slash" />}'],
  ['social/FeedMore.tsx', 'post }, refreshFeed)), 220)\n  }} /></>', 'post }, refreshFeed)), 220)\n  }} />}</>'],
  ['watch/Acts.tsx', '{mine ? null : <SheetRow icon={<Icon name="eye-slash"', '{mine || post.source ? null : <SheetRow icon={<Icon name="eye-slash"'],
  ['watch/around.ts', 'driver(post.author.handle)])', 'post.source ? null : driver(post.author.handle)])'],
  // ---- two people at one browser
  ['compare/storeLaps.ts', "const KEY = 'pacer.compare.recent', KEPT = 12", "const KEY = () => `pacer.compare.recent:${who()}`, KEPT = 12"],
  ['compare/storeLaps.ts', 'localStorage.getItem(KEY)', 'localStorage.getItem(KEY())'],
  ['compare/storeLaps.ts', 'localStorage.setItem(KEY,', 'localStorage.setItem(KEY(),'],
  ['compare/storeLaps.ts', "import { api } from '../social/api'", "import { api } from '../social/api'\nimport { who } from '../../online/seen'"],
  ['messages/Chat.tsx', 'line="It is back when somebody writes in it"', "line={one ? 'It is back when somebody writes in it' : 'You get nothing more of it, until somebody adds you again'}"],
  // ---- nobody and nothing here yet (SRV-16): each empty page says what to do and offers it
  ['social/Feed.tsx', 'line="The first lap here can be your own." action={{ label: \'Post a lap\', onClick: shareALap }} />', 'line="The first lap here can be your own." action={{ label: \'Post a lap\', onClick: shareALap }}><Invite /></Empty>'],
  ['social/Feed.tsx', '{who ? <Kept me=', '{who?.me && wasAway() ? <Later quiet load={since} with={{ line: false }} /> : null}\n        {who ? <Kept me='],
  ['social/Feed.tsx', "let last: Who | null = null", "let last: Who | null = null\nconst since = () => import('../../online/since')"],
  ['social/Feed.tsx', "import { onGone } from './gone'", "import { onGone } from './gone'\nimport { wasAway } from './visit'"],
  ['social/Feed.tsx', "import { shareALap } from './shareALap'", "import { shareALap } from './shareALap'\nimport { Invite } from '../../online/first'"],
  ['social/NobodyYet.tsx', "import { useAsync } from './ui'", "import { useAsync } from './ui'\nimport { Invite } from '../../online/first'"],
  ['social/NobodyYet.tsx', 'onFollow={props.onFollow} /> : null}</Empty>', 'onFollow={props.onFollow} /> : null}{r.data || r.error ? <Invite main={!r.data?.length} /> : null}</Empty>'],
  ['social/Watch.tsx', 'line="Laps of the drivers you follow play here." action={{ label: \'Find drivers\', href: \'#/explore\' }}', 'line="Laps of the drivers you follow play here." action={{ label: \'Find drivers\', href: \'#/explore?drivers\' }}'],
  ['social/Watch.tsx', "import { Later, lineOf } from './ui'", "import { Later, lineOf } from './ui'\nimport { shareALap } from './shareALap'"],
  ['boards/RecordsTab.tsx', "import { to } from '../social/routes'", "import { to } from '../social/routes'\nimport { shareALap } from '../social/shareALap'"],
  ['social/Watch.tsx', '<Empty title="No laps here yet" action={{ label: \'Go to Home\', href: \'#/\' }} />', '<Empty title="No laps here yet" line="Yours can be the first to play." action={{ label: \'Post a lap\', onClick: shareALap }} />'],
  ['social/Explore.tsx', "import { standing } from './gone'", "import { standing } from './gone'\nimport { Invite } from '../../online/first'\nimport { shareALap } from './shareALap'"],
  ['social/Explore.tsx', '!laps.length ? <Empty icon="flag-checkered" title="No laps like that yet"', '!laps.length ? sort === \'you\' || sort === \'new\' ? <Empty icon="flag-checkered" title="No laps here yet" line="Yours can be the first." action={{ label: \'Post a lap\', onClick: shareALap }} /> : <Empty icon="flag-checkered" title="No laps like that yet"'],
  ['social/Explore.tsx', '<Empty icon="users" title="You follow everyone here" action={{ label: \'See their laps\', href: \'#/following\' }} />', '<Empty icon="users" title="Nobody new here yet" line="Bring the people you drive with."><Invite main /></Empty>'],
  ['social/Explore.tsx', '/></section>\n        <section aria-labelledby="ex-chal">', '/>{clubs.length ? null : <p class="k-meta">None yet. <a class="on-first" href={to.club(\'new\')}>Make the first</a></p>}</section>\n        <section aria-labelledby="ex-chal">'],
  ['social/Explore.tsx', '<ChallengeList list={challenges} />', '<ChallengeList list={challenges} />{challenges.length ? null : <p class="k-meta">None yet. <a class="on-first" href={to.challenge(\'new\')}>Make the first</a></p>}'],
  ['social/Search.tsx', "import { onGone, ", "import { Invite } from '../../online/first'\nimport { onGone, "],
  ['social/Search.tsx', '</ul></section> : null\n}', '</ul></section> : <div class="on-nobody"><p class="k-meta">Your friends aren\'t here yet?</p><Invite /></div>\n}'],
  ['social/Activity.tsx', "import { Failed", "import { Invite } from '../../online/first'\nimport { Failed"],
  ['social/Activity.tsx', 'line="Post a lap, and what others make of it shows here." action={{ label: \'Find drivers\', href: \'#/explore\' }} />', 'line="Likes, comments and new followers show here." action={{ label: \'Find drivers\', href: \'#/explore?drivers\' }}><Invite /></Empty>'],
  ['boards/TracksTab.tsx', "import { plain } from '../social/maths'", "import { plain } from '../social/maths'\nimport { shareALap } from '../social/shareALap'"],
  ['boards/TracksTab.tsx', 'line="Post a lap there and it is added." />', 'line="Post a lap there and it is added." action={{ label: \'Post a lap\', onClick: shareALap }} />'],
  ['boards/RecordsTab.tsx', 'line="The first public lap at a track is one." />', 'line="The first public lap at a track is one." action={{ label: \'Post a lap\', onClick: shareALap }} />'],
  ['social/Clubs.tsx', 'line="Make one for the people you drive with." />', 'line="Make one for the people you drive with." action={{ label: \'New club\', href: to.club(\'new\') }} />'],
  ['social/Clubs.tsx', "const bring = (from: HTMLElement) => void openFriends(from, club.id)", "const bring = (_: HTMLElement) => void invite({ id: club.id, name: club.name })"],
  ['social/Clubs.tsx', "const BRING = 'Add a friend'", "const BRING = 'Invite a friend'"],
  // Whoever is in it is told its news: they can keep it out of their Activity, from the menu.
  ['social/Clubs.tsx', '      {club.mine ? <SheetRow icon={<Icon name="images" />}', '      {club.member && !club.mine ? <Quiet club={club.id} close={props.close} /> : null}\n      {club.mine ? <SheetRow icon={<Icon name="images" />}'],
  ['social/Clubs.tsx', "import { openCover, openFriends } from '../clubs/Forms'", "import { openCover } from '../clubs/Forms'\nimport { invite } from '../../online/first'\nimport { Quiet } from '../../online/told'\nimport { Climbed } from '../../online/races'\nimport { ClubNow } from '../../online/clubNow'\nimport { Races } from '../../online/races'"],
  // The race days its people read, and who runs it keeps (SRV-98): of today, it is what one comes for.
  ['social/Clubs.tsx', "{tab === 'now' ? <>", "{tab === 'now' && club.member ? <ClubNow key={club.id} club={club} me={me} q={props.q} is={is ?? null} wrong={here.error} again={here.retry} on={on} /> : tab === 'now' ? <>"],
  ['social/Clubs.tsx', "{tab === 'results' ? is", "{tab === 'results' && club.member ? <Races club={club} me={me?.id ?? ''} is={is ?? null} wrong={here.error} again={here.retry} /> : tab === 'results' ? <p class=\"k-meta\">Did you race with this club? What it keeps of its race days is for its drivers: join, and say which one is you.{is?.days.some((x) => x.laps.length) ? ' Below are laps that somebody posted, and no race.' : ''}</p> : null}\n      {tab === 'results' && !club.member ? is"],
  ['social/Clubs.tsx', "me={me} track={at.track} cls={cls} />\n", "me={me} track={at.track} cls={cls} />\n      {club.member && cls ? <Climbed key={`${at.track.id} ${cls} up`} club={club.id} track={at.track.id} cls={cls} me={me} /> : null}\n"],
  // A race that day had a winner of its own: said here too, to who is in the club (SRV-98).
  ['pages/ClubDayPage.tsx', "      {laps.length > 1 && times?.ms.length ?", "      {h.club.member && !ever ? <RaceOf club={h.club.id} from={day.from} to={day.to} mine={h.club.mine} /> : !ever && laps.length ? <p class=\"k-meta\">Laps that were posted from a camera or a timing app. A race timed by hand is not among them: who is in the club finds it on the club’s page.</p> : null}\n      {laps.length > 1 && times?.ms.length ?"],
  ['pages/ClubDayPage.tsx', "import { shareALap } from '../social/shareALap'", "import { shareALap } from '../social/shareALap'\nimport { RaceOf } from '../../online/races'"],
  ['social/Challenges.tsx', 'line="Pick a track, a class and an end." />', 'line="Pick a track, a class and an end." action={{ label: \'New challenge\', href: to.challenge(\'new\') }} />'],
  ['social/Challenges.tsx', '{d.data ? <Form {...d.data} club=', '{d.data && !d.data.tracks.length ? <Empty icon="map-trifold" title="It needs a track" line="Post a lap, and its track is here." action={{ label: \'Post a lap\', onClick: shareALap }} /> : d.data ? <Form {...d.data} club='],
  ['duels/DuelForm.tsx', "import Choices from '../friends/Choices'", "import Choices from '../friends/Choices'\nimport { Nobody } from '../../online/first'"],
  ['duels/DuelForm.tsx', '<p class="k-meta">No driver by that name.</p>', '<Nobody asked={text} />'],
  ['duels/DuelForm.tsx', "line: [user.vehicleClass, f ?", "line: [`@${user.handle}`, user.vehicleClass, f ?"],
  ['duels/DuelForm.tsx', "line: user.vehicleClass ?? ''", "line: [`@${user.handle}`, user.vehicleClass].filter(Boolean).join(' · ')"],
  ['duels/DuelForm.tsx', 'Make a profile first', 'Sign in first'],
  ['messages/People.tsx', "import './people.css'", "import { Nobody } from '../../online/first'\nimport './people.css'"],
  ['messages/People.tsx', '<p class="k-meta pp-none">Nobody by that name.</p>', '<Nobody asked={q} class="pp-none" />'],
  // Somebody new has asked, and nobody else wrote: that is what is shown.
  ['messages/Threads.tsx', "useState<'all' | 'asks'>(() => 'all'), shown = box === 'asks' && asks.length ? asks : rest", "useState<'all' | 'asks' | null>(null), shown = asks.length && (box ?? (rest.length || fresh.length ? 'all' : 'asks')) === 'asks' ? asks : rest"],
  ['messages/Threads.tsx', "label: 'Make a profile'", "label: 'Sign in'"],
  ['social/Aside.tsx', '<b>Make your profile</b><span class="k-meta">A name is enough</span>', '<b>Sign in or join</b><span class="k-meta">No password needed</span>'],
  ['pages/PuzzlePage.tsx', "import type { PageProps } from './index'", "import type { PageProps } from './index'\nimport { Empty } from '../kit/controls'\nimport { shareALap } from '../social/shareALap'"],
  ['pages/PuzzlePage.tsx', '{d.error ? <Failed', '{d.error?.startsWith(\'No two laps\') ? <Empty icon="path" title="No puzzle yet" line="It takes laps of two drivers at one track." action={{ label: \'Post a lap\', onClick: shareALap }} /> : d.error ? <Failed'],
  ['friends/Choices.tsx', 'Send yours as a file. They drop it on Pacer and send theirs back.', 'Bring them here, or send yours as a file.'],
  ['friends/Choices.tsx', "import './choices.css'", "import './choices.css'\nimport { Invite } from '../../online/first'"],
  ['friends/Choices.tsx', "</p>\n      <div>{props.of ?", "</p>\n      <div><Invite small />{props.of ?"],
  ['social/Create.tsx', "import { shareALap } from './shareALap'", "import { shareALap } from './shareALap'\nimport { invite } from '../../online/first'"],
  ['social/Create.tsx', '<SheetRow icon={<Icon name="gear-six" />}', '<SheetRow icon={<Icon name="users" />} title="Invite a friend" onClick={() => { close(); invite() }} />\n      <SheetRow icon={<Icon name="gear-six" />}'],
  ['social/Pitch.tsx', "import { start, two } from './taste'", "import { start, two } from './taste'\nimport { Demo, Road } from '../../online/first'"],
  ['social/Pitch.tsx', 'if (!got || !on) return\n', "if (!got && on) lead('')\n      if (!got || !on) return\n"],
  ['social/Pitch.tsx', '<a class="k-btn" href={see}>See one</a>', '(see ? <a class="k-btn" href={see}>See one</a> : <Demo />)'],
  ['social/First.tsx', "import './first.css'", "import './first.css'\nimport { Demo, Road } from '../../online/first'"],
  ['social/First.tsx', 'if (!props.also) void import(', 'void import('],
  ['social/Pitch.tsx', '<div class="taste" ref={box} aria-hidden="true" />', '<div class="taste" ref={box} aria-hidden="true">{see ? null : <Road />}</div>'],
  ['social/First.tsx', 'if (p) set(to.compare(p[0].id, p[1].id))', "set(p ? to.compare(p[0].id, p[1].id) : '')"],
  ['social/First.tsx', ': <a class="k-btn" href={see}>See a comparison</a>', ': see ? <a class="k-btn" href={see}>See a comparison</a> : <Demo />'],
  ['social/First.tsx', '{props.duo ? <Two /> : <Dusk />}', '{props.duo && see ? <Two /> : see ? <Dusk /> : <Road />}'],
  ['social/openHero.tsx', '</Duo>\n  ) : null', '</Duo>\n  ) : <Road />'],
  ['social/openHero.tsx', '<span class="k-chip tag oh-tag">Sample</span>', ''],
  ['social/openHero.tsx', "import './openHero.css'", "import './openHero.css'\nimport { Road } from '../../online/first'"],
  // ---- the line was away: what did not load comes by itself once it is back
  ['social/ui.tsx', '  const box = useRef<HTMLParagraphElement>(null)\n  // In place of', '  const box = useRef<HTMLParagraphElement>(null)\n  useBack(props.retry)\n  // In place of'],
  ['social/ui.tsx', "import { fractionOf,", "import { useBack, waiting } from '../../online/offline'\nimport { fractionOf,"],
  // A page whose own file hangs says so as one does whose question hangs: Compare stood there empty, and without a word (SRV-94). What comes in quietly, or under a drawing that stands there for it, is missed by nobody.
  ['social/ui.tsx', "  if (error) return <Failed line=\"This page didn't load", "  const waits = !P && !error && !props.quiet && !props.hold\n  useEffect(() => (waits ? waiting() : undefined), [waits])\n  if (error) return <Failed line=\"This page didn't load"],
  // The third question of "For you" without an answer: the list is asked for anew, as without the other two. Left out, those laps were so for good, also once the line was back (SRV-94). What the server refuses is left
  // out as before; and so it is where the app was opened without a line and the others came out of this browser.
  ['social/forYou.ts', "{ sort: 'pace' }).catch(() => none)", "{ sort: 'pace' }).catch((e: unknown) => { if (e instanceof NoAnswer && hasMet()) throw e; return none })"],
  ['social/forYou.ts', "import { api } from './api'", "import { hasMet } from '../../online/offline'\nimport { NoAnswer } from '../../online/wire'\nimport { api } from './api'"],
  ['kit/controls.tsx', '  const { action: a } = props\n', "  const { action: a } = props\n  useBack(a?.label === 'Try again' && a.onClick ? () => a.onClick!(new MouseEvent('click')) : undefined)\n"],
  ['kit/controls.tsx', "import { Icon", "import { useBack } from '../../online/offline'\nimport { Icon"],
  ['stories/StoryRow.tsx', '{ data } = useLive(rings, [], STORIES)', '{ data, error, retry } = useLive(rings, [], STORIES)'],
  ['stories/StoryRow.tsx', '  useEffect(() => { void whoReads()', '  useBack(error ? retry : undefined)\n  useEffect(() => { void whoReads()'],
  ['stories/StoryRow.tsx', 'aria-busy={!data || !asked}', 'aria-busy={(!data && !error) || !asked}'],
  ['stories/StoryRow.tsx', '<i class="k-skel" />', "<i class={error ? 'k-skel off-still' : 'k-skel'} />"],
  ['stories/StoryRow.tsx', "import './row.css'", "import { useBack } from '../../online/offline'\nimport './row.css'"],
  // ---- at the top of Home and on Messages (top.ts, requests.ts)
  ['social/nav.ts', 'activityLink(), messagesLink(), topMore)', "button('user-circle', 'Sign in', 'sign-in', () => void import('../../online/signin').then((m) => m.signInFirst(), lost)), activityLink(), messagesLink(), topMore)"],
  ['social/nav.ts', "import './nav.css'", "import './nav.css'\nimport '../../online/top'"],
  ['social/unread.ts', '.then(showMessages, () => {})', '.then((n) => { showMessages(n); return dot(n) }).catch(() => {})'],
  ['social/SocialApp.tsx', '    askUnread()\n    const t', '    askAfterPage()\n    const t'],
  ['social/SocialApp.tsx', "import { askUnread } from './unread'", "import { askUnread } from './unread'\nimport { askAfterPage } from '../../online/bellAsks'"],
  ['social/unread.ts', "import { isLater }", "import { dot } from '../../online/requests'\nimport { isLater }"],
  ['messages/Threads.tsx', '  return (\n    <section class="ms-list"', '  useLooked(shown === asks ? asks : [], open)\n  return (\n    <section class="ms-list"'],
  ['messages/Threads.tsx', "import { Starters }", "import { useLooked } from '../../online/requests'\nimport { Starters }"],
  // ---- a video on its way up (send.ts)
  ['social/ui.tsx', 'isMaking(post.id)) void look() }, 3000)', 'isMaking(post.id)) void look() }, 10_000)'],
  ['social/ui.tsx', "import { fractionOf, isMaking, onClip } from './clipState'", "import { fractionOf, isMaking, onClip } from './clipState'\nimport { sayOf } from '../../online/sends'"],
  ['social/ui.tsx', '  return { media: post.media, fraction: fractionOf(post.id) }', "  return { media: post.media, fraction: fractionOf(post.id), says: sayOf(post.id) }"],
  ['social/ui.tsx', '{ media: LapMedia | undefined; fraction: number | null } {', '{ media: LapMedia | undefined; fraction: number | null; says?: string } {'],
  ['social/Card.tsx', 'const { media, fraction } = useMedia(post)', 'const { media, fraction, says } = useMedia(post)'],
  ['social/Card.tsx', 'preparing(fraction)', '(says ?? preparing(fraction))'],
  ['watch/Lap.tsx', 'const { media, fraction } = useMedia(post)', 'const { media, fraction, says } = useMedia(post)'],
  ['watch/Lap.tsx', '{preparing(fraction)}', '{says ?? preparing(fraction)}'],
  ['social/LapVideo.tsx', '{making ? preparing(null) : media.line}', '{making ? sending(post.id)?.words ?? preparing(null) : media.line}'],
  ['social/LapVideo.tsx', "type PairView = typeof import('./SideBySide').default", "import { again as sendAgain, cancel as stopSending, sending } from '../../online/send'\ntype PairView = typeof import('./SideBySide').default"],
  ['social/LapVideo.tsx', "import('./clips').then((m) => m.retryClip(post, session, files))", "sendAgain(post.id).then((went) => went ? undefined : import('./clips').then((m) => m.retryClip(post, session, files)))"],
  ['social/LapVideo.tsx', '{error ? <span class="soc-err" role="alert">{error}</span> : null}\n      </div>', '{making && sending(post.id) ? <button type="button" onClick={() => void stopSending(post.id)}>Stop</button> : null}\n        {error ? <span class="soc-err" role="alert">{error}</span> : null}\n      </div>'],
  ['social/inOut.ts', "import { LOCK, holding, release } from './clipState'", "import { LOCK, holding, release } from './clipState'\nimport { elsewhere } from '../../online/home'\nimport { toSend } from '../../online/send'"],
  ['social/inOut.ts', '  for (const [id, names] of by) {\n    if (!(await strays(id, names)).length) continue', '  const sent = await toSend(), others = await elsewhere(), going = { has: (id: string) => !others || others.has(id) || sent.has(id) }\n  for (const [id, names] of by) {\n    if (going.has(id) || !(await strays(id, names)).length) continue'],
  // ---- signed out: the sheet comes to the page (wire.ts), nobody is led away from it
  ['social/ui.tsx', "  if (e instanceof SocialError && e.code === 'signed-out') location.hash = '#/me'\n", ''],
  ['social/Card.tsx', "{ label: 'Set up', run:", "{ label: 'Sign in', run:"],
]
/** A label that src/ leaves out by itself when VITE_ONLINE is set (SRV-10) needs nothing here: these may be gone. */
const GONE = /ample/
const HEAD = 'Your video never leaves this device.', HEAD_HERE = 'Your recordings stay on your device.'

/** A worker is a build of its own: the saved tracks it reads are those of whoever opened the recording (home.ts). @returns {import('vite').Plugin} */
export const inWorkers = () => ({
  name: 'pacer-online-workers', enforce: 'pre',
  transform(code, id) {
    if (!/\/worker\/saved\.ts$/.test(id)) return null
    const s = code.replace("indexedDB.open('pacer')", "indexedDB.open(self.name || 'pacer')")
    if (s === code) this.error('online/instead.mjs: worker/saved.ts opens its store otherwise now')
    return { code: s, map: null }
  },
})
/** First of all in the page, after the one line that has to be within its first KB: what lies open is its reader's (swap.js). */
const FIRST = `<script>!function(){${readFileSync(new URL('./swap.js', import.meta.url), 'utf8').replace(/^ *\/\/.*\n/gm, '').replace('export ', '')}try{swap(localStorage.getItem('pacer.online.who')||'')}catch(e){}}()</script>`
/** One of the app's first files did not come, and nothing runs yet that could say so: it is said here, and the page asked for again once the server answers (SRV-94). offline.ts puts its own in the place of
 *  `pacerFile` and asks for what waits here: a page that has come up all the same is not loaded again, with a film or a word on its way. */
const FELL = `<script>!function(){var on,p,dead,f=window.pacerFile=function(go){fell();return new Promise(function(ok,no){f.due.push([go,ok,no])})};f.due=[];function say(t){if(!p){p=document.createElement('p');p.id='fell';p.setAttribute('role','status');p.style.cssText='position:fixed;inset:40% 16px auto;margin:0;text-align:center;font:600 17px/1.4 system-ui';(document.body||document.documentElement).append(p)}p.textContent=t}
function fell(){if(on)return;on=1;var i=setInterval(function(){if(!dead&&window.pacerFile!=f)return clearInterval(i);fetch('./manifest.webmanifest',{cache:'no-store'}).then(function(r){if(r.ok&&(dead||window.pacerFile==f))location.reload()},function(){})},3000);say("Pacer didn't load: no connection. It goes on by itself.")}
addEventListener('error',function(e){var t=e.target;if(t.tagName=='SCRIPT'&&t.type=='module'){dead=1;fell()}},true);setTimeout(function(){if(!on&&window.pacerFile==f)say('The connection is slow. Still loading')},7000)}()</script>`

/** @returns {import('vite').Plugin} */
export function words(web) {
  const src = join(web, 'src'), of = new Map(), missing = []
  for (const w of WORDS) of.set(w[0], [...(of.get(w[0]) ?? []), w])
  let out = ''
  return {
    name: 'pacer-online-words', enforce: 'pre',
    configResolved(c) { out = join(c.root, c.build.outDir) },
    transform(code, id) {
      const file = relative(src, id.split('?')[0]).split(sep).join('/'), all = of.get(file)
      if (!all || id.includes('?')) return null
      let s = code
      for (const [, from, to, n = 1] of all) {
        if (GONE.test(from) && !s.includes(from)) continue
        if (s.split(from).length !== n + 1) { missing.push(`src/${file}: ${from.slice(0, 90)}`); continue }
        s = s.split(from).join(to)
      }
      return { code: s, map: null }
    },
    buildEnd() { if (missing.length) this.error(`online/instead.mjs has words that are not there any more, or more than once:\n  ${missing.join('\n  ')}`) },
    transformIndexHtml: (html) => html.replace(HEAD, HEAD_HERE).replace('<meta charset="utf-8">', (m) => `${m}\n${FIRST}${FELL}`),
    writeBundle() { const f = join(out, 'manifest.webmanifest'); writeFileSync(f, readFileSync(f, 'utf8').replace(HEAD, HEAD_HERE)) },
  }
}
