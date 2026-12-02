### Changed

- DATA TRUST's IMU↔GPS row says "agree" only at lateral r ≥ 0.70; below it, "loose fit" with r
  shown and no size claim, in plain ink, as does the load log. The meter still uses the IMU.

### Fixed

- The rotation cross-check no longer reads green "agrees" when the GPS path misses one turn per lap
  by more than 10 %: it says "gyro agrees, path off", flagged, with both numbers.
