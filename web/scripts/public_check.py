"""What the public pages may say: the questions of tests/test_landing_page.py and tests/test_version.py, without the desktop app's libraries. CI asks them on a Mac alone, and
only of what goes to `main`, so a stream's sentence was found there hours later (batch 64: "it is in no backup"; batch 65: "pacer", small, in a sentence). On every pull request
here. `python3 web/scripts/public_check.py`."""
import contextlib
import importlib.machinery
import io
import os
import sys
from unittest import mock

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
sys.path[:0] = [os.path.join(ROOT, 'tests'), ROOT]
# What is not here and these questions do not need. Not `studio` itself: a stand-in for that made ten of them red or say nothing.
ABSENT = ('PySide6', 'shiboken6', 'pyqtgraph', 'qtawesome', 'numpy', 'pacer')
# These two do need them: the fonts of qtawesome, and a window that is drawn. A Mac asks them.
ON_A_MAC = ('test_the_licence_notices_match_what_the_app_bundles', 'test_media_capture_records_what_it_writes')


class StandIn:
    def find_spec(self, name, path=None, target=None):
        return importlib.machinery.ModuleSpec(name, self, is_package=True) if name.split('.')[0] in ABSENT else None

    def create_module(self, spec):
        m = mock.MagicMock(name=spec.name)
        m.__path__, m.__spec__ = [], spec
        return m

    def exec_module(self, module):
        pass


sys.meta_path.insert(0, StandIn())
import test_landing_page  # noqa: E402
import test_version  # noqa: E402

asked, bad = 0, 0
for module in (test_landing_page, test_version):
    for name, question in list(vars(module).items()):
        if not name.startswith('test_') or name in ON_A_MAC:
            continue
        asked += 1
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                question()
        except Exception as e:
            bad += 1
            print(f'FAIL  {module.__name__}.{name}: {type(e).__name__} {e}')
if bad or asked < 30:
    sys.exit(f'{asked} questions, {bad} failed')
print(f'ok    the public pages: {asked} questions, all well')
