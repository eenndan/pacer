### Fixed

- Quitting while a load, Library update or demo download is stuck no longer waits a minute and
  then crashes: the window goes at once and the app exits cleanly within about 2 s.
- An export still writing its file when you quit is given the full minute, and the app then exits
  without a crash; the earlier file at that name is kept.
- A panel resize made just before quitting is remembered.
