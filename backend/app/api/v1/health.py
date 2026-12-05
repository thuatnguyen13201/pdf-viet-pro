from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.health import HealthResponse
from app.services.health_service import HealthService

router = APIRouter(prefix="/health", tags=["Health Check"])


@router.get("", response_model=HealthResponse, summary="Kiểm tra sức khỏe hệ thống")
def health_check(response: Response, db: Session = Depends(get_db)) -> HealthResponse:
    result = HealthService(db).check()
    if result.status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return result
