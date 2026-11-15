"""Export one-hour synthetic forecasts for the Android offline demonstration."""
import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path

from .models import Models
from .schemas import DemandInput, Zone

# Approximate demonstration centers in Lima, independent of customer addresses.
CENTERS = {
    Zone.PUEBLO_LIBRE: ("Pueblo Libre", -12.077, -77.063),
    Zone.SAN_MIGUEL: ("San Miguel", -12.077, -77.087),
    Zone.MIRAFLORES: ("Miraflores", -12.121, -77.030),
    Zone.SAN_ISIDRO: ("San Isidro", -12.097, -77.036),
    Zone.JESUS_MARIA: ("Jesús María", -12.071, -77.047),
    Zone.LINCE: ("Lince", -12.084, -77.032),
    Zone.MAGDALENA: ("Magdalena", -12.091, -77.071),
    Zone.LIMA_CERCADO: ("Cercado de Lima", -12.046, -77.031),
}


def export(path):
    models = Models()
    _, meta = models.load("demand")
    cutoff = datetime.fromisoformat(meta["artifact_fitted_through"])
    hours = {}
    for offset in range(1, meta["max_forecast_days"] * 24):
        start = cutoff + timedelta(hours=offset)
        result = models.demand(DemandInput(starts_at=start, zones=list(CENTERS), hours=1, limit=len(CENTERS)))
        hours[str(int(start.timestamp()) // 3600)] = {
            row["zone"]: row["predicted_orders"] for row in result["recommendations"]
        }
    path.write_text(json.dumps({"source": "SYNTHETIC", "centers": CENTERS, "hours": hours},
                               ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    export(parser.parse_args().output)
