### Fixed

- Clear library and Restore… change every store or none when a backup copy cannot be written, and
  say so in the Library; the backups already there stay whole.
- Forget keeps a recording's session record and marks when their copy cannot be written, and says
  so; its library row and timing-line sidecar are still removed.
- A lap card or lap-strip card that fails to save (a full disk) leaves the previous file whole.
- Library ▸ Back up… that fails part-way leaves a backup already at that path whole.
- CSV and HTML exports write through a symlink, and save over a writable file in a read-only folder.
- A save refused because its copy could not be made says why, not "check permissions".
