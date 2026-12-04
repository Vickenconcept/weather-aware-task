import hashlib
import json
import logging
from datetime import datetime, timezone

from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse, JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from . import planner, services

logger = logging.getLogger("routing")

MAX_LOCATION_LENGTH = 200
MIN_LOAD_LBS = 1
MAX_LOAD_LBS = 150_000
PLAN_CACHE_SECONDS = 600


class ValidationError(Exception):
    pass


def _parse_departure(value):
    if not value or not isinstance(value, str):
        raise ValidationError("Departure date and time are required.")
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValidationError("Departure must be an ISO 8601 date and time.") from exc
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def _parse_load(value):
    try:
        load = float(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError("Load weight must be a number of pounds.") from exc
    if not MIN_LOAD_LBS <= load <= MAX_LOAD_LBS:
        raise ValidationError(f"Load weight must be between {MIN_LOAD_LBS} and {MAX_LOAD_LBS} lb.")
    return load


def _parse_location(data, key):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{key.capitalize()} is required.")
    value = value.strip()
    if len(value) > MAX_LOCATION_LENGTH:
        raise ValidationError(f"{key.capitalize()} is too long.")
    return value


@ensure_csrf_cookie
def index(request):
    """Serve the React single-page app built by Vite."""
    built = settings.BASE_DIR / "static" / "frontend" / "index.html"
    if not built.exists():
        return HttpResponse(
            "The React frontend has not been built yet. Run `npm run build` in the frontend folder.",
            status=503,
            content_type="text/plain",
        )
    return HttpResponse(built.read_text(encoding="utf-8"), content_type="text/html; charset=utf-8")


@require_GET
def health(request):
    return JsonResponse({"status": "ok"})


@require_POST
def plan(request):
    try:
        data = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "Request body must be JSON."}, status=400)
    if not isinstance(data, dict):
        return JsonResponse({"error": "Request body must be a JSON object."}, status=400)

    try:
        origin = _parse_location(data, "origin")
        destination = _parse_location(data, "destination")
        departure = _parse_departure(data.get("departure"))
        load = _parse_load(data.get("load_lbs"))
    except ValidationError as exc:
        return JsonResponse({"error": str(exc)}, status=400)

    # Cache per request for a short time: the same trip re-planned within minutes
    # gets the same answer and avoids hitting the free third-party APIs again.
    cache_key = "plan:" + hashlib.sha256(
        json.dumps([origin.lower(), destination.lower(), departure.isoformat(), load]).encode()
    ).hexdigest()
    cached = cache.get(cache_key)
    if cached is not None:
        return JsonResponse(cached)

    try:
        result = planner.plan_trip(origin, destination, departure, load)
    except services.LocationNotFound as exc:
        return JsonResponse({"error": str(exc)}, status=404)
    except services.ExternalServiceError as exc:
        logger.warning("Trip planning failed: %s", exc)
        return JsonResponse({"error": str(exc)}, status=502)

    cache.set(cache_key, result, PLAN_CACHE_SECONDS)
    return JsonResponse(result)
