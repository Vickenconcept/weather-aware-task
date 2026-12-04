"""Geometry helpers: distances, checkpoint sampling and interpolation along a route."""

import math
from bisect import bisect_right
from dataclasses import dataclass

EARTH_RADIUS_MILES = 3958.8
METERS_PER_MILE = 1609.344

# Checkpoint spacing by distance from the origin (miles). The assignment asks for
# samples every 10 / 25 / 50 miles; denser sampling is used near the start of the
# trip, where the forecast is most reliable, and sparser sampling further out.
SPACING_TIERS = [
    (100.0, 10.0),    # 0-100 mi:   every 10 mi
    (300.0, 25.0),    # 100-300 mi: every 25 mi
    (math.inf, 50.0), # 300+ mi:    every 50 mi
]


def haversine_miles(lat1, lng1, lat2, lng2):
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlmb / 2) ** 2
    return 2 * EARTH_RADIUS_MILES * math.asin(math.sqrt(a))


def spacing_at(mile):
    for limit, spacing in SPACING_TIERS:
        if mile < limit:
            return spacing
    return SPACING_TIERS[-1][1]


def checkpoint_miles(total_miles):
    """Mile markers along the route, always including the origin and destination."""
    if total_miles <= 0:
        return [0.0]
    marks = [0.0]
    mile = 0.0
    while True:
        mile += spacing_at(mile)
        if mile >= total_miles - 0.5:  # avoid a near-duplicate of the destination
            break
        marks.append(mile)
    marks.append(total_miles)
    return marks


@dataclass
class RoutePath:
    """A polyline with cumulative distance (miles) and time (seconds) per vertex."""

    coords: list  # [(lat, lng), ...]
    cum_miles: list
    cum_seconds: list

    @property
    def total_miles(self):
        return self.cum_miles[-1]

    @property
    def total_seconds(self):
        return self.cum_seconds[-1]

    def position_at_mile(self, mile):
        """Return (lat, lng, seconds_from_start) at a distance along the route."""
        mile = min(max(mile, 0.0), self.total_miles)
        idx = bisect_right(self.cum_miles, mile) - 1
        idx = min(max(idx, 0), len(self.coords) - 2)
        m0, m1 = self.cum_miles[idx], self.cum_miles[idx + 1]
        t0, t1 = self.cum_seconds[idx], self.cum_seconds[idx + 1]
        frac = 0.0 if m1 == m0 else (mile - m0) / (m1 - m0)
        lat0, lng0 = self.coords[idx]
        lat1, lng1 = self.coords[idx + 1]
        return (
            lat0 + (lat1 - lat0) * frac,
            lng0 + (lng1 - lng0) * frac,
            t0 + (t1 - t0) * frac,
        )


def build_path(coords, segment_meters, segment_seconds, total_seconds):
    """Build a RoutePath from vertices and per-segment distance/duration.

    If the routing service did not return per-segment values, distances are
    computed from the geometry and the total duration is spread by distance.
    """
    expected = len(coords) - 1
    cum_miles = [0.0]
    if segment_meters and len(segment_meters) == expected:
        for meters in segment_meters:
            cum_miles.append(cum_miles[-1] + meters / METERS_PER_MILE)
    else:
        for (lat0, lng0), (lat1, lng1) in zip(coords, coords[1:]):
            cum_miles.append(cum_miles[-1] + haversine_miles(lat0, lng0, lat1, lng1))

    cum_seconds = [0.0]
    if segment_seconds and len(segment_seconds) == expected:
        for seconds in segment_seconds:
            cum_seconds.append(cum_seconds[-1] + seconds)
    else:
        total_miles = cum_miles[-1] or 1.0
        cum_seconds = [miles / total_miles * total_seconds for miles in cum_miles]

    return RoutePath(coords=coords, cum_miles=cum_miles, cum_seconds=cum_seconds)
