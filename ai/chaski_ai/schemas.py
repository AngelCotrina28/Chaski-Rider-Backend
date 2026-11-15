from enum import Enum
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Zone(str, Enum):
    PUEBLO_LIBRE = "PUEBLO_LIBRE"
    SAN_MIGUEL = "SAN_MIGUEL"
    MIRAFLORES = "MIRAFLORES"
    SAN_ISIDRO = "SAN_ISIDRO"
    JESUS_MARIA = "JESUS_MARIA"
    LINCE = "LINCE"
    MAGDALENA = "MAGDALENA"
    LIMA_CERCADO = "LIMA_CERCADO"


class DemandInput(Input):
    starts_at: AwareDatetime
    zones: list[Zone] = Field(min_length=1, max_length=8)
    hours: int = Field(default=3, ge=1, le=6)
    limit: int = Field(default=3, ge=1, le=10)


class DurationInput(Input):
    route_km: float = Field(gt=0, le=40)
    routing_minutes: float = Field(gt=0, le=180)
    hour: int = Field(ge=0, le=23)
    weekday: int = Field(ge=0, le=6)
    rain_mm_h: float = Field(ge=0, le=20)
    vehicle: Literal["MOTORCYCLE", "BICYCLE"]


class PayInput(Input):
    delivery_route_meters: int = Field(gt=0, le=40000, strict=True)
    approach_route_meters: int = Field(ge=0, le=40000, strict=True)
    route_source: Literal["SIMULATED", "ROUTING_SERVICE"]
    customer_tip_cents: int = Field(ge=0, le=100000, strict=True)
    duration: DurationInput | None = None
    pending_orders: int | None = Field(default=None, ge=0, le=100000)
    available_riders: int | None = Field(default=None, ge=0, le=100000)
    rider_rating: float | None = Field(default=None, ge=0, le=5)
    rating_count: int | None = Field(default=None, ge=0, le=100000)

    @model_validator(mode="after")
    def same_route(self):
        if self.duration and abs(self.duration.route_km * 1000 - self.delivery_route_meters - self.approach_route_meters) > 1:
            raise ValueError("La duración debe corresponder a la suma de ambos trayectos")
        return self


class OrderContext(Input):
    status: Literal["ACCEPTED", "AT_MERCHANT", "ON_THE_WAY", "DELIVERED", "CANCELLED", "COMPLETED_UNSUCCESSFUL"]
    incident_category: Literal["LOCAL_CLOSED", "ORDER_UNAVAILABLE", "VEHICLE_PROBLEM", "CUSTOMER_UNREACHABLE", "ADDRESS_PROBLEM", "OTHER"] | None = None


class AssistantInput(Input):
    question: str = Field(min_length=3, max_length=1000)
    order: OrderContext | None = None

    @model_validator(mode="after")
    def nonblank(self):
        if not self.question.strip():
            raise ValueError("Escribe una pregunta")
        return self
