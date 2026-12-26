// WEB-161: what the shortcut card lists: the desktop's rows (studio/help_dialog.py COMMANDS) that the web has, in its order,
// groups and words. check.mjs holds each to the desktop's (fixtures/lap_table.json's `card`); a row marked with a third cell is
// worded for the web, because the web does it differently, and the third cell is the desktop's row it stands for ('' = none).

export type Row = readonly [keys: string, what: string, desktop?: string]
export const ROWS: readonly (readonly [group: string, rows: readonly Row[]])[] = [
  ['Playback', [
    ['Space', 'Play / pause the video'],
    ['M', 'Mute / unmute'],
    ['[', 'Play slower — 0.5× then 0.25× (slow motion)'],
    [']', 'Play faster — back to 1× then 2×'],
    ['L', 'Loop the corner pass playing (again to stop)', 'Loop the corner pass playing (again to stop); beside it, Slow plays the pass at 0.25×'],
  ]],
  ['Navigation', [
    ['← / →', 'Step the video back / forward 1 second'],
    ['Shift + ← / →', 'Step the video back / forward 5 seconds'],
    ['⌥⇧→', 'With the video focused: step one frame forward', 'Step one frame forward'],
    ['⌥⇧←', 'With the video focused: step one frame back', 'Step one frame back'],
    ['B', 'Mark this moment — write down what just happened'],
    ['Comma', 'Jump to the previous mark'],
    ['Period', 'Jump to the next mark'],
    ['Drag', 'Drag the chart cursor: scrub through the current lap'],
    ['Drag', 'Drag the start/finish line on the map: fix lap timing (key for unknown tracks)'],
  ]],
  ['Analysis', [
    ['G', 'Toggle the g-meter overlay'],
    ['C', 'Toggle compare mode (two laps side by side)'],
    ['⇧↓  ·  ⇧↑', 'Laps table: lay the next / previous lap over the selected one on the chart', 'Laps table: extend the selection to the next / previous lap'],
    ['⌘Click', 'Laps table: lay a lap over the selected one on the chart, or take it off (as its tick does)', ''],
    ['⇧F', 'Select the fastest lap', ''],
    ['↓  ·  ↑', 'The next / previous lap — the video goes to its start', 'Laps table: the next / previous lap — the video goes to its start'],
    ['⇟  ·  ⇞', "Laps table: a page of laps down / up — the video goes to that lap's start"],
    ['D', 'Drop / clear the chart datum cursor (measures the interval between the cursors)'],
    ['+', 'Zoom in on the chart at its cursor (also Ctrl or ⌘ with the wheel, or two fingers)', ''],
    ['−', 'Zoom out of the chart', ''],
    ['0', 'The whole lap on the chart (Esc too)', ''],
    ['⇧Drag', 'Move along the lap while the chart is zoomed (also a sideways wheel, or its axis)', ''],
    ['Drag', 'Move the zoomed map (Ctrl or ⌘ with the wheel, or two fingers, zooms it; a double-click shows the whole track)', ''],
    ['N', 'Jump to the next-biggest Δ loss (again to walk on, then back to the whole lap)'],
    ['1', 'Laps', 'Lap panel: Laps'],
    ['2', 'Corners', 'Lap panel: Corners'],
    ['3', 'Stats', 'Lap panel: Stats'],
    ['4', 'Coaching', 'Lap panel: Coaching'],
    ['5', 'Marks', 'Lap panel: Marks'],
    ['⌥←  ·  ⌥→', "Corner walk: play the previous / next corner's pass, one per press"],
    ['R', 'Lap race: every clean lap leaves the start line together on the map (Esc ends it)'],
    ['⇧R', 'Lap race: follow the field — the map zooms in and moves with it (again to leave)'],
  ]],
  ['Editing', [['⌘Z', 'Undo the last timing-line edit']]],
  ['Layout', [
    ['F', 'Make the video fill the screen, or double-click the video (Esc / again to restore)', 'Make the video fill the screen, or double-click the video (Esc / again to restore)'],
    ['I', 'Live readout over the video: lap, lap clock, Δ, speed', 'Live readout over the fullscreen video: lap, lap clock, Δ, speed'],
  ]],
  ['Controls', [['Return', 'Press the button you reached with Tab or ⇧Tab (Space too)']]],
  ['Help', [['⌘K', 'Find and run any command'], ['?', 'Show this shortcut reference']]],
]
/** WEB-176: whether ⌘K lists the row: not a gesture, two keys in one cell, the key of whatever has the focus, nor ⌘K itself. The
 *  corner walk is one row here and two there, as the desktop's menu has it. */
export const WALK = '⌥←  ·  ⌥→'
export const runs = (cell: string): boolean => cell === WALK || !/^(⇧?Drag|⌘Click|Return|⌘K)$| [/·] /.test(cell)
export const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')
/** The Mac's glyphs in words where there is no Mac: "Alt + Shift + →". */
export const forKeys = (k: string, mac: boolean): string => (mac ? k : k.replace(/[⌥⇧⌘⇟⇞]/g, (g) => ({ '⌥': 'Alt + ', '⇧': 'Shift + ', '⌘': 'Ctrl + ', '⇟': 'PgDn', '⇞': 'PgUp' })[g]!))
