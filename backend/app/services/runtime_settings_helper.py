from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.billing_admin import SystemSetting

SYSTEM_SETTINGS_KEY = "platform_runtime_settings"


def get_runtime_config_dict(db: Session) -> dict:
    row = db.scalar(select(SystemSetting).where(SystemSetting.key == SYSTEM_SETTINGS_KEY))
    if row and isinstance(row.value_json, dict):
        return dict(row.value_json)
    return {}


def get_effective_max_upload_mb(db: Session) -> int:
    settings = get_settings()
    stored = get_runtime_config_dict(db)
    raw = stored.get("max_upload_size_mb", settings.max_upload_size_mb)
    try:
        return max(1, min(500, int(raw)))
    except (TypeError, ValueError):
        return settings.max_upload_size_mb


def get_effective_batch_max_files(db: Session) -> int:
    settings = get_settings()
    stored = get_runtime_config_dict(db)
    raw = stored.get("batch_max_files", settings.batch_max_files)
    try:
        return max(1, min(100, int(raw)))
    except (TypeError, ValueError):
        return settings.batch_max_files
