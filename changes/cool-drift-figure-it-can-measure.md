### Fixed

- Video sync on short recordings: the map no longer applies a drift rate the fit cannot measure
  (one lap read −176.1 ppm for a 27 ppm clock); a 90 s span drifts ~1 ms where it drifted 44.
- DATA TRUST's Video sync row prints a measured rate with its ± ("28 ± 3 ppm"), and otherwise a
  bound and how little was applied, instead of a rate a short recording cannot measure.
