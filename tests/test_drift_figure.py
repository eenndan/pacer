"""The two clocks' drift: apply and print only what the fit can measure.

The drift is a slope `media_clock.fit` takes over the recording's length, and what limits it is the
payload-packing sawtooth (`media_clock.PAYLOAD_BEAT_S`): ±0.05 s with a ~100 s period. Over a lap
or two the slope is mostly that sawtooth. Watched on main through the real Session, the ONE-LAP
synthetic GoPro below, whose generator plants 27 ppm, printed

    corrected — … the GPS ran 0.44 s late and its clock drifted 176.1 ppm (0.03 s across this
    recording); both are removed

(the discovery pass found 168.1, 114.7 and 55.2 ppm on other short ones) — and APPLIED that slope,
so the overlay drifted from the picture by more than the drift it claimed to remove: 36 ms over a
90 s span with a true 27 ppm, where applying nothing leaves ~1 ms.

So the map applies the fitted rate shrunk by how well it is known (`media_clock.DRIFT_PRIOR`,
τ²/(τ² + σ²), offset re-fitted), and the row prints a measured rate with its ± only at three
uncertainties clear of zero, and otherwise a bound and how little was applied.

Measured (synthetic, planted 0 / 27 / 100 ppm, five phases per span, the real fit): the rate is off
by up to ~1000 ppm over 90 s, ~170 over 3 min, ~37 over 6, ~16 over 10, ~13 over 12 and ~4 over 20;
`MediaClock.rate_sigma` (the beat's A·P/T²) bounds every one of those 108 errors within 1.6 σ.

Run: python tests/test_drift_figure.py   (~20 s; needs the pixi env's ffmpeg for the video trak)
"""
import os
import re
import sys
import tempfile
from types import SimpleNamespace

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import data_quality, export_data, media_clock  # noqa: E402
from studio import load as load_mod  # noqa: E402
from studio.dev import make_demo as md  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402
from studio.stats_trust import (  # noqa: E402
    VIDEO_SYNC_TERM,
    TrustSection,
    _plus_minus,
    video_sync_row,
)

PLANTED_PPM = sg.MEDIA_PPM   # 27: what the generator's media clock runs fast by


def _old_fit(tel, med):
    """`media_clock.fit`'s map before this change: the fitted slope applied as it is."""
    tel, med = np.asarray(tel, float), np.asarray(med, float)
    slope, intercept = (float(v) for v in np.polyfit(tel, med - tel, 1))
    return slope, intercept


def _packed_axes(span_s, ppm=PLANTED_PPM):
    """A GoPro's two axes without a file: 10 Hz fixes on the true clock (epoch phase 0.037 s, as
    synth_gopro), a media clock `ppm` fast, and each 1.001 s payload's fixes laid evenly across it
    (ingest's layout) — the sawtooth. Returns (telemetry, naive media, true media)."""
    tel = 0.037 + np.arange(0.0, span_s, 0.1)
    true_med = tel * (1.0 + ppm * 1e-6)
    j = np.floor(true_med / sg.PAYLOAD_S).astype(int)
    counts = np.bincount(j)
    first = np.concatenate([[0], np.cumsum(counts)[:-1]])
    i = np.arange(len(j)) - first[j]
    naive = j * sg.PAYLOAD_S + i * sg.PAYLOAD_S / counts[j]
    return tel, naive, true_med


def _clock(estimate_ppm, sigma_ppm):
    """A fitted clock as `fit` would build it from this estimate and uncertainty."""
    w = media_clock.DRIFT_PRIOR ** 2 / (media_clock.DRIFT_PRIOR ** 2 + (sigma_ppm * 1e-6) ** 2)
    return media_clock.MediaClock(rate=1.0 + w * estimate_ppm * 1e-6, offset=0.02,
                                  rate_sigma=sigma_ppm * 1e-6, rate_fitted=estimate_ppm * 1e-6)


def _sync(clock, applied=0.46, span=None):
    sess = SimpleNamespace(media_clock=clock.with_gps_lag(applied) if applied else clock,
                           timing_quality=data_quality.TimingQuality(), gps_lag_applied_s=applied)
    if span is not None:
        sess.chapters = SimpleNamespace(total_duration=span)
    return video_sync_row(sess)[1]


def _card_row(session):
    """The Video sync row as the Stats page's DATA TRUST card shows it (the real refresh)."""
    sec = TrustSection()
    sec.refresh(session)
    row = [v for t, v, _c in sec.card.rows() if t == VIDEO_SYNC_TERM]
    sec.card.deleteLater()
    sec.heading.deleteLater()
    return row[0] if row else None


def _drift_error_ms(clock, tel, true_med):
    """The part of the stamp map's error that GROWS through the recording: max |error − its mean|.
    The constant part is the lag measurement's to absorb (Session._install_gps_lag)."""
    e = clock.to_media(tel) - true_med
    return float(np.abs(e - e.mean()).max()) * 1e3


# ----------------------------------------------------------------------------- what is applied
def test_the_map_applies_the_rate_shrunk_by_how_well_it_is_known():
    """rate − 1 = fitted × τ²/(τ² + σ²); the offset is the least-squares one WITH that rate held;
    the measured rate is kept beside it, bit-identical to the old fit's."""
    for span in (100.0, 700.0, 4676.0):
        tel, naive, _true = _packed_axes(span)
        c = media_clock.fit(tel, naive)
        slope, _icpt = _old_fit(tel, naive)
        assert c.rate_fitted == slope, (span, c.rate_fitted, slope)
        tau, sig = media_clock.DRIFT_PRIOR, c.rate_sigma
        assert abs((c.rate - 1.0) - slope * tau ** 2 / (tau ** 2 + sig ** 2)) < 1e-15
        # The offset: least squares on the same fixes with the rate held (its normal equation).
        resid = (naive - tel) - (c.rate - 1.0) * tel - c.offset
        assert abs(resid.mean()) < 1e-12, (span, resid.mean())
        # A copy carries what was measured (the lag install, the stamp map).
        lagged = c.with_gps_lag(0.46)
        assert (lagged.rate_sigma, lagged.rate_fitted) == (c.rate_sigma, c.rate_fitted)
        assert lagged.without_gps_lag().rate_fitted == c.rate_fitted
    # A 78-minute recording keeps its measured rate to 2e-5 of it: long recordings are untouched.
    tel, naive, _ = _packed_axes(4676.0)
    c = media_clock.fit(tel, naive)
    assert (c.rate - 1.0) / c.rate_fitted > 0.9999, c
    assert media_clock.IDENTITY.drift_reading() is None
    print("test_the_map_applies_the_rate_shrunk_by_how_well_it_is_known OK")


def test_the_shrunk_map_fixes_short_recordings_and_leaves_long_ones():
    """The drift part of the sync error, today's fitted rate against the shrunk one, true 27 ppm,
    over five phases of the payload beat per span: the shrink must fix the short rows and never
    cost more than ~2 ms anywhere."""
    tel, naive, true_med = _packed_axes(1500.0)
    rows = []
    for span in (90.0, 180.0, 360.0, 720.0, 1400.0):
        worst_today = worst_new = 0.0
        for off in (0.0, 20.0, 40.0, 60.0, 80.0):
            sel = (tel >= tel[0] + off) & (tel <= tel[0] + off + span)
            t, n, tm = tel[sel], naive[sel], true_med[sel]
            new = media_clock.fit(t, n)
            slope, icpt = _old_fit(t, n)
            today = media_clock.MediaClock(rate=1.0 + slope, offset=icpt)
            worst_today = max(worst_today, _drift_error_ms(today, t, tm))
            worst_new = max(worst_new, _drift_error_ms(new, t, tm))
        rows.append((span, worst_today, worst_new))
        assert worst_new <= worst_today + 2.0, rows
    print("  span  today ms  shrunk ms")
    for span, a, b in rows:
        print(f"  {span:5.0f}  {a:8.1f}  {b:9.1f}")
    assert rows[0][1] > 20.0 and rows[0][2] < 3.0, rows[0]      # 90 s: the defect, and its fix
    assert rows[1][1] > 8.0 and rows[1][2] < 5.0, rows[1]       # 3 min
    print("test_the_shrunk_map_fixes_short_recordings_and_leaves_long_ones OK")


def test_a_span_with_no_wrap_in_it_applies_almost_nothing():
    """Between two wraps of the sawtooth the axes are ONE clean ramp: a 90 s window fits ~1000 ppm
    with no residual at all. The uncertainty must not trust that (A never below ±0.05 s), and the
    map must not apply it."""
    tel, naive, _true = _packed_axes(400.0, ppm=0.0)
    sel = (tel >= 2.0) & (tel <= 92.0)
    c = media_clock.fit(tel[sel], naive[sel])
    r = c.drift_reading()
    assert abs(r.estimate) > 500.0, r                 # the ramp, fitted as a rate
    assert not r.measurable, r
    assert abs(r.applied) < 0.01 * abs(r.estimate), r
    print("test_a_span_with_no_wrap_in_it_applies_almost_nothing OK")


# ----------------------------------------------------------------------------- what is printed
def test_the_sentence_says_what_was_measured_and_what_was_applied():
    # MEASURABLE: the estimate with its ±, the last digit one the ± supports; "both are removed".
    assert _plus_minus(28.32, 2.56) == "28 ± 3"
    assert _plus_minus(34.04, 10.54) == "34 ± 11"
    assert _plus_minus(83.1, 45.7) == "80 ± 50"
    assert _plus_minus(26.73, 0.63) == "26.7 ± 0.7"
    assert _plus_minus(26.2, 0.043) == "26.2 ± 0.1"
    long = _sync(_clock(28.32, 2.56), span=1457.5)
    assert long.endswith("its clock drifted 28 ± 3 ppm (0.04 s across this recording); both are "
                         "removed"), long
    # Measured at 3σ but applied only in part (σ near the prior): "removed" only for the lag.
    part = _sync(_clock(150.0, 45.0), span=374.4)
    assert "drifted 150 ± 50 ppm" in part and "both are removed" not in part, part
    assert part.endswith("the lag is removed, and 0.03 s of the drift"), part

    # NOT MEASURABLE, short: a bound under the map's prior and "almost none is applied". The bound
    # is what can remain AFTER the correction, not the unshrunk fit's ~1200 ppm / 0.17 s.
    one_lap = _sync(_clock(-176.08, 496.47), span=142.1)
    assert one_lap.endswith(", which is removed; its clock drift is too small to measure (under "
                            "110 ppm, 0.02 s end to end), so almost none is applied"), one_lap
    # NOT MEASURABLE, long and drift-free: perfectly measured, not "too short".
    flat = _sync(_clock(-1.72, 2.56), span=1457.5)
    assert "(under 6.9 ppm, 0.01 s end to end), so almost none is applied" in flat, flat
    # NOT MEASURABLE but a visible part applied: says how much, not "almost none".
    some = _sync(_clock(83.1, 45.7), span=374.4)
    assert some.endswith("so only 0.02 s of it is applied"), some
    # Shorter than the sentence it replaces (the one-lap row on the previous head).
    previous = ("corrected — telemetry is lined up to the frame, in the app and in exports: the GPS "
                "ran 0.44 s late and its clock drifted under 0.17 s across this recording, too "
                "little to state as a rate over its length; both are removed")
    now = _sync(_clock(-176.08, 496.47), applied=0.44, span=142.1)
    assert len(now) < len(previous), (len(now), len(previous))
    # The lag-not-measured branch says the same about the drift.
    lagless = _sync(_clock(-176.08, 496.47), applied=None, span=142.1)
    assert lagless.startswith("the two clocks' drift is too small to measure (under 110 ppm"), \
        lagless
    # A hand-made clock (no fit behind it) states its rate as it always did.
    hand = _sync(media_clock.MediaClock(rate=1.0 + 26.73e-6, offset=0.0256), span=2823.6)
    assert "drifted 26.7 ppm (0.08 s across this recording); both are removed" in hand, hand
    print("test_the_sentence_says_what_was_measured_and_what_was_applied OK")


def test_a_long_recording_states_its_rate_and_removes_it():
    """An 84-minute recording (D24 0062's length and rate, packed like a GoPro)."""
    tel, naive, _true = _packed_axes(4676.0, ppm=27.1)
    c = media_clock.fit(tel, naive)
    r = c.drift_reading()
    assert r.measurable and r.uncertainty < 0.3 and abs(r.estimate - 27.1) < 0.3, r
    row = _sync(c, span=4676.0)
    assert re.search(r"drifted 27\.\d ± 0\.[1-3] ppm \(0\.13 s across this recording\); both are "
                     r"removed$", row), row
    print("test_a_long_recording_states_its_rate_and_removes_it OK")


# ------------------------------------------------------------- the real loader, end to end
def test_a_one_lap_recording_neither_prints_nor_applies_a_rate_it_cannot_measure():
    """The finding, through the real Session: a one-lap synthetic GoPro (27 ppm planted)."""
    with tempfile.TemporaryDirectory(prefix="drift_figure_") as tmp:
        rec = sg.generate(os.path.join(tmp, "rec"), laps=1)
        captured = {}
        real_fit = media_clock.fit

        def spy(tel, med):
            captured["axes"] = (np.asarray(tel, float).copy(), np.asarray(med, float).copy())
            return real_fit(tel, med)

        load_mod.media_clock.fit = spy
        try:
            s = Session.load(rec.paths)
        finally:
            load_mod.media_clock.fit = real_fit
        clock = s.chapters.media_clock
        slope, _icpt = _old_fit(*captured["axes"])
        r = clock.drift_reading()
        print(f"  one lap: fitted {r.estimate:+.1f} ± {r.uncertainty:.0f} ppm, applied {r.applied:+.2f} "
              f"(planted {PLANTED_PPM:g}), {s.chapters.total_duration:.1f} s")
        assert r.estimate * 1e-6 == slope
        assert abs(r.estimate - PLANTED_PPM) > 3 * PLANTED_PPM, "the fixture no longer shows it"
        assert abs(r.applied) < 3.0, r                # what today applied: −176 ppm
        value = video_sync_row(s)[1]
        print(f"  {value}")
        assert "too small to measure" in value and "almost none is applied" in value, value
        assert "176" not in value and "±" not in value, value
        bound = float(value.split("ppm, ")[1].split(" s end")[0])
        assert PLANTED_PPM * 1e-6 * s.chapters.total_duration <= bound, value
        # PAGE == REPORT. The card is this row, word for word; the report carries no drift figure
        # at all (export_data mirrors none of the card's provenance rows), so it cannot disagree.
        assert _card_row(s) == value
        html = os.path.join(tmp, "report.html")
        export_data.write_report_html(html, s)
        with open(html, encoding="utf-8") as f:
            page = f.read()
        assert "ppm" not in page and "drifted" not in page
    print("test_a_one_lap_recording_neither_prints_nor_applies_a_rate_it_cannot_measure OK")


def test_the_demo_prints_what_its_fit_can_vouch_for():
    """THE DEMO, pinned by FORM, not by digits: ~12 minutes, its fit reads ~31.6 ± 10.4 ppm against
    the 27 it was built with — about 3.0 σ, right at the branch point, so an exact string would flip
    on a 0.3 ppm move. Held instead: the estimate is within its own σ of the truth, the sentence is
    the branch its own estimate/σ picks, and either branch is worded as this file pins above."""
    with tempfile.TemporaryDirectory(prefix="drift_demo_") as tmp:
        path = os.path.join(tmp, "demo.mp4")
        md.make(path, render=False)
        s = Session.load([path])
        r = s.chapters.media_clock.drift_reading()
        print(f"  demo: fitted {r.estimate:.2f} ± {r.uncertainty:.2f} ppm ({abs(r.estimate) / r.uncertainty:.2f} σ),"
              f" applied {r.applied:.2f}, {s.chapters.total_duration:.1f} s, lag {s.gps_lag_applied_s}")
        assert abs(r.estimate - PLANTED_PPM) <= r.uncertainty, r
        value = video_sync_row(s)[1]
        print(f"  {value}")
        assert value.startswith("corrected — "), value
        if r.measurable:
            assert re.search(rf"its clock drifted {re.escape(_plus_minus(abs(r.estimate), r.uncertainty))}"
                             r" ppm \(0\.0\d s across this recording\); both are removed$", value), \
                value
        else:
            assert re.search(r", which is removed; its clock drift is too small to measure \(under "
                             r"\d+ ppm, 0\.0\d s end to end\), so (almost none|only 0\.0\d s of it) "
                             r"is applied$", value), value
        assert _card_row(s) == value
    print("test_the_demo_prints_what_its_fit_can_vouch_for OK")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} drift-figure tests passed")


if __name__ == "__main__":
    _run_all()
