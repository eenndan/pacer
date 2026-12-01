### Fixed
- A renamed recording, or a second camera's on the same heat, no longer has its focus list judged
  against itself ("can't say … either session", "Mark both dry"); it reads as set this session.
- The one open that finds library.json damaged no longer says "First session logged": it judges no
  personal best and says why; it then rewrites the Library from this session's row, as before.
- A recording moved or copied without its .pacer.json keeps its timing lines: the first open there
  brings them over from the old folder (left untouched) and saves them beside the file.
