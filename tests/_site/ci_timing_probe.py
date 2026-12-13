"""SCRATCH (DO NOT MERGE): where a test process's seconds go, by category, main thread only.

Armed by sitecustomize when PACER_CI_TIMING_DIR is set. Exclusive time per category on a stack:
a category's seconds exclude the time of other categories nested inside it; nested wait
categories (qtwait / pump / sleep) are merged into the outermost wait. One JSON per process.
"""
import atexit
import json
import os
import sys
import threading
import time

_T0 = time.perf_counter()
_CPU0 = time.process_time()
_MAIN = threading.get_ident()
_DIR = os.environ["PACER_CI_TIMING_DIR"]
_ROOT = os.environ.get("PACER_CI_TIMING_ROOT")
if not _ROOT:
    os.environ["PACER_CI_TIMING_ROOT"] = str(os.getpid())

_SELF: dict[str, float] = {}
_COUNT: dict[str, int] = {}
_MARK: dict[str, float] = {}
_EXTRA: dict = {"fetch_hit": 0, "fetch_miss": 0, "encode": 0, "generate_now": 0}
_STACK: list = []            # [cat, start, child]
_WAITS = {"qtwait", "pump", "sleep"}
_BG_CATS = {"load", "synth_generate", "subprocess", "window"}
_BG: dict[str, float] = {}       # off-main-thread seconds (overlap the main thread's waits)
_BG_N: dict[str, int] = {}
_BG_DEPTH: dict = {}


def _enter(cat):
    if threading.get_ident() != _MAIN:
        return None
    if cat in _WAITS and _STACK and _STACK[-1][0] in _WAITS:
        return None
    if not (_STACK and _STACK[-1][0] == cat):
        _COUNT[cat] = _COUNT.get(cat, 0) + 1
    fr = [cat, time.perf_counter(), 0.0]
    _STACK.append(fr)
    return fr


def _leave(fr):
    if fr is None:
        return
    el = time.perf_counter() - fr[1]
    while _STACK and _STACK[-1] is not fr:
        _STACK.pop()
    if _STACK:
        _STACK.pop()
    _SELF[fr[0]] = _SELF.get(fr[0], 0.0) + el - fr[2]
    if _STACK:
        _STACK[-1][2] += el


def _wrap(fn, cat):
    if getattr(fn, "_ci_probe", False):
        return fn

    def w(*a, **k):
        if threading.get_ident() != _MAIN:
            if cat not in _BG_CATS or _BG_DEPTH.get((threading.get_ident(), cat)):
                return fn(*a, **k)
            key = (threading.get_ident(), cat)
            _BG_DEPTH[key] = 1
            t = time.perf_counter()
            try:
                return fn(*a, **k)
            finally:
                _BG_DEPTH[key] = 0
                _BG[cat] = _BG.get(cat, 0.0) + time.perf_counter() - t
                _BG_N[cat] = _BG_N.get(cat, 0) + 1
        fr = _enter(cat)
        try:
            return fn(*a, **k)
        finally:
            _leave(fr)
    w._ci_probe = True
    w.__name__ = getattr(fn, "__name__", "w")
    w.__qualname__ = getattr(fn, "__qualname__", "w")
    w.__wrapped__ = fn
    return w


def _patch_attr(owner, name, cat, static=False):
    try:
        fn = getattr(owner, name)
    except AttributeError:
        return
    if getattr(fn, "_ci_probe", False):
        return
    w = _wrap(fn, cat)
    setattr(owner, name, staticmethod(w) if static else w)


def _fetch_wrap(fn):
    def w(*a, **k):
        fr = _enter("synth_fetch")
        try:
            r = fn(*a, **k)
        finally:
            _leave(fr)
        _EXTRA["fetch_hit" if r is not None else "fetch_miss"] += 1
        if "versions_seen" not in _EXTRA:
            try:
                base, ver = a[0], a[1]
                _EXTRA["versions_seen"] = sorted(n for n in os.listdir(base) if n[:2] in ("v-", "p-"))
                _EXTRA["version_now"] = ver
                _EXTRA["entries_in_version"] = len(os.listdir(os.path.join(base, "v-" + ver))) \
                    if os.path.isdir(os.path.join(base, "v-" + ver)) else -1
            except Exception as e:  # noqa: BLE001
                _EXTRA["versions_seen"] = repr(e)
        return r
    w._ci_probe = True
    return w


def _counting(fn, key, cat):
    inner = _wrap(fn, cat)

    def w(*a, **k):
        _EXTRA[key] += 1
        return inner(*a, **k)
    w._ci_probe = True
    return w


def _on_loaded(name, mod):
    try:
        if name in ("studio", "PySide6.QtWidgets", "numpy", "pyqtgraph", "studio.app", "pacer"):
            _MARK.setdefault(name, time.perf_counter() - _T0)
        if name == "PySide6.QtCore":
            _patch_attr(mod.QCoreApplication, "processEvents", "pump", static=True)
        elif name == "subprocess":
            _patch_attr(mod.Popen, "communicate", "subprocess")
            _patch_attr(mod.Popen, "wait", "subprocess")
        elif name == "_qtwait":
            _patch_attr(mod, "settle", "qtwait")
            _patch_attr(mod, "pump_until", "qtwait")
        elif name == "_qtapp":
            _patch_attr(mod, "themed_app", "qapp_theme")
        elif name == "studio.theme":
            _patch_attr(mod, "apply_theme", "qapp_theme")
            _patch_attr(mod, "register_fonts", "qapp_theme")
        elif name == "studio.app":
            _patch_attr(mod.StudioWindow, "__init__", "window")
        elif name == "studio.session":
            for n in ("load", "load_whole"):
                f = mod.Session.__dict__.get(n)
                if isinstance(f, classmethod) and not getattr(f.__func__, "_ci_probe", False):
                    setattr(mod.Session, n, classmethod(_wrap(f.__func__, "load")))
            _patch_attr(mod.Session, "load_reference", "load")
        elif name == "studio.load":
            _patch_attr(mod, "load_recording", "load")
        elif name == "studio.dev.synth_cache":
            if not getattr(mod.fetch, "_ci_probe", False):
                mod.fetch = _fetch_wrap(mod.fetch)
        elif name == "studio.dev.synth_gopro":
            if not getattr(mod._generate_now, "_ci_probe", False):
                orig = mod._ORIGINAL_FUNCTIONS if hasattr(mod, "_ORIGINAL_FUNCTIONS") else None
                mod._generate_now = _counting(mod._generate_now, "generate_now", "synth_generate")
                mod._encode_placeholder = _counting(mod._encode_placeholder, "encode", "synth_generate")
                mod.generate = _wrap(mod.generate, "synth_generate")
                if isinstance(orig, dict):   # keep the cache's "module's own functions" check true
                    for n in ("_generate_now", "_encode_placeholder", "generate"):
                        if n in orig:
                            orig[n] = getattr(mod, n)
    except Exception as e:  # noqa: BLE001
        _EXTRA.setdefault("patch_errors", []).append(f"{name}: {e!r}")


_bs = sys.modules["_frozen_importlib"]
_orig_fal = _bs._find_and_load


def _find_and_load(name, import_):
    fr = _enter("import")
    try:
        mod = _orig_fal(name, import_)
    finally:
        _leave(fr)
    if threading.get_ident() == _MAIN:
        _on_loaded(name, mod)
    return mod


_bs._find_and_load = _find_and_load
for _n in list(sys.modules):
    _on_loaded(_n, sys.modules[_n])
_orig_sleep = time.sleep
time.sleep = _wrap(_orig_sleep, "sleep")


def _write():
    wall = time.perf_counter() - _T0
    rec = {"pid": os.getpid(), "root": _ROOT, "argv": sys.argv, "wall": round(wall, 3),
           "cpu": round(time.process_time() - _CPU0, 3),
           "self": {k: round(v, 3) for k, v in _SELF.items()}, "count": _COUNT,
           "mark": {k: round(v, 3) for k, v in _MARK.items()}, "extra": _EXTRA,
           "bg": {k: round(v, 3) for k, v in _BG.items()}, "bg_n": _BG_N}
    try:
        os.makedirs(_DIR, exist_ok=True)
        with open(os.path.join(_DIR, f"{os.getpid()}-{int(time.time()*1000)}.json"), "w") as f:
            json.dump(rec, f)
    except OSError:
        pass


atexit.register(_write)
