"""Spike (b): write a GoPro-shaped chapter of ~4 GB around studio/dev/synth_gopro.py's real GPMF.

The synthetic generator's own files put the whole picture first and every GPMF payload together
at the end of `mdat`, and are tens of MB. A real chapter is ~4 GB with one GPMF payload per second
INTERLEAVED among the video chunks and `moov` at the tail. This keeps synth_gopro's payload bytes
(`build()`, untouched) and writes the container around them:

    ftyp | mdat (64-bit largesize) [ video chunk (1 s, FPS frames) | GPMF payload ] * n | moov

moov holds a `vide` trak (per-frame stsz, co64, stsc FPS samples/chunk) and the GoPro `meta`/`gpmd`
trak (one sample per chunk, co64), as gpmf-parser and our demuxer expect. The video bytes are a
repeating random buffer: nothing reads them; they only push the GPMF samples gigabytes apart.

Writes use F_NOCACHE so the file's pages are not left in the unified buffer cache; `--evict`
re-evicts a file's moov + GPMF pages (msync MS_INVALIDATE) and `--resident` reports, via mincore,
how many of those pages are cached — the only "cold cache" available without sudo/purge.

    python make_big.py --out DIR [--chapters 1] [--bytes 4e9] [--laps 10]
    python make_big.py --evict FILE...      python make_big.py --resident FILE...
"""
import argparse
import ctypes
import fcntl
import json
import math
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", ".."))
from studio.dev import synth_gopro as sg  # noqa: E402

FPS = 60                                   # a HERO13's 59.94: FPS frames per 1001-tick payload
F_NOCACHE = 48
libc = ctypes.CDLL(None, use_errno=True)
libc.mmap.restype = ctypes.c_void_p
libc.mmap.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                      ctypes.c_longlong]
libc.munmap.argtypes = [ctypes.c_void_p, ctypes.c_size_t]
libc.mincore.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_char_p]
libc.msync.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int]
PAGE = 16384


def _stbl(stsd, n_samples, sample_delta, per_chunk, sizes, offsets):
    return sg._box(b"stbl", stsd,
                   sg._full(b"stts", 0, struct.pack(">III", 1, n_samples, sample_delta)),
                   sg._full(b"stsc", 0, struct.pack(">IIII", 1, 1, per_chunk, 1)),
                   sg._full(b"stsz", 0, struct.pack(">II", 0, n_samples),
                            np.asarray(sizes, ">u4").tobytes()),
                   sg._full(b"co64", 0, struct.pack(">I", len(offsets)),
                            np.asarray(offsets, ">u8").tobytes()))


def write_chapter(path, payloads, video_per_s, rng):
    n = len(payloads)
    frame = video_per_s // FPS
    frame_sizes = np.full(n * FPS, frame, np.int64)
    buf = rng.integers(0, 256, 16 << 20, dtype=np.uint8).tobytes()
    ftyp = sg._box(b"ftyp", b"mp41", struct.pack(">I", 0x20131018), b"mp41")
    v_off, m_off = [], []
    with open(path, "xb") as f:
        fcntl.fcntl(f.fileno(), F_NOCACHE, 1)
        f.write(ftyp)
        mdat_at = f.tell()
        f.write(struct.pack(">I4sQ", 1, b"mdat", 0))           # largesize patched below
        pos, k = f.tell(), 0
        for p in payloads:
            v_off.append(pos)
            left = frame * FPS
            while left:
                take = min(left, len(buf) - k)
                f.write(buf[k:k + take])
                k = (k + take) % len(buf)
                left -= take
            pos += frame * FPS
            m_off.append(pos)
            f.write(p)
            pos += len(p)
        end = f.tell()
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
                          frame_sizes, v_off))))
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
    return dict(path=path, bytes=end + len(moov), payloads=n, moov_bytes=len(moov),
                gpmf_bytes=int(sum(map(len, payloads))), moov_at=end,
                ranges=[[o, len(p)] for o, p in zip(m_off, payloads)])


def _pages(path, fn):
    """Call fn(addr, length) on every 16 KB-aligned span covering the moov + GPMF samples."""
    meta = json.load(open(path + ".json"))
    spans = [(o, s) for o, s in meta["ranges"]] + [(meta["moov_at"], meta["moov_bytes"])]
    fd = os.open(path, os.O_RDONLY)
    size = os.fstat(fd).st_size
    addr = libc.mmap(None, size, 1, 1, fd, 0)               # PROT_READ, MAP_SHARED
    out = []
    try:
        for o, s in spans:
            a = o // PAGE * PAGE
            ln = (o + s + PAGE - 1) // PAGE * PAGE - a
            out.append(fn(addr + a, ln))
    finally:
        libc.munmap(addr, size)
        os.close(fd)
    return out


def resident(path):
    def f(addr, ln):
        vec = ctypes.create_string_buffer(ln // PAGE)
        libc.mincore(addr, ln, vec)
        return sum(b & 1 for b in vec.raw), ln // PAGE
    r = _pages(path, f)
    return sum(a for a, _ in r), sum(b for _, b in r)


def evict(path):
    _pages(path, lambda addr, ln: libc.msync(addr, ln, 0x2))   # MS_INVALIDATE


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--chapters", type=int, default=1)
    ap.add_argument("--bytes", type=float, default=4e9, help="TOTAL bytes over all chapters")
    ap.add_argument("--laps", type=int, default=10)
    ap.add_argument("--evict", nargs="*")
    ap.add_argument("--resident", nargs="*")
    a = ap.parse_args()
    if a.evict:
        for p in a.evict:
            evict(p)
            print(p, "resident after evict:", resident(p))
        return
    if a.resident:
        for p in a.resident:
            print(p, "resident pages:", resident(p))
        return
    truth, chapters = sg.build(laps=a.laps, chapters=a.chapters)
    total = sum(map(len, chapters))
    video_per_s = int(a.bytes / total) // FPS * FPS
    rng = np.random.default_rng(1)
    os.makedirs(a.out, exist_ok=True)
    for i, payloads in enumerate(chapters, 1):
        path = os.path.join(a.out, f"GX{i:02d}9001.MP4")
        meta = write_chapter(path, payloads, video_per_s, rng)
        with open(path + ".json", "x") as f:
            json.dump(meta, f)
        print(json.dumps({k: v for k, v in meta.items() if k != "ranges"}))
    line = truth.line_at(0.0)
    cr = truth.crossings(line).tolist()
    with open(os.path.join(a.out, "truth.json"), "x") as f:
        json.dump(dict(t_end=truth.t_end, crossings_s=cr, gps_lag_s=truth.gps_lag_s,
                       chapter_payloads=truth.chapter_payloads), f)
    print("crossings (s, truth clock):", [round(c, 1) for c in cr[:4]], "... video MB/s:",
          video_per_s / 1e6)


if __name__ == "__main__":
    main()
