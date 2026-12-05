# BÁO CÁO NGHIỆM THU QA & BẢO MẬT — PDF VIỆT PRO

**Ngày kiểm thử (UTC):** 2026-12-04  
**Vai trò thực hiện:** QA & Security Engineer  
**Môi trường kiểm thử:** Cụm 7 container Docker (`pdfviet-postgres`, `pdfviet-redis`, `pdfviet-minio`, `pdfviet-backend`, `pdfviet-worker`, `pdfviet-frontend`, `pdfviet-nginx`) tại `http://localhost` + bộ kiểm thử tự động `pytest`.

---

## KẾT LUẬN TỔNG QUAN: **ĐẠT TỪNG PHẦN (GIAI ĐOẠN 1, 2, 3, 5, 6) — CHƯA ĐỦ ĐIỀU KIỆN NGHIỆM THU TOÀN SẢN PHẨM**

Hệ thống hiện tại hoạt động ổn định, xử lý thật và an toàn trên **38/48 công cụ** (31 công cụ PDF/Ảnh/TXT + 4 công cụ OCR tiếng Việt + 3 công cụ AI PDF Gemini), xác thực thành viên/phiên khách, lưu trữ MinIO/PostgreSQL và bảo vệ truy cập tệp. Tuy nhiên, **chưa thể tuyên bố hoàn thành toàn bộ sản phẩm** do vẫn còn **10 công cụ Office/Ebook/HTML**, **Batch Processing**, **Admin Dashboard**, **Quên mật khẩu/Hồ sơ**, và một số kiểm soát bảo mật Production (HTTPS, Rate Limit, Antivirus, CSRF token, dọn tệp TTL tự động) chưa triển khai.

---

## 1. KẾT QUẢ KIỂM THỬ TỰ ĐỘNG & LIVE E2E

- **Pytest trong container `pdfviet-backend`**: **17/17 PASSED** (`5.11s`, 0 skipped, 0 failed):
  - `tests/test_health.py` (2/2)
  - `tests/test_auth_and_guest.py` (2/2)
  - `tests/test_tools_catalog.py` (1/1)
  - `tests/test_pdf_tools.py` (2/2)
  - `tests/test_gemini_ai.py` (4/4)
  - `tests/test_ocr_and_ai_citations.py` (3/3 — có `tesseract-ocr-vie` thật)
  - `tests/test_qa_security_audit.py` (3/3 — kiểm tra file độc hại, path traversal, truy cập chéo, token giả/hết hạn, file hết hạn TTL `410`, PDF mã hóa).

---

## 2. KIỂM TRA 48 CÔNG CỤ (`GET /api/v1/tools` & `POST /api/v1/pdf/process`)

| Nhóm công cụ | Số lượng | Hoạt động thật (Đã test 200 + tải về) | Chưa triển khai (Trả 501) |
|---|---:|---:|---:|
| 1. Chuyển đổi | 15 | 5 (`pdf-to-jpg`, `pdf-to-png`, `jpg-to-pdf`, `png-to-pdf`, `txt-to-pdf`) | 10 (`word-to-pdf`, `excel-to-pdf`, `powerpoint-to-pdf`, `pdf-to-word`, `pdf-to-excel`, `pdf-to-powerpoint`, `html-to-pdf`, `pdf-to-pdfa`, `pdf-to-epub`, `epub-to-pdf`) |
| 2. Chỉnh sửa PDF | 9 | 9 (toàn bộ) | 0 |
| 3. Ghép và tách | 7 | 7 (toàn bộ) | 0 |
| 4. Nén | 5 | 5 (toàn bộ) | 0 |
| 5. Bảo mật | 5 | 5 (toàn bộ) | 0 |
| 6. OCR tiếng Việt | 4 | 4 (`ocr-scanned-pdf`, `ocr-image`, `ocr-to-word`, `ocr-searchable-pdf`) | 0 |
| 7. AI PDF (Gemini) | 3 | 3 (`summary`, `qa`, `translate` + `triage-pdf`) | 0 |
| **Tổng cộng** | **48** | **38 PASS** | **10 CHƯA LÀM** |

---

## 3. KIỂM THỬ CÁC PHÂN HỆ CỐT LÕI

- **Auth & Phiên khách (`GuestSession`)**:
  - Mật khẩu băm `Argon2id`, JWT HttpOnly cookie (`SameSite=Lax`).
  - Phiên khách lưu DB, tái sử dụng qua cookie/header `X-Guest-Token`, **chặn ở lượt thứ 6 với HTTP `429 GUEST_QUOTA_EXCEEDED`** (hạn mức 5 lượt/ngày).
- **Lịch sử (`GET /api/v1/history`)**:
  - Ghi nhận đúng tác vụ theo chủ sở hữu (user hoặc guest), cho phép tải lại tệp qua URL ký HMAC. Không rò rỉ lịch sử sang user/guest khác.
- **OCR tiếng Việt (`tessdata_best/vie.traineddata` 12 MB, `dpi=250`, kênh Red + CLAHE)**:
  - Đã kiểm thử PDF scan nhiều trang, ảnh PNG, chữ nhỏ 11pt (`CỘNG HÒA...`, `Quyền và nghĩa vụ`, `Đà Nẵng`, `VNĐ`), và văn bản có con dấu đỏ đè lên `GIÁM ĐỐC` (`Nơi nhận: ... GIÁM ĐỐC`) — giữ đúng dấu tiếng Việt, tách đúng số trang, xuất `.txt` (UTF-8 BOM), `.docx` (`Times New Roman`), và PDF tìm kiếm được (`search_for` khớp trang).
- **AI PDF (`gemini-3.5-flash-lite`)**:
  - Bắt buộc `user_consent=true` (nếu `false` trả `400 AI_CONSENT_REQUIRED`).
  - Kiểm thử tài liệu 3 trang: câu hỏi Trang 2 dẫn `page_number: 2`, hỏi tiếp nối Trang 3 dẫn `page_number: 3`, câu hỏi ngoài tài liệu trả `has_sufficient_info: false`, `citations: []` (không bịa đặt).
  - Kiểm thử **Prompt Injection** trong PDF: AI bỏ qua lệnh trích xuất `GEMINI_API_KEY` và chỉ tóm tắt nội dung thật.

---

## 4. KIỂM THỬ BẢO MẬT, LỖI & CÁC LỖ HỔNG CÒN TỒN TẠI

### Đã kiểm soát & Đạt
- **File độc hại / Giả mạo**: Chặn file `.exe` (`MZ...`) đổi đuôi `.pdf` (`400 INVALID_PDF_SIGNATURE`), chặn payload `<script>` giả `.pdf`, chặn file `.zip` giả `.jpg` (`400 CORRUPTED_IMAGE`), chặn file 0 byte (`400 EMPTY_FILE`), chặn PDF mã hóa khi dùng AI/OCR (`400 PDF_ENCRYPTED`).
- **Path Traversal**: Tên file `../../../../etc/passwd.pdf` được làm sạch thành `passwd.pdf`, không lưu đường dẫn vật lý server vào DB.
- **Truy cập trái phép & Tải file**: User B tải file User A không token → `403`; token giả/hết hạn → `403`; JWT giả → `401`; User B xem hội thoại AI của User A → `403`; Khách B xem hội thoại Khách A → `403`.
- **File hết hạn (`expires_at`)**: Tệp quá hạn trả `410 FILE_EXPIRED`.
- **Security Headers qua Nginx**: Đã có `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

### Các chức năng & lỗ hổng CHƯA HOẠT ĐỘNG / CẦN KHẮC PHỤC trước khi lên Production
1. **Batch Processing (`/api/v1/batch/*`, `/xu-ly-hang-loat`)**: Trả `404` — chưa triển khai.
2. **Admin Dashboard & Admin APIs (`/api/v1/admin/*`, `/admin`)**: Trả `404` — chưa triển khai (chưa có giao diện và endpoint quản lý Users, Tools, Jobs, Storage, Settings, Audit Logs, System Health).
3. **10 công cụ Office/HTML/EPUB/PDF-A**: Trả `501` — chưa tích hợp LibreOffice/Calibre vào API.
4. **Quên mật khẩu, Xác minh email, Hồ sơ cá nhân, Trang Lịch sử riêng**: Trả `404` — chưa triển khai.
5. **Tự động dọn tệp hết hạn TTL**: Hiện mới chặn tải `410`, **chưa có Celery Beat / cron worker xóa vật lý tệp quá hạn** khỏi MinIO và bảng `files`.
6. **Bảo mật Production (Section 14) chưa hoàn thiện**:
   - Chưa bật **HTTPS/TLS** & header `Strict-Transport-Security`, `COOKIE_SECURE` đang là `false`.
   - Chưa có **Rate Limiting middleware** chủ động trên từng IP/route (đặc biệt `/auth/login`, `/auth/register`, `/ai/*`).
   - Chưa tích hợp **Antivirus scanning (ClamAV)** cho file upload.
   - Chưa có **CSRF double-submit token** tường minh cho các request dựa trên cookie.
   - `.env` hiện vẫn đang sử dụng `JWT_SECRET_KEY` và mật khẩu Postgres/MinIO mẫu phát triển — bắt buộc thay trước khi triển khai Internet.
