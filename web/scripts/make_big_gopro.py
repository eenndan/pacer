"""WEB-24's 4 GB chapter: studio/dev/synth_gopro.py's real GPMF (GPS9, ACCL/GYRO at 200 Hz,
GRAV/CORI at 60 Hz — so the lag path runs) in a GoPro-shaped container past the 32-bit limit.

synth_gopro itself cannot write past 4 GB (its boxes are 32-bit) and puts the whole picture first,
every GPMF payload at the end. A real chapter interleaves one GPMF payload per second among the
video chunks and puts `moov` at the tail; this writes that shape around synth_gopro's payload bytes
(`build()`, untouched) — ported from the Phase-1 spike `web/spikes/slice-demux/make_big.py`:

    ftyp | mdat (64-bit largesize) [ video chunk (1 s, FPS frames) | GPMF payload ] * n | moov

moov holds a `vide` trak (per-frame stsz, co64, FPS samples per chunk) and the GoPro `meta`/`gpmd`
trak (one sample per chunk, co64). The video chunks are HOLES: the file is sparse (seek past them,
never write them), so a 4.2 GB chapter costs a few MB of disk and is written in well under a second
— the demux reads only moov and the GPMF samples, and the page's player is never pointed at this
file's picture by the budget run (the 2-chapter recording with real video measures playback).

    python web/scripts/make_big_gopro.py OUT_DIR [--bytes 4.2e9] [--laps 32]

Needs only numpy (synth_gopro's one dependency). OUT_DIR must be new or empty: use a `mktemp -d`.
"""

import argparse
import json
import os
import struct
import sys
import time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)

from studio.dev import synth_gopro as sg  # noqa: E402  (numpy + stdlib only)

FPS = 60  # a HERO13's 59.94: FPS frames per 1001-tick payload


def _stbl(stsd, n_samples, sample_delta, per_chunk, sizes, offsets):
    return sg._box(b"stbl", stsd,
                   sg._full(b"stts", 0, struct.pack(">III", 1, n_samples, sample_delta)),
                   sg._full(b"stsc", 0, struct.pack(">IIII", 1, 1, per_chunk, 1)),
                   sg._full(b"stsz", 0, struct.pack(">II", 0, n_samples),
                            np.asarray(sizes, ">u4").tobytes()),
                   sg._full(b"co64", 0, struct.pack(">I", len(offsets)),
                            np.asarray(offsets, ">u8").tobytes()))


def write_chapter(path, payloads, video_per_s):
    n = len(payloads)
    frame = video_per_s // FPS
    chunk = frame * FPS
    ftyp = sg._box(b"ftyp", b"mp41", struct.pack(">I", 0x20131018), b"mp41")
    v_off, m_off = [], []
    with open(path, "xb") as f:
        f.write(ftyp)
        mdat_at = f.tell()
        f.write(struct.pack(">I4sQ", 1, b"mdat", 0))  # largesize patched below
        pos = f.tell()
        for p in payloads:
            v_off.append(pos)
            pos += chunk  # the video chunk: a hole, never written
            m_off.append(pos)
            f.seek(pos)
            f.write(p)
            pos += len(p)
        end = pos
        f.seek(mdat_at + 8)
        f.write(struct.pack(">Q", end - mdat_at))
        f.seek(end)
        stamp = int((sg.START_UTC - sg.dt.datetime(1904, 1, 1, tzinfo=sg.dt.UTC)).total_seconds())
        movie_ts, dur = 1000, n * 1001
        matrix = struct.pack(">9I", 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)

        def tkhd(tid):
            return sg._full(b"tkhd", 0x0F, struct.pack(">IIIII", stamp, stamp, tid, 0, dur), b"\0" * 8,
                            struct.pack(">hhhh", 0, 0, 0, 0), matrix, struct.pack(">II", 0, 0))

        dinf = sg._box(b"dinf", sg._full(b"dref", 0, struct.pack(">I", 1), sg._full(b"url ", 1)))
        avc1 = sg._box(b"avc1", b"\0" * 6, struct.pack(">H", 1), b"\0" * 16,
                       struct.pack(">HH", 1920, 1080), b"\0" * 50)
        trak_v = sg._box(b"trak", tkhd(1), sg._box(
            b"mdia", sg._full(b"mdhd", 0, struct.pack(">IIIIHH", stamp, stamp, FPS * 1000, n * FPS * 1001, 0x55C4, 0)),
            sg._full(b"hdlr", 0, b"\0" * 4, b"vide", b"\0" * 12, b"GoPro AVC  \0"),
            sg._box(b"minf", sg._full(b"vmhd", 1, b"\0" * 8), dinf,
                    _stbl(sg._full(b"stsd", 0, struct.pack(">I", 1), avc1), n * FPS, 1001, FPS,
                          np.full(n * FPS, frame, np.int64), v_off))))
        gmhd = sg._box(b"gmhd", sg._full(b"gmin", 0, struct.pack(">HHHHhH", 0x40, 0x8000, 0x8000, 0x8000, 0, 0)),
                       sg._box(b"gpmd", b"\0" * 4))
        trak_m = sg._box(b"trak", tkhd(2), sg._box(
            b"mdia", sg._full(b"mdhd", 0, struct.pack(">IIIIHH", stamp, stamp, 1000, dur, 0x55C4, 0)),
            sg._full(b"hdlr", 0, b"mhlr", b"meta", b"\0" * 12, b"\x0bGoPro MET  "),
            sg._box(b"minf", gmhd, dinf,
                    _stbl(sg._full(b"stsd", 0, struct.pack(">I", 1),
                                   sg._box(b"gpmd", b"\0" * 6, struct.pack(">H", 1), b"\0" * 4)),
                          n, 1001, 1, list(map(len, payloads)), m_off))))
        mvhd = sg._full(b"mvhd", 0, struct.pack(">IIII", stamp, stamp, movie_ts, dur),
                        struct.pack(">IH", 0x10000, 0x100), b"\0" * 10, matrix, b"\0" * 24,
                        struct.pack(">I", 3))
        moov = sg._box(b"moov", mvhd, trak_v, trak_m)
        f.write(moov)
    return dict(bytes=end + len(moov), payloads=n, minutes=round(n * sg.PAYLOAD_S / 60, 1),
                moov_bytes=len(moov), gpmf_bytes=int(sum(map(len, payloads))))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--bytes", type=float, default=4.2e9, help="the chapter's apparent size")
    ap.add_argument("--laps", type=int, default=32)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if os.listdir(a.out):
        sys.exit(f"{a.out} is not empty")
    t0 = time.perf_counter()
    truth, (payloads,) = sg.build(laps=a.laps, chapters=1)
    t1 = time.perf_counter()
    gpmf = sum(map(len, payloads))
    video_per_s = int((a.bytes - gpmf) / len(payloads)) // FPS * FPS
    path = os.path.join(a.out, "GX010001.MP4")
    meta = write_chapter(path, payloads, video_per_s)
    t2 = time.perf_counter()
    st = os.stat(path)
    meta.update(path=path, disk_bytes=st.st_blocks * 512, build_s=round(t1 - t0, 2),
                write_s=round(t2 - t1, 2), laps=a.laps)
    print(json.dumps(meta))


if __name__ == "__main__":
    main()
