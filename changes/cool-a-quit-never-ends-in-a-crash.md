### Fixed

- Quitting while a load, Library update or demo download is stuck no longer waits a minute and
  then aborts: the window goes at once and the app exits cleanly within about 2 s.
- An export still writing its file when you quit is given the full minute, then the app exits
  without aborting; a file it was replacing is kept unless the folder made it write in place.
- A panel resize made just before quitting is remembered.
