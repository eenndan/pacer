### Changed
- Exported CSVs and HTML reports get your Mac's usual file permissions (readable by others, like
  the PNG cards) instead of owner-only; a file you overwrite keeps the permissions it had

### Fixed
- A failed export or library backup names the file you chose and the reason, not a hidden temporary
  file; lap cards and backups no longer damage a file already at that path when the write fails
