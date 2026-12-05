from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


def _build_engine():
    settings = get_settings()
    connect_args: dict = {}
    if settings.database_url.startswith("sqlite"):
        connect_args = {"check_same_thread": False}
    elif settings.database_url.startswith("postgresql"):
        connect_args = {"connect_timeout": 3}
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        connect_args=connect_args,
    )


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, class_=Session)


def get_db() -> Generator[Session, None, None]:
    """Dependency cung cấp SQLAlchemy Session cho mỗi HTTP request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health(db: Session) -> tuple[bool, str]:
    """Kiểm tra kết nối PostgreSQL/DB thực tế bằng truy vấn SELECT 1."""
    try:
        db.execute(text("SELECT 1"))
        return True, "Kết nối cơ sở dữ liệu bình thường"
    except Exception as exc:  # pragma: no cover - lỗi kết nối hạ tầng
        return False, f"Không thể kết nối cơ sở dữ liệu: {type(exc).__name__}"
