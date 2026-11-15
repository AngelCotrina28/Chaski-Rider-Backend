from fastapi import FastAPI
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .assistant import Assistant
from .models import Models
from .pay import estimate
from .support_agent import SupportAgent
from .schemas import AssistantInput, DemandInput, DurationInput, PayInput

models = Models()
assistant = Assistant()
support_agent = SupportAgent(assistant)
app = FastAPI(title="Chaski IA · Prototipo local", version="0.1.0",
    description="Sin integración Android/Firebase. Modelos sintéticos, sin pagos reales. No publicar este servicio sin autenticación y control de consumo.")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])


@app.get("/health")
def health():
    return {"status": "LOCAL_PROTOTYPE", "production_ready": False,
            "external_assistant_configured": assistant.router.configured, "firebase_connected": False}


@app.post("/v1/demand/recommendations")
def demand(request: DemandInput):
    return models.demand(request)


@app.post("/v1/duration/predict")
def duration(request: DurationInput):
    return models.duration(request)


@app.post("/v1/pay/estimate")
def pay(request: PayInput):
    return estimate(request, models)


@app.post("/v1/assistant/answer")
def answer(request: AssistantInput):
    return assistant.answer(request)


@app.post("/v1/assistant/turn")
def assistant_turn(request: AssistantInput):
    return support_agent.turn(request)
