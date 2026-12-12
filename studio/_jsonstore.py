"""How every studio JSON store reads and writes its file, and the lock its read-modify-writes hold.

RISK-4 (board review 2026-09-23). All seven stores wrote ``<file>.tmp`` and ``os.replace``-d it
into place, so two writers — two app processes, or the app and a dev tool — shared ONE temp name.
The second ``open(tmp, "w")`` truncated the first's half-written file, one ``os.replace`` moved the
interleaved bytes into place and the other raised ``FileNotFoundError``; the next ``load`` saw
unparseable JSON, returned an EMPTY store without a word, and the next save wrote that emptiness
back. Two processes each upserting 20 rows into a library seeded with 50: 3 of 10 trials destroyed
all 50 seeded rows, one of them leaving no ``.bak``. Two pieces close it, and every store uses both:

  * ``write_json`` — a UNIQUE temp in the destination's own directory (``O_CREAT | O_EXCL``, which
    is ``mkstemp``'s recipe), flushed and ``fsync``-ed, then ``os.replace``-d; removed on any
    failure. Two writers never share bytes, and a reader only ever sees a whole file. The temp is
    created with the mode ``open(path, "w")`` always gave (0o666 less the umask) rather than
    mkstemp's 0o600, so a user's store keeps the permissions it has today.
  * ``locked`` — an advisory ``flock`` on a sibling ``.<file>.lock``, held across a whole
    load-modify-save. The unique temp stops the WIPE; only the lock stops the LOST UPDATE, where two
    writers each load, each add their own row, and the second save drops the first's. With it the
    same probe kept 90 of 90 rows in 10 of 10 trials. It is re-entrant within a thread (a store's
    ``*_and_save`` holds it and calls ``save``, which takes it too), and a separate descriptor per
    acquisition makes it exclude other THREADS as well as other processes.

``read_object`` is the one reader (the ``_is_loadable_dict`` six stores each carried a copy of),
and it says so in the session log when a file that EXISTS cannot be read, once per state of that
file: an empty Library used to be the only symptom of a corrupt index. Each store still decides for
itself what to do next — its schema, migrations and ``.bak`` rules stay in its own module.

Deliberately NOT a single-instance guard, which would stop a second app window but not a dev tool
or harness writing the same store; and not ``F_FULLFSYNC``, whose full barrier costs tens of ms a
write for a power-loss window a laptop's battery already covers. Stdlib only, no Qt, no pacer.

It also holds the one writer for a file that must never be left worse than it was found
(``write_bytes`` / ``copy_file``): the exports, the PNG cards, every library and saved-tracks
backup copy and every damaged copy go through it — its contract is the block above it.
"""
from __future__ import annotations

import contextlib
import errno
import fcntl
import json
import logging
import os
import re
import secrets
import shutil
import stat
import tempfile
import threading
import time
from typing import NamedTuple

_log = logging.getLogger(__name__)

# Lock files held by THIS thread (absolute paths). flock locks belong to an open file description,
# so a thread that re-opened a lock it already holds would wait on itself forever.
_held = threading.local()

# (path, size, mtime) of every unreadable file already reported, so a corrupt prefs.json read ten
# times while the window builds is one log line, not ten.
_reported: set[tuple] = set()


def lock_path(path: str) -> str:
    """The lock file guarding the store at `path`: a hidden sibling, ``.<file>.lock``. It is never
    deleted — removing a lock file while another process waits on it would hand the two of them
    different inodes, and so no lock at all."""
    head, tail = os.path.split(os.path.abspath(path))
    return os.path.join(head, f".{tail}.lock")


def _acquire(lock: str) -> int | None:
    """Open and exclusively ``flock`` `lock`; the descriptor, or None when locking is impossible
    here (an unwritable directory, a filesystem without flock). A store write must never fail for
    want of a lock: without one the write is still atomic, and only a concurrent update can be
    lost — so that is logged and the caller proceeds."""
    try:
        os.makedirs(os.path.dirname(lock), exist_ok=True)
        fd = os.open(lock, os.O_RDWR | os.O_CREAT | os.O_CLOEXEC, 0o666)
    except OSError as exc:
        _log.warning("could not create the store lock %s (%r); writing without it", lock, exc)
        return None
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
    except OSError as exc:
        os.close(fd)
        _log.warning("could not lock %s (%r); writing without it", lock, exc)
        return None
    return fd


@contextlib.contextmanager
def locked(path: str):
    """Hold the store at `path` exclusively for the ``with`` block: every load-modify-save and every
    ``save`` runs inside one, so no other writer — thread or process — can land between the load
    and the save. Re-entrant within a thread. Blocks while another writer holds it, which is for the
    few milliseconds one read and one write of a small JSON file take."""
    lock = lock_path(path)
    held = _held.__dict__.setdefault("locks", set())
    if lock in held:
        yield
        return
    fd = _acquire(lock)
    held.add(lock)
    try:
        yield
    finally:
        held.discard(lock)
        if fd is not None:
            os.close(fd)             # closing the descriptor releases the flock


def _open_unique(directory: str, name: str, suffix: str = ".tmp") -> tuple[int, str]:
    """``mkstemp``'s O_EXCL loop, with the permissions a plain ``open(path, "w")`` gets: the file
    is created 0o666 and the umask takes its bits off, where ``mkstemp`` forces 0o600. Also what
    ``export_data.write_file`` creates an export's temp with, so a CSV saved to a shared folder is
    as readable as anything else the user saves there."""
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_CLOEXEC
    for _ in range(100):
        tmp = os.path.join(directory, f".{name}.{secrets.token_hex(6)}{suffix}")
        try:
            return os.open(tmp, flags, 0o666), tmp
        except FileExistsError:
            continue
    raise FileExistsError(errno.EEXIST, "no free temporary file name", directory)


#: The same loop for a writer outside the stores (``export_data.write_file``), by a public name.
open_unique = _open_unique


def write_json(path: str, obj) -> os.stat_result:
    """Replace `path` with `obj` as JSON — ``indent=2`` and a trailing newline, byte for byte what
    every store wrote before — atomically: a unique temp beside it, ``fsync``-ed, then
    ``os.replace``. On any failure the temp is removed and `path` is left exactly as it was. The
    directory must exist. Raises OSError (and whatever ``json.dump`` raises) to the caller.

    Returns the ``fstat`` of the file it wrote, taken on its own descriptor AFTER the replace, so a
    caller can recognise its own bytes on disk later (``library.load``'s cache) without a window
    in which another writer's file could be stat-ed in their place."""
    directory, name = os.path.split(os.path.abspath(path))
    fd, tmp = _open_unique(directory, name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(obj, f, indent=2)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())
            os.replace(tmp, path)
            return os.fstat(f.fileno())
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


# ------------------------------------------------------------- a file written where the user said
# THE ONE WRITER FOR A FILE THAT MUST NOT BE LEFT WORSE THAN IT WAS FOUND: the CSV and HTML
# exports (`export_data.write_file`), the PNG cards (`share_card.save_card_png`) and every library
# backup copy (`copy_file`: the `.bak` Clear fills, the `.delete.bak` a single delete fills, the
# `.swap` a restore keeps, and Library ▸ Back up…; and the saved tracks' `.bak` and
# `.swap` and every `keep_damaged` copy, which #837 had left in place). Measured on 0.47.0 with a write failing
# part-way (RLIMIT_FSIZE): a card or a backup written in place was left a 4,096-byte stump over
# the good file, and Clear library went on to wipe the index whose only copy had just been
# destroyed. Each of these writes now fills a sibling temp and `os.replace`s it in — and keeps the
# four things an in-place write gave for free, which an earlier attempt at this (#823's first
# revision) lost:
#
#   * A SYMLINK IS WRITTEN THROUGH: the temp goes beside the link's TARGET and replaces that, so
#     the link survives and the real file is the one updated (`open(path, "wb")` follows it too).
#     A hard-linked file (st_nlink > 1) is written in place by `write_bytes`, so every name
#     sees the new bytes. (Not by `replace_all` below: its rename splits a hard-linked store
#     or `.bak` from its other name, which keeps the old bytes.)
#   * A READ-ONLY FOLDER HOLDING A WRITABLE FILE still saves: when no sibling temp can be created
#     there, the file itself is rewritten in place — with the new bytes complete in memory first,
#     the old bytes read first, and put back if the write fails, so even this path never leaves a
#     stump it can avoid. Only when putting them back ALSO fails is the file left changed, and the
#     error then says so (`nothing_written` False) rather than claiming nothing happened.
#   * THE MODE IS WHAT AN IN-PLACE WRITE WOULD HAVE LEFT: a file already there keeps its own
#     permission bits, a new one gets 0o666 less the umask; and a COPY (`like=src`) gets the
#     source's mode and times (`shutil.copystat`), exactly as `shutil.copy2` gave it — so a backup
#     of a 0o600 store stays 0o600 whatever the umask.
#   * A COPY ONTO ITS OWN SOURCE is refused before anything is opened (`shutil.SameFileError`, as
#     `copy2` raised), so a backup can never truncate the very file it is copying.
#   * A READ-ONLY FILE STAYS REFUSED (EACCES, as `open(path, "wb")` refused it), though a rename
#     could replace it: a card, a backup or a `.bak` its owner locked is left alone (wave 45
#     review). The exports alone replace one (`replace_read_only`), as #823's rename always did.
#
# What a replace still does NOT keep, where the in-place write did: the file's extended attributes
# (Finder tags, a quarantine flag), its inode and its creation date. And a write-only file in a
# read-only folder whose in-place write fails cannot have its old bytes read back, so it is left
# changed — and the error says so (`nothing_written` False).
#
# No fsync: none of these writes had one, and a power cut is not what they were losing to. Every
# error is re-raised as the same OSError subclass with the same errno and reason, naming the path
# the CALLER gave (never the hidden temp), and carrying `nothing_written`: True when the file at
# that path is certainly as it was.

#: How long a temp name may get before it is retried on a short prefix (`write_bytes`).
_SHORT_TEMP_STEM = 32


def _about(exc: OSError, path: str, *, nothing_written: bool) -> OSError:
    """`exc` as the user should hear it: the same errno and reason, about `path`, and whether
    `path` is certainly as it was. An OSError with no errno (a writer's own message) keeps its
    words — there is no temp name in it."""
    out = exc
    if exc.errno is not None and exc.filename != path:
        out = OSError(exc.errno, exc.strerror or os.strerror(exc.errno), path)
    out.nothing_written = nothing_written  # type: ignore[attr-defined]
    return out


def _open_temp(directory: str, name: str, suffix: str) -> tuple[int, str]:
    """A unique sibling temp; the temp adds 19 characters to the name, so a legal name near the
    filesystem's limit (255) is retried on a short prefix rather than failing with "File name too
    long" about a file the user never named."""
    try:
        return _open_unique(directory, name, suffix=suffix)
    except OSError as exc:
        if exc.errno != errno.ENAMETOOLONG:
            raise
        return _open_unique(directory, name[:_SHORT_TEMP_STEM], suffix=suffix)


def _check(path: str, replace_read_only: bool):
    """(target, st) for a write to `path`, or the error that refuses it before anything is opened:
    a folder at the path, or — unless `replace_read_only` — a file its owner made read-only, which
    an in-place save (`open(path, "wb")`) always refused with EACCES and a rename would not."""
    target = os.path.realpath(path)
    try:
        st = os.stat(target)
    except FileNotFoundError:
        st = None
    except OSError as exc:
        raise _about(exc, path, nothing_written=True) from exc
    if st is not None and stat.S_ISDIR(st.st_mode):
        raise _about(IsADirectoryError(errno.EISDIR, os.strerror(errno.EISDIR), path), path,
                     nothing_written=True)
    if st is not None and not replace_read_only and not os.access(target, os.W_OK):
        raise _about(PermissionError(errno.EACCES, os.strerror(errno.EACCES), path), path,
                     nothing_written=True)
    return target, st


def _fill_temp(target: str, st, data: bytes, like: str | None, suffix: str) -> str:
    """A complete sibling temp of `target` holding `data` — the mode an in-place write would have
    left (or `like`'s mode and times) — or an OSError with no temp left behind."""
    directory, name = os.path.split(target)
    try:
        fd, tmp = _open_temp(directory, name, suffix)
    except OSError as exc:
        exc.no_temp = True  # type: ignore[attr-defined]  # the folder refused a new file
        raise
    try:
        if like is None and st is not None and stat.S_ISREG(st.st_mode):
            with contextlib.suppress(OSError):   # a volume that cannot fchmod still gets the file
                os.fchmod(fd, stat.S_IMODE(st.st_mode) & 0o777)
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        if like is not None:
            shutil.copystat(like, tmp)
    except BaseException:
        with contextlib.suppress(OSError):
            os.remove(tmp)
        raise
    return tmp


def write_bytes(path: str, data: bytes, *, like: str | None = None, suffix: str = ".part",
                replace_read_only: bool = False) -> None:
    """Make the file at `path` hold exactly `data`, or leave it exactly as it was — the contract in
    the block above. `like`: a file whose mode and times the result takes (a copy's source).
    `replace_read_only`: replace a read-only file rather than refuse it (the exports, which a
    rename always replaced — #823)."""
    target, st = _check(path, replace_read_only)
    if st is not None and st.st_nlink > 1:
        _write_in_place(target, data, path, like)
        return
    try:
        tmp = _fill_temp(target, st, data, like, suffix)
    except OSError as exc:
        if (st is not None and getattr(exc, "no_temp", False)
                and exc.errno in (errno.EACCES, errno.EPERM, errno.EROFS)
                and os.access(target, os.W_OK)):
            _write_in_place(target, data, path, like)
            return
        raise _about(exc, path, nothing_written=True) from exc
    try:
        os.replace(tmp, target)
    except BaseException as exc:
        with contextlib.suppress(OSError):
            os.remove(tmp)
        if isinstance(exc, OSError):
            raise _about(exc, path, nothing_written=True) from exc
        raise


def _write_in_place(target: str, data: bytes, path: str, like: str | None) -> None:
    """`write_bytes`'s path for a file no sibling temp can replace (a read-only folder, a hard
    link): rewrite it where it is, and on a failure put the old bytes back."""
    try:
        with open(target, "rb") as f:
            old: bytes | None = f.read()
    except OSError:
        old = None
    try:
        fd = os.open(target, os.O_WRONLY | os.O_CLOEXEC)
    except OSError as exc:
        raise _about(exc, path, nothing_written=True) from exc
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.truncate()
    except BaseException as exc:
        intact = old is not None and _put_back(target, old)
        if isinstance(exc, OSError):
            raise _about(exc, path, nothing_written=intact) from exc
        raise
    if like is not None:
        with contextlib.suppress(OSError):
            shutil.copystat(like, target)


def _put_back(target: str, old: bytes) -> bool:
    """Rewrite `old` over a failed in-place write; True when the file holds it again."""
    try:
        fd = os.open(target, os.O_WRONLY | os.O_CLOEXEC)
        with os.fdopen(fd, "wb") as f:
            f.write(old)
            f.truncate()
    except OSError as exc:
        _log.warning("could not put the previous %s back after a failed write (%r)", target, exc)
    try:                                 # what the file holds decides, not whether a call raised
        with open(target, "rb") as f:
            return f.read() == old
    except OSError:
        return False


def copy_file(src: str, dst: str) -> None:
    """`shutil.copy2(src, dst)` as `write_bytes` writes: the same bytes, mode and times, written
    through a symlink — but never a stump over what `dst` held, and never onto `src` itself."""
    if os.path.exists(dst) and os.path.samefile(src, dst):
        raise shutil.SameFileError(f"cannot copy {src!r} onto itself ({dst!r})")
    with open(src, "rb") as f:
        data = f.read()
    write_bytes(dst, data, like=src, suffix=".tmp")


# ------------------------------------------------------------- a file another program renders
# THE SAME PROMISE FOR A FILE PACER DOES NOT WRITE ITSELF: an overlay video, which ffmpeg writes
# over minutes (`workers.VideoExportWorker`, every video door: footage+overlay, overlay-only ProRes,
# a PNG sequence, a compare, a pass clip, each file of an All-laps batch). ffmpeg was handed the
# chosen path with `-y`, which truncates a file already there at its first write, and a failed or
# cancelled render then removed what it had written — so exporting over the previous export of a
# lap and failing (measured: RLIMIT_FSIZE 32 KiB) or pressing Cancel left the folder EMPTY: the
# file the user had chosen to replace was gone, and no message said so.
#
# `stage_render` hands the renderer a sibling temp instead, and only `commit` — after a COMPLETE
# render — puts it at the destination; `discard` drops it and leaves the destination untouched.
# The rules are `write_bytes`'s, for a file that is far too big to hold in memory:
#
#   * THE TEMP KEEPS THE EXTENSION (`.<name>.<12 hex>.part.mp4`): ffmpeg picks its muxer from the
#     output name's extension, so the same container is written with no `-f`. It is created
#     O_EXCL (never reused, never colliding with a user's file) with a new file's mode, and
#     ffmpeg's `-y` then truncates it; a temp a CRASHED render left (no ffmpeg writes to it any
#     more) is swept when the same destination is staged again an hour or more later.
#   * A SYMLINK IS WRITTEN THROUGH (the temp goes beside its target, which is replaced).
#   * A REPLACED FILE KEEPS ITS MODE (ffmpeg's truncate kept it on main); a new one has 0o666 less
#     the umask, as ffmpeg creates it.
#   * A READ-ONLY FILE IS REFUSED before anything renders, with the EACCES ffmpeg raised on main
#     ("Permission denied" at its open) — and it is now left there, where main's clean-up removed it.
#   * IN PLACE, AS ON MAIN, where no sibling temp can do it: a writable file in a folder that
#     refuses a new file, and a hard-linked file (a rename would split it from its other names).
#     There, and only there, a failed render still loses the earlier file (`in_place`).
#   * A FINISHED RENDER IS NEVER REFUSED AT THE LAST STEP where main could write it: a folder that
#     lets a file be written but not replaced (an ACL denying delete; a sticky shared folder) fails
#     the rename with EACCES/EPERM, and the temp's bytes are then written INTO the destination in
#     place, as ffmpeg's truncate did on main. Only when that fails too is the export a failure, and
#     `NotPlaced` says whether the earlier file is intact and where the finished render is.
#   * A PNG SEQUENCE (`owns`: which names in the folder are the render's frames) renders into a
#     hidden folder INSIDE the destination folder — the one place sure to be writable and on the
#     same volume — and `commit` renames each new frame in, then removes the earlier sequence's
#     frames the new one did not replace. Anything else in the folder is never touched, and the
#     folder is never removed unless this render created it and nothing else is in it.
#
# Room: the temp and the earlier file exist side by side until `commit`, so a render needs room for
# both (`export_video.guard_free_space` no longer counts the earlier file as freed, except in place).

#: A crashed render's temp older than this is swept; a live one is written to every few seconds.
STALE_RENDER_S = 3600.0


class NotPlaced(OSError):
    """A render that FINISHED but could not be put at its destination. `str()` is the sentence
    the user is told: whether the earlier export is intact, and where the finished render is."""

    def __init__(self, cause: OSError, sentence: str, *, earlier_intact: bool):
        super().__init__(cause.errno, sentence)
        self.sentence, self.earlier_intact = sentence, earlier_intact

    def __str__(self) -> str:
        return self.sentence


#: Every `NotPlaced` sentence starts so — what the export's failure box tells it apart by.
NOT_PLACED_MARKER = "The render finished, but"

#: The errors a rename can raise where an in-place write may still be allowed (an ACL denying
#: delete, a sticky shared folder holding another user's group-writable file).
_REFUSED = (errno.EACCES, errno.EPERM)


def _copy_into(src: str, dst: str) -> None:
    """Write `src`'s bytes into `dst` where it is — main's truncate-and-write, for a destination
    a rename may not replace. `dst` keeps its inode and mode; a new one gets the umask's."""
    # O_NOFOLLOW: a frame-named symlink in a sequence's folder is never written through.
    fd = os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_CLOEXEC | os.O_NOFOLLOW, 0o666)
    with os.fdopen(fd, "wb") as out, open(src, "rb") as f:
        shutil.copyfileobj(f, out, 1 << 20)
        out.truncate()


def _hidden(path: str) -> str:
    return (f"the hidden file {os.path.basename(path)} in the same folder (⇧⌘. shows hidden "
            f"files in Finder)")


class Staged:
    """Where a render writes (`path`) and how its result lands at `dest` (`commit`) or not at all
    (`discard`). `existed`: the destination held an earlier file (a sequence: earlier frames).
    `leftover`: after a commit that had to write in place, a temp that could not be removed."""

    def __init__(self, dest: str, path: str, target: str, *, in_place: bool, existed: bool,
                 mode: int | None = None, owns=None, made_folder: bool = False):
        self.dest, self.path, self._target = dest, path, target
        self.in_place, self.existed = in_place, existed
        self._mode, self._owns, self._made_folder = mode, owns, made_folder
        self.leftover: str | None = None

    @property
    def keeps_earlier(self) -> bool:
        """True when a `discard` leaves an earlier export exactly as it was."""
        return self.existed and not self.in_place

    def commit(self) -> None:
        """Put the complete render at the destination. Raises OSError (about `dest`, the temp
        removed, the earlier file intact) when it cannot, or `NotPlaced` when where things stand
        needs saying (an in-place fallback failed, a sequence went in part-way)."""
        if self.in_place:
            return
        if self._owns is not None:
            self._commit_folder()
            return
        if self._mode is not None:
            with contextlib.suppress(OSError):          # a volume that cannot chmod keeps the file
                os.chmod(self.path, self._mode)
        try:
            os.replace(self.path, self._target)
            return
        except OSError as exc:
            if exc.errno not in _REFUSED:
                self.discard()
                raise _about(exc, self.dest, nothing_written=True) from exc
            refused = exc
        # A FOLDER THAT LETS A FILE BE WRITTEN BUT NOT REPLACED (measured with an ACL denying
        # delete): main's ffmpeg wrote into the file in place and succeeded, so the finished render
        # goes in the same way rather than being refused at the last step.
        self._write_in_place(refused)

    def _write_in_place(self, refused: OSError) -> None:
        name = os.path.basename(self.dest)
        written = False
        try:
            fd = os.open(self._target, os.O_WRONLY | os.O_CREAT | os.O_CLOEXEC, 0o666)
            os.close(fd)
            written = True                      # from here the earlier bytes are being replaced
            _copy_into(self.path, self._target)
        except OSError as exc:
            if not written:
                self.discard()
                if not os.path.exists(self.path):
                    raise _about(refused, self.dest, nothing_written=True) from exc
                raise NotPlaced(exc, f"{NOT_PLACED_MARKER} it could not be put at {name} "
                                     f"({reason_of(exc)}). "
                                     + (f"The earlier {name} was kept as it was. " if self.existed
                                        else "")
                                     + f"The finished render is {_hidden(self.path)}.",
                                earlier_intact=True) from exc
            # Part-way: the destination is neither the earlier file nor the new one. The temp is
            # the only complete copy, so it stays, and the sentence names it.
            raise NotPlaced(exc, f"{NOT_PLACED_MARKER} writing it into {name} stopped part-way "
                                 f"({reason_of(exc)}), so {name} is incomplete"
                                 + (" and the earlier one is gone" if self.existed else "")
                                 + f". The finished render is {_hidden(self.path)}.",
                            earlier_intact=False) from exc
        try:
            os.remove(self.path)
        except OSError:
            self.leftover = self.path
            _log.warning("the finished render was written into %s in place; its temp %s could not "
                         "be removed", self._target, self.path)

    def _commit_folder(self) -> None:
        # New frames in first, then the earlier sequence's leftovers out. A frame a rename may not
        # replace is written in place, as ffmpeg wrote it on main; a frame that cannot get in
        # either way stops the commit, and the sentence says which frames are new.
        owns = self._owns or (lambda _name: False)
        new = sorted(os.listdir(self.path))
        moved: list[str] = []
        try:
            for name in new:
                src, dst = os.path.join(self.path, name), os.path.join(self._target, name)
                try:
                    os.replace(src, dst)
                except OSError as exc:
                    if exc.errno not in _REFUSED:
                        raise
                    _copy_into(src, dst)
                moved.append(name)
        except OSError as exc:
            self.discard()
            folder = os.path.basename(os.path.normpath(self.dest))
            if not moved:
                raise _about(exc, self.dest, nothing_written=True) from exc
            had_earlier, self.existed = self.existed, False     # the earlier frames: not intact
            last = moved[-1]
            mix = (f"the new sequence got into the folder up to {last}, and each frame after "
                   "it is still the earlier one's, so neither sequence is complete" if had_earlier
                   else f"the new sequence got into the folder only up to {last}")
            raise NotPlaced(exc, f"{NOT_PLACED_MARKER} its frames could not all be moved into "
                                 f"{folder} ({reason_of(exc)}): {mix}. Export it again.",
                            earlier_intact=False) from exc
        for name in os.listdir(self._target):
            if name not in moved and owns(name):
                with contextlib.suppress(OSError):
                    os.remove(os.path.join(self._target, name))
        shutil.rmtree(self.path, ignore_errors=True)

    def discard(self) -> None:
        """Drop whatever the render wrote. Best effort and silent: this runs on the way out of a
        cancel or a failure, which has its own message to deliver."""
        if self.in_place:
            with contextlib.suppress(OSError):          # main's clean-up, unchanged
                if os.path.isfile(self.path):
                    os.remove(self.path)
            return
        if self._owns is not None:
            shutil.rmtree(self.path, ignore_errors=True)
            if self._made_folder:
                with contextlib.suppress(OSError):
                    os.rmdir(self.dest)                 # only an EMPTY folder goes
            return
        with contextlib.suppress(OSError):
            os.remove(self.path)


def _render_stem(name: str, ext: str) -> str:
    """The stem a render's temp for `name` is named on — the ONE derivation the temp's creation
    and the stale sweep share: the name itself, or a short prefix when the temp's 18 extra
    characters would take it past the filesystem's 255 bytes."""
    if len(f".{name}.{'0' * 12}.part{ext}".encode()) > 255:
        return name[:_SHORT_TEMP_STEM]
    return name


def _render_temp_name(name: str, ext: str) -> re.Pattern:
    """What `stage_render`'s temps for `name` look like, for the stale sweep."""
    return re.compile(re.escape(f".{_render_stem(name, ext)}.") + r"[0-9a-f]{12}"
                      + re.escape(f".part{ext}") + "$")


def _render_temp_folder(name: str) -> re.Pattern:
    """What `_stage_folder`'s temp folders inside a sequence's folder `name` look like."""
    return re.compile(re.escape(f".{name[:_SHORT_TEMP_STEM]}.") + r"[a-z0-9_]{8}\.part$")


def _sweep_stale(directory: str, pattern: re.Pattern, folders: bool = False) -> None:
    """Remove a crashed render's temps: `pattern`'s names untouched for `STALE_RENDER_S`."""
    now = time.time()
    with contextlib.suppress(OSError), os.scandir(directory) as it:
        for entry in it:
            if not pattern.match(entry.name):
                continue
            with contextlib.suppress(OSError):
                kind = entry.is_dir if folders else entry.is_file
                if (kind(follow_symlinks=False)
                        and now - entry.stat(follow_symlinks=False).st_mtime > STALE_RENDER_S):
                    if folders:
                        shutil.rmtree(entry.path, ignore_errors=True)
                    else:
                        os.remove(entry.path)


def stage_render(path: str, owns=None) -> Staged:
    """Where a render of `path` should write; see the block above. `owns(name)` makes `path` a
    FOLDER the render fills with frames, `owns` saying which names are its frames. Raises OSError
    (about `path`, nothing written) when the destination refuses the export outright."""
    if owns is not None:
        return _stage_folder(path, owns)
    target, st = _check(path, replace_read_only=False)
    existed = st is not None
    if st is not None and st.st_nlink > 1:
        return Staged(path, path, target, in_place=True, existed=True)
    if not os.path.islink(path):
        # The folder as the user named it (the same folder): what a disk-full sentence names.
        target = os.path.abspath(path)
    directory, name = os.path.split(target)
    ext = os.path.splitext(path)[1]      # the name ffmpeg was handed on main picks the muxer
    _sweep_stale(directory, _render_temp_name(name, ext))
    try:
        fd, tmp = _open_unique(directory, _render_stem(name, ext), f".part{ext}")
    except OSError as exc:
        if (st is not None and exc.errno in (errno.EACCES, errno.EPERM, errno.EROFS)
                and os.access(target, os.W_OK)):
            return Staged(path, path, target, in_place=True, existed=True)
        raise _about(exc, path, nothing_written=True) from exc
    os.close(fd)
    mode = stat.S_IMODE(st.st_mode) if st is not None and stat.S_ISREG(st.st_mode) else None
    return Staged(path, tmp, target, in_place=False, existed=existed, mode=mode)


def renders_in_place(path: str) -> bool:
    """Whether `stage_render(path)` will hand the renderer `path` itself — the only case in which
    the earlier file's room is freed as the render writes (the space guard's question)."""
    target = os.path.realpath(path)
    try:
        st = os.stat(target)
    except OSError:
        return False
    if not stat.S_ISREG(st.st_mode) or not os.access(target, os.W_OK):
        return False
    return st.st_nlink > 1 or not os.access(os.path.dirname(target), os.W_OK | os.X_OK)


def _stage_folder(path: str, owns) -> Staged:
    made = not os.path.isdir(path)
    try:
        os.makedirs(path, exist_ok=True)
        target = os.path.realpath(path) if os.path.islink(path) else os.path.abspath(path)
        existed = any(owns(n) for n in os.listdir(target))
        name = os.path.basename(target)
        _sweep_stale(target, _render_temp_folder(name), folders=True)
        tmp =tempfile.mkdtemp(prefix=f".{name[:_SHORT_TEMP_STEM]}.", suffix=".part", dir=target)
    except OSError as exc:
        if made:
            with contextlib.suppress(OSError):
                os.rmdir(path)
        raise _about(exc, path, nothing_written=True) from exc
    return Staged(path, tmp, target, in_place=False, existed=existed, owns=owns, made_folder=made)


class BackupFailed(OSError):
    """A destructive store action refused because the copy it takes FIRST could not be written.
    An OSError, so every caller that already guards the action's write reports this as a failure
    and claims no success. `sentence` is the plain words for it — what happened, and that nothing
    was changed: "a copy of your marks could not be written first (No space left on device), so
    nothing was deleted"."""

    def __init__(self, cause: OSError, bak: str, noun: str, action: str,
                 sentence: str | None = None):
        reason = reason_of(cause)
        super().__init__(cause.errno, reason, bak)
        self.noun, self.action, self.reason = noun, action, reason
        self.sentence = sentence or (f"a copy of {noun} could not be written first ({reason}), so "
                                     f"nothing was {action}")


# ------------------------------------------------------------- why a save failed, said truly
# A FULL DISK WAS CALLED A PERMISSIONS PROBLEM (wave 48). Every store save that failed told the
# user to "check permissions on ~/Library/Application Support/pacer" (or on the recording's folder)
# whatever the disk had said — measured on 0.50.0 with the write raising ENOSPC, EROFS, EACCES and
# EIO, six sites gave those same words for all four, so a full disk sent the user to fix
# permissions that were fine. The cause is read from the errno the writer raised (`write_json`
# re-raises it as it came), never guessed: an errno that names no cause a user can act on claims
# none, and the system's own words stay in the session log, where every site already writes them.

#: The stores' folder as a sentence names it: a FIXED string, the user's own folder as every
#: store message has always named it — not resolved, so a jailed or diverted run still says it.
STORES_SHOWN = "~/Library/Application Support/pacer"
#: The errnos a full disk or a full quota raises: both mean no room to write, so one phrase
#: true for both ("no space left on the disk"), never "the disk is full" (a quota is not).
DISK_FULL = (errno.ENOSPC, errno.EDQUOT)
#: The errnos that mean this process may not write there.
NOT_ALLOWED = (errno.EACCES, errno.EPERM)


def why_not_written(failure: BaseException | int | None, where: str | None = None) -> str | None:
    """The short true cause of a failed write, from its errno alone (`failure`: the exception, or
    its errno): "no space left on the disk", "the disk is read-only", or "permission denied on
    `where`" (or just "permission denied"). None for anything else — an I/O error, an
    exception with no errno — so a sentence built on it claims no cause it does not know."""
    code = failure if isinstance(failure, int) else getattr(failure, "errno", None)
    if code in DISK_FULL:
        return "no space left on the disk"
    if code == errno.EROFS:
        return "the disk is read-only"
    if code in NOT_ALLOWED:
        # No longer than the "check permissions on <where>" it replaces, so no message grows.
        return f"permission denied on {where}" if where else "permission denied"
    return None


def not_written(head: str, failure: BaseException | int | None, where: str | None = None) -> str:
    """`head` ("could not save the mark") with the true cause after a dash when the errno names
    one (`why_not_written`), else `head` alone."""
    why = why_not_written(failure, where)
    return f"{head} — {why}" if why else head


def with_reason(head: str, exc: BaseException, where: str | None = None) -> str:
    """For a site that has always shown the system's reason: `head` with the true cause after a
    dash when the errno names one, else with the system's reason in brackets (`reason_of`) —
    WITHOUT a filename. ``str()`` of an OSError carries the full path it was about, which for a
    store write is a hidden temp under the user's home folder. An error with no errno (a store's
    own refusal) keeps its own words."""
    why = why_not_written(exc, where)
    if why:
        return f"{head} — {why}"
    return f"{head} ({reason_of(exc) if isinstance(exc, OSError) else exc})"


def shown(path: str) -> str:
    """`path` as a sentence names a folder: the home folder written as ``~``."""
    home = os.path.expanduser("~")
    path = os.path.abspath(path)
    return "~" + path[len(home):] if path == home or path.startswith(home + os.sep) else path


def reason_of(exc: OSError) -> str:
    """The system's reason in words; copy2's own SameFileError text is two full paths, and the user
    needs what it means."""
    if isinstance(exc, shutil.SameFileError):
        return "its backup slot is the file itself"
    return exc.strerror or str(exc)


def back_up(src: str, bak: str, store: str, what: str, noun: str, action: str,
            sentence: str | None = None) -> None:
    """The copy a destructive store action takes first, written by `copy_file`; raises
    `BackupFailed` (about `noun`, the store as the user calls it, and the `action` that did not
    happen; `sentence`, with `{reason}` in it, to say it otherwise) when it cannot be, so the
    action stops before it touches the store."""
    try:
        copy_file(src, bak)
    except OSError as exc:
        _log.warning("%s: could not back up %s (%r); not going ahead", store, what, exc)
        raise BackupFailed(exc, bak, noun, action,
                           sentence and sentence.format(reason=reason_of(exc))) from exc
    _log.warning("%s: backed up %s to %s", store, what, os.path.basename(bak))


# ------------------------------------------------- several files changed as one act, or none
# CLEAR LIBRARY AND RESTORE… CHANGE THREE STORES AS ONE ACT (the index, the session records, the
# marks), each a pair of files: the store's `.bak` and the store itself. Run store by store, a
# copy that failed at the second store left the first cleared behind a fresh copy and the other
# two untouched — and the next Restore… swapped those untouched live notes for an OLDER Clear's
# copies without a word (wave 45 review). So the act is all of its writes or none of them:
#
#   1. STAGE every write: each file's new bytes complete in a sibling temp (the shared writer's
#      own step, `_fill_temp`), the file's previous bytes read into memory. A write that cannot be
#      staged (a full disk, a folder or a read-only file where a copy goes, a copy onto its own
#      source) removes every temp and raises: NOTHING on disk has changed.
#   2. COMMIT: one `os.replace` per file, in order. A rename is the one step left that can fail
#      after another has succeeded (it allocates nothing, so a full disk does not fail it; a file
#      locked or a folder made read-only between the two can). Then every file already replaced
#      is put back from the bytes read in step 1 (`write_bytes`), and the error says whether
#      that worked. That put-back is itself a write, so on a disk that filled in those
#      milliseconds it can fail: the residual window, said in words when it happens. Any other
#      exception between two renames (an interrupt) is put back the same way, then re-raised.
#      Only a hard crash of the process in those milliseconds is not: some stores are then
#      cleared with their fresh copies in place and the others not, and hidden temps may remain.
#
# Every file is renamed into place, so a hard-linked store or `.bak` is split from its other name
# (which keeps the old bytes), a symlinked one is written through (its target replaced), and each
# keeps its own mode.

class Write(NamedTuple):
    """One file of a multi-file act: put `data` at `path`; `like`: the file whose mode and times
    it takes (a copy's source, else None); `what`: the file as a sentence names it ("a copy of your
    marks", "your marks"); `plural`: whether `what` takes "they were" ("your marks")."""
    path: str
    data: bytes
    like: str | None
    what: str
    plural: bool = False


class ActRefused(OSError):
    """A multi-file act (`replace_all`) that did not happen, or did not finish. `sentence`: the
    plain words — what could not be written, and what that left (nothing changed, or exactly what
    is still changed)."""

    def __init__(self, cause: OSError, write: Write, sentence: str):
        super().__init__(cause.errno, reason_of(cause), write.path)
        self.write, self.reason, self.sentence = write, reason_of(cause), sentence


def json_bytes(obj) -> bytes:
    """The bytes `write_json` writes for `obj` (``indent=2`` and a trailing newline)."""
    return (json.dumps(obj, indent=2) + "\n").encode("utf-8")


def replace_all(writes: list[Write], action: str) -> None:
    """Make every file in `writes` hold its new bytes, or leave every one as it was (the block
    above). `action`: what did not happen, for the sentence ("cleared", "restored")."""
    staged: list[tuple] = []        # (write, target, temp, (previous bytes, its stat) | None)
    try:
        for w in writes:
            try:
                if w.like is not None and os.path.exists(w.path) and os.path.samefile(w.like,
                                                                                      w.path):
                    raise shutil.SameFileError(f"cannot copy {w.like!r} onto itself")
                # A copy refuses a read-only file there, as copy2 did; a store file is replaced
                # whatever its mode, as `write_json` always did.
                target, st = _check(w.path, replace_read_only=w.like is None)
                previous = None
                if st is not None:
                    with open(target, "rb") as f:
                        previous = (f.read(), st)
                staged.append((w, target, _fill_temp(target, st, w.data, w.like, ".tmp"),
                               previous))
            except OSError as exc:
                first = " first" if w.like is not None else ""
                raise ActRefused(exc, w, f"{w.what} could not be written{first} "
                                         f"({reason_of(exc)}), so nothing was {action}") from exc
    except BaseException:
        for _w, _target, tmp, _prev in staged:
            with contextlib.suppress(OSError):
                os.remove(tmp)
        raise
    done: list[tuple] = []
    for i, (w, target, tmp, previous) in enumerate(staged):
        try:
            os.replace(tmp, target)
        except BaseException as exc:
            # ANY exception between two renames, not only the OSError a rename raises: an
            # interrupt (KeyboardInterrupt, a signal handler's exception) landing here would
            # otherwise leave the renames already made with no put-back and the rest's temps
            # hidden beside the stores. Put back, clean up, then re-raise as it came.
            for _w, _target, later, _prev in staged[i:]:
                with contextlib.suppress(OSError):
                    os.remove(later)
            stuck = _put_all_back(done)
            _log.error("%s stopped at %s (%r); not put back: %s", action, target, exc,
                       [x.what for x in stuck])
            if not isinstance(exc, OSError):
                raise
            if not stuck:
                said = (f"{w.what} could not be put in place ({reason_of(exc)}); everything "
                        f"already changed was put back, so nothing was {action}")
            else:
                was = "it was" if len(stuck) == 1 and not stuck[0].plural else "they were"
                said = (f"{w.what} could not be put in place ({reason_of(exc)}), and "
                        f"{_and([x.what for x in stuck])} could not be put back as {was}")
            raise ActRefused(exc, w, said) from exc
        done.append((w, target, previous))


def replace_stores(stores, action: str) -> None:
    """Several stores' halves of one act as ONE act (`replace_all`), each store LOCKED while its
    files are planned and written. `stores`: (path, plan) pairs, where ``plan(path)`` returns the
    store's `Write`s and what to tidy once every write landed (``clear_plan`` / ``restore_plan``).
    The locks are taken in the order given — every caller gives the same one — so two such acts
    cannot each wait on a lock the other holds; and held until the tidying is done, so no other
    writer lands between a store's plan (read under its lock) and its write."""
    with contextlib.ExitStack() as locks:
        for path, _plan in stores:
            locks.enter_context(locked(path))
        writes, afters = [], []
        for path, plan in stores:
            w, after = plan(path)
            writes += w
            afters.append(after)
        replace_all(writes, action)
        for after in afters:
            after()


def log_backed_up(store: str, what: str, bak: str) -> None:
    """The line `back_up` logs once a copy is written, for a copy an act wrote (`replace_all`)."""
    _log.warning("%s: backed up %s to %s", store, what, os.path.basename(bak))


def _put_all_back(done) -> list[Write]:
    """Undo the renames already made, newest first; every file (its `Write`) that could not be."""
    stuck = []
    for w, target, previous in reversed(done):
        try:
            if previous is None:
                os.remove(target)
            else:
                data, st = previous
                write_bytes(target, data, replace_read_only=True)
                with contextlib.suppress(OSError):   # its mode and date, as the file had them
                    os.chmod(target, stat.S_IMODE(st.st_mode))
                    os.utime(target, ns=(st.st_atime_ns, st.st_mtime_ns))
        except OSError as exc:
            _log.error("could not put %s back (%r)", target, exc)
            stuck.append(w)
    return stuck


def _and(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def remove_quietly(path: str, store: str) -> None:
    """Delete `path` if it is there, logging what went; a failure logs and never raises (a Clear
    that already wrote its own copy must not fail on a stale single-delete copy)."""
    try:
        os.remove(path)
        _log.warning("%s: removed %s", store, os.path.basename(path))
    except FileNotFoundError:
        pass
    except OSError as exc:
        _log.warning("%s: could not remove %s (%r)", store, path, exc)


# How many damaged copies one store keeps: `<file>.damaged.bak`, `.damaged.2.bak`, `.damaged.3.bak`.
DAMAGED_SLOTS = 3


def damaged_paths(path: str) -> list[str]:
    """Every slot a damaged copy of the store at `path` may sit in, oldest first."""
    return [f"{path}.damaged.bak"] + [f"{path}.damaged.{n}.bak"
                                      for n in range(2, DAMAGED_SLOTS + 1)]


class Kept(NamedTuple):
    """Where a rescue copy of a store file went (`keep_damaged`, `damaged_slot`), and whether it
    DISPLACED one: True when `path` already held a different earlier copy that this one replaced —
    the third damaged slot once the first two are full, or the ``.bak`` a fallback writes. A
    sentence that reports the rescue reads this, so "nothing was thrown away" is said only when
    nothing was (wave 45: the fourth damaged file replaced the third's copy under those words).
    `older`: for a copy that displaced the LAST damaged slot's, how many earlier slots still hold a
    readable copy — two, one or none (a folder, a missing or an unreadable file in one of them), so
    the words never claim older copies that are not there. 0 for every other copy."""
    path: str
    displaced: bool = False
    older: int = 0


def _slot_state(slot: str) -> str:
    """"absent", "file" (a regular file, not a link) or "other" (a directory, a link, unreadable):
    only the first two may ever be written."""
    try:
        mode = os.lstat(slot).st_mode
    except FileNotFoundError:
        return "absent"
    except OSError:
        return "other"
    return "file" if stat.S_ISREG(mode) else "other"


def displaces(src: str, dst: str) -> bool:
    """Whether copying `src` onto `dst` would replace a DIFFERENT earlier copy: `dst` is a file
    (through a link, as the copy writes) holding other bytes than `src`. An unreadable `dst` counts
    as displaced — the words must never claim nothing went when that cannot be known."""
    if not os.path.isfile(dst):
        return False
    try:
        return not _same_bytes(src, dst)
    except OSError:
        return True


def damaged_slot(path: str) -> Kept | None:
    """The slot ``keep_damaged`` would leave `path`'s bytes in: a slot already holding those exact
    bytes, else the first absent one, else the last if it is a regular file it may write (the
    first, oldest copy is never overwritten) — and whether that last one's earlier copy would be
    displaced. None when no slot can take them — ``keep_damaged`` then uses ``.bak``. A read-only
    last slot is one it may not write (`copy_file` refuses it, as ``copy2`` did), so the answer
    names the ``.bak`` the copy really goes to."""
    slots = damaged_paths(path)
    try:
        with open(path, "rb") as f:
            data = f.read()
    except OSError:
        data = None
    free = None
    for slot in slots:
        state = _slot_state(slot)
        if state == "absent":
            free = free or slot
        elif state == "file" and data is not None:
            try:
                with open(slot, "rb") as f:
                    if f.read() == data:
                        return Kept(slot)
            except OSError:
                continue
    if free is not None:
        return Kept(free)
    last = slots[-1]
    if _slot_state(last) == "file" and os.access(last, os.W_OK):
        return Kept(last, displaced=True, older=_readable_copies(slots[:-1]))
    return None


def _readable_copies(slots: list[str]) -> int:
    """How many of `slots` are regular files (not links) this process can read."""
    return sum(_slot_state(s) == "file" and os.access(s, os.R_OK) for s in slots)


def damaged_target(path: str) -> str | None:
    """``damaged_slot``'s path alone: the file a pre-save question names."""
    kept = damaged_slot(path)
    return None if kept is None else kept.path


def keep_damaged(path: str, store: str, *, required: bool = False) -> Kept | None:
    """Copy a store file that cannot be read as that store at all to its own numbered slot
    (``damaged_slot``), never to the ``<file>.bak`` a Clear fills and Restore… reads: damaged
    bytes there overwrote the Clear's good copy, and a damaged Library's rows then sat only in a
    ``.bak`` Restore… refuses. Best-effort like every backup: a failure logs and never raises —
    unless `required` (the saved tracks: their save stops rather than write over bytes kept in no
    file), when the last copy's OSError is raised.

    When no damaged slot can be written (a directory in its place, a full slot set ending in one,
    a failed copy), the bytes go to ``<file>.bak`` as before this slot existed, so the save that
    follows never leaves them in no file. That fallback REPLACES what the ``.bak`` held (the copy a
    Clear, a delete or a rename left), and the `Kept` it returns says so (`displaced`).

    Every copy goes through ``copy_file`` (wave 45): it used to be ``shutil.copy2`` in place, so a
    copy that failed part-way left a stump over the earlier damaged copy in the third slot — or,
    in the fallback, over the ``.bak``. Returns where the bytes are and whether an earlier copy
    was displaced, or None when even the fallback copy failed."""
    target = damaged_slot(path)
    if target is not None:
        try:
            if os.path.exists(target.path) and _same_bytes(path, target.path):
                _log.warning("%s: %s already holds these damaged bytes", store,
                             os.path.basename(target.path))
                return Kept(target.path)
            displaced = displaces(path, target.path)
            older = target.older if displaced else 0
            copy_file(path, target.path)
            _log.warning("%s: kept the damaged %s as %s%s", store, os.path.basename(path),
                         os.path.basename(target.path),
                         ", replacing the earlier copy there" if displaced else "")
            return Kept(target.path, displaced, older)
        except OSError as exc:
            _log.warning("%s: could not keep the damaged %s as %s (%r)", store, path,
                         os.path.basename(target.path), exc)
    bak = path + ".bak"
    try:
        displaced = displaces(path, bak)
        copy_file(path, bak)
    except OSError as exc:
        _log.warning("%s: could not back up the damaged %s at all (%r)", store, path, exc)
        if required:
            raise
        return None
    _log.warning("%s: no damaged slot could be written; kept the damaged %s as %s%s", store,
                 os.path.basename(path), os.path.basename(bak),
                 ", replacing the earlier copy there" if displaced else "")
    return Kept(bak, displaced)


def _same_bytes(a: str, b: str) -> bool:
    with open(a, "rb") as fa, open(b, "rb") as fb:
        return fa.read() == fb.read()


def remove_damaged(path: str, store: str) -> None:
    """Remove every ``keep_damaged`` slot of `path` (``remove_quietly``): a Clear's job, once its own
    copy is written, because a damaged copy can hold the very records the Clear wipes."""
    for slot in damaged_paths(path):
        remove_quietly(slot, store)


def report_unreadable(path: str, reason: str) -> None:
    """Log that `path` exists but cannot be used and is being read as empty — once per state of
    the file (its size and mtime), so a store read on every repaint cannot flood the log. The
    store's own ``.bak`` line follows when a save copies the bytes aside."""
    try:
        st = os.stat(path)
        key = (os.path.abspath(path), st.st_size, st.st_mtime_ns)
    except OSError:
        key = (os.path.abspath(path), reason)
    if key in _reported:
        return
    _reported.add(key)
    _log.warning("could not read %s (%s): it is read as empty", path, reason)


def read_object(path: str) -> tuple[bool, dict | None]:
    """``(True, parsed)`` when `path` exists and parses to a JSON object, else ``(False, None)``:
    absent, unreadable, not JSON, or not an object. The one place every store decides "genuine
    corruption" — the only case that falls back to empty and the only one that earns a backup —
    so a store's ``load`` and its pre-save backup check can never disagree. Absent is silent (every
    store starts that way); anything else that exists is reported (``report_unreadable``)."""
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        return False, None
    except OSError as exc:
        report_unreadable(path, exc.strerror or type(exc).__name__)
        return False, None
    except ValueError as exc:           # JSONDecodeError, UnicodeDecodeError
        report_unreadable(path, f"not valid JSON: {exc}")
        return False, None
    if not isinstance(data, dict):
        report_unreadable(path, f"a JSON {type(data).__name__}, not an object")
        return False, None
    return True, data
