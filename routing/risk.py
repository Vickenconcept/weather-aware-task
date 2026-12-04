"""Weather risk rules from the assignment spec.

Thresholds (values at or above a lower bound belong to that level):

    Condition  Low        Moderate       High           Severe           No Travel
    Wind       <25 mph    25-34          35-44          45-54            >=55 mph
    Rain       <0.10 in/h 0.10-0.24      0.25-0.49      0.50-1.00        >1.00 in/h
    Snow       <0.5 in/h  0.5-0.99       1.0-1.99       2.0-3.00         >3.0 in/h

Load rules (wind-based):
    * >= 55 mph                        -> No Travel for any load
    * 45-54 mph and load > 30,000 lb   -> No Travel
    * 35-44 mph and load > 40,000 lb   -> Severe (escalated from High)

A checkpoint's risk is the worst of its wind, rain and snow levels.
"""

LOW = "low"
MODERATE = "moderate"
HIGH = "high"
SEVERE = "severe"
NO_TRAVEL = "no_travel"
UNKNOWN = "unknown"

RISK_ORDER = [LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL]
RISK_SCORE = {LOW: 0, MODERATE: 1, HIGH: 2, SEVERE: 3, NO_TRAVEL: 4}

LOAD_NO_TRAVEL_WIND_MPH = 45
LOAD_NO_TRAVEL_LBS = 30_000
LOAD_SEVERE_WIND_MPH = 35
LOAD_SEVERE_LBS = 40_000


def worst(*levels):
    """Return the most severe level among the known ones (None/unknown ignored)."""
    known = [level for level in levels if level in RISK_SCORE]
    if not known:
        return UNKNOWN
    return max(known, key=RISK_SCORE.__getitem__)


def classify_wind(mph):
    if mph >= 55:
        return NO_TRAVEL
    if mph >= 45:
        return SEVERE
    if mph >= 35:
        return HIGH
    if mph >= 25:
        return MODERATE
    return LOW


def classify_rain(inches_per_hour):
    if inches_per_hour > 1.00:
        return NO_TRAVEL
    if inches_per_hour >= 0.50:
        return SEVERE
    if inches_per_hour >= 0.25:
        return HIGH
    if inches_per_hour >= 0.10:
        return MODERATE
    return LOW


def classify_snow(inches_per_hour):
    if inches_per_hour > 3.0:
        return NO_TRAVEL
    if inches_per_hour >= 2.0:
        return SEVERE
    if inches_per_hour >= 1.0:
        return HIGH
    if inches_per_hour >= 0.5:
        return MODERATE
    return LOW


def apply_load_rules(wind_mph, wind_level, load_lbs):
    """Escalate the wind level according to the truck's load."""
    if wind_mph >= 55:
        return NO_TRAVEL
    if wind_mph >= LOAD_NO_TRAVEL_WIND_MPH and load_lbs > LOAD_NO_TRAVEL_LBS:
        return NO_TRAVEL
    if wind_mph >= LOAD_SEVERE_WIND_MPH and load_lbs > LOAD_SEVERE_LBS:
        return worst(wind_level, SEVERE)
    return wind_level


def classify_checkpoint(wind_mph, rain_in_hr, snow_in_hr, load_lbs):
    """Classify one checkpoint. Any input may be None when the forecast is missing."""
    wind_level = None
    if wind_mph is not None:
        wind_level = apply_load_rules(wind_mph, classify_wind(wind_mph), load_lbs)
    rain_level = classify_rain(rain_in_hr) if rain_in_hr is not None else None
    snow_level = classify_snow(snow_in_hr) if snow_in_hr is not None else None
    return {
        "risk": worst(wind_level, rain_level, snow_level),
        "wind_risk": wind_level or UNKNOWN,
        "rain_risk": rain_level or UNKNOWN,
        "snow_risk": snow_level or UNKNOWN,
    }
