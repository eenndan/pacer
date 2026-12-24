"""WEB-176: what ⌘K answers on the desktop (studio/command_palette.py), for app/paletteRank.ts and app/shortcutRows.ts.

`entries` are named commands, the registry's own (help_dialog.COMMANDS) and some a menu or a session adds; `asked` is what is
typed and which of them `matches` then lists, in its order. `runs` is, for each row of the registry, whether the palette runs it
from there; `menu` the five rows of the web's card that the desktop's palette takes from its menus.

    PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen python web/src/analysis/dump_commands.py web/src/analysis/fixtures/commands.json
"""

import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

from studio import command_palette as cp  # noqa: E402
from studio import help_dialog as hd  # noqa: E402
from studio import lap_table as lt  # noqa: E402

MORE = [("Lap times (CSV)", "Export"), ("Copy stats summary", "Export"), ("Export fastest lap", "Export"),
        ("Export selected lap (6)", "Export"), ("Quickest C3 — lap 13", "Corners"), ("Quickest C5 — lap 4", "Corners"),
        ("Previous corner pass", "View"), ("Next corner pass", "View"), ("Undo", "Edit"), ("Keyboard shortcuts", "Help")]
ASK = ["", " ", "lap", "LAP", "export csv", "csv export", "stats copy", "(csv", "csv", "corner", "c3", "quick", "mark", "play", "0.5",
       "slow", "video", "help", "analysis", "view next", "Δ", "delta", "zz", "lap zz", "the", "the video", "f", "  jump  mark ",
       "navigation", "1", "toggle", "ide", "sector", "—", "comparison", "undo", "(again"]


def main():
    rows = [cp.Entry(c.title, c.group, "", True) for c in hd.COMMANDS] + [cp.Entry(t, g, "", True) for t, g in MORE]
    at = {id(e): i for i, e in enumerate(rows)}
    out = {"generator": "web/src/analysis/dump_commands.py", "entries": [[e.title, e.group] for e in rows],
           "noSlow": lt.SLOW_FINDER_NONE,
           "asked": [[q, [at[id(e)] for e in cp.matches(rows, q)]] for q in ASK],
           "runs": [[c.title, c.run is not None] for c in hd.COMMANDS],
           "menu": ["Corner walk: play the previous / next corner's pass, one per press",
                    "Lap race: every clean lap leaves the start line together on the map (Esc ends it)",
                    "Lap race: follow the field — the map zooms in and moves with it (again to leave)", "Undo the last timing-line edit",
                    "Show this shortcut reference"]}
    with open(sys.argv[1], "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)


if __name__ == "__main__":
    main()
