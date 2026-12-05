# Hướng dẫn kích hoạt Supabase cho PDF VIỆT PRO (Miễn phí 100%)

Ứng dụng **PDF VIỆT PRO** đã được tích hợp sẵn cả **Đăng nhập Google**, **Quên mật khẩu gửi Email đặt lại mật khẩu**, và **Đồng bộ cấu hình Admin Real-time** qua Supabase.

Khi chưa gắn khóa Supabase, web vẫn tự chạy ở chế độ cục bộ (`localStorage`). Để bật đầy đủ tính năng online thật, bạn chỉ cần làm theo **5 bước** sau (~5 phút):

---

## Bước 1: Tạo dự án Supabase miễn phí
1. Truy cập https://supabase.com → đăng nhập bằng GitHub → chọn **New Project**.
2. Đặt tên project (ví dụ `pdf-viet-pro`), chọn Region gần Việt Nam (**Singapore**), đặt mật khẩu Database và bấm **Create new project**.

## Bước 2: Chạy file SQL tạo bảng & phân quyền
1. Trong giao diện Supabase Project, vào mục **SQL Editor** (cột trái) → bấm **New query**.
2. Mở file [`supabase/schema.sql`](./supabase/schema.sql) trong dự án này, sao chép toàn bộ nội dung dán vào SQL Editor và bấm **Run**.

## Bước 3: Bật Đăng nhập bằng Google (OAuth)
1. Vào Google Cloud Console (https://console.cloud.google.com) → tạo Project mới (hoặc chọn project có sẵn).
2. Vào **APIs & Services → OAuth consent screen** (chọn **External**) điền tên app `PDF VIỆT PRO`.
3. Vào **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized redirect URIs**: lấy URL dạng `https://<PROJECT_REF>.supabase.co/auth/v1/callback` trong mục **Supabase → Authentication → Providers → Google**.
4. Copy **Client ID** và **Client Secret** dán vào **Supabase → Authentication → Providers → Google** → bật **Enable Sign in with Google** → **Save**.

## Bước 4: Cấu hình Redirect URL cho chức năng Quên mật khẩu & Google Login
Vào **Supabase → Authentication → URL Configuration**:
- **Site URL**: nhập địa chỉ web của bạn (ví dụ `https://pdf-viet-pro.vercel.app` hoặc `http://localhost:5173` khi test máy cá nhân).
- **Redirect URLs**: thêm các đường dẫn cho phép quay về sau khi đăng nhập / bấm link khôi phục mật khẩu:
  - `http://localhost:5173/**`
  - `https://<ten-mien-cua-ban>/**`

*(Lưu ý: Supabase cung cấp sẵn gửi email Quên mật khẩu miễn phí ở mức thử nghiệm 2–4 email/giờ. Khi public đông người dùng, bạn có thể gắn Custom SMTP miễn phí của Gmail App Password hoặc Resend trong **Authentication → SMTP Settings**).*

## Bước 5: Dán 2 khóa vào biến môi trường
Trong **Supabase → Project Settings → API** (hoặc **Data API / API Keys**), lấy đúng 2 giá trị sau:
- **Project URL** → dán vào `VITE_SUPABASE_URL`
  - ✅ **Đúng:** `https://abcdefghijklmno.supabase.co` *(không thêm `/auth/v1/callback` hay bất kỳ đường dẫn nào phía sau)*
  - ❌ **Sai:** `https://abcdefghijklmno.supabase.co/auth/v1/callback` hoặc `https://supabase.com/dashboard/project/...` *(sẽ gây lỗi `Invalid path specified in request URL`)*
- **anon / public key** (hoặc Publishable key) → dán vào `VITE_SUPABASE_ANON_KEY`
  - ✅ **Đúng:** chuỗi dài bắt đầu bằng `eyJhbGci...` hoặc `sb_publishable_...` *(không có dấu ngoặc kép thừa)*

- **Khi chạy trên máy (localhost):** Tạo file `.env` ở thư mục gốc dự án (copy từ `.env.example`) và điền 2 khóa vào, sau đó khởi động lại `npm run dev`.
- **Khi deploy lên Vercel / Netlify / Cloudflare Pages:** Vào **Environment Variables** của dự án, thêm `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`, rồi **bắt buộc bấm Redeploy** để Vite đóng gói biến môi trường mới vào bản build!

---

## Bước phụ: Gắn quyền Admin cho tài khoản của bạn
1. Mở trang web của bạn và **Đăng nhập bằng Google** (hoặc Đăng ký bằng Gmail của bạn).
2. Mở lại **Supabase → SQL Editor** và chạy lệnh:
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'email_cua_ban@gmail.com';
   ```
3. Tải lại trang web — bạn sẽ thấy huy hiệu **Quản trị viên** và nút vào `/admin` ngay lập tức!
