// WEB-76: the Stats page's hovers, in the desktop's words — the text only, in its own lazy chunk
// (StatsHovers.js), imported by app/hover.ts the first time a hover is asked for, so neither boot.js,
// the scan worker nor Stats.js carries the prose. Each builder is held string-equal to the desktop's
// tooltip read off the real widget (dump_hovers.py → fixtures/hovers.json → check.mjs).

import type { TrustTip } from './statsPace'

/** stats_trust.TrustSection.refresh's fixed paragraphs, by the code statsPace.trustTips emits. */
const TRUST_TIP: ((...a: string[]) => string)[] = [
  () => 'The rejected-fix share is measured over the fixes taken WHILE MOVING, from your first start/finish crossing to ' +
    'your last. The stationary lead-in, the out-lap and the in-lap time no lap, so they are left out of the verdict.',
  () => 'The rejected-fix share is measured over the fixes taken WHILE MOVING. The stationary lead-in before you drive ' +
    'off is trimmed by the loader and left out of the verdict, so opening one chapter or all of them gives the same answer.',
  // stats_trust.VIDEO_SYNC_TIP
  () => 'Where a GPS fix sits inside its 1.001 s GPMF payload is recorded nowhere, so no method can place a telemetry ' +
    'instant on the picture better than about ±0.05 s — 1.5 frames at 30 fps. That floor sits under whatever this row ' +
    'says, and unlike a clock difference it does not grow through a recording. Lap times are differences taken on one ' +
    'clock, so none of this moves them.',
  () => 'The strip under the scrub bar grades every second of the recording, and a lap inherits the WORST second inside ' +
    "it. That is the distinction this page's percentage cannot draw: a receiver acquiring a lock before you drive off and " +
    'a receiver failing mid-session are the same percentage and completely different recordings.',
  () => "Lateral gain is the IMU's lateral magnitude over the GPS-derived one: ×1 means the g you read is scaled right. " +
    'The correlation beside it cannot tell you that — Pearson r is unchanged by a scale error, so a channel reading half ' +
    'would still correlate perfectly.',
  () => 'A lap is a closed loop, so the heading change over one is exactly 2π — the only quantity on this card with a ' +
    'ground truth rather than a second estimate to agree with. That is why the headline here is the closed-lap ratio and ' +
    'not the correlation: halving the channel leaves r bit-identical and moves this ratio to 0.5. The exact target ' +
    "beside it carries this circuit's own direction — a clockwise lap closes at −1.000×2π, which is just as exact — and " +
    'a gyroscope read through the wrong gravity axis lands on the opposite side of zero from the path.',
  (lag, at, zero) => "The two channels are not on the same clock. The gyroscope is timestamped on the camera's media " +
    "clock — the one the picture plays on — and the GPS trace on its receiver's own. Measured on this recording, " +
    `${lag}: the correlation above is what they score with that offset still in (r=${at} at the offset, ${zero} without ` +
    'it). The figures above are not shifted; they describe the two channels as recorded, and what the app did with the ' +
    'offset is the Video sync row above. Lap times are differences taken on one clock, so none of this moves them.',
  (device, n) => `The measured channel is the ${device}'s gyroscope (GPMF GYRO, ~200 Hz), projected onto gravity so it ` +
    'reads a road-plane yaw rate however the camera is tilted on its mount. The path-derived rate is the racing ' +
    "line's own turning, from the GPS trace. They are independent, and they are checked over " + `${n} samples.`,
]

/** The DATA TRUST card's tooltip: its paragraphs joined by a blank line ("" with none, no hover). */
export const trustHover = (tips: readonly TrustTip[]): string =>
  tips.map((t) => typeof t === 'string' ? t : TRUST_TIP[t[0]]!(...t.slice(1) as string[])).join('\n\n')
