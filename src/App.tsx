import { useEffect } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { PendingFileProvider } from './context/PendingFileContext';
import { Navbar } from './components/Navbar';
import { HomePage } from './pages/HomePage';
import { SplitPdfPage } from './pages/SplitPdfPage';
import { MergePdfPage } from './pages/MergePdfPage';
import { OrganizePdfPage } from './pages/OrganizePdfPage';
import { CompressPdfPage } from './pages/CompressPdfPage';
import { PdfToImagePage } from './pages/PdfToImagePage';
import { ImageToPdfPage } from './pages/ImageToPdfPage';
import { PdfToWordPage } from './pages/PdfToWordPage';
import { WordToPdfPage } from './pages/WordToPdfPage';
import { PowerPointToPdfPage } from './pages/PowerPointToPdfPage';
import { ExcelToPdfPage } from './pages/ExcelToPdfPage';
import { HtmlToPdfPage } from './pages/HtmlToPdfPage';
import { PdfToPptxPage } from './pages/PdfToPptxPage';
import { PdfToExcelPage } from './pages/PdfToExcelPage';
import { PdfToPdfaPage } from './pages/PdfToPdfaPage';
import { PageNumbersPage } from './pages/PageNumbersPage';
import { WatermarkPdfPage } from './pages/WatermarkPdfPage';
import { SignPdfPage } from './pages/SignPdfPage';
import { ProtectPdfPage } from './pages/ProtectPdfPage';
import { ConvertHubPage } from './pages/ConvertHubPage';
import { SecurityHubPage } from './pages/SecurityHubPage';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'PDF VIỆT PRO — Bộ công cụ xử lý PDF chuyên nghiệp trực tuyến',
  '/gop-pdf': 'Gộp PDF trực tuyến — PDF VIỆT PRO',
  '/cat-pdf': 'Cắt & Tách file PDF trực tuyến — PDF VIỆT PRO',
  '/sap-xep-pdf': 'Tổ chức & Xoay/Xóa trang PDF — PDF VIỆT PRO',
  '/nen-pdf': 'Nén & Giảm dung lượng PDF — PDF VIỆT PRO',
  '/pdf-sang-anh': 'PDF sang JPG / PNG — PDF VIỆT PRO',
  '/anh-sang-pdf': 'JPG / PNG sang PDF — PDF VIỆT PRO',
  '/pdf-sang-word': 'PDF sang WORD (.DOCX) — PDF VIỆT PRO',
  '/word-sang-pdf': 'WORD (.DOCX) sang PDF — PDF VIỆT PRO',
  '/powerpoint-sang-pdf': 'POWERPOINT (.PPTX) sang PDF — PDF VIỆT PRO',
  '/excel-sang-pdf': 'EXCEL sang PDF — PDF VIỆT PRO',
  '/html-sang-pdf': 'HTML sang PDF — PDF VIỆT PRO',
  '/pdf-sang-powerpoint': 'PDF sang POWERPOINT (.PPTX) — PDF VIỆT PRO',
  '/pdf-sang-excel': 'PDF sang EXCEL (.XLSX) — PDF VIỆT PRO',
  '/pdf-sang-pdfa': 'PDF sang PDF/A — PDF VIỆT PRO',
  '/danh-so-trang': 'Đánh số trang PDF — PDF VIỆT PRO',
  '/chen-watermark': 'Chèn Watermark bản quyền PDF — PDF VIỆT PRO',
  '/ky-ten-pdf': 'Ký tên & Chèn chữ ký PDF — PDF VIỆT PRO',
  '/bao-ve-pdf': 'Bảo vệ PDF bằng mật khẩu — PDF VIỆT PRO',
  '/chuyen-doi-pdf': 'Chuyển đổi PDF — PDF VIỆT PRO',
  '/bao-mat-pdf': 'Chỉnh sửa & Bảo mật PDF — PDF VIỆT PRO',
};

function RouteTitleUpdater() {
  const location = useLocation();
  useEffect(() => {
    document.title =
      ROUTE_TITLES[location.pathname] ??
      'PDF VIỆT PRO — Bộ công cụ PDF trực tuyến';
  }, [location.pathname]);
  return null;
}

export function App() {
  return (
    <BrowserRouter>
      <RouteTitleUpdater />
      <PendingFileProvider>
        <div className="min-h-screen bg-white text-slate-900">
          <Navbar />
          <main>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/gop-pdf" element={<MergePdfPage />} />
              <Route path="/cat-pdf" element={<SplitPdfPage />} />
              <Route path="/sap-xep-pdf" element={<OrganizePdfPage />} />
              <Route path="/nen-pdf" element={<CompressPdfPage />} />
              <Route path="/pdf-sang-anh" element={<PdfToImagePage />} />
              <Route path="/anh-sang-pdf" element={<ImageToPdfPage />} />
              <Route path="/pdf-sang-word" element={<PdfToWordPage />} />
              <Route path="/word-sang-pdf" element={<WordToPdfPage />} />
              <Route path="/powerpoint-sang-pdf" element={<PowerPointToPdfPage />} />
              <Route path="/excel-sang-pdf" element={<ExcelToPdfPage />} />
              <Route path="/html-sang-pdf" element={<HtmlToPdfPage />} />
              <Route path="/pdf-sang-powerpoint" element={<PdfToPptxPage />} />
              <Route path="/pdf-sang-excel" element={<PdfToExcelPage />} />
              <Route path="/pdf-sang-pdfa" element={<PdfToPdfaPage />} />
              <Route path="/danh-so-trang" element={<PageNumbersPage />} />
              <Route path="/chen-watermark" element={<WatermarkPdfPage />} />
              <Route path="/ky-ten-pdf" element={<SignPdfPage />} />
              <Route path="/bao-ve-pdf" element={<ProtectPdfPage />} />
              <Route path="/chuyen-doi-pdf" element={<ConvertHubPage />} />
              <Route path="/bao-mat-pdf" element={<SecurityHubPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </PendingFileProvider>
    </BrowserRouter>
  );
}

export default App;
