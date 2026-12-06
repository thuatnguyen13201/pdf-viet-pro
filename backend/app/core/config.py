from __future__ import annotations

import ipaddress
from functools import lru_cache
from pathlib import Path
from typing import List
from urllib.parse import urlparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"

_INSECURE_DEFAULTS = {
    "change-this-to-a-long-random-hex-secret-in-production",
    "dev-insecure-secret-change-before-production-32bytes",
    "change_me_postgres_password",
    "change_me_minio_secret",
    "minioadmin",
    "secret",
    "password",
    "123456",
}


class Settings(BaseSettings):
    """Cấu hình hệ thống PDF VIỆT PRO lấy từ biến môi trường."""

    model_config = SettingsConfigDict(
        env_file=(".env", str(_ROOT_ENV)),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "PDF VIỆT PRO"
    app_env: str = "development"
    app_debug: bool = False
    api_v1_prefix: str = "/api/v1"

    frontend_url: str = "https://localhost"
    backend_url: str = "https://localhost"
    backend_cors_origins: str = (
        "https://localhost,https://127.0.0.1,http://localhost:3000,https://localhost:3000,http://localhost"
    )

    jwt_secret_key: str = "dev-insecure-secret-change-before-production-32bytes"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    remember_me_expire_days: int = 30
    guest_session_expire_hours: int = 24
    cookie_secure: bool = False

    # Google OAuth 2.0 / OpenID Connect (chỉ Backend nắm giữ Client Secret)
    google_client_id: str = Field(default="")
    google_client_secret: str = Field(default="")
    google_redirect_uri: str = Field(default="")

    database_url: str = (
        "postgresql+psycopg://pdfviet:change_me_postgres_password@localhost:5432/pdfviet_pro"
    )
    postgres_password: str = "change_me_postgres_password"
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    s3_endpoint_url: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "change_me_minio_secret"
    s3_bucket_name: str = "pdfviet-files"
    s3_region: str = "ap-southeast-1"
    storage_backend: str = "s3"  # s3 | local
    local_storage_dir: str = "/tmp/pdfviet-storage"
    max_upload_size_mb: int = 50

    # Google Gemini API (Lưu trữ an toàn tại Backend, không bao giờ lộ ra Frontend)
    gemini_api_key: str = Field(default="")
    gemini_model_chat: str = "gemini-3.5-flash-lite"
    gemini_model_embedding: str = "gemini-embedding-2"
    gemini_model_decision: str = "gemini-decision-1"
    gemini_max_inline_pdf_mb: int = 15

    # Bảo mật P0: Rate limiting, CSRF, ClamAV, Trusted proxies
    rate_limit_enabled: bool = True
    rate_limit_requests_per_minute: int = 60
    trusted_proxies: str = "127.0.0.1/32,::1/128,172.16.0.0/12,10.0.0.0/8,192.168.0.0/16"

    csrf_enabled: bool = True
    csrf_cookie_name: str = "pdfviet_csrf_token"
    csrf_header_name: str = "X-CSRF-Token"

    clamav_enabled: bool = False
    allow_production_without_clamav: bool = False
    clamav_host: str = "clamav"
    clamav_port: int = 3310
    clamav_timeout_seconds: int = 15

    # Giới hạn mặc định
    guest_daily_limit: int = 5
    member_daily_limit: int = 50
    guest_file_ttl_hours: int = 24
    member_file_ttl_hours: int = 72
    ttl_cleanup_interval_seconds: int = 300

    # Batch Processing (Celery + Redis)
    batch_max_files: int = 20
    batch_task_concurrency: int = 4
    batch_task_max_retries: int = 2
    batch_task_timeout_seconds: int = 300

    # SMTP & Tài khoản (Quên mật khẩu / Xác minh email)
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "no-reply@pdfviet.local"
    smtp_use_tls: bool = True
    password_reset_token_expire_minutes: int = 30
    email_verification_token_expire_hours: int = 24

    # Bật/tắt chế độ bảo trì hệ thống (có thể override trong system_settings)
    maintenance_mode: bool = False

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.backend_cors_origins.split(",") if origin.strip()]

    @property
    def trusted_proxy_networks(self) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
        nets: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
        for raw in self.trusted_proxies.split(","):
            token = raw.strip()
            if not token:
                continue
            try:
                nets.append(ipaddress.ip_network(token, strict=False))
            except ValueError:
                continue
        return nets

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def gemini_max_inline_bytes(self) -> int:
        return self.gemini_max_inline_pdf_mb * 1024 * 1024

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_database_url(cls, v: object) -> str:
        raw = str(v or "").strip()
        if raw.startswith("postgres://"):
            return "postgresql+psycopg://" + raw[len("postgres://") :]
        if raw.startswith("postgresql://"):
            return "postgresql+psycopg://" + raw[len("postgresql://") :]
        return raw

    @field_validator("frontend_url", "backend_url", "google_redirect_uri", mode="before")
    @classmethod
    def _strip_trailing_slash(cls, v: object) -> str:
        raw = str(v or "").strip()
        if not raw:
            return ""
        return raw.rstrip("/")

    @property
    def effective_google_redirect_uri(self) -> str:
        explicit = self.google_redirect_uri.strip().rstrip("/")
        if explicit:
            return explicit
        return f"{self.frontend_url.rstrip('/')}/auth/google/callback"

    def validate_production_secrets(self) -> None:
        """Từ chối khởi động ở môi trường production nếu phát hiện secret mặc định hoặc cấu hình không an toàn."""
        if self.app_env.strip().lower() != "production":
            return

        problems: list[str] = []
        if len(self.jwt_secret_key.strip()) < 32 or self.jwt_secret_key.strip() in _INSECURE_DEFAULTS:
            problems.append("JWT_SECRET_KEY quá ngắn hoặc đang dùng giá trị mặc định.")
        uses_managed_db_url = "localhost" not in self.database_url and "change_me_postgres_password" not in self.database_url
        if not uses_managed_db_url and (
            self.postgres_password.strip() in _INSECURE_DEFAULTS or len(self.postgres_password.strip()) < 12
        ):
            problems.append("POSTGRES_PASSWORD yếu hoặc đang dùng giá trị mặc định.")
        if self.storage_backend.strip().lower() == "s3" and (
            self.s3_secret_key.strip() in _INSECURE_DEFAULTS or len(self.s3_secret_key.strip()) < 12
        ):
            problems.append("S3_SECRET_KEY yếu hoặc đang dùng giá trị mặc định.")
        if not self.cookie_secure:
            problems.append("COOKIE_SECURE phải đặt true ở môi trường production (HTTPS).")
        if not self.csrf_enabled:
            problems.append("CSRF_ENABLED phải đặt true ở môi trường production.")
        if not self.clamav_enabled and not self.allow_production_without_clamav:
            problems.append("CLAMAV_ENABLED phải đặt true ở môi trường production.")

        fe_host = (urlparse(self.frontend_url).hostname or "").lower()
        redir_parsed = urlparse(self.effective_google_redirect_uri)
        if fe_host and fe_host not in {"localhost", "127.0.0.1"}:
            if redir_parsed.hostname in {"localhost", "127.0.0.1"}:
                problems.append(
                    "GOOGLE_REDIRECT_URI không được dùng localhost/127.0.0.1 khi triển khai domain production."
                )
            if redir_parsed.scheme != "https":
                problems.append("GOOGLE_REDIRECT_URI bắt buộc dùng HTTPS ở domain production.")

        if problems:
            raise RuntimeError(
                "Cấu hình bảo mật production không đạt yêu cầu: " + " | ".join(problems)
            )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
