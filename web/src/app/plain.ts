// WEB-289: the coaching's sentences in a racer's words. analysis/coaching.ts has the desktop's, to the letter (check.mjs holds them), and the report prints
// them; on the page they go through here. Only words change, never a corner, and of the figures the speeds alone, which are whole ones here; a sentence that is not known stays as it is.

const PLAIN: readonly (readonly [RegExp, string])[] = [
  // the theme (themeSentence, splitSentence)
  [/^All of (.+) is in corners you have already driven at this pace: repeat it, no new speed needed\.$/, 'You have already driven every one of these corners quickly enough. Do it on every lap to find $1.'],
  [/^All of (.+) is in corners you have rarely been quick through: it needs new speed, not repetition\.$/, 'You have rarely been quick in these corners. Try something new there.'],
  [/^Most of (.+) is execution, not pace — (\d+%) of it is in corners you have already driven at this pace\.$/, 'You can already do most of this: $2 of $1 is in corners you have driven quickly enough before. Do it more often.'],
  [/^Most of (.+) is pace, not execution — (\d+%) of it is in corners you have rarely been quick through\.$/, '$2 of $1 is in corners you have rarely been quick in. Try something new there.'],
  [/^No single theme: (\d+%) of (.+?) is in corners you have already driven at this pace, (\d+%) in corners you have rarely reached/, '$1 of $2 is in corners you have already driven quickly enough, $3 in corners where you rarely have'],
  [/ — (C\d+) sits on the line: one lap fewer at its target and it would not count\.$/, '. $1 could count as either.'],
  [/ — (C\d+) sits on the line between the two\.$/, '. $1 could count as either.'],
  // its cause (causeLine)
  [/Apex speed is the common thread — /, 'It is mostly speed at the slowest point: '], [/Braking is the common thread — /, 'It is mostly the braking: '], [/Coasting is the common thread — /, 'It is mostly time off both pedals: '],
  [/Line is the common thread — /, 'It is mostly the line: '], [/Consistency is the common thread — /, 'It is mostly that your laps differ: '],
  [/No single cause dominates these corners — work them one at a time\./, 'Each of these corners has its own reason. Take them one at a time.'],
  // a corner's own reason (reasonSentence)
  [/^(C|c)onsistency: middle half of laps spans ([\d.]+ s)/, 'your passes here differ: the middle half of them are spread over $2'],
  [/^(C|c)onsistency(?=$| —|,)/, 'your passes here differ from lap to lap'],
  [/^back to throttle sooner \(~([\d.]+ s) longer coasting\)/, 'get back on the throttle sooner (~$1 longer off both pedals)'],
  [/^brake later \/ shorter \(~([\d.]+ s) longer on the brakes\)/, 'brake later, or for less long: you are on the brakes ~$1 longer than on your best lap'],
  [/^no one habit explains it: your passes here are level with each other \(middle half spans [^)]*\)/, 'you lose it a little everywhere: no one thing in this corner stands out'],
  // where to start (startLine)
  [/^Start with (.+) or (C\d+): .*, so either is the same call\.$/, '$1 and $2 cost you about the same: start with either.'],
  [/^Start with (.+) or (C\d+): .*, so this cannot rank them\.$/, '$1 and $2 cost you about the same: start with any of them.'],
  [/^Start with (C\d+): \+([\d.]+ s), and you have matched it on (\d+ of \d+) laps\.$/, 'Start with $1: it costs you $2 a lap. You were quick enough there on $3 laps.'],
  [/^Start with (C\d+): \+([\d.]+ s), and only (\d+ of \d+) laps ha(?:s|ve) matched it\.$/, 'Start with $1: it costs you $2 a lap. You were quick enough there on only $3 laps.'],
  // the straights: an exit that is as good as the best lap's, by what one fix's speed is worth (docs/ACCURACY.md, 1.8 km/h, 1.2 mph)
  [/^Slow exit costing the most: (C\d+)\. Your usual exit is ((?:0|1)\.[0-7] km\/h|(?:0\.\d|1\.[01]) mph) under your best lap's, and the .+? straight after it takes [\d.]+ s longer than its best\./,
    "No slow exit stands out. The one that costs most is $1, and it is $2 under your best lap's: less than GPS can tell."],
  // why a corner is not in the list (abstainSentence)
  [/^Not ranked: only (.+?) could be matched on track through this corner — too few to call\.$/, 'Only $1 could be followed through this corner: too few to say anything.'],
  [/^Not ranked: the ([\d.]+ s) on offer is inside your own lap-to-lap spread here — the middle half of your laps spans ([\d.]+ s)\.$/, 'Your own laps differ by more than the $1 to be found here: the middle half of them are spread over $2.'],
  [/^Not ranked: your typical pass here is level with your best lap — ([\d.]+ s), within timing precision \(under ([\d.]+ s)\)\.$/, 'You are as quick here as on your best lap: $1 apart, and under $2 GPS cannot tell.'],
  [/^Not ranked: only your best lap has been this quick here, .*$/, 'You were this quick here only once, on your best lap. Your other laps are all about as quick as each other.'],
  [/\(middle half spans /, '(the middle half of them within '],
]
/** A speed that is missing, in whole figures: Compare tells the same corner so, and a tenth is under what GPS can tell (SRV-104). */
export const whole = (v: string): string => `${Math.max(1, Math.round(Number(v)))}`
/** Where in the corner the time goes, as a sentence of its own: "9 km/h more at the slowest point, most of it on exit" said it of the speed. */
const WHERE: Record<string, string> = { entry: 'on the way in', 'the apex': 'in the middle of the corner', exit: 'on the way out' }
const goes = (tail: string): string => { const m = /^(?: — most of it on|, and it carries to) (entry|the apex|exit)/.exec(tail); return m ? `. The time goes mostly ${WHERE[m[1]!]}${tail.slice(m[0].length)}` : tail }
/** And in Compare's words: the slowest speed is not that of the apex, which is a place. */
const speeds = (t: string): string => t
  .replace(/^(C|c)arry more apex speed \(−([\d.]+) (km\/h|mph)\)(.*)$/s, (_, c: string, v: string, unit: string, tail: string) => `${c}arry ${whole(v)} ${unit} more at the slowest point${goes(tail)}`)
  .replace(/^(T|t)ake your best lap's line \(its apex −([\d.]+), exit \+([\d.]+) (km\/h|mph)\)(.*)$/s, (_, c: string, v: string, out: string, unit: string, tail: string) => `${c}ake your best lap's line: ${whole(v)} ${unit} slower at the slowest point, ${whole(out)} quicker on the way out${goes(tail)}`)
export const plainWhy = (t: string): string => speeds(PLAIN.reduce((s, [was, now]) => s.replace(was, now), t))
