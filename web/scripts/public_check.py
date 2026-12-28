"""What the public pages may say, asked by tests/test_landing_page.py, without the desktop app's libraries: CI asks it on a Mac alone, and only of what goes to `main`, so a
sentence of a stream was found there hours later (batch 64: "it is in no backup"). `python3 web/scripts/public_check.py`."""
import os
import sys
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests'))
sys.modules['studio'] = sys.modules['studio.theme'] = mock.MagicMock()   # the colours, which this question does not need
import test_landing_page as page  # noqa: E402

try:
    page.test_decisions_says_what_is_true_and_public()
except AssertionError as e:
    sys.exit(f'FAIL  {e}')
print('ok    the public pages say what is true and public')
