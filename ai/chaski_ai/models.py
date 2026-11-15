import hashlib
import json
from datetime import datetime, timedelta

import joblib
import sklearn

from .features import LIMA, DEMAND_FEATURES, DURATION_FEATURES, demand_features, duration_features
from .paths import ARTIFACTS


class Models:
    def __init__(self, folder=ARTIFACTS):
        self.folder = folder
        self.loaded = {}

    def load(self, name):
        if name not in self.loaded:
            path = self.folder / f"{name}.joblib"
            manifest = json.loads((self.folder / f"{name}.json").read_text(encoding="utf-8"))
            if manifest["data_source"] != "SYNTHETIC" or manifest["production_ready"]:
                raise ValueError("Este servicio es exclusivamente un prototipo sintético")
            if manifest["sklearn_version"] != sklearn.__version__:
                raise ValueError("Reentrena con la versión instalada de scikit-learn")
            if manifest["features"] != (DEMAND_FEATURES if name == "demand" else DURATION_FEATURES):
                raise ValueError("Las variables del modelo no coinciden con el contrato")
            if hashlib.sha256(path.read_bytes()).hexdigest() != manifest["model_sha256"]:
                raise ValueError("El artefacto no coincide con su manifiesto")
            self.loaded[name] = (joblib.load(path), manifest)
        return self.loaded[name]

    def demand(self, request):
        try:
            model, meta = self.load("demand")
        except (OSError, ValueError, KeyError):
            return {"status": "UNAVAILABLE", "recommendations": [], "reason": "Primero prepara los modelos locales", "data_source": "SYNTHETIC"}
        start = request.starts_at.astimezone(LIMA)
        end_history = datetime.fromisoformat(meta["artifact_fitted_through"])
        end = start + timedelta(hours=request.hours)
        if start.minute or start.second or start.microsecond or start <= end_history or end > end_history + timedelta(days=meta["max_forecast_days"]):
            return {"status": "INSUFFICIENT_DATA", "recommendations": [], "reason": "Solicita horas completas posteriores al historial y dentro del horizonte de 14 días", "data_source": "SYNTHETIC"}
        rows = []
        for zone in dict.fromkeys(request.zones):
            for offset in range(request.hours):
                at = start + timedelta(hours=offset)
                count = meta["history_counts"].get(f"{zone.value}/{at.weekday()}/{at.hour}", 0)
                if count < 6:
                    continue
                predicted = float(model.predict([demand_features(zone.value, at)])[0])
                rows.append({"zone": zone.value, "starts_at": at.isoformat(), "ends_at": (at + timedelta(hours=1)).isoformat(),
                             "predicted_orders": round(max(0, predicted), 1), "historical_periods": count})
        rows.sort(key=lambda r: r["predicted_orders"], reverse=True)
        return {"status": "PREDICTION" if rows else "INSUFFICIENT_DATA", "data_source": "SYNTHETIC", "model_version": meta["version"],
                "production_ready": False, "availability_changed": False, "recommendations": rows[:request.limit],
                "notice": "Predicción de demostración con datos sintéticos. No garantiza pedidos ni cambia tu disponibilidad."}

    def duration(self, request):
        try:
            model, meta = self.load("duration")
        except (OSError, ValueError, KeyError):
            return {"model_used": False, "estimated_minutes": request.routing_minutes, "source": "ROUTING_INPUT", "reason": "Modelo local no disponible"}
        values = request.model_dump()
        outside = any(not low <= values[key] <= high for key, (low, high) in meta["ranges"].items())
        if outside:
            return {"model_used": False, "estimated_minutes": request.routing_minutes, "source": "ROUTING_INPUT", "reason": "Condiciones fuera del rango entrenado"}
        prediction = float(model.predict([duration_features(values)])[0])
        return {"model_used": True, "estimated_minutes": round(max(1, prediction), 1), "source": "SYNTHETIC_MODEL", "model_version": meta["version"],
                "production_ready": False, "notice": "Tiempo total sintético, no garantía de llegada ni base de un pago adicional."}
