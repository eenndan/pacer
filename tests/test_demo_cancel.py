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
  * the demo button after a Cancel starts a clean fetch that is kept and opened, byte for byte —
    and a click while the cancelled fetch is still stopping waits for it instead of being refused;
  * a download that completed in the very moment of Cancel is said to be ready, not "cancelled";
  * the whole quit, in a child process: a reader stuck in a long read does not hold the exit (0).
The fetch function's own cases (between chunks, a blocked read, the stall bound, the sha) are
tests/test_demo.py. Run: QT_QPA_PLATFORM=offscreen python tests/test_demo_cancel.py
"""
import hashlib
import os
import subprocess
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
from studio.overlays import DEMO_LABEL, WelcomeView  # noqa: E402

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

    def __init__(self, release, entered, block_s=4.0):
        self.release, self.entered, self.block_s = release, entered, block_s

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, _size=-1):
        self.entered.set()
        self.release.wait(self.block_s)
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


def test_the_demo_finished_as_you_cancelled_says_so():
    """The download completes in the very moment of Cancel (its result is already on its way to
    the window when the click lands): the verified demo IS in the cache, so the status must not
    say "cancelled" — it says the demo is ready, and the button now opens it rather than download
    it."""
    body = b"".join(bytes([i]) * 65536 for i in range(1, 4)) + b"end"
    saved_sha = demo._DEMO_SHA256
    demo._DEMO_SHA256 = hashlib.sha256(body).hexdigest()
    win = StudioWindow([])
    loaded = []
    win._load = lambda paths, **kw: loaded.append(list(paths))
    try:
        with _serving(lambda url, timeout=None: _Body(body)):
            win.centralWidget().demo_btn.click()
            worker = win._demo_worker
            # Join the fetch WITHOUT processing events: its `resolved` is queued, not delivered —
            # the Cancel below lands between the two, as a click at the last moment does.
            assert worker.wait(3000), "the stand-in fetch never finished"
            win._cancel_demo(win._load_token)       # what the card's Cancel calls
            assert _pump(2.0, lambda: win._demo_worker is None)
        assert loaded == [], "a cancelled fetch must not open the demo by itself"
        assert os.path.isfile(demo.demo_cache_path())
        status = win.statusBar().currentMessage()
        assert "cancelled" not in status.lower() and "ready to open" in status, status
        assert win.centralWidget().demo_btn.text() == DEMO_LABEL, win.centralWidget().demo_btn.text()
    finally:
        demo._DEMO_SHA256 = saved_sha
        try:
            os.remove(demo.demo_cache_path())
        except OSError:
            pass
        _close(win)
    print(f"test_the_demo_finished_as_you_cancelled_says_so OK ({status!r})")


def test_a_click_right_after_cancel_is_not_refused():
    """The demo button pressed while the cancelled fetch is still stopping (here held at 1 s by a
    slower poll, opt-in to this test): no "Still fetching the demo clip…" a moment after
    "Demo download cancelled." — the click waits for the stopped worker's `finished` and then
    starts a clean fetch, which is kept and opened."""
    release, entered = threading.Event(), threading.Event()
    stuck = _Stuck(release, entered)
    body = b"".join(bytes([i]) * 65536 for i in range(1, 4)) + b"end"
    saved_sha, saved_poll = demo._DEMO_SHA256, demo._DEMO_POLL_S
    demo._DEMO_SHA256 = hashlib.sha256(body).hexdigest()
    demo._DEMO_POLL_S = 1.0
    win = StudioWindow([])
    loaded = []
    win._load = lambda paths, **kw: loaded.append(list(paths))
    try:
        with _serving(lambda url, timeout=None: stuck):
            win.centralWidget().demo_btn.click()
            first = win._demo_worker
            assert _pump(3.0, entered.is_set), "the stand-in read never started"
            _cancel_on_the_card(win)
        with _serving(lambda url, timeout=None: _Body(body)):
            assert first.isRunning(), "the cancelled fetch stopped before the click could test it"
            win.centralWidget().demo_btn.click()
            assert win.statusBar().currentMessage() == "Demo download cancelled.", (
                win.statusBar().currentMessage())
            assert _pump(4.0, lambda: bool(loaded)), "the queued click never started a fetch"
        assert first not in win._load_workers, "the new fetch started before the stopped one ended"
        assert loaded == [[demo.demo_cache_path()]], loaded
    finally:
        release.set()
        demo._DEMO_SHA256, demo._DEMO_POLL_S = saved_sha, saved_poll
        try:
            os.remove(demo.demo_cache_path())
        except OSError:
            pass
        _close(win)
    print("test_a_click_right_after_cancel_is_not_refused OK")


def _child_quit_mid_fetch():
    """The CHILD of test_quitting_mid_fetch_exits_the_process: a window, a demo fetch whose read
    is stuck for 60 s, the window closed, the interpreter left."""
    never = threading.Event()
    win = StudioWindow([])
    with _serving(lambda url, timeout=None: _Stuck(never, threading.Event(), 60.0)):
        win.centralWidget().demo_btn.click()
        _pump(0.5, lambda: False)
        win.close()
    _APP.processEvents()
    print("child: window closed, leaving", flush=True)


def test_quitting_mid_fetch_exits_the_process():
    """The whole quit, in a child process: a reader stuck in a long read must not hold the exit
    (it is a daemon thread; a non-daemon one would keep the process alive for the read's 60 s),
    and the process exits 0 — on main it waited, then aborted (exit 134)."""
    env = dict(os.environ, QT_QPA_PLATFORM="offscreen", PACER_APP_SUPPORT_JAIL="1",
               PACER_NO_MEDIA="1")
    t0 = time.monotonic()
    try:
        done = subprocess.run([sys.executable, os.path.abspath(__file__), "--child-quit"],
                              env=env, capture_output=True, text=True, timeout=20)
    except subprocess.TimeoutExpired:
        raise AssertionError("the process did not exit within 20 s of closing mid-fetch") from None
    took = time.monotonic() - t0
    assert done.returncode == 0, (done.returncode, done.stderr[-800:])
    assert "child: window closed, leaving" in done.stdout, done.stdout[-400:]
    assert took < 10.0, f"the process took {took:.1f} s to exit after closing mid-fetch"
    print(f"test_quitting_mid_fetch_exits_the_process OK (child exited 0 in {took:.2f} s)")


if __name__ == "__main__":
    if "--child-quit" in sys.argv:
        _child_quit_mid_fetch()
        sys.exit(0)
    t0 = time.monotonic()
    test_cancel_on_the_card_stops_the_download()
    test_closing_the_window_mid_fetch_stops_it()
    test_the_demo_button_after_a_cancel_starts_a_clean_fetch()
    test_the_demo_finished_as_you_cancelled_says_so()
    test_a_click_right_after_cancel_is_not_refused()
    test_quitting_mid_fetch_exits_the_process()
    print(f"\n6 demo-cancel tests passed in {time.monotonic() - t0:.1f} s")
