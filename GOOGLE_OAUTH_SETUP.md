# HƯỚNG DẪN CẤU HÌNH GOOGLE OAUTH 2.0 CHO PDF VIỆT PRO

Tài liệu này hướng dẫn chủ dự án tự cấu hình **Google OAuth 2.0 / OpenID Connect** trên Google Cloud Console để kích hoạt nút **"Tiếp tục với Google"** tại trang Đăng nhập (`/login`) và Đăng ký (`/register`).

> **Kiến trúc xác thực hiện tại của PDF VIỆT PRO:**  
> Dự án sử dụng **FastAPI Backend + JWT (`HS256`, lưu trong `HttpOnly` cookie `pdfviet_access_token` và header `Authorization: Bearer`)**, không dùng Supabase hay Firebase. Do đó toàn bộ **Authorization Code Flow + PKCE (`S256`) + kiểm chứng chữ ký ID token (`google-auth`)** được xử lý an toàn ở **Backend FastAPI**, còn Frontend nhận kết quả tại trang `/auth/google/callback` rồi gọi `POST /api/v1/auth/google/callback`.
>
> **Tuyệt đối KHÔNG** đưa `GOOGLE_CLIENT_SECRET` lên GitHub hoặc đặt tiền tố `NEXT_PUBLIC_` / `VITE_`.

---

## Các bước cấu hình trên Google Cloud Console

1. Truy cập Google Cloud Console:  
   `https://console.cloud.google.com/`
2. Tạo mới hoặc chọn một **Google Cloud Project** (ví dụ: `pdf-viet-pro`).
3. Ở menu trái, vào **APIs & Services → OAuth consent screen** (hoặc **Google Auth Platform → Branding / Audience**).
4. Khai báo **App name (Tên ứng dụng)**:  
   `PDF VIỆT`
5. Khai báo **User support email** và **Developer contact email** (dùng email quản trị của bạn).
   - Ở mục **Audience / Publishing status**: chọn **External**. Khi ở trạng thái *Testing*, bạn cần thêm các email thử nghiệm vào mục **Test users**; khi sẵn sàng public cho mọi người, chuyển sang **In production** (và thêm scopes `openid`, `email`, `profile`).
6. Khai báo **Authorized domains** (chỉ bắt buộc khi triển khai lên tên miền công khai):  
   Ví dụ: `tenmien.vn` hoặc `pages.dev` (nếu dùng tên miền con Cloudflare Pages của chính bạn).
7. Vào mục **Clients / Credentials → + Create Credentials → OAuth client ID**.
8. Chọn **Application type (Loại ứng dụng)**:  
   Chọn **Web application** (phù hợp với mô hình Backend FastAPI + Next.js).
9. Khai báo **Authorized JavaScript origins** (chỉ định đúng scheme + host + port thực tế):
   - Môi trường Docker HTTPS cục bộ (qua Nginx):  
     `https://localhost`
   - Môi trường Next.js dev server cục bộ:  
     `http://localhost:3000`
   - Môi trường Production / Cloudflare Pages (thay bằng tên miền thật của bạn):  
     `https://<ten-mien-cua-ban>` (ví dụ `https://pdfviet.pages.dev` hoặc `https://pdfviet.vn`)
10. Khai báo **Authorized redirect URIs** (khớp chính xác 100% route callback của ứng dụng — *không tự bịa đường dẫn khác*):
    - Docker HTTPS cục bộ:  
      `https://localhost/auth/google/callback`
    - Next.js dev cục bộ:  
      `http://localhost:3000/auth/google/callback`
    - Tên miền Cloudflare Pages / Production chính thức:  
      `https://<ten-mien-cua-ban>/auth/google/callback`

    > **Phân biệt với Supabase/Firebase:** Nếu dùng Supabase, Redirect URI sẽ là `https://<project-ref>.supabase.co/auth/v1/callback`. Vì PDF VIỆT sử dụng **Backend FastAPI tự xác thực**, Redirect URI chính xác trỏ về trang `/auth/google/callback` của Frontend để chuyển `code` và `state` tới `POST /api/v1/auth/google/callback`.

11. Nhấn **Create** và lưu lại:
    - **Client ID** (dạng `...apps.googleusercontent.com`)
    - **Client Secret** (dạng `GOCSPX-...`)

12. Cấu hình vào tệp `.env` ở thư mục gốc của Backend (KHÔNG sửa `.env.example` bằng secret thật và KHÔNG commit `.env` lên GitHub):
    ```env
    GOOGLE_CLIENT_ID=<dán Client ID của bạn>
    GOOGLE_CLIENT_SECRET=<dán Client Secret của bạn>
    GOOGLE_REDIRECT_URI=https://localhost/auth/google/callback
    BACKEND_CORS_ORIGINS=https://localhost,https://127.0.0.1,http://localhost:3000,https://<ten-mien-cua-ban>
    ```
    Sau khi cập nhật `.env`, khởi động lại dịch vụ Backend:
    ```powershell
    docker compose up -d backend worker
    ```

13. **Kiểm thử trên localhost:**
    - Truy cập `https://localhost/login` và `https://localhost/register`.
    - Nhấn **Tiếp tục với Google**, chọn tài khoản Google test.
    - Kiểm tra hệ thống tự động chuyển về `/ai-pdf`, Header lập tức hiển thị ảnh đại diện Google + tên người dùng mà **không cần nhấn F5**.
    - Thử nhấn **Hủy** tại màn hình chọn tài khoản Google → xác nhận quay lại trang đăng nhập với thông báo nhẹ nhàng.

14. **Kiểm thử trên tên miền Cloudflare Pages / Production chính thức:**
    - Đảm bảo `BACKEND_CORS_ORIGINS` trên Backend đã chứa đúng origin `https://<ten-mien-cloudflare-pages>` và `GOOGLE_REDIRECT_URI` hoặc `redirect_origin` khớp chính xác với danh sách **Authorized redirect URIs** trong Google Cloud Console.
    - Thực hiện lại kiểm thử đăng nhập Google, tải lại trang (`F5`), kiểm tra `/ho-so`, `/lich-su` và đăng xuất.
