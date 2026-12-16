"""CompareController: the dual-lap compare-mode behavioural cluster.

Compare mode shows two side-by-side video panes (left drives ALL telemetry; right is video-only)
playing "time into lap" from S/F, each with a per-pane "Δ vs other" badge. Owns the compare state
(on/off + pinned (A,B)), the enter/exit orchestration, and the per-tick upkeep.

Pacer-free, and it paints nothing itself: talks only to Session's public API + injected view
widgets + the shared PlaybackState (writes `followed_lap` to suspend auto-follow, reads `applied_t`
to seed pane A). It is NOT Qt-free at import, though — `theme` (for `format_delta_run` /
`delta_colour`, the app's single Δ formatter) and `video_view.PaneSpec` both pull PySide6 in, so
`tests/test_layering.py` pins this module in `QT_REACHING` rather than `ALLOWED_QT`.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING

from . import data_quality, theme
from ._signal import PrintedGap, fmt_time, lap_label, printed_gap_ms
from .library import PB_PRECISION_S, within_timing_precision
from .stats import printed_gap_s
from .video_view import PaneSpec

if TYPE_CHECKING:  # injected collaborators — typed for readers, not imported at runtime
    from .map_view import MapView
    from .playback_state import PlaybackState
    from .plots_view import PlotsView
    from .scrub_controller import ScrubController
    from .session import Session
    from .video_view import VideoView

# The seam hover's colour sentence for a pair with a ⚠ lap (`CompareController.pair_is_flagged`):
# the gap is never coloured there, so the timing-step sentence would be false. The app's one
# wording for it (the hero and the Laps table's Δbest header say the same).
FLAGGED_PAIR_CLAUSE = data_quality.FLAGGED_GAP_WHY


def _printed(d: float) -> float:
    """The Δ as the seam prints it (2 dp, through the app's one Δ formatter)."""
    return float(theme.format_delta_value(d).replace("\u2212", "-"))


# How far outside its clip a pane may report and still be "at this pass": the clip's own pause
# lands up to ~50 ms past its end on the real player (cool/compare-this-pass), a seek to the clip
# start can quantise just before it.
ANCHOR_SLACK_S = 0.5
# A playing pane this close to its clip end is treated as parked there, not armed: an end armed a
# frame before it would pause at once, and ▶ on a parked pair means "play on" (`keep_pass_clips`).
CLIP_ARM_MARGIN_S = 0.05
# A paused pane B this close (telemetry seconds) to pane A's place on track already shows it: the
# pause's seek is skipped. Half a frame at 29.97 fps — 0.3 m at the demo's 70 km/h apex.
SETTLE_SAME_PLACE_S = 0.017
# A parked pane whose time moves further than this (a step, a scrub, a seek) is no longer parked;
# a park landing a frame or two late, or the pause's own seek of pane B, stays parked.
PARK_MOVED_S = 0.1


class PassAnchor:
    """A compare AT ONE PASS WINDOW — a corner's entry to exit, or a sector's line to line (the
    `noun` it names): what the seam and both pane badges show while both panes are on that
    stretch's passes. THE READOUT RULE, per pane, at that pane's own time t:

      * BEFORE the entry (the lead-in): no number — "Δ —", neutral. The caption still names the
        stretch. A gap before it is not the gap through it.
      * INSIDE: the gap since the entry — this lap's Δ against the other at t, less its Δ at the
        entry (`Session.delta_between`, both warps off the best lap).
      * AFTER the exit: HELD at the gap through the stretch, the two passes' printed times apart
        (`stats.printed_gap_s`; pane B's the same, negated) — so the frame both panes pause on
        shows exactly the gap the status line names.
      * A pane OUTSIDE its clip ([start, end], `ANCHOR_SLACK_S` either side), once both have been
        inside: the comparison is no longer "this pass". The anchor is dropped and the readout
        goes back to the whole lap's Δ under the plain caption. So does a pane repoint, a reset to
        the start line, or the exit.

    Every number it shows is neutral, without its ▲/▼, inside `level_s`: the step two of the
    stretch's times are level under (`library.PB_PRECISION_S` for a corner, as the seam has
    always used; `stats.SECTOR_LEVEL_S` for a split, which carries more GPS noise). A sector's Δ
    of 0.2 s is a difference its timing cannot make, and is not coloured as one.

    `held_neutral` (a compare of the QUICKEST pass with the typical one, "Compare with my typical
    pass"): the held figure after the exit is printed as measured but never coloured, nor given
    a ▲/▼. It is the difference between these two passes as timed, not a verdict on them: the
    quickest of 14 noisy times is partly a lucky one. The offer itself now allows for that luck
    (`stats.quickest_luck_s`), yet at the reference noise 11 of the 50 quickest rows it still
    offers are truly under the step (studio/dev/probes/quickest_bias.py). A Coaching row's Compare
    (the typical pass against the BEST LAP's, on a row ranked by that loss) holds it neutral too:
    on synthetic seeds 1-8 with no planted habit, 8 of the 12 held gaps that would be coloured are
    truly under the step and 1 has the wrong sign (studio/dev/probes/coaching_compare_held_gap).

    `sides` holds per pane (entry, exit, clip start, clip end, Δ at the entry, held gap). `key` is
    the stretch's id (a corner's cid, a sector's `stats.sector_key`) and `pass_s` the two passes'
    printed times, (pane A's, pane B's): what "Export comparison video ▸ This pass" renders and
    names (`export_compare.build_pass_compare_spec`), with this same rule on its Δ plate."""

    def __init__(self, label: str, caption: str, sides: tuple[tuple, tuple], *,
                 noun: str = "corner", level_s: float = PB_PRECISION_S,
                 held_neutral: bool = False, key: int | None = None,
                 pass_s: tuple[float, float] | None = None):
        self.label = label
        self.caption = caption
        self.sides = sides
        self.noun = noun
        self.level_s = level_s
        self.held_neutral = held_neutral
        self.key = key
        self.pass_s = pass_s
        self.armed = False     # both panes have been inside their clips (the seeks landed)

    @classmethod
    def between(cls, session, a: int, b: int, label: str, caption: str, side_a: tuple,
                side_b: tuple, **kw) -> PassAnchor | None:
        """The anchor for lap `a` (pane A) against lap `b` at one stretch, each side that pane's
        (entry, exit, clip start, clip end, pass time) on the telemetry clock; `kw` as `__init__`.
        None when either entry Δ cannot be read."""
        d_a = session.delta_between(a, b, side_a[0])
        d_b = session.delta_between(b, a, side_b[0])
        if d_a is None or d_b is None:
            return None
        held = printed_gap_s(side_a[4], side_b[4])   # + = pane A's pass the slower
        return cls(label, caption, (
            (*map(float, side_a[:4]), float(d_a), held),
            (*map(float, side_b[:4]), float(d_b), -held)),
            pass_s=(float(side_a[4]), float(side_b[4])), **kw)

    def reads_level(self, d: float | None) -> bool:
        """Is readout `d` inside this stretch's step, so neutral and without its ▲/▼? Decided on the
        PRINTED value, as the seam has always decided."""
        return d is not None and abs(_printed(d)) < self.level_s

    def held(self, side: int, t: float) -> bool:
        """Is the pane past the exit, its readout the held gap?"""
        return t > self.sides[side][1]

    def inside(self, side: int, t: float) -> bool:
        _e, _x, start, end, _d0, _held = self.sides[side]
        return start - ANCHOR_SLACK_S <= t <= end + ANCHOR_SLACK_S

    def value(self, side: int, t: float, live: float | None) -> float | None:
        """The pane's readout at time `t` (`live` = its whole-lap Δ there), per the rule above."""
        entry, exit_, _s, _e, d0, held = self.sides[side]
        if t < entry:
            return None
        if t > exit_:
            return held
        return None if live is None else live - d0


class CompareController:
    # No pass anchored (set per instance in __init__; the class default keeps the badge and seam
    # formatters readable on a bare controller, as tests/test_compare.py builds one).
    _anchor: PassAnchor | None = None

    def __init__(
        self,
        session: Session,
        video: VideoView,
        plots: PlotsView,
        table,
        playback: PlaybackState,
        select_default: Callable[[], None],
        map_view: MapView | None = None,
        on_pair_changed: Callable[[], None] | None = None,
    ):
        self.session = session
        self.video = video
        self.plots = plots
        self.table = table
        self.map = map_view  # map ghost (lap B's kart); optional for tests
        self._on_pair_changed = on_pair_changed or (lambda: None)  # brake-glyph refresh on pair change
        # Shared PlaybackState: enter/exit writes `followed_lap` to suspend/restore auto-follow;
        # enter() reads `applied_t` to seed pane A.
        self.playback = playback
        self._select_default = select_default  # restore the table-driven chart selection on exit
        # Wired after construction; the per-tick early-out is bypassed during a distance-locked scrub.
        self.scrub: ScrubController | None = None

        self._compare = False
        self._compare_a: int | None = None  # primary (left) lap id
        self._compare_b: int | None = None  # secondary (right) lap id
        # Last (t_a, t_b) the badges/g were computed for; lets tick() early-out when neither pane
        # moved. Sentinel that no real (float, float) equals, so the first tick always applies.
        self._compare_last_t: object = None
        # A compare AT A PASS, a corner's or a sector's (`set_pass_anchor`, `PassAnchor`'s
        # readout rule). None for a compare of whole laps; any pair change, a reset to the line or
        # a pane leaving its clip drops it, and `on_anchor_dropped` tells the view (the one place
        # it hears "not this pass any more", whichever way it happened).
        self._anchor: PassAnchor | None = None
        self.on_anchor_dropped: Callable[[], None] | None = None
        # L in a compare at a pass: the PAIR loops (`set_pair_loop`), both panes restarting at
        # their own clip starts together. `on_pair_loop_changed` tells the view (the transport's
        # Loop toggle), whichever way it went on or off.
        self._pair_loop = False
        self.on_pair_loop_changed: Callable[[bool], None] | None = None
        # Cross-recording compare: when _cross, pane B's g / lap window / lap id / video source all
        # resolve against _session_b (the reference Session), not self.session. Dormant otherwise
        # (_session_b is self.session, byte-identical to same-recording compare).
        self._cross = False
        self._session_b: Session = session
        # F1: WHICH lap of the reference recording pane B is showing. None outside cross. It starts
        # at the adopted reference lap (`session.reference_lap_id()`) and moves with pane B's picker;
        # the Δ CHARTS/TABLE do NOT follow it (see on_pane_repoint), so this is also the flag that
        # decides whether pane B has to admit it is off the Δ baseline (_cross_caption_b).
        self._ref_lap_b: int | None = None
        # Sticky "prefer cross-recording compare" so toggling compare off/on after a cross compare
        # re-enters cross (keeping pane B's reference footage) instead of falling back to same-recording.
        self._prefer_cross = False
        # THE PAIR'S TWO STATES (`keep_pair_together`). Playing, both panes run on one clock since
        # they last showed the same place, so the gap between the pictures IS the time gap. Paused,
        # pane B is sought once to pane A's place on track, so the two still pictures compare line
        # and attitude. `_was_playing`, `_pane_was_playing` and `_last_t_a` are last tick's reads;
        # `_settle_due` is a pause whose one seek is still to come (it waits for pane A's position
        # to stop moving); `_correction` the pane-A time that seek was taken at, while its one
        # correction is still allowed; `_parked` each pane's time when it stopped at its own clip
        # end (None: not parked); `_user_paused` a pause of the driver's (Space), which is never a
        # park; `_shown_playing` the state the seam's tooltip last said (re-composed on a change).
        self._was_playing = False
        self._pane_was_playing = [False, False]
        self._last_t_a: float | None = None
        self._settle_due = False
        self._correction: float | None = None
        self._parked: list[float | None] = [None, None]
        self._user_paused = False
        self._shown_playing = False
        self._last_seek_b: float | None = None   # pane B's target of the last fan-out seek
        # The display unit each pane's speed prints in (CentralView seeds it and keeps it live).
        self._speed_unit: str | None = None
        # The Laps-table pick when compare was turned on, put back when the user turns it off
        # (`on_toggled`); None outside compare, and dropped by `forget_pick` for an exit the user
        # did not ask for (a race, a seek between laps, a timing edit).
        self._pick_before: list[int] | None = None
        # Where the playhead was when compare was turned on: (time, the lap it was in, pane A's
        # entry seek target — lap A's start). Entry parks pane A on its lap start, so without this
        # backing out left the playhead at the start/finish line, not where it was. Put back on
        # the way out (`_back_to_place`) only if the user never moved pane A inside compare: the
        # first time pane A is seen off that target (`_watch_place`, every tick), a pane-A lap
        # pick (`on_pane_repoint`) or a pass compare (`forget_place`) drops it for good, so a
        # move and a move back still stands. `_place_seen`: entry's own seek has been reported
        # (the real player reports it late; until then pane A still reads the old place).
        # Set in `_enter` with `_pick_before`, cleared by `exit` / `forget_pick` with it.
        self._place_before: tuple[float, int | None, float] | None = None
        self._place_seen = False

    def set_speed_unit(self, unit: str | None) -> None:
        """Print each pane's speed in `unit` from the next tick on — which this forces, since a
        still compare would otherwise early-out and leave the old unit on screen."""
        self._speed_unit = unit
        self.video.set_speed_unit(unit)
        self._compare_last_t = None

    def retick(self) -> None:
        """Run the per-tick upkeep NOW even though neither pane moved (a dial just turned on while
        paused has nothing to show until it does)."""
        self._compare_last_t = None
        self.tick()

    @property
    def session_b(self) -> Session:
        """The session pane B resolves against: self.session same-recording, the reference Session cross."""
        return self._session_b

    @property
    def cross(self) -> bool:
        """True iff this is a cross-recording compare."""
        return self._cross

    def set_scrub(self, scrub: ScrubController) -> None:
        """Inject the scrub controller after construction (mutually-referential wiring)."""
        self.scrub = scrub

    def clear_prefer_cross(self) -> None:
        """D5: drop the sticky cross-recording preference (see on_reference_cleared) so a later
        compare toggle enters SAME-recording compare, not a cross compare against a reference that
        no longer exists."""
        self._prefer_cross = False

    def on_reference_cleared(self) -> None:
        """The app dropped the cross-recording reference: leave any compare that was ABOUT it, then
        drop the sticky preference for the next one.

        QA-W2R-05: clearing used to do only the second half. `_cross` and `_session_b` therefore
        outlived the reference they pointed at — the video quadrant kept a "REFERENCE" pane naming
        the cleared recording and playing its footage behind a dead "Δ —" badge, while every menu
        item and the status chip said there was no reference, and the reference Session's arrays
        stayed alive on `_session_b` against clear_reference's own "frees its decode/arrays"
        docstring. A cross compare exists only for the reference, so clearing the reference ends
        it; a same-recording compare is untouched, because the reference was never what it was
        about. Ordered exit-then-forget so `exit()` restores the table-driven selection once,
        before the app's own reference-change refresh runs. The playhead goes back where it was
        when the compare began, if the user did not move it inside (`_back_to_place`): clearing
        the reference changes nothing about this recording's laps."""
        if self._cross:
            place, t_a = self._place_before, self.video.current_pane_time(0)
            self.exit()
            self._back_to_place(place, t_a)
        self.clear_prefer_cross()

    # --- read-only state the tick loop, scrub controller + auto-follow observe ---
    @property
    def active(self) -> bool:
        """True iff compare mode is on — the SINGLE source of truth for 'are we comparing'. VideoView
        is a dumb renderer that derives its two-pane layout from the live widget tree and is driven by
        this controller; it holds no compare flag. Auto-follow's re-point is suspended while True."""
        return self._compare

    @property
    def lap_a(self) -> int | None:
        return self._compare_a

    @property
    def lap_b(self) -> int | None:
        return self._compare_b

    # ------------------------------------------------------------------ slider/arrow distance-lock
    def fanout_seek_b(self, t_a: float, dragged: bool = False, settle: bool = False) -> bool:
        """The global scrub slider + arrow keys seek only pane A, which desyncs the pair in compare
        mode (D1). So distance-lock the same move to pane B: convert pane A's new playhead time
        `t_a` (TELEMETRY, like every time the panes emit and accept) to a track position (the Δ
        baseline's fraction through lap A's warp), then back to pane B's own telemetry time, and seek B there — the pane crosses to
        its own recording's media clock itself.
        No-op outside compare or if either lap is degenerate. Pane B resolves against session_b (the
        reference clock when cross). A slider HANDLE drag (`dragged`) seeks B through its drag path,
        as it does A: seeked once per move, B stayed frozen for the whole drag (QA 2026-09-26,
        LIFE-2).

        `settle` (the pause's one seek, `keep_pair_together`): at a pass, pane B's target is kept
        inside its clip, so the pause never drops the anchor; and no seek when pane B already
        shows that place (within `SETTLE_SAME_PLACE_S`). True when pane B was sought."""
        a, b = self._compare_a, self._compare_b
        if not self._compare or a is None or b is None:
            return False
        # Shared distance axis: pane A telemetry time → plot-x → pane B telemetry time (distance
        # mode, so the two laps' different lengths map to the same lap fraction).
        best_d = self.session.best_lap_total_distance()
        x = self.session.plot_x_at_media_time(a, t_a, "distance", best_distance=best_d)
        if x is None:
            return False
        t_b = self._session_b.media_time_at_plot_x(b, x, "distance", best_distance=best_d)
        if t_b is None:
            return False
        if settle:
            clips = self.pass_clips()
            if clips is not None:
                t_b = min(max(t_b, clips[1][0]), clips[1][1])
            if abs(self.video.current_pane_time(1) - t_b) < SETTLE_SAME_PLACE_S:
                return False
            # A paused seek shows the frame starting at or before its target: aim half a frame
            # past it, and the frame shown is the one NEAREST pane A's place, not up to a whole
            # frame behind it (0.5 m at the demo's C1 measured before; 0.03 m between the two
            # telemetry positions themselves).
            period = getattr(self.video.secondary, "frame_period_s", lambda: None)()
            if period is not None:
                t_b = min(t_b + period / 2, clips[1][1]) if clips is not None else t_b + period / 2
        (self.video.seek_pane_dragged if dragged else self.video.seek_pane)(1, t_b)
        self._last_seek_b = t_b
        return True

    # ------------------------------------------------------------------ per-tick upkeep
    def tick(self) -> None:
        """Per-tick compare upkeep (O(1)): pane B's g + both Δ badges + the F4 ghost; early-out when
        neither pane moved."""
        a, b = self._compare_a, self._compare_b
        if a is None or b is None:
            return
        scrubbing = self.scrub is not None and self.scrub.is_active
        if scrubbing:
            # Pane times lag during a distance-locked scrub, so drive from the scrub's own clamped
            # targets and bypass the early-out so the badges/g stay live.
            t_a = self.scrub.target
            t_b = (self.scrub.target_b if self.scrub.target_b is not None
                   else self.video.current_pane_time(1))
        else:
            t_a = self.video.current_pane_time(0)  # primary pane's global time
            t_b = self.video.current_pane_time(1)  # secondary pane's global time (read once)
        self._watch_place(t_a)
        if not scrubbing:
            # Early-out when NEITHER pane time changed since the last tick (mirrors the playback
            # _latest_t != _applied_t gate): paused/idle compare does zero badge/g work per tick.
            # Skipped while scrubbing so the badges/g track the drag, not the lagging pane times.
            if (t_a, t_b) == self._compare_last_t:
                return
        self._compare_last_t = (t_a, t_b)
        # Secondary g (the primary's g comes from the readout path). A no-op if the overlay is off.
        # Cross-recording: pane B's g comes from the REFERENCE session's own g(t) on its own clock.
        if self.video.is_gmeter_visible():
            # Settled while paused, as the primary's (`CentralView._feed_gmeter`).
            self.video.set_pane_g(1, self._session_b.g_at_time(t_b),
                                  settle=not self.video.is_playing())
        # Each pane's speed at its own position, beside its Δ — the hero's own accessor and
        # formatter, so pane A's reading is the hero's number. Cross: pane B reads the reference.
        unit = self._speed_unit
        self.video.set_pane_speed(0, theme.format_speed_run(self.session.speed_at_time(t_a), a,
                                                            unit))
        self.video.set_pane_speed(1, theme.format_speed_run(self._session_b.speed_at_time(t_b), b,
                                                            unit))
        # Each pane's Δ vs the OTHER lap, at that pane's own track position.
        if self._is_same_lap_pair(a, b):
            # Degenerate pair: the pickers cross-exclude, so this is only reachable if the pair is
            # set programmatically. Say what it is — two "Δ +0.00 s" badges read as a dead-even
            # comparison of two laps, not as one lap measured against itself.
            self._set_pane_badge(0, None, same_lap=True)
            self._set_pane_badge(1, None, same_lap=True)
            self.video.set_seam_delta(self.SAME_LAP_BADGE, None)
        elif self._cross:
            # Cross badge routing: pane A vs the reference, pane B (the reference) vs the primary.
            # Pane A's Δ is against the adopted reference (the session-wide baseline); pane B's is
            # against the lap pane B is actually SHOWING, which is the adopted lap until the picker
            # moves it. Passing `_ref_lap_b` is what stops the badge describing a lap that is not on
            # screen — with it None (never entered through enter_cross) this is the pre-F1 call.
            d_a = self._shown(a, t_a)          # vs the reference: its gap from A's flag on
            # Each Δ neutral when a lap it is measured between is ⚠: pane A's and the seam's
            # against the adopted lap (`pair_is_flagged`), pane B's against the lap it shows.
            flagged_a = self.pair_is_flagged()
            shown_lap_b = (self._ref_lap_b if self._ref_lap_b is not None
                           else self.session.reference_lap_id())
            self._set_pane_badge(0, d_a, neutral=flagged_a)
            # Pane B by the same rule: the printed-times gap from the REFERENCE lap's flag on.
            shown_b = (getattr(self.session, "reference_delta_shown", None)
                       or self.session.reference_delta_vs_lap)
            self._set_pane_badge(1, shown_b(a, t_b, self._ref_lap_b),
                                 neutral=self._gap_flagged(shown_lap_b))
            self._set_seam(d_a, neutral=flagged_a)
        else:
            d_a = self.session.delta_between(a, b, t_a)
            d_b = self.session.delta_between(b, a, t_b)
            anchor = self._anchor
            if anchor is None:   # each pane at its own flag states the lap's finished gap
                d_a, d_b = self._at_flag_gap(a, b, t_a, d_a), self._at_flag_gap(b, a, t_b, d_b)
            # A held gap shown as measured, not as a verdict; and any gap of a pair with a ⚠ lap
            # (`pair_is_flagged`), which is no gain or loss whatever its size.
            neutral_a = neutral_b = self.pair_is_flagged()
            if anchor is not None:   # a compare at a pass: `PassAnchor`'s readout rule
                both_in = anchor.inside(0, t_a) and anchor.inside(1, t_b)
                if both_in:
                    anchor.armed = True
                if anchor.armed and not both_in:
                    self._drop_anchor()          # a pane left the pass: the whole-lap Δ again
                elif not anchor.armed:
                    d_a = d_b = None             # the seeks to the lead-in have not landed yet
                else:
                    d_a = anchor.value(0, t_a, d_a)
                    d_b = anchor.value(1, t_b, d_b)
                    neutral_a = neutral_a or (anchor.held_neutral and anchor.held(0, t_a))
                    neutral_b = neutral_b or (anchor.held_neutral and anchor.held(1, t_b))
            self._set_pane_badge(0, d_a, neutral=neutral_a)
            self._set_pane_badge(1, d_b, neutral=neutral_b)
            self._set_seam(d_a, neutral=neutral_a)
        # F4 map ghost: lap B's kart at the same t_b the badge used (both panes play time-into-lap).
        if self.map is not None:
            if self._cross:
                # Cross ghost rides the fitted reference line, not the primary trace — and the line
                # of the lap pane B is SHOWING, which after a pane-B pick is not the adopted lap.
                # Both reads take the same `_ref_lap_b`, so the index can never be taken on one ring
                # and applied to another. A lap whose racing-line fit was refused has no ring at
                # all, so the ghost is simply not drawn (the map says why on its own surface) — the
                # Δ badge above is unaffected, because it is arc length and needs no fit.
                i = self.session.reference_overlay_index_at_progress(t_b, self._ref_lap_b)
                xy = self.session.reference_overlay_xy(self._ref_lap_b)
                if i is not None and xy is not None:
                    self.map.set_ghost_pos(float(xy[i, 0]), float(xy[i, 1]))
            else:
                self.map.set_ghost_index(self.session.index_at_time(t_b))

    def _shown(self, lap: int, t: float) -> float | None:
        """`Session.lap_delta_shown` (the running Δ, the finished gap from the flag on), or the
        plain `delta_at_lap` on a session double without it."""
        shown = getattr(self.session, "lap_delta_shown", None) or self.session.delta_at_lap
        return shown(lap, t)

    def _at_flag_gap(self, lap: int, other: int, t: float, d: float | None) -> float | None:
        """A pane's Δ `d` to the other pane's lap, or — once its own lap is at the flag
        (`Session.at_flag`, the instant the hero and the export switch at) — the difference of
        the two laps' PRINTED times (`printed_gap_ms`), as the Laps table's Time cells read."""
        at_flag = getattr(self.session, "at_flag", None)
        if d is None or at_flag is None or not at_flag(lap, t):
            return d
        return PrintedGap.of_ms(printed_gap_ms(self.session.lap_time(lap),
                                               self.session.lap_time(other)))

    def _is_same_lap_pair(self, a: int, b: int) -> bool:
        """True when both panes are showing the SAME lap of the SAME recording.

        Equal ids are not enough in cross mode: there the two ids index DIFFERENT recordings, so
        lap 41 of one and lap 41 of the other is a perfectly ordinary comparison and badging it
        "same lap" would be a new lie in place of the old one. It IS the same lap when the
        reference was taken from this session's own footage — which set_reference_session refuses,
        but which the badge must not depend on it refusing (QA-W2R-04: the check sat AFTER the
        cross branch, so the badge was simply unreachable while comparing against a reference,
        and a recording referenced against itself pinned the same lap of the same file in both
        panes with both badged 'Δ +0.00 s' as though measured)."""
        if a != b:
            return False
        if not self._cross:
            return True
        own = getattr(self.session, "reference_is_own_recording", None)
        return bool(callable(own) and own())

    # The badge for the degenerate "both panes on the same lap" pair (see tick()).
    SAME_LAP_BADGE = "same lap"

    def _set_pane_badge(self, side: int, d: float | None, *, same_lap: bool = False,
                        neutral: bool = False) -> None:
        """Format + colour a pane Δ badge via theme.format_delta_run (the app's SINGLE Δ formatter,
        so the badge carries the same ▲/▼ non-colour direction cue as the hero readout, the charts
        and the corner table — hand-rolling the f-string here dropped it) and theme.delta_colour
        (neutral when dead-even). At a pass (`PassAnchor`), neutral and arrowless inside its step,
        as the seam is: two passes level under it have no direction to show. `neutral`: always
        so (a typical-pass compare's held gap, `PassAnchor.held_neutral`)."""
        if same_lap:
            self.video.set_pane_badge(side, self.SAME_LAP_BADGE, None)
        elif d is not None and (neutral or (self._anchor is not None
                                            and self._anchor.reads_level(d))):
            self.video.set_pane_badge(side, theme.format_delta_run(d, arrow=False), None)
        else:
            self.video.set_pane_badge(side, theme.format_delta_run(d), theme.delta_colour(d))

    def _set_seam(self, d: float | None, *, neutral: bool = False) -> None:
        """The seam's big live Δ: pane A's badge value, the SAME float, never a second read.

        Coloured only OUTSIDE timing precision (`library.PB_PRECISION_S`, the one rule every
        "level / ahead / behind" lap verdict in the app applies). The badge's own dead band is
        5 ms, which is right for 11 px in a corner; at the hero's size a number that flashes red
        and green at ±0.01 s while two laps are level is a claim the timing cannot make. Inside
        the band the number is still printed, neutral and without its ▲/▼, so it never hides. At
        a pass (`PassAnchor`) the band is that stretch's own step, a sector's wider one; `neutral`
        prints it neutral whatever its size (a typical-pass compare's held gap).

        Decided on the PRINTED value, as the Laps table's Δbest decides on the gap it prints:
        0.0699 and 0.0700 both print `+0.07`, and two equal strings must not look different."""
        if d is not None and (neutral or (within_timing_precision(_printed(d))
                                          if self._anchor is None
                                          else self._anchor.reads_level(d))):
            self.video.set_seam_delta(theme.format_delta_run(d, arrow=False), None)
        else:
            self.video.set_seam_delta(theme.format_delta_run(d), theme.delta_colour(d))

    def _sync_seam_pair(self) -> None:
        """Name the pair the seam Δ measures, in the pickers' own lap labels — once per pair change,
        never per tick. Cross: pane A's Δ is against the ADOPTED reference lap (see tick), so that
        is the lap it names, whichever reference lap pane B happens to be playing."""
        a, b = self._compare_a, self._compare_b
        if a is None or b is None:
            return
        if self._cross:
            adopted = self.session.reference_lap_id()
            # Pane B is playing ANOTHER lap of the reference than the one pane A's Δ is measured
            # against (F1): the seam would then name one lap while the picture under it plays
            # another, beside pane B's own badge measured against the lap it shows. HIDDEN rather
            # than re-pointed, because the only Δ against that lap is pane B's badge, read at pane
            # B's place — a seam figure "following the panes" would be new maths. Pane B's caption
            # already says the charts and table stay on the adopted lap.
            self.video.set_seam_shown(self._ref_lap_b is None or self._ref_lap_b == adopted)
            ref = f"ref lap {lap_label(adopted)}" if adopted is not None else "ref"
            caption, other = f"lap {lap_label(a)} vs {ref}", "the reference lap"
        else:
            self.video.set_seam_shown(True)
            caption, other = f"lap {lap_label(a)} vs lap {lap_label(b)}", f"lap {lap_label(b)}"
        since = ""
        if self._anchor is not None:
            label = self._anchor.label
            caption = self._anchor.caption
            noun = self._anchor.noun
            since = (f"Counted from {label}'s entry: no number in the lead-in, the gap since the "
                     f"entry through {label}, and after its exit the gap through the whole {noun}, "
                     f"held. A pane leaving the {noun}'s clip goes back to the laps' gap since the "
                     "start line. ")
        step = PB_PRECISION_S if self._anchor is None else self._anchor.level_s
        if self.pair_is_flagged():
            colour = FLAGGED_PAIR_CLAUSE
        elif self._anchor is not None and self._anchor.held_neutral:
            # A typical-pass compare or a Coaching row's: the colour of the live gap is the timing
            # step's, and the held figure is a measurement of two passes, never a verdict
            # (`PassAnchor.held_neutral`).
            noun = self._anchor.noun
            colour = (f"Inside the {noun} the gap is coloured only beyond ±{step:.2f} s. After "
                      f"the exit it holds the difference between these two passes as timed, "
                      "neutral, because a pass picked out of many (the quickest, or your best "
                      "lap's) is partly luck.")
        else:
            colour = (f"Coloured only beyond timing precision (±{step:.2f} s); inside it the "
                      "two laps are level and the number stays neutral.")
        # The NUMBER is always measured at each pane's own place on track; the PICTURES are only
        # at the same place while paused (`keep_pair_together`): the first line says which.
        state = self.transport_sentence()
        tip = (state[:1].upper() + state[1:] + ".\n"
               f"The Δ is lap {lap_label(a)} against {other} at the same place on track: − is "
               "ahead. " + since + colour)
        self.video.set_seam_pair(caption, tip)

    # ------------------------------------------------------------------ enter / exit
    def on_toggled(self, on: bool) -> None:
        """on=True enters compare (re-enter cross if _prefer_cross + reference loaded, else
        same-recording, with same-recording fallback if cross setup fails); on=False exits."""
        if on:
            if self._prefer_cross and self.session.reference_session() is not None:
                if self.enter_cross():
                    return
                # Cross re-entry failed — drop the sticky preference, fall through to same-recording.
                self._prefer_cross = False
            self.enter()
        else:
            # Backing out puts you where you were: the pick from before compare comes back, as
            # long as the table still shows the pair (a lap pick or a pass compare's own restore
            # changed it first and stands) and every lap of it still exists. A disabled button is
            # a timing edit's forced exit (`VideoView.set_compare_enabled`), not the user's. The
            # playhead comes back under the same rule (`_back_to_place`): a lap pick seeks itself.
            btn = getattr(self.video, "compare_btn", None)
            forced = btn is not None and not btn.isEnabled()
            before = None if forced else self._pick_before
            place = None if forced else self._place_before
            t_a = self.video.current_pane_time(0)
            shown = self._shown_pair()
            self.exit()
            sel = getattr(self.table, "selected_lap_ids", lambda: [])()
            valid = self.session.valid_lap_ids()
            toggled = bool(shown) and sorted(sel) == sorted(shown)
            back = self._back_to_place(place, t_a) if toggled else None
            if before and toggled and all(lid in valid for lid in before):
                self.table.select(before)
                self.plots.set_laps(before)
                # `exit` freed the auto-follow, so the next frame inside a lap is an "edge" that
                # re-points the charts to that lap + the best: ▶ in the restored lap would undo the
                # restore on its first frame. A playhead inside the pick is followed already (as a
                # pick's own seek seeds it); one elsewhere is still followed on the next frame.
                lap = self.session.lap_at_time(self.playback.applied_t if back is None else back)
                if lap in before:
                    self.playback.followed_lap = lap
                self._on_pair_changed()

    def _watch_place(self, t_a: float | None) -> None:
        """Per tick: once entry's seek has been reported (pane A within half a frame of its
        target), the first report more than half a frame away is the user moving pane A — a
        scrub, ▶, a step, a jump — and the place from before compare is dropped for good."""
        place = self._place_before
        if place is None or t_a is None:
            return
        on_target = abs(t_a - place[2]) <= SETTLE_SAME_PLACE_S
        if not self._place_seen:
            self._place_seen = on_target
        elif not on_target:
            self._place_before = None

    def _back_to_place(self, place: tuple[float, int | None, float] | None,
                       t_a: float) -> float | None:
        """After an exit: put the playhead back where it was when compare was turned on, with ONE
        seek of the primary pane (paused, as entry left it). `place` is None once the user moved
        pane A (`_watch_place`); pane A (`t_a`, read before the exit) must also still sit within
        half a frame (`SETTLE_SAME_PLACE_S`) of entry's target, which covers a move made after
        the last tick. The lap checks below are DEFENSIVE: no path reaches them today (every
        timing edit — a drag, Undo, Revert — forces the exit BEFORE it re-segments, through
        `CentralView._retime`, and Clear reference restores before the laps change), but they keep
        a later caller from seeking to a time whose lap has gone. The time restored, or None."""
        if place is None:
            return None
        t, lap, target = place
        if abs(t_a - target) > SETTLE_SAME_PLACE_S:
            return None
        if self.session.lap_at_time(t) != lap or (
                lap is not None and lap not in self.session.valid_lap_ids()):
            return None
        self.video.seek(t)
        self.playback.latest_t = t       # the next tick applies it: readout, hero, marker, charts
        return t

    def forget_pick(self) -> None:
        """The exit about to come is not the user's own toggle: keep today's pair-stays rule (and
        the playhead where the exit leaves it)."""
        self._pick_before = None
        self.forget_place()

    def forget_place(self) -> None:
        """Compare off is not to put the playhead back: pane A was sent somewhere on purpose (a
        pass compare's corner), or the exit about to come is not the user's toggle."""
        self._place_before = None

    def _shown_pair(self) -> list[int]:
        if self._compare_a is None:
            return []
        return [self._compare_a] if self._cross else [self._compare_a, self._compare_b]

    def enter(self) -> None:
        # same-recording entry: reset cross routing + drop sticky cross pref
        self._cross = False
        self._session_b = self.session
        self._prefer_cross = False
        valid = self.session.valid_lap_ids()
        if len(valid) < 2:
            return  # the toggle should be disabled, but guard anyway
        best = self.session.best_lap_id()
        # A = the lap the playhead is currently in, else the primary table selection, else best.
        a = self.session.lap_at_time(self.playback.applied_t or 0.0)
        if a is None or a not in valid:
            sel = [lid for lid in self.plots.selected_lap_ids() if lid in valid]
            a = sel[0] if sel else (best if best in valid else valid[0])
        # B = best; if A already is best, pick the next-fastest valid lap as B.
        b = best if best is not None and best in valid else None
        if b is None or b == a:
            # The next-best lap, so never a ⚠ lap (a dropout, or a cut that left the line and is
            # quicker for it: `lap_out_of_bests`) while a clean one exists.
            out = getattr(self.session, "lap_out_of_bests", lambda _i: False)
            others = sorted((lid for lid in valid if lid != a),
                            key=lambda lid: (bool(out(lid)), self.session.lap_time(lid)))
            b = others[0] if others else a
        self.enter_pair(a, b)

    def enter_pair(self, a: int, b: int) -> bool:
        """Same-recording compare of THIS pair: lap `a` in pane A (it drives the charts' cursor),
        lap `b` in pane B. `enter` picks the pair from the playhead and the best lap; a Coaching
        row's Compare names it (the corner's typical pass against the best lap). False, and still
        out of compare, for an invalid or degenerate pair."""
        self._cross = False
        self._session_b = self.session
        self._prefer_cross = False
        valid = self.session.valid_lap_ids()
        if a not in valid or b not in valid or a == b:
            return False
        wa, wb = self.session.lap_window(a), self.session.lap_window(b)
        if wa is None or wb is None:
            return False  # degenerate window — stay out of compare (flags above are reset)
        # Each picker lists every valid lap EXCEPT the one the other pane holds (see _picker_items).
        ids_a, labels_a = self._picker_items(valid, b)
        ids_b, labels_b = self._picker_items(valid, a)
        # Both panes are laps of this recording; source=None reuses the primary ChapterMap.
        spec_a = PaneSpec(a, wa, self._lap_caption(a), source=None,
                          choices=ids_a, choice_labels=labels_a)
        spec_b = PaneSpec(b, wb, self._lap_caption(b), source=None,
                          choices=ids_b, choice_labels=labels_b)
        self._enter(spec_a, spec_b)
        return True

    def _enter(self, spec_a: PaneSpec, spec_b: PaneSpec) -> None:
        """Shared enter tail: pin (A,B), build panes, realign S/F, drive overlay + per-pane g,
        suspend auto-follow on A. Overlay is [A,B] same-recording, [A] cross (pane B is the
        reference baseline). Callers set _cross/_session_b first."""
        a, b = spec_a.lap_id, spec_b.lap_id
        if not self._compare:
            self._pick_before = list(getattr(self.table, "selected_lap_ids", lambda: [])())
            # A Coaching row's Compare started while comparing comes here after a plain `exit`,
            # so `t` is the old compare's pane A, not a place the user chose; it is never used:
            # every pass compare drops it at once (`CentralView._enter_pass_pair`, forget_place).
            t = self.playback.applied_t
            self._place_before = (None if t is None else (
                t, self.session.lap_at_time(t), spec_a.window[0] + theme.LAP_SEEK_NUDGE_S))
            self._place_seen = False
        self._compare = True
        self._compare_a, self._compare_b = a, b
        self.video.set_compare(spec_a, spec_b)
        self._reset_pair_to_start()
        self.plots.set_laps([a] if self._cross else [a, b])
        self.video.set_pane_gmeter_lap(0, a)
        self.video.set_pane_gmeter_lap(1, b)
        self._sync_seam_pair()
        # Freeze followed_lap on A so the per-tick edge never re-points the charts while comparing.
        self.playback.followed_lap = a
        self._compare_last_t = None  # force the next tick() to recompute for the new pair
        self._mirror_table()
        self._on_pair_changed()  # refresh the brake glyphs for the compared pair

    def _mirror_table(self) -> None:
        """Show the compared laps in the Laps table, silently (`LapTable.select` emits nothing), so
        the table tells the panes' story too. It kept the PRE-compare selection, which made a click
        on that still-highlighted row a non-pick and a ⌘-click or ↓ act on a stale selection. With
        the pair mirrored, a click on one pair row is a pick of that lap (and ends compare); turning
        compare off puts the pre-compare pick back (`on_toggled`). Guarded for table stand-ins."""
        select = getattr(self.table, "select", None)
        if callable(select) and self._compare_a is not None:
            select([self._compare_a] if self._cross else [self._compare_a, self._compare_b])

    def enter_cross(self, lap_a: int | None = None) -> bool:
        """Enter cross-recording compare: pane A = this recording's lap, pane B = the reference
        recording's lap with its own footage/telemetry. Returns False (no-op) if no reference is
        loaded or the windows are degenerate.

        `lap_a` pins pane A to that valid lap — "Compare with your previous PB" opens on this
        session's BEST lap, wherever the playhead is. None keeps the lap the playhead is in.

        F1: pane B's picker lists EVERY comparable lap of the reference recording
        (`session.reference_lap_choices()`), not just the adopted one. It opens on the adopted lap,
        so entering compare is unchanged; picking another moves pane B's footage, window, Δ badge
        and map ghost, and NOT the Δ charts/table — see on_pane_repoint for why, and
        _cross_caption_b for where pane B admits the difference."""
        ref_sess = self.session.reference_session()
        ref_lap = self.session.reference_lap_id()
        if ref_sess is None or ref_lap is None:
            return False
        valid = self.session.valid_lap_ids()
        if not valid:
            return False
        best = self.session.best_lap_id()
        # Pane A = the pinned lap, else the lap the playhead is in, else the primary table
        # selection, else best/first.
        a = lap_a if lap_a in valid else self.session.lap_at_time(self.playback.applied_t or 0.0)
        if a is None or a not in valid:
            sel = [lid for lid in self.plots.selected_lap_ids() if lid in valid]
            a = sel[0] if sel else (best if best is not None and best in valid else valid[0])
        wa = self.session.lap_window(a)
        wb = ref_sess.lap_window(ref_lap)  # the reference lap's window on the REFERENCE clock
        if wa is None or wb is None:
            return False
        # Set the cross routing flags BEFORE _enter so the overlay + per-tick feeds use the reference.
        self._cross = True
        self._session_b = ref_sess
        self._prefer_cross = True  # so a later toggle off/on re-enters cross
        self._ref_lap_b = ref_lap  # pane B OPENS on the adopted lap — the Δ baseline
        cap_b = self._cross_caption_b(ref_sess, ref_lap)
        # Pane B's spec is the only cross-vs-same difference: reference footage + a picker over the
        # reference recording's own comparable laps (F1). No cross-exclusion here — the two lap ids
        # index DIFFERENT recordings, so an equal id is not the same lap (see _picker_items /
        # _other_lap).
        ids_a, labels_a = self._picker_items(valid, None)
        ids_b, labels_b = self._ref_picker_items(ref_sess, ref_lap)
        spec_a = PaneSpec(a, wa, self._lap_caption(a), source=None,
                          choices=ids_a, choice_labels=labels_a)
        spec_b = PaneSpec(ref_lap, wb, cap_b,
                          source=(ref_sess.chapters or ref_sess.video_path),
                          choices=ids_b, choice_labels=labels_b)
        self._enter(spec_a, spec_b)
        return True

    def _ref_picker_items(self, ref_sess: Session, current: int) -> tuple[list[int], list[str]]:
        """Pane B's picker contents in a CROSS compare: the reference recording's COMPARABLE laps
        (`Session.reference_lap_choices`), with parallel labels.

        `current` is always offered even if the session declines to list it. Two reasons: a picker
        that does not contain its own selection leaves the combo showing an item it cannot re-select
        (video_view.set_lap_choices only selects `current` when it is in `ids`), and a session double
        without the F1 seam would otherwise strand pane B on an EMPTY picker — the getattr guard is
        the same one every other duck-typed session read here uses."""
        choices = getattr(self.session, "reference_lap_choices", None)
        ids = list(choices()) if callable(choices) else []
        if current not in ids:
            ids = [current, *ids]
        return ids, [self._ref_choice_label(ref_sess, lid) for lid in ids]

    def _repoint_reference_pane(self, lap_id: int) -> None:
        """Pane B's picker moved to another lap OF THE REFERENCE RECORDING (F1).

        WHAT MOVES: pane B's lap, its window (on the REFERENCE clock), its caption, its g scope, and
        — through `_ref_lap_b` — its Δ badge and the map ghost, so every surface describing pane B
        describes the lap now in it.

        WHAT DOES NOT: the Δ charts, the lap table and the sector guides. Those are measured against
        the ADOPTED reference lap, which is a SESSION-WIDE baseline (`Session.reference_lap_id`) —
        `corners.invalidate_stats()`, the per-corner Δ columns and the chart x-axis extent are all
        derived from it. Re-adopting on a video pick would silently recompute the whole comparison
        because the user wanted to watch a different lap of their friend's footage, and it would move
        the golden fingerprint with it. So the baseline stays put and pane B SAYS it is off it (see
        `_cross_caption_b`) rather than leaving the two to disagree in silence.

        The lap is validated against `reference_lap_choices()` — the picker's own contents — so a
        programmatic repoint cannot land pane B on a reference lap the session refused as
        incomparable.

        THE SEEK COST IS THE ORDINARY ONE. This re-seeks both panes to their lap starts, exactly as
        a same-recording repoint does, once per pick. It is not the per-frame corrective seek the
        ~765 ms dual-seek measurement refused: that figure killed holding a distance LOCK during
        playback, where the seek recurs every frame. The other cost a pick can incur — building the
        picked lap's racing line, measured at 0.210-0.556 s — is paid once and memoized by
        `Session._reference_view`, never on the tick."""
        ref_sess = self._session_b
        adopted = self.session.reference_lap_id()
        choices = getattr(self.session, "reference_lap_choices", None)
        allowed = list(choices()) if callable(choices) else []
        if lap_id not in allowed and lap_id != adopted:
            return
        window = ref_sess.lap_window(lap_id)
        if window is None:
            return
        self._ref_lap_b = lap_id
        self._compare_b = lap_id  # in cross, pane B's id indexes the REFERENCE recording
        ids, labels = self._ref_picker_items(ref_sess, lap_id)
        self.video.reseed_pane(1, PaneSpec(
            lap_id, window, self._cross_caption_b(ref_sess, lap_id),
            choices=ids, choice_labels=labels))
        self.video.set_pane_gmeter_lap(1, lap_id)
        self._sync_seam_pair()
        # Realign the pair at S/F so the two laps roll together from the start line, as on entry.
        self._reset_pair_to_start()
        # The chart overlay stays [A] and auto-follow stays frozen on A — a cross compare draws the
        # primary lap alone (the reference is the baseline, not a second curve), and that is true
        # whichever reference lap pane B is playing.
        self.plots.set_laps([self._compare_a])
        self.playback.followed_lap = self._compare_a
        self._compare_last_t = None  # force the next tick() to recompute for the new pane-B lap
        self._on_pair_changed()

    def _cross_caption_b(self, ref_sess: Session, ref_lap: int) -> str:
        """Pane B CAPTION for cross compare (the pane's tooltip): reference label + lap + time.

        F1: when pane B is showing a lap OTHER than the adopted reference lap, the caption says so
        and names the lap the Δ charts and table are still measured against. Without that sentence
        the window holds two honest numbers that contradict each other — a pane badged against lap 12
        beside a Δ chart drawn against lap 41 — with nothing on screen saying which is which. That is
        the failure this campaign kept finding (a trust card claiming a clock the overlays did not
        use; a g-meter refusing the accelerometer in silence), so the pane admits it instead."""
        label = self.session.reference_label() or "reference"
        caption = f"{label} · lap {lap_label(ref_lap)} · {fmt_time(ref_sess.lap_time(ref_lap))}"
        # getattr-guarded like every other duck-typed session read here: a stand-in session that
        # cannot say which lap was adopted has no baseline to be off, so it gets the bare caption.
        adopted_fn = getattr(self.session, "reference_lap_id", None)
        adopted = adopted_fn() if callable(adopted_fn) else None
        if adopted is not None and ref_lap != adopted:
            caption += (f" — this pane only; the Δ charts and lap table still compare against "
                        f"lap {lap_label(adopted)}, this reference's best")
        return caption

    def _ref_choice_label(self, ref_sess: Session, ref_lap: int) -> str:
        """Pane B's PICKER ITEM for cross compare: the lap, in the same shape every other picker
        item takes. It used to be the caption above — recording label and all — and a recording
        name is unbounded: `GX010099 · Tuesday evening · lap 1 · 0:37.955` measured 281 px inside a
        238 px combo, so the item elided and what it elided away was the LAP TIME, in the one
        control that exists to carry it. The recording is a property of the PANE, not of the lap it
        holds: it stays in the pane's tooltip (set_caption) and in the window's permanent reference
        status chip, which is the same call the charts header's `Δ TO REF` label already makes."""
        return f"lap {lap_label(ref_lap)}  ({fmt_time(ref_sess.lap_time(ref_lap))})"

    def set_pass_anchor(self, label: str, caption: str, side_a: tuple, side_b: tuple, *,
                        noun: str = "corner", level_s: float = PB_PRECISION_S,
                        held_neutral: bool = False, key: int | None = None) -> bool:
        """Anchor both Δ badges and the seam at the pass through `label`, a corner or a sector
        (`noun`; `PassAnchor`'s readout rule, neutral inside `level_s`, the held gap neutral with
        `held_neutral`), under the seam `caption`
        that names the pair for the whole comparison. Each side is that pane's (entry, exit, clip
        start, clip end, pass time) on the telemetry clock; `key` the stretch's id, which the
        compare export's "This pass" renders. Same-recording pairs only; False (whole-lap Δ kept)
        when either entry Δ cannot be read."""
        a, b = self._compare_a, self._compare_b
        if not self._compare or self._cross or a is None or b is None:
            return False
        anchor = PassAnchor.between(self.session, a, b, label, caption, side_a, side_b,
                                    noun=noun, level_s=float(level_s), held_neutral=held_neutral,
                                    key=key)
        if anchor is None:
            return False
        self._anchor = anchor
        self._compare_last_t = None
        self._sync_seam_pair()
        return True

    def pass_anchor(self) -> str | None:
        """The stretch the Δ readouts are anchored at ("C3", "S1"), or None for a whole-lap
        compare."""
        return None if self._anchor is None else self._anchor.label

    def anchored_delta(self, t: float) -> tuple[float | None, bool] | None:
        """Pane A's readout at pane-A time `t` under the pass anchor — the seam's number, by the
        same rule and from the same datum (`PassAnchor.value`, its Δ at the entry) — and whether it
        prints neutral (a held gap shown as measured, `held_neutral`). None with no anchor. Read
        off `t` alone, not the arming: the hero reads it before this tick's badges do."""
        anchor, a, b = self._anchor, self._compare_a, self._compare_b
        if anchor is None or a is None or b is None:
            return None
        live = self.session.delta_between(a, b, t)
        return anchor.value(0, t, live), ((anchor.held_neutral and anchor.held(0, t))
                                          or self.pair_is_flagged())

    def _gap_flagged(self, lap_b: int | None) -> bool:
        """Whether a Δ measured between pane A's lap and `lap_b` (a lap of pane B's recording)
        reads neutral: either lap is ⚠ (`data_quality.gap_is_neutral`, each against its own
        recording's ⚠ set). The compare export's pill follows the same rule for its pair
        (`export_compare.build_frames`)."""
        return (data_quality.gap_is_neutral(self._compare_a,
                                            data_quality.not_counted_ids_now(self.session))
                or data_quality.gap_is_neutral(lap_b,
                                               data_quality.not_counted_ids_now(self._session_b)))

    def pair_is_flagged(self) -> bool:
        """Whether pane A's Δ — its badge, the seam, the hero at a pass — reads neutral, decided
        from the two laps that Δ is MEASURED between. Same recording: the two panes' laps. Cross:
        pane A's lap and the ADOPTED reference lap (`Session.reference_lap_id`), which is pane A's
        baseline even after pane B's picker moved to another reference lap (F1) — pane B's own
        badge is against the lap it shows, and is decided apart (`tick`)."""
        if self._cross:
            return self._gap_flagged(self.session.reference_lap_id())
        return self._gap_flagged(self._compare_b)

    @property
    def anchor(self) -> PassAnchor | None:
        """The pass the compare is anchored at, its readout rule and its windows, or None."""
        return self._anchor

    # ------------------------------------------------------------------ the pass's clip ends
    def pass_clips(self) -> tuple[tuple[float, float], tuple[float, float]] | None:
        """Each pane's clip (start, end) on the telemetry clock while the compare is anchored at a
        pass — its lead-in to PASS_TAIL_S after its own exit (`Session.stretch_clip`, what the
        anchor was built from) — else None."""
        anchor = self._anchor
        if anchor is None:
            return None
        (_e, _x, s_a, e_a, *_r), (_e2, _x2, s_b, e_b, *_r2) = anchor.sides
        return (s_a, e_a), (s_b, e_b)

    def keep_pass_clips(self) -> None:
        """Per tick while comparing at a pass: each PLAYING pane inside its clip and short of its
        end has that end armed (`PlayerPane.set_clip_end`), so each pane pauses at its OWN exit +
        PASS_TAIL_S and stays "at this pass" — the anchor held, the readout still since the entry.
        A corner compare from a Coaching row is entered paused and played with Space, and ▶ drops
        any clip end set before it (`PlayerPane.play`): this is what arms it after. A pane whose
        report is still at its old end (a restart's seek not landed yet) waits a tick. A few
        attribute reads per tick and one call per arming, never a seek."""
        clips = self.pass_clips()
        panes = (self.video.pane, self.video.secondary)
        if clips is None or panes[1] is None:
            return
        for pane, (start, end) in zip(panes, clips, strict=True):
            if (pane.is_playing() and pane.clip_end() is None
                    and start - ANCHOR_SLACK_S <= pane.current_global_time() < end - CLIP_ARM_MARGIN_S):
                pane.set_clip_end(end)

    # ------------------------------------------------------------------ playing vs paused
    # RULING (wave 28): PLAYING stays real time — both panes on one clock since they last showed
    # the same place, so the quicker pass pulls ahead on screen and the gap between the pictures IS
    # the time gap; it costs no seek. PAUSED — Space, the clip's own park, the lap end — pane B is
    # sought ONCE to pane A's place on track (`fanout_seek_b`, the slider's distance lock), so the
    # two still pictures show the same place and the driver can compare line and attitude. One
    # seek per pause (and at most one correction, for a late report of pane A's), never during
    # play: the live, per-frame distance lock stays refused (a dual seek measured 765 ms;
    # refused-2026-09). ▶ plays on from there, in real time again.
    #
    # AT A PASS SPACE IS ONE TRANSPORT FOR THE PAIR (`toggle_pair`): either pane playing → both
    # pause; both paused → both resume, but a pane PARKED at its own clip end stays there until
    # the other arrives; both parked → the pair replays from its two clip starts, looped or not
    # — it never plays out of the corner (leaving it is a scrub, a lap pick, C or Esc). "Parked"
    # is the controller's own record (`_parked`): a pane seen to stop at its clip end with no
    # pause of the driver's in between — never a Space pressed 30 ms before the end.
    def keep_pair_together(self) -> None:
        """Per tick while comparing (`CentralView.tick`, not while scrubbing): the pass's clip ends
        armed while playing, each pane's park recorded, the pair's loop restarted whenever both
        are parked, and on a pause the one seek that puts pane B at pane A's place. That seek waits
        for pane A's reported time to stand still for a tick (taken from where A's picture stopped,
        not from a report in flight); one later report of A's that moves it by more than half a
        frame gets ONE correction. A slider held down owns the panes (its drag already locks B).
        Otherwise a handful of attribute reads, and the tooltip re-composed only on a change."""
        panes = (self.video.pane, self.video.secondary)
        if not self._compare or panes[1] is None:
            return
        on = [p.is_playing() for p in panes]
        times = [p.current_global_time() for p in panes]
        clips = self.pass_clips()
        if clips is not None:
            for i in (0, 1):
                end = clips[i][1]
                if self._pane_was_playing[i] and not on[i] and not self._user_paused \
                        and times[i] >= end - CLIP_ARM_MARGIN_S:
                    self._parked[i] = times[i]        # stopped at its own clip end: parked
                elif self._parked[i] is not None and (
                        on[i] or abs(times[i] - self._parked[i]) > PARK_MOVED_S):
                    self._parked[i] = None            # replayed, stepped, scrubbed: not parked
        playing = any(on)
        t_a = times[0]
        if playing:
            self._settle_due = False
            self._correction = None
            self.keep_pass_clips()
        elif self._pair_loop and self.pair_parked():
            self._restart_pair()                       # both at their ends: round again, together
            playing = True
        elif self._was_playing:
            self._settle_due = True       # just paused: its seek once A's position has landed
        elif self._settle_due and t_a == self._last_t_a and not self._slider_held():
            self._settle_due = False
            self._settle(t_a)
            self._correction = t_a        # one correction allowed, against this pane-A time
        elif self._correction is not None and t_a != self._correction and not self._slider_held():
            moved = abs(t_a - self._correction) > self._half_frame()
            self._correction = None       # never a second one in this pause
            if moved:
                self._settle(t_a)
        self._was_playing = playing
        self._pane_was_playing = [p.is_playing() for p in panes]
        self._last_t_a = t_a
        if playing != self._shown_playing:
            self._shown_playing = playing
            self._sync_seam_pair()

    def _settle(self, t_a: float) -> None:
        """The pause's seek of pane B to pane A's place; a parked pane B stays parked there."""
        if self.fanout_seek_b(t_a, settle=True) and self._parked[1] is not None:
            self._parked[1] = self._last_seek_b   # where the seek sends it, not a stale report

    def _half_frame(self) -> float:
        period = getattr(self.video.secondary, "frame_period_s", lambda: None)()
        return period / 2 if period is not None else SETTLE_SAME_PLACE_S

    def pair_parked(self) -> bool:
        """Both panes parked at their own clip ends (the controller's record, not a guess)."""
        return self.pass_clips() is not None and None not in self._parked

    def toggle_pair(self) -> bool:
        """Space at a pass: the pair's transport (see above). False outside a compare at a pass,
        where Space is the view's own."""
        panes = (self.video.pane, self.video.secondary)
        if not self._compare or self.pass_clips() is None or panes[1] is None:
            return False
        if any(p.is_playing() for p in panes):
            self._user_paused = True
            for pane in panes:
                if pane.is_playing():
                    pane.pause()
            return True
        if self.pair_parked():
            self._restart_pair()          # the corner again, from both clip starts
            return True
        self._user_paused = False
        for pane, parked in zip(panes, self._parked, strict=True):
            if parked is None:
                pane.play()               # a parked pane waits for the other at its end
        self._was_playing = True
        return True

    # ------------------------------------------------------------------ the pair's loop
    # L in a compare at a pass loops the pass in BOTH panes. Each pane plays its own clip in real
    # time and parks at its own end (`keep_pass_clips`); whenever BOTH are parked, both are sought
    # back to their own clip starts and played in the same tick. They cannot drift across loops:
    # every lap of the loop starts from the same two clip starts, whatever happened in the last
    # one. Not a reel (refused-2026-09 §31): the same pair of passes repeats, nothing advances.
    # A whole-lap compare still refuses it: two laps seconds apart in length, one pane would sit
    # parked for seconds every lap of the loop.
    def pair_looping(self) -> bool:
        return self._pair_loop

    def set_pair_loop(self, on: bool) -> bool:
        """The pair's loop on / off. On needs a pass (False otherwise, nothing changes); turned on
        while paused it plays (`toggle_pair`'s resume or replay). Off: the pair plays out its
        clips and parks at its ends."""
        on = bool(on)
        if on and self.pass_clips() is None:
            return False
        if on == self._pair_loop:
            return True
        self._pair_loop = on
        if self.on_pair_loop_changed is not None:
            self.on_pair_loop_changed(on)
        panes = (self.video.pane, self.video.secondary)
        if on and panes[1] is not None and not any(p.is_playing() for p in panes):
            if not self.pair_parked() and not self._inside_clips():
                self._restart_pair()
            else:
                self.toggle_pair()
        return True

    def _inside_clips(self) -> bool:
        clips = self.pass_clips()
        times = (self.video.pane.current_global_time(), self.video.secondary.current_global_time())
        return clips is not None and all(
            start - ANCHOR_SLACK_S <= t <= end + ANCHOR_SLACK_S
            for t, (start, end) in zip(times, clips, strict=True))

    def _restart_pair(self) -> None:
        """Both panes back to their own clip starts and playing, in one call (one tick). Their
        clip ends are armed by `keep_pass_clips` once each seek has landed inside the clip."""
        (s_a, _e_a), (s_b, _e_b) = self.pass_clips()
        self.video.seek_pane(0, s_a)
        self.video.seek_pane(1, s_b)
        self.video.pane.play()
        self.video.secondary.play()
        self._parked = [None, None]
        self._user_paused = False
        self._settle_due = False
        self._correction = None
        self._was_playing = True
        self._pane_was_playing = [True, True]

    def _slider_held(self) -> bool:
        slider = getattr(self.video, "slider", None)
        return slider is not None and slider.isSliderDown()

    def _forget_pause(self) -> None:
        """The controller itself just sought the pair (a new pair, a repoint, a reset to the line):
        a pause seen before it has nothing left to settle, and nothing is parked."""
        self._was_playing = False
        self._pane_was_playing = [False, False]
        self._settle_due = False
        self._correction = None
        self._last_t_a = None
        self._parked = [None, None]
        self._user_paused = False

    def transport_sentence(self) -> str:
        """What the two pictures are, in the state they are in: the first line of the seam's
        tooltip. One sentence for every compare: the shared clock runs from the last moment the
        two pictures were locked to the same place (the entry, a pause, a step, a scrub)."""
        if self._shown_playing:
            return ("playing: same clock since the panes last showed the same place — the gap you "
                    "see is the time gap")
        return "paused: both show the same place on track"

    def _drop_anchor(self) -> None:
        """Not "this pass" any more: back to the whole-lap Δ under the plain caption, and the
        view told (`on_anchor_dropped`) so its own corner-compare state goes with it."""
        if self._anchor is None:
            return
        self._anchor = None
        self._compare_last_t = None
        self.set_pair_loop(False)     # no pass, nothing to loop: a lap pick, the exit, played out
        self._sync_seam_pair()
        if self.on_anchor_dropped is not None:
            self.on_anchor_dropped()

    def exit(self) -> None:
        self._drop_anchor()
        self._forget_pause()
        self._cross = False
        self._session_b = self.session
        self._compare = False
        self._compare_a = self._compare_b = None
        self._pick_before = None
        self._place_before = None
        # Forget WHICH reference lap pane B was showing, so the next cross compare opens on the
        # adopted lap (the Δ baseline) rather than resuming a pick from a reference that may since
        # have been cleared and replaced — the same reasoning as resetting _session_b just above.
        self._ref_lap_b = None
        self.video.exit_compare()
        if self.map is not None:
            self.map.clear_ghost()  # the ghost exists only while compare is on
        # Re-enable auto-follow and restore the table-driven chart selection.
        self.playback.followed_lap = None
        ids = self.table.selected_lap_ids()
        if ids:
            self.plots.set_laps(ids)
        else:
            self._select_default()
        self._on_pair_changed()  # restore the single-lap brake glyphs

    def on_pane_repoint(self, side: int, lap_id: int) -> None:
        """A pane's lap picker repointed that side to `lap_id`: re-seed its lap window + caption,
        re-seek it to the new lap start, and refresh the chart overlay + g scope. The OTHER pane is
        untouched. Drives the [A,B] pair that feeds the charts + the per-tick Δ badges."""
        if not self._compare:
            return
        if self._cross and side != 0:
            # cross — pane B holds a lap of the REFERENCE recording, so it is repointed against the
            # reference's laps, not this session's (F1). Its own handler, because almost nothing
            # below applies: the lap id indexes another recording, the window is on another clock,
            # and the chart overlay must NOT follow.
            self._repoint_reference_pane(lap_id)
            return
        valid = self.session.valid_lap_ids()
        if lap_id not in valid:
            return
        if side == 0:
            self._compare_a = lap_id
            self.forget_place()   # a lap A picked inside compare (even back again) is a move
        else:
            self._compare_b = lap_id
        window = self.session.lap_window(lap_id)
        if window is None:
            return
        # Fresh PaneSpec for the repointed side; reseed_pane leaves its media source as is.
        ids, labels = self._picker_items(valid, self._other_lap(side))
        self.video.reseed_pane(side, PaneSpec(
            lap_id, window, self._lap_caption(lap_id),
            choices=ids, choice_labels=labels))
        self.video.set_pane_gmeter_lap(side, lap_id)
        self._sync_seam_pair()
        # The OTHER pane's picker still lists the lap this side just took — refresh it too, or the
        # next pick over there lands both panes on the same lap (which the exclusion exists to stop).
        self._refresh_other_choices(side)
        # realign the whole pair at S/F (see _reset_pair_to_start)
        self._reset_pair_to_start()
        # Refresh the chart overlay ([A] cross, [A,B] same-recording); freeze auto-follow on A.
        if self._cross:
            self.plots.set_laps([self._compare_a])
            self.playback.followed_lap = self._compare_a
        elif self._compare_a is not None and self._compare_b is not None:
            self.plots.set_laps([self._compare_a, self._compare_b])
            self.playback.followed_lap = self._compare_a
        self._mirror_table()
        self._compare_last_t = None  # force the next tick() to recompute
        self._on_pair_changed()  # refresh the brake glyphs for the new pair

    # ------------------------------------------------------------------ picker contents
    def _other_lap(self, side: int) -> int | None:
        """The lap id the OTHER pane holds, or None when it cannot collide with this pane's picker:
        in a cross-recording compare the two ids index DIFFERENT recordings, so an equal id is a
        different lap and excluding it would silently drop a legitimate choice."""
        if self._cross:
            return None
        return self._compare_b if side == 0 else self._compare_a

    def _picker_items(self, valid: list[int], exclude: int | None) -> tuple[list[int], list[str]]:
        """One pane's picker contents (ids + parallel labels): every valid lap EXCEPT `exclude`,
        the lap the other pane already holds. Comparing a lap with itself is a null comparison —
        two identical pickers, a "Δ +0.00 s" on both badges and a chart overlay carrying the same
        series twice — so it is never offered rather than silently allowed."""
        ids = [lid for lid in valid if lid != exclude]
        return ids, self._lap_choice_labels(ids)

    def _refresh_other_choices(self, side: int) -> None:
        """After `side` was repointed, re-list the OTHER pane's picker so it drops the newly-taken
        lap and re-offers the one this side just left. Same lap, window and caption over there — only
        the choices move, and set_lap_choices selects without emitting, so no repoint bounces back."""
        other = 1 - side
        lap = self._compare_a if other == 0 else self._compare_b
        if self._cross or lap is None:
            return  # cross: pane B is locked to the reference lap, pane A excludes nothing
        window = self.session.lap_window(lap)
        if window is None:
            return
        ids, labels = self._picker_items(self.session.valid_lap_ids(), self._other_lap(other))
        self.video.reseed_pane(other, PaneSpec(
            lap, window, self._lap_caption(lap), choices=ids, choice_labels=labels))

    # ------------------------------------------------------------------ pane S/F realign
    def _seek_pane_to_lap_start(self, side: int, lap_id: int) -> None:
        """Seek a pane to LAP_SEEK_NUDGE_S into its lap (keeps the ms-quantized pos inside the lap);
        pane B resolves against session_b."""
        sess = self.session if side == 0 else self._session_b
        window = sess.lap_window(lap_id)
        if window is not None:
            self.video.seek_pane(side, window[0] + theme.LAP_SEEK_NUDGE_S)

    def _reset_pair_to_start(self) -> None:
        """Re-seek both panes to lap S/F paused so they roll together on next Play.

        Only the PLAYING pane is paused here; each pane's own seek shows its lap-start frame paused,
        pane B's once its fresh source has loaded (PlayerPane.seek, QA VIEW-2). The old warning that
        pause() on a never-played pane makes play() restart from 0 was measured false on Qt 6.11."""
        self._drop_anchor()   # back at the line (a repoint, a new pair): the Δ is the lap's again
        a, b = self._compare_a, self._compare_b
        if a is None or b is None:
            return
        self.video.pause_if_playing()
        self._forget_pause()  # the seeks below put the pair together; no pause left to settle
        self._seek_pane_to_lap_start(0, a)
        self._seek_pane_to_lap_start(1, b)

    # ------------------------------------------------------------------ pane captions
    def _starred_lap_id(self) -> int | None:
        """The lap that wears the ★ in the pane captions and pickers: the best lap, or None while
        the timing is provisional (an auto-fitted start/finish line). The Laps table's own gate
        (`LapTable._apply_highlights`: no ★ unless `timing_verified`), so the lap ruler under these
        panes, which reads the table's marks, and the panes never disagree."""
        if not getattr(self.session, "timing_verified", True):
            return None
        return self.session.best_lap_id()

    def _lap_caption(self, lap_id: int) -> str:
        """Per-pane caption "lap N · m:ss.mmm" for a lap id, marking the best lap with a ★, so the
        user can confirm which lap is loaded in each pane without opening the picker."""
        star = " ★" if lap_id == self._starred_lap_id() else ""
        return f"lap {lap_label(lap_id)} · {fmt_time(self.session.lap_time(lap_id))}{star}"

    def _lap_choice_labels(self, lap_ids: list[int]) -> list[str]:
        """Picker item labels "lap N  (m:ss.mmm)" (★ on the best lap) so picking the right lap
        doesn't require guessing. Parallel to `lap_ids`; computed once per (re)seed, not per tick."""
        best = self._starred_lap_id()
        return [f"lap {lap_label(lid)}  ({fmt_time(self.session.lap_time(lid))})"
                f"{'  ★' if lid == best else ''}" for lid in lap_ids]
