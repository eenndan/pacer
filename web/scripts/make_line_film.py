"""A made-up recording whose picture has the track's sides in it (SRV-48): studio/dev/synth_gopro.py's telemetry, and posts, boards and marks along the whole lap,
seen by a camera on a head that turns and nods. So its laps can be timed from the film, and the truth is known: scripts/film-laps.mjs. With --dull there is
nothing beside the track to go by; with --bumps the camera's sensor feels the road, the same on every lap but for a share of its own (SRV-90).

    <pixi python> web/scripts/make_line_film.py OUT_DIR [--laps N] [--chapters N] [--drift M] [--habit C] [--dull] [--log] [--bumps]

OUT_DIR must be new or empty. Beside the files it writes truth.json: metres driven at each second of the film.
"""

import argparse
import json
import math
import os
import shutil
import subprocess
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)

from studio.dev import synth_gopro as sg  # noqa: E402

LOG_FROM = 6.0
W, H, FOCUS, SKY, EYE = 480, 270, 248, 56, 1.1      # pixels, pixels, m above the road


def things(length, dull):
    """(along, across, width, from, to: metres up; long: metres along, of a mark on the road; grey), the furthest along first."""
    r, out = np.random.default_rng(48), []
    if dull:
        return out
    for side in (-1, 1):
        for z in np.cumsum(r.uniform(1.5, 4, int(length / 2.75))):
            out.append((z, side * r.uniform(5, 7), r.uniform(0.4, 1.8), 0, r.uniform(0.5, 1.2), 0, r.uniform(20, 230)))
    for z in np.cumsum(r.uniform(9, 22, int(length / 15.5))):
        out.append((z, r.uniform(-14, 14), r.uniform(0.3, 3), r.uniform(0, 3), r.uniform(3.5, 7), 0, r.uniform(10, 240)))
    for z in np.cumsum(r.uniform(4, 9, int(length / 6.5))):
        out.append((z, r.uniform(-4, 3), r.uniform(0.5, 3), 0, 0, r.uniform(0.3, 1.5), r.uniform(150, 250)))
    return sorted((t for t in out if t[0] < length), reverse=True)


def picture_of(dull):
    def picture(path, truth, first_payload, n_payloads, ffmpeg):
        length, n = truth.circuit.length, n_payloads * sg.FRAMES_PER_PAYLOAD
        all_ = np.array(things(length, dull) or np.zeros((0, 7)))
        t = first_payload * sg.PAYLOAD_S + np.arange(n) * sg.PAYLOAD_S / sg.FRAMES_PER_PAYLOAD
        at = np.interp(t / (1 + truth.media_ppm * 1e-6), truth.t_nodes, truth.d_nodes) + truth.s_start
        noise = np.random.default_rng(1).integers(-5, 6, (H + 40, W + 40), np.int16)
        to = subprocess.Popen([ffmpeg, "-nostdin", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", "30000/1001", "-i", "-",
                               "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-x264-params", "keyint=30:min-keyint=30:scenecut=0:bframes=0",
                               "-video_track_timescale", "30000", "-an", "-n", os.path.abspath(path)], stdin=subprocess.PIPE)
        for k in range(n):
            lap = int(at[k] // length)
            yaw = 20 * math.sin(1.7 * t[k] + 2 * lap) + 8 * math.sin(4.1 * t[k])
            sky = SKY + 6 * math.sin(2.9 * t[k] + lap)
            x = 0.3 * math.sin(3 * lap)
            f = np.full((H, W), 95, np.int16)
            f[:max(0, round(sky))] = 190

            def box(x0, x1, y0, y1, grey, f=f):
                f[max(0, round(y0)):max(0, round(y1)), max(0, round(x0)):max(0, round(x1))] = grey

            if len(all_):
                ahead = (all_[:, 0] - at[k]) % length
                near = np.flatnonzero((ahead > 1) & (ahead < 90))
                for i in near[np.argsort(-ahead[near])]:
                    _, across, wide, low, high, long, grey = all_[i]
                    by = FOCUS / ahead[i]
                    left = W / 2 + yaw + (across - x) * by
                    if long:
                        box(left, left + wide * by, sky + EYE * FOCUS / (ahead[i] + long), sky + EYE * by, grey)
                    else:
                        box(left, left + wide * by, sky + (EYE - high) * by, sky + (EYE - low) * by, grey)
            box(168, 312, 80, H, 30)      # the kart, the same in every picture
            box(200, 280, 84, 96, 220)
            a, b = int(k * 7 % 40), int(k * 13 % 40)
            to.stdin.write(np.clip(f + noise[a:a + H, b:b + W], 0, 255).astype(np.uint8).tobytes())
        to.stdin.close()
        if to.wait():
            raise RuntimeError("ffmpeg failed")
    return picture


def bumps(imu, seed=90):
    """`imu` (sg._imu) with a road under the kart: its jolts, and how it tips the kart about the axis across it."""
    r = np.random.default_rng(seed)

    def felt(truth, media, start):
        f, w, up, q = imu(truth, media, start)
        s, v, _ = sg._kinematics(truth, media / (1.0 + truth.media_ppm * 1e-6))
        length = truth.circuit.length
        lap = np.floor(s / length).astype(int)
        for out, axis, high, waves in ((f, 2, 1.5, road[0]), (w, 1, 0.15, road[1])):
            all_ = sum(np.sin(2 * np.pi * n * s / length + p) for n, p in waves[0])
            own = sum(np.sin(2 * np.pi * n * s / length + p * (1 + 7 * lap)) for n, p in waves[1])
            out += np.outer(high * (0.8 * all_ + 0.6 * own) / math.sqrt(len(waves[0]) / 2) * v / 15, sg.MOUNT[:, axis])
        return f, w, up, q

    # Waves of 1.3 to 6 m, whole ones to a lap of about a kilometre.
    road = [[[(int(n), p) for n, p in zip(r.integers(160, 750, 60), r.uniform(0, 7, 60), strict=True)] for _ in range(2)] for _ in range(2)]
    return felt


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--laps", type=int, default=9)
    ap.add_argument("--chapters", type=int, default=2)
    ap.add_argument("--drift", type=float, default=0, help="metres that GPS wanders, over half a minute")
    ap.add_argument("--habit", type=int, default=0, help="a corner that is lost on every lap but the second and each third after it")
    ap.add_argument("--log", action="store_true", help="log.vbo beside it, of another logger that was switched on LOG_FROM seconds into the film")
    ap.add_argument("--dull", action="store_true")
    ap.add_argument("--bumps", action="store_true")
    a = ap.parse_args()
    ffmpeg = shutil.which("ffmpeg", path=os.path.join(sys.prefix, "bin")) or shutil.which("ffmpeg")
    if a.bumps:
        sg._imu = bumps(sg._imu)
    rec = sg.generate(a.out, laps=a.laps, chapters=a.chapters, ffmpeg=ffmpeg, video=picture_of(a.dull), gps_drift=(a.drift, 30.0) if a.drift else None,
                      line_wander_m=0.7 if a.drift else 0.0,
                      habit=sg.Habit(a.habit, grip=0.8, brake=0.85, clean_laps=tuple(range(2, a.laps + 1, 3))) if a.habit else None)
    t = np.arange(0, rec.truth.t_end, 0.05)
    with open(os.path.join(a.out, "truth.json"), "w") as f:
        json.dump({"length": rec.truth.circuit.length, "step": 0.05, "ppm": rec.truth.media_ppm,
                   "along": np.round(np.interp(t, rec.truth.t_nodes, rec.truth.d_nodes), 3).tolist()}, f)
    if a.log:
        tr, c, r = rec.truth, rec.truth.circuit, np.random.default_rng(56)
        t = np.arange(LOG_FROM, tr.t_end - 1, 0.1)
        m = np.interp(t, tr.t_nodes, tr.d_nodes) + tr.s_start
        x, y = np.interp(m % c.length, c.s, c.x), np.interp(m % c.length, c.s, c.y)
        for v in (x, y):      # GPS that wanders by some metres within half a minute
            knots = np.arange(0, tr.t_end + 15, 15)
            v += np.interp(t, knots, r.normal(0, 1.5, len(knots))) + r.normal(0, 0.05, len(t))
        lat, lon = sg.to_latlon(x, y, tr.origin)
        v = np.interp(t, tr.t_nodes, tr.v_nodes) * 3.6
        with open(os.path.join(a.out, "log.vbo"), "w", newline="") as f:
            f.write("\r\n".join(["File created on 24/12/2026 at 10:00:00", "", "[header]", "satellites", "time", "latitude", "longitude", "velocity kmh", "height", "",
                                 "[comments]", "Synthetic", "", "[column names]", "sats time lat long velocity height", "", "[data]",
                                 *(f"012 {10 + int(k // 3600):02d}{int(k // 60) % 60:02d}{k % 60:06.3f} {60 * la:+012.6f} {-60 * lo:+012.6f} {w:07.3f} +00010.00"
                                   for k, la, lo, w in zip(np.round(t - LOG_FROM, 3), lat, lon, v, strict=True)), ""]))
    print(*rec.paths, sep="\n")


if __name__ == "__main__":
    main()
