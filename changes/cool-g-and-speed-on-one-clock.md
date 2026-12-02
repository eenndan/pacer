### Fixed

- The g dial's and the export overlay's braking/acceleration g now read the playhead's own instant;
  late in a long recording they ran up to ~0.2 s ahead of it.
- With GPS-only g (no usable accelerometer) both of the dial's g readings now match the playhead
  too; both used to run ahead of it the same way.
