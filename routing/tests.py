import json
from datetime import datetime, timedelta, timezone
from unittest import mock

from django.test import SimpleTestCase, TestCase, override_settings

from . import planner, risk, services
from .geo import build_path, checkpoint_miles, haversine_miles


class ClassifyWindTests(SimpleTestCase):
    def test_wind_bands(self):
        cases = {
            0: risk.LOW, 24.9: risk.LOW, 25: risk.MODERATE, 34.9: risk.MODERATE,
            35: risk.HIGH, 44.9: risk.HIGH, 45: risk.SEVERE, 54.9: risk.SEVERE,
            55: risk.NO_TRAVEL, 80: risk.NO_TRAVEL,
        }
        for mph, expected in cases.items():
            with self.subTest(mph=mph):
                self.assertEqual(risk.classify_wind(mph), expected)


class ClassifyRainSnowTests(SimpleTestCase):
    def test_rain_bands(self):
        self.assertEqual(risk.classify_rain(0.05), risk.LOW)
        self.assertEqual(risk.classify_rain(0.10), risk.MODERATE)
        self.assertEqual(risk.classify_rain(0.25), risk.HIGH)
        self.assertEqual(risk.classify_rain(0.50), risk.SEVERE)
        self.assertEqual(risk.classify_rain(1.00), risk.SEVERE)
        self.assertEqual(risk.classify_rain(1.01), risk.NO_TRAVEL)

    def test_snow_bands(self):
        self.assertEqual(risk.classify_snow(0.4), risk.LOW)
        self.assertEqual(risk.classify_snow(0.5), risk.MODERATE)
        self.assertEqual(risk.classify_snow(1.0), risk.HIGH)
        self.assertEqual(risk.classify_snow(2.0), risk.SEVERE)
        self.assertEqual(risk.classify_snow(3.0), risk.SEVERE)
        self.assertEqual(risk.classify_snow(3.01), risk.NO_TRAVEL)


class LoadRuleTests(SimpleTestCase):
    def test_wind_55_is_no_travel_for_any_load(self):
        result = risk.classify_checkpoint(56, 0, 0, load_lbs=1000)
        self.assertEqual(result["risk"], risk.NO_TRAVEL)

    def test_45_to_54_mph_heavy_load_is_no_travel(self):
        self.assertEqual(risk.classify_checkpoint(50, 0, 0, 30_001)["risk"], risk.NO_TRAVEL)
        self.assertEqual(risk.classify_checkpoint(50, 0, 0, 30_000)["risk"], risk.SEVERE)

    def test_35_to_44_mph_over_40k_is_severe(self):
        self.assertEqual(risk.classify_checkpoint(40, 0, 0, 40_001)["risk"], risk.SEVERE)
        self.assertEqual(risk.classify_checkpoint(40, 0, 0, 40_000)["risk"], risk.HIGH)

    def test_checkpoint_takes_worst_component(self):
        result = risk.classify_checkpoint(10, 0.3, 0.0, 50_000)
        self.assertEqual(result["risk"], risk.HIGH)
        self.assertEqual(result["wind_risk"], risk.LOW)
        self.assertEqual(result["rain_risk"], risk.HIGH)

    def test_missing_forecast_is_unknown(self):
        result = risk.classify_checkpoint(None, None, None, 50_000)
        self.assertEqual(result["risk"], risk.UNKNOWN)


class CheckpointSpacingTests(SimpleTestCase):
    def test_tiered_spacing(self):
        marks = checkpoint_miles(150)
        self.assertEqual(marks[:4], [0.0, 10.0, 20.0, 30.0])
        self.assertIn(100.0, marks)  # last 10-mile sample before the 25-mile tier
        self.assertNotIn(110.0, marks)
        self.assertIn(125.0, marks)  # 25-mile tier after 100 miles
        self.assertEqual(marks[-1], 150)

    def test_origin_and_destination_always_included(self):
        marks = checkpoint_miles(37.3)
        self.assertEqual(marks[0], 0.0)
        self.assertEqual(marks[-1], 37.3)

    def test_zero_length_route(self):
        self.assertEqual(checkpoint_miles(0), [0.0])


class RouteRecommendationTests(SimpleTestCase):
    def _route(self, route_id, severe=0, high=0, avg=0.5, minutes=60, no_travel=0):
        return {
            "id": route_id,
            "label": route_id,
            "summary": {
                "severe_miles": severe,
                "high_miles": high,
                "average_risk_score": avg,
                "duration_minutes": minutes,
                "no_travel_miles": no_travel,
                "eligible": no_travel == 0,
            },
        }

    def test_fewest_severe_miles_wins_first(self):
        routes = [self._route("a", severe=5, high=0, minutes=50),
                  self._route("b", severe=0, high=20, minutes=90)]
        self.assertEqual(planner.recommend(routes)[0], "b")

    def test_then_fewest_high_miles(self):
        routes = [self._route("a", high=10, avg=0.2, minutes=50),
                  self._route("b", high=4, avg=0.9, minutes=90)]
        self.assertEqual(planner.recommend(routes)[0], "b")

    def test_then_lowest_average_risk_then_shortest_time(self):
        routes = [self._route("a", avg=1.0, minutes=50), self._route("b", avg=0.5, minutes=90)]
        self.assertEqual(planner.recommend(routes)[0], "b")
        routes = [self._route("a", avg=0.5, minutes=70), self._route("b", avg=0.5, minutes=60)]
        self.assertEqual(planner.recommend(routes)[0], "b")

    def test_no_travel_routes_are_never_recommended(self):
        routes = [self._route("a", no_travel=2.0), self._route("b", severe=9)]
        self.assertEqual(planner.recommend(routes)[0], "b")

    def test_no_safe_route(self):
        routes = [self._route("a", no_travel=1.0)]
        route_id, reason = planner.recommend(routes)
        self.assertIsNone(route_id)
        self.assertIn("No route is safe", reason)


class GeometryTests(SimpleTestCase):
    def test_haversine_known_distance(self):
        # Chicago to New York is roughly 713 miles as the crow flies.
        self.assertAlmostEqual(haversine_miles(41.8781, -87.6298, 40.7128, -74.0060), 713, delta=5)

    def test_build_path_uses_segment_values(self):
        coords = [(0.0, 0.0), (0.0, 1.0), (0.0, 2.0)]
        path = build_path(coords, [1609.344, 1609.344], [60, 120], total_seconds=180)
        self.assertAlmostEqual(path.total_miles, 2.0, places=3)
        self.assertEqual(path.cum_seconds, [0, 60, 180])

    def test_build_path_falls_back_to_proportional_time(self):
        coords = [(0.0, 0.0), (0.0, 1.0), (0.0, 3.0)]
        path = build_path(coords, None, None, total_seconds=400)
        self.assertAlmostEqual(path.cum_seconds[-1], 400)
        # Time is split in proportion to the distance of each segment.
        expected_mid = 400 * path.cum_miles[1] / path.cum_miles[-1]
        self.assertAlmostEqual(path.cum_seconds[1], expected_mid, places=6)

    def test_position_interpolation(self):
        coords = [(0.0, 0.0), (0.0, 2.0)]
        path = build_path(coords, None, None, total_seconds=100)
        lat, lng, seconds = path.position_at_mile(path.total_miles / 2)
        self.assertAlmostEqual(lng, 1.0, places=4)
        self.assertAlmostEqual(seconds, 50, delta=0.5)


class FakeRouteTests(TestCase):
    """End-to-end planning with the external APIs replaced by fakes."""

    ORIGIN = services.Location(lat=41.0, lng=-87.0, name="Origin")
    DEST = services.Location(lat=41.0, lng=-85.0, name="Destination")

    def _fake_forecast(self, points, wind_fn):
        now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        times = [now - timedelta(hours=2) + timedelta(hours=h) for h in range(24 * 7)]
        out = []
        for lat, _lng in points:
            wind = wind_fn(lat)
            out.append({
                "times": times,
                "wind_mph": [wind] * len(times),
                "rain_in": [0.0] * len(times),
                "snow_in": [0.0] * len(times),
            })
        return out

    def _run(self, load_lbs, wind_fn=lambda lat: 10.0):
        north = services.RouteCandidate(
            coords=[(41.0, -87.0), (41.2, -86.0), (41.0, -85.0)],
            segment_meters=[80_000, 80_000], segment_seconds=[3600, 3600],
            distance_miles=0, duration_seconds=7200,
        )
        south = services.RouteCandidate(
            coords=[(41.0, -87.0), (40.8, -86.0), (41.0, -85.0)],
            segment_meters=[80_000, 80_000], segment_seconds=[3900, 3900],
            distance_miles=0, duration_seconds=7800,
        )
        departure = datetime.now(timezone.utc) + timedelta(hours=1)
        with mock.patch.object(services, "geocode", side_effect=[self.ORIGIN, self.DEST]), \
                mock.patch.object(services, "get_route_options", return_value=[north, south]), \
                mock.patch.object(services, "fetch_forecast",
                                  side_effect=lambda pts: self._fake_forecast(pts, wind_fn)), \
                mock.patch.object(planner.time, "sleep"):
            return planner.plan_trip("Origin", "Destination", departure, load_lbs)

    def test_calm_weather_recommends_fastest_safe_route(self):
        result = self._run(load_lbs=50_000)
        self.assertEqual(len(result["routes"]), 2)
        self.assertEqual(result["recommended_id"], "route-1")
        for route in result["routes"]:
            self.assertEqual(route["summary"]["severe_miles"], 0)
            self.assertTrue(route["checkpoints"][0]["eta"])
            self.assertEqual(len(route["checkpoints"][0]["hourly_risk"]), planner.FORECAST_HOURS + 1)

    def test_no_travel_wind_excludes_route(self):
        # 60 mph wind north of latitude 41.05 only affects the northern route.
        result = self._run(load_lbs=10_000, wind_fn=lambda lat: 60.0 if lat > 41.05 else 10.0)
        northern = next(r for r in result["routes"] if r["id"] == "route-1")
        self.assertGreater(northern["summary"]["no_travel_miles"], 0)
        self.assertEqual(result["recommended_id"], "route-2")


class PlanEndpointTests(TestCase):
    def test_rejects_invalid_json(self):
        response = self.client.post("/api/plan/", data="{bad", content_type="application/json")
        self.assertEqual(response.status_code, 400)

    def test_requires_origin_destination_and_load(self):
        response = self.client.post(
            "/api/plan/",
            data=json.dumps({"origin": "", "destination": "x", "departure": "2030-01-01T10:00", "load_lbs": 1}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Origin", response.json()["error"])

    def test_rejects_bad_load(self):
        response = self.client.post(
            "/api/plan/",
            data=json.dumps({"origin": "a", "destination": "b", "departure": "2030-01-01T10:00", "load_lbs": "heavy"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)

    def test_health(self):
        self.assertEqual(self.client.get("/api/health/").json(), {"status": "ok"})

    @override_settings(BASE_DIR=__import__("pathlib").Path("/nonexistent-truckroute"))
    def test_index_503_when_frontend_not_built(self):
        self.assertEqual(self.client.get("/").status_code, 503)
