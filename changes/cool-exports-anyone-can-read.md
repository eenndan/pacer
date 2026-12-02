### Changed
- Exported CSVs and HTML reports get your Mac's usual file permissions (readable by others, like
  the PNG cards) instead of owner-only; a file you overwrite keeps the permissions it had

### Fixed
- A failed CSV or report export names the file you chose and the system's reason, not a hidden
  temporary file, and the status bar shows the file name and reason before the folder
- A CSV or report with a long but legal file name no longer fails with "File name too long"
