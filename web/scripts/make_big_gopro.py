"""A GoPro recording of the size a real one has (SRV-96): several GB, with what the synthetic one of
studio/dev/synth_gopro.py says, second by second between the pictures of a film that plays.

    python3 web/scripts/make_big_gopro.py <new folder> [--laps 30] [--chapters 3] [--gb 4]

The film is one second of 1080p, over and over: of a chapter only its length and its layout are of use, not what
it shows. Every packet of telemetry lies between two seconds of film, as a camera writes them, so a reader has to go through
the whole file for it. `--gb` is a chapter's size: a camera begins a new file at 4 GB. Needs PACER_FFMPEG and as much disk."""
import argparse
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from studio.dev import synth_gopro as sg  # noqa: E402

FRAMES = 30


def second(ffmpeg: str, size: int) -> tuple[bytes, list[int], bytes]:
    """One second of film of about `size` bytes: its samples, their lengths, and its `stsd`."""
    with tempfile.TemporaryDirectory() as tmp:
        out, bits = os.path.join(tmp, "s.mp4"), size * 8
        subprocess.run([ffmpeg, "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30000/1001,noise=alls=60:allf=t",
                        "-frames:v", str(FRAMES), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", str(FRAMES),
                        "-bf", "0", "-b:v", str(bits), "-maxrate", str(bits), "-bufsize", str(bits // 4), "-video_track_timescale", "30000", out],
                       check=True)
        buf = Path(out).read_bytes()

    def down(where: tuple[int, int], *path: bytes) -> tuple[int, int]:
        for t in path:
            where = {k: (a + 8, a + size) for k, a, size in sg._children(buf, *where)}[t]
        return where
    stbl = down((0, len(buf)), b"moov", b"trak", b"mdia", b"minf", b"stbl")
    a, b = down(stbl, b"stsz")
    n = struct.unpack(">I", buf[a + 8:a + 12])[0]
    sizes = list(struct.unpack(f">{n}I", buf[a + 12:a + 12 + 4 * n]))
    a, b = down(stbl, b"stco")
    chunks = struct.unpack(f">{(b - a - 8) // 4}I", buf[a + 8:b])
    a, b = down(stbl, b"stsd")
    assert n == FRAMES
    return buf[chunks[0]:chunks[0] + sum(sizes)], sizes, buf[a - 8:b]


def trak(tid: int, handler: bytes, scale: int, delta: int, stsd: bytes, sizes: bytes, per: int, offsets: list[int], movie: int, wh=(0, 0), key=0) -> bytes:
    n, seconds = len(sizes) // 4, len(offsets)
    matrix = struct.pack(">9I", 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
    head = sg._box(b"vmhd", struct.pack(">IQ", 1, 0)) if handler == b"vide" else sg._box(b"gmhd", sg._full(b"gmin", 0, struct.pack(">HHHHhH", 0x40, 0x8000, 0x8000, 0x8000, 0, 0)), sg._box(b"gpmd", b"\0" * 4))
    keys = [sg._full(b"stss", 0, struct.pack(">I", seconds), struct.pack(f">{seconds}I", *range(1, n + 1, key)))] if key else []
    stbl = sg._box(b"stbl", stsd, sg._full(b"stts", 0, struct.pack(">III", 1, n, delta)), *keys, sg._full(b"stsc", 0, struct.pack(">IIII", 1, 1, per, 1)),
                   sg._full(b"stsz", 0, struct.pack(">II", 0, n), sizes), sg._full(b"co64", 0, struct.pack(">I", seconds), struct.pack(f">{seconds}Q", *offsets)))
    dinf = sg._box(b"dinf", sg._full(b"dref", 0, struct.pack(">I", 1), sg._full(b"url ", 1)))
    return sg._box(b"trak", sg._full(b"tkhd", 0x0F, struct.pack(">IIIII", 0, 0, tid, 0, movie), b"\0" * 8, struct.pack(">hhhh", 0, 0, 0, 0), matrix, struct.pack(">II", wh[0] << 16, wh[1] << 16)),
                   sg._box(b"mdia", sg._full(b"mdhd", 0, struct.pack(">IIIIHH", 0, 0, scale, n * delta, 0x55C4, 0)), sg._full(b"hdlr", 0, b"mhlr", handler, b"\0" * 12, b"\x0bGoPro AVC  " if handler == b"vide" else b"\x0bGoPro MET  "),
                           sg._box(b"minf", head, dinf, stbl)))


def write(path: str, payloads: list[bytes], film: tuple[bytes, list[int], bytes]) -> None:
    data, sizes, stsd = film
    n = len(payloads)
    ftyp = sg._box(b"ftyp", b"mp41", struct.pack(">I", 0x20131018), b"mp41")
    pictures, meta, at = [], [], len(ftyp) + 16
    with open(path, "xb") as f:   # never over anything
        f.write(ftyp + struct.pack(">I4sQ", 1, b"mdat", 16 + n * len(data) + sum(map(len, payloads))))
        for p in payloads:
            pictures.append(at)
            meta.append(at + len(data))
            f.write(data)
            f.write(p)
            at += len(data) + len(p)
        movie = n * 1001
        gpmd = sg._full(b"stsd", 0, struct.pack(">I", 1), sg._box(b"gpmd", b"\0" * 6, struct.pack(">H", 1), b"\0" * 4))
        mvhd = sg._full(b"mvhd", 0, struct.pack(">IIII", 0, 0, 1000, movie), struct.pack(">IH", 0x10000, 0x100), b"\0" * 10, struct.pack(">9I", 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), b"\0" * 24, struct.pack(">I", 3))
        f.write(sg._box(b"moov", mvhd, trak(1, b"vide", 30000, 1001, stsd, struct.pack(f">{FRAMES}I", *sizes) * n, FRAMES, pictures, movie, (1920, 1080), FRAMES),
                        trak(2, b"meta", 1000, 1001, gpmd, struct.pack(f">{n}I", *map(len, payloads)), 1, meta, movie)))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("out")
    ap.add_argument("--laps", type=int, default=30)
    ap.add_argument("--chapters", type=int, default=3)
    ap.add_argument("--gb", type=float, default=4)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if os.listdir(a.out):
        raise FileExistsError(f"{a.out} is not empty")
    _, chapters = sg.build(laps=a.laps, chapters=a.chapters)
    film = second(os.environ.get("PACER_FFMPEG", "ffmpeg"), int(a.gb * 1e9 / len(chapters[0])))
    for k, payloads in enumerate(chapters, 1):
        path = os.path.join(a.out, f"GX{k:02d}0777.MP4")
        write(path, payloads, film)
        print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
