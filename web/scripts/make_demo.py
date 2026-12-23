"""The web demo's telemetry (WEB-22): the desktop's synthetic GoPro (studio/dev/synth_gopro.py) on its
fictional demo circuit (studio/dev/make_demo.py's DEMO_ORIGIN, the built-in "Synthetic demo
circuit"), read by the web's own demuxer and packed into web/src/demo/demo.bin
(web/scripts/pack_demo.mjs, web/src/demo/format.ts). Generated, not filmed: no person, kart, place
or footage is in it (DECISIONS RUL-9). Only the GPS ships here; the picture is
make_demo_video.py's (WEB-176), to be made again after this.

WHY THESE PARAMETERS. DEMO_LAPS flying laps (the desktop demo's 14 make the web demo twice the
bytes for nothing a first look needs), the desktop's seed, and one planted habit at C1 like the
desktop demo's, so most laps lose ~0.5 s there and the clean ones stand clear: a fastest lap with
a visible gap, and synth_gopro's own slow lap (a half-spin) for spread.

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <pixi python> web/scripts/make_demo.py [OUT.bin]

OUT defaults to web/src/demo/demo.bin and must not exist (delete the old one to regenerate).
Deterministic: the same code gives the same bytes (the placeholder picture is thrown away).
"""

import os
import shutil
import subprocess
import sys
import tempfile

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WEB)
sys.path.insert(0, ROOT)

from studio.dev import make_demo as md  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402

DEMO_LAPS = 8
HABIT = sg.Habit(cid=1, grip=0.76, brake=0.85, clean_laps=(4, 7))


def main():
    out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(WEB, "src", "demo", "demo.bin"))
    if os.path.lexists(out):
        sys.exit(f"{out} exists; nothing is ever overwritten")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    ffmpeg = shutil.which("ffmpeg", path=os.path.join(sys.prefix, "bin")) or shutil.which("ffmpeg")
    with tempfile.TemporaryDirectory(prefix="web_demo_") as tmp:
        rec = sg.generate(os.path.join(tmp, "rec"), md.DEMO_SEED, DEMO_LAPS, chapters=1,
                          origin=md.DEMO_ORIGIN, ffmpeg=ffmpeg, habit=HABIT)
        truth = rec.truth
        laps = truth.lap_times(md.track_entry(truth)["start"])
        print("true lap times (s):", [round(float(x), 3) for x in laps])
        subprocess.run(["node", os.path.join(WEB, "scripts", "pack_demo.mjs"), rec.paths[0], out], check=True)


if __name__ == "__main__":
    main()
