"""WEB-151: what a camera's card can hold, as small synthetic files for web/scripts/edge-cases.mjs.

    python make_odd_gopro.py OUT      # OUT: a new directory; prints {name: [paths]} as JSON

Every GoPro file is studio/dev/synth_gopro.py's (a fictional circuit in the open Atlantic), written
with another stream, name, picture or layout; the rest are an ffmpeg test picture and plain bytes.
One telemetry build and one encode per length serve them all: the file past 4 GB is a sparse one.
"""
import json
import os
import struct
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
from studio.dev import synth_gopro as sg  # noqa: E402

FFMPEG = os.environ.get("PACER_FFMPEG") or "ffmpeg"
FMT = ">7i2H"                                       # a GPS9 row: lat lon alt 2D 3D days ms DOP fix


def telemetry(laps=3, chapters=1):
    return sg.build(laps=laps, chapters=chapters)[1]


def _klvs(b):
    p = 0
    while p + 8 <= len(b):
        n = b[p + 5] * struct.unpack(">H", b[p + 6:p + 8])[0]
        yield b[p:p + 4], b[p:p + 8 + ((n + 3) & ~3)], b[p + 8:p + 8 + n]
        p += 8 + ((n + 3) & ~3)


def streams(payload, gps):
    """The payload with its GPS9 stream replaced by gps(rows): None takes it out."""
    (_, _, devc), = _klvs(payload)
    out = []
    for key, raw, body in _klvs(devc):
        last = list(_klvs(body))[-1] if key == b"STRM" else (b"", b"", b"")
        out.append(gps([last[2][i:i + 32] for i in range(0, len(last[2]), 32)]) or b"" if last[0] == b"GPS9" else raw)
    return sg._nest(b"DEVC", *out)


def gps5(rows):
    """A HERO5 to HERO10's stream: five numbers a fix, one clock and one fix state for them all."""
    f = struct.unpack(FMT, rows[0])
    day = sg.dt.datetime(2000, 1, 1, tzinfo=sg.dt.UTC) + sg.dt.timedelta(days=f[5], milliseconds=f[6])
    stamp = day.strftime("%y%m%d%H%M%S.%f")[:16].encode()
    return sg._nest(b"STRM", sg._klv(b"GPSF", b"L", 4, 1, struct.pack(">I", f[8])), sg._klv(b"GPSU", b"U", 16, 1, stamp),
                    sg._klv(b"GPSP", b"S", 2, 1, struct.pack(">H", f[7])),
                    sg._klv(b"SCAL", b"l", 4, 5, struct.pack(">5i", 10**7, 10**7, 1000, 1000, 100)),
                    sg._klv(b"GPS5", b"l", 20, len(rows), b"".join(r[:20] for r in rows)))


def edited(payloads, edit):
    """One chapter with each fix put through edit(k, n, row, every row)."""
    got = []
    for p in payloads:
        streams(p, lambda rows: got.extend(list(struct.unpack(FMT, r)) for r in rows))
    at = iter(range(len(got)))

    def gps(rows):
        new = [struct.pack(FMT, *edit(k, len(got), list(got[k]), got)) for k in (next(at) for _ in rows)]
        return sg._nest(b"STRM", sg._text(b"TYPE", b"lllllllSS"), sg._klv(b"SCAL", b"l", 4, 9, struct.pack(">9i", *sg.GPS9_SCAL)),
                        sg._klv(b"GPS9", b"?", 32, len(new), b"".join(new)))
    return [streams(p, gps) for p in payloads]


def moved(moov, by):
    """The index with every chunk `by` bytes further on, its offsets in 64 bits as a file past 4 GB has them."""
    out = b""
    for typ, pos, size in sg._children(moov, 0, len(moov)):
        body = moov[pos + 8:pos + size]
        if typ in (b"moov", b"trak", b"mdia", b"minf", b"stbl"):
            out += sg._box(typ, moved(body, by))
        elif typ == b"stco":
            n, = struct.unpack(">I", body[4:8])
            out += sg._box(b"co64", body[:8], *(struct.pack(">Q", o + by) for o in struct.unpack(f">{n}I", body[8:8 + 4 * n])))
        else:
            out += moov[pos:pos + size]
    return out


def main(out):
    os.makedirs(out)
    tmp = os.path.join(out, "tmp")
    os.makedirs(tmp)
    made = {}
    clips = {}

    def clip(n, fps, size="160x90", codec=("-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"), extra=(), ext="mp4"):
        key = (n, fps, size, codec, extra, ext)
        if key not in clips:
            p = clips[key] = os.path.join(tmp, f"{len(clips)}.{ext}")
            sound = [x for x in extra if x == "-c:a"]
            subprocess.run([FFMPEG, "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c=0x1d2330:s={size}:r={fps * 1000}/1001", "-threads", "1",
                            *(["-f", "lavfi", "-i", "sine=1000:sample_rate=48000", "-shortest"] if sound else []), "-frames:v", str(n), *codec,
                            *(() if ext == "mov" else ("-video_track_timescale", str(fps * 1000))), *extra, p], check=True)
        return clips[key]

    def gopro(name, files, chapters, fps=30, **picture):
        d = os.path.join(out, name)
        os.makedirs(d, exist_ok=True)
        for f, payloads in zip(files, chapters, strict=True):
            sg._write_mp4(os.path.join(d, f), payloads, clip(len(payloads) * fps, fps, **picture))
            made.setdefault(name, []).append(os.path.join(d, f))

    def plain(name, f, data):
        d = os.path.join(out, name)
        os.makedirs(d, exist_ok=True)
        p = os.path.join(d, f)
        with open(p, "xb") as fh:
            fh.write(data)
        made.setdefault(name, []).append(p)
        return p

    def of(name, k=0):
        with open(made[name][k], "rb") as fh:
            return fh.read()

    whole = telemetry(4, 3)
    one = telemetry()[0]
    gopro("hero13", ["GX010070.MP4", "GX020070.MP4", "GX030070.MP4"], whole)
    five = [[streams(p, gps5) for p in c] for c in whole]
    gopro("hero5", ["GOPR0042.MP4", "GP010042.MP4", "GP020042.MP4"], five)
    gopro("hero7", ["GH010043.MP4", "GH020043.MP4", "GH030043.MP4"], five)
    gopro("other", ["GX010071.MP4"], [one])
    gopro("renamed", ["Sunday race (1).mp4"], [one])
    gopro("twelve", [f"GX{k:02d}0072.MP4" for k in range(1, 13)], telemetry(4, 12))

    # the receiver
    def nolock(k, n, r, got):
        return [0, 0, 0, 0, 0, r[5], r[6], 9999, 0]

    def late(k, n, r, got):                           # nothing for the first lap and a half
        return nolock(k, n, r, got) if k < n * .4 else r

    def jump(k, n, r, got):                           # 3 s of fixes 50 km away
        return [r[0] + 4500000, *r[1:]] if n // 2 <= k < n // 2 + 30 else r

    def stand(k, n, r, got):                          # stopped for 40 s part-way round
        a = n // 2
        return [*got[a][:3], 0, 0, *r[5:]] if a <= k < a + 400 else r
    for name, edit in (("nolock", nolock), ("late", late), ("jump", jump), ("standstill", stand)):
        gopro(name, ["GX010080.MP4"], [edited(one, edit)])
    gopro("gpsoff", ["GX010081.MP4"], [[streams(p, lambda r: None) for p in one]])

    # the picture
    for name, kw in (("fps24", {"fps": 24}), ("tall240", {"fps": 240, "size": "90x160", "extra": ("-c:a", "aac")})):
        gopro(name, ["GX010082.MP4"], [one], **kw)
    b = of("other")
    plain("unplayable", "GX010083.MP4", b.replace(b"avc1", b"ap4h"))
    lapse = clip(300, 30)
    with open(lapse, "rb") as fh:
        video = fh.read()
    plain("timelapse", "GX010084.MP4", video)

    # the copy
    plain("cut", "GX010085.MP4", b[:len(b) * 6 // 10])
    plain("cutmoov", "GX010085.MP4", b[:-100])
    plain("empty", "GX010086.MP4", b"")
    plain("copying", "GX010087.MP4", b[:len(b) // 2] + b"\0" * (len(b) - len(b) // 2))    # its room taken, half its bytes in
    plain("junk", "GX010088.MP4", b'{"laps": []}' * 40)
    plain("noise", "GX010089.MP4", b[:b.rindex(b"moov") + 4] + bytes((k * 7919 >> 3) & 255 for k in range(len(b) - b.rindex(b"moov") - 4)))
    # past 4 GB: a hole (no room on the disk) before the picture and the telemetry, 64-bit sizes, the index last
    m, x, hole = b.index(b"mdat") - 4, b.rindex(b"moov") - 4, 4_600_000_000
    made["big"] = [plain("big", "GX010090.MP4", b[:m] + struct.pack(">I4sQ", 1, b"mdat", x - m + 8 + hole))]
    with open(made["big"][0], "r+b") as fh:
        fh.seek(m + 16 + hole)
        fh.write(b[m + 8:x] + moved(b[x:], hole + 8))

    # other cameras, other files
    plain("phone", "VID_20261219.mp4", video)
    with open(clip(300, 30, ext="mov", codec=("-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"), extra=("-c:a", "pcm_s16le")), "rb") as fh:
        plain("pcm", "C0001.MP4", fh.read())
    plain("mov", "IMG_0001.MOV", video)
    plain("lrv", "GL010070.LRV", of("hero13"))
    plain("thm", "GX010070.THM", b"\xff\xd8\xff\xe0" + b"\0" * 400)
    plain("photo", "GOPR0001.JPG", b"\xff\xd8\xff\xe0" + b"\0" * 400)
    plain("apple", "._GX010070.MP4", b"\0\5\x16\7" + b"\0" * 4092)
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    print(json.dumps(made))


main(sys.argv[1])
