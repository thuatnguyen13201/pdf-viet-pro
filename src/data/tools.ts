export type ToolCategory =
  | 'all'
  | 'organize'
  | 'optimize'
  | 'convert'
  | 'security'
  | 'image-studio';

export type ToolIconName =
  | 'merge'
  | 'split'
  | 'organize'
  | 'compress'
  | 'word'
  | 'word-to-pdf'
  | 'pptx'
  | 'excel'
  | 'html'
  | 'pdfa'
  | 'image'
  | 'to-pdf'
  | 'lock'
  | 'unlock'
  | 'watermark'
  | 'page-numbers'
  | 'sign'
  | 'sharpen'
  | 'remove-bg'
  | 'signature-bold';

export interface ToolDefinition {
  id: string;
  slug: string;
  route: string;
  name: string;
  shortName: string;
  description: string;
  category: Exclude<ToolCategory, 'all'>;
  categoryLabel: string;
  convertGroup?: 'to-pdf' | 'from-pdf';
  badge?: 'Phổ biến' | 'Mới' | 'AI Mới' | 'Tiện ích' | 'Sắp ra mắt';
  available: boolean;
  iconName: ToolIconName;
  iconBg: string;
  iconText: string;
  hoverBorder: string;
  keywords: string[];
  highlights?: string[];
  supportsMultiFile?: boolean;
  acceptsPdf?: boolean;
}

export const TOOL_CATEGORIES: Array<{
  id: ToolCategory;
  label: string;
}> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'organize', label: 'Sắp xếp PDF' },
  { id: 'optimize', label: 'Tối ưu PDF' },
  { id: 'convert', label: 'Chuyển đổi PDF' },
  { id: 'security', label: 'Bảo mật & Chỉnh sửa' },
  { id: 'image-studio', label: 'Chỉnh sửa ảnh' },
];

export const PDF_TOOLS: ToolDefinition[] = [
  {
    id: 'merge',
    slug: 'gop-pdf',
    route: '/gop-pdf',
    name: 'Gộp PDF',
    shortName: 'Gộp PDF',
    description:
      'Kết hợp nhiều tệp PDF thành một tài liệu hoàn chỉnh duy nhất. Kéo thả sắp xếp thứ tự file trực quan.',
    category: 'organize',
    categoryLabel: 'Sắp xếp PDF',
    badge: 'Phổ biến',
    available: true,
    iconName: 'merge',
    iconBg: 'bg-rose-50',
    iconText: 'text-[#E5322D]',
    hoverBorder: 'hover:border-rose-300',
    keywords: ['gop', 'noi', 'merge', 'combine', 'nhieu file', 'hop nhat'],
    highlights: ['Kéo thả sắp xếp', 'Sắp xếp A–Z', 'Gộp không giới hạn'],
    supportsMultiFile: true,
    acceptsPdf: true,
  },
  {
    id: 'split',
    slug: 'cat-pdf',
    route: '/cat-pdf',
    name: 'Cắt & Tách PDF',
    shortName: 'Cắt PDF',
    description:
      'Tách trang PDF theo khoảng tùy chỉnh, khoảng cố định hoặc trích xuất từng trang lẻ nhanh chóng.',
    category: 'organize',
    categoryLabel: 'Sắp xếp PDF',
    badge: 'Phổ biến',
    available: true,
    iconName: 'split',
    iconBg: 'bg-orange-50',
    iconText: 'text-orange-600',
    hoverBorder: 'hover:border-orange-300',
    keywords: ['cat', 'tach', 'split', 'extract', 'trich xuat', 'khoang trang'],
    highlights: ['Chia khoảng trực quan', 'Trích xuất trang', 'Xuất ZIP tiện lợi'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'organize',
    slug: 'sap-xep-pdf',
    route: '/sap-xep-pdf',
    name: 'Tổ chức & Xoay/Xóa trang',
    shortName: 'Tổ chức trang',
    description:
      'Sắp xếp lại vị trí từng trang, xoay ngang/dọc 90°, nhân bản hoặc xóa bỏ trang thừa chỉ bằng vài cú kéo thả.',
    category: 'organize',
    categoryLabel: 'Sắp xếp PDF',
    badge: 'Mới',
    available: true,
    iconName: 'organize',
    iconBg: 'bg-indigo-50',
    iconText: 'text-indigo-600',
    hoverBorder: 'hover:border-indigo-300',
    keywords: ['to chuc', 'sap xep', 'xoay', 'xoa trang', 'nhan ban', 'rotate', 'organize'],
    highlights: ['Kéo thả từng trang', 'Xoay 90° linh hoạt', 'Nhân bản & xóa trang'],
    supportsMultiFile: true,
    acceptsPdf: true,
  },
  {
    id: 'compress',
    slug: 'nen-pdf',
    route: '/nen-pdf',
    name: 'Nén PDF',
    shortName: 'Nén PDF',
    description:
      'Giảm dung lượng tệp PDF hiệu quả với 3 mức nén thông minh để dễ dàng gửi qua Zalo, Email mà vẫn rõ nét.',
    category: 'optimize',
    categoryLabel: 'Tối ưu PDF',
    badge: 'Mới',
    available: true,
    iconName: 'compress',
    iconBg: 'bg-emerald-50',
    iconText: 'text-emerald-600',
    hoverBorder: 'hover:border-emerald-300',
    keywords: ['nen', 'giam dung luong', 'compress', 'toi uu', 'zalo', 'email'],
    highlights: ['3 mức độ nén', 'So sánh trước/sau', '100% trên trình duyệt'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  // --- CHUYỂN SANG PDF (5 tools) ---
  {
    id: 'image-to-pdf',
    slug: 'anh-sang-pdf',
    route: '/anh-sang-pdf',
    name: 'JPG sang PDF',
    shortName: 'JPG sang PDF',
    description:
      'Chuyển nhiều ảnh JPG, PNG, WEBP thành PDF với xem trước khổ giấy A4/Letter, hướng và lề trang trực tiếp.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'to-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'to-pdf',
    iconBg: 'bg-amber-50',
    iconText: 'text-amber-600',
    hoverBorder: 'hover:border-amber-300',
    keywords: ['anh sang pdf', 'jpg sang pdf', 'png sang pdf', 'webp', 'chuyen doi'],
    highlights: ['JPG, PNG, WEBP', 'Xem trước lề & khổ giấy', 'Kéo thả sắp xếp'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
  {
    id: 'word-to-pdf',
    slug: 'word-sang-pdf',
    route: '/word-sang-pdf',
    name: 'WORD sang PDF',
    shortName: 'WORD sang PDF',
    description:
      'Chuyển tệp Microsoft Word (.docx) sang PDF chuyên nghiệp với bản xem trước trực quan và tùy chỉnh khổ giấy.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'to-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'word-to-pdf',
    iconBg: 'bg-blue-50',
    iconText: 'text-blue-600',
    hoverBorder: 'hover:border-blue-300',
    keywords: ['word sang pdf', 'docx to pdf', 'chuyen doi', 'convert'],
    highlights: ['Đọc tệp .DOCX', 'Tùy chỉnh A4/Letter', 'Giữ nguyên bảng biểu'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
  {
    id: 'pptx-to-pdf',
    slug: 'powerpoint-sang-pdf',
    route: '/powerpoint-sang-pdf',
    name: 'POWERPOINT sang PDF',
    shortName: 'POWERPOINT sang PDF',
    description:
      'Đọc cấu trúc .PPTX, trích xuất tiêu đề, nội dung và hình ảnh từng slide để xuất thành tài liệu PDF sắc nét.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'to-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'pptx',
    iconBg: 'bg-orange-50',
    iconText: 'text-orange-600',
    hoverBorder: 'hover:border-orange-300',
    keywords: ['powerpoint sang pdf', 'pptx to pdf', 'slide', 'thuyet trinh'],
    highlights: ['Đọc tệp .PPTX', 'Xem trước từng slide', 'Xuất 16:9 hoặc A4'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
  {
    id: 'excel-to-pdf',
    slug: 'excel-sang-pdf',
    route: '/excel-sang-pdf',
    name: 'EXCEL sang PDF',
    shortName: 'EXCEL sang PDF',
    description:
      'Đọc các sheet Excel (.xlsx, .xls, .csv), xem trước dạng bảng tính sạch sẽ và xuất ra file PDF vừa khít trang.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'to-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'excel',
    iconBg: 'bg-emerald-50',
    iconText: 'text-emerald-600',
    hoverBorder: 'hover:border-emerald-300',
    keywords: ['excel sang pdf', 'xlsx', 'xls', 'csv', 'bang tinh'],
    highlights: ['Hỗ trợ .XLSX/.CSV', 'Vừa khít chiều rộng', 'Dọc hoặc Ngang'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
  {
    id: 'html-to-pdf',
    slug: 'html-sang-pdf',
    route: '/html-sang-pdf',
    name: 'HTML sang PDF',
    shortName: 'HTML sang PDF',
    description:
      'Dán mã nguồn HTML/CSS hoặc tải tệp .html với khung xem trước trực tiếp và xuất ra PDF giữ nguyên định dạng.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'to-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'html',
    iconBg: 'bg-amber-50',
    iconText: 'text-amber-600',
    hoverBorder: 'hover:border-amber-300',
    keywords: ['html sang pdf', 'css', 'web to pdf', 'hoa don html'],
    highlights: ['Dán code hoặc tải .HTML', 'Live Preview tức thì', 'Giữ nguyên CSS'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
  // --- CHUYỂN ĐỔI TỪ PDF (5 tools) ---
  {
    id: 'pdf-to-image',
    slug: 'pdf-sang-anh',
    route: '/pdf-sang-anh',
    name: 'PDF sang JPG',
    shortName: 'PDF sang JPG',
    description:
      'Xuất từng trang hoặc toàn bộ PDF thành ảnh JPG/PNG sắc nét 150–300 DPI và đóng gói ZIP tải nhanh.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'from-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'image',
    iconBg: 'bg-amber-50',
    iconText: 'text-amber-600',
    hoverBorder: 'hover:border-amber-300',
    keywords: ['anh', 'png', 'jpg', 'image', 'chuyen doi', 'pdf sang anh', 'pdf sang jpg'],
    highlights: ['JPG & PNG', '150 / 300 DPI', 'Xuất ZIP tiện lợi'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'pdf-to-word',
    slug: 'pdf-sang-word',
    route: '/pdf-sang-word',
    name: 'PDF sang WORD',
    shortName: 'PDF sang WORD',
    description:
      'Trích xuất văn bản theo từng trang và đoạn văn chuẩn xác để tạo tệp Word (.docx) chỉnh sửa được ngay.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'from-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'word',
    iconBg: 'bg-blue-50',
    iconText: 'text-blue-600',
    hoverBorder: 'hover:border-blue-300',
    keywords: ['word', 'docx', 'chuyen doi', 'convert', 'pdf sang word'],
    highlights: ['Xem trước văn bản', 'Giữ cấu trúc trang', 'Xuất .DOCX thật'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'pdf-to-pptx',
    slug: 'pdf-sang-powerpoint',
    route: '/pdf-sang-powerpoint',
    name: 'PDF sang POWERPOINT',
    shortName: 'PDF sang POWERPOINT',
    description:
      'Chuyển đổi từng trang PDF thành slide PowerPoint (.pptx) hoàn chỉnh, giữ nguyên hình ảnh hoặc trích xuất văn bản.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'from-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'pptx',
    iconBg: 'bg-orange-50',
    iconText: 'text-orange-600',
    hoverBorder: 'hover:border-orange-300',
    keywords: ['pdf sang powerpoint', 'pdf to pptx', 'slide', 'thuyet trinh'],
    highlights: ['Tạo tệp .PPTX thật', 'Tỷ lệ 16:9 & 4:3', 'Giữ bố cục hoặc chữ'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'pdf-to-excel',
    slug: 'pdf-sang-excel',
    route: '/pdf-sang-excel',
    name: 'PDF sang EXCEL',
    shortName: 'PDF sang EXCEL',
    description:
      'Phân tích tọa độ X/Y để gom nhóm hàng và cột bảng biểu từ PDF thành tệp bảng tính .XLSX chỉnh sửa được.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'from-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'excel',
    iconBg: 'bg-emerald-50',
    iconText: 'text-emerald-600',
    hoverBorder: 'hover:border-emerald-300',
    keywords: ['pdf sang excel', 'pdf to xlsx', 'bang tinh', 'bang bieu'],
    highlights: ['Xem trước bảng tính', 'Xuất .XLSX thật', 'Tách/gộp sheet'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'pdf-to-pdfa',
    slug: 'pdf-sang-pdfa',
    route: '/pdf-sang-pdfa',
    name: 'PDF sang PDF/A',
    shortName: 'PDF sang PDF/A',
    description:
      'Chuẩn hóa tệp PDF sang định dạng lưu trữ dài hạn ISO 19005 (PDF/A-1b, 2b, 3b) kèm XMP Metadata hợp lệ.',
    category: 'convert',
    categoryLabel: 'Chuyển đổi PDF',
    convertGroup: 'from-pdf',
    badge: 'Mới',
    available: true,
    iconName: 'pdfa',
    iconBg: 'bg-indigo-100',
    iconText: 'text-indigo-800',
    hoverBorder: 'hover:border-indigo-300',
    keywords: ['pdf/a', 'pdfa', 'iso 19005', 'luu tru', 'pdf sang pdf/a'],
    highlights: ['PDF/A-1b, 2b, 3b', 'Nhúng XMP Metadata', 'Chuẩn lưu trữ ISO'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'page-numbers',
    slug: 'danh-so-trang',
    route: '/danh-so-trang',
    name: 'Đánh số trang PDF',
    shortName: 'Đánh số trang',
    description:
      'Chèn số trang tự động với lưới vị trí 9 ô trực quan, chế độ trang sách đối diện và định dạng linh hoạt.',
    category: 'security',
    categoryLabel: 'Bảo mật & Chỉnh sửa',
    badge: 'Mới',
    available: true,
    iconName: 'page-numbers',
    iconBg: 'bg-violet-50',
    iconText: 'text-violet-600',
    hoverBorder: 'hover:border-violet-300',
    keywords: ['danh so trang', 'page numbers', 'chinh sua', 'trang sach'],
    highlights: ['Lưới vị trí 9 ô', 'Trang đơn / đối diện', 'Xem trước trực tiếp'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'watermark-pdf',
    slug: 'chen-watermark',
    route: '/chen-watermark',
    name: 'Chèn Watermark',
    shortName: 'Watermark',
    description:
      'Đóng dấu bản quyền chữ hoặc Logo lên toàn bộ các trang PDF, tùy chỉnh góc xoay, độ mờ và lưới lặp lại.',
    category: 'security',
    categoryLabel: 'Bảo mật & Chỉnh sửa',
    badge: 'Mới',
    available: true,
    iconName: 'watermark',
    iconBg: 'bg-pink-50',
    iconText: 'text-pink-600',
    hoverBorder: 'hover:border-pink-300',
    keywords: ['watermark', 'dong dau', 'ban quyen', 'logo'],
    highlights: ['Chữ & Logo PNG', 'Điều chỉnh Opacity', 'Lặp lưới toàn trang'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'sign-pdf',
    slug: 'ky-ten-pdf',
    route: '/ky-ten-pdf',
    name: 'Ký tên & Chèn chữ ký PDF',
    shortName: 'Ký tên PDF',
    description:
      'Vẽ tay chữ ký, tạo chữ ký nghệ thuật hoặc tải ảnh lọc nền trắng, kéo thả và chỉnh kích thước trực tiếp lên PDF.',
    category: 'security',
    categoryLabel: 'Bảo mật & Chỉnh sửa',
    badge: 'Mới',
    available: true,
    iconName: 'sign',
    iconBg: 'bg-rose-50',
    iconText: 'text-[#E5322D]',
    hoverBorder: 'hover:border-rose-300',
    keywords: ['ky ten', 'chu ky', 'sign', 'signature', 'ky so'],
    highlights: ['3 cách tạo chữ ký', 'Kéo thả & resize', 'Tự lọc nền trắng'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  {
    id: 'protect-pdf',
    slug: 'bao-ve-pdf',
    route: '/bao-ve-pdf',
    name: 'Bảo vệ PDF bằng mật khẩu',
    shortName: 'Bảo vệ PDF',
    description:
      'Khóa tài liệu PDF quan trọng bằng mật khẩu mở tệp kèm kiểm soát quyền in ấn, sao chép và chỉnh sửa.',
    category: 'security',
    categoryLabel: 'Bảo mật & Chỉnh sửa',
    badge: 'Mới',
    available: true,
    iconName: 'lock',
    iconBg: 'bg-teal-50',
    iconText: 'text-teal-600',
    hoverBorder: 'hover:border-teal-300',
    keywords: ['mat khau', 'bao mat', 'khoa', 'password', 'protect', 'bao ve pdf'],
    highlights: ['Đo độ mạnh mật khẩu', 'Khóa quyền in/copy', 'Mã hóa cục bộ'],
    supportsMultiFile: false,
    acceptsPdf: true,
  },
  // --- CHỈNH SỬA ẢNH / IMAGE STUDIO (3 tools) ---
  {
    id: 'sharpen-image',
    slug: 'lam-net-anh',
    route: '/lam-net-anh',
    name: 'Làm nét ảnh',
    shortName: 'Làm nét ảnh',
    description:
      'Khử mờ, tăng độ sắc nét chi tiết, khử nhiễu và nâng độ phân giải 2x cho ảnh tài liệu, sản phẩm hoặc chân dung.',
    category: 'image-studio',
    categoryLabel: 'Chỉnh sửa ảnh',
    badge: 'AI Mới',
    available: true,
    iconName: 'sharpen',
    iconBg: 'bg-sky-50',
    iconText: 'text-sky-600',
    hoverBorder: 'hover:border-sky-300',
    keywords: ['lam net', 'khu mo', 'sharpen', 'anh mo', 'upscale', 'chinh sua anh'],
    highlights: ['Unsharp Mask 3x3', 'So sánh Trước/Sau', 'Phóng to 2x'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
  {
    id: 'remove-bg',
    slug: 'xoa-nen-anh',
    route: '/xoa-nen-anh',
    name: 'Xóa nền ảnh',
    shortName: 'Xóa nền ảnh',
    description:
      'AI tự động tách sạch chủ thể khỏi phông nền thành PNG trong suốt hoặc đổi nhanh nền trắng, nền xanh làm ảnh thẻ.',
    category: 'image-studio',
    categoryLabel: 'Chỉnh sửa ảnh',
    badge: 'AI Mới',
    available: true,
    iconName: 'remove-bg',
    iconBg: 'bg-fuchsia-50',
    iconText: 'text-fuchsia-600',
    hoverBorder: 'hover:border-fuchsia-300',
    keywords: ['xoa nen', 'tach nen', 'remove background', 'png trong suot', 'anh the'],
    highlights: ['AI chạy trình duyệt', 'Đổi nền tức thì', 'Làm mượt viền'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
  {
    id: 'bold-signature',
    slug: 'lam-dam-chu-ky',
    route: '/lam-dam-chu-ky',
    name: 'Làm đậm chữ ký',
    shortName: 'Làm đậm chữ ký',
    description:
      'Tách sạch nền giấy nháp, làm đậm nét mực và đổi màu xanh/đen/đỏ thành PNG trong suốt để ký ngay vào hợp đồng PDF.',
    category: 'image-studio',
    categoryLabel: 'Chỉnh sửa ảnh',
    badge: 'Tiện ích',
    available: true,
    iconName: 'signature-bold',
    iconBg: 'bg-rose-50',
    iconText: 'text-[#E5322D]',
    hoverBorder: 'hover:border-rose-300',
    keywords: ['lam dam chu ky', 'tach nen chu ky', 'chu ky giay', 'ky ten'],
    highlights: ['Lọc nền giấy sạch', 'Đổi màu mực', 'Dùng ngay ký PDF'],
    supportsMultiFile: false,
    acceptsPdf: false,
  },
];

export const LIVE_TOOLS = PDF_TOOLS.filter((t) => t.available);

export function normalizeVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function matchesToolQuery(tool: ToolDefinition, query: string): boolean {
  const q = normalizeVietnamese(query);
  if (!q) return true;

  const haystack = [
    tool.name,
    tool.shortName,
    tool.description,
    tool.categoryLabel,
    ...tool.keywords,
  ]
    .map(normalizeVietnamese)
    .join(' ');

  return haystack.includes(q);
}
