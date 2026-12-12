### Fixed

- A video export that fails or is cancelled no longer deletes the earlier file it was replacing;
  only a complete render replaces it, and the box or status line says the earlier file was kept.
- A PNG sequence's earlier frames stay until the new sequence is complete, and a read-only earlier
  video is refused without being removed.
