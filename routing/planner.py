"""Trip planning: routes -> checkpoints -> weather -> risk -> recommendation."""

import time
from datetime import datetime, timedelta, timezone

from . import risk, services
from .geo import build_path, checkpoint_miles

FORECAST_HOURS = 48  # length of the heatmap slider (0..48 h)
NOMINATIM_MIN_INTERVAL = 1.05  # seconds; Nominatim's usage policy allows 1 request/second


def _rounded_key(lat, lng):
    return (round(lat, 3), round(lng, 3))


def _hour_floor(moment):
    return moment.replace(minute=0, second=0, microsecond=0)


def _segment_coords(path, start_mile, end_mile):
    """Vertices along the route between two mile markers, for drawing risk-colored segments."""
    points = [path.position_at_mile(start_mile)[:2]]
    points.extend(
        coord for coord, cum in zip(path.coords, path.cum_miles) if start_mile < cum < end_mile
    )
    points.append(path.position_at_mile(end_mile)[:2])
    return [[round(lat, 5), round(lng, 5)] for lat, lng in points]


class _ForecastIndex:
    """Lookup of hourly values for one point, by UTC hour."""

    def __init__(self, data):
        self.wind = data["wind_mph"]
        self.rain = data["rain_in"]
        self.snow = data["snow_in"]
        self.index = {moment: i for i, moment in enumerate(data["times"])}

    def at(self, hour):
        i = self.index.get(hour)
        if i is None:
            return None
        return _value(self.wind, i), _value(self.rain, i), _value(self.snow, i)


def _value(series, i):
    if i >= len(series) or series[i] is None:
        return None
    return float(series[i])


def _classify_at(forecast, hour, load_lbs):
    values = forecast.at(hour) if forecast else None
    if values is None:
        return None
    wind, rain, snow = values
    return risk.classify_checkpoint(wind, rain, snow, load_lbs), values


def _route_summary(segments, duration_seconds):
    miles_by_risk = {level: 0.0 for level in risk.RISK_ORDER + [risk.UNKNOWN]}
    score_sum = 0.0
    known_miles = 0.0
    for seg in segments:
        miles_by_risk[seg["risk"]] += seg["miles"]
        if seg["risk"] in risk.RISK_SCORE:
            score_sum += seg["miles"] * risk.RISK_SCORE[seg["risk"]]
            known_miles += seg["miles"]
    avg_score = score_sum / known_miles if known_miles else 0.0
    worst_level = risk.worst(*[seg["risk"] for seg in segments])
    return {
        "severe_miles": round(miles_by_risk[risk.SEVERE], 2),
        "high_miles": round(miles_by_risk[risk.HIGH], 2),
        "moderate_miles": round(miles_by_risk[risk.MODERATE], 2),
        "low_miles": round(miles_by_risk[risk.LOW], 2),
        "no_travel_miles": round(miles_by_risk[risk.NO_TRAVEL], 2),
        "unknown_miles": round(miles_by_risk[risk.UNKNOWN], 2),
        "average_risk_score": round(avg_score, 3),
        "max_risk": worst_level,
        "duration_minutes": round(duration_seconds / 60, 1),
        "eligible": miles_by_risk[risk.NO_TRAVEL] == 0,
    }


def _rank_key(route):
    s = route["summary"]
    return (
        round(s["severe_miles"], 1),
        round(s["high_miles"], 1),
        round(s["average_risk_score"], 2),
        round(s["duration_minutes"], 0),
    )


def recommend(routes):
    """Pick the best route using the assignment's priority order.

    Routes with any No Travel miles are never recommended. Among the rest, the
    ranking is: fewest Severe miles, fewest High miles, lowest average risk,
    shortest travel time.
    """
    eligible = [route for route in routes if route["summary"]["eligible"]]
    if not eligible:
        return None, "No route is safe to drive: every option contains No Travel conditions."
    best = min(eligible, key=_rank_key)
    s = best["summary"]
    reason = (
        f"{best['label']} is recommended: {s['severe_miles']:.1f} severe mi, "
        f"{s['high_miles']:.1f} high-risk mi, average risk {s['average_risk_score']:.2f} "
        f"(0 = low, 4 = no travel), {s['duration_minutes']:.0f} min."
    )
    return best["id"], reason


def plan_trip(origin_text, destination_text, departure, load_lbs, now=None):
    """Plan up to three routes and evaluate weather risk along each.

    departure: timezone-aware datetime (UTC).
    load_lbs:  truck load in pounds.
    now:       reference time for the 0-48 h forecast slider (defaults to utcnow).
    """
    now = now or datetime.now(timezone.utc)
    forecast_base = _hour_floor(now)
    warnings = []

    origin = services.geocode(origin_text)
    time.sleep(NOMINATIM_MIN_INTERVAL)  # be polite to the free geocoder between calls
    destination = services.geocode(destination_text)

    candidates = services.get_route_options(origin, destination, count=3)
    if len(candidates) < 3:
        warnings.append(f"Only {len(candidates)} distinct route(s) were found for this trip.")

    # 1. Build each route's path and checkpoint positions.
    paths = []
    for candidate in candidates:
        path = build_path(
            candidate.coords,
            candidate.segment_meters,
            candidate.segment_seconds,
            candidate.duration_seconds,
        )
        marks = checkpoint_miles(path.total_miles)
        samples = []
        for mile in marks:
            lat, lng, seconds = path.position_at_mile(mile)
            samples.append({"mile": mile, "lat": lat, "lng": lng, "seconds": seconds})
        paths.append((candidate, path, samples))

    # 2. Fetch one forecast per unique location (routes often share points).
    unique = {}
    for _, _, samples in paths:
        for sample in samples:
            unique.setdefault(_rounded_key(sample["lat"], sample["lng"]), (sample["lat"], sample["lng"]))
    keys = list(unique.keys())
    forecasts = services.fetch_forecast([unique[key] for key in keys])
    forecast_by_key = {key: _ForecastIndex(data) for key, data in zip(keys, forecasts)}

    # 3. Build the route output.
    routes = []
    for number, (candidate, path, samples) in enumerate(paths, start=1):
        checkpoints = []
        for index, sample in enumerate(samples):
            forecast = forecast_by_key[_rounded_key(sample["lat"], sample["lng"])]
            eta = departure + timedelta(seconds=sample["seconds"])
            # Round the ETA to the nearest forecast hour.
            eta_hour = _hour_floor(eta + timedelta(minutes=30))
            classified = _classify_at(forecast, eta_hour, load_lbs)
            if classified is None:
                result, weather = None, None
            else:
                result, weather = classified

            hourly = []
            for hour_offset in range(FORECAST_HOURS + 1):
                slot = _classify_at(forecast, forecast_base + timedelta(hours=hour_offset), load_lbs)
                hourly.append(slot[0]["risk"] if slot else risk.UNKNOWN)

            checkpoints.append({
                "index": index,
                "mile": round(sample["mile"], 2),
                "lat": round(sample["lat"], 5),
                "lng": round(sample["lng"], 5),
                "eta": eta.isoformat(),
                "eta_minutes": round(sample["seconds"] / 60, 1),
                "weather": {
                    "wind_mph": _round(weather[0] if weather else None, 1),
                    "rain_in_hr": _round(weather[1] if weather else None, 2),
                    "snow_in_hr": _round(weather[2] if weather else None, 2),
                } if weather else None,
                "risk": result["risk"] if result else risk.UNKNOWN,
                "wind_risk": result["wind_risk"] if result else risk.UNKNOWN,
                "rain_risk": result["rain_risk"] if result else risk.UNKNOWN,
                "snow_risk": result["snow_risk"] if result else risk.UNKNOWN,
                "hourly_risk": hourly,
            })

        segments = []
        for start, end in zip(checkpoints, checkpoints[1:]):
            # A segment takes the worse of its two end checkpoints (conservative).
            seg_risk = risk.worst(start["risk"], end["risk"])
            segments.append({
                "from_index": start["index"],
                "to_index": end["index"],
                "miles": round(end["mile"] - start["mile"], 3),
                "risk": seg_risk,
                "coords": _segment_coords(path, start["mile"], end["mile"]),
            })

        label = "Option 1 (fastest)" if number == 1 else f"Option {number}"
        summary = _route_summary(segments, path.total_seconds)
        if summary["unknown_miles"] > 0:
            warnings.append(
                f"{label}: {summary['unknown_miles']:.0f} mi have no forecast (beyond the forecast horizon)."
            )
        routes.append({
            "id": f"route-{number}",
            "label": label,
            "distance_miles": round(path.total_miles, 2),
            "duration_minutes": round(path.total_seconds / 60, 1),
            "arrival": (departure + timedelta(seconds=path.total_seconds)).isoformat(),
            "geometry": [[round(lat, 5), round(lng, 5)] for lat, lng in path.coords],
            "checkpoints": checkpoints,
            "segments": segments,
            "summary": summary,
        })

    recommended_id, reason = recommend(routes)
    return {
        "origin": {"lat": origin.lat, "lng": origin.lng, "name": origin.name},
        "destination": {"lat": destination.lat, "lng": destination.lng, "name": destination.name},
        "departure": departure.isoformat(),
        "load_lbs": load_lbs,
        "forecast_base": forecast_base.isoformat(),
        "forecast_hours": FORECAST_HOURS,
        "routes": routes,
        "recommended_id": recommended_id,
        "recommendation": reason,
        "warnings": warnings,
    }


def _round(value, digits):
    return None if value is None else round(value, digits)
