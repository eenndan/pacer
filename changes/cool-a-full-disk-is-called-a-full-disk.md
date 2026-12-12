### Fixed

- A failed save now says why: no space left on the disk, a read-only disk, or permission denied —
  not "check permissions" every time (Library, timing lines, marks, session records, tracks).
- A re-open whose Library write fails no longer says the Library "won't include it": its earlier
  row is still there, as last saved, and the notice now says so.
- Save as track, the saved-tracks Rename/Delete box and Library ▸ Back up… no longer show a
  failed write's raw error and full file path: the cause, or the system's reason alone.
