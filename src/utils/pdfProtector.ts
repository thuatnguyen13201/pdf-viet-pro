import { jsPDF } from 'jspdf';
import { loadPdfProxy } from './pdfRenderer';

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3;
  label: 'Chưa nhập' | 'Yếu' | 'Trung bình' | 'Mạnh';
  checks: {
    minLength: boolean;
    hasCase: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export interface ProtectPermissions {
  allowPrint: boolean;
  allowCopy: boolean;
  allowModify: boolean;
}

export interface ProtectPdfResult {
  name: string;
  pageCount: number;
  size: number;
  bytes: Uint8Array;
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const checks = {
    minLength: password.length >= 8,
    hasCase: /[a-z]/.test(password) && /[A-Z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { score: 0, label: 'Chưa nhập', checks };
  }

  const passed = Object.values(checks).filter(Boolean).length;
  if (password.length < 6 || passed <= 1) {
    return { score: 1, label: 'Yếu', checks };
  }
  if (passed <= 2) {
    return { score: 2, label: 'Trung bình', checks };
  }
  return { score: 3, label: 'Mạnh', checks };
}

export async function protectPdfWithPassword(
  sourceBytes: Uint8Array,
  baseName: string,
  password: string,
  permissions: ProtectPermissions,
  onProgress: (percent: number, statusText: string) => void
): Promise<ProtectPdfResult> {
  onProgress(6, 'Đang khởi tạo bộ mã hóa PDF...');
  const proxy = await loadPdfProxy(sourceBytes);

  try {
    const totalPages = proxy.numPages;
    const userPermissions: Array<'print' | 'modify' | 'copy' | 'annot-forms'> = [];
    if (permissions.allowPrint) userPermissions.push('print');
    if (permissions.allowCopy) userPermissions.push('copy');
    if (permissions.allowModify) {
      userPermissions.push('modify', 'annot-forms');
    }

    let doc: jsPDF | null = null;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const pct = Math.min(92, Math.round(10 + (pageNum / totalPages) * 80));
      onProgress(pct, `Đang mã hóa trang ${pageNum}/${totalPages}...`);

      const page = await proxy.getPage(pageNum);
      const ptViewport = page.getViewport({ scale: 1 });
      const renderScale = 2;
      const renderViewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không thể khởi tạo Canvas mã hóa trang PDF');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

      const pageW = ptViewport.width;
      const pageH = ptViewport.height;
      const orientation = pageW > pageH ? 'landscape' : 'portrait';

      if (!doc) {
        doc = new jsPDF({
          orientation,
          unit: 'pt',
          format: [pageW, pageH],
          encryption: {
            userPassword: password,
            ownerPassword: `${password}_PDFVIETPRO_OWNER`,
            userPermissions,
          },
        });
      } else {
        doc.addPage([pageW, pageH], orientation);
      }

      doc.addImage(dataUrl, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');

      canvas.width = 0;
      canvas.height = 0;
      await new Promise((r) => setTimeout(r, 12));
    }

    if (!doc) {
      throw new Error('Không thể tạo tệp PDF được bảo vệ.');
    }

    onProgress(96, 'Đang đóng gói tệp PDF được mã hóa...');
    const arrayBuffer = doc.output('arraybuffer');
    const bytes = new Uint8Array(arrayBuffer);

    onProgress(100, 'Bảo vệ PDF bằng mật khẩu hoàn tất!');
    await new Promise((r) => setTimeout(r, 180));

    const cleanBase = baseName.replace(/\.pdf$/i, '').trim() || 'Tai_lieu';
    return {
      name: `${cleanBase}_Da_Bao_Ve.pdf`,
      pageCount: totalPages,
      size: bytes.byteLength,
      bytes,
    };
  } finally {
    await proxy.destroy().catch(() => {});
  }
}
