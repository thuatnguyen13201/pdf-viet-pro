# Tích hợp Gemini API cho PDF VIỆT PRO

Tài liệu này mô tả tính năng **Gemini API** đã được đề xuất và tích hợp trực tiếp vào `PDF VIỆT PRO` bằng SDK chính thức mới nhất `google-genai` (`>= 3.5.0`) và **Interactions API**.

## 1. Tính năng đã triển khai trong codebase (`backend/app/services/ai/`)

### A. Trợ lý AI PDF đa phương thức với dẫn nguồn trang (`gemini-4-hydrogen`)
- **Endpoint**:
  - `POST /api/v1/ai/analyze-pdf` (Tóm tắt / Hỏi đáp / Dịch Anh–Việt & Việt–Anh trực tiếp trên file PDF upload)
  - `POST /api/v1/ai/conversations/{conversation_id}/ask` (Hỏi tiếp nối đa lượt bằng `previous_interaction_id`)
- **Cách hoạt động**:
  1. **Kiểm tra đồng ý của người dùng (`user_consent == true`)**: Tuân thủ nguyên tắc *"Không đưa dữ liệu PDF lên AI nếu chưa có sự đồng ý của người dùng"*.
  2. **Kiểm tra tệp an toàn**: Kiểm tra MIME `application/pdf`, chữ ký file `%PDF-`, và giới hạn dung lượng.
  3. **Gửi tài liệu trực tiếp qua Interactions API**:
     - PDF nhỏ/vừa (`<= 15 MB`) gửi inline bằng `document` block base64; PDF lớn hơn tải lên qua `client.files.upload(...)` để tối ưu độ trễ và tái sử dụng đa lượt.
     - Kết hợp **Structured Output** (`response_format` với JSON Schema của Pydantic `GeminiPdfAnalysisResponse`) để đảm bảo câu trả lời luôn trả về:
       - `answer_markdown`: Câu trả lời tiếng Việt tự nhiên.
       - `has_sufficient_info`: Cờ boolean chống bịa đặt thông tin khi PDF không chứa dữ liệu.
       - `citations`: Danh sách `{ page_number, quote_excerpt, relevance_score }`.
  4. **Chống Prompt Injection**: `system_instruction` tách biệt hoàn toàn vai trò chỉ dẫn hệ thống với nội dung PDF, coi mọi văn bản trong PDF là dữ liệu không đáng tin cậy.
  5. **Ghi nhận token & hội thoại**: Lưu `interaction.id` làm `previous_interaction_id` trong `ai_conversations` và ghi `usage` vào `api_usage`.

### B. Tạo Vector Embedding cho RAG nhiều tài liệu (`gemini-embedding-2`)
- **Service**: `GeminiProvider.embed_texts(...)` dùng `client.models.embed_content(model="gemini-embedding-2", ...)`.
- Trích xuất từng trang PDF qua `pypdf`/`PyMuPDF`, chia đoạn kèm `page_number` để lưu vào bảng `document_chunks` phục vụ tìm kiếm ngữ nghĩa trên tài liệu dài hàng trăm trang.

---

## 2. Đề xuất các tính năng Gemini API giá trị cao tiếp theo cho PDF VIỆT PRO

1. **Phân loại tài liệu thông minh & Gợi ý công cụ tự động (`gemini-decision-1`)**:
   - Dùng `client.decisions.create(model="gemini-decision-1", ...)` (yêu cầu `api_version="v1beta"`, 0 output tokens) ngay khi người dùng thả file PDF để đánh giá nhanh:
     - `is_scanned_pdf`: Có cần chạy **OCR tiếng Việt** trước khi chuyển sang Word không?
     - `has_financial_tables`: Có bảng biểu dày đặc nên gợi ý **PDF sang Excel** không?
     - `contains_sensitive_pii`: Có CCCD, số tài khoản, chữ ký cá nhân để gợi ý **Che nội dung nhạy cảm** không?
2. **Đọc tài liệu thành giọng nói tiếng Việt (`gemini-3.8-flash-tts`)**:
   - Biến bản tóm tắt PDF hoặc sách/tài liệu thành file audio `.wav`/`.mp3` cho người dùng nghe khi di chuyển.
3. **Trích xuất bảng biểu phức tạp sang Excel có cấu trúc (`gemini-4-hydrogen` + Structured Output)**:
   - Giải quyết các bảng PDF scan hoặc bảng gộp ô mà thư viện truyền thống hay vỡ cột, xuất thẳng ra `openpyxl` `.xlsx`.
