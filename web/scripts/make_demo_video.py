"""The web demo's picture (WEB-176, WEB-226): what a camera at the driver's eyes would have filmed on the demo's own lap
(make_demo.py), drawn by the renderer of the sample drivers' videos (src/world) in Chrome. Rendered from the simulator's truth (studio/dev/synth_gopro.py), with nothing filmed in it: no
person, kart or place (DECISIONS RUL-9), and it says so on every frame.

IN STEP. demo.bin's fixes are filed late against the picture's clock, as a camera files them, and the demo is analysed
with no lag taken off (scan.worker.ts scanDemo). So the frame at media second m shows where the kart truly was at the fix
of that second: LAG_S before it. `--check` (and every render) holds the drawn place to demo.bin's own.

SMALL. Every lap of the simulated kart is on the same line, so one lap's frames, taken at fixed places of the lap, are
every lap's: the file holds one lap, and its index plays those frames nine times over, each time at the moments that lap
passed the places (an MP4's index may name the same bytes twice). The kart standing at both ends is one second, repeated.
No grain, no sound, no frame that waits for a later one, a key frame every three seconds or so.

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <pixi python> web/scripts/make_demo_video.py [OUT.mp4] [--check | --still S]

OUT defaults to web/src/demo/demo.mp4 and must not exist (delete the old one to render it again).
"""

import argparse
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile

import numpy as np

WEB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WEB)
sys.path[:0] = [ROOT, os.path.join(WEB, "scripts")]

import make_demo as wd  # noqa: E402
from PySide6.QtCore import QPointF, QRectF, Qt  # noqa: E402
from PySide6.QtGui import (  # noqa: E402
    QColor,
    QFont,
    QFontDatabase,
    QGuiApplication,
    QImage,
    QPainter,
    QPainterPath,
)

from studio.dev import make_demo as md  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402

W, H = 960, 540              # what the label and the helmet's edge are laid out in
PW, PH = 960, 540             # the picture's own pixels
FPS = 30000 / 1001
HALF = 4.0                    # half the road, m (src/world/scene.ts)
LOOK, KART = "quillmere", 5   # the sample circuit whose light and trees it has, and whose colours the kart
# The generator files a fix 0.46 s late (sg.GPS_LAG_S); the reader spreads a payload's fixes evenly over it, which takes
# half a fix off again: measured on demo.bin, along the track, the drawn place and the fix agree at 0.411 s.
LAG_S = 0.411
CRF, KEYINT = "38", 90
STILL = 30                    # frames of the kart standing
SCALE = 30000                 # ticks a second


def smooth(a, metres):
    """`a` on the lap's grid (closed), averaged over a Hann window `metres` long."""
    n = int(round(metres / sg.DS)) | 1
    w = np.hanning(n + 2)[1:-1]
    return np.convolve(np.concatenate([a[-n:], a, a[:n]]), w / w.sum(), mode="same")[n:-n]


def lap_of(truth, at):
    """What the app's renderer is given (src/world/film.ts Lap): the kart's place at equal steps of the lap from where it starts,
    on a clock that shows frame `i` at second i / FPS; and the road's middle, from the start line, with how far left of it the
    line that was driven runs. The simulator drives a centreline, so the road is laid round it: wide, in to the apex, out again."""
    c = truth.circuit
    d = np.linspace(0, c.length, 1201)
    x, y, _, _ = c.at(truth.s_start + d)
    # The place of frame i is at[i]: the clock runs between them, and on to the lap's end by the last frame's pace.
    t = np.interp(d, np.append(at, c.length), np.arange(len(at) + 1) / FPS)
    k, h = c.kappa[:-1], c.heading[:-1]
    turn = smooth(k, 14.0) - 0.95 * smooth(k, 90.0)         # + where the line is at a left-hander's apex
    off = smooth(-np.clip(turn / 0.045, -1, 1) * (HALF - 1.3), 16.0)   # the road's middle from the line, + to the left
    i0 = int(round(md.main_straight_mid(truth) % c.length / sg.DS))
    pick = (i0 + np.arange(0, len(k), int(round(1.0 / sg.DS)))) % len(k)
    mx, my = (c.x[:-1] - np.sin(h) * off)[pick], (c.y[:-1] + np.cos(h) * off)[pick]
    r = lambda a, n=4: [round(float(v), n) for v in a]   # noqa: E731
    return {"t": r(t, 5), "x": r(x), "y": r(y), "trackId": LOOK, "trackName": "Demo", "conditions": "Dry", "seed": KART,
            "middle": {"x": r(mx), "y": r(my), "off": r(-off[pick])}}


def label():
    """The line every frame carries: what this is. In the middle: the page's full screen and export have the corners."""
    path = os.path.join(ROOT, "studio", "assets", "fonts", "Inter-SemiBold.ttf")
    fam = QFontDatabase.applicationFontFamilies(QFontDatabase.addApplicationFont(path))[0]
    img = QImage(PW, PH, QImage.Format_ARGB32_Premultiplied)
    img.fill(0)
    p = QPainter(img)
    p.scale(PW / W, PH / H)
    p.setRenderHint(QPainter.Antialiasing)
    p.setPen(Qt.NoPen)
    for grow, alpha in [*((q, 26) for q in range(26)), (26, 255)]:    # the helmet's opening, soft at its edge
        edge = QPainterPath()
        edge.addRect(QRectF(0, 0, W, H))
        eye = QPainterPath()
        eye.moveTo(-40 - grow, H + 60)
        eye.cubicTo(-30 - grow, 190 - grow, 40 - grow, 30 - grow, 250, 22 - grow)
        eye.cubicTo(400, 13 - grow, W - 400, 13 - grow, W - 250, 22 - grow)
        eye.cubicTo(W - 40 + grow, 30 - grow, W + 30 + grow, 190 - grow, W + 40 + grow, H + 60)
        eye.closeSubpath()
        p.setBrush(QColor(9, 10, 13, alpha))
        p.drawPath(edge.subtracted(eye))
    font = QFont(fam)
    font.setPixelSize(17)
    p.setFont(font)
    text = "Synthetic demo: drawn, not filmed"
    w = p.fontMetrics().horizontalAdvance(text)
    p.setPen(Qt.NoPen)
    p.setBrush(QColor(15, 18, 24, 150))
    p.drawRoundedRect(QRectF((W - w) / 2 - 12, 14, w + 24, 32), 8, 8)
    p.setPen(QColor("#ffffff"))
    p.drawText(QPointF((W - w) / 2, 36), text)
    p.end()
    return img


def schedule(truth):
    """(distances of the lap's frames from where the kart starts, media second of every one of them on every lap: one row a
    lap). As far apart as the fastest lap goes in a 29.97th of a second, so no lap needs more frames than that."""
    length, laps = truth.circuit.length, truth.laps + 1
    d = np.arange(0, length, sg.DS)
    fastest = np.max([np.interp(d + k * length, truth.d_nodes, truth.v_nodes) for k in range(laps)], axis=0)
    due = np.concatenate([[0], np.cumsum(sg.DS / fastest)])
    n = int(due[-1] * FPS)
    at = np.interp(np.arange(n) * due[-1] / n, due, np.append(d, length))
    return at, np.array([np.interp(at + k * length, truth.d_nodes, truth.t_nodes) for k in range(laps)]) * (1 + truth.media_ppm * 1e-6) + LAG_S


def check(truth, at, when, total):
    """The place shown against demo.bin's fix, at every fix that moves: how far off, and how far along the track."""
    raw = open(os.path.join(WEB, "src", "demo", "demo.bin"), "rb").read()
    size = int.from_bytes(raw[8:12], "little")
    head = json.loads(raw[12:12 + size])
    first, m = (12 + size + 3) & ~3, head["n"]
    col = {name: (np.cumsum(v) if delta else v) / scale for q, (name, scale, delta) in enumerate(head["cols"])
           for v in [np.frombuffer(raw, "<i4", m, first + 4 * m * q).astype(float)]}
    east, north = sg.to_local(col["lat"], col["lon"], md.DEMO_ORIGIN)
    c, t = truth.circuit, when.ravel()
    shown = truth.s_start + (at + np.arange(len(when))[:, None] * c.length).ravel()[np.clip(np.searchsorted(t, col["mediaT"], "right") - 1, 0, None)]
    x, y, h, _ = c.at(shown)
    dx, dy = east - x, north - y
    ok = (col["speed"] > 3) & (col["fix"] == 3)
    p50, p95 = np.percentile(np.hypot(dx, dy)[ok], (50, 95))
    ahead = np.median((dx * np.cos(h) + dy * np.sin(h))[ok]) - np.median(col["speed"][ok]) / FPS / 2   # a frame stays up a while
    print(f"shown against demo.bin: median {p50:.2f} m, p95 {p95:.2f} m, {ahead:+.2f} m along the track over {ok.sum()} fixes")
    if p50 > 0.9 or p95 > 2 or abs(ahead) > 0.1 or abs(head["chapterDurationS"][0] - total) > 1e-6 or not (np.diff(t) > 0).all():
        sys.exit("the picture is not in step with demo.bin")


def encode(frame, n, out):
    """Frames 0 to `n` - 1, H.264, by ffmpeg; the first STILL of them are the kart standing."""
    ffmpeg = shutil.which("ffmpeg", path=os.path.join(sys.prefix, "bin")) or shutil.which("ffmpeg")
    cmd = [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{PW}x{PH}",
           "-framerate", "30000/1001", "-i", "-", "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-pix_fmt", "yuv420p",
           "-c:v", "libx264", "-preset", "veryslow", "-crf", CRF, "-profile:v", "high",
           "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
           "-force_key_frames", f"expr:eq(n,{STILL})", "-x264-params", f"keyint={KEYINT}:min-keyint=2:scenecut=0:bframes=0:threads=4",
           "-fflags", "+bitexact", "-flags:v", "+bitexact", "-n", out]
    enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        enc.stdin.write(frame(i).constBits())
    enc.stdin.close()
    if enc.wait():
        sys.exit("ffmpeg failed")


def find(buf, *path):
    """The payload of the box at `path`."""
    a, b = 0, len(buf)
    for want in path:
        for typ, x, y in boxes(buf, a, b):
            if typ == want:
                a, b = x, y
                break
        else:
            raise KeyError(want)
    return buf[a:b]


def boxes(buf, a, b):
    while a < b:
        size, typ = struct.unpack_from(">I4s", buf, a)
        yield typ, a + 8, a + size
        a += size


def samples(path):
    """(the sample description, each frame's bytes, the key frames' places) of a file ffmpeg wrote."""
    buf = open(path, "rb").read()
    stbl = (b"moov", b"trak", b"mdia", b"minf", b"stbl")
    ints = lambda name, skip: np.frombuffer(find(buf, *stbl, name), ">u4")[skip:]   # noqa: E731
    size, chunk, runs3, keys = ints(b"stsz", 3), ints(b"stco", 2), ints(b"stsc", 2).reshape(-1, 3), ints(b"stss", 2) - 1
    out, i = [], 0
    for c, at in enumerate(chunk, 1):
        at = int(at)
        for _ in range(runs3[np.searchsorted(runs3[:, 0], c, "right") - 1][1]):
            out.append(buf[at:at + int(size[i])])
            at += int(size[i])
            i += 1
    assert i == len(size)
    return find(buf, *stbl, b"stsd"), out, set(keys.tolist())


def write(path, stsd, frames, keys, order, times, total):
    """The MP4: each frame's bytes once, and an index that plays frames `order` at `times` (media seconds)."""
    ticks = np.round(np.append(times, total) * SCALE).astype(np.int64)
    dur = np.diff(ticks)
    assert (dur > 0).all() and order[0] in keys
    full, end = lambda t, *p: sg._full(t, 0, *p), int(ticks[-1])
    u4 = lambda a: np.asarray(a).astype(">u4").tobytes()   # noqa: E731
    cut = np.flatnonzero(np.diff(dur)) + 1
    first = np.concatenate([[0], cut])
    stts = np.stack([np.diff(np.append(first, len(dur))), dur[first]], 1)
    # A chunk is a stretch of frames that lie one after another in the file, at most as long as from key frame to key frame.
    start = [i for i, f in enumerate(order) if i == 0 or f != order[i - 1] + 1 or f in keys]
    per = np.diff(np.append(start, len(order)))
    turn = np.concatenate([[0], np.flatnonzero(np.diff(per)) + 1])
    where = np.concatenate([[0], np.cumsum([len(f) for f in frames])])
    matrix = struct.pack(">9I", 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)

    def moov(base):
        stbl = sg._box(b"stbl", sg._box(b"stsd", stsd), full(b"stts", u4([len(stts)]), u4(stts)),
                       full(b"stss", u4([sum(f in keys for f in order)]), u4([i + 1 for i, f in enumerate(order) if f in keys])),
                       full(b"stsc", u4([len(turn)]), u4(np.stack([turn + 1, per[turn], np.ones(len(turn))], 1))),
                       full(b"stsz", u4([0, len(order)]), u4([len(frames[f]) for f in order])),
                       full(b"stco", u4([len(start)]), u4([base + where[order[i]] for i in start])))
        minf = sg._box(b"minf", sg._full(b"vmhd", 1, bytes(8)), sg._box(b"dinf", full(b"dref", u4([1]), sg._full(b"url ", 1))), stbl)
        mdia = sg._box(b"mdia", full(b"mdhd", u4([0, 0, SCALE, end]), struct.pack(">HH", 0x55C4, 0)),
                       full(b"hdlr", bytes(4), b"vide", bytes(12), b"Synthetic demo\0"), minf)
        trak = sg._box(b"trak", sg._full(b"tkhd", 3, u4([0, 0, 1, 0, end]), bytes(16), matrix, u4([PW << 16, PH << 16])), mdia)
        return sg._box(b"moov", full(b"mvhd", u4([0, 0, SCALE, end, 0x10000]), struct.pack(">H", 0x100), bytes(10), matrix,
                                     bytes(24), u4([2])), trak)
    ftyp = sg._box(b"ftyp", b"isom", u4([512]), b"isomiso2avc1mp41")
    head = ftyp + moov(len(ftyp) + len(moov(0)) + 8)
    with open(path, "xb") as f:
        f.write(head + sg._box(b"mdat", *frames))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?", default=os.path.join(WEB, "src", "demo", "demo.mp4"))
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--still", type=float, help="one picture, this many metres into the lap, as OUT (a .png)")
    a = ap.parse_args()
    out = os.path.abspath(a.out)
    if not a.check and os.path.lexists(out):
        sys.exit(f"{out} exists; nothing is ever overwritten")
    app = QGuiApplication([])
    truth = sg.simulate(md.DEMO_SEED, wd.DEMO_LAPS, origin=md.DEMO_ORIGIN, habit=wd.HABIT)
    total = math.ceil(truth.t_end * (1 + truth.media_ppm * 1e-6) / sg.PAYLOAD_S) * sg.PAYLOAD_S
    at, when = schedule(truth)
    check(truth, at, when, total)
    if a.check:
        return
    tag, lap = label(), lap_of(truth, at)
    with tempfile.TemporaryDirectory(prefix="web_demo_video_") as tmp:
        one = a.still is not None
        times = [float(np.interp(a.still, at, np.arange(len(at)) / FPS))] if one else [i / FPS for i in range(len(at))]
        if not one:
            times = [0.0, *times]                           # the kart standing, sharp
        job = os.path.join(tmp, "job.json")
        with open(job, "w") as f:
            json.dump({"lap": lap, "w": PW, "h": PH, "times": times, "still": not one}, f)
        subprocess.run(["node", os.path.join(WEB, "scripts", "demo_frames.mjs"), job, tmp], check=True)

        def frame(i):
            img = QImage(os.path.join(tmp, f"{i:05d}.png")).convertToFormat(QImage.Format_RGB32)
            p = QPainter(img)
            p.drawImage(0, 0, tag)
            p.end()
            return img
        if one:
            frame(0).save(out)
            return
        clip = os.path.join(tmp, "lap.mp4")
        encode(lambda i: frame(max(0, i - STILL + 1)), STILL + len(at), clip)
        stsd, frames, keys = samples(clip)
    assert STILL in keys and len(frames) == STILL + len(at)
    # Standing, then the laps, then standing where it started: the still second over and over, one frame every 29.97th.
    stands = lambda lo, hi: np.arange(math.ceil(lo * FPS), int(np.ceil(hi * FPS))) / FPS   # noqa: E731
    before = stands(0, when[0, 0] - 1e-3)
    arrives = float(truth.t_nodes[-1]) * (1 + truth.media_ppm * 1e-6) + LAG_S
    after = arrives + np.arange(int((total - arrives) * FPS)) / FPS
    order = [i % STILL for i in range(len(before))] + [STILL + i for _ in when for i in range(len(at))] + [i % STILL for i in range(len(after))]
    write(out, stsd, frames, keys, order, np.concatenate([before, when.ravel(), after]), total)
    print(f"{out}: {os.path.getsize(out)} bytes, {len(frames)} frames shown as {len(order)}")
    del app


if __name__ == "__main__":
    main()
