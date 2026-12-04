#!/usr/bin/env bash
# Build script for Linux hosts (Render, Railway, Heroku-style platforms, VPS).
# Installs Python and Node dependencies, builds the React app into static/frontend,
# and collects static files for WhiteNoise.
set -o errexit

pip install -r requirements.txt

(cd frontend && npm ci && npm run build)

python manage.py collectstatic --noinput
python manage.py migrate --noinput
