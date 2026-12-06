from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import check_database_health
from app.core.redis_client import get_redis_manager
from app.core.security import utc_now
from app.schemas.health import ComponentStatus, HealthResponse
from app.services.antivirus_service import AntivirusService


class HealthService:
    """Kiểm tra trạng thái thực tế của PostgreSQL, Redis, Antivirus và cấu hình Gemini API."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.settings = get_settings()

    def check(self) -> HealthResponse:
        db_ok, db_detail = check_database_health(self.db)
        redis_configured = bool(
            self.settings.redis_url.strip() and self.settings.redis_url.strip().lower() != "memory"
        )
        if redis_configured:
            redis_ok, redis_detail = get_redis_manager().ping()
        else:
            redis_ok, redis_detail = True, "Đang dùng bộ nhớ cục bộ (không gắn Redis)."
        av_ok, av_detail = AntivirusService().ping()

        gemini_configured = bool(self.settings.gemini_api_key.strip())
        gemini_status = ComponentStatus(
            status="ok" if gemini_configured else "not_configured",
            detail=(
                f"Đã cấu hình model {self.settings.gemini_model_chat}"
                if gemini_configured
                else "Chưa cấu hình GEMINI_API_KEY trong biến môi trường"
            ),
        )
        av_status = ComponentStatus(
            status=("ok" if av_ok else "error") if self.settings.clamav_enabled else "not_configured",
            detail=av_detail,
        )
        redis_status = ComponentStatus(
            status=("ok" if redis_ok else "error") if redis_configured else "not_configured",
            detail=redis_detail,
        )

        overall_ok = db_ok and redis_ok and (av_ok if self.settings.clamav_enabled else True)
        return HealthResponse(
            status="ok" if overall_ok else "degraded",
            service=self.settings.app_name,
            environment=self.settings.app_env,
            timestamp_utc=utc_now(),
            components={
                "database": ComponentStatus(status="ok" if db_ok else "error", detail=db_detail),
                "redis": redis_status,
                "antivirus": av_status,
                "gemini_ai": gemini_status,
            },
        )
