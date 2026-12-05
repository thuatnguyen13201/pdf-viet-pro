from __future__ import annotations

import io
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import reset_memory_rate_limits
from app.main import app
from app.models import Base


@pytest.fixture(autouse=True)
def reset_security_test_state() -> Generator[None, None, None]:
    """Đảm bảo môi trường unit test sạch sẽ cho Rate Limit, ClamAV và Cookie."""
    settings = get_settings()
    orig_clamav = settings.clamav_enabled
    orig_secure = settings.cookie_secure
    orig_env = settings.app_env
    orig_rate_limit = settings.rate_limit_enabled
    settings.clamav_enabled = False
    settings.cookie_secure = False
    settings.app_env = "test"
    settings.rate_limit_enabled = False
    reset_memory_rate_limits()
    try:
        yield
    finally:
        reset_memory_rate_limits()
        settings.clamav_enabled = orig_clamav
        settings.cookie_secure = orig_secure
        settings.app_env = orig_env
        settings.rate_limit_enabled = orig_rate_limit


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


class _AutoCsrfTestClient(TestClient):
    """TestClient tự đính kèm X-CSRF-Token từ cookie như frontend trình duyệt."""

    def request(self, method: str, url: str, **kwargs):
        if method.upper() not in {"GET", "HEAD", "OPTIONS"}:
            headers = dict(kwargs.pop("headers", {}) or {})
            has_csrf = any(k.lower() == "x-csrf-token" for k in headers)
            csrf_cookie = self.cookies.get(get_settings().csrf_cookie_name)
            if not has_csrf and csrf_cookie:
                headers[get_settings().csrf_header_name] = csrf_cookie
            kwargs["headers"] = headers
        return super().request(method, url, **kwargs)


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with _AutoCsrfTestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def raw_client(db_session: Session) -> Generator[TestClient, None, None]:
    """TestClient thuần không tự chèn X-CSRF-Token dùng để kiểm thử bảo mật CSRF."""
    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def build_minimal_pdf_bytes() -> bytes:
    """Tạo file PDF hợp lệ bằng pypdf để kiểm thử thực tế."""
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()
