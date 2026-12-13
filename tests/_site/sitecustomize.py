"""Imported by the interpreter at start-up in every Python CTest registration, before the test file.

tests/CMakeLists.txt puts this directory first on each registration's PYTHONPATH. It arms
tests/_hang_dump.py (a stack dump of every thread shortly before the CTest timeout); everything is
documented there. A process without `PACER_HANG_DUMP` — every child a test spawns — loads nothing.
Nothing here may raise into a test: a failure to arm costs the dump, never the run.

It also puts the interpreter's own `bin/` on PATH when it is not there: the pixi env keeps ffmpeg
and ffprobe beside its python, and `export_video` finds them on PATH alone, so a run started with
the env's python directly (not through `pixi run`, which puts it there) failed "No such file or
directory: 'ffprobe'". Under `pixi run` it is already first, and nothing changes.
"""
import os
import sys

_ENV_BIN = os.path.dirname(sys.executable)
if _ENV_BIN not in os.environ.get("PATH", "").split(os.pathsep):
    os.environ["PATH"] = os.pathsep.join(p for p in (_ENV_BIN, os.environ.get("PATH")) if p)

_TIMES_DIR = os.environ.get("PACER_TIMES_DIR")
_MAIN = os.path.abspath(sys.argv[0]) if sys.argv and sys.argv[0] else ""
if _TIMES_DIR and os.path.basename(_MAIN).startswith("test_") and _MAIN.endswith(".py"):
    # SCRATCH PROBE: per-function seconds of the test file run as __main__, plus every synthetic
    # generation and every ffmpeg/ffprobe child, written at exit to PACER_TIMES_DIR.
    try:
        import atexit
        import time as _time

        _M = sys.monitoring
        _TOOL = 5
        _M.use_tool_id(_TOOL, "pacer-times")
        _WATCH = {"_generate_now", "_encode_video_now", "load", "export_video", "_run_ffmpeg"}
        _starts: dict = {}
        _rows: list = []
        _t0 = _time.monotonic()

        def _interesting(code):
            n = code.co_name
            return ((n.startswith("test_") and code.co_filename == _MAIN)
                    or (n in _WATCH and "studio" in code.co_filename))

        def _on_start(code, _off):
            if not _interesting(code):
                return _M.DISABLE
            _starts.setdefault(code, []).append(_time.monotonic())

        def _on_return(code, _off, _ret):
            if not _interesting(code):
                return _M.DISABLE
            st = _starts.get(code)
            if st:
                t = st.pop()
                _rows.append((code.co_name, os.path.basename(code.co_filename),
                              _time.monotonic() - t))

        _M.register_callback(_TOOL, _M.events.PY_START, _on_start)
        _M.register_callback(_TOOL, _M.events.PY_RETURN, _on_return)
        _M.set_events(_TOOL, _M.events.PY_START | _M.events.PY_RETURN)

        import subprocess as _sp
        _orig_popen_init = _sp.Popen.__init__
        _children: list = []

        def _popen_init(self, args, *a, **k):
            _orig_popen_init(self, args, *a, **k)
            self._pacer_t0 = _time.monotonic()
            self._pacer_name = os.path.basename(str(args[0] if isinstance(args, (list, tuple))
                                                    else args).split()[0])
            _children.append(self)

        _sp.Popen.__init__ = _popen_init

        def _dump():
            agg: dict = {}
            for name, fn, s in _rows:
                if name.startswith("test_"):
                    continue
                e = agg.setdefault(f"{fn}:{name}", [0, 0.0])
                e[0] += 1
                e[1] += s
            kids: dict = {}
            for p in _children:
                e = kids.setdefault(p._pacer_name, [0])
                e[0] += 1
            name = os.path.basename(_MAIN)
            with open(os.path.join(_TIMES_DIR, name + ".txt"), "w") as f:
                f.write(f"== {name} total {_time.monotonic() - _t0:.2f} s\n")
                for n, fn, s in sorted(r for r in _rows if r[0].startswith("test_")):
                    pass
                for n, fn, s in sorted((r for r in _rows if r[0].startswith("test_")),
                                       key=lambda r: -r[2]):
                    f.write(f"  test {s:7.2f} s  {n}\n")
                for k, (c, s) in sorted(agg.items(), key=lambda kv: -kv[1][1]):
                    f.write(f"  call {s:7.2f} s  {c:4d}x {k}\n")
                for k, (c,) in sorted(kids.items()):
                    f.write(f"  child {c:4d}x {k}\n")

        atexit.register(_dump)
    except Exception as _exc:  # noqa: BLE001
        os.write(2, f"sitecustomize: times probe off: {_exc!r}\n".encode())

if os.environ.get("PACER_HANG_DUMP"):
    try:
        import importlib.util

        _path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                             "_hang_dump.py")
        _spec = importlib.util.spec_from_file_location("_hang_dump", _path)
        if _spec is not None and _spec.loader is not None:
            _mod = importlib.util.module_from_spec(_spec)
            sys.modules["_hang_dump"] = _mod  # conftest's `import _hang_dump` then finds it armed
            _spec.loader.exec_module(_mod)
            _mod.arm_from_environment()
    except Exception as _exc:  # noqa: BLE001
        os.write(2, f"tests/_site/sitecustomize.py: hang dump not armed: {_exc!r}\n".encode())
