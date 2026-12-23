"""WEB-155: a compare at one pass as the desktop picks, refuses, names and reads it — fixtures/typical.json, replayed by
check.mjs through ./typical.ts.

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> \
        web/src/analysis/dump_typical.py [OUT.json]

Everything is the REAL desktop code, on the synthetic sessions dump_oracle.py cuts, with no sector line and with two of
dump_sectors.line_sets:
  coach   per corner of the coaching page, its Compare: the tooltip (OpportunitiesPanel._compare_offer) and, where there is one,
          the caption and status CentralView.compare_at_corner gives (coaching.compare_lost_text)
  passes  per lap and stretch of the grids, CentralView.typical_compare_refusal, else the caption and status of
          compare_pass_with_typical and the menu's tip
  reads   per pair compared, the PassAnchor it is read through: each pane's edges and clip (seconds into its lap), and at
          TIMES through and past the clip its badge as CompareController.tick paints it (text, coloured or not); the tooltip
A pair is kept once per stretch, the first of each kind: the readout is one rule."""
import json
import os
import sys
import tempfile
from types import SimpleNamespace as NS

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (jailed; puts the repository on the path)
import dump_sectors as ds  # noqa: E402

from studio import ingest, load, stats  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

STEPS = 14


def name(cid):
    return f"C{cid}" if stats.sector_col(cid) is None else f"S{stats.sector_col(cid) + 1}"


def view(s, said):
    """CentralView as far as the two compares read it; `said` gets the caption, the status and the pair's sides."""
    from studio.central_view import CentralView

    v = NS(session=s, _corner_label=name, _uncounted_why=lambda *_a: "", statusNotice=NS(emit=lambda t: said.update(refused=t)),
           video=NS(compare_btn=NS(isEnabled=lambda: True), seek_pane=lambda *_a: None, play=lambda: None, secondary=None,
                    pane=NS(set_clip_end=lambda _t: None)),
           plots=NS(axis_mode=lambda: "distance", frame_span=lambda *_a: None), _refresh_diff_box=lambda: None,
           _forget_quickest_cycle=lambda: None, _zoom_to_pass=lambda *_a: None, _ring_corner=lambda *_a: None,
           is_racing=lambda: False, _comparing=lambda: False, end_pass_zoom=lambda: None, _show_pass_toggles=lambda _on: None,
           _hold_status=lambda _k, text: said.update(say=text))
    v.compare = NS(enter_pair=lambda a, b: said.update(pair=(a, b)) or True, forget_place=lambda: None,
                   set_pass_anchor=lambda label, caption, a, b, **kw: said.update(label=label, caption=caption, sides=(a, b), kw=kw) or True)
    for f in ("lap_pass_refusal", "typical_compare_refusal", "compare_pass_with_typical", "compare_at_corner", "_enter_pass_pair"):
        setattr(v, f, getattr(CentralView, f).__get__(v))
    return v


def reads(s, said):
    """The badges of the pair just entered, as `CompareController.tick` paints them."""
    from studio import theme
    from studio.compare_controller import CompareController, PassAnchor
    a, b = said["pair"]
    anchor = PassAnchor.between(s, a, b, said["label"], said["caption"], *said["sides"], **said["kw"])
    t0 = [float(s._lap_columns(i)[0][0]) for i in (a, b)]
    badge = []
    c = NS(session=s, _compare=True, _cross=False, _compare_a=a, _compare_b=b, _anchor=anchor, map=None, _session_b=s,
           video=NS(set_pane_badge=lambda side, text, colour: badge.append([side, text, colour is not None]),
                    set_seam_shown=lambda _on: None, set_seam_pair=lambda cap, tip: said.update(tip=tip)),
           transport_sentence=lambda: "", _set_seam=lambda *_a, **_k: None)
    c._gap_flagged = CompareController._gap_flagged.__get__(c)
    c.pair_is_flagged = CompareController.pair_is_flagged.__get__(c)
    CompareController._sync_seam_pair(c)
    paint = CompareController._set_pane_badge.__get__(c)
    out = []
    for side, lap in enumerate((a, b)):
        entry, exit_, start, end = anchor.sides[side][:4]
        for k in range(STEPS + 1):
            t = start + (end - start) * k / STEPS
            other = b if side == 0 else a
            v = anchor.value(side, t, s.delta_between(lap, other, t))
            paint(side, v, neutral=c.pair_is_flagged() or (anchor.held_neutral and anchor.held(side, t)))
            out.append([side, t - t0[side], *badge.pop()[1:]])
        assert out[-1][2] == theme.format_delta_run(anchor.sides[side][5], arrow=False)
    return {"pair": [a + 1, b + 1], "key": anchor.key, "sides": [[float(v) - t0[i] for v in anchor.sides[i][:4]] for i in (0, 1)],
            "tip": said["tip"].split("\n", 1)[1], "at": out}


def coach(s):
    from studio import coaching
    from studio.coaching_panel import OpportunitiesPanel
    opps = s.coaching_opportunities()
    out, pairs = [], []
    panel = NS(_typical=s.typical_passes())
    for opp in coaching.shown_rows(opps) if opps.enough else []:
        tp, tip = OpportunitiesPanel._compare_offer(panel, opp)
        said = {}
        if tp is not None:
            assert view(s, said).compare_at_corner(tp, coaching.compare_lost_text(opp))
            pairs.append(reads(s, said))
        out.append([opp.cid, tip.replace("Like C, it ends a Lap race; ", ""),
                    said.get("caption"), said.get("say")])
    return out, pairs


def passes(s):
    from studio.central_view import CentralView, lap_label
    out, pairs, seen = [], [], set()
    m, sm = s.corner_matrix(), s.split_matrix()
    todo = [(lap, cid) for lap in (m.lap_ids if m else []) for cid in m.cids] if sm is None else \
        [(lap, stats.sector_key(c)) for lap in sm.lap_ids for c in range(sm.columns)]
    for lap, key in todo:
        said = {}
        v = view(s, said)
        why = CentralView.typical_compare_refusal(v, lap, key)
        if why is not None:
            out.append([lap + 1, key, why])
            continue
        assert v.compare_pass_with_typical(lap, key)
        tip = (f"Lap {lap_label(lap)} and your typical pass through {name(key)}, lap "
               f"{lap_label(s.pass_vs_typical(lap, key).typical_lap_id)}, side by side from the lead-in")
        out.append([lap + 1, key, None, said["caption"], said["say"], tip])
        if key not in seen:
            seen.add(key)
            pairs.append(reads(s, said))
    return out, pairs


def session_case(s):
    rows, pairs = coach(s)
    got, more = passes(s)
    out = {"coach": rows, "states": [{"lines": [], "passes": got, "reads": pairs + more}]}
    start = s.start_line
    for label, lines in ds.line_sets(s):
        if label in ("even 3", "short"):
            s.set_timing_lines(start, lines, user_confirm=False)
            got, more = passes(s)
            out["states"].append({"lines": [[x.x1, x.y1, x.x2, x.y2] for x in lines], "passes": got, "reads": more})
    s.set_timing_lines(start, [], user_confirm=False)
    return out


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-typical-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for case, args in do.CASES:
            rec = sg.generate(os.path.join(tmp, case), **args)
            ingest.read_recording = load.read_recording = (lambda p: do.damage(do.READ(p))) if case == "damaged" else do.READ
            sessions[case] = session_case(Session.load(list(rec.paths)))
        ingest.read_recording = load.read_recording = do.READ
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_typical.py", "sessions": sessions}, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): " + ", ".join(
        f"{k} {len(v['coach'])} rows, {sum(len(t['passes']) for t in v['states'])} passes of which "
        f"{sum(p[2] is None for t in v['states'] for p in t['passes'])} compared, {sum(len(t['reads']) for t in v['states'])} pairs"
        for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "typical.json"))
