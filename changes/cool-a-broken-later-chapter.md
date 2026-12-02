### Fixed

- A chapter Pacer can't read (truncated, locked or deleted) no longer refuses the whole recording:
  the rest opens, and the status line names that chapter, why, and what its loss means.
- A recording with a chapter skipped between two it read no longer judges a personal best or writes
  a Library row from the laps either side, exactly as when that chapter is missing.
- DATA TRUST, the session report and the copied summary say which chapter could not be read and
  whether the recording starts later, ends earlier or jumps across it.
- A personal best from a recording missing an unreadable chapter says it is the best among the laps
  read; its Library row records it in a new `unread` field, which older versions drop on saving.
- A complete video with no GoPro telemetry is no longer called an incomplete copy.
- A reference recording that can't be loaded now names its file, and loading a reference no longer
  wipes the status line about the recording on screen.
