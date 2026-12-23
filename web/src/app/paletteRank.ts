// WEB-176: how ⌘K orders what it lists: studio/command_palette.rank and matches, no Qt and no DOM (check.mjs holds them to the
// desktop's answers, fixtures/commands.json).

export interface Named { title: string; group: string }

/** 0 the title starts with the first word typed, 1 a word of it does, 2 it is somewhere in the title, 3 only the group has it;
 *  null where a word typed is nowhere in either. */
export function rank(e: Named, query: string): number | null {
  const hay = `${e.title} ${e.group}`.toLowerCase(), words = query.toLowerCase().split(/\s+/).filter(Boolean), first = words[0]
  if (!words.every((w) => hay.includes(w))) return null
  if (!first) return 0
  const title = e.title.toLowerCase()
  return title.startsWith(first) ? 0 : title.split(/\s+/).some((w) => w.replace(/^\(+/, '').startsWith(first)) ? 1 : title.includes(first) ? 2 : 3
}
/** The list for what is typed; of equals, the order they came in. */
export const matches = <E extends Named>(all: readonly E[], query: string): E[] =>
  all.map((e) => [rank(e, query), e] as const).filter((r) => r[0] !== null).sort((a, b) => a[0]! - b[0]!).map((r) => r[1])

/** lap_table.SLOW_FINDER_NONE: why the slow-lap finder's command is grey. (Here, not in slowTips.ts, whose words ⌘K has no use for.) */
export const FINDER_NONE = 'Next slow lap: no lap here lost its time mostly at one or two corners, so there is no slow lap to walk to'
