// WEB-289: the coaching's sentences in a racer's words. analysis/coaching.ts has the desktop's, to the letter (check.mjs holds them), and the report prints
// them; on the page they go through here. Only words change, never a figure or a corner; a sentence that is not known stays as it is.

const PLAIN: readonly (readonly [RegExp, string])[] = [
  // the theme (themeSentence, splitSentence)
  [/^All of (.+) is in corners you have already driven at this pace: repeat it, no new speed needed\.$/, 'You have already driven every one of these corners quickly enough. Do it on every lap to find $1.'],
  [/^All of (.+) is in corners you have rarely been quick through: it needs new speed, not repetition\.$/, 'You have rarely been quick in these corners. Try something new there: a later brake, another line, more speed at the apex.'],
  [/^Most of (.+) is execution, not pace — (\d+%) of it is in corners you have already driven at this pace\.$/, 'You can already do most of this: $2 of $1 is in corners you have driven quickly enough before. Do it more often.'],
  [/^Most of (.+) is pace, not execution — (\d+%) of it is in corners you have rarely been quick through\.$/, '$2 of $1 is in corners you have rarely been quick in. Try something new there.'],
  [/^No single theme: (\d+%) of (.+?) is in corners you have already driven at this pace, (\d+%) in corners you have rarely reached/, '$1 of $2 is in corners you have already driven quickly enough, $3 in corners where you rarely have'],
  [/ — (C\d+) sits on the line: one lap fewer at its target and it would not count\.$/, '. $1 could count as either.'],
  [/ — (C\d+) sits on the line between the two\.$/, '. $1 could count as either.'],
  // its cause (causeLine)
  [/Apex speed is the common thread — /, 'It is mostly speed at the apex: '], [/Braking is the common thread — /, 'It is mostly the braking: '], [/Coasting is the common thread — /, 'It is mostly time off both pedals: '],
  [/Line is the common thread — /, 'It is mostly the line: '], [/Consistency is the common thread — /, 'It is mostly that your laps differ: '],
  [/No single cause dominates these corners — work them one at a time\./, 'Each of these corners has its own reason. Take them one at a time.'],
  // a corner's own reason (reasonSentence)
  [/^(C|c)onsistency: middle half of laps spans ([\d.]+ s)/, 'your passes here differ: the middle half of them are spread over $2'],
  [/^(C|c)onsistency(?=$| —|,)/, 'your passes here differ from lap to lap'],
  [/^back to throttle sooner \(~([\d.]+ s) longer coasting\)/, 'get back on the throttle sooner (~$1 longer off both pedals)'],
  // why a corner is not in the list (abstainSentence)
  [/^Not ranked: only (.+?) could be matched on track through this corner — too few to call\.$/, 'Only $1 could be followed through this corner: too few to say anything.'],
  [/^Not ranked: the ([\d.]+ s) on offer is inside your own lap-to-lap spread here — the middle half of your laps spans ([\d.]+ s)\.$/, 'Your own laps differ by more than the $1 to be found here: the middle half of them are spread over $2.'],
  [/^Not ranked: your typical pass here is level with your best lap — ([\d.]+ s), within timing precision \(under ([\d.]+ s)\)\.$/, 'You are as quick here as on your best lap: $1 apart, and under $2 GPS cannot tell.'],
  [/\(middle half spans /, '(the middle half of them within '],
]
export const plainWhy = (t: string): string => PLAIN.reduce((s, [was, now]) => s.replace(was, now), t)
