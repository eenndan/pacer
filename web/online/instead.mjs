// What the online app says, where the app that stays on this machine says something else (SRV-11): [file of src/, its words there, the words here].
// Done to the source as `node online/build.mjs` reads it, so the default build has not a byte of it. Words that are no longer found stop that build and say where:
// change them here as well. More than words go this way only where a page needs a place for a piece of online/.
import { readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const HERE = 'this browser'
export const WORDS = [
  // ---- what goes where
  ['social/ShareSheet.tsx', "import './shareSheet.css'", "import './shareSheet.css'\nimport { Goes } from '../../online/Goes'"],
  ['social/ShareSheet.tsx', '{panel ? null : <div class="mk-foot">', "{panel ? null : <Goes video={film && v.video} picture={cover === 'picture'} whole={whole} busy={busy} />}\n        {panel ? null : <div class=\"mk-foot\">"],
  ['social/ShareSheet.tsx', "This browser didn't keep the picture.", "The picture didn't get there."],
  ['social/ShareSheet.tsx', 'unsafe = !demo && safe === false', 'unsafe = false'],   // a lap on the server is not this browser's to delete
  // A new track has its name for everybody: none is made up, and Post opens where it is given (SRV-15).
  ['social/ShareSheet.tsx', 'name: named || unnamed(all),', 'name: named,'],
  ['social/ShareSheet.tsx', 'const all = { ...startAt(mine &&', "if (there === NEW && !called) { setBusy(false); return show('track') }\n      const all = { ...startAt(mine &&"],
  ['social/Settings.tsx', 'title="Everything stays in this browser" line="No server and no upload. The other drivers are invented, their laps simulated"', 'title="What you share is on the server" line="Your laps, their telemetry, your words, and a video if you add it. Recordings stay on this device"'],
  ['social/Settings.tsx', 'Your profile and laps stay here', 'Your laps stay on the server, your recordings on this device'],
  ['social/Settings.tsx', "name: 'Laps, telemetry and messages'", "name: 'Recordings and their telemetry'"],
  ['social/Settings.tsx', "name: 'Lap videos'", "name: 'Videos made here'"],
  ['social/Settings.tsx', "import { InstallEntry } from './Install'", "import { InstallEntry } from './Install'\nimport { BringLine } from '../../online/BringLine'"],
  ['social/Settings.tsx', '      <a class="st-line" href="#/library">', '      <BringLine />\n      <a class="st-line" href="#/library">'],
  ['social/Privacy.tsx', 'They stay in this browser: nobody else reads them.', 'We read them. Whoever it is about is not told by whom.'],
  ['social/Privacy.tsx', "const LEFT = ['The place on Earth'", "const LEFT = ['The recording itself', 'The place on Earth'"],
  ['social/Privacy.tsx', '<span>What a shared lap holds</span>', '<span>What goes to the server with a lap</span>'],
  ['pages/AboutPage.tsx', 'Your videos never leave this device.', 'Recordings stay here. Only what you share goes to the server.'],
  ['pages/AboutPage.tsx', '<b>Private</b><span>No upload, no tracking</span>', '<b>Yours</b><span>You choose who sees each lap. No tracking</span>'],
  ['pages/AboutPage.tsx', '<b>Kept</b><span>Laps, telemetry, tracks, posts and clips</span>', '<b>On the server</b><span>Laps you share, with telemetry, words and video</span>'],
  ['pages/AboutPage.tsx', '<b>Untouched</b><span>Your video files stay where they are</span>', '<b>On this device</b><span>Recordings, their file names and where you drove</span>'],
  ['pages/AboutPage.tsx', "To remove everything, clear this site's data in the browser's settings.", "What is here goes when you clear this site's data in the browser's settings. What you shared: Settings, Privacy."],
  ['social/Moderate.tsx', 'The report is kept in this browser. Nothing is sent anywhere in this version.', 'We read it. They are not told who reported them.'],
  ['social/Moderate.tsx', 'Kept with your reports. Nothing was sent anywhere: in this version nobody else reads them.', 'Thank you. We will look at it.'],
  ['social/Moderate.tsx', 'Kept on your page, in this browser.', 'Goes to us, not to them.', 2],
  ['social/Challenges.tsx', '<p class="k-meta">Kept in this browser</p>', '<p class="k-meta">Everyone can see it</p>'],
  ['social/Clubs.tsx', '<p class="k-meta">Kept in this browser</p>', '<p class="k-meta">Everyone can see it and join</p>'],
  ['social/OwnRecordings.tsx', 'In this browser alone: nobody sees them until you share a lap', 'On this device alone: nobody sees them until you share a lap'],
  ['social/OwnRecordings.tsx', 'In your recordings, in this browser alone', 'In your recordings, on this device alone'],
  ['app/Marks.tsx', `Yours stay in ${HERE}: a shared lap never carries them.`, 'Yours stay on this device: a shared lap never carries them.'],
  // ---- there are only people here
  ['social/Explore.tsx', '<p class="ex-note"><span class="k-chip tag">Sample drivers</span></p>', ''],
  ['social/Search.tsx', 'Suggested for you <span class="k-chip tag">Sample drivers</span>', 'Suggested for you'],
  ['community/SendSheet.tsx', '<h3 class="k-meta sd-h">Sample drivers</h3>', '<h3 class="k-meta sd-h">Drivers</h3>'],
  ['messages/SendTo.tsx', "A sample driver\\'s lap goes in no file", 'Only your own laps go in a file'],
  ['messages/People.tsx', "${r.sample(user.id) ? ' · Sample' : ''}", ''],
  ['social/LapPage.tsx', "{!isMine && !post.source && !post.demo ? ' · Sample' : ''}", ''],
  ['watch/Lap.tsx', '{post.mine || post.source ? null : <span class="w-tag">{post.demo ? \'Demo\' : \'Sample\'}</span>}', '{post.source ? <span class="w-tag">From a file</span> : post.demo && !post.mine ? <span class="w-tag">Demo</span> : null}'],
  ['pages/AboutPage.tsx', 'line="Back up, restore, remove"', 'line="Open them, or make room"'],
  ['community/cards/PuzzleCard.tsx', ' <span class="k-chip tag">Sample</span>', ''],
  ['pages/PuzzlePage.tsx', ' · <span class="k-tag">Sample drivers</span>', ' drivers'],
  ['community/cards/home.tsx', 'Rivals to follow <span class="k-chip tag">Sample</span>', 'Drivers to follow'],
  ['social/Aside.tsx', 'Rivals to follow <span class="k-chip tag">Sample</span>', 'Drivers to follow'],
  ['social/Aside.tsx', "{byFile(v.b.user) ? '' : ' · Sample'}", ''],
  ['social/Activity.tsx', 'Drivers to follow <span class="k-chip tag">Sample</span>', 'Drivers to follow'],
  ['social/First.tsx', '<span class="k-chip tag fst-tag">Sample</span>', ''],
  ['social/Profile.tsx', '<span class="k-chip tag fst-tag">Sample</span>', ''],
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
  ['messages/People.tsx', 'r.people.filter((u) => u.id !== r.id &&', 'r.people.filter((u) => u.id !== r.id && !byFile(u) &&'],
  ['social/LapPage.tsx', '<More about={{ user: post.author, post }} onHidden={onHidden} />', '(post.source ? null : <More about={{ user: post.author, post }} onHidden={onHidden} />)'],
  ['social/LapPage.tsx', '<SheetRow icon={<Icon name="eye-slash" size={22} />} title="Mute, block or report" onClick={moderate} />', '{post.source ? null : <SheetRow icon={<Icon name="eye-slash" size={22} />} title="Mute, block or report" onClick={moderate} />}'],
  ['social/FeedMore.tsx', '<SheetRow icon={<Icon name="eye-slash" />}', '{post.source ? null : <SheetRow icon={<Icon name="eye-slash" />}'],
  ['social/FeedMore.tsx', 'post }, refreshFeed)), 220)\n  }} /></>', 'post }, refreshFeed)), 220)\n  }} />}</>'],
  ['watch/Acts.tsx', '{mine ? null : <Act icon="dots-three"', '{mine || post.source ? null : <Act icon="dots-three"'],
  ['watch/around.ts', 'api.user(post.author.handle)])', 'post.source ? null : api.user(post.author.handle)])'],
  // ---- two people at one browser
  ['compare/storeLaps.ts', "const KEY = 'pacer.compare.recent', KEPT = 12", "const KEY = () => `pacer.compare.recent:${who()}`, KEPT = 12"],
  ['compare/storeLaps.ts', 'localStorage.getItem(KEY)', 'localStorage.getItem(KEY())'],
  ['compare/storeLaps.ts', 'localStorage.setItem(KEY,', 'localStorage.setItem(KEY(),'],
  ['compare/storeLaps.ts', "import { api } from '../social/api'", "import { api } from '../social/api'\nimport { who } from '../../online/seen'"],
  ['messages/Chat.tsx', 'line="It is back when somebody writes in it"', "line={one ? 'It is back when somebody writes in it' : 'You get nothing more of it. To come back, somebody has to begin a new one with you'}"],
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
  ['social/LapVideo.tsx', "import('./clips').then((m) => m.retryClip(post, session, files))", "sendAgain(post.id).then((went) => went || import('./clips').then((m) => m.retryClip(post, session, files)))"],
  ['social/LapVideo.tsx', '{error ? <span class="soc-err" role="alert">{error}</span> : null}\n      </div>', '{making && sending(post.id) ? <button type="button" onClick={() => void stopSending(post.id)}>Stop</button> : null}\n        {error ? <span class="soc-err" role="alert">{error}</span> : null}\n      </div>'],
  ['social/inOut.ts', "import { LOCK, holding, release } from './clipState'", "import { LOCK, holding, release } from './clipState'\nimport { toSend } from '../../online/send'"],
  ['social/inOut.ts', '  for (const [id, names] of by) {\n    if (!(await strays(id, names)).length) continue', '  const going = await toSend()\n  for (const [id, names] of by) {\n    if (going.has(id) || !(await strays(id, names)).length) continue'],
  // ---- signed out: the sheet comes to the page (wire.ts), nobody is led away from it
  ['social/ui.tsx', "  if (e instanceof SocialError && e.code === 'signed-out') location.hash = '#/me'\n", ''],
  ['social/Card.tsx', "{ label: 'Set up', run:", "{ label: 'Sign in', run:"],
]
/** A label that src/ leaves out by itself when VITE_ONLINE is set (SRV-10) needs nothing here: these may be gone. */
const GONE = /ample/
const HEAD = 'Your video never leaves this device.', HEAD_HERE = 'Your recordings stay on your device.'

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
    transformIndexHtml: (html) => html.replace(HEAD, HEAD_HERE),
    writeBundle() { const f = join(out, 'manifest.webmanifest'); writeFileSync(f, readFileSync(f, 'utf8').replace(HEAD, HEAD_HERE)) },
  }
}
