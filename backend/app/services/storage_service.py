from __future__ import annotations

import hashlib
import hmac
import time
from typing import Protocol

import boto3
from botocore.client import Config as BotoConfig
from botocore.exceptions import ClientError

from app.core.config import get_settings


class ObjectStorageBackend(Protocol):
    """Giao diện trừu tượng cho Object Storage (MinIO/S3 hoặc bộ nhớ khi kiểm thử)."""

    def put_object(self, bucket: str, key: str, data: bytes, content_type: str) -> None: ...

    def get_object(self, bucket: str, key: str) -> bytes: ...

    def delete_object(self, bucket: str, key: str) -> None: ...

    def object_exists(self, bucket: str, key: str) -> bool: ...

    def get_bucket_stats(self, bucket: str) -> dict[str, int]: ...


class S3StorageBackend:
    """Triển khai Object Storage tương thích MinIO / Amazon S3 bằng boto3."""

    def __init__(self) -> None:
        settings = get_settings()
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            config=BotoConfig(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
        self._ensured_buckets: set[str] = set()

    def _ensure_bucket(self, bucket: str) -> None:
        if bucket in self._ensured_buckets:
            return
        try:
            self._client.head_bucket(Bucket=bucket)
        except ClientError:
            self._client.create_bucket(Bucket=bucket)
        self._ensured_buckets.add(bucket)

    def put_object(self, bucket: str, key: str, data: bytes, content_type: str) -> None:
        self._ensure_bucket(bucket)
        self._client.put_object(
            Bucket=bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )

    def get_object(self, bucket: str, key: str) -> bytes:
        response = self._client.get_object(Bucket=bucket, Key=key)
        return response["Body"].read()

    def delete_object(self, bucket: str, key: str) -> None:
        try:
            self._client.delete_object(Bucket=bucket, Key=key)
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            if code in {"NoSuchKey", "NoSuchBucket", "404"}:
                return
            raise

    def object_exists(self, bucket: str, key: str) -> bool:
        try:
            self._client.head_object(Bucket=bucket, Key=key)
            return True
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", ""))
            status_code = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if code in {"404", "NoSuchKey", "NotFound"} or status_code == 404:
                return False
            raise

    def get_bucket_stats(self, bucket: str) -> dict[str, int]:
        try:
            self._ensure_bucket(bucket)
            paginator = self._client.get_paginator("list_objects_v2")
            count = 0
            total_bytes = 0
            for page in paginator.paginate(Bucket=bucket):
                for item in page.get("Contents", []):
                    count += 1
                    total_bytes += int(item.get("Size", 0))
            return {"object_count": count, "total_bytes": total_bytes}
        except Exception:
            return {"object_count": 0, "total_bytes": 0}


class InMemoryStorageBackend:
    """Storage trong RAM phục vụ unit/integration test không cần MinIO."""

    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}

    def put_object(self, bucket: str, key: str, data: bytes, content_type: str) -> None:
        self.objects[(bucket, key)] = data

    def get_object(self, bucket: str, key: str) -> bytes:
        return self.objects[(bucket, key)]

    def delete_object(self, bucket: str, key: str) -> None:
        self.objects.pop((bucket, key), None)

    def object_exists(self, bucket: str, key: str) -> bool:
        return (bucket, key) in self.objects

    def get_bucket_stats(self, bucket: str) -> dict[str, int]:
        items = [data for (b, _), data in self.objects.items() if b == bucket]
        return {"object_count": len(items), "total_bytes": sum(len(d) for d in items)}


def create_download_token(file_id: str, expires_in_seconds: int = 900) -> str:
    """Tạo chữ ký HMAC có thời hạn ngắn cho URL tải tệp."""
    settings = get_settings()
    exp = int(time.time()) + expires_in_seconds
    payload = f"{file_id}:{exp}"
    sig = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{exp}.{sig}"


def verify_download_token(file_id: str, token: str) -> bool:
    """Xác thực chữ ký và thời hạn của token tải xuống."""
    settings = get_settings()
    try:
        exp_str, provided_sig = token.split(".", 1)
        exp = int(exp_str)
    except (ValueError, AttributeError):
        return False

    if exp < int(time.time()):
        return False

    payload = f"{file_id}:{exp}"
    expected_sig = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected_sig, provided_sig)


_storage_backend: ObjectStorageBackend | None = None


def get_storage_backend() -> ObjectStorageBackend:
    global _storage_backend
    if _storage_backend is None:
        _storage_backend = S3StorageBackend()
    return _storage_backend
