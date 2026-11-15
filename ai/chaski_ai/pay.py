import json
from decimal import Decimal, ROUND_HALF_UP

from .paths import ROOT


def estimate(request, models):
    tariff = json.loads((ROOT / "config" / "tariff.json").read_text(encoding="utf-8"))
    if (tariff["include_approach"] is not True or tariff["base_fee_cents"] != 0 or tariff["bonuses"]
            or tariff["currency"] != "PEN" or tariff["cents_per_km"] != 100):
        raise ValueError("La configuración no coincide con la única tarifa aprobada e implementada")
    meters = request.delivery_route_meters + request.approach_route_meters
    cents = int((Decimal(meters) * Decimal(tariff["cents_per_km"]) / 1000).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    duration = models.duration(request.duration) if request.duration else None
    # Indicador experimental para evaluar futuros bonos con datos de viajes.
    extra_minutes = None
    if duration and duration["model_used"]:
        extra_minutes = round(max(0, duration["estimated_minutes"] - request.duration.routing_minutes), 1)
    return {"status": "PROTOTYPE_ESTIMATE", "currency": tariff["currency"], "tariff_version": tariff["version"],
            "distance_meters": meters, "route_source": request.route_source,
            "distance_pay_cents": cents, "bonus_cents": 0, "chaski_pay_cents": cents,
            "customer_tip_cents": request.customer_tip_cents, "total_cents": cents + request.customer_tip_cents,
            "duration_prediction": duration,
            "predicted_minutes_above_routing": extra_minutes,
            "ai_affects_pay": False, "order_changed": False,
            "notice": "S/1 por km en ambos trayectos. Propina íntegra. Sin bonos ni cobro por tiempo aprobados. No registra una oferta aceptada ni realiza pagos.",
            "pending_policy_factors": ["Demanda y repartidores disponibles", "Lluvia", "Turno", "Calificación y cantidad de valoraciones"]}
