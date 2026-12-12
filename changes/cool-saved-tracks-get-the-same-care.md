### Fixed

- Deleting, renaming or restoring a saved track stops when its copy can't be written first, and
  names the file to fix; the earlier copy is never left half-written.
- Saving a track over a damaged track file is refused, in a box naming the file, when no copy of
  it can be kept. Restore… still works out of a damaged track file.
- The saved-tracks rescue warning says when its copy replaced an earlier one, rather than
  "Nothing was thrown away".
- A damaged file's copy in any store never leaves a half-written file over an earlier copy.
