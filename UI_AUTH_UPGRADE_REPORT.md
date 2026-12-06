# BÁO CÁO NÂNG CẤP GIAO DIỆN & XÁC THỰC GOOGLE OAUTH 2.0 — PDF VIỆT PRO

**Ngày kiểm thử:** 2026-12-05 (UTC+7)  
**Kiến trúc xác thực:** FastAPI Backend + JWT (`HS256` trong `HttpOnly` cookie `pdfviet_access_token` và header `Authorization: Bearer`) + PostgreSQL (`users`, `oauth_accounts`, `oauth_states`, `user_roles`, `audit_logs`) + Next.js App Router (`AuthProvider` toàn cục).

---

## I. TÓM TẮT NÂNG CẤP ĐÃ TRIỂN KHAI

1. **Backend Google OAuth 2.0 / OpenID Connect (PKCE + State + Nonce):**
   - Triển khai [google_oauth_service.py](file:///d:/Webapp/backend/app/services/google_oauth_service.py) và 2 endpoint trong [auth.py](file:///d:/Webapp/backend/app/api/v1/auth.py):
     - `POST /api/v1/auth/google/start`: kiểm tra origin hợp lệ chống Open Redirect, sinh `state` ngẫu nhiên, `nonce`, `code_verifier`/`code_challenge` (`S256`), lưu `OAuthState` một lần vào DB, trả về `authorization_url` của Google (`prompt=select_account`). Khi chưa cấu hình `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, trả về `503 GOOGLE_OAUTH_NOT_CONFIGURED` (không giả lập thành công).
     - `POST /api/v1/auth/google/callback`: khóa nguyên tử `OAuthState` (`consumed_at`) chống xử lý lặp, đổi `code` lấy token ở server (`https://oauth2.googleapis.com/token`), xác minh chữ ký ID token qua `google.oauth2.id_token.verify_oauth2_token`, kiểm tra `iss`, `aud`, `nonce`, `sub`, `email_verified=true`.
   - Bổ sung cột `users.avatar_url`, `users.auth_provider` và bảng `oauth_accounts`, `oauth_states` qua Alembic migration [20261205_0004_google_oauth_accounts.py](file:///d:/Webapp/backend/alembic/versions/20261205_0004_google_oauth_accounts.py).
   - Bảo vệ liên kết tài khoản: không tự động liên kết tài khoản email/password nếu tài khoản cũ chưa xác minh email (`409 OAUTH_UNVERIFIED_EMAIL_CONFLICT`), chặn xung đột provider (`409 OAUTH_PROVIDER_CONFLICT`), giữ nguyên `full_name` và lịch sử xử lý PDF/AI, mặc định chỉ gán vai trò `member` (không tự cấp `admin`).
   - Hỗ trợ `remember_me` kéo dài thời hạn phiên `30` ngày ở `/api/v1/auth/login`.

2. **Frontend UI & Đồng bộ Authentication State toàn cục (không cần F5):**
   - Thành phần [GoogleSignInButton.tsx](file:///d:/Webapp/frontend/src/components/auth/GoogleSignInButton.tsx): nút nền trắng, viền xám nhạt, SVG logo Google 4 màu chuẩn, chữ tối, bo góc đồng bộ, hover nhẹ, trạng thái loading khi chuyển hướng.
   - Trang Đăng nhập [login/page.tsx](file:///d:/Webapp/frontend/src/app/login/page.tsx) theo đúng thứ tự 11 thành phần yêu cầu (Logo PDF VIỆT, `"Chào mừng bạn quay trở lại"`, nút Google, phân cách `"HOẶC"`, nhãn `"Đăng nhập bằng email"`, ô Email, ô Mật khẩu, `"Ghi nhớ đăng nhập"`, `"Quên mật khẩu?"`, nút Đăng nhập, liên kết Đăng ký).
   - Trang Đăng ký [register/page.tsx](file:///d:/Webapp/frontend/src/app/register/page.tsx) tích hợp nút `"Tiếp tục với Google"` đồng nhất.
   - Trang Callback [auth/google/callback/page.tsx](file:///d:/Webapp/frontend/src/app/auth/google/callback/page.tsx) xử lý thành công, hủy (`error=access_denied`), lỗi OAuth, chống gọi lặp bằng `useRef` + xử lý F5 an toàn, tự đồng bộ `AuthProvider` rồi chuyển trang nội bộ.
   - Context toàn cục [AuthProvider.tsx](file:///d:/Webapp/frontend/src/components/providers/AuthProvider.tsx) gắn tại [layout.tsx](file:///d:/Webapp/frontend/src/app/layout.tsx) giúp [Header.tsx](file:///d:/Webapp/frontend/src/components/layout/Header.tsx) hiển thị ngay ảnh đại diện Google, tên người dùng và menu tài khoản ngay sau khi đăng nhập/đăng xuất mà **không cần F5**.
   - Cập nhật CSP `img-src` trong [default.conf](file:///d:/Webapp/docker/nginx/default.conf) cho phép tải ảnh đại diện từ `https://lh3.googleusercontent.com`.

---

## II. BẢNG PHÂN LOẠI KIỂM THỬ (PASS / PARTIAL / FAIL)

| STT | Hạng mục kiểm thử bắt buộc | Phân loại | Bằng chứng thực tế đã kiểm chứng |
|---|---|---|---|
| 1 | Đăng ký Google lần đầu | **PASS** | Đã kiểm chứng trong `test_google_oauth_signup_relogin_switch_account_and_replay_protection` (tạo mới user, role `member`, `is_verified=true`, lưu `OAuthAccount` với Google `sub`, đồng bộ `avatar_url`). |
| 2 | Đăng nhập Google tài khoản đã tồn tại | **PASS** | Kiểm chứng lần đăng nhập thứ 2 cùng `sub`: `is_new_user=false`, không nhân đôi `users`/`oauth_accounts`, giữ nguyên dữ liệu và lịch sử. |
| 3 | Đăng nhập email/password | **PASS** | Kiểm chứng cả qua `pytest` (`test_register_login_me_and_logout_flow`, `remember_me=true` 30 ngày) và trực tiếp qua `https://localhost/api/v1/auth/login` (HTTP `200`, `/auth/me` trả về đúng user). |
| 4 | Đăng xuất sau khi đăng nhập Google | **PASS** | Kiểm chứng `POST /api/v1/auth/logout` xóa cookie phiên, ghi `AuditLog`, không xóa `UserHistory` trong DB; Frontend `AuthProvider.logout()` xóa token và quay về phiên khách ngay không cần F5. |
| 5 | Hủy thao tác chọn tài khoản Google | **PASS** | Trang `/auth/google/callback?error=access_denied` hiển thị thông báo nhẹ nhàng và nút quay về `/login?notice=google_cancelled` (đã build Next.js & trả `200 OK` qua HTTPS). |
| 6 | OAuth callback thất bại | **PASS** | Đã kiểm chứng trong `test_google_oauth_email_linking_security_and_failure_cases`: từ chối `email_verified=false` (`400`), `state` hết hạn (`400`), `state` đã dùng/replay (`409`), và thiếu config (`503`). |
| 7 | Email trùng với tài khoản cũ | **PASS** | Chặn liên kết nếu tài khoản mật khẩu cũ chưa xác minh (`409 OAUTH_UNVERIFIED_EMAIL_CONFLICT`); cho phép liên kết an toàn nếu đã xác minh và giữ nguyên `full_name` + lịch sử; chặn `409 OAUTH_PROVIDER_CONFLICT` nếu khác `sub`. |
| 8 | Tài khoản chưa có profile/role | **PASS** | Đã kiểm chứng trường hợp user chưa có `UserRole`: `_ensure_default_member_role` tự gán `member` và cấp hồ sơ hợp lệ. |
| 9 | Phiên hết hạn | **PASS** | Đã kiểm chứng thu hồi JWT qua `token_version += 1` và kiểm chứng hết hạn `OAuthState` (`400 OAUTH_STATE_EXPIRED`). |
| 10 | Tải lại trang sau đăng nhập | **PASS** | `HttpOnly` cookie + `localStorage` + `AuthProvider.refreshSession()` tự khôi phục hồ sơ qua `/api/v1/auth/me`; `/auth/google/callback` kiểm tra phiên hiện tại khi F5 không gây crash. |
| 11 | Đổi từ tài khoản Google A sang Google B | **PASS** | Đã kiểm chứng `google-sub-aaa-111` vs `google-sub-bbb-222` (kèm `prompt=select_account` trên Google URL), lịch sử `/api/v1/history` của B tách biệt hoàn toàn khỏi A. |
| 12 | Truy cập trang cần đăng nhập khi chưa xác thực | **PASS** | Backend `/api/v1/users/me` và `/api/v1/admin/*` trả `401`; các trang `/ho-so` và `/admin/*` chặn và yêu cầu đăng nhập; `/auth/me` sau logout trả `401` (đã xác minh trực tiếp qua HTTPS). |
| 13 | Kiểm tra trên `localhost` | **PARTIAL** | Giao diện `/login`, `/register`, `/auth/google/callback`, API `/api/v1/auth/google/*`, `34/34` unit/integration test trong Docker và toàn bộ flow email/password trên `https://localhost` đều **PASS**. **Chưa hoàn tất kiểm thử OAuth trực tiếp với server Google thật** vì `.env` chưa có `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` của chủ dự án (hệ thống trả `503` trung thực, không giả lập). |
| 14 | Kiểm tra trên website Cloudflare Pages chính thức | **PARTIAL** | Đã hỗ trợ `redirect_origin` theo whitelist `BACKEND_CORS_ORIGINS` và hướng dẫn chi tiết tại [GOOGLE_OAUTH_SETUP.md](file:///d:/Webapp/GOOGLE_OAUTH_SETUP.md), nhưng **chưa deploy thực tế lên tên miền Cloudflare Pages** của chủ dự án. |

---

## III. KẾT QUẢ BUILD & REGRESSION SAU CHỈNH SỬA CUỐI

- **Pytest trong `pdfviet-backend` (`docker exec pdfviet-backend pytest -v`):** **`34 passed, 0 failed, 0 skipped`** trong `74.15s`.
- **Alembic revision (`docker exec pdfviet-backend alembic current`):** `20261205_0004 (head)`.
- **Frontend TypeScript (`cd d:\Webapp\frontend; npx tsc --noEmit`):** thoát mã `0`; Docker `next build` hoàn tất không lỗi.
- **Kiểm thử HTTPS trực tiếp trên `https://localhost`:**
  - `/login`, `/register`, `/auth/google/callback`, `/ho-so`, `/lich-su` đều `200 OK` và header CSP bao gồm `https://lh3.googleusercontent.com`.
  - `POST https://localhost/api/v1/auth/google/start` trả về `503 GOOGLE_OAUTH_NOT_CONFIGURED` an toàn khi chưa cấu hình secret Google.
  - Email/password register → login (`remember_me=true`) → `/auth/me` → logout (`401` sau đăng xuất) hoạt động ổn định.
