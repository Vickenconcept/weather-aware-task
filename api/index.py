"""Vercel entry point: exposes the Django WSGI application to Vercel's Python runtime.

Vercel routes every request to this file (see vercel.json), so Django handles both
the React page and the /api/ endpoints.
"""

import os
import sys
from pathlib import Path

# Make the project root importable (the `truckroute` and `routing` packages live there).
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "truckroute.settings")

from truckroute.wsgi import application as app  # noqa: E402  (Vercel looks for `app`)
