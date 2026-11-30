"""DATA TRUST's Video sync row states a clock-drift RATE only where the fit can measure one.

The two clocks' drift is a slope `media_clock.fit` takes over the recording's length, and what
limits it is the payload-packing sawtooth (`media_clock.PAYLOAD_BEAT_S`): ±0.05 s with a ~100 s
period. Over a lap or two the slope is mostly that sawtooth. Watched on main through the real
Session, the ONE-LAP synthetic GoPro below, whose generator plants 27 ppm, printed

    corrected — … the GPS ran 0.44 s late and its clock drifted 176.1 ppm (0.03 s across this
    recording); both are removed

(the discovery pass found 168.1, 114.7 and 55.2 ppm on other short ones). The MAP was never the problem (its placement error
stays inside the ±0.05 s floor): this is a change to what is PRINTED, and the map must stay
bit-identical, which this file also holds.

Measured (synthetic, planted 0 / 27 / 100 ppm, five phases per span, the real fit): the rate is off
by up to ~1000 ppm over 90 s, ~170 over 3 min, ~37 over 6, ~16 over 10, ~13 over 12 and ~4 over 20;
`MediaClock.rate_sigma` (the beat's A·P/T²) bounds every one of those 108 errors within 1.6 σ.

Run: python tests/test_drift_figure.py   (~20 s; needs the pixi env's ffmpeg for the video trak)
"""
import os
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
from studio.stats_trust import VIDEO_SYNC_TERM, TrustSection, video_sync_row  # noqa: E402

PLANTED_PPM = sg.MEDIA_PPM   # 27: what the generator's media clock runs fast by


def _old_fit(tel, med):
    """`media_clock.fit`'s map as it was before the rate carried an uncertainty — the reference
    the new fit's rate and offset must equal BIT FOR BIT."""
    tel, med = np.asarray(tel, float), np.asarray(med, float)
    slope, intercept = (float(v) for v in np.polyfit(tel, med - tel, 1))
    return 1.0 + slope, intercept


def _packed_axes(span_s, ppm=PLANTED_PPM, t0=0.0):
    """A GoPro's two axes without a file: 10 Hz fixes on the true clock, a media clock `ppm` fast,
    and each 1.001 s payload's fixes laid evenly across it (ingest's layout) — the sawtooth."""
    tel = t0 + np.arange(0.0, span_s, 0.1)
    true_med = tel * (1.0 + ppm * 1e-6)
    naive = np.empty_like(true_med)
    i, start = 0, 0.0
    while i < len(naive):
        n = max(min(int(np.searchsorted(true_med, start + sg.PAYLOAD_S) - i), len(naive) - i), 1)
        naive[i:i + n] = start + sg.PAYLOAD_S * np.arange(n) / n
        start += sg.PAYLOAD_S
        i += n
    return tel, naive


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


# ----------------------------------------------------------------------------- the gate itself
def test_the_rate_is_stated_from_three_uncertainties_and_to_the_digit_they_support():
    """At, below and above the boundary, on clocks whose uncertainty is given."""
    sigma = 10e-6
    at = media_clock.MediaClock(rate=1.0 + 3.0005 * sigma, rate_sigma=sigma)   # float-safe
    below = media_clock.MediaClock(rate=1.0 + 2.99 * sigma, rate_sigma=sigma)
    above = media_clock.MediaClock(rate=1.0 - 4.2 * sigma, rate_sigma=sigma)
    assert below.drift_ppm() is None, below.drift_ppm()
    assert at.drift_ppm() == 30.0, at.drift_ppm()          # ±10 ppm: to the tens
    assert above.drift_ppm() == 40.0, above.drift_ppm()    # a magnitude; 42 rounded to the tens
    # The digit follows twice the uncertainty, and never goes past a tenth.
    assert media_clock.MediaClock(rate=1.0 + 28.3e-6, rate_sigma=2.5e-6).drift_ppm() == 28.0
    assert media_clock.MediaClock(rate=1.0 + 26.73e-6, rate_sigma=0.63e-6).drift_ppm() == 27.0
    assert media_clock.MediaClock(rate=1.0 + 27.11e-6, rate_sigma=0.2e-6).drift_ppm() == 27.1
    assert media_clock.MediaClock(rate=1.0 + 26.2e-6, rate_sigma=0.004e-6).drift_ppm() == 26.2
    # A clock no fit built states its rate to the tenth, as before.
    assert media_clock.MediaClock(rate=1.0 + 26.73e-6).drift_ppm() == 26.7
    # The bound, for when no rate is stated: the estimate plus two uncertainties, over the span.
    assert abs(below.drift_bound_s(100.0) - (29.9e-6 + 20e-6) * 100.0) < 1e-12

    # The sentence, both branches, at the boundary.
    assert "30 ppm (0.03 s across this recording)" in _sync(at, span=1000.0), _sync(at, span=1000.0)
    short = _sync(below, span=1000.0)
    assert "ppm" not in short, short
    assert "under 0.05 s across this recording, too little to state as a rate" in short, short
    assert "too little to state as a rate over this recording" in _sync(below), _sync(below)
    lagless = _sync(below, applied=None, span=1000.0)
    assert "ppm" not in lagless and "the two clocks' drift is taken out (under 0.05 s" in lagless, \
        lagless
    print("test_the_rate_is_stated_from_three_uncertainties_and_to_the_digit_they_support OK")


def test_the_uncertainty_does_not_trust_a_span_with_no_wrap_in_it():
    """Between two wraps of the sawtooth the axes are ONE clean ramp: measured on the real loader's
    axes, a 90 s window fitted exactly 1000 ppm (the ramp's own 0.1 s per 100 s) with no residual
    at all. An uncertainty taken from the residual alone called that certain and printed it."""
    tel, naive = _packed_axes(400.0, ppm=0.0)
    lo = int(np.searchsorted(tel, 2.0))
    hi = int(np.searchsorted(tel, 92.0))
    c = media_clock.fit(tel[lo:hi], naive[lo:hi])
    assert not c.is_identity
    assert abs(c.rate - 1.0) > 500e-6, (c.rate - 1.0) * 1e6       # the ramp, fitted as a rate
    assert c.drift_ppm() is None, (c, c.drift_ppm())
    print("test_the_uncertainty_does_not_trust_a_span_with_no_wrap_in_it OK")


def test_the_map_is_bit_identical_and_the_uncertainty_rides_every_copy():
    """THIS IS A CHANGE TO WHAT IS PRINTED, NOT TO THE SYNC."""
    for span in (100.0, 700.0, 4676.0):
        tel, naive = _packed_axes(span)
        c = media_clock.fit(tel, naive)
        rate, offset = _old_fit(tel, naive)
        assert (c.rate, c.offset) == (rate, offset), (span, c.rate - rate, c.offset - offset)
        bare = media_clock.MediaClock(rate=rate, offset=offset, gps_lag=0.46)
        lagged = c.with_gps_lag(0.46)
        t = np.linspace(tel[0], tel[-1], 997)
        assert np.array_equal(lagged.to_media(t), bare.to_media(t))
        assert np.array_equal(lagged.to_telemetry(t), bare.to_telemetry(t))
        assert lagged.rate_sigma == c.rate_sigma == lagged.without_gps_lag().rate_sigma
        assert c.rate_sigma is not None and c.rate_sigma > 0
    assert media_clock.IDENTITY.rate_sigma is None
    print("test_the_map_is_bit_identical_and_the_uncertainty_rides_every_copy OK")


def test_a_long_recording_states_its_rate_as_before():
    """An 84-minute recording (D24 0062's length and rate, packed like a GoPro): the rate is known
    to ±0.2 ppm, so the row prints it to the tenth exactly as it did."""
    tel, naive = _packed_axes(4676.0, ppm=27.1)
    c = media_clock.fit(tel, naive)
    assert c.rate_sigma * 1e6 < 0.3, c
    shown = c.drift_ppm()
    assert shown == round(abs(c.rate - 1.0) * 1e6, 1) and abs(shown - 27.1) <= 0.3, (shown, c)
    assert f"drifted {shown:g} ppm" in _sync(c, span=4676.0), _sync(c, span=4676.0)
    print("test_a_long_recording_states_its_rate_as_before OK")


# ------------------------------------------------------------- the real loader, end to end
def test_a_one_lap_recording_no_longer_prints_a_rate_it_cannot_measure():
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
        # The map is the old one, to the bit.
        assert (clock.rate, clock.offset) == _old_fit(*captured["axes"])
        est = abs(clock.rate - 1.0) * 1e6
        sig = (getattr(clock, "rate_sigma", None) or 0.0) * 1e6
        print(f"  one lap: fitted {est:.1f} ppm ± {sig:.0f} (planted "
              f"{PLANTED_PPM:g}), {s.chapters.total_duration:.1f} s")
        assert abs(est - PLANTED_PPM) > 3 * PLANTED_PPM, "the fixture no longer shows the defect"
        row = video_sync_row(s)
        assert row is not None and row[0] == VIDEO_SYNC_TERM, row
        value = row[1]
        print(f"  {value}")
        assert "ppm" not in value, value
        assert "across this recording, too little to state as a rate over its length" in value
        # The bound it prints holds the planted truth.
        bound = float(value.split("under ")[1].split(" s")[0])
        assert PLANTED_PPM * 1e-6 * s.chapters.total_duration <= bound, value
        # PAGE == REPORT. The card is this row, word for word; the report carries no drift figure
        # at all (export_data mirrors none of the card's provenance rows), so it cannot disagree.
        assert _card_row(s) == value
        html = os.path.join(tmp, "report.html")
        export_data.write_report_html(html, s)
        with open(html, encoding="utf-8") as f:
            page = f.read()
        assert "ppm" not in page and "drifted" not in page
    print("test_a_one_lap_recording_no_longer_prints_a_rate_it_cannot_measure OK")


def test_the_demo_prints_what_its_fit_can_vouch_for():
    """THE DEMO, PINNED. ~12 minutes of recording: its fit reads 31.6 ppm ± 10.4 against the 27 it
    was built with — 3.03 uncertainties clear of zero, so the rate is stated, to the tens. Whatever
    it prints, a change to it is a change to a published still's state and must be seen here."""
    with tempfile.TemporaryDirectory(prefix="drift_demo_") as tmp:
        path = os.path.join(tmp, "demo.mp4")
        md.make(path, render=False)
        s = Session.load([path])
        clock = s.chapters.media_clock
        print(f"  demo: fitted {(clock.rate - 1) * 1e6:.2f} ppm ± {clock.rate_sigma * 1e6:.2f}, "
              f"{s.chapters.total_duration:.1f} s, lag {s.gps_lag_applied_s}")
        value = video_sync_row(s)[1]
        print(f"  {value}")
        assert value.endswith("its clock drifted 30 ppm (0.02 s across this recording); both are "
                              "removed"), value
        assert _card_row(s) == value
    print("test_the_demo_prints_what_its_fit_can_vouch_for OK")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} drift-figure tests passed")


if __name__ == "__main__":
    _run_all()
