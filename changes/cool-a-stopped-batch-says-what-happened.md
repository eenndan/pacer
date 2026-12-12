### Fixed

- An All-laps export cancelled while a file was being written says the batch stopped, not
  "exported lap 1", and every stopped batch says how many files were not started.
- A batch whose file fails says which file of how many, the finished files it kept and the rest
  not started; the status line says where it stopped.
- Cancel at the Replace question or at the provisional-timing question says the export was not
  started and nothing was replaced, no longer "video export cancelled".
