import { useEffect } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { SystemConfigProvider, useSystemConfig } from './context/SystemConfigContext';
import { AuthProvider } from './context/AuthContext';
import { PendingFileProvider } from './context/PendingFileContext';
import { Navbar } from './components/Navbar';
import { ToolGuard } from './components/ToolGuard';
import { AuthModal } from './components/AuthModal';
import { AccountModal } from './components/AccountModal';
import { LimitAlertModal } from './components/LimitAlertModal';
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
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SharpenImagePage } from './pages/SharpenImagePage';
import { RemoveBgPage } from './pages/RemoveBgPage';
import { BoldSignaturePage } from './pages/BoldSignaturePage';

const ROUTE_PREFIXES: Record<string, string> = {
  '/': 'Bộ công cụ xử lý PDF chuyên nghiệp trực tuyến',
  '/gop-pdf': 'Gộp PDF trực tuyến',
  '/cat-pdf': 'Cắt & Tách file PDF trực tuyến',
  '/sap-xep-pdf': 'Tổ chức & Xoay/Xóa trang PDF',
  '/nen-pdf': 'Nén & Giảm dung lượng PDF',
  '/pdf-sang-anh': 'PDF sang JPG / PNG',
  '/anh-sang-pdf': 'JPG / PNG sang PDF',
  '/pdf-sang-word': 'PDF sang WORD (.DOCX)',
  '/word-sang-pdf': 'WORD (.DOCX) sang PDF',
  '/powerpoint-sang-pdf': 'POWERPOINT (.PPTX) sang PDF',
  '/excel-sang-pdf': 'EXCEL sang PDF',
  '/html-sang-pdf': 'HTML sang PDF',
  '/pdf-sang-powerpoint': 'PDF sang POWERPOINT (.PPTX)',
  '/pdf-sang-excel': 'PDF sang EXCEL (.XLSX)',
  '/pdf-sang-pdfa': 'PDF sang PDF/A',
  '/danh-so-trang': 'Đánh số trang PDF',
  '/chen-watermark': 'Chèn Watermark bản quyền PDF',
  '/ky-ten-pdf': 'Ký tên & Chèn chữ ký PDF',
  '/bao-ve-pdf': 'Bảo vệ PDF bằng mật khẩu',
  '/chuyen-doi-pdf': 'Chuyển đổi PDF',
  '/bao-mat-pdf': 'Chỉnh sửa & Bảo mật PDF',
  '/admin': 'Bảng điều khiển Quản trị viên',
  '/dat-lai-mat-khau': 'Đặt lại mật khẩu mới',
  '/lam-net-anh': 'Làm nét & Khôi phục ảnh',
  '/xoa-nen-anh': 'Xóa nền ảnh bằng AI',
  '/lam-dam-chu-ky': 'Làm đậm & Tách nền chữ ký',
};

function RouteTitleUpdater() {
  const location = useLocation();
  const { config } = useSystemConfig();
  const siteName = config.siteSettings.siteName.trim() || 'PDF VIỆT PRO';

  useEffect(() => {
    const prefix = ROUTE_PREFIXES[location.pathname];
    document.title = prefix
      ? location.pathname === '/'
        ? `${siteName} — ${prefix}`
        : `${prefix} — ${siteName}`
      : `${siteName} — Bộ công cụ PDF trực tuyến`;
  }, [location.pathname, siteName]);

  return null;
}

export function App() {
  return (
    <BrowserRouter>
      <SystemConfigProvider>
        <AuthProvider>
          <RouteTitleUpdater />
          <PendingFileProvider>
            <div className="min-h-screen bg-white text-slate-900">
              <Navbar />
              <main>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route
                    path="/gop-pdf"
                    element={
                      <ToolGuard toolId="merge">
                        <MergePdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/cat-pdf"
                    element={
                      <ToolGuard toolId="split">
                        <SplitPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/sap-xep-pdf"
                    element={
                      <ToolGuard toolId="organize">
                        <OrganizePdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/nen-pdf"
                    element={
                      <ToolGuard toolId="compress">
                        <CompressPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/pdf-sang-anh"
                    element={
                      <ToolGuard toolId="pdf-to-image">
                        <PdfToImagePage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/anh-sang-pdf"
                    element={
                      <ToolGuard toolId="image-to-pdf">
                        <ImageToPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/pdf-sang-word"
                    element={
                      <ToolGuard toolId="pdf-to-word">
                        <PdfToWordPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/word-sang-pdf"
                    element={
                      <ToolGuard toolId="word-to-pdf">
                        <WordToPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/powerpoint-sang-pdf"
                    element={
                      <ToolGuard toolId="pptx-to-pdf">
                        <PowerPointToPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/excel-sang-pdf"
                    element={
                      <ToolGuard toolId="excel-to-pdf">
                        <ExcelToPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/html-sang-pdf"
                    element={
                      <ToolGuard toolId="html-to-pdf">
                        <HtmlToPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/pdf-sang-powerpoint"
                    element={
                      <ToolGuard toolId="pdf-to-pptx">
                        <PdfToPptxPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/pdf-sang-excel"
                    element={
                      <ToolGuard toolId="pdf-to-excel">
                        <PdfToExcelPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/pdf-sang-pdfa"
                    element={
                      <ToolGuard toolId="pdf-to-pdfa">
                        <PdfToPdfaPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/danh-so-trang"
                    element={
                      <ToolGuard toolId="page-numbers">
                        <PageNumbersPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/chen-watermark"
                    element={
                      <ToolGuard toolId="watermark-pdf">
                        <WatermarkPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/ky-ten-pdf"
                    element={
                      <ToolGuard toolId="sign-pdf">
                        <SignPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/bao-ve-pdf"
                    element={
                      <ToolGuard toolId="protect-pdf">
                        <ProtectPdfPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/lam-net-anh"
                    element={
                      <ToolGuard toolId="sharpen-image">
                        <SharpenImagePage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/xoa-nen-anh"
                    element={
                      <ToolGuard toolId="remove-bg">
                        <RemoveBgPage />
                      </ToolGuard>
                    }
                  />
                  <Route
                    path="/lam-dam-chu-ky"
                    element={
                      <ToolGuard toolId="bold-signature">
                        <BoldSignaturePage />
                      </ToolGuard>
                    }
                  />
                  <Route path="/chuyen-doi-pdf" element={<ConvertHubPage />} />
                  <Route path="/bao-mat-pdf" element={<SecurityHubPage />} />
                  <Route path="/admin" element={<AdminDashboardPage />} />
                  <Route
                    path="/dat-lai-mat-khau"
                    element={<ResetPasswordPage />}
                  />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </main>
              <AuthModal />
              <AccountModal />
              <LimitAlertModal />
            </div>
          </PendingFileProvider>
        </AuthProvider>
      </SystemConfigProvider>
    </BrowserRouter>
  );
}

export default App;
