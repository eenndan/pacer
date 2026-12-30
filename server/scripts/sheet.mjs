// The sheet of a release (.release/<name>.json): every question that is the owner's to answer, in one place (docs/DEPLOY.md, step 6; docs/OWNER-CHOICES.md; SRV-102). For release.mjs, which checks it and makes the settings
// out of it, and form.mjs, which shows it as a page to fill in. No secret is ever asked for here.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const mailAddress = (v) => /^[\p{L}\p{N}_%+-]+(\.[\p{L}\p{N}_%+-]+)*@[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+$/u.test(v), days = (v) => (Number.isInteger(v) && v >= 30 && v <= 3650 ? '' : 'a whole number from 30 to 3650'), name_ = (v) => (/^[a-z][a-z0-9-]{1,50}$/.test(v) ? '' : 'small letters, figures and dashes')
/** Something was said. "Nobody" and "later" are no answers: left empty it says what that costs. */
const said = (v) => (/^((no(body|[ -]?one|ne|t yet|thing)?)( (yet|so far|for now|at the moment))?|n\/?a|to ?do|tbd|later|me|i|us|\?+|-+|x+|(i )?do(n[’']?t| not) know.*|asdf.*)\.?$/i.test(v) ? /^(me|i|us)\b/i.test(v) ? 'others read this: as they would say it' : 'that is no answer yet: leave it empty until there is one' : /\[\[|\.\.\.$/.test(v) ? 'something in it is still to be filled in' : '')
/** A time as it stands in a sentence: "within 24 hours". */
const NUMBER = 'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|fifteen|twenty|thirty|forty|sixty|ninety'
const span = (v) => (new RegExp(`^(up to )?((an? |one |1 )(half )?((working|business) )?(minute|hour|day|week|fortnight|month|year)|half an? (hour|day|week|month|year)|(([2-9]|[1-9]\\d+)|${NUMBER}) ((working|business) )?(minute|hour|day|week|month|year)s)$`, 'i').test(v) && !/\ba (hour)|\ban (?!hour)/i.test(v) ? '' : 'a figure and what of, as "2 days" or "one working day", and nothing before it: it is put into a sentence')
/** The ends of an address that nobody can have. */
const unreal = (h) => (/\.(example|test|invalid|localhost)$/.test(h) ? `an address on .${h.split('.').pop()} is nobody's: one with a real ending, as .com` : '')
const web = (v, a) => { let u; try { u = new URL(v) } catch { return 'a whole address, with https:// before it' } return u.protocol !== 'https:' ? 'it has to begin with https://' : u.hostname === a.host ? 'that is where Pacer shows it itself: leave this empty' : unreal(u.hostname) }
/** Whether one of the two texts is made here, out of the draft, and shown at the app's own address. */
const own = (a) => !a.terms || !a.privacy
const date = (v) => { if (!/^\d{4}-\d\d-\d\d$/.test(v)) return false; const d = new Date(`${v}T00:00:00Z`); return !isNaN(d) && d.toISOString().slice(0, 10) === v }
/** A day that is still to come. */
export const ahead = (v) => date(v) && v > today()
const today = () => new Date().toISOString().slice(0, 10)

/** `when`: "send": nothing goes out without it; "open": it can go out, and nobody should be let in yet; "strangers": friends can come without, anybody cannot; "wait". `empty`: what it costs to leave it so.
 *  `wrong(v, a)`: why an answer will not do, or nothing; `reads(v)`: the sentence it stands in, for whoever will read it; `look(v, a)`: what is seldom meant;
 *  `start`: what an empty sheet has; `need(a)`: whether it is asked for at all; `choice`: how its row in OWNER-CHOICES.md begins. Not by number: those move. */
export const SHEET = {
  host: { when: 'send', start: '', what: 'The address people will open', how: 'as pacer.your-domain.com. Choose it once: passkeys belong to it', wrong: (v) => (/[/:\s]/.test(v) ? 'without https:// before it, and with nothing after it' : unreal(v) || (/\.workers\.dev$/.test(v) ? 'a domain of your own: passkeys belong to it' : /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) ? '' : /[^\x00-\x7f]/.test(v) ? 'letters without dots and accents, as it is written for machines: xn--…' : 'letters, figures, dashes, and a dot before the ending')), empty: 'nothing can go out' },
  jurisdiction: { when: 'send', start: null, what: 'Where the data lies', how: 'the same as in step 5. **It can never be changed later**. The European Union is recommended', wrong: (v) => (v === '' || v === 'eu' ? '' : 'one of the two'), pick: [['eu', 'in the European Union'], ['', 'wherever Cloudflare puts it']], empty: 'nothing can go out' },
  databaseId: { when: 'send', start: '', what: 'The id of the database', how: 'leave it empty until step 5: the first command there prints it', wrong: (v) => (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v) && !/^[0-]+$/.test(v) ? '' : '8, 4, 4, 4 and 12 signs with dashes between, as step 5 printed it'), empty: 'nothing can go out' },
  mailFrom: { when: 'send', start: '', what: 'Whom the codes come from', how: 'an address on your own domain, as pacer@your-domain.com. It need not be a mailbox', wrong: (v) => (!mailAddress(v) ? 'a mail address' : /@(gmail|googlemail|outlook|hotmail|icloud|yahoo|gmx|web|proton|protonmail|me|live)\.([a-z]{2,3}|co\.[a-z]{2})$/i.test(v) ? 'one on your own domain: nobody can send in the name of a mail provider' : unreal(v)), look: (v, a) => { const d = v.split('@')[1]; return a.host && d !== a.host && !a.host.endsWith(`.${d}`) ? `The page is at ${a.host}, and this is another domain. Is it yours too, and taken up for mail in step 5?` : '' }, empty: 'nobody can sign in, so the server stays shut' },
  contact: { when: 'send', choice: 'An address people can write to', start: '', what: 'An address strangers can write to', how: 'it becomes public: it stands on "Report a problem" and in both texts. A mailbox that is read, and not your private one', wrong: (v) => (mailAddress(v) ? unreal(v) : 'a mail address'), empty: 'nobody can reach you, and EU law probably asks for one' },
  leastAge: { when: 'send', choice: 'How old must somebody be', start: null, what: 'How old somebody must be at the least', how: 'from 13 to 21. 16 is recommended', wrong: (v) => (Number.isInteger(v) && v >= 13 && v <= 21 ? '' : 'a whole number from 13 to 21'), number: true, empty: 'the server stays shut' },
  textsVersion: { when: 'send', start: '', what: 'From which day the two texts hold', how: () => `the day you open, or today: ${today()}. Another day later on means that everybody is asked again`, wrong: (v, a) => (own(a) ? (date(v) ? '' : `a day, written as ${today()}: year, month, day`) : /^[\w.-]{1,40}$/.test(v) ? '' : 'a short name'), reads: (v) => (date(v) ? `In force from ${inWords(v)}.` : ''), look: (v) => (ahead(v) ? 'That day is still to come: until then nobody should come in. Day and month the right way round?' : ''), empty: 'the server stays shut' },
  name: { when: 'send', need: own, start: '', what: 'Who answers for the data', how: 'a person or a company, by full name. It becomes public', wrong: said, reads: (v) => `Pacer is run by ${v}.`, empty: 'the texts cannot be made' },
  address: { when: 'send', need: own, start: '', what: 'Where they can be reached by post', how: 'street, number, place. It becomes public', wrong: said, empty: 'the texts cannot be made' },
  country: { when: 'send', need: own, start: '', what: 'The country they are in', how: 'its law holds', wrong: said, reads: (v) => `The law of ${v} holds.`, empty: 'the texts cannot be made' },
  authority: { when: 'send', need: own, start: '', what: 'The authority for data protection there', how: 'to look up, by its name: for the European Union "Our members" at edpb.europa.eu has them. In some countries it is the one of your state and not the one for all of it, in Germany for one', wrong: said, reads: (v) => `Complain to ${v}, or to the authority where you live.`, empty: 'the privacy text has to name one' },
  logs: { when: 'send', need: own, start: '', what: 'How long Cloudflare keeps its log of requests', how: 'to look up on developers.cloudflare.com: "Workers Logs", under its limits, for the plan Workers Paid. As "7 days", if that is what stands there', wrong: span, reads: (v) => `Cloudflare's log of requests: ${v}.`, empty: 'the privacy text has to say it' },
  notice: { when: 'send', need: own, start: '', what: 'How long before the end you tell people', how: 'if you ever stop: as "two months". A promise', wrong: span, reads: (v) => `Before we end all of it we tell you ${v} ahead.`, empty: 'the rules have to say it' },
  readers: { when: 'open', choice: 'Who reads reports, and how fast', start: '', what: 'Who reads the reports', how: 'as others would say it: "two people, the owner and a friend". Two are recommended, so that one can be away', wrong: said, reads: (v) => `Our staff (${v}).`, empty: 'a report about a child or a threat lies there and nobody opens it' },
  hours: { when: 'open', choice: 'Who reads reports, and how fast', start: '', what: 'How soon somebody looks at a report', how: 'as "24 hours", which is recommended. A promise, and nothing in the program sees to it: only what those people can keep', wrong: span, reads: (v) => `Somebody looks at it within ${v}.`, empty: 'the rules promise nothing, and whoever reports asks in vain' },
  alerts: { when: 'open', choice: 'What may it cost a month', start: '', what: 'The alerts on what is spent', how: 'once they are set in Cloudflare\'s dashboard (step 3), at how much: "30 and 100 dollars". An alert tells you and stops nothing: say here too what happens at the second', wrong: said, empty: 'nothing caps what it costs, and you hear of it with the bill' },
  backup: { when: 'open', start: '', what: 'Who makes the backup every day, where it lies, and who deletes the old ones', how: 'as "I, in the evening, on the encrypted disk; what is older than 30 days I delete": the privacy text promises that. Once the first was read back (step 9)', wrong: said, empty: 'a film that is lost is lost; the database can be taken back for 30 days, inside the same account' },
  textsReadBy: { when: 'strangers', start: '', what: 'Who has read the two texts that knows the law', how: 'a lawyer for data protection: a name and a day. The drafts were written by a program', wrong: said, empty: 'they may not hold, or leave out what the law asks for' },
  second: { when: 'strangers', choice: 'Who keeps order when you cannot', start: '', what: 'Who keeps order when you cannot', how: 'one person you trust, by name, made staff as you were (step 8)', wrong: said, empty: 'in your holidays nobody does' },
  urgent: { when: 'strangers', start: '', what: 'Whom to call at a crime, or a picture of an abused child', how: 'the number, and where it is written down what must be kept and what must not be looked at or copied', wrong: said, empty: 'you would have to find out with the report before you' },
  turnstileSiteKey: { when: 'strangers', choice: 'Turnstile', start: '', what: 'Turnstile: the site key', how: 'the small window that asks whether a person is there (section 8). Its secret goes to Cloudflare, not in here', wrong: (v) => (/^[\w.-]{3,80}$/.test(v) && said(v) === '' ? '' : 'the key as Cloudflare shows it, with nothing around it'), empty: 'a program can ask for codes and accounts without end, and that costs mails and money' },
  filmsSmallAfter: { when: 'wait', choice: 'Films nobody watches', start: null, what: 'Films nobody watches become small after so many days', how: '30 is recommended', wrong: days, number: true, empty: 'every film is kept as it is for good. With some friends that is nothing one would notice; with 1,000 drivers it is most of about $95 a month after a year. Say it before strangers come: it is easy then, and hard once there are films' },
  filmsCoverAfter: { when: 'wait', choice: 'Films nobody watches', start: null, what: 'And only their picture stays after so many days', how: '365 is recommended', wrong: (v, a) => days(v) || ((a.filmsSmallAfter ?? 0) < v ? '' : 'more than the line before'), number: true, empty: 'what is kept grows with every year' },
  notices: { when: 'wait', choice: 'A notice on the phone', need: () => existsSync(new URL('push_key.mjs', import.meta.url)), start: '', what: 'Notices on a phone while Pacer is closed', how: 'on, once they were tried on an iPhone and an Android phone with the copy for trying. The privacy text then names whoever made the browser; the key itself goes to Cloudflare, not in here', wrong: (v) => (v === 'on' ? '' : '"on", or empty'), pick: [['', 'off'], ['on', 'on']], empty: 'nobody hears of a new lap or a club\'s day before they open Pacer. It can be switched on at any time' },
  terms: { when: 'wait', start: '', what: 'The rules, at an address of your own', how: 'https://… Empty: they are made out of the draft and your answers above, and shown at your address, under /terms', wrong: web, empty: 'nothing: the app shows them itself' },
  privacy: { when: 'wait', start: '', what: 'The privacy text, at an address of your own', how: 'https://… Empty: as the line before, under /privacy', wrong: web, empty: 'nothing: the app shows it itself' },
  database: { when: 'wait', start: '', what: 'The name of the database', how: 'only where it is another than this sheet\'s (after a breakdown, section 7)', wrong: name_, empty: 'nothing' },
  bucket: { when: 'wait', start: '', what: 'The name of the store of films', how: 'only where it is another than this sheet\'s and -media', wrong: name_, empty: 'nothing' },
}
/** What holds while nothing is said, for the first guest already: how its row in OWNER-CHOICES.md begins, and how it is today. */
export const HOLDS = {
  'Who may make an account': 'Anybody who has the address can make an account. There is no way yet to let in only who is invited',
  'Is a new lap public': 'A new lap, with its film and its place, is seen by everybody unless its driver chooses otherwise',
  'Ask before somebody follows': 'Whoever follows somebody sees at once what is meant for followers',
  'Can anybody read a club': 'A club, with its people and its planned days, is read by everybody, without an account too',
  'How long are settled reports kept': 'Settled reports are kept without end, and the privacy text says so',
  'A child\'s laps, put in by a parent': 'Pacer knows nothing of children: a tick says that somebody is old enough',
  'Who drove, where it is not whose account it is': 'Whoever posts a lap stands there as its driver. A parent who puts up their child\'s breaks the rules as they are drafted',
}
/** And those that nobody loses anything by, if they are made later: what is there by then stays as good as it was. */
export const LATER = {
  'How long is somebody signed in': '90 days', 'Old films in a cheaper store': 'not yet; it matters where films are kept for good', 'Films a little smaller': '4 Mb/s; those that are there stay as they are', 'Does whoever sent something see that it was read': 'no', 'May a lap for followers be opened by one person it is sent to': 'not yet',
  'Somebody hands in another driver\'s lap as their own': 'staff takes it down', 'Somebody takes another\'s name on a race day': 'the name goes with who left', 'Somebody who helps on a race day strikes out times': 'every helper can, and it can be taken back', 'A helper\'s times that reach the server after the third day': 'refused', 'A collection of laps for two chosen people': 'not yet', 'Is it noted who opened a collection': 'no',
  'May whoever has a club\'s link see when it drives next': 'in part', 'What stays in a browser somebody signed out of': 'their own recordings', 'How long can what one has read be read without a line': 'a week', 'Who may take a name out of a race\'s results': 'whoever drove takes out their own', 'Films in a newer format': 'no',
  'Rules in plain words': 'whoever keeps order decides each time', 'Should Pacer notice when somebody who was shut out comes back': 'no',
  'When does the corner of the week turn': 'at midnight in London, for everybody',
}
/** The number of each choice, as the list has them today: [number, how its row begins]. */
export const numbers = (list) => [...list.matchAll(/^\| \*\*(\d+)\. ([^*]+)/gm)].map((m) => [Number(m[1]), m[2]])
export const numberOf = (list, begins) => numbers(list).find(([, t]) => t.startsWith(begins))?.[0]
/** What it costs, as docs/DEPLOY.md has it (web/scripts/texts_check.mjs holds the two together). */
export const COSTS = [
  ['Cloudflare\'s plan, for all copies together', '$5 a month, from the day of the account on'],
  ['The domain', 'about $10 to $15 a year (an estimate: it is read before it is paid)'],
  ['The first month, with 1,000 drivers', 'about $12 in all (an estimate); with some friends the $5'],
  ['After a year, with 1,000 drivers', 'about $95 a month, nearly all of it films, as long as every film is kept for good'],
  ['Mails', '3,000 a month are in the plan, then $0.35 a thousand'],
  ['Somebody who means harm', '$2 to $6 a day from one connection. Nothing caps it: an alert tells you'],
  ['Somebody qualified, for the two texts', 'what they ask'],
  ['The backup', 'an encrypted disk, and ten minutes a day, for good'],
]
const has = (v) => v !== undefined && v !== null && v !== ''
/** When it is needed: the two that the rules and the privacy text name are, as soon as those are made here. */
export const whenOf = (k, a) => (own(a) && (k === 'readers' || k === 'hours') ? 'send' : SHEET[k].when)
export const howOf = (q) => (typeof q.how === 'function' ? q.how() : q.how).replace(/\*\*/g, '')
export const blank = () => ({ '//': 'Easier than here: npm run release -- form <name>', ...Object.fromEntries(Object.entries(SHEET).map(([k, q]) => [k, q.start])) })
/** What stands in the way, question by question: `not` for whom you know, `strangers` for anybody, `wait` for later. An answer that will not do is always in the way. */
export function answers(a) {
  const out = { send: [], open: [], strangers: [], wait: [] }
  for (const [k, q] of Object.entries(SHEET)) {
    const v = a[k] ?? (q.when === 'send' ? null : q.start), empty = !has(v) && !(k === 'jurisdiction' && v === '')
    if (q.need && !q.need(a)) { if (k === 'notices' && has(v)) out.send.push({ k, ...q, bad: v, why: 'this version has no such notices yet: leave it empty' }); continue }
    const why = empty ? '' : q.wrong(typeof v === 'string' ? v.trim() : v, a)
    if (empty || why) out[empty ? whenOf(k, a) : 'send'].push({ k, ...q, bad: empty ? null : v, why })
  }
  for (const k of Object.keys(a)) if (k !== '//' && !(k in SHEET)) out.send.push({ k, what: k, how: 'a slip of the pen?', bad: a[k], why: 'nobody asks for this' })
  return out
}

// ---- the two texts, out of the drafts
const inWords = (v) => new Date(`${v}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
/** As much of Markdown as the two drafts use. */
function html(md, title) {
  const out = []; let list = null, table = false
  const shut = () => { if (list) { out.push(`</${list}>`); list = null } if (table) { out.push('</table>'); table = false } }
  for (const l of md.split('\n')) {
    const head = /^(#{1,3}) (.+)$/.exec(l), item = /^(-|\d+\.) (.+)$/.exec(l)
    if (!l.trim()) shut()
    else if (head) { shut(); out.push(`<h${head[1].length}>${inline(head[2])}</h${head[1].length}>`) }
    else if (item) { const is = item[1] === '-' ? 'ul' : 'ol'; if (list !== is) { shut(); out.push(`<${is}>`); list = is } out.push(`<li>${inline(item[2])}</li>`) }
    else if (l.startsWith('|')) { const cells = l.slice(1, l.lastIndexOf('|')).split('|').map((c) => c.trim()); if (cells.every((c) => /^:?-+:?$/.test(c))) continue; const th = !table; if (!table) { shut(); out.push('<table>'); table = true } if (cells.some(Boolean)) out.push(`<tr>${cells.map((c) => (th ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('')}</tr>`) }
    else { shut(); out.push(`<p>${inline(l)}</p>`) }
  }
  shut()
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="texts.css"></head>\n<body><main>\n${out.join('\n')}\n<p><a href="/">Pacer</a></p></main></body></html>\n`
}
export const CSS = `:root { color-scheme: light dark; } body { margin: 0; font: 17px/1.55 system-ui, sans-serif; } main { max-width: 42rem; margin: 0 auto; padding: 24px 20px 64px; overflow-wrap: anywhere; } h1 { font-size: 1.7rem; } h2 { margin-top: 2.2em; font-size: 1.25rem; } li { margin: .35em 0; } table { width: 100%; border-collapse: collapse; } th, td { padding: 8px 10px 8px 0; border-top: 1px solid #8886; text-align: left; vertical-align: top; }\n`
/** One of the drafts as it holds with these answers: what belongs to a setting that is off taken out, and all that is about the draft and not of it. `says`: what goes into its places. Throws where one stays open. */
export function filled(draft, a) {
  const cut = draft.indexOf('\n---\n'); if (cut < 0) throw new Error('The line is gone that parts the draft from what is said about it.')
  const says = { NAME: a.name, ADDRESS: a.address, COUNTRY: a.country, CONTACT: a.contact, SITE: `https://${a.host}`, WHERE: a.jurisdiction === 'eu' ? 'in the European Union' : 'wherever it keeps it, also outside your country', AUTHORITY: a.authority, LOGS: a.logs, AGE: String(a.leastAge ?? ''), STAFF: a.readers, REPORTS: 'without end', HOURS: a.hours, NOTICE: a.notice, DATE: a.textsVersion && date(a.textsVersion) ? inWords(a.textsVersion) : a.textsVersion }
  /** Which setting a ◇ belongs to: what stands behind it, to the end of its line, holds only where that is on. */
  const on = (s) => (/Turnstile/.test(s) ? !!a.turnstileSiteKey : /^◇ Films nobody/.test(s) ? !!(a.filmsSmallAfter || a.filmsCoverAfter) : /notices|told of news/i.test(s) ? a.notices === 'on' : null)
  const small = a.filmsSmallAfter, cover = a.filmsCoverAfter, films = `Films nobody has watched for ${small || cover} days ${!cover ? 'are made smaller' : !small ? 'go, and only their picture stays' : `are made smaller, and after ${cover} days only their picture stays`}`
  const body = draft.slice(cut + 5).split('\n').flatMap((l) => {
    const i = l.indexOf('◇'); if (i < 0) return [l]
    const is = on(l.slice(i)); if (is === null) throw new Error(`Which setting does this belong to? ${l.slice(i, i + 90)}`)
    return is ? [l.replace('◇ ', '')] : /^[-|\s*]*$/.test(l.slice(0, i)) ? [] : [l.slice(0, i).trimEnd()]
  }).join('\n').replace(/Films nobody has watched for <!--FILMS-->a long time are made smaller or replaced by their picture/g, films).replace(/<!--.*?-->/g, '').replace(/\*?\(Draft[^)]*\)\*? ?/g, '').trim()
  const open = [...new Set([...body.matchAll(/\[\[(\w+)\]\]|◇|\(Draft|<!--/g)].filter((m) => !has(says[m[1]])).map((m) => m[0]))]
  if (open.length) throw new Error(`Still open: ${open.join(', ')}`)
  return { body, says }
}
/** The files the app shows them by, for those that have no address of their own. */
export function texts(a, read) {
  // The answers go in last: an asterisk or a bracket in a name is no sign of ours.
  const out = {}, page = (draft, title) => { const { body, says } = filled(draft, a); return html(body, title).replace(/\[\[(\w+)\]\]/g, (_, k) => esc(says[k].trim())) }
  if (!a.terms) out['terms.html'] = page(read('docs/DRAFT-TERMS.md'), 'Rules of use: Pacer')
  if (!a.privacy) out['privacy.html'] = page(read('docs/DRAFT-PRIVACY.md'), 'Privacy: Pacer')
  if (own(a)) out['texts.css'] = CSS
  return out
}
/** Where the two can be read. */
export const placesOf = (a) => ({ terms: a.terms || `https://${a.host}/terms`, privacy: a.privacy || `https://${a.host}/privacy` })
/** What is in a folder, in one word: another word, another page. */
export function wordOf(dir) {
  if (!existsSync(dir)) return null
  const h = createHash('sha256'), all = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== '.DS_Store' /* a Mac leaves it where somebody looks */).map((f) => join(f.parentPath, f.name)).sort()
  for (const f of all) h.update(f.slice(dir.length)).update('\0').update(readFileSync(f)).update('\0')
  return h.digest('hex')
}
