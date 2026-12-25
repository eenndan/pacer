"""Films without telemetry whose every picture says which one it is (WEB-313): what a phone and a helmet camera write, made up by ffmpeg.
Picture n of the source is n in twelve black or white bars, the lowest bit at the left; it was "filmed" at second n / 30. A film's name says what
is odd about it, films.json which picture is due when. Nothing is filmed in them.

    <pixi python> web/scripts/make_plain_films.py OUT_DIR [--all]

Without --all: only the few small ones that lie in web/scripts/films (H.264, for the smoke walk). With it also HEVC, HDR and ProRes ones.
"""

import json
import os
import subprocess
import sys

BIN = os.path.join(os.path.dirname(sys.executable), "")
FPS, W, H, BARS = 30, 192, 108, 12
OUT = sys.argv[1]
X264 = ["-c:v", "libx264", "-preset", "slow", "-crf", "34", "-g", "60", "-sc_threshold", "0", "-bf", "2", "-pix_fmt", "yuv420p"]
truth = {}


def ff(*a):
    subprocess.run([BIN + "ffmpeg", "-v", "error", "-y", *a], check=True)


def bars(first, n, vf="", w=W, h=H):
    """`n` pictures from number `first` on. `vf`: filters after the bars."""
    lum = f"if(mod(floor((N+{first})/pow(2,floor(X*{BARS}/W))),2),235,16)"
    return ["-f", "lavfi", "-i", f"color=black:s={w}x{h}:r={FPS}:d={n / FPS},geq=lum='{lum}':cb=128:cr=128{',' + vf if vf else ''}"]


def out(name):
    return os.path.join(OUT, name)


def shown(name):
    """When each picture is due, by ffprobe, which goes by the file's edit list: [second, ...]; the first is made nought where the file is."""
    r = subprocess.run([BIN + "ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "frame=pts_time", "-of", "csv=p=0", out(name)], check=True, capture_output=True, text=True)
    return [float(x.strip(",")) for x in r.stdout.split()]


def note(name, numbers, **more):
    at = shown(name)
    assert len(at) == len(numbers), (name, len(at), len(numbers))
    truth[name] = {"at": [round(a, 5) for a in at], "n": numbers, **more}


def cut(src, dst, stretches):
    """`src` (one track, its index at the end) with another edit list: [(from s, length s), ...]."""
    b = bytearray(open(src, "rb").read())
    old = b.index(b"edts") - 4
    size = int.from_bytes(b[old : old + 4], "big")
    base = int.from_bytes(b[b.index(b"elst") + 16 : b.index(b"elst") + 20], "big")   # what B-frames shift the first picture by
    movie = int.from_bytes(b[b.index(b"mvhd") + 16 : b.index(b"mvhd") + 20], "big")
    media = int.from_bytes(b[b.index(b"mdhd") + 16 : b.index(b"mdhd") + 20], "big")
    rows = b"".join(int(n * movie).to_bytes(4, "big") + int(base + a * media).to_bytes(4, "big") + b"\0\1\0\0" for a, n in stretches)
    elst = (16 + len(rows)).to_bytes(4, "big") + b"elst" + bytes(4) + len(stretches).to_bytes(4, "big") + rows
    new = (8 + len(elst)).to_bytes(4, "big") + b"edts" + elst
    for box in (b"trak", b"moov"):
        i = b.index(box) - 4
        b[i : i + 4] = (int.from_bytes(b[i : i + 4], "big") + len(new) - size).to_bytes(4, "big")
    b[old : old + size] = new
    open(dst, "wb").write(b)


def main():
    os.makedirs(OUT, exist_ok=True)
    n = 12 * FPS
    # As a phone writes it upright: the picture lies on its side in the file, and the track's matrix turns it.
    ff(*bars(0, n), *X264, out("_flat.mov"))
    ff("-display_rotation", "-90", "-i", out("_flat.mov"), "-c", "copy", out("upright.mov"))
    note("upright.mov", list(range(n)), turned=90)
    # A frame rate that varies, 20 to 30 a second: every tenth picture is not there, and from 4 s to 6 s every second one is not.
    keep = [i for i in range(n) if i % 10 != 7 and not (4 * FPS <= i < 6 * FPS and i % 2)]
    ff(*bars(0, n, "select='not(eq(mod(n,10),7))*not(between(n,120,179)*mod(n,2))'"), "-fps_mode", "passthrough", *X264, "-video_track_timescale", "600", out("uneven.mov"))
    note("uneven.mov", keep)
    # Cut at 2.5 s without being written anew: the pictures from the key frame at 2 s on are in the file, and an edit list leaves them out.
    ff("-ss", "2.5", "-i", out("_flat.mov"), "-c", "copy", out("trimmed.mov"))
    note("trimmed.mov", [n - len(shown("trimmed.mov")) + i for i in range(len(shown("trimmed.mov")))])
    # A helmet camera's film in three parts, the last one short, with sound that ends a little after the picture.
    for k, (a, m) in enumerate([(0, 150), (150, 150), (300, 60)]):
        ff(*bars(a, m), "-f", "lavfi", "-t", str(m / FPS), "-i", "sine=200:r=48000", *X264, "-c:a", "aac", "-b:a", "24k", "-metadata", f"creation_time=2026-05-02T10:00:{a // FPS:02d}Z", out(f"HELM{k + 41:04d}.MP4"))
        note(f"HELM{k + 41:04d}.MP4", list(range(a, a + m)))
    if "--all" in sys.argv:
        ff(*bars(0, n), *X264, out("flat.mp4"))
        note("flat.mp4", list(range(n)))
        ff("-itsoffset", "0.4", "-i", out("_flat.mov"), "-c", "copy", out("late.mov"))
        note("late.mov", list(range(n)))
        # Two stretches of one track, 1 s to 3 s and 7 s to 10.5 s, as an editor joins them: ffmpeg writes no such list, so it is put in by hand.
        cut(out("_flat.mov"), out("joined.mov"), [(1, 2), (7, 3.5)])
        note("joined.mov", list(range(30, 90)) + list(range(210, 315)))
        hevc = ["-c:v", "hevc_videotoolbox", "-b:v", "1M", "-g", "60", "-tag:v", "hvc1"]
        ff(*bars(0, n, w=640, h=360), *hevc, out("_hevc.mov"))
        ff("-display_rotation", "90", "-i", out("_hevc.mov"), "-c", "copy", out("hevc-upright.mov"))
        note("hevc-upright.mov", list(range(n)), turned=270)
        ff(*bars(0, n, "format=p010le", w=640, h=360), *hevc, "-profile:v", "main10", "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", out("hdr.mov"))
        note("hdr.mov", list(range(n)))
        ff("-ss", "2.5", "-i", out("hdr.mov"), "-c", "copy", out("hdr-trimmed.mov"))
        note("hdr-trimmed.mov", [n - len(shown("hdr-trimmed.mov")) + i for i in range(len(shown("hdr-trimmed.mov")))])
        ff(*bars(0, n, w=640, h=360), "-c:v", "libx265", "-x265-params", "log-level=error:keyint=60:bframes=3", "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1", out("hevc10-b.mov"))
        note("hevc10-b.mov", list(range(n)))
        ff(*bars(0, 60), "-c:v", "prores_ks", "-profile:v", "0", out("prores.mov"))
        note("prores.mov", list(range(60)))
    for f in os.listdir(OUT):
        if f.startswith("_"):
            os.remove(out(f))
    with open(out("films.json"), "w") as f:
        json.dump(truth, f, separators=(",", ":"))
        f.write("\n")


if __name__ == "__main__":
    main()
