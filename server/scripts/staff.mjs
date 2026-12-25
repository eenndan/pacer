// `node scripts/staff.mjs <handle> [--off] [--state <folder>]`: makes somebody staff (#/staff), or no longer. Straight into the state on this disk: over the
// network nobody can be made staff, by nobody. A running server knows it at the next question.
import { databaseAt, open, STATE } from './state.mjs'

const args = process.argv.slice(2), at = args.indexOf('--state'), state = at < 0 ? STATE : args[at + 1], handle = args.filter((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1))[0]?.replace(/^@/, '').toLowerCase(), on = !args.includes('--off')
const stop = (why) => { console.error(why); process.exit(1) }
if (!handle || !state) stop('node scripts/staff.mjs <handle> [--off] [--state <folder>]')
const file = databaseAt(state)
if (!file) stop(`There is no database in ${state}. Start the server once, or name its folder with --state.`)
const db = open(file), { changes } = db.prepare('UPDATE users SET staff = ? WHERE handle = ?').run(on ? 1 : 0, handle)
db.close()
if (!changes) stop(`Nobody is called @${handle} in ${state}.`)
console.log(`@${handle} is ${on ? 'staff' : 'not staff any more'} in ${state}`)
