### Added

- ⌥⇧← / ⌥⇧→ step the video one frame back / forward, at the clip's own frame rate; in a compare
  both panes move together, and a held key walks frame by frame. Also in ⌘K and the ? card.

### Fixed

- Quick ← / → presses on slow footage no longer stack seeks on the decoder or lose presses: each
  video waits for its last seek to show, then jumps straight to the newest place.
