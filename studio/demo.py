"""Demo recording resolution for `python -m studio --demo` and the welcome screen's demo button.

The clips bundled inside the .app (3rdparty/gpmf-parser/samples) are tiny GoPro test clips with NO
real laps (Session reports 0 valid laps on them) — fine as a "the app launched" smoke fixture, but
they show nothing in the lap table / delta plots, so a first-run user sees an empty studio.

`--demo` instead loads the DEMO SESSION: a SYNTHETIC recording — generated, not filmed — of a
simulated kart lapping a fictional circuit, written by `studio/dev/make_demo.py` (`pixi run
make-demo`). No person, kart, place or camera footage is in it, and its picture says so on every
frame. The circuit is a built-in track, so the session opens with VERIFIED timing: laps, corners,
the ideal lap and a ranked Coaching page with nobody's footage but its own. The file (about 11 MB,
`_DEMO_BYTES`) is deliberately NOT committed to the repo, so it is resolved at runtime in this order:

  1. PACER_DEMO_MP4 env var      — an explicit path (a dev who already has a recording; also the
     test seam).
  2. a cached copy under <app-support>/pacer/demo/<_DEMO_TAG>/ — downloaded once, reused forever.
     The cache is per TAG: a copy of an older demo (fetched from an older pre-release) is never
     found again, so a re-pinned demo cannot hide behind one.
  3. a one-time download of the pinned asset on the pinned demo-data pre-release (`_DEMO_TAG`)
     into that cache (best-effort), kept only if its sha256 is `_DEMO_SHA256`. PACER_DEMO_URL
     overrides the URL (a mirror of the same file: the checksum still applies).

If none resolve (offline first run, no env, download failed) `resolve_demo_recording` returns None
and the caller falls back to the normal empty welcome state — the app still launches, and its demo
button (on every welcome screen) is the retry.

PACER-FREE: pure path resolution + a best-effort urllib fetch. No Qt, no pacer, so it is unit
testable with the network stubbed.
"""

from __future__ import annotations

import hashlib
import logging
import os
import threading
import time
from urllib.parse import unquote, urlsplit, urlunsplit

from . import app_support

_log = logging.getLogger(__name__)

# The pinned demo asset: `pixi run make-demo`'s single-chapter synthetic session, attached to the
# `_DEMO_TAG` pre-release — kept OUT of the git tree on purpose (see docs/PACKAGING.md "Demo
# data"). Override with PACER_DEMO_URL for a local mirror. A download is kept only if it is THIS
# file, byte for byte: a truncated fetch, or anything else answering at the URL, must never open
# as the demo. Re-publishing a changed demo means a NEW tag (an older one stays up: older clones
# pin it) and moving the three pins below together, with `make_demo.PUBLISHED_LAP_MS`. Since v2
# the demo carries one planted habit at C1 (`make_demo.DEMO_HABIT`): its debrief has a call to make.
_DEMO_TAG = "demo-data-v2"
_DEMO_URL = f"https://github.com/eenndan/pacer/releases/download/{_DEMO_TAG}/pacer-demo.mp4"
_DEMO_SHA256 = "d769608b1d8a4f48e93829ce024af9beb4ab9a2d84c15322d4ce5735676069ca"
# ...and its size, which the sha fixes: what the download line tells a first `--demo` it is waiting
# for, and the "about N MB" the public pages quote (tests/test_landing_page.py holds them to it).
_DEMO_BYTES = 11_130_046
# The CACHE's name, which is what the window title shows for a non-GoPro file: it says what the
# recording is, so the title bar keeps saying so while the video pane is collapsed.
_DEMO_FILENAME = "pacer-synthetic-demo.mp4"
# Bound every socket op of the demo fetch so a stalled/half-open TCP connection can't hang the UI
# thread forever (urlretrieve took no timeout; urlopen does). Applies per connect/read, not total.
# It is ALSO the stall bound of the fetch as a whole (`_try_download_demo`): 15 s in which no byte
# arrives — before the first one (name lookup, which ignores socket timeouts, connect, TLS, the
# release's redirect) or between two receives — ends the fetch as failed. One number for both,
# because it is the same promise: no wait of more than 15 s with nothing coming in. A slow download
# that keeps delivering is never cut off: the clock is reset by every receive, however small
# (`read1`), not by a whole 64 KiB chunk — which on a connection under ~35 kbit/s takes longer.
_DEMO_TIMEOUT_S = 15.0
# How often the fetch's caller looks at its cancel event and the stall clock while the read runs.
_DEMO_POLL_S = 0.1


def download_mb() -> int:
    """The pinned demo's size in whole MB (`_DEMO_BYTES`, rounded): what the welcome's demo
    button ("… · N MB download") and the one-time download line say a first click will fetch. Derived, never typed — the
    sha fixes the bytes, and a re-pin moves this with them."""
    return round(_DEMO_BYTES / 1e6)


def download_url() -> str:
    """The URL a fetch goes to now: PACER_DEMO_URL (dev-only, a mirror of the same file — the
    checksum still applies) or the pinned asset's. One function, read by the fetch and by the "Get
    demo" tooltip that says where the click goes, so the two cannot name different places."""
    return os.environ.get("PACER_DEMO_URL") or _DEMO_URL


# A mirror URL may carry a user:password@ (or a signed query) even though the fetch can never use
# it: urllib's http(s) handlers send no userinfo — they read "user:pass@host" as host:port and fail
# ("nonnumeric port"), or look "user@host" up as a host name — so a credentialed mirror never works
# and none is supported. What it can still do is leak, so nothing shows or logs a mirror URL whole:
# the tooltip and the download line go through `shown_url`, a failure's text through `_unsecret`.
def shown_url(url: str) -> str | None:
    """`url` as Pacer may show or log it: scheme, host[:port] and path, never its user:password@,
    nor a query or fragment (where a signed mirror URL keeps its token). None when it does not
    parse (a malformed bracketed host), so a caller names it without echoing it."""
    try:
        parts = urlsplit(url)   # ValueError on an unclosed or invalid bracketed host
    except ValueError:
        return None
    return urlunsplit((parts.scheme, parts.netloc.rpartition("@")[2], parts.path, "", ""))


def _unsecret(text: str, url: str) -> str:
    """`text` with `url`'s user:password@, its password and its query cut out wherever they are
    quoted, raw or percent-decoded: http.client's "nonnumeric port: 's3cret@host'" quotes the
    password (decoded first: "p%40ss" is quoted as "p@ss"), and urllib's "unknown url type" quotes
    a scheme-less URL whole. Found without parsing the host, so a malformed URL that `shown_url`
    refuses still gives its secrets up."""
    authority = url.partition("//")[2]
    for end in "/?#":
        authority = authority.partition(end)[0]
    userinfo = authority.rpartition("@")[0]
    found = (userinfo, userinfo.partition(":")[2], url.partition("?")[2].partition("#")[0])
    for secret in sorted({s for f in found if f for s in (f, unquote(f))}, key=len, reverse=True):
        text = text.replace(secret, "…")
    return text


def _app_support_dir() -> str:
    """macOS app-support dir for pacer (~/Library/Application Support/pacer). A separate seam from
    library._app_support_dir so a test can divert the demo cache without touching the library.
    Resolves through ``app_support.resolve`` like every store."""
    return app_support.resolve()


def demo_cache_path() -> str:
    """Absolute path the demo recording is cached at (<app-support>/pacer/demo/<_DEMO_TAG>/<file>).
    Per tag, because the cache is trusted by EXISTENCE (`_resolve_local` hashes nothing): one
    shared path would keep opening whichever demo the machine fetched first. An older tag's copy
    is left where it is, unused. Does NOT create the directory — the fetch makes it lazily."""
    return os.path.join(_app_support_dir(), "demo", _DEMO_TAG, _DEMO_FILENAME)


def is_demo(paths) -> bool:
    """Whether `paths` is the synthetic demo, at either place `resolve_demo_recording` finds it:
    the env override and the app-support cache. The cache is matched as its whole folder,
    <app-support>/demo/: an older tag's copy (`demo_cache_path` leaves it where it is) is the demo
    too, so opening it by hand keeps nothing either.

    Here, Qt-free and pacer-free, because the stores that must keep nothing for the demo sit on
    both sides of the layering: the window's (Library row, marks, focus list) and the loader's
    (its saved start/finish line and the user's saved circuits, `Session.restore_saved_timing_lines`
    and `load.load_recording`)."""
    env = os.environ.get("PACER_DEMO_MP4")
    cache = os.path.dirname(os.path.dirname(os.path.abspath(demo_cache_path())))
    return any((env and p == os.path.abspath(env)) or p.startswith(cache + os.sep)
               for p in map(os.path.abspath, paths))


def _try_download_demo(dest: str, url: str | None = None, sha256: str | None = None,
                       cancel: threading.Event | None = None,
                       stall_s: float = _DEMO_TIMEOUT_S) -> bool:
    """Best-effort download of the demo recording to `dest`: network/IO failures are swallowed and
    return False. Writes to a temp sibling then renames so a half-download never looks like a valid
    cache hit — and renames only a file whose sha256 is `sha256` (default: the pinned asset's).

    STOPPABLE. Setting `cancel` (the welcome card's Cancel, a closing window) ends the fetch within
    `_DEMO_POLL_S`: its temp is removed, nothing reaches `dest`, and it returns False. So does
    `stall_s` without a byte arriving (`_DEMO_TIMEOUT_S`). It used to be one loop of blocking reads
    on the caller's thread with nothing to look at between them: Cancel only stopped the window
    WAITING for it, and a closing window waited the drain's full 60 s for a slow download, then
    destroyed its still-running QThread (exit 134).

    WHY THE READ RUNS ON A THREAD OF ITS OWN rather than with a short socket timeout to poll on: a
    timed-out read cannot be resumed — the socket's file object refuses every later read ("cannot
    read from timed out object") — so a timeout short enough to notice a Cancel promptly would end
    any download whose bytes paused for that long. And name lookup is not bounded by a socket
    timeout at all. So a daemon thread reads (still checking the stop flag between chunks, still
    bounded per socket op by `_DEMO_TIMEOUT_S`), and this caller polls. A stopped reader can
    outlive this call by at most one blocked op, writing into a temp that is already unlinked, and
    can never rename it into the cache: the rename and the stop are taken under one lock, and the
    temp is removed only here, before this returns — so the next fetch, which can start only once
    this one has returned, opens a fresh file at the same name."""
    import urllib.request

    url = url or download_url()
    want = sha256 or _DEMO_SHA256
    folder = os.path.dirname(dest)
    os.makedirs(folder, exist_ok=True)
    # A first `--demo` blocks here before any window exists, so say what is happening and how
    # much of it there is — and this is the app's one network fetch, so the session log
    # records where it went (and never a mirror's credentials: `shown_url`).
    _log.info("downloading the synthetic demo session, once (%s MB) from %s …",
              download_mb(), shown_url(url) or "a malformed URL")
    # Opened HERE, not by the reader: a reader that is stopped before it gets that far must not
    # create the file after this call has removed it.
    tmp = dest + ".part"
    try:
        out = open(tmp, "wb")  # noqa: SIM115 — closed by the reader's `with`
    except OSError as exc:
        _log.warning("demo download failed (%s); launching the empty welcome state", exc)
        return False
    stop = threading.Event()        # set by THIS caller only, when it gives up on the reader
    done = threading.Event()
    rename = threading.Lock()       # "not stopped, so rename" vs "stop": never both
    seen = {"at": time.monotonic(), "error": None, "kept": False}

    def cancelled() -> bool:
        return cancel is not None and cancel.is_set()

    def stopped() -> bool:
        return stop.is_set() or cancelled()

    def read():
        try:
            digest = hashlib.sha256()
            # urlopen (unlike urlretrieve) takes a timeout, so each socket op of a stalled
            # connection fails instead of blocking forever.
            with out, urllib.request.urlopen(url, timeout=_DEMO_TIMEOUT_S) as resp:  # noqa: S310
                # read1, not read: HTTPResponse.read(n) waits for all n bytes (or the end), so a
                # slow but live connection would look silent for as long as a chunk takes to fill
                # and be cut off as a stall. read1 returns what has arrived, one receive at a time.
                receive = getattr(resp, "read1", None) or resp.read
                while not stopped():
                    chunk = receive(1 << 16)
                    if not chunk:
                        break
                    digest.update(chunk)
                    out.write(chunk)
                    seen["at"] = time.monotonic()
            if stopped():
                return
            if digest.hexdigest() != want:
                raise ValueError(f"not the published demo (sha256 {digest.hexdigest()}, "
                                 f"expected {want})")
            with rename:
                if not stopped():
                    os.replace(tmp, dest)
                    seen["kept"] = True
        except Exception as exc:  # noqa: BLE001 — network / IO / timeout: reported below
            seen["error"] = exc
        finally:
            done.set()

    threading.Thread(target=read, name="demo-fetch", daemon=True).start()
    why = None
    while not done.wait(_DEMO_POLL_S):
        if cancelled():
            why = "cancelled"
        elif time.monotonic() - seen["at"] > stall_s:
            why = f"stalled: no data for {stall_s:g} s"
        else:
            continue
        with rename:
            if not seen["kept"]:
                stop.set()
        break
    if seen["kept"]:
        return os.path.isfile(dest)
    if why is None and cancelled():     # the reader saw the cancel first, between two chunks
        why = "cancelled"
    if why is not None:
        _log.warning("demo download %s; launching the empty welcome state", why)
    else:   # network / IO / timeout / not the pinned file — degrade to the empty welcome state
        _log.warning("demo download failed (%s); launching the empty welcome state",
                     _unsecret(str(seen["error"]), url))
    try:
        os.remove(tmp)
    except OSError:
        pass
    return False


def _resolve_local() -> str | None:
    """The OFFLINE half of the resolution order — the env var, then the cache — or None.

    Its own function because two callers want exactly this and only this: `resolve_demo_recording`
    before it considers the network, and `demo_available` (which must never reach it). Keeping it
    separate also means a test that stands in for the WORKER's resolve — the suite monkeypatches
    `resolve_demo_recording` to make a fetch slow, or to fail it — does not thereby decide whether
    the UI offers the button, which is a different question answered from the real filesystem."""
    env = os.environ.get("PACER_DEMO_MP4")
    if env and os.path.isfile(env):
        return env
    cached = demo_cache_path()
    return cached if os.path.isfile(cached) else None


def resolve_demo_recording(allow_download: bool = True,
                           cancel: threading.Event | None = None) -> str | None:
    """Resolve a demo recording PATH for `--demo`, or None if unavailable (then the caller opens
    the normal empty state). Order: PACER_DEMO_MP4 env -> the local cache -> a one-time download
    (when `allow_download`). `allow_download=False` makes this a pure, offline path lookup (the test
    path). Setting `cancel` stops the download part-way (`_try_download_demo`): None comes back."""
    local = _resolve_local()
    if local is not None:
        return local
    cached = demo_cache_path()
    if allow_download and _try_download_demo(cached, cancel=cancel):
        return cached
    return None


def demo_available() -> bool:
    """Is there a demo recording ON THIS MACHINE, RIGHT NOW, that a click could open?

    This decides what the welcome screen's demo button SAYS — "Open the demo (synthetic
    session)" when it is, "… · N MB download" (`download_mb`) when the click will download it — and it is deliberately the OFFLINE half
    of `resolve_demo_recording`: the env var or the cache, no network. Two reasons, both about not
    lying to the first-touch screen:

      * IT WAS BORN AS A GATE, WHEN THE THIRD STEP WAS A PROMISE NOBODY KEPT. `_DEMO_URL` pointed
        at a release asset that was never published, so on a machine with neither the env var nor
        a cache the button could only ever end at "Demo clip unavailable…", and it was hidden
        there. Once the synthetic demo WAS published (`_DEMO_TAG`), hiding it left a fresh launch
        with one action and no mention of a demo (LEFT-24), so the gate became a label: the
        button always exists, and says whether its click fetches.
      * A REACHABILITY PROBE IS NOT FREE AND NOT HONEST EITHER. Asking the network whether the asset
        exists means a blocking HEAD (or a worker + a button that changes its mind a second after
        the window opens), and the app's promise is that it reaches the network only when asked
        to. The offline answer is exact, instant, and true — and the click that reaches the network
        is one whose label says it downloads.

    `--demo` on the CLI makes the same request as that click — it tries the download and says
    plainly if it can't (the README's `pixi run studio -- --demo`); once either has, the cache
    drops the download from the label on every later launch.
    """
    return _resolve_local() is not None
