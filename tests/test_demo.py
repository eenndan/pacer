"""Demo-download resolution (fix/demo-download-timeout): the fetch must be bounded, atomic, and
keep only the published file.

studio.demo is pacer-free and Qt-free (pure path resolution + a urllib fetch), so this stubs
urlopen and never touches the network. It pins: the fetch passes a FINITE TIMEOUT (a stalled TCP
must not hang the UI thread — the bug being fixed); a success streams to <dest>.part then renames to
<dest> with no leftover; a failure (timeout, or bytes that are not the pinned sha256) returns False,
removes the .part, and leaves no cache hit; a cancel or a stall stops the fetch PART-WAY, with the
same nothing-left-behind (the window side: tests/test_demo_cancel.py); and CI's reachability step
runs this same fetch rather than a copy of its URL. The demo itself (synthetic, opened in the real window) is
tests/test_demo_session.py. Run:  python tests/test_demo.py
"""
import hashlib
import http.client
import io
import logging
import os
import re
import socket
import sys
import tempfile
import threading
import time
import urllib.request

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)

from studio import demo  # noqa: E402


class _FakeResp(io.BytesIO):
    """A urlopen() context-manager stand-in over in-memory bytes."""

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()
        return False


def test_download_passes_a_finite_timeout_and_is_atomic():
    """Success path: urlopen is called WITH a finite timeout (the fix), the body streams to dest,
    and no .part is left behind."""
    seen = {}

    def fake_urlopen(url, timeout=None):
        seen["url"], seen["timeout"] = url, timeout
        return _FakeResp(b"MP4-BYTES")

    orig = urllib.request.urlopen
    urllib.request.urlopen = fake_urlopen
    try:
        with tempfile.TemporaryDirectory() as d:
            dest = os.path.join(d, "demo", "clip.mp4")
            assert demo._try_download_demo(dest, url="http://example/clip.mp4",
                                           sha256=hashlib.sha256(b"MP4-BYTES").hexdigest()) is True
            # the regression guard: a finite, positive timeout is always passed
            assert isinstance(seen["timeout"], (int, float)) and seen["timeout"] > 0, seen
            with open(dest, "rb") as f:
                assert f.read() == b"MP4-BYTES"
            assert not os.path.exists(dest + ".part")   # atomic: no leftover partial
    finally:
        urllib.request.urlopen = orig
    print("ok demo download: finite timeout passed + atomic rename, no .part")


def test_download_timeout_degrades_and_leaves_no_partial():
    """A stalled connection (socket.timeout) returns False, removes the .part, and creates no dest —
    so resolve_demo_recording falls back to the empty welcome instead of a bogus cache hit."""
    def fake_urlopen(url, timeout=None):
        raise TimeoutError("timed out")

    orig = urllib.request.urlopen
    urllib.request.urlopen = fake_urlopen
    try:
        with tempfile.TemporaryDirectory() as d:
            dest = os.path.join(d, "demo", "clip.mp4")
            assert demo._try_download_demo(dest, url="http://example/clip.mp4") is False
            assert not os.path.exists(dest)
            assert not os.path.exists(dest + ".part")
    finally:
        urllib.request.urlopen = orig
    print("ok demo timeout: degrades to False, no partial file")


def test_a_download_that_is_not_the_published_demo_is_refused():
    """The fetch keeps ONLY the pinned file: bytes with another sha256 — a truncated body, an error
    page served as 200, a different upload at the URL — return False and leave no cache hit and no
    .part, exactly like a timeout. With no `sha256` argument the pin is `_DEMO_SHA256`."""
    orig = urllib.request.urlopen
    urllib.request.urlopen = lambda url, timeout=None: _FakeResp(b"NOT-THE-DEMO")
    try:
        with tempfile.TemporaryDirectory() as d:
            dest = os.path.join(d, "demo", "clip.mp4")
            for kw in ({}, {"sha256": hashlib.sha256(b"MP4-BYTES").hexdigest()}):
                assert demo._try_download_demo(dest, url="http://example/clip.mp4", **kw) is False, kw
                assert not os.path.exists(dest) and not os.path.exists(dest + ".part"), kw
    finally:
        urllib.request.urlopen = orig
    assert re.fullmatch(r"[0-9a-f]{64}", demo._DEMO_SHA256), demo._DEMO_SHA256
    print("ok demo download: a file that is not the pinned demo is refused, nothing cached")


def test_a_cached_older_demo_is_not_the_pinned_one():
    """The cache is trusted by EXISTENCE (`_resolve_local` hashes nothing — a hash of 11 MB on every
    launch would be the price), so it is versioned by the pinned tag instead. Until demo-data-v2 it
    was one path, `<app-support>/demo/pacer-synthetic-demo.mp4`: every machine that had run `--demo`
    on v1 would have gone on opening v1 after the re-pin, with the welcome button offering it. A copy
    at that old path, or under an older tag, must resolve to nothing; the pinned tag's copy is found,
    under the same file name (the window title says "synthetic" from it)."""
    orig_dir, orig_env = demo._app_support_dir, os.environ.pop("PACER_DEMO_MP4", None)
    try:
        with tempfile.TemporaryDirectory() as d:
            demo._app_support_dir = lambda: d
            older = [os.path.join(d, "demo", "pacer-synthetic-demo.mp4"),          # v1's cache
                     os.path.join(d, "demo", "demo-data-v1", "pacer-synthetic-demo.mp4")]
            for path in older:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "wb") as f:
                    f.write(b"AN-OLDER-DEMO")
                got = demo.resolve_demo_recording(allow_download=False)
                assert got is None, f"an older pre-release's demo opened as the pinned one: {got}"
                assert demo.demo_available() is False, f"the welcome would offer {path}"
            pinned = demo.demo_cache_path()
            want = os.path.join(d, "demo", demo._DEMO_TAG, "pacer-synthetic-demo.mp4")
            assert pinned == want, (pinned, want)
            os.makedirs(os.path.dirname(pinned), exist_ok=True)
            with open(pinned, "wb") as f:
                f.write(b"THE-PINNED-DEMO")
            assert demo.resolve_demo_recording(allow_download=False) == pinned
            assert demo.demo_available() is True
    finally:
        demo._app_support_dir = orig_dir
        if orig_env is not None:
            os.environ["PACER_DEMO_MP4"] = orig_env
    print("ok demo cache: an older demo's copy is never the pinned one")


# QA3C-MIRROR-SECRET: a dev mirror URL as PACER_DEMO_URL may carry a user:password@ or a signed
# query, and the fetch logs where it goes. (url, what the "downloading" line names) — literals.
# The secret is "s3cret", or "s3cr%40t", which urllib quotes percent-decoded as "s3cr@t".
_SECRETS = ("s3cret", "s3cr%40t", "s3cr@t")
_CREDENTIALED = (
    ("https://dev:s3cret@mirror.example.test/demo/pacer-demo.mp4",
     "https://mirror.example.test/demo/pacer-demo.mp4"),
    ("http://dev:s3cret@/pacer-demo.mp4", "http:///pacer-demo.mp4"),
    ("http://dev:s3cret@localhost:8765/pacer-demo.mp4", "http://localhost:8765/pacer-demo.mp4"),
    ("https://dev:s3cr%40t@mirror.example.test/pacer-demo.mp4",
     "https://mirror.example.test/pacer-demo.mp4"),
    ("//dev:s3cret@mirror.example.test/pacer-demo.mp4", "//mirror.example.test/pacer-demo.mp4"),
    ("https://mirror.example.test/pacer-demo.mp4?X-Amz-Signature=s3cret",
     "https://mirror.example.test/pacer-demo.mp4"),
    ("http://dev:s3cret@[abc]/pacer-demo.mp4", "a malformed URL"),
)


def test_the_session_log_never_carries_a_mirrors_credentials():
    """EVAL-3 (qa-w3c): the fetch logged `downloading … from <the URL>` whole, user:password@
    included, into the session log — and its failure line quoted http.client's own message,
    "nonnumeric port: 's3cret@mirror.example.test'", which carries the password too (urllib reads
    the userinfo as host:port, so a credentialed mirror can never be fetched; only its leak was
    real). Every record of a fetch from each credentialed mirror is held password-free, and the
    "downloading" line still names where the fetch went: scheme, host[:port] and path.

    urlopen is an OFFLINE stand-in that runs urllib's real parsing — `Request(url)`, then
    `http.client.HTTPConnection(host)`, whose constructor raises the "nonnumeric port" and opens no
    socket — so each failure text is the one urllib really produces, and a real urlopen (which a
    proxy variable would send to the network) is never called."""
    import http.client
    import logging

    raw = []

    def parse_only_urlopen(url, timeout=None):
        try:
            req = urllib.request.Request(url)
            if req.type in ("http", "https"):
                http.client.HTTPConnection(req.host, timeout=timeout)
        except Exception as exc:
            raw.append(str(exc))
            raise
        raise OSError("offline stand-in: no socket opened")

    class Grab(logging.Handler):
        def __init__(self):
            super().__init__(logging.DEBUG)
            self.lines = []

        def emit(self, record):
            self.lines.append(record.getMessage())

    grab, logger = Grab(), logging.getLogger("studio.demo")
    old_level, orig = logger.level, urllib.request.urlopen
    logger.addHandler(grab)
    logger.setLevel(logging.DEBUG)
    urllib.request.urlopen = parse_only_urlopen
    try:
        with tempfile.TemporaryDirectory() as d:
            for url, shown in _CREDENTIALED:
                grab.lines.clear()
                assert demo._try_download_demo(os.path.join(d, "clip.mp4"), url=url) is False, url
                leaked = [ln for ln in grab.lines if any(s in ln for s in _SECRETS)]
                assert not leaked, f"{url}: the session log got the mirror's secret: {leaked}"
                assert any(f"from {shown} …" in ln for ln in grab.lines), (url, grab.lines)
    finally:
        urllib.request.urlopen = orig
        logger.removeHandler(grab)
        logger.setLevel(old_level)
    # The failure path was really exercised: urllib's own messages quoted the password — raw,
    # percent-decoded, and inside a scheme-less URL — so the check above held real leaks shut
    # rather than passing on messages that never had one.
    quoted = {s for m in raw for s in _SECRETS if s in m}
    assert {"s3cret", "s3cr@t"} <= quoted, raw
    for url, shown in _CREDENTIALED:
        assert (demo.shown_url(url) or "a malformed URL") == shown, (url, demo.shown_url(url))
    print("ok demo log: no mirror's password or signed query reaches the session log "
          f"({len(_CREDENTIALED)} mirrors; urllib's own failure text quoted a secret "
          f"{sum(any(s in m for s in _SECRETS) for m in raw)}×)")


# ---------------------------------------------------------------- stopping the fetch part-way
# The fetch used to be one loop of blocking reads with nothing to look at between them: the card's
# Cancel stopped only the WAITING (the download ran on to the end) and a closing window waited it
# out. These drive `_try_download_demo`'s `cancel` and `stall_s` with in-memory responses — no
# socket, no port, nothing fetched. On main each one fails on the `cancel=` / `stall_s=` argument
# the fetch did not take: there was nothing a caller could hand it to stop it.

# The longest a stand-in read or open blocks: well past every bound these tests expect, short enough
# that a fetch which never gives up fails its timing assertion by name within seconds.
_BLOCK_S = 3.0


class _Chunks:
    """A urlopen() stand-in serving `n` chunks of 64 KiB, counting reads; `on_read(i)` runs before
    the i-th read returns (the test's hook to cancel mid-download, with no timer)."""

    def __init__(self, n, on_read=None):
        self.n, self.reads, self.on_read = n, 0, on_read

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, _size=-1):
        if self.reads >= self.n:
            return b""
        self.reads += 1
        if self.on_read is not None:
            self.on_read(self.reads)
        return bytes([self.reads % 256]) * 65536


class _Blocked:
    """A urlopen() stand-in whose read does not return until `release` is set (a stalled connection
    the socket timeout has not noticed yet) — or `_BLOCK_S` passes, so a fetch that fails to give up
    on it ends a test with a named assertion instead of hanging it. `entered` says the read is in
    progress."""

    def __init__(self, release, entered, on_enter=None):
        self.release, self.entered, self.on_enter = release, entered, on_enter

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, _size=-1):
        self.entered.set()
        if self.on_enter is not None:
            self.on_enter()
        self.release.wait(_BLOCK_S)
        return b""


def _with_urlopen(fake, fn):
    orig = urllib.request.urlopen
    urllib.request.urlopen = fake
    try:
        return fn()
    finally:
        urllib.request.urlopen = orig


def _reader_gone(deadline_s=2.0):
    """Wait (bounded) for the fetch's reader thread to end, so a test can show it did no harm after
    the call returned."""
    end = time.monotonic() + deadline_s
    while time.monotonic() < end:
        if not any(t.name == "demo-fetch" for t in threading.enumerate()):
            return True
        time.sleep(0.01)
    return False


def test_a_cancel_between_chunks_stops_the_download_and_leaves_nothing():
    """Cancel after the 3rd of 200 chunks: the read loop stops (it does not run on to the end),
    the call returns False, the partial temp is removed and nothing reaches the cache."""
    cancel = threading.Event()
    resp = _Chunks(200, on_read=lambda i: cancel.set() if i == 3 else None)
    with tempfile.TemporaryDirectory() as d:
        dest = os.path.join(d, "demo", "clip.mp4")
        ok = _with_urlopen(lambda url, timeout=None: resp,
                           lambda: demo._try_download_demo(dest, url="http://stand-in/x.mp4",
                                                           cancel=cancel))
        assert ok is False
        assert _reader_gone(), "the reader thread did not stop after the cancel"
        assert resp.reads <= 4, f"the download ran on after Cancel: {resp.reads} of 200 chunks read"
        assert os.listdir(os.path.dirname(dest)) == [], os.listdir(os.path.dirname(dest))
    print(f"ok demo cancel: stopped after {resp.reads} of 200 chunks, no temp, no cache")


def test_a_cancel_reaches_a_read_that_is_blocked():
    """The read is stuck (no byte arriving) when Cancel comes: the call still returns within a
    poll, the temp is gone — and the reader, released later, never brings it back or renames
    anything into the cache."""
    cancel, release, entered = threading.Event(), threading.Event(), threading.Event()
    daemon = []

    def on_enter():
        # The reader MUST be a daemon thread: a stopped reader may still be stuck in a read like
        # this one when the app quits, and a non-daemon thread would hold the exit until it ends.
        daemon.append(threading.current_thread().daemon)
        cancel.set()

    resp = _Blocked(release, entered, on_enter=on_enter)
    with tempfile.TemporaryDirectory() as d:
        dest = os.path.join(d, "demo", "clip.mp4")
        t0 = time.monotonic()
        try:
            ok = _with_urlopen(lambda url, timeout=None: resp,
                               lambda: demo._try_download_demo(dest, url="http://stand-in/x.mp4",
                                                               cancel=cancel, stall_s=30.0))
            took = time.monotonic() - t0
        finally:
            release.set()
        assert entered.is_set() and ok is False
        assert daemon == [True], f"the reader thread is not a daemon: {daemon}"
        assert took < 1.0, f"a blocked read held the cancelled fetch for {took:.2f} s"
        assert _reader_gone(), "the released reader did not end"
        assert os.listdir(os.path.dirname(dest)) == [], os.listdir(os.path.dirname(dest))
    print(f"ok demo cancel: a blocked read is left behind in {took:.2f} s, nothing written")


def test_a_stalled_fetch_ends_at_the_stall_bound_with_its_reason_logged():
    """No byte for `stall_s` — in the read, or before the first one (urlopen itself stuck, as a
    name lookup can be: no socket timeout bounds it) — ends the fetch as failed, logged as a stall,
    with nothing left behind. The window then says the existing DEMO_UNAVAILABLE_MESSAGE ("check
    the connection"). The real bound is `_DEMO_TIMEOUT_S`; a tiny one is injected here."""
    records = []

    class _Grab(logging.Handler):
        def emit(self, record):
            records.append(record.getMessage())

    grab = _Grab()
    demo._log.addHandler(grab)
    try:
        for where in ("read", "urlopen"):
            release, entered = threading.Event(), threading.Event()
            resp = _Blocked(release, entered)

            def opener(url, timeout=None, where=where, resp=resp, release=release):
                if where == "urlopen":
                    release.wait(_BLOCK_S)
                return resp

            with tempfile.TemporaryDirectory() as d:
                dest = os.path.join(d, "demo", "clip.mp4")
                t0 = time.monotonic()
                try:
                    ok = _with_urlopen(opener, lambda dest=dest: demo._try_download_demo(
                        dest, url="http://stand-in/x.mp4", stall_s=0.3))
                    took = time.monotonic() - t0
                finally:
                    release.set()
                assert ok is False, where
                assert 0.3 <= took < 1.5, (where, took)
                assert _reader_gone(), where
                assert os.listdir(os.path.dirname(dest)) == [], (where, os.listdir(os.path.dirname(dest)))
            assert any("stalled: no data for 0.3 s" in m for m in records), (where, records)
            records.clear()
    finally:
        demo._log.removeHandler(grab)
    assert demo._DEMO_TIMEOUT_S == 15.0, demo._DEMO_TIMEOUT_S
    print("ok demo stall: no byte for the bound -> failed as a stall, in the read and before it")


def _trickling_opener(body, piece, gap_s, stop_after=None):
    """A urlopen() stand-in answering with a REAL http.client.HTTPResponse over an AF_UNIX
    socketpair (no port, no network): the headers, then `body` in `piece`-byte sends `gap_s` apart
    — or only the first `stop_after` pieces, then silence with the connection held open (until
    `_BLOCK_S`). A real response matters: `HTTPResponse.read(n)` waits for all n bytes, which an
    in-memory stand-in never does. Returns (opener, release) — set `release` to end the server."""
    release = threading.Event()

    def opener(url, timeout=None):
        a, b = socket.socketpair()
        a.settimeout(timeout)

        def serve():
            try:
                b.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: %d\r\n\r\n" % len(body))
                for n, i in enumerate(range(0, len(body), piece)):
                    if stop_after is not None and n >= stop_after:
                        release.wait(_BLOCK_S)
                        break
                    if release.wait(gap_s):
                        break
                    b.sendall(body[i:i + piece])
            except OSError:
                pass
            finally:
                b.close()

        threading.Thread(target=serve, daemon=True).start()
        resp = http.client.HTTPResponse(a)
        resp.begin()
        return resp

    return opener, release


def test_a_slow_download_that_keeps_receiving_is_never_cut_off():
    """A slow but LIVE connection: 2 KiB every 0.1 s, so no gap comes near the 1 s stall bound,
    while one 64 KiB read would take longer than it (the whole 28 KiB body takes 1.4 s). It must be
    kept and verified. The PR's first version read whole 64 KiB chunks and called this "no data
    for 1 s" (the reviewer's socketpair probe); main, bounded per receive, kept it. Then the same
    trickle STOPPING for the bound ends as a stall."""
    body = os.urandom(28 * 1024)
    want = hashlib.sha256(body).hexdigest()
    records = []

    class _Grab(logging.Handler):
        def emit(self, record):
            records.append(record.getMessage())

    grab = _Grab()
    demo._log.addHandler(grab)
    try:
        with tempfile.TemporaryDirectory() as d:
            dest = os.path.join(d, "demo", "clip.mp4")
            opener, release = _trickling_opener(body, 2048, 0.1)
            t0 = time.monotonic()
            try:
                ok = _with_urlopen(opener, lambda: demo._try_download_demo(
                    dest, url="http://stand-in/x.mp4", sha256=want, stall_s=1.0))
            finally:
                release.set()
            took = time.monotonic() - t0
            assert ok is True, f"a live trickle was cut off after {took:.2f} s: {records}"
            with open(dest, "rb") as f:
                assert f.read() == body
            os.remove(dest)

            opener, release = _trickling_opener(body, 2048, 0.05, stop_after=3)
            t1 = time.monotonic()
            try:
                ok = _with_urlopen(opener, lambda: demo._try_download_demo(
                    dest, url="http://stand-in/x.mp4", sha256=want, stall_s=0.5))
            finally:
                release.set()
            stalled = time.monotonic() - t1
            assert ok is False and 0.5 <= stalled < 2.5, (ok, stalled)
            assert any("stalled: no data for 0.5 s" in m for m in records), records
            assert os.listdir(os.path.dirname(dest)) == [], os.listdir(os.path.dirname(dest))
    finally:
        demo._log.removeHandler(grab)
    print(f"ok demo: a live 2 KiB/0.1 s trickle kept in {took:.2f} s (bound 1 s); "
          f"stopped, it ends as a stall in {stalled:.2f} s")


def test_a_stoppable_fetch_keeps_a_complete_file_byte_for_byte_and_refuses_a_truncated_one():
    """With a cancel event handed in and never set, the success path is the one it always was: a
    complete multi-chunk body is kept with identical bytes and no temp; the same body cut short is
    refused by the sha256 and leaves no cache hit."""
    body = b"".join(bytes([i % 256]) * 65536 for i in range(1, 8)) + b"tail"
    want = hashlib.sha256(body).hexdigest()
    with tempfile.TemporaryDirectory() as d:
        dest = os.path.join(d, "demo", "clip.mp4")
        for served, kept in ((body[:-70000], False), (body, True)):
            ok = _with_urlopen(lambda url, timeout=None, served=served: _FakeResp(served),
                               lambda: demo._try_download_demo(
                                   dest, url="http://stand-in/x.mp4", sha256=want,
                                   cancel=threading.Event()))
            assert ok is kept, (len(served), ok)
            assert os.listdir(os.path.dirname(dest)) == (["clip.mp4"] if kept else []), kept
        with open(dest, "rb") as f:
            assert f.read() == body
    print("ok demo: a stoppable fetch keeps the complete file byte for byte, refuses a cut one")


def test_ci_checks_the_fetch_the_app_makes():
    """CI's non-blocking "demo asset" step used to probe its OWN copy of the URL ("keep in sync"),
    which is how a check can go on passing for a URL the app no longer fetches. It now runs the
    app's own `_try_download_demo` — URL, timeout and checksum — so it cannot drift from `--demo`."""
    with open(os.path.join(_REPO, ".github", "workflows", "ci.yml"), encoding="utf-8") as f:
        ci = f.read()
    start = ci.index("- name: Demo asset reachable")
    step = ci[start:ci.index("- name:", start + 1)] if "- name:" in ci[start + 1:] else ci[start:]
    assert "continue-on-error: true" in step, "the demo check must stay non-blocking"
    assert "demo._try_download_demo(" in step, "the demo check does not run the app's own fetch"
    assert "releases/download" not in step, "the demo check carries its own copy of the URL"
    print("ok CI's demo check runs the app's own fetch")


if __name__ == "__main__":
    test_download_passes_a_finite_timeout_and_is_atomic()
    test_download_timeout_degrades_and_leaves_no_partial()
    test_a_download_that_is_not_the_published_demo_is_refused()
    test_a_cached_older_demo_is_not_the_pinned_one()
    test_the_session_log_never_carries_a_mirrors_credentials()
    test_a_cancel_between_chunks_stops_the_download_and_leaves_nothing()
    test_a_cancel_reaches_a_read_that_is_blocked()
    test_a_stalled_fetch_ends_at_the_stall_bound_with_its_reason_logged()
    test_a_slow_download_that_keeps_receiving_is_never_cut_off()
    test_a_stoppable_fetch_keeps_a_complete_file_byte_for_byte_and_refuses_a_truncated_one()
    test_ci_checks_the_fetch_the_app_makes()
    print("\n11 demo tests passed")
