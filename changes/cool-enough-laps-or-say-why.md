### Fixed

- Stats prints a σ (lap, corner, braking onset, straight, sector, run) only from 3 laps; the report
  likewise for σ lap, corner σ, σ/median, median − best and "within 1 %". Below: a dash with why.
- A dashed race pace or trend says why on the tile ("race pace · needs 3 clean laps in a row") and
  in its tooltip ("…; this session has 4 clean laps, at most 2 in a row"); the report says the same.
- MOMENTS names a "Best 5-lap run" only when there are two 5-lap windows to choose from.
- DRIVING's braking and coasting medians leave out ⚠ GPS-dropout laps, where a hole hides a brake
  event, as the g peaks do; with no clean lap PACE and DRIVING (best rolling too) say they need one.
