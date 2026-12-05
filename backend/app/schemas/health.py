from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class ComponentStatus(BaseModel):
    status: Literal["ok", "error", "not_configured"]
    detail: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    environment: str
    timestamp_utc: datetime
    components: dict[str, ComponentStatus]
