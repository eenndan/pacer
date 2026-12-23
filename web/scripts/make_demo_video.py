"""The web demo's picture (WEB-176): what a camera over the kart's nose would have filmed on the demo's own lap
(make_demo.py), drawn. Rendered from the simulator's truth (studio/dev/synth_gopro.py), with nothing filmed in it: no
person, kart or place (DECISIONS RUL-9), and it says so on every frame.

IN STEP. demo.bin's fixes are filed late against the picture's clock, as a camera files them, and the demo is analysed
with no lag taken off (scan.worker.ts scanDemo). So the frame at media second m shows where the kart truly was at the fix
of that second: LAG_S before it. `--check` (and every render) holds the drawn place to demo.bin's own.

SMALL. Every lap of the simulated kart is on the same line, so one lap's frames, taken at fixed places of the lap, are
every lap's: the file holds one lap, and its index plays those frames nine times over, each time at the moments that lap
passed the places (an MP4's index may name the same bytes twice). The kart standing at both ends is one second, repeated.
Flat colours, no grain, no sound, no frame that waits for a later one, a key frame every two seconds or so.

THE ROAD is drawn round the line that was driven (the simulator drives a centreline): it is offset so that the line runs
wide, in to the apex and out again.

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
    QBrush,
    QColor,
    QFont,
    QFontDatabase,
    QGuiApplication,
    QImage,
    QLinearGradient,
    QPainter,
    QPainterPath,
    QPen,
    QPolygonF,
)

from studio.dev import make_demo as md  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402

W, H = 960, 540              # what it is drawn in
PW, PH = 1280, 720            # the picture's own pixels
FPS = 30000 / 1001
HORIZON = 0.40 * H
F = 0.66 * W                  # the lens: about 74 degrees across, a GoPro's Linear
EYE = 1.05                    # m over the road
HALF = 4.2                    # half the road, m
NEAR, FAR = 1.0, 230.0
# The generator files a fix 0.46 s late (sg.GPS_LAG_S); the reader spreads a payload's fixes evenly over it, which takes
# half a fix off again: measured on demo.bin, along the track, the drawn place and the fix agree at 0.411 s.
LAG_S = 0.411
CRF, KEYINT = "30", 60
STILL = 30                    # frames of the kart standing
SCALE = 30000                 # ticks a second

SKY = ("#5f9bd1", "#cfe3f0")
C = {k: QColor(v) for k, v in {
    "hill1": "#8fb0bf", "hill2": "#6f9a86", "grass1": "#5d9a4c", "grass2": "#558f45", "road": "#585c64",
    "groove": "#50545b", "edge": "#eef0f2", "red": "#d5382f", "white": "#f4f4f2", "ink": "#15181d", "trunk": "#6b5138",
    "leaf1": "#3f7a3a", "leaf2": "#4b8a42", "tyre": "#23262b", "board": "#ffb020", "gantry": "#2a3140"}.items()}


def smooth(a, metres):
    """`a` on the lap's grid (closed), averaged over a Hann window `metres` long."""
    n = int(round(metres / sg.DS)) | 1
    w = np.hanning(n + 2)[1:-1]
    return np.convolve(np.concatenate([a[-n:], a, a[:n]]), w / w.sum(), mode="same")[n:-n]


class World:
    """What stands still: the road, its kerbs, the trees, each in metres in the circuit's own frame."""

    def __init__(self, truth):
        c = self.c = truth.circuit
        k = c.kappa[:-1]
        x, y, h = c.x[:-1], c.y[:-1], c.heading[:-1]
        nx, ny = -np.sin(h), np.cos(h)                      # to the left
        turn = smooth(k, 14.0) - 0.95 * smooth(k, 90.0)     # + where the line is at a left-hander's apex
        off = -np.clip(turn / 0.045, -1, 1) * (HALF - 1.3)  # the road's middle from the line, + to the left
        off = smooth(off, 16.0)
        step = int(round(1.0 / sg.DS))
        pick = np.arange(0, len(x) - step // 2, step)
        self.s = c.s[:-1][pick]
        at = lambda d: np.stack([x + nx * (off + d), y + ny * (off + d)], 1)[pick]   # noqa: E731
        self.road = at(HALF), at(-HALF)
        self.line = [(at(HALF - 0.12), at(HALF - 0.3)), (at(-HALF + 0.3), at(-HALF + 0.12))]
        self.groove = np.stack([x + nx * 1.0, y + ny * 1.0], 1)[pick], np.stack([x - nx, y - ny], 1)[pick]
        self.verge = [(at(HALF + 9), at(HALF)), (at(-HALF), at(-HALF - 9))]
        kk = smooth(k, 10.0)[pick]
        self.kerb = [(at(HALF + 0.9), at(HALF), kk > 0.022), (at(-HALF), at(-HALF - 0.9), kk < -0.022)]
        self.mid = at(0)
        self.head = h[pick]
        # The start line: square across the road, where the built-in track has it.
        s0 = md.main_straight_mid(truth)
        self.i0 = int(np.argmin(abs(self.s - s0)))
        rng = np.random.default_rng(176)
        near = lambda p, r: np.min(np.hypot(*(self.mid - p).T)) < r   # noqa: E731
        lo, hi = self.mid.min(0) - 60, self.mid.max(0) + 60
        self.trees = [(p, rng.uniform(4.5, 8.5), i % 2) for i, p in enumerate(rng.uniform(lo, hi, (420, 2))) if not near(p, 19)]
        # Tyres on the outside of every corner, and a board 60 m before it.
        self.tyres, self.boards = [], []
        for cn in c.corners:
            side = -1 if cn.turn_deg > 0 else 1
            i = int(np.argmin(abs(self.s - cn.apex_s)))
            for d in range(-14, 15, 2):
                j = (i + d) % len(self.s)
                p = self.mid[j] + side * (HALF + 8) * np.array([-math.sin(self.head[j]), math.cos(self.head[j])])
                if not near(p, HALF + 5):
                    self.tyres.append((p, (d // 2) % 2))
            j = int(np.argmin(abs(self.s - (cn.apex_s - 62) % c.length)))
            self.boards.append((self.mid[j] + side * (HALF + 2.2) * np.array([-math.sin(self.head[j]), math.cos(self.head[j])]), cn))


class Camera:
    """Over the kart's nose at each of the distances `s` (m, as the simulator counts them)."""

    def __init__(self, circuit, s):
        c = circuit
        self.x, self.y, h, _ = c.at(s)
        lap = np.mod(s, c.length)
        # Looks a little into the corner, as a driver does; `heading` is unwrapped within the lap only.
        end = c.heading[-1] - c.heading[0]
        ahead = lap + 5.0
        ha = np.interp(np.mod(ahead, c.length), c.s, c.heading) + np.where(ahead >= c.length, end, 0)
        self.h = 0.45 * h + 0.55 * ha
        self.steer = np.interp(lap, c.s[:-1], smooth(c.kappa[:-1], 9.0))

    def to_cam(self, i, pts):
        """(forward, left) metres of ground points as frame `i`'s camera sees them."""
        ch, sh = math.cos(self.h[i]), math.sin(self.h[i])
        # the camera is over the nose, 0.6 m behind the place the GPS gives
        d = pts - (self.x[i] - 0.6 * ch, self.y[i] - 0.6 * sh)
        return d[:, 0] * ch + d[:, 1] * sh, -d[:, 0] * sh + d[:, 1] * ch


def px(z, lat, up=0.0):
    return W / 2 - lat / z * F, HORIZON + (EYE - up) / z * F


def runs(mask):
    m = np.flatnonzero(np.diff(np.concatenate([[0], mask.astype(np.int8), [0]])))
    return zip(m[::2], m[1::2], strict=True)


def poly(ax, ay, bx, by):
    return QPolygonF([QPointF(float(u), float(v)) for u, v in zip(np.concatenate([ax, bx[::-1]]), np.concatenate([ay, by[::-1]]), strict=True)])


def strip(p, cam, i, pair, colour, on=None, alternate=None):
    """A band of ground along the road, in one piece wherever it is before the camera; with `alternate`, (metres, colour)."""
    (za, la), (zb, lb) = cam.to_cam(i, pair[0]), cam.to_cam(i, pair[1])
    ok = (np.maximum(za, zb) > NEAR) & (np.minimum(za, zb) > -5) & (za < FAR) & (abs(la) < np.maximum(za, 0) * 1.6 + 25)
    za, zb = np.maximum(za, 0.4), np.maximum(zb, 0.4)        # an end beside the kart is far below the picture either way
    if on is not None:
        ok &= on
    if not ok.any():
        return
    ax, ay = px(za, la)
    bx, by = px(zb, lb)
    n = len(za)
    for a, b in runs(ok):
        if b == n and ok[0]:                                # the lap closes: its last metre joins its first
            p.setBrush(colour)
            p.drawPolygon(poly(np.r_[ax[n - 1], ax[0]], np.r_[ay[n - 1], ay[0]], np.r_[bx[n - 1], bx[0]], np.r_[by[n - 1], by[0]]))
        if b - a < 2:
            continue
        p.setBrush(colour)
        p.drawPolygon(poly(ax[a:b], ay[a:b], bx[a:b], by[a:b]))
        if alternate:
            step, other = alternate
            p.setBrush(other)
            for j in range(a - a % (2 * step), b, 2 * step):
                u, v = max(j, a), min(j + step + 1, b)
                if v - u > 1 and za[u:v].min() < 90:        # further away they are a flicker
                    p.drawPolygon(poly(ax[u:v], ay[u:v], bx[u:v], by[u:v]))


def hills(p, h, amp, base, seed, colour, scale):
    """A skyline that turns with the camera: a sum of waves round the compass."""
    ang = np.linspace(-0.75, 0.75, 97)
    lat = W / 2 - np.tan(ang) * F
    a = h + ang
    y = sum(np.sin(a * q + seed * q) / q for q in (3, 5, 8, 13)) * amp * scale
    pts = [QPointF(float(u), float(HORIZON - base - v)) for u, v in zip(lat, np.maximum(y, -base + 2), strict=True)]
    p.setBrush(colour)
    p.drawPolygon(QPolygonF([QPointF(float(lat[0]), HORIZON + 2), *pts, QPointF(float(lat[-1]), HORIZON + 2)]))


def box(p, z, lat, w, up0, up1, colour):
    x, y1 = px(z, lat, up1)
    y0 = px(z, lat, up0)[1]
    p.setBrush(colour)
    p.drawRect(QRectF(x - w / z * F / 2, y1, w / z * F, y0 - y1))


def draw(p, world, cam, i, still):
    p.setRenderHint(QPainter.Antialiasing)
    p.setPen(Qt.NoPen)
    g = QLinearGradient(0, 0, 0, HORIZON)
    g.setColorAt(0, QColor(SKY[0]))
    g.setColorAt(1, QColor(SKY[1]))
    p.fillRect(QRectF(0, 0, W, HORIZON + 1), QBrush(g))
    hills(p, cam.h[i], 26, 26, 1.7, C["hill1"], 1)
    hills(p, cam.h[i], 16, 11, 4.1, C["hill2"], 1)
    p.fillRect(QRectF(0, HORIZON, W, H), C["grass1"])
    for pair in world.verge:
        strip(p, cam, i, pair, C["grass1"], alternate=(8, C["grass2"]))
    strip(p, cam, i, world.road, C["road"])
    strip(p, cam, i, world.groove, C["groove"])
    for pair in world.line:
        strip(p, cam, i, pair, C["edge"])
    for a, b, on in world.kerb:
        strip(p, cam, i, (a, b), C["white"], on=on, alternate=(2, C["red"]))
    # The start line: two rows of squares.
    a, b = world.road[0][world.i0], world.road[1][world.i0]
    fwd = np.array([math.cos(world.head[world.i0]), math.sin(world.head[world.i0])])
    for row in range(2):
        for q in range(14):
            q0, q1 = a + (b - a) * q / 14, a + (b - a) * (q + 1) / 14
            quad = np.array([q0 + fwd * 0.6 * row, q1 + fwd * 0.6 * row, q1 + fwd * 0.6 * (row + 1), q0 + fwd * 0.6 * (row + 1)])
            z, lat = cam.to_cam(i, quad)
            if z.min() > NEAR and z.max() < 90:
                p.setBrush(C["white"] if (q + row) % 2 else C["ink"])
                p.drawPolygon(QPolygonF([QPointF(*map(float, px(zz, ll))) for zz, ll in zip(z, lat, strict=True)]))
    # What stands up, the farthest first.
    up = []

    def seen(pts, far):
        z, lat = cam.to_cam(i, np.array(pts))
        return [(float(z[j]), float(lat[j]), j) for j in np.flatnonzero((z > NEAR) & (z < far) & (abs(lat) < z * 0.95 + 5))]
    up += [(z, lat, "tree", j) for z, lat, j in seen([t[0] for t in world.trees], FAR)]
    up += [(z, lat, "tyre", j) for z, lat, j in seen([t[0] for t in world.tyres], 120)]
    up += [(z, lat, "board", j) for z, lat, j in seen([t[0] for t in world.boards], 120)]
    n = np.array([-fwd[1], fwd[0]])
    posts = [world.mid[world.i0] + n * (HALF + 1.4), world.mid[world.i0] - n * (HALF + 1.4)]
    z, lat = cam.to_cam(i, np.array(posts))
    if z.min() > NEAR and z.max() < FAR:
        up.append((float(z.mean()), 0.0, "gantry", (z, lat)))
    for z, lat, kind, j in sorted(up, key=lambda u: -u[0]):
        if kind == "tree":
            _, tall, shade = world.trees[j]
            box(p, z, lat, 0.45, 0, tall * 0.4, C["trunk"])
            x, y = px(z, lat, tall * 0.62)
            r = tall * 0.36 / z * F
            p.setBrush(C["leaf1"] if shade else C["leaf2"])
            p.drawEllipse(QPointF(x, y), r * 0.85, r)
        elif kind == "tyre":
            box(p, z, lat, 1.9, 0, 0.9, C["red"] if world.tyres[j][1] else C["white"])
            box(p, z, lat, 1.9, 0, 0.35, C["tyre"])
        elif kind == "board":
            box(p, z, lat, 0.12, 0, 1.0, C["ink"])
            box(p, z, lat, 1.3, 0.8, 1.7, C["board"])
            x, y = px(z, lat, 1.25)
            r = 0.28 / z * F
            s = 1 if world.boards[j][1].turn_deg > 0 else -1
            p.setBrush(C["ink"])
            p.drawPolygon(QPolygonF([QPointF(x - s * r * 1.5, y), QPointF(x + s * r, y - r), QPointF(x + s * r, y + r)]))
        else:
            zz, ll = j
            for q in range(2):
                box(p, float(zz[q]), float(ll[q]), 0.35, 0, 4.6, C["gantry"])
            (x0, y0), (x1, y1) = px(zz[0], ll[0], 4.6), px(zz[1], ll[1], 4.6)
            (x2, y2), (x3, y3) = px(zz[1], ll[1], 3.5), px(zz[0], ll[0], 3.5)
            p.setBrush(C["gantry"])
            p.drawPolygon(QPolygonF([QPointF(*map(float, q)) for q in ((x0, y0), (x1, y1), (x2, y2), (x3, y3))]))
            c0 = [(x0 * .97 + x1 * .03, y0 * .8 + y3 * .2), (x0 * .03 + x1 * .97, y1 * .8 + y2 * .2),
                  (x0 * .03 + x1 * .97, y1 * .55 + y2 * .45), (x0 * .97 + x1 * .03, y0 * .55 + y3 * .45)]
            p.setBrush(C["board"])
            p.drawPolygon(QPolygonF([QPointF(*map(float, q)) for q in c0]))
    kart(p, cam.steer[i])
    p.drawImage(QRectF(0, 0, W, H), still)


def kart(p, kappa):
    """The kart's own nose, wheels and steering wheel: the same on every frame but for the lock."""
    lock = max(-1.0, min(1.0, float(kappa) / 0.06))
    for side in (-1, 1):                                    # the front wheels
        p.save()
        p.translate(W / 2 + side * 318, H - 92)
        p.rotate(-lock * 9)
        p.setBrush(C["tyre"])
        p.drawRoundedRect(QRectF(-42, -44, 84, 150), 20, 20)
        p.setBrush(QColor("#30343a"))
        p.drawRoundedRect(QRectF(-24, -44, 48, 150), 12, 12)
        p.restore()
    nose = QPainterPath()
    nose.moveTo(W / 2 - 250, H)
    nose.cubicTo(W / 2 - 235, H - 70, W / 2 - 170, H - 104, W / 2 - 96, H - 112)
    nose.lineTo(W / 2 + 96, H - 112)
    nose.cubicTo(W / 2 + 170, H - 104, W / 2 + 235, H - 70, W / 2 + 250, H)
    nose.closeSubpath()
    p.setBrush(QColor("#1f6fd6"))
    p.drawPath(nose)
    panel = QPainterPath()
    panel.moveTo(W / 2 - 74, H)
    panel.lineTo(W / 2 - 58, H - 112)
    panel.lineTo(W / 2 + 58, H - 112)
    panel.lineTo(W / 2 + 74, H)
    panel.closeSubpath()
    p.setBrush(C["white"])
    p.drawPath(panel)
    p.save()                                                # the steering wheel
    p.translate(W / 2, H + 4)
    p.rotate(-lock * 68)
    p.setBrush(Qt.NoBrush)
    p.setPen(QPen(C["ink"], 21, Qt.SolidLine, Qt.RoundCap))
    p.drawEllipse(QPointF(0, 0), 118, 104)
    p.setPen(QPen(QColor("#8d949e"), 13, Qt.SolidLine, Qt.RoundCap))
    p.drawLine(QPointF(-104, 0), QPointF(104, 0))
    p.setPen(Qt.NoPen)
    p.setBrush(C["board"])
    p.drawRoundedRect(QRectF(-9, -114, 18, 20), 4, 4)
    p.setBrush(QColor("#c9252b"))                           # the gloves
    for side in (-1, 1):
        p.drawRoundedRect(QRectF(side * 112 - 24, -34, 48, 62), 20, 20)
    p.restore()


def label():
    """The line every frame carries: what this is. In the middle: the page's full screen and export have the corners."""
    path = os.path.join(ROOT, "studio", "assets", "fonts", "Inter-SemiBold.ttf")
    fam = QFontDatabase.applicationFontFamilies(QFontDatabase.addApplicationFont(path))[0]
    img = QImage(PW, PH, QImage.Format_ARGB32_Premultiplied)
    img.fill(0)
    p = QPainter(img)
    p.scale(PW / W, PH / H)
    p.setRenderHint(QPainter.Antialiasing)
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
           "-c:v", "libx264", "-preset", "veryslow", "-tune", "animation", "-crf", CRF, "-profile:v", "high",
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
    world = World(truth)
    cam = Camera(truth.circuit, truth.s_start + (np.array([a.still]) if a.still is not None else at))
    img, tag = QImage(PW, PH, QImage.Format_RGB32), label()

    def frame(i):
        p = QPainter(img)
        p.scale(PW / W, PH / H)
        draw(p, world, cam, i, tag)
        p.end()
        return img
    if a.still is not None:
        frame(0).save(out)
        return
    with tempfile.TemporaryDirectory(prefix="web_demo_video_") as tmp:
        clip = os.path.join(tmp, "lap.mp4")
        encode(lambda i: frame(max(0, i - STILL)), STILL + len(at), clip)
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
