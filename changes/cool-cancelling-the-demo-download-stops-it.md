### Fixed

- Cancel on the demo download now stops it and removes the partial file; it used to stop only the
  waiting, while the download ran on to its end.
- Closing the window during the demo download closes at once; it used to wait for the download,
  up to 60 s, and then quit with a crash.
- A demo download that receives nothing for 15 s now ends with the "check the connection" message,
  wherever it stalls; one stuck looking up the server had no time limit of its own.
