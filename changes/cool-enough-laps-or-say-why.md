### Fixed

- Stats and the report print a σ (lap, corner, braking onset, straight, sector, run), σ/median,
  median − best and "within 1 % of best" only from 3 laps; below, a dash that says what it needs.
- A dashed race pace or trend tile says why on its face ("race pace · needs 3 laps in a row") and
  in its tooltip ("…; this session has 4 clean laps, at most 2 in a row"); the report says the same.
- MOMENTS no longer calls a whole five-lap session the "Best 5-lap run": it needs 6 clean laps.
- DRIVING's braking and coasting medians leave out ⚠ GPS-dropout laps, where a hole hides a brake
  event, as the g peaks beside them do; with no clean lap the group says it needs one.
