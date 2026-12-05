# PDF VIỆT PRO

Nền tảng xử lý PDF và tài liệu văn phòng trực tuyến bằng tiếng Việt (SaaS Full-stack), tích hợp xử lý PDF thực tế, OCR tiếng Việt, xử lý hàng loạt và trợ lý **AI PDF (Gemini API)**.

---

## Kiến trúc tổng thể

```
[Browser / Next.js 15 App Router]
          │  HTTPS / REST (/api/v1/*)
          ▼
    [Nginx Reverse Proxy]
          │
          ▼
[FastAPI Backend (Python)] ──► [PostgreSQL + pgvector] (Metadata, Auth, History, RAG vectors)
          │                 ──► [Redis] (Cache, Rate Limit, Celery Broker)
          │                 ──► [MinIO / S3] (Object Storage cho file gốc & kết quả)
          │                 ──► [Google Gemini API] (gemini-4-hydrogen, gemini-embedding-2)
          ▼
   [Celery Workers] (PDF Engine, LibreOffice, Tesseract OCR, Batch Jobs)
```

---

## Cấu trúc thư mục

- `frontend/` — Next.js App Router, TypeScript, Tailwind CSS, Font Be Vietnam Pro, màu chủ đạo `#1769D2`.
- `backend/` — FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, Argon2id Auth, Guest Session, Gemini AI PDF service.
- `docker/` — Dockerfile cho Frontend, Backend, Worker; cấu hình Nginx và init PostgreSQL (`pgvector`).
- `scripts/` — Script sao lưu dữ liệu (`backup.sh`) và kiểm tra môi trường (`dev-check.ps1`).
- `docs/` — Tài liệu kiến trúc ([ARCHITECTURE.md](docs/ARCHITECTURE.md)), thiết kế CSDL ([DATABASE.md](docs/DATABASE.md)), và tích hợp Gemini API ([GEMINI_AI_FEATURES.md](docs/GEMINI_AI_FEATURES.md)).
- `tests/` — Hướng dẫn bộ kiểm thử tích hợp & E2E.

---

## Trạng thái triển khai (Giai đoạn 1 + Tính năng Gemini API)

### Đã hoàn thành
1. **Kiến trúc & Docker Compose**: PostgreSQL (`pgvector`), Redis, MinIO, Nginx, Backend, Celery Worker, Frontend.
2. **Thiết kế Database (18+ bảng)**: Đầy đủ bảng `users`, `roles`, `user_roles`, `guest_sessions`, `files`, `processing_jobs`, `processing_results`, `tool_categories`, `tools`, `user_history`, `ai_conversations`, `ai_messages`, `document_chunks`, `plans`, `subscriptions`, `payments`, `system_settings`, `audit_logs`, `api_usage` cùng Alembic migration.
3. **Backend FastAPI**:
   - `GET /api/v1/health` kiểm tra thực tế kết nối PostgreSQL, Redis và trạng thái cấu hình Gemini API.
   - Hệ thống xác thực (`register`, `login`, `logout`, `me`) dùng Argon2id + JWT HttpOnly Cookie.
   - Hệ thống phiên khách (`POST /api/v1/auth/guest`) lưu DB với hạn mức theo ngày.
   - Danh mục 48 công cụ (`GET /api/v1/tools`) phân biệt rõ công cụ đang khả dụng và công cụ ở các giai đoạn tiếp theo (không tạo nút giả).
   - **Module AI PDF tích hợp Gemini API (`google-genai`)**: Tóm tắt, Hỏi đáp dẫn nguồn trang, Dịch Anh–Việt / Việt–Anh qua `gemini-4-hydrogen` (`client.interactions.create`), Structured JSON output, chống prompt injection, yêu cầu xác nhận đồng ý của người dùng (`user_consent=true`), và tạo embedding qua `gemini-embedding-2`.
4. **Frontend Next.js**:
   - Trang chủ PDF Việt Pro hoàn chỉnh (Header, Hero + Drag & Drop upload có kiểm tra định dạng/dung lượng, 10 công cụ phổ biến, 7 nhóm danh mục 48 công cụ, Footer).
   - Trang Đăng nhập, Đăng ký, Tất cả công cụ, và Trợ lý AI PDF (tích hợp đồng ý xử lý AI, chọn chế độ Tóm tắt / Hỏi đáp / Dịch thuật, hiển thị trích dẫn trang).

---

## Cách chạy dự án

### 1. Chạy bằng Docker Compose (Khuyên dùng cho Full-stack)
```bash
cp .env.example .env
# Điền GEMINI_API_KEY và đổi các secret trong .env
docker compose up --build -d
```
- Frontend: `http://localhost:3000` (hoặc qua Nginx `http://localhost`)
- Backend Swagger UI: `http://localhost:8000/api/v1/docs`
- MinIO Console: `http://localhost:9001`

### 2. Chạy Backend & Test cục bộ (Python)
```powershell
cd d:\Webapp\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest
uvicorn app.main:app --reload --port 8000
```
