"""Clients for the third-party APIs: geocoding, routing and weather.

Default providers (all free and key-less, suitable for a demo or assignment):
    * Geocoding: OpenStreetMap Nominatim
    * Routing:   OSRM public demo server (returns up to 3 alternatives)
    * Weather:   Open-Meteo hourly forecast (mph, inches, UTC)

Every provider URL can be overridden with an environment variable (see settings.py),
so a paid or self-hosted service can be swapped in without code changes.
"""

import logging
import math
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone

import requests
from django.conf import settings

from .geo import haversine_miles

logger = logging.getLogger("routing")

USER_AGENT = "TruckRouteWeatherDemo/1.0 (weather-aware truck routing assignment)"
LATLNG_RE = re.compile(r"^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$")
FORECAST_DAYS = 7  # Open-Meteo supports up to 16; 7 covers the 48-hour slider and long trips.
WEATHER_BATCH_SIZE = 60


class ExternalServiceError(Exception):
    """An upstream API failed or returned something unusable."""


class LocationNotFound(Exception):
    """A geocoding query returned no result."""


@dataclass
class Location:
    lat: float
    lng: float
    name: str


@dataclass
class RouteCandidate:
    coords: list  # [(lat, lng), ...]
    segment_meters: list | None
    segment_seconds: list | None
    distance_miles: float
    duration_seconds: float
    via: list = field(default_factory=list)


def _get_json(url, params=None, headers=None, method="GET", json_body=None):
    try:
        response = requests.request(
            method,
            url,
            params=params,
            headers={"User-Agent": USER_AGENT, **(headers or {})},
            timeout=settings.EXTERNAL_API_TIMEOUT,
        )
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as exc:
        logger.warning("External API call failed: %s (%s)", url, exc)
        raise ExternalServiceError(f"External service unavailable: {url.split('/')[2]}") from exc


def geocode(query):
    """Turn 'lat,lng' or a free-text place name into a Location."""
    match = LATLNG_RE.match(query or "")
    if match:
        lat, lng = float(match.group(1)), float(match.group(2))
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise LocationNotFound(f"Coordinates out of range: {query}")
        return Location(lat=lat, lng=lng, name=f"{lat:.5f}, {lng:.5f}")

    results = _get_json(
        settings.GEOCODING_API_URL,
        params={"q": query, "format": "json", "limit": 1},
        headers={"Accept-Language": "en"},
    )
    if not results:
        raise LocationNotFound(f"Could not find a location for '{query}'.")
    top = results[0]
    return Location(lat=float(top["lat"]), lng=float(top["lon"]), name=top.get("display_name", query))


def _parse_osrm_route(route):
    geometry = route["geometry"]["coordinates"]
    coords = [(lat, lng) for lng, lat in geometry]
    legs = route.get("legs") or []
    segment_meters, segment_seconds = [], []
    for leg in legs:
        annotation = leg.get("annotation") or {}
        segment_meters.extend(annotation.get("distance") or [])
        segment_seconds.extend(annotation.get("duration") or [])
    return RouteCandidate(
        coords=coords,
        segment_meters=segment_meters or None,
        segment_seconds=segment_seconds or None,
        distance_miles=route["distance"] / 1609.344,
        duration_seconds=route["duration"],
    )


def _osrm_request(points, alternatives):
    coord_str = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in points)
    url = f"{settings.ROUTING_API_URL.rstrip('/')}/route/v1/driving/{coord_str}"
    data = _get_json(
        url,
        params={
            "alternatives": "true" if alternatives else "false",
            "overview": "full",
            "geometries": "geojson",
            "annotations": "true",
            "steps": "false",
        },
    )
    if data.get("code") != "Ok":
        raise ExternalServiceError(f"Routing service error: {data.get('message', data.get('code'))}")
    return [_parse_osrm_route(route) for route in data.get("routes", [])]


def _detour_points(origin, destination, offset_fraction):
    """Two-leg via-point that bends the route to one side of the straight line."""
    mid_lat = (origin.lat + destination.lat) / 2
    mid_lng = (origin.lng + destination.lng) / 2
    # Work in an approximate flat plane measured in miles.
    dy = (destination.lat - origin.lat) * 69.0
    dx = (destination.lng - origin.lng) * 69.0 * math.cos(math.radians(mid_lat))
    length = math.hypot(dx, dy)
    if length == 0:
        return None
    px, py = -dy / length, dx / length  # perpendicular unit vector
    offset_miles = length * offset_fraction
    via_lat = mid_lat + (py * offset_miles) / 69.0
    via_lng = mid_lng + (px * offset_miles) / (69.0 * math.cos(math.radians(mid_lat)))
    return (via_lat, via_lng)


def _same_route(a, b):
    return (
        abs(a.distance_miles - b.distance_miles) < 0.01 * max(a.distance_miles, 1)
        and abs(a.duration_seconds - b.duration_seconds) < 60
    )


def get_route_options(origin, destination, count=3):
    """Return up to `count` distinct routes, fastest first.

    The routing service's own alternatives are used first. If it returns fewer,
    extra options are created by routing through via-points on either side of
    the direct line, so the user still gets three genuinely different options.
    """
    start = (origin.lat, origin.lng)
    end = (destination.lat, destination.lng)
    if haversine_miles(*start, *end) < 0.05:
        raise ExternalServiceError("Origin and destination are the same place.")

    options = _osrm_request([start, end], alternatives=True)
    straight = haversine_miles(*start, *end)

    for fraction in (0.12, -0.12, 0.25, -0.25):
        if len(options) >= count:
            break
        via = _detour_points(origin, destination, fraction)
        if via is None:
            break
        try:
            extra = _osrm_request([start, via, end], alternatives=False)
        except ExternalServiceError:
            continue
        for candidate in extra:
            candidate.via = [via]
            if not any(_same_route(candidate, existing) for existing in options):
                options.append(candidate)

    options = [option for option in options if option.distance_miles <= max(straight * 4, straight + 200)]
    if not options:
        raise ExternalServiceError("No drivable route was found between these locations.")
    options.sort(key=lambda option: option.duration_seconds)
    return options[:count]


def fetch_forecast(points):
    """Hourly forecast for many points.

    Returns a list (same order as `points`) of dicts:
        {"times": [datetime, ...], "wind_mph": [...], "rain_in": [...], "snow_in": [...]}
    All times are UTC, starting at midnight UTC of the current day.
    """
    results = []
    for start in range(0, len(points), WEATHER_BATCH_SIZE):
        batch = points[start:start + WEATHER_BATCH_SIZE]
        params = {
            "latitude": ",".join(f"{lat:.4f}" for lat, _ in batch),
            "longitude": ",".join(f"{lng:.4f}" for _, lng in batch),
            "hourly": "wind_speed_10m,rain,snowfall",
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timezone": "UTC",
            "forecast_days": FORECAST_DAYS,
        }
        data = _get_json(settings.WEATHER_API_URL, params=params)
        payloads = data if isinstance(data, list) else [data]
        if len(payloads) != len(batch):
            raise ExternalServiceError("Weather service returned an unexpected response.")
        for payload in payloads:
            hourly = payload.get("hourly", {})
            results.append({
                "times": [datetime.fromisoformat(t).replace(tzinfo=timezone.utc) for t in hourly.get("time", [])],
                "wind_mph": hourly.get("wind_speed_10m", []),
                "rain_in": hourly.get("rain", []),
                "snow_in": hourly.get("snowfall", []),
            })
    return results
