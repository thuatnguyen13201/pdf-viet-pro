# Kiến trúc tổng thể PDF VIỆT PRO

## 1. Phân tích yêu cầu cốt lõi
- **Sản phẩm**: Nền tảng SaaS xử lý PDF & tài liệu văn phòng tiếng Việt toàn diện (48 công cụ chia 7 nhóm).
- **Đối tượng dùng**:
  - **Khách (Guest)**: Không cần đăng nhập, có `guest_session` định danh bằng HttpOnly cookie + token riêng, giới hạn số lượt và tự động xóa file theo TTL.
  - **Thành viên (Member)**: Đăng ký/đăng nhập (Argon2id), lưu lịch sử xử lý, lưu hội thoại AI PDF, theo dõi hạn mức.
  - **Quản trị (Admin)**: Dashboard giám sát Worker, Redis, DB, Storage, người dùng, công cụ và audit log.
- **Nguyên tắc kỹ thuật**:
  - Không xử lý tác vụ nặng trong HTTP request thread -> đẩy qua Celery + Redis.
  - Không lưu file trên local disk của web server làm nguồn chính -> dùng Object Storage (MinIO/S3) với URL tải xuống có chữ ký ngắn hạn.
  - Tất cả file tải lên được coi là dữ liệu không tin cậy: kiểm tra MIME, magic bytes, giới hạn kích thước, chống path traversal và ZIP bomb.
  - Không giả lập nút bấm hoặc dữ liệu mẫu giả trong production: các công cụ chưa hoàn thiện ở giai đoạn sau được đánh dấu rõ trạng thái lộ trình ở Backend lẫn UI.

## 2. Sơ đồ thành phần
- **Frontend (`frontend/`)**: Next.js App Router + TypeScript + Tailwind CSS + Be Vietnam Pro. Giao tiếp với Backend qua `/api/v1/*` kèm `credentials: "include"`.
- **Backend (`backend/`)**: FastAPI phân tầng rõ:
  - `api/v1/` (HTTP routing + validation)
  - `schemas/` (Pydantic v2 I/O contracts)
  - `services/` (Business logic: Auth, Health, AI PDF)
  - `repositories/` (SQLAlchemy data access)
  - `models/` (ORM + pgvector)
  - `engines/` (PyMuPDF, pypdf, qpdf, LibreOffice, Tesseract ở các giai đoạn 3–5)
  - `workers/` (Celery background tasks)
- **Data Layer**:
  - PostgreSQL 16 + `pgvector`: Lưu người dùng, lịch sử, job, cấu hình, vector chunk RAG.
  - Redis 7: Rate limiting, session cache, Celery broker/backend.
  - MinIO: Lưu trữ file gốc và file kết quả tách biệt, tự động hết hạn theo TTL.
