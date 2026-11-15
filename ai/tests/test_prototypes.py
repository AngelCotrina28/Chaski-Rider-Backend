import json

import pytest
from fastapi.testclient import TestClient

from chaski_ai.api import app
from chaski_ai.assistant import Assistant
from chaski_ai.models import Models
from chaski_ai.pay import estimate
from chaski_ai.paths import ROOT
from chaski_ai.schemas import AssistantInput, DemandInput, PayInput


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("CHASKI_AI_ENABLE_EXTERNAL", raising=False)
    return TestClient(app)


def example(name):
    return json.loads((ROOT / "examples" / f"{name}.json").read_text(encoding="utf-8"))


def test_fee_uses_both_routes_and_preserves_tip_even_when_conditions_change():
    request = example("pay")
    quote = estimate(PayInput(**request), Models())
    assert quote["chaski_pay_cents"] == 550
    assert quote["customer_tip_cents"] == 250
    assert quote["total_cents"] == 800
    assert quote["bonus_cents"] == 0
    assert quote["ai_affects_pay"] is False
    request.update(rider_rating=1, available_riders=0, pending_orders=10000)
    assert estimate(PayInput(**request), Models())["total_cents"] == 800


def test_pay_exposes_model_overhead_only_when_a_prediction_exists():
    data = example("pay")
    quote = estimate(PayInput(**data), Models())
    prediction = quote["duration_prediction"]
    assert prediction["model_used"]
    assert quote["predicted_minutes_above_routing"] == round(max(0, prediction["estimated_minutes"] - 18), 1)
    for duration in (None, dict(data["duration"], rain_mm_h=19)):
        fallback = estimate(PayInput(**dict(data, duration=duration)), Models())
        assert fallback["predicted_minutes_above_routing"] is None
        assert fallback["total_cents"] == quote["total_cents"]


def test_money_rounds_half_up_and_zero_tip_does_not_change_base():
    data = dict(delivery_route_meters=1000, approach_route_meters=15, route_source="SIMULATED", customer_tip_cents=0)
    result = estimate(PayInput(**data), Models())
    assert result["distance_pay_cents"] == 102
    assert result["total_cents"] == 102


@pytest.mark.parametrize("patch", [
    {"customer_tip_cents": -1}, {"approach_route_meters": None}, {"delivery_route_meters": -10},
    {"rider_rating": 7}, {"route_source": "STRAIGHT_LINE"}, {"rain_bonus_cents": 200},
    {"delivery_route_meters": 5000},
])
def test_fee_rejects_invalid_or_inconsistent_inputs(client, patch):
    data = example("pay"); data.update(patch)
    assert client.post("/v1/pay/estimate", json=data).status_code == 422


def test_real_models_are_loadable_and_source_is_always_explicit(client):
    result = client.post("/v1/demand/recommendations", json=example("demand"))
    assert result.status_code == 200
    body = result.json()
    assert body["status"] == "PREDICTION"
    assert body["data_source"] == "SYNTHETIC"
    assert body["production_ready"] is False
    assert body["availability_changed"] is False
    assert len(body["recommendations"]) == 3
    assert all(row["predicted_orders"] >= 0 for row in body["recommendations"])
    pay = client.post("/v1/pay/estimate", json=example("pay")).json()
    assert pay["duration_prediction"]["model_used"] is True
    assert pay["duration_prediction"]["estimated_minutes"] > 0


def test_insufficient_history_abstains_instead_of_inventing_forecasts():
    models = Models()
    model, meta = models.load("demand")
    models.loaded["demand"] = (model, {**meta, "history_counts": {}})
    result = models.demand(DemandInput(**example("demand")))
    assert result["status"] == "INSUFFICIENT_DATA"
    assert result["recommendations"] == []


@pytest.mark.parametrize("start", ["2026-10-01T18:00:00-05:00", "2027-10-28T18:00:00-05:00", "2026-10-28T18:30:00-05:00"])
def test_forecast_rejects_historical_out_of_horizon_and_partial_hour_requests(client, start):
    data = example("demand"); data["starts_at"] = start
    assert client.post("/v1/demand/recommendations", json=data).json()["status"] == "INSUFFICIENT_DATA"


def test_time_zone_required_and_unknown_zones_rejected(client):
    data = example("demand"); data["starts_at"] = "2026-10-28T18:00:00"
    assert client.post("/v1/demand/recommendations", json=data).status_code == 422
    data = example("demand"); data["zones"] = ["ZONA_INVENTADA"]
    assert client.post("/v1/demand/recommendations", json=data).status_code == 422


def test_missing_artifacts_and_out_of_range_do_not_masquerade_as_ai(tmp_path):
    models = Models(tmp_path)
    assert models.demand(DemandInput(**example("demand")))["status"] == "UNAVAILABLE"
    request = PayInput(**example("pay")).duration
    assert models.duration(request)["model_used"] is False
    assert Models().duration(request.model_copy(update={"rain_mm_h": 20}))["model_used"] is False


def test_manifest_hash_detects_accidental_model_changes(tmp_path):
    meta = json.loads((ROOT / "artifacts" / "demand.json").read_text(encoding="utf-8"))
    (tmp_path / "demand.json").write_text(json.dumps(meta), encoding="utf-8")
    (tmp_path / "demand.joblib").write_bytes(b"not a model")
    with pytest.raises(ValueError, match="manifiesto"):
        Models(tmp_path).load("demand")


def test_holdout_dates_and_baselines_are_reported():
    report = json.loads((ROOT / "artifacts" / "evaluation.json").read_text(encoding="utf-8"))
    for meta in report.values():
        assert meta["holdout_start"] < meta["evaluated_through"]
        assert meta["mae"] >= 0 and meta["baseline_mae"] >= 0
        assert meta["data_source"] == "SYNTHETIC" and not meta["production_ready"]


def test_assistant_fallback_is_not_claimed_as_an_llm(client):
    body = client.post("/v1/assistant/answer", json=example("assistant")).json()
    assert body["mode"] == "KNOWLEDGE_FALLBACK" and body["model_used"] is False
    assert "pedido debe permanecer activo" in body["answer"] or "mantén el pedido activo" in body["answer"]
    assert body["actions_executed"] == []
    assert "no corresponde cancelación directa" in body["context_note"]


def test_unrelated_question_and_sensitive_unapproved_context(client):
    body = client.post("/v1/assistant/answer", json={"question": "Escribe un poema sobre la luna"}).json()
    assert body["article_id"] == "unknown"
    data = example("assistant"); data["order"]["bank_account"] = "PRIVATE"
    assert client.post("/v1/assistant/answer", json=data).status_code == 422


def test_assistant_only_returns_approved_content_even_if_router_fails_or_lies():
    class Router:
        configured = True
        def route(self, request, articles):
            return "Entrega realizada y saldo depositado"
    result = Assistant(Router()).answer(AssistantInput(**example("assistant")))
    assert result["model_used"] is False
    assert result["actions_executed"] == []
    assert result["article_id"] in ["cancellation", "customer_unreachable"]


def test_provider_contract_routes_to_an_article_without_executing_actions():
    class Router:
        configured = True
        def route(self, request, articles):
            return "payments"
    result = Assistant(Router()).answer(AssistantInput(question="¿Cómo se calcula el pago?"))
    assert result["mode"] == "LLM_ARTICLE_ROUTING"
    assert "propina" in result["answer"]
    assert result["actions_executed"] == []


def test_safety_guidance_does_not_wait_for_llm():
    class Router:
        configured = True
        def route(self, request, articles):
            raise AssertionError("No consultar el proveedor durante orientación de seguridad")
    result = Assistant(Router()).answer(AssistantInput(question="Tuve un accidente y necesito ayuda"))
    assert result["article_id"] == "safety" and result["model_used"] is False


def test_no_firebase_or_external_provider_is_enabled_by_default(client):
    body = client.get("/health").json()
    assert body["firebase_connected"] is False
    assert body["external_assistant_configured"] is False
    assert client.get("/health", headers={"host": "attacker.example"}).status_code == 400


def test_gemini_sdk_accepts_structured_routing_contract_without_network():
    from google.genai import types
    from chaski_ai.assistant import RouteChoice
    config = types.GenerateContentConfig(response_mime_type="application/json", response_schema=RouteChoice,
                                        temperature=0, max_output_tokens=512)
    assert config.response_schema is RouteChoice
    assert types.HttpOptions(timeout=10000, retry_options=types.HttpRetryOptions(attempts=1)).timeout == 10000
