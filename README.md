# Weather-Aware Truck Routing

A Django + React app that helps a truck driver pick the safest of three routes based on
weather risk, load weight and travel time.

- **Backend:** Django 6 (`routing/`) — geocoding, routing, weather sampling, risk rules, recommendation, JSON API.
- **Frontend:** React 19 + Vite (`frontend/`) — trip form, Leaflet map, risk-coloured routes and checkpoints,
  0–48 h forecast slider with a risk heatmap.
- **Third-party APIs (no keys needed):** OpenStreetMap Nominatim (geocoding), OSRM demo server (routing,
  up to 3 alternatives), Open-Meteo (hourly wind, rain, snow), OpenStreetMap tiles (map).

## How it works

1. **Routes.** The origin and destination are geocoded and OSRM returns up to three alternatives. If it
   returns fewer, extra options are made by routing through via-points on either side of the direct line.
2. **Checkpoints.** Weather is sampled every **10 mi** for the first 100 mi, every **25 mi** up to 300 mi,
   and every **50 mi** beyond that (origin and destination always included).
3. **ETA.** Each checkpoint's ETA is the departure time plus the route's travel time to that point.
4. **Weather at ETA.** The forecast hour nearest the ETA is used for that checkpoint.
5. **Risk.** Wind, rain and snow are each classified with the assignment thresholds (`routing/risk.py`);
   the checkpoint takes the worst of the three. Load rules escalate wind risk:
   - ≥ 55 mph → No Travel
   - 45–54 mph and > 30,000 lb → No Travel
   - 35–44 mph and > 40,000 lb → Severe
6. **Segments.** Each stretch between two checkpoints takes the worse of its two end risks (conservative).
7. **Recommendation.** Routes containing any No Travel miles are excluded. The rest are ranked by:
   fewest Severe miles → fewest High miles → lowest average risk → shortest travel time.
8. **Heatmap.** The slider shows the forecast 0–48 h from the current hour. The heatmap marks moderate-and-above
   risk at every checkpoint of every route for the selected hour.

## Project layout

```
divine-task/
├── manage.py
├── requirements.txt         # Python dependencies (pinned)
├── build.sh                 # Build/deploy script for Linux hosts
├── Procfile                 # Process file for Heroku-style hosts
├── truckroute/              # Django project (settings, urls, wsgi)
├── routing/                 # Django app
│   ├── risk.py              # Risk thresholds and load rules
│   ├── geo.py               # Distances, checkpoint spacing, interpolation
│   ├── services.py          # Geocoding, routing and weather API clients
│   ├── planner.py           # Builds routes, checkpoints, risk and recommendation
│   ├── views.py             # /api/plan/, /api/health/, and the React page
│   └── tests.py             # Unit and planner tests (external APIs faked)
├── frontend/                # React + Vite app
│   ├── src/App.jsx
│   ├── src/components/      # TripForm, MapView, ForecastSlider, RouteList, Legend
│   └── vite.config.js       # Builds into static/frontend/
└── static/frontend/         # Built React app served by Django
```

## Run locally (Windows PowerShell)

Requirements: Python 3.12+, Node 20.19+ (or 22+), and internet access for the APIs.

```powershell
# 1. Python environment and dependencies
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 2. Database tables for Django's admin/auth (optional for this app, but harmless)
python manage.py migrate

# 3. Frontend dependencies and production build
cd frontend
npm install
npm run build
cd ..

# 4. Run the app
python manage.py runserver
```

Open <http://127.0.0.1:8000/>.

### Developing the frontend with hot reload

Run Django in one terminal and Vite in another. Vite proxies `/api` to Django.

```powershell
python manage.py runserver
```

```powershell
cd frontend
npm run dev
```

Open <http://localhost:5173/>.

### Tests

```powershell
python manage.py test routing
```

The tests cover the risk thresholds, load rules, checkpoint spacing, the recommendation ranking, and a full
planning run with the external APIs replaced by fakes.

## Configuration

All settings are environment variables. Defaults work for local development.

| Variable | Purpose | Default |
| --- | --- | --- |
| `DJANGO_SECRET_KEY` | Django secret key (**set in production**) | dev-only value |
| `DJANGO_DEBUG` | `1`/`0` | `1` |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated host names | `localhost,127.0.0.1,[::1]` |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Comma-separated `https://` origins | empty |
| `ROUTING_API_URL` | OSRM-compatible routing server | `https://router.project-osrm.org` |
| `WEATHER_API_URL` | Open-Meteo forecast endpoint | `https://api.open-meteo.com/v1/forecast` |
| `GEOCODING_API_URL` | Nominatim-compatible search endpoint | `https://nominatim.openstreetmap.org/search` |
| `EXTERNAL_API_TIMEOUT` | Seconds per upstream request | `15` |

Set `DJANGO_DEBUG=0` in production; WhiteNoise then serves the hashed static files.

### Production notes

- The public OSRM demo server and Nominatim have fair-use limits. For real traffic, point
  `ROUTING_API_URL` at a self-hosted OSRM or a keyed provider, and check Nominatim's usage policy.
- Plans are cached in memory for 10 minutes per trip (`routing/views.py`).

## Deploying

### Vercel (free Hobby plan)

The repo is ready for Vercel with no build step: `vercel.json` routes every request to `api/index.py`,
which runs Django, and the built React app in `static/frontend/` is committed.

1. Push the project to GitHub (see the steps in the chat, or `git init` and push).
2. In Vercel, click **Add New… → Project**, import the repository, and click **Deploy**.
3. In the project's **Settings → Environment Variables**, add:
   - `DJANGO_SECRET_KEY` — a long random string
   - `DJANGO_DEBUG` — `0`
4. Redeploy. The app is live at `https://<project>.vercel.app`.

Notes: Vercel allows `*.vercel.app` hosts automatically. Each plan request can take up to 60 seconds
(`maxDuration` in `vercel.json`), which covers the live APIs. Rebuild `static/frontend/` with `npm run build`
and commit it after any frontend change.

### Other hosts

The app is a standard Django WSGI app with a `Procfile` and `build.sh`, so it runs on Render, Railway,
Heroku-style platforms, or a VPS.

**Render / Railway (or any platform with a build command):**

- Build command: `./build.sh` (or `pip install -r requirements.txt && cd frontend && npm ci && npm run build && cd .. && python manage.py collectstatic --noinput && python manage.py migrate --noinput`)
- Start command: `gunicorn truckroute.wsgi --bind 0.0.0.0:$PORT`
- Environment variables:
  - `DJANGO_SECRET_KEY` — a long random string
  - `DJANGO_DEBUG` — `0`
  - `DJANGO_ALLOWED_HOSTS` — your host name, e.g. `truck-route.example.com`
  - `DJANGO_CSRF_TRUSTED_ORIGINS` — `https://truck-route.example.com`

The built React app in `static/frontend/` is committed so the server does not need Node. After changing the
frontend, run `npm run build` in `frontend/` and commit `static/frontend/`.

## Assumptions

- **Checkpoint spacing** is read as a distance tier: 10 mi, then 25 mi, then 50 mi, as the trip gets longer.
- **Boundary values** belong to the higher level (for example, 25 mph wind is Moderate, and rain of exactly
  0.25 in/h is High).
- **Forecast hour** for a checkpoint is the hour nearest its ETA. The heatmap slider counts from the current hour.
- **Unknown weather** (beyond the 7-day forecast) is reported as a warning and not counted as risk.
- **Priority order** is applied strictly, as listed in the assignment. Routes with No Travel miles are never
  recommended.
