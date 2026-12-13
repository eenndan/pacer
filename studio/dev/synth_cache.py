"""A cross-process cache of `synth_gopro.generate`'s output, for the test suite.

WHY. The suite generated the same synthetic GoPro hundreds of times a run: one file alone
(tests/test_lap_column_width.py) wrote the same recordings 24 times, 54 s of a 181 s profile, 41 s
of it ffmpeg encoding a flat placeholder picture. Each generation is deterministic in its
arguments, so it is done once per build and copied after that.

OFF unless `PACER_TEST_CACHE` names a directory. tests/CMakeLists.txt sets it for every Python
registration (`<build>/test-cache`, never the tracked tree, app support or the shared temp root)
and tests/conftest.py does the same for a by-hand pytest run; `pixi run verify`, make_demo and any
other caller generate afresh, as before. `synth_gopro.fresh()` turns it off for a block: a test of
the generator itself, or one whose claim is "two independent generations", says so with it.

THE KEY is everything the bytes depend on, or the call is not cached at all:
  * the generator's version: the source of synth_gopro.py and of this file, the Python and numpy
    versions (the RNG streams and float rounding), and the ffmpeg binary and the encoder, filter and
    font libraries beside it (path, size, mtime: `_ENCODER_LIBS`);
  * every argument `generate` was given, by value (dataclasses field by field, arrays by bytes);
  * every module-level DATA global of synth_gopro, read at call time: tests re-point
    `RECORDING_NUMBER`, `START_UTC` and `SLOW_LAP` around a call;
  * a `video=` callable by its module file's content and its qualified name, when it is a plain
    module-level function (a closure or a lambda is not cached), plus the files its module names in
    `CACHE_INPUTS` (make_demo's fonts);
  * and if any module-level FUNCTION of synth_gopro is not the one it was imported with (tests
    replace `_gps_rows`, `simulate`, `_driver`, `_imu` to plant a defect), nothing is cached.

SAFE UNDER FOUR PARALLEL PROCESSES. An entry is filled in a private `tempfile.mkdtemp` beside it
and renamed into place in one step; a directory rename onto an existing one fails, so the first
writer wins and a later one throws its copy away. A reader only ever sees a complete entry, and
copies its files into the caller's directory (a test may rewrite or delete them; the entry is
never handed out). Any failure to read an entry falls back to generating afresh. When the
generator's version changes, the entries of other versions are removed.
"""
from __future__ import annotations

import dataclasses
import datetime as dt
import enum
import hashlib
import inspect
import json
import os
import pickle
import shutil
import sys
import tempfile
import types

ENV = "PACER_TEST_CACHE"
_PREFIX = "v-"
_HERE = os.path.abspath(__file__)
_FILE_HASHES: dict[str, str] = {}


class Uncacheable(Exception):
    """A value the key cannot fingerprint by value: the call is generated afresh."""


def root() -> str | None:
    return os.environ.get(ENV) or None


def _file_hash(path: str) -> str:
    path = os.path.abspath(path)
    if path not in _FILE_HASHES:
        h = hashlib.sha256()
        if os.path.isdir(path):
            for dirpath, dirs, files in os.walk(path):
                dirs.sort()
                for name in sorted(files):
                    p = os.path.join(dirpath, name)
                    h.update(os.path.relpath(p, path).encode() + b"\0")
                    with open(p, "rb") as f:
                        h.update(f.read())
        else:
            with open(path, "rb") as f:
                h.update(f.read())
        _FILE_HASHES[path] = h.hexdigest()
    return _FILE_HASHES[path]


def _feed(h, obj) -> None:
    """Fingerprint `obj` BY VALUE into `h`, or raise Uncacheable."""
    import numpy as np
    if obj is None or isinstance(obj, (bool, int, float, str, bytes, complex)):
        h.update(f"{type(obj).__name__}:{obj!r};".encode())
    elif isinstance(obj, (dt.datetime, dt.date, dt.timedelta)):
        h.update(f"{type(obj).__name__}:{obj!r};".encode())
    elif isinstance(obj, enum.Enum):
        h.update(f"enum:{type(obj).__qualname__}.{obj.name};".encode())
    elif isinstance(obj, np.ndarray):
        h.update(f"nd:{obj.dtype.str}:{obj.shape};".encode())
        h.update(np.ascontiguousarray(obj).tobytes())
    elif isinstance(obj, np.generic):
        h.update(f"np:{obj.dtype.str}:{obj!r};".encode())
    elif isinstance(obj, (tuple, list)):
        h.update(f"{type(obj).__name__}[{len(obj)}](".encode())
        for v in obj:
            _feed(h, v)
        h.update(b");")
    elif isinstance(obj, (dict, types.MappingProxyType)):
        h.update(f"dict[{len(obj)}](".encode())
        for k in sorted(obj, key=repr):
            _feed(h, k)
            _feed(h, obj[k])
        h.update(b");")
    elif dataclasses.is_dataclass(obj) and not isinstance(obj, type):
        h.update(f"dc:{type(obj).__module__}.{type(obj).__qualname__}(".encode())
        for f in dataclasses.fields(obj):
            h.update(f.name.encode() + b"=")
            _feed(h, getattr(obj, f.name))
        h.update(b");")
    else:
        raise Uncacheable(f"{type(obj).__qualname__} is not fingerprinted by value")


def _callable_key(fn) -> str:
    """A module-level function by the content of its module's file (and the files that module
    names in CACHE_INPUTS) and its qualified name; anything else is Uncacheable."""
    if not isinstance(fn, types.FunctionType) or "<" in fn.__qualname__ or fn.__closure__:
        raise Uncacheable(f"{fn!r} is not a plain module-level function")
    path = inspect.getsourcefile(fn)
    if not path or not os.path.isfile(path):
        raise Uncacheable(f"{fn!r} has no source file")
    parts = [fn.__qualname__, _file_hash(path)]
    mod = sys.modules.get(fn.__module__)
    for extra in getattr(mod, "CACHE_INPUTS", ()):
        parts.append(_file_hash(extra))
    return ":".join(parts)


# The libraries that write the picture's bytes and ship as packages of their own: bumping one in
# pixi.lock changes neither the ffmpeg binary nor its `-version` banner (which names no x264
# build), so their files are in the version too, by realpath, size and mtime (a stat each, no
# subprocess). libav* move with ffmpeg; fontconfig and freetype draw make_demo's text.
_ENCODER_LIBS = ("libx264", "libfreetype", "libfontconfig", "libavcodec", "libavfilter",
                 "libswscale")


def _library_stats(ffmpeg: str) -> list[str]:
    lib = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(ffmpeg))), "lib")
    out = []
    try:
        names = sorted(os.listdir(lib))
    except OSError:
        return ["no lib directory"]
    for name in names:
        if name.endswith(".dylib") or ".so" in name:
            if name.split(".")[0] in _ENCODER_LIBS:
                p = os.path.realpath(os.path.join(lib, name))
                st = os.stat(p)
                out.append(f"{name}={p}:{st.st_size}:{st.st_mtime_ns}")
    return out


def version(sg, ffmpeg: str) -> str:
    """What every entry of this generator depends on, whatever the arguments."""
    import numpy as np
    st = os.stat(ffmpeg)
    h = hashlib.sha256()
    for part in (_file_hash(sg.__file__), _file_hash(_HERE), sys.version, np.__version__,
                 os.path.realpath(ffmpeg), str(st.st_size), str(st.st_mtime_ns),
                 *_library_stats(ffmpeg)):
        h.update(part.encode() + b"\0")
    return h.hexdigest()[:20]


def key(sg, ffmpeg: str, args: dict) -> str:
    """The entry name for `generate(**args)` under synth_gopro module `sg`, or Uncacheable."""
    originals = getattr(sg, "_ORIGINAL_FUNCTIONS", None)
    if originals is None:
        raise Uncacheable("synth_gopro did not record its functions")
    h = hashlib.sha256()
    for name, value in sorted(vars(sg).items()):
        if name.startswith("__") or isinstance(value, (types.ModuleType, type)) or \
                name in sg.CACHE_UNKEYED:
            continue
        if callable(value):
            if originals.get(name) is not value:
                raise Uncacheable(f"synth_gopro.{name} is not the module's own")
            continue
        if name in sg.CACHE_UNKEYED:
            continue            # bookkeeping that never reaches the bytes (`_PLACEHOLDER_CACHE`)
        h.update(name.encode() + b"=")
        _feed(h, value)
    for name in sorted(args):
        h.update(f"arg {name}=".encode())
        value = args[name]
        if callable(value):
            h.update(_callable_key(value).encode() + b";")
        else:
            _feed(h, value)
    return h.hexdigest()[:32]


def _drop_other_versions(base: str, keep: str) -> None:
    prefix = keep[:len(_PREFIX)]               # "v-" entries or "p-" placeholder clips
    for name in os.listdir(base):
        if name.startswith(prefix) and name != keep:
            shutil.rmtree(os.path.join(base, name), ignore_errors=True)


# THE PLACEHOLDER CLIPS. The flat picture every default recording carries depends only on its
# length, its rate and the generator's version, and the first N frames cut from any longer clip of
# it carry an N-frame encode's packets (synth_gopro._encode_video_now says why). So the cache keeps
# a few long clips per version, `p-<version>/<frames per payload>-<frames>.mp4`, and every
# generation, cached entry or not, cuts its chapters from the shortest one long enough. A new clip
# is the length asked for rounded up to _CLIP_STEP frames, so the suite's dozen lengths of 12-13
# min (21 690-22 530 frames at 29.97 fps, seen across three files on 2026-12-13) share one clip,
# and a test of a few laps in its own cache directory encodes a short one, not 20 minutes.
_CLIP_PREFIX = "p-"
_CLIP_STEP = 9000                    # frames: 5 min at 29.97 fps


def placeholder(base: str, ver: str, frames: int, per_payload: int, encode) -> str | None:
    """The path of a stored placeholder clip of at least `frames` frames at `per_payload`,
    `encode(path, n)` writing one first when none is long enough; None when the store cannot be
    used (the caller then encodes its own). Filled like an entry: written beside, renamed in."""
    pdir = os.path.join(base, _CLIP_PREFIX + ver)
    tmp = None
    try:
        if not os.path.isdir(pdir):
            os.makedirs(pdir, exist_ok=True)
            _drop_other_versions(base, _CLIP_PREFIX + ver)
        have = []
        for name in os.listdir(pdir):
            stem, _, n = name.removesuffix(".mp4").partition("-")
            if name.endswith(".mp4") and stem == str(per_payload) and n.isdigit() \
                    and int(n) >= frames:
                have.append(int(n))
        if have:
            return os.path.join(pdir, f"{per_payload}-{min(have)}.mp4")
        n = -(-frames // _CLIP_STEP) * _CLIP_STEP
        tmp = os.path.join(tempfile.mkdtemp(prefix=".fill-", dir=pdir), "clip.mp4")
        encode(tmp, n)
        final = os.path.join(pdir, f"{per_payload}-{n}.mp4")
        os.replace(tmp, final)        # atomic; a racing writer's copy is the same bytes
        return final
    except OSError:
        return None
    finally:
        if tmp is not None:
            shutil.rmtree(os.path.dirname(tmp), ignore_errors=True)


def _copy_out(entry: str, names: list[str], out_dir: str) -> list[str]:
    paths = []
    for name in names:
        dst = os.path.join(out_dir, name)
        with open(os.path.join(entry, name), "rb") as fin, open(dst, "xb") as fout:
            shutil.copyfileobj(fin, fout)
        paths.append(dst)
    return paths


def fetch(base: str, ver: str, k: str, out_dir: str):
    """(paths, truth) copied out of a complete entry into `out_dir`, or None (no entry, or one
    that cannot be read: the caller then generates afresh)."""
    entry = os.path.join(base, _PREFIX + ver, k)
    try:
        with open(os.path.join(entry, "manifest.json")) as f:
            names = json.load(f)["files"]
        with open(os.path.join(entry, "truth.pickle"), "rb") as f:
            truth = pickle.load(f)
    except (OSError, ValueError, KeyError, pickle.UnpicklingError, EOFError, AttributeError):
        return None
    try:
        return _copy_out(entry, names, out_dir), truth
    except OSError:
        for name in os.listdir(out_dir):       # a half copy: leave the directory as it was
            os.remove(os.path.join(out_dir, name))
        return None


def store(base: str, ver: str, k: str, paths: list[str], truth) -> bool:
    """Put a fresh generation's files and truth in the cache; whether THIS call's copy is the one
    kept (False: another process filled the entry first, or the cache could not be written)."""
    vdir = os.path.join(base, _PREFIX + ver)
    tmp = None
    try:
        if not os.path.isdir(vdir):
            os.makedirs(vdir, exist_ok=True)
            _drop_other_versions(base, _PREFIX + ver)
        final = os.path.join(vdir, k)
        if os.path.isdir(final):
            return False
        tmp = tempfile.mkdtemp(prefix=".fill-", dir=vdir)
        names = [os.path.basename(p) for p in paths]
        for p, name in zip(paths, names, strict=True):
            shutil.copyfile(p, os.path.join(tmp, name))
        with open(os.path.join(tmp, "truth.pickle"), "wb") as f:
            pickle.dump(truth, f, protocol=pickle.HIGHEST_PROTOCOL)
        with open(os.path.join(tmp, "manifest.json"), "w") as f:       # written last
            json.dump({"files": names}, f)
        try:
            os.rename(tmp, final)                # atomic; fails if another process got there first
        except OSError:
            return False
        tmp = None
        return True
    except OSError:
        return False
    finally:
        if tmp is not None:
            shutil.rmtree(tmp, ignore_errors=True)
