# Thiết kế Cơ sở dữ liệu (PostgreSQL + pgvector)

Toàn bộ các bảng đều sử dụng:
- **Khóa chính**: `UUID` (`uuid.uuid4`)
- **Múi giờ**: `TIMESTAMPTZ` lưu chuẩn **UTC**
- **Dấu thời gian**: `created_at`, `updated_at`
- **Xóa mềm**: `deleted_at` trên các bảng nghiệp vụ quan trọng (`users`, `files`, `ai_conversations`) để phục vụ kiểm toán và chính sách TTL.

## Danh sách 18 bảng cốt lõi + 1 bảng Vector RAG

1. `users` — Tài khoản thành viên (email, password_hash Argon2id, full_name, is_verified, is_active, deleted_at).
2. `roles` — Vai trò hệ thống (`member`, `admin`, `moderator`).
3. `user_roles` — Quan hệ N-N giữa `users` và `roles`.
4. `guest_sessions` — Phiên khách vãng lai (`session_token_hash`, `daily_usage_count`, `expires_at`).
5. `files` — Metadata file trên Object Storage (`storage_key`, `bucket`, `original_filename`, `mime_type`, `sha256`, `size_bytes`, `is_encrypted`, `expires_at`, `owner_user_id` / `guest_session_id`). Không lưu đường dẫn vật lý của server.
6. `tool_categories` — 7 nhóm công cụ (Chuyển đổi, Chỉnh sửa PDF, Ghép và tách, Nén, Bảo mật, OCR, AI PDF).
7. `tools` — 48 công cụ với slug, mô tả tiếng Việt, trạng thái (`active`, `coming_soon`, `maintenance`), giới hạn dung lượng.
8. `processing_jobs` — Từng tác vụ xử lý đơn lẻ hoặc thuộc batch (`batch_id`, `status`: Pending/Queued/Processing/Completed/Failed/Cancelled/Expired, `progress_percent`, `error_message`).
9. `processing_results` — Kết quả đầu ra liên kết tới `files` và `processing_jobs` kèm thông số trước/sau (ví dụ dung lượng nén).
10. `user_history` — Nhật ký thao tác của người dùng (lọc theo user/guest, tool, thời gian).
11. `ai_conversations` — Hội thoại AI PDF gắn với file, người dùng/khách và `last_interaction_id` của Gemini Interactions API.
12. `ai_messages` — Từng tin nhắn hỏi/đáp/tóm tắt/dịch cùng danh sách trích dẫn trang (`citations` JSONB) và `has_sufficient_info`.
13. `document_chunks` — Các đoạn văn bản trích theo số trang và vector embedding (`pgvector` `VECTOR(768)` hoặc JSON fallback khi test).
14. `plans` — Các gói dịch vụ (Miễn phí, Pro, Doanh nghiệp).
15. `subscriptions` — Đăng ký gói của người dùng.
16. `payments` — Lịch sử thanh toán.
17. `system_settings` — Cấu hình hệ thống động (TTL file, giới hạn khách, cấu hình AI).
18. `audit_logs` — Nhật ký quản trị và bảo mật (ai làm gì, khi nào, IP, metadata).
19. `api_usage` — Theo dõi mức tiêu thụ token Gemini API và số lượt gọi API theo người dùng/khách.
