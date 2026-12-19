"""The journey recording with an HEVC 4K picture (WEB-23): make_journey_gopro.py's recording, its
GPMF byte for byte, but the picture encoded as HEVC 3840x2160 at 29.97 fps with VideoToolbox
(`-tag:v hvc1`, as a GoPro writes it) — to drive the capability probe and the proxy on a source
that is heavy to decode. macOS only (hevc_videotoolbox).

    <pixi python> web/scripts/make_journey_hevc.py OUT_DIR [--laps N] [--chapters N]
"""

import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_journey_gopro as mj  # noqa: E402

_run = subprocess.run


def _hevc(cmd, *a, **k):
    # Only the picture's ffmpeg call is rewritten: 1080p H.264 → 4K HEVC, no B-frames, 1 s GOP.
    if "-x264-params" in cmd:
        cmd = list(cmd)
        cmd[cmd.index("testsrc2=s=1920x1080:r=30000/1001")] = "testsrc2=s=3840x2160:r=30000/1001"
        i = cmd.index("-c:v")
        cmd[i + 1 : i + 2] = ["hevc_videotoolbox", "-tag:v", "hvc1", "-b:v", "40M", "-g", "30", "-bf", "0"]
        j = cmd.index("-preset")
        del cmd[j : j + 2]
        j = cmd.index("-x264-params")
        del cmd[j : j + 2]
    return _run(cmd, *a, **k)


mj.subprocess.run = _hevc

if __name__ == "__main__":
    mj.main()
