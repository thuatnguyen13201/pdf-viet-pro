# BÁO CÁO MỨC ĐỘ SẴN SÀNG TRIỂN KHAI PRODUCTION — PDF VIỆT PRO

**Ngày nghiệm thu:** 2026-12-05 (UTC+7)  
**Phạm vi kiểm thử:** Toàn bộ kiến trúc Backend (FastAPI + Celery + PostgreSQL + Redis + MinIO + ClamAV), Frontend (Next.js App Router), Nginx HTTPS Reverse Proxy và 48 công cụ xử lý PDF/OCR/AI.

---

## I. BẢNG TỔNG HỢP TRẠNG THÁI CHỨC NĂNG

| Nhóm chức năng | Trạng thái | Ghi chú chi tiết & bằng chứng kiểm chứng |
|---|---|---|
| 48 công cụ PDF (`38` cũ + `10` công cụ giai đoạn 4) | **Đạt** | `48/48` công cụ ở trạng thái `active` trên `/api/v1/tools` và xử lý thực tế ở Backend (`PdfEngine`, `OcrEngine`, `ConversionEngine`, `AIPdfService`). |
| 10 công cụ chuyển đổi mới (`word-to-pdf`, `excel-to-pdf`, `powerpoint-to-pdf`, `pdf-to-word`, `pdf-to-excel`, `pdf-to-powerpoint`, `html-to-pdf`, `pdf-to-pdfa`, `pdf-to-epub`, `epub-to-pdf`) | **Đạt (có lưu ý)** | LibreOffice headless, `pdf2docx` + fallback OCR, PyMuPDF `find_tables` + OCR + `openpyxl`, `python-pptx` (2 chế độ `image`/`text`), Playwright Chromium (chặn SSRF IP nội bộ/`file://`), Ghostscript PDF/A-2b, EbookLib. **Lưu ý:** chưa cài CLI `verapdf` trong Docker image nên `pdf-to-pdfa` ghi rõ `verapdf_checked: false` thay vì xác nhận giả. |
| Batch Processing (`/api/v1/batch/*` & `/xu-ly-hang-loat`) | **Đạt** | Triển khai đủ 10 API REST + Celery task độc lập (`batch.process_item`, `--concurrency=4`, `soft_time_limit=300s`), idempotency key chống gửi lặp, cách ly chủ sở hữu, tiến độ tính từ DB thực tế, xuất gói ZIP. Kiểm chứng trực tiếp qua HTTPS + `pdfviet-worker` (`2` thành công, `1` file lỗi không dừng batch, tải ZIP đọc được bằng `pymupdf`). |
| Admin Dashboard & Admin API (`/api/v1/admin/*` & 8 trang `/admin*`) | **Đạt** | Triển khai 14 endpoint Admin (12 route đặc tả + `cancel`/`retry` job + `storage/cleanup`), RBAC `require_admin`, chặn Admin tự khóa hoặc hạ quyền Admin cuối cùng, che `GEMINI_API_KEY`, đo `psutil` + Celery inspect + DB + Redis + MinIO + ClamAV thực tế. |
| Bảo mật (P0) | **Đạt** | Đã xoay secret trong `.env`, bật `COOKIE_SECURE=true`, `validate_production_secrets()` từ chối secret yếu khi `APP_ENV=production`, HTTPS TLS 1.2/1.3 + HTTP→HTTPS 301 + HSTS/CSP trên Nginx, CSRF Double-Submit + Origin/Referer check, Rate Limit Redis chống giả mạo `X-Forwarded-For`, JWT `token_version` thu hồi tức thì, `clamav/clamav:stable` fail-closed phát hiện EICAR (`400 MALWARE_DETECTED`). **Lưu ý môi trường local:** chứng chỉ HTTPS hiện tại là chứng chỉ tự ký SAN `localhost`/`127.0.0.1` tại `docker/nginx/certs/`; cần thay chứng chỉ CA thật (Let's Encrypt / SSL doanh nghiệp) khi gắn domain public. |
| Dọn dẹp TTL tự động (`TTLCleanupService` + `celery-beat`) | **Đạt** | `pdfviet-celery-beat` chạy `system.ttl_cleanup` định kỳ mỗi 300 giây: xóa object trên MinIO, kiểm chứng `not object_exists`, xóa `DocumentChunk`, đánh dấu `deleted_at` + ghi `AuditLog`, bỏ qua tệp đang được job chạy sử dụng, đặt `delete_failed` và tự retry khi MinIO lỗi. |
| Tài khoản & Lịch sử (`/ho-so`, `/quen-mat-khau`, `/xac-minh-email`, `/lich-su`) | **Đạt (cần cấu hình SMTP)** | Đủ API + giao diện Quên mật khẩu (token SHA-256 dùng 1 lần, tăng `token_version`), Xác minh email, Đổi mật khẩu, Cập nhật hồ sơ, Trang Lịch sử. **Lưu ý:** khi `SMTP_HOST` để trống ở `.env`, hệ thống ghi log an toàn thay vì gửi thư thật; cần điền SMTP thật trước khi chạy public. |
| Cơ sở dữ liệu & Alembic Migrations | **Đạt** | Đã nâng cấp lên revision `20261205_0003 (head)` an toàn (bảo toàn dữ liệu cũ), bổ sung `users.token_version`, `users.verified_at`, `files.deletion_status/attempts/last_delete_error`, `processing_jobs.celery_task_id`, bảng `batches`, `user_tokens`. |

---

## II. KẾT QUẢ KIỂM THỬ ĐÃ CHẠY SAU CHỈNH SỬA CUỐI

1. **Pytest bên trong container `pdfviet-backend` (Linux Production Image):**
   - Lệnh: `docker exec pdfviet-backend pytest -v`
   - Kết quả: **`31 passed, 0 failed, 0 skipped`** trong `27.36s`.
   - Bao gồm kiểm thử thực tế với **Tesseract tiếng Việt (`tessdata_best/vie`)**, **LibreOffice (`docx`, `xlsx`, `pptx` → PDF)**, **Ghostscript (`pdf-to-pdfa`)**, **Playwright Chromium (`html-to-pdf`, `epub-to-pdf`)**, **`pdf2docx`/`openpyxl`/`python-pptx`/`ebooklib`**, **SSRF guard**, **Batch lifecycle + TTL Cleanup**, **P0 Security (CSRF/RateLimit/JWT revocation/Secrets/ClamAV)** và **P3 Admin RBAC**.
2. **TypeScript Frontend Check:**
   - Lệnh: `cd d:\Webapp\frontend; npx tsc --noEmit`
   - Kết quả: Thoát mã `0` (không có lỗi kiểu TypeScript trên toàn bộ 17 trang/route).
3. **Kiểm thử HTTPS End-to-End trực tiếp qua Nginx + Docker stack (`9/9` container đang chạy):**
   - `http://localhost/api/v1/health` → `301 Moved Permanently` sang `https://localhost/api/v1/health`.
   - `https://localhost/api/v1/health` → `200 OK` (`database: ok`, `redis: ok`, `antivirus: ok`, `gemini_ai: ok`), kèm header `Strict-Transport-Security`, `Content-Security-Policy`, cookie cờ `Secure`.
   - Upload mẫu chuẩn `EICAR` qua `https://localhost/api/v1/pdf/process` → ClamAV thực tế chặn ngay `400 MALWARE_DETECTED`.
   - Toàn bộ 17 route Frontend (`/`, `/xu-ly-pdf`, `/xu-ly-hang-loat`, `/cong-cu`, `/ai-pdf`, `/lich-su`, `/ho-so`, `/quen-mat-khau`, `/xac-minh-email`, `/admin` và 7 trang con `/admin/*`) → `200 OK`.
   - `GET https://localhost/api/v1/tools` → `total_tools: 48`, `active_tools: 48`.
   - Batch E2E qua `https://localhost/api/v1/batch` → `pdfviet-worker` xử lý song song thành công `2` PDF nén (`live1_nen_medium.pdf`, `live2_nen_medium.pdf`), cô lập `1` file hỏng (`failed`), `overall_progress_percent: 100`, tải gói `.zip` mở được bằng `pymupdf`, và xóa sạch batch sau test.
   - `pdfviet-celery-beat` log thực tế thực thi định kỳ `system.ttl_cleanup`.

---

## III. DANH MỤC FILE MỚI / CẬP NHẬT CHÍNH

- **Bảo mật & Hạ tầng:**
  - [config.py](file:///d:/Webapp/backend/app/core/config.py), [csrf.py](file:///d:/Webapp/backend/app/core/csrf.py), [rate_limit.py](file:///d:/Webapp/backend/app/core/rate_limit.py), [antivirus_service.py](file:///d:/Webapp/backend/app/services/antivirus_service.py), [deps.py](file:///d:/Webapp/backend/app/api/v1/deps.py)
  - [default.conf](file:///d:/Webapp/docker/nginx/default.conf), [docker-compose.yml](file:///d:/Webapp/docker-compose.yml), [backend.Dockerfile](file:///d:/Webapp/docker/backend.Dockerfile), [worker.Dockerfile](file:///d:/Webapp/docker/worker.Dockerfile)
- **Hệ thống (TTL Cleanup, Batch Processing & Migrations):**
  - [20261205_0002_add_user_token_version.py](file:///d:/Webapp/backend/alembic/versions/20261205_0002_add_user_token_version.py), [20261205_0003_batch_ttl_and_account_tokens.py](file:///d:/Webapp/backend/alembic/versions/20261205_0003_batch_ttl_and_account_tokens.py)
  - [storage_service.py](file:///d:/Webapp/backend/app/services/storage_service.py), [ttl_cleanup_service.py](file:///d:/Webapp/backend/app/services/ttl_cleanup_service.py), [batch_service.py](file:///d:/Webapp/backend/app/services/batch_service.py)
  - [batch_tasks.py](file:///d:/Webapp/backend/app/workers/batch_tasks.py), [tasks.py](file:///d:/Webapp/backend/app/workers/tasks.py), [celery_app.py](file:///d:/Webapp/backend/app/workers/celery_app.py), [batch.py](file:///d:/Webapp/backend/app/api/v1/batch.py)
  - Frontend Batch: [batchService.ts](file:///d:/Webapp/frontend/src/services/batchService.ts), [page.tsx](file:///d:/Webapp/frontend/src/app/xu-ly-hang-loat/page.tsx)
- **Nghiệp vụ 10 công cụ & Tài khoản:**
  - [conversion_engine.py](file:///d:/Webapp/backend/app/engines/conversion_engine.py), [pdf_engine.py](file:///d:/Webapp/backend/app/engines/pdf_engine.py), [tool_catalog_service.py](file:///d:/Webapp/backend/app/services/tool_catalog_service.py)
  - [email_service.py](file:///d:/Webapp/backend/app/services/email_service.py), [auth_service.py](file:///d:/Webapp/backend/app/services/auth_service.py), [auth.py](file:///d:/Webapp/backend/app/api/v1/auth.py), [users.py](file:///d:/Webapp/backend/app/api/v1/users.py)
  - Frontend: [PdfToolWorkspace.tsx](file:///d:/Webapp/frontend/src/components/pdf/PdfToolWorkspace.tsx), [ho-so/page.tsx](file:///d:/Webapp/frontend/src/app/ho-so/page.tsx), [lich-su/page.tsx](file:///d:/Webapp/frontend/src/app/lich-su/page.tsx), [quen-mat-khau/page.tsx](file:///d:/Webapp/frontend/src/app/quen-mat-khau/page.tsx), [xac-minh-email/page.tsx](file:///d:/Webapp/frontend/src/app/xac-minh-email/page.tsx)
- **Quản trị Admin:**
  - [admin_service.py](file:///d:/Webapp/backend/app/services/admin_service.py), [admin.py](file:///d:/Webapp/backend/app/api/v1/admin.py), [admin.py (schemas)](file:///d:/Webapp/backend/app/schemas/admin.py)
  - Frontend Admin: [adminService.ts](file:///d:/Webapp/frontend/src/services/adminService.ts), [AdminShell.tsx](file:///d:/Webapp/frontend/src/components/admin/AdminShell.tsx) và 8 trang `/admin/*`.

---

## IV. HƯỚNG DẪN ĐƯA LÊN SERVER PUBLIC

1. Thay chứng chỉ tự ký trong `docker/nginx/certs/` bằng chứng chỉ SSL hợp lệ của tên miền thật, đồng thời cập nhật `FRONTEND_URL`, `BACKEND_CORS_ORIGINS`, `NEXT_PUBLIC_API_BASE_URL` trong `.env`.
2. Điền cấu hình `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` trong `.env` để gửi email thật cho đặt lại mật khẩu và xác minh tài khoản.
3. Tạo tài khoản Admin đầu tiên bằng đăng ký chuẩn rồi gán vai trò `admin` trong PostgreSQL (hoặc nâng cấp từ một Admin hiện có trên `/admin/users`), và luôn giữ chế độ quét virus `CLAMAV_ENABLED=true`.
