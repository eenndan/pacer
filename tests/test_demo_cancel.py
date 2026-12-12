"""WHAT HAPPENS WHEN YOU STOP THE DEMO DOWNLOAD PART-WAY — the real StudioWindow, offscreen.

The welcome's demo button downloads the synthetic demo on a first run (studio/demo.py), on a
DemoResolveWorker. Its loading card has a Cancel, and on main that Cancel said "Demo download
cancelled." while the download ran on to its end: it only stopped the window WAITING. Closing the
window then waited the drain out (closeEvent, up to 60 s) and, past that, destroyed the still-running
QThread — an abort, exit 134, measured with a stand-in fetch. On a slow or stalled first-run
connection that is the whole download, or forever.

Pinned here, through the real button chain with `urllib.request.urlopen` replaced by in-memory
stand-ins (no socket, no port, nothing fetched; the cache is diverted to a temp folder):
  * Cancel on the card stops the download: the worker has FINISHED within 2 s, the reads stop, no
    partial file and no cache entry are left, and the words say so;
  * closing the window mid-fetch (a read that is stuck) closes in under 2 s with no worker running
    and no partial file;
  * the demo button after a Cancel starts a clean fetch that is kept and opened, byte for byte.
The fetch function's own cases (between chunks, a blocked read, the stall bound, the sha) are
tests/test_demo.py. Run: QT_QPA_PLATFORM=offscreen python tests/test_demo_cancel.py
"""
import hashlib
import os
import sys
import tempfile
import threading
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from studio import demo, library, prefs, track_db  # noqa: E402

# Every persistence seam into one temp tree before any window exists, and no env demo: the button
# must be the one that downloads.
_SEAMS = tempfile.mkdtemp(prefix="pacer-test-demo-cancel-")
for _mod, _name in ((prefs, "prefs"), (library, "library"), (track_db, "track_db"),
                    (demo, "demo")):
    _dir = os.path.join(_SEAMS, _name)
    os.makedirs(_dir, exist_ok=True)
    _mod._app_support_dir = (lambda d=_dir: d)
os.environ.pop("PACER_DEMO_MP4", None)
os.environ.pop("PACER_DEMO_URL", None)

from PySide6.QtWidgets import QApplication, QPushButton  # noqa: E402

from studio.app import StudioWindow  # noqa: E402
from studio.overlays import WelcomeView  # noqa: E402

_APP = QApplication.instance() or QApplication(sys.argv)


def _pump(deadline_s, until):
    """Process events until `until()` or the deadline; returns `until()`."""
    end = time.monotonic() + deadline_s
    while time.monotonic() < end and not until():
        _APP.processEvents()
        time.sleep(0.005)
    return until()


class _Trickle:
    """A download that keeps delivering (64 KiB per ~20 ms) until `release` is set — longer than
    any of these tests, so only a Cancel can end it early. Counts its reads."""

    def __init__(self, release):
        self.release, self.reads = release, 0

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, _size=-1):
        if self.release.wait(0.02):
            return b""
        self.reads += 1
        return b"x" * 65536


class _Stuck:
    """A connection that sends nothing: the read blocks until `release` (at most 4 s, so the
    unfixed tree, which waits it out, still ends)."""

    def __init__(self, release, entered):
        self.release, self.entered = release, entered

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, _size=-1):
        self.entered.set()
        self.release.wait(4.0)
        return b""


class _Body:
    """The complete file in 64 KiB chunks."""

    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, size=-1):
        chunk, self.body = self.body[:65536], self.body[65536:]
        return chunk


class _serving:
    """`with _serving(opener):` — urlopen answered by `opener` for the test, put back after."""

    def __init__(self, opener):
        self.opener = opener

    def __enter__(self):
        self.orig = urllib.request.urlopen
        urllib.request.urlopen = self.opener
        return self

    def __exit__(self, *exc):
        urllib.request.urlopen = self.orig
        return False


def _cache_folder_files():
    folder = os.path.dirname(demo.demo_cache_path())
    return sorted(os.listdir(folder)) if os.path.isdir(folder) else []


def _cancel_on_the_card(win):
    """Bring the demo's loading card up (what LOAD_PLACEHOLDER_MS does on its own) and click its
    Cancel — the button the user presses."""
    win._on_demo_placeholder_due(win._load_token)
    _APP.processEvents()
    buttons = [b for b in win.centralWidget().findChildren(QPushButton)
               if b.objectName() == "LoadingCancel"]
    assert buttons, "the demo card has no Cancel"
    buttons[0].click()
    _APP.processEvents()


def _close(win):
    win.close()
    _APP.processEvents()
    win.deleteLater()
    _APP.processEvents()


def test_cancel_on_the_card_stops_the_download():
    """Cancel: the worker FINISHES (on main it ran on), the reads stop, nothing is left."""
    release = threading.Event()
    resp = _Trickle(release)
    win = StudioWindow([])
    try:
        with _serving(lambda url, timeout=None: resp):
            win.centralWidget().demo_btn.click()
            worker = win._demo_worker
            assert _pump(3.0, lambda: resp.reads >= 3), "the stand-in download never started"
            t0 = time.monotonic()
            _cancel_on_the_card(win)
            finished = _pump(2.0, lambda: worker.isFinished())
            took = time.monotonic() - t0
            assert finished, (f"2 s after Cancel the download is still running "
                              f"({resp.reads} chunks read and counting)")
            reads = resp.reads
            assert _pump(0.3, lambda: resp.reads > reads + 2) is False, "the reads did not stop"
            assert isinstance(win.centralWidget(), WelcomeView)
            assert win.statusBar().currentMessage() == "Demo download cancelled."
            assert _cache_folder_files() == [], _cache_folder_files()
    finally:
        release.set()
        _close(win)
    print(f"test_cancel_on_the_card_stops_the_download OK (worker finished {took:.2f} s after "
          f"Cancel, {reads} chunks read, nothing left)")


def test_closing_the_window_mid_fetch_stops_it():
    """Close while the connection sends nothing: the window closes in < 2 s (on main closeEvent's
    drain waited the read out — up to 60 s, then destroyed the running thread), and no worker is
    running and no partial file is left afterwards."""
    release, entered = threading.Event(), threading.Event()
    resp = _Stuck(release, entered)
    win = StudioWindow([])
    try:
        with _serving(lambda url, timeout=None: resp):
            win.centralWidget().demo_btn.click()
            worker = win._demo_worker
            assert _pump(3.0, entered.is_set), "the stand-in read never started"
            t0 = time.monotonic()
            win.close()
            took = time.monotonic() - t0
            assert took < 2.0, f"closing the window mid-fetch took {took:.1f} s"
            assert not worker.isRunning(), "the window closed with the demo fetch still running"
            assert _cache_folder_files() == [], _cache_folder_files()
    finally:
        release.set()
        _close(win)
    print(f"test_closing_the_window_mid_fetch_stops_it OK (closed in {took:.2f} s, no worker running)")


def test_the_demo_button_after_a_cancel_starts_a_clean_fetch():
    """Cancel, then the demo button again: a fresh fetch that runs to the end is verified, kept
    under the cache's own name with identical bytes, and opened."""
    release = threading.Event()
    resp = _Trickle(release)
    body = b"".join(bytes([i]) * 65536 for i in range(1, 6)) + b"end"
    saved_sha = demo._DEMO_SHA256
    demo._DEMO_SHA256 = hashlib.sha256(body).hexdigest()
    win = StudioWindow([])
    loaded = []
    win._load = lambda paths, **kw: loaded.append(list(paths))
    try:
        with _serving(lambda url, timeout=None: resp):
            win.centralWidget().demo_btn.click()
            first = win._demo_worker
            assert _pump(3.0, lambda: resp.reads >= 2), "the stand-in download never started"
            _cancel_on_the_card(win)
            assert _pump(2.0, lambda: win._demo_worker is None), "the cancelled fetch never ended"
            assert first.isFinished()
        with _serving(lambda url, timeout=None: _Body(body)):
            btn = win.centralWidget().demo_btn
            assert btn.isEnabled(), "after a Cancel the demo button must be live"
            btn.click()
            assert _pump(3.0, lambda: bool(loaded)), "the second fetch never opened the demo"
        assert loaded == [[demo.demo_cache_path()]], loaded
        with open(demo.demo_cache_path(), "rb") as f:
            assert f.read() == body
        assert _cache_folder_files() == [os.path.basename(demo.demo_cache_path())]
    finally:
        release.set()
        demo._DEMO_SHA256 = saved_sha
        try:
            os.remove(demo.demo_cache_path())
        except OSError:
            pass
        _close(win)
    print("test_the_demo_button_after_a_cancel_starts_a_clean_fetch OK")


if __name__ == "__main__":
    t0 = time.monotonic()
    test_cancel_on_the_card_stops_the_download()
    test_closing_the_window_mid_fetch_stops_it()
    test_the_demo_button_after_a_cancel_starts_a_clean_fetch()
    print(f"\n3 demo-cancel tests passed in {time.monotonic() - t0:.1f} s")
