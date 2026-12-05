from __future__ import annotations

import logging
import socket
import struct
import tempfile
from pathlib import Path

from fastapi import status

from app.core.config import get_settings
from app.core.exceptions import AppException

logger = logging.getLogger("pdfviet.security.antivirus")


class AntivirusService:
    """Quét mã độc qua ClamAV daemon (giao thức zINSTREAM) theo nguyên tắc fail-closed."""

    def __init__(self) -> None:
        self.settings = get_settings()

    def ping(self) -> tuple[bool, str]:
        if not self.settings.clamav_enabled:
            return True, "ClamAV đang tắt (CLAMAV_ENABLED=false)"
        try:
            with socket.create_connection(
                (self.settings.clamav_host, self.settings.clamav_port),
                timeout=3,
            ) as sock:
                sock.sendall(b"zPING\x00")
                resp = sock.recv(64).decode("utf-8", errors="ignore").strip("\x00\n\r ")
                if resp == "PONG":
                    return True, "ClamAV hoạt động bình thường"
                return False, f"ClamAV phản hồi bất thường: {resp}"
        except Exception as exc:
            return False, f"Không thể kết nối ClamAV: {type(exc).__name__}"

    def _scan_stream_clamd(self, data: bytes) -> str:
        with socket.create_connection(
            (self.settings.clamav_host, self.settings.clamav_port),
            timeout=self.settings.clamav_timeout_seconds,
        ) as sock:
            sock.settimeout(self.settings.clamav_timeout_seconds)
            sock.sendall(b"zINSTREAM\x00")
            chunk_size = 65536
            for offset in range(0, len(data), chunk_size):
                chunk = data[offset : offset + chunk_size]
                sock.sendall(struct.pack("!I", len(chunk)) + chunk)
            sock.sendall(struct.pack("!I", 0))
            response_parts: list[bytes] = []
            while True:
                part = sock.recv(4096)
                if not part:
                    break
                response_parts.append(part)
                if b"\x00" in part:
                    break
            return b"".join(response_parts).decode("utf-8", errors="replace").strip("\x00\n\r ")

    def scan_bytes(self, raw_bytes: bytes, filename: str) -> None:
        """Cách ly tạm và quét virus. Fail-closed khi CLAMAV_ENABLED=true."""
        if not self.settings.clamav_enabled:
            return

        # Ghi vào vùng quarantine tạm thời tách biệt khỏi thư mục ứng dụng
        with tempfile.NamedTemporaryFile(prefix="quarantine_", delete=False) as qfile:
            qfile.write(raw_bytes)
            qpath = Path(qfile.name)

        try:
            scan_data = qpath.read_bytes()
            result = self._scan_stream_clamd(scan_data)
        except AppException:
            raise
        except Exception as exc:
            logger.error("ClamAV fail-closed error for %s: %s", filename, type(exc).__name__)
            raise AppException(
                message=(
                    "Dịch vụ quét mã độc (Antivirus) tạm thời không phản hồi. "
                    "Hệ thống từ chối xử lý tệp để đảm bảo an toàn."
                ),
                code="ANTIVIRUS_UNAVAILABLE",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from exc
        finally:
            qpath.unlink(missing_ok=True)

        if result.endswith("OK"):
            return

        if "FOUND" in result:
            logger.warning("Malware detected in file %s: %s", filename, result)
            raise AppException(
                message=f"Tệp '{filename}' bị phát hiện chứa mã độc hoặc chữ ký nguy hiểm và đã bị cách ly.",
                code="MALWARE_DETECTED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        logger.error("Unexpected ClamAV response for %s: %s", filename, result)
        raise AppException(
            message="Không thể xác nhận tệp an toàn từ hệ thống Antivirus.",
            code="ANTIVIRUS_SCAN_FAILED",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
