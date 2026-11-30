### Fixed

- DATA TRUST's Video sync row no longer prints a clock-drift rate a short recording cannot measure
  (a one-lap recording read "drifted 176.1 ppm" for a 27 ppm clock); it bounds the drift in seconds.
- Where the rate is printed, it carries only the digits its fit supports: "28 ppm" over 25 minutes,
  "27.1 ppm" over 84; the video sync itself is unchanged.
