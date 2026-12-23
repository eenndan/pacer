"""WEB-161: the desktop's two semantic palettes — fixtures/palette.json, read by check.mjs.

`theme._PALETTES` through its accessors, as every desktop surface reads them, once per palette: ahead, behind, the
ramp's middle, the best lap and the best sector; the map ramp (`rainbow_colors(16)`); a DATA TRUST verdict's hue and
mark per tone; the hues of the derived marks; the pair burned into a clip (`export_semantic_pair`); the report's
tokens (`export_controller.report_tokens`); the hue words of the note under CORNERS BY LAP; the tick's words.

Run from the repo root, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_palette.py [out.json]
"""

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(HERE))))
assert os.environ.get("PACER_APP_SUPPORT_JAIL"), "run it jailed: PACER_APP_SUPPORT_JAIL=1"

from PySide6.QtWidgets import QApplication  # noqa: E402

from studio import export_controller, export_video, help_dialog, stats_panel, theme  # noqa: E402


def palette(name):
    theme.set_palette(name)
    return {"ahead": theme.ahead_colour(), "behind": theme.behind_colour(), "mid": theme.ramp_mid_colour(),
            "bestLap": theme.best_lap_colour(), "bestSector": theme.best_sector_colour(), "ramp": theme.rainbow_colors(16),
            "verdict": {t: [theme.verdict_colour(t), theme.VERDICT_MARK.get(t, "")] for t in ("good", "caution", "bad")},
            "marks": {n: theme.mark_colour(n) for n in ("warn", "bad")},
            "burnt": list(export_video.export_semantic_pair()), "tokens": export_controller.report_tokens(),
            "words": list(stats_panel.HEAT_HUE_WORDS[name])}


def main(out_path):
    QApplication.instance() or QApplication([])
    out = {"standard": palette(theme.PALETTE_STANDARD), "cb": palette(theme.PALETTE_COLORBLIND), "item": help_dialog.COLOURBLIND_MENU_ITEM}
    theme.set_palette(theme.PALETTE_STANDARD)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "palette.json"))
