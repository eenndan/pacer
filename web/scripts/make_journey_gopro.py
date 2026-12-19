"""The journey's test recording (WEB-18b): the desktop's synthetic GoPro (studio/dev/synth_gopro.py)
with a REAL picture and sound instead of its flat 320x180 placeholder — a 1080p testsrc2 pattern at
29.97 fps with the media time burned in (so a screenshot says which frame is showing), and the
generator's own AAC tone. The GPMF is synth_gopro's, byte for byte; only the video callable differs.

    <pixi python> web/scripts/make_journey_gopro.py OUT_DIR [--laps N] [--chapters N]

OUT_DIR must be new or empty (synth_gopro never writes over anything): use a `mktemp -d`.
"""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)

from studio.dev import synth_gopro as sg  # noqa: E402

FONT = os.path.join(ROOT, "studio", "assets", "fonts", "Inter-Medium.ttf")


def picture(path, truth, first_payload, n_payloads, ffmpeg):
    n = n_payloads * sg.FRAMES_PER_PAYLOAD
    t0 = first_payload * sg.PAYLOAD_S  # this chapter's start on the chained media clock
    with tempfile.TemporaryDirectory(prefix="journey_") as tmp:
        # drawtext resolves the font relative to its cwd; a copy keeps the graph free of escapes.
        shutil.copy(FONT, os.path.join(tmp, "font.ttf"))
        tc = (f"drawtext=fontfile=font.ttf:fontsize=96:fontcolor=white:box=1:boxcolor=black@0.6:"
              f"x=60:y=60:text='%{{pts\\:hms\\:{t0:.3f}}}'")
        subprocess.run([ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error",
                        "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30000/1001", "-vf", tc,
                        "-frames:v", str(n), "-c:v", "libx264", "-preset", "ultrafast",
                        "-pix_fmt", "yuv420p",
                        # No B-frames (synth_gopro copies the trak without composition offsets);
                        # a GoPro-like 1 s GOP so a lap seek decodes at most 30 frames.
                        "-x264-params", "keyint=30:min-keyint=30:scenecut=0:bframes=0",
                        "-video_track_timescale", "30000", "-an", "-n", os.path.abspath(path)],
                       cwd=tmp, check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--laps", type=int, default=6)
    ap.add_argument("--chapters", type=int, default=2)
    a = ap.parse_args()
    ffmpeg = shutil.which("ffmpeg", path=os.path.join(sys.prefix, "bin")) or shutil.which("ffmpeg")
    rec = sg.generate(a.out, laps=a.laps, chapters=a.chapters, ffmpeg=ffmpeg, video=picture,
                      audio=True)
    for p in rec.paths:
        print(p)


if __name__ == "__main__":
    main()
