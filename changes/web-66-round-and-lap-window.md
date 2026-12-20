### Fixed

- Web: a Stats value whose double sits just past a rounding half (3.45 is 3.4500…018) printed one
  step low ("3.4"); every rounded cell now rounds the exact value, as the desktop does
- Web: Stats ▸ PER LAP read each lap's g over its video-clock window, up to the GPS lag (0.43 s)
  off the desktop's; a peak that close to the line went to the wrong lap
