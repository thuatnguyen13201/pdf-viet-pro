from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class EmailService:
    """Gửi email hệ thống (Xác minh tài khoản, Đặt lại mật khẩu) qua SMTP."""

    def __init__(self) -> None:
        self.settings = get_settings()

    @property
    def is_smtp_configured(self) -> bool:
        return bool(self.settings.smtp_host.strip())

    def send_email(self, to_email: str, subject: str, body_text: str) -> bool:
        if not self.is_smtp_configured:
            # Không ném lỗi ở môi trường local chưa cấu hình SMTP; ghi log vận hành an toàn (không ghi token thô ở production)
            logger.info("SMTP chưa cấu hình; bỏ qua gửi mail '%s' tới %s", subject, to_email)
            return False

        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = self.settings.smtp_from_email
        msg["To"] = to_email
        msg.set_content(body_text)

        try:
            with smtplib.SMTP(self.settings.smtp_host, self.settings.smtp_port, timeout=15) as smtp:
                if self.settings.smtp_use_tls:
                    smtp.starttls()
                if self.settings.smtp_username and self.settings.smtp_password:
                    smtp.login(self.settings.smtp_username, self.settings.smtp_password)
                smtp.send_message(msg)
            return True
        except Exception as exc:
            logger.warning("Gửi email thất bại tới %s: %s", to_email, exc)
            return False

    def send_password_reset_email(self, to_email: str, reset_url: str) -> bool:
        subject = "[PDF VIỆT PRO] Hướng dẫn đặt lại mật khẩu"
        body = (
            "Xin chào,\n\n"
            "Bạn hoặc ai đó vừa yêu cầu đặt lại mật khẩu tài khoản PDF VIỆT PRO.\n"
            f"Vui lòng mở liên kết sau (có hiệu lực trong {self.settings.password_reset_token_expire_minutes} phút):\n"
            f"{reset_url}\n\n"
            "Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.\n"
        )
        return self.send_email(to_email, subject, body)

    def send_verification_email(self, to_email: str, verify_url: str) -> bool:
        subject = "[PDF VIỆT PRO] Xác minh địa chỉ email tài khoản"
        body = (
            "Chào mừng bạn đến với PDF VIỆT PRO!\n\n"
            "Vui lòng nhấn vào liên kết dưới đây để xác minh email của bạn:\n"
            f"{verify_url}\n\n"
            f"Liên kết có hiệu lực trong {self.settings.email_verification_token_expire_hours} giờ.\n"
        )
        return self.send_email(to_email, subject, body)
