import csv
import json
from datetime import datetime, timedelta

import numpy as np

from .features import LIMA, ZONES
from .paths import DATA


def generate(seed=42):
    rng = np.random.default_rng(seed)
    DATA.mkdir(parents=True, exist_ok=True)
    start = datetime(2026, 8, 19, tzinfo=LIMA)
    with (DATA / "demand.csv").open("w", newline="", encoding="utf-8") as file:
        out = csv.DictWriter(file, fieldnames=["timestamp", "zone", "orders_count", "data_source"])
        out.writeheader()
        for day in range(84):
            for hour in range(24):
                at = start + timedelta(days=day, hours=hour)
                for i, zone in enumerate(ZONES):
                    lunch = np.exp(-((hour - 13) / 2) ** 2)
                    dinner = np.exp(-((hour - 20) / 2) ** 2)
                    # Participaciones semanales simuladas, calibradas al informe de DiDi Food Lima.
                    daily_share = (0.13, 0.13, 0.13, 0.13, 0.13, 0.165, 0.185)[at.weekday()]
                    mean = (0.3 + (5 + i) * lunch + (7 + i) * dinner) * (7 * daily_share)
                    count = int(rng.poisson(mean))
                    out.writerow({"timestamp": at.isoformat(), "zone": zone, "orders_count": count, "data_source": "SYNTHETIC"})
    with (DATA / "deliveries.csv").open("w", newline="", encoding="utf-8") as file:
        fields = ["started_at", "route_km", "routing_minutes", "hour", "weekday", "rain_mm_h", "vehicle", "observed_total_minutes", "data_source"]
        out = csv.DictWriter(file, fieldnames=fields)
        out.writeheader()
        for day in range(84):
            for _ in range(65):
                hour = int(rng.integers(8, 24))
                at = start + timedelta(days=day, hours=hour, minutes=int(rng.integers(0, 60)))
                km = float(rng.uniform(0.3, 15))
                bicycle = bool(rng.random() < 0.25)
                routing = km * (5.5 if bicycle else 2.8) + 2
                rain = float(rng.choice([0, 0, 0, 0.2, 1, 3]))
                rush = 1.25 if hour in [12, 13, 18, 19, 20] else 1.0
                total = max(3, routing * rush * (1 + rain * 0.045) + 6 + rng.normal(0, 2.5))
                out.writerow({"started_at": at.isoformat(), "route_km": round(km, 3), "routing_minutes": round(routing, 2),
                              "hour": hour, "weekday": at.weekday(), "rain_mm_h": rain,
                              "vehicle": "BICYCLE" if bicycle else "MOTORCYCLE", "observed_total_minutes": round(total, 2), "data_source": "SYNTHETIC"})
    (DATA / "provenance.json").write_text(json.dumps({"source": "SYNTHETIC", "seed": seed,
        "description": "Escenarios generados, no pedidos ni clima observados en Lima.",
        "references": ["https://gestion.pe/economia/gastronomia-peruana-que-pide-lima-por-delivery-el-pollo-lidera-pero-estos-platos-dan-la-pelea-noticia/",
                       "https://andina.pe/agencia/noticia-dia-del-pollo-a-brasa-que-no-sabias-sobre-consumo-entre-los-peruanos-901823.aspx"],
        "assumptions": "Escala por zona, volumen total, pesos exactos y variacion aleatoria son simulados.",
        "start": start.isoformat(), "days": 84}, indent=2), encoding="utf-8")
