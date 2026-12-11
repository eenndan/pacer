### Fixed

- Clear library, Restore… and Forget no longer go ahead when their backup copy cannot be written;
  the status bar says so, and the backup already there stays whole.
- A lap card or lap-strip card that fails to save (a full disk) leaves the previous file whole.
- Library ▸ Back up… that fails part-way leaves a backup already at that path whole.
- CSV and HTML exports write through a symlink, and save over a writable file in a read-only folder.
