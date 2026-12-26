"""Long, real-sized and faulty recordings: what an hour on a card weighs, and what goes wrong with it.

    python make_long.py OUT CASE [CASE ...]     # OUT/<CASE>/GX0N9100.MP4, OUT/<CASE>/truth.json

The telemetry is studio/dev/synth_gopro.py's. The files are laid out as a camera writes them: each second's picture, sound and
telemetry one after another, MB_S of a hole between (sparse: no room on the disk), 64-bit sizes and offsets, the index last. 60
frames a second in the tables; the picture is one flat second over and over.
"""

import json
import os
import pickle
import struct
import subprocess
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
from studio.dev import synth_gopro as sg  # noqa: E402

FFMPEG = os.environ.get("PACER_FFMPEG") or "ffmpeg"
KNOWN = (46.0, -31.0)
STEP = 9_400_000  # bytes a payload second: 75 Mbit/s, 34 GB an hour
FMT = ">7i2H"
POOR = dict(gps_noise=3.0, gps_drift=(3.0, 60.0), line_wander_m=1.0)

# name: (laps, chapters, build arguments, what is done to the fixes, what is done to the files)
CASES = {
    "A": (68, 3, {}, None, {}),
    "B": (68, 3, POOR, None, {}),
    "Bu": (68, 3, {**POOR, "origin": sg.ORIGIN}, None, {}),  # the same at a track nobody knows
    "Au": (68, 3, {"origin": sg.ORIGIN}, None, {}),
    "C": (68, 3, {}, "gap", {}),
    "Cu": (68, 3, {"origin": sg.ORIGIN}, "gap", {}),
    "Cp": (68, 3, {}, "gap on the payloads", {}),  # the 5 s hole from one payload's edge to another's
    "D": (68, 3, {}, None, {2: "gone"}),
    "E": (68, 3, {}, None, {3: "cut"}),
    "Em": (68, 3, {}, None, {3: "moovfirst"}),  # the index first, the bytes ending at 60 %
    "Ez": (68, 3, {}, None, {3: "zeros"}),  # its room taken, 60 % of its bytes in, the index there
    "F": (68, 3, {}, None, {1: "cut"}),
    "G": (68, 3, {}, "lost", {}),
    "Gn": (68, 3, {}, "none", {}),  # no GPS rows at all in the last chapter
    "L": (68, 3, {}, None, {3: "gone"}),  # the last chapter was never copied
    "H": (6, 1, {}, None, {}),
}


def faulty(kind, media, rows, truth, first_of_last):
    """The fixes with the fault in them, and where it is (true seconds)."""
    if not kind:
        return media, rows, []
    cross = truth.times_at(100.0)  # the main straight, near the known line
    tau = (media - truth.gps_lag_s) / (1 + truth.media_ppm * 1e-6)
    if kind.startswith("gap"):
        a, b = cross[14] + 8.0, cross[34] + 20.0  # 30 s with no lock in timed lap 15, 5 s with no rows in lap 35
        if kind != "gap":
            b = round(b) * sg.PAYLOAD_S * (1 - truth.media_ppm * 1e-6) - truth.gps_lag_s
        spans = [(a, a + 30.0, "nolock"), (b, b + 5.0 * (1.001 if kind != "gap" else 1), "gone")]
    else:
        spans = [(first_of_last, 1e9, "nolock" if kind == "lost" else "gone")]
    out_m, out_r, hold = [], [], None
    for m, t, r in zip(media, tau, rows, strict=True):
        how = next((h for a, b, h in spans if a <= t < b), None)
        if how == "gone":
            continue
        if how == "nolock":  # the last place and speed held, no lock, a DOP of 99.99
            f, u = struct.unpack(FMT, hold), struct.unpack(FMT, r)
            r = struct.pack(FMT, *f[:5], *u[5:7], 9999, 0)
        else:
            hold = r
        out_m.append(m)
        out_r.append(r)
    return np.asarray(out_m), out_r, spans


def more(payload, k):
    """The other streams of a real payload (orientation of the picture, shutter, white balance...), some 2 KB."""
    rng = np.random.default_rng(k)

    def strm(key, typ, size, n):
        return sg._nest(b"STRM", sg._text(b"STNM", b"a stream Pacer does not read"), sg._klv(key, typ, size, n, rng.bytes(size * n)))

    body = payload[8:]
    return sg._nest(
        b"DEVC",
        body,
        strm(b"IORI", b"s", 8, 60),
        strm(b"SHUT", b"H", 2, 60),
        strm(b"WBAL", b"H", 2, 60),
        strm(b"WRGB", b"H", 6, 60),
        strm(b"ISOE", b"H", 2, 60),
        strm(b"HUES", b"B", 12, 30),
        strm(b"SCEN", b"H", 12, 20),
    )


def second():
    """One second of picture (60 frames, one key frame) and one of sound: their traks and their samples."""
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "s.mp4")
        subprocess.run(
            [
                FFMPEG,
                "-nostdin",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "color=c=0x1d2330:s=640x360:r=60000/1001",
                "-f",
                "lavfi",
                "-i",
                "sine=300:sample_rate=48000",
                "-frames:v",
                "60",
                "-t",
                "1.001",
                "-threads",
                "1",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-pix_fmt",
                "yuv420p",
                "-x264-params",
                "keyint=60:min-keyint=60:scenecut=0:bframes=0",
                "-c:a",
                "aac",
                "-b:a",
                "96k",
                "-video_track_timescale",
                "60000",
                p,
            ],
            check=True,
        )
        with open(p, "rb") as fh:
            b = fh.read()
    return b


def boxes(b, a, z):
    return {t: (p, s) for t, p, s in sg._children(b, a, z)}


def layout(b, trak, n, size_of, first):
    """A trak of `b` made `n` payload seconds long: (its box but for the chunk offsets as a function, one chunk's bytes)."""
    p, s = trak
    t = boxes(b, p + 8, p + s)
    m = boxes(b, t[b"mdia"][0] + 8, sum(t[b"mdia"]))
    i = boxes(b, m[b"minf"][0] + 8, sum(m[b"minf"]))
    st = boxes(b, i[b"stbl"][0] + 8, sum(i[b"stbl"]))
    raw = lambda d, k: b[d[k][0] : sum(d[k])]  # noqa: E731
    at = st[b"stsz"][0]
    one, cnt = struct.unpack(">II", b[at + 12 : at + 20])
    sizes = [one] * cnt if one else list(struct.unpack(f">{cnt}I", b[at + 20 : at + 20 + 4 * cnt]))
    at = st[b"stsc"][0]
    runs = [struct.unpack(">3I", b[at + 16 + 12 * k : at + 28 + 12 * k]) for k in range(struct.unpack(">I", b[at + 12 : at + 16])[0])]
    at = st[b"stco"][0]
    chunks = struct.unpack(
        f">{struct.unpack('>I', b[at + 12 : at + 16])[0]}I", b[at + 16 : at + 16 + 4 * struct.unpack(">I", b[at + 12 : at + 16])[0]]
    )
    data, k = [], 0
    for c, o in enumerate(chunks, 1):
        per = [r[1] for r in runs if r[0] <= c][-1]
        for z in sizes[k : k + per]:
            data.append(b[o : o + z])
            o += z
        k += per
    video = b"stss" in st or first
    keep = 60 if video else 47
    data = data[:keep]
    each, scale = (1001, 60000) if video else (1024, 48000)
    mdhd = bytearray(raw(m, b"mdhd"))
    struct.pack_into(">II", mdhd, 20, scale, n * keep * each)
    tkhd = bytearray(raw(t, b"tkhd"))
    struct.pack_into(">I", tkhd, 28, n * 1001)
    stss = sg._full(b"stss", 0, struct.pack(">I", n), np.arange(1, n * 60 + 1, 60, dtype=">u4").tobytes()) if video else b""

    def make(offsets):
        stbl = sg._box(
            b"stbl",
            raw(st, b"stsd"),
            sg._full(b"stts", 0, struct.pack(">3I", 1, n * keep, each)),
            stss,
            sg._full(b"stsc", 0, struct.pack(">4I", 1, 1, keep, 1)),
            sg._full(b"stsz", 0, struct.pack(">II", 0, n * keep), struct.pack(f">{keep}I", *map(len, data)) * n),
            sg._full(b"co64", 0, struct.pack(">I", n), struct.pack(f">{n}Q", *offsets)),
        )
        return sg._box(
            b"trak", bytes(tkhd), sg._box(b"mdia", bytes(mdhd), raw(m, b"hdlr"), sg._box(b"minf", *(raw(i, k) for k in i if k != b"stbl"), stbl))
        )

    return make, b"".join(data)


def write(path, payloads, how=None):
    b, n = second(), len(payloads)
    moov = boxes(b, 0, len(b))[b"moov"]
    traks = [(p, s) for t, p, s in sg._children(b, moov[0] + 8, sum(moov)) if t == b"trak"]
    (pic, pic_b), (snd, snd_b) = layout(b, traks[0], n, None, True), layout(b, traks[1], n, None, False)
    ftyp = sg._box(b"ftyp", b"mp41", struct.pack(">I", 0x20131018), b"mp41")
    # The telemetry trak and the movie header are _write_mp4's own.
    with tempfile.TemporaryDirectory() as tmp:
        c, out = os.path.join(tmp, "c.mp4"), os.path.join(tmp, "o.mp4")
        subprocess.run(
            [FFMPEG, "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=s=64x64:r=30000/1001", "-frames:v", "1", "-c:v", "libx264", c],
            check=True,
        )
        sg._write_mp4(out, payloads, c)
        with open(out, "rb") as fh:
            w = fh.read()
    top = boxes(w, 0, len(w))[b"moov"]
    kids = list(sg._children(w, top[0] + 8, sum(top)))
    mvhd = bytearray(next(w[p : p + s] for t, p, s in kids if t == b"mvhd"))
    struct.pack_into(">II", mvhd, 20, 1000, n * 1001)
    met = [w[p : p + s] for t, p, s in kids if t == b"trak"][-1]

    def index(base):
        o = [base + k * STEP for k in range(n)]
        g = [x + len(pic_b) + len(snd_b) for x in o]
        k = met.index(b"stco") - 4
        tail = met[k + struct.unpack(">I", met[k : k + 4])[0] :]
        assert not tail
        grow, m = 4 * n, bytearray(met[:k])
        for name in (b"mdia", b"minf", b"stbl"):
            j = m.index(name) - 4
            struct.pack_into(">I", m, j, struct.unpack(">I", m[j : j + 4])[0] + grow)
        struct.pack_into(">I", m, 0, struct.unpack(">I", m[:4])[0] + grow)
        trak = bytes(m) + sg._full(b"co64", 0, struct.pack(">I", n), struct.pack(f">{n}Q", *g))
        return sg._box(b"moov", bytes(mvhd), pic(o), snd([x + len(pic_b) for x in o]), trak), o, g

    size = 16 + n * STEP
    first = how == "moovfirst"
    base = len(ftyp) + (len(index(0)[0]) if first else 0) + 16
    idx, o, g = index(base)
    upto = {"cut": 0.6, "moovfirst": 0.6, "zeros": 0.6}.get(how, 1) * n
    with open(path, "xb") as fh:
        fh.write(ftyp + (idx if first else b"") + struct.pack(">I4sQ", 1, b"mdat", size))
        for k in range(n):
            if k >= upto:
                break
            fh.seek(o[k])
            fh.write(pic_b + snd_b + payloads[k])
        if how in ("cut", "moovfirst"):
            fh.truncate(base + int(upto * STEP))
        else:
            fh.seek(base - 16 + size)
            fh.write(b"" if first else idx)


def make(out, name):
    laps, chapters, kw, fault, files = CASES[name]
    kw = {"origin": KNOWN, **kw}
    rows, spans = sg._gps_rows, []

    def patched(truth, rng, noise, **k):
        media, r = rows(truth, rng, noise, **k)
        total = int(np.ceil(truth.t_end * (1 + truth.media_ppm * 1e-6) / sg.PAYLOAD_S))
        last = int(np.linspace(0, total, chapters + 1).round()[-2]) * sg.PAYLOAD_S
        media, r, s = faulty(fault, media, r, truth, last)
        spans.extend(s)
        return media, r

    sg._gps_rows = patched
    try:
        truth, per = sg.build(laps=laps, chapters=chapters, **kw)
    finally:
        sg._gps_rows = rows
    d = os.path.join(out, name)
    os.makedirs(d)
    paths = []
    for c, payloads in enumerate(per, 1):
        how = files.get(c)
        if how == "gone":
            continue
        p = os.path.join(d, f"GX{c:02d}9100.MP4")
        write(p, [more(x, k) for k, x in enumerate(payloads)], how)
        paths.append(p)
    with open(os.path.join(d, "truth.pkl"), "wb") as fh:
        pickle.dump(truth, fh)
    with open(os.path.join(d, "case.json"), "w") as fh:
        json.dump({"paths": paths, "spans": spans, "chapter_payloads": truth.chapter_payloads, "t_end": truth.t_end, "laps": laps}, fh)
    print(
        name,
        f"{truth.t_end / 60:.1f} min",
        [round(os.path.getsize(p) / 1e9, 2) for p in paths],
        "GB;",
        sum(os.stat(p).st_blocks for p in paths) * 512 // 10**6,
        "MB on disk",
        spans,
        flush=True,
    )


for case in sys.argv[2:]:
    make(sys.argv[1], case)
