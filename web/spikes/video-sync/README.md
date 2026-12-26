# Spike (c): GoPro-like video in the browser — throwaway

Question: do GoPro-like H.264 / HEVC files play from an object URL in `<video>` and stay frame-synced
(`requestVideoFrameCallback`), how fast is seek → first frame, and how fast is a WebCodecs 720p proxy?
Not product code. No real footage is used: clips are synthetic (`gen-clips.sh`), each frame carrying
a 16-bit binary frame counter (top-left) that the page reads back from a canvas.

```bash
cd web/spikes/video-sync
npm ci && npx playwright install firefox webkit      # Chrome = the installed Google Chrome
CLIPS=$(mktemp -d) && ./gen-clips.sh "$CLIPS"         # ~13 min, ~7 GB (incl. a 12-min 4 GB file)
node run.mjs --clips "$CLIPS" --browsers chrome --seeks 25 --proxy hevc_main_4k60,h264_4k30,hevc_main10_4k60
node run.mjs --clips "$CLIPS" --browsers firefox,webkit --seeks 25 --proxy h264_4k30,hevc_main_4k60
node run.mjs --clips "$CLIPS" --browsers chrome --headless --seeks 25        # headless comparison
node summarize.mjs results/*.json                     # markdown tables
```

`run.mjs` flags: `--only a,b` (clip basenames), `--no-play` (proxy only), `--console` (page logs),
`--headless`. Results land in `results/`; the JSON of the runs reported for the spike is committed there. Headed runs open browser windows.

Notes on the measures (`src/bench.js`):
- seek: `currentTime = t; play()` → first `rVFC` callback (wall `performance.now()` in the callback;
  `rvfcNow*` = rVFC's own `now`). `key` snaps t to the key packet ≤ t found by mediabunny's demuxer.
  `fast` = `fastSeek(t)` where the browser has it. "land" = burned-in frame − `round(t·fps)`, so
  `-1..0` is the correct frame (the frame on screen at t is `floor(t·fps)`).
- sync: 8 s at 1x from t = 2 s; every rVFC callback reads the burned-in number; error =
  number − `round(mediaTime·fps)`, and the same against `video.currentTime`.
- proxy: mediabunny demuxer over `BlobSource(File)` (reads slices; the file is never loaded whole) →
  `VideoDecoder` (prefer-hardware) → 1280×720 (`canvas` = OffscreenCanvas drawImage; `encoder` = hand
  the full frame to a 720p encoder) → `VideoEncoder` H.264 8 Mb/s prefer-hardware → mediabunny or
  mp4-muxer → OPFS `createWritable()`. `convert` = mediabunny's `Conversion` for comparison. Main thread.
