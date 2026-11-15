import math
from datetime import datetime
from zoneinfo import ZoneInfo

from .schemas import Zone

LIMA = ZoneInfo("America/Lima")
ZONES = [z.value for z in Zone]
DEMAND_FEATURES = ["zone", "hour_sin", "hour_cos", "weekday_sin", "weekday_cos"]
DURATION_FEATURES = ["route_km", "routing_minutes", "hour_sin", "hour_cos", "weekday", "rain_mm_h", "bicycle"]


def demand_features(zone: str, at: datetime):
    local = at.astimezone(LIMA)
    return [ZONES.index(zone), math.sin(2 * math.pi * local.hour / 24), math.cos(2 * math.pi * local.hour / 24),
            math.sin(2 * math.pi * local.weekday() / 7), math.cos(2 * math.pi * local.weekday() / 7)]


def duration_features(d):
    return [float(d["route_km"]), float(d["routing_minutes"]), math.sin(2 * math.pi * int(d["hour"]) / 24),
            math.cos(2 * math.pi * int(d["hour"]) / 24), int(d["weekday"]), float(d["rain_mm_h"]),
            int(d["vehicle"] == "BICYCLE")]
