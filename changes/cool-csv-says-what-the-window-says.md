### Added
- The lap channels CSV ends each row with the lap number and that lap's `flag` and `quality`
  cells from the laps CSV, so a provisional lap reads `[p]`; the existing columns are unchanged
- The HTML report names the Pacer Studio version that wrote it, in an invisible generator tag

### Fixed
- "Inspect this number…" ▸ Copy as CSV writes the re-derived value as a plain number, names the
  recording, and says when its start/finish line is unconfirmed (provisional timing)
