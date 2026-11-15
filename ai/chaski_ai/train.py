import csv
import hashlib
import json
from datetime import datetime, timedelta

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error

from .features import DEMAND_FEATURES, DURATION_FEATURES, demand_features, duration_features
from .paths import ARTIFACTS, DATA


def read(name, time_field):
    with (DATA / name).open(encoding="utf-8") as file:
        rows = list(csv.DictReader(file))
    if not rows or any(r["data_source"] != "SYNTHETIC" for r in rows):
        raise ValueError("Este entrenamiento solo acepta el conjunto sintético documentado")
    return sorted(rows, key=lambda r: datetime.fromisoformat(r[time_field]))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def train():
    ARTIFACTS.mkdir(exist_ok=True)
    demand = read("demand.csv", "timestamp")
    delivery = read("deliveries.csv", "started_at")
    cutoff = datetime.fromisoformat(demand[0]["timestamp"]) + timedelta(days=70)
    manifests = {}
    for name, rows, field, feature_fn, target, features in [
        ("demand", demand, "timestamp", lambda r: demand_features(r["zone"], datetime.fromisoformat(r["timestamp"])), "orders_count", DEMAND_FEATURES),
        ("duration", delivery, "started_at", duration_features, "observed_total_minutes", DURATION_FEATURES),
    ]:
        X = np.array([feature_fn(r) for r in rows], dtype=float)
        y = np.array([float(r[target]) for r in rows])
        training = np.array([datetime.fromisoformat(r[field]) < cutoff for r in rows])
        if not training.any() or training.all():
            raise ValueError("Se necesitan periodos diferentes de entrenamiento y evaluación")
        settings = {"max_iter": 160, "max_leaf_nodes": 24, "learning_rate": 0.08, "l2_regularization": 1, "random_state": 42}
        if name == "demand":
            settings.update(loss="poisson", categorical_features=[0])
        else:
            settings.update(loss="squared_error", monotonic_cst=[1, 1, 0, 0, 0, 1, 0])
        model = HistGradientBoostingRegressor(**settings)
        model.fit(X[training], y[training])
        prediction = np.maximum(0, model.predict(X[~training]))
        if name == "demand":
            sums, counts = {}, {}
            for r in [r for r, keep in zip(rows, training) if keep]:
                at = datetime.fromisoformat(r[field]); key = f"{r['zone']}/{at.weekday()}/{at.hour}"
                sums[key] = sums.get(key, 0) + float(r[target]); counts[key] = counts.get(key, 0) + 1
            baseline = []
            for r in [r for r, keep in zip(rows, training) if not keep]:
                at = datetime.fromisoformat(r[field]); key = f"{r['zone']}/{at.weekday()}/{at.hour}"
                baseline.append(sums[key] / counts[key])
            baseline_name = "Media histórica por zona/día/hora, solo entrenamiento"
        else:
            baseline = [float(r["routing_minutes"]) + 6 for r, keep in zip(rows, training) if not keep]
            baseline_name = "Minutos del motor de rutas + 6 minutos fijos de atención"
        mae = float(mean_absolute_error(y[~training], prediction))
        baseline_mae = float(mean_absolute_error(y[~training], baseline))
        model.fit(X, y)
        model_path = ARTIFACTS / f"{name}.joblib"
        joblib.dump(model, model_path)
        manifest = {
            "name": name, "version": "synthetic-v1", "data_source": "SYNTHETIC", "production_ready": False,
            "algorithm": "HistGradientBoostingRegressor", "sklearn_version": sklearn.__version__, "features": features,
            "training_rows_for_evaluation": int(training.sum()), "holdout_rows": int((~training).sum()),
            "holdout_start": cutoff.isoformat(), "evaluated_through": rows[-1][field],
            "artifact_fitted_rows": len(rows), "artifact_fitted_through": rows[-1][field],
            "mae": round(mae, 4), "mae_units": "pedidos por hora" if name == "demand" else "minutos",
            "baseline_mae": round(baseline_mae, 4), "baseline": baseline_name,
            "beats_baseline": mae < baseline_mae, "model_sha256": digest(model_path),
            "data_sha256": digest(DATA / ("demand.csv" if name == "demand" else "deliveries.csv")),
            "limitations": "Datos y patrones fabricados. Métricas sintéticas no prueban precisión real en Lima. Evaluación antes de reajustar el artefacto con todos los datos.",
        }
        if name == "demand":
            support = {}
            for r in rows:
                at = datetime.fromisoformat(r[field]); key = f"{r['zone']}/{at.weekday()}/{at.hour}"
                support[key] = support.get(key, 0) + 1
            manifest["history_counts"] = support
            manifest["max_forecast_days"] = 14
        else:
            # prediction contains only forecasts made before refitting on the holdout.
            errors = prediction - y[~training]
            vehicles = np.array([r["vehicle"] for r, keep in zip(rows, training) if not keep])
            manifest["duration_validation"] = {
                "bias_minutes": round(float(np.mean(errors)), 3),
                "p90_absolute_error_minutes": round(float(np.percentile(np.abs(errors), 90)), 3),
                "by_vehicle": {
                    vehicle: {
                        "trips": int(np.sum(vehicles == vehicle)),
                        "mae_minutes": round(float(np.mean(np.abs(errors[vehicles == vehicle]))), 3),
                    }
                    for vehicle in sorted(set(vehicles.tolist()))
                },
            }
            manifest["ranges"] = {k: [min(float(r[k]) for r in rows), max(float(r[k]) for r in rows)]
                                  for k in ["route_km", "routing_minutes", "rain_mm_h", "hour"]}
        (ARTIFACTS / f"{name}.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        manifests[name] = {k: v for k, v in manifest.items() if k != "history_counts"}
    (ARTIFACTS / "evaluation.json").write_text(json.dumps(manifests, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifests
