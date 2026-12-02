### Fixed

- Per-corner grip, grip use and the g envelope no longer drift through a long session: the camera
  clock's drift is taken out of the g join, its measured average alignment kept.
- The g dial's and export overlay's braking/acceleration g now read the playhead's own instant;
  late in a long recording they ran up to ~0.2 s ahead of it.
