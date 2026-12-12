### Fixed

- Cancel, or closing the window, stops an export on "Preparing…" at once while its look at the
  video file is stuck; a stuck look that will not stop is left to macOS after 2 s.
- A video file that does not answer no longer holds an export forever: the space check gives up
  after 30 s, the render after 2 min, and the box says the file did not answer in time.
