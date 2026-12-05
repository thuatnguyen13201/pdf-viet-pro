import { useCallback, useMemo } from 'react';
import { PDF_TOOLS } from '../data/tools';
import { useAuth } from '../context/AuthContext';
import { useSystemConfig } from '../context/SystemConfigContext';

export interface ValidateFilesOptions {
  existingCount?: number;
  isBatchTool?: boolean;
}

export function useUploadValidator(toolId: string) {
  const { getToolConfig, recordActivity } = useSystemConfig();
  const {
    currentUser,
    role,
    dailyLimit,
    remainingDailyUses,
    activeLimits,
    consumeUsage,
    showLimitAlert,
  } = useAuth();

  const toolMeta = useMemo(
    () => PDF_TOOLS.find((t) => t.id === toolId),
    [toolId]
  );
  const toolName = toolMeta?.name ?? 'Công cụ PDF';
  const toolConfig = getToolConfig(toolId);

  const checkAccessAndQuota = useCallback((): boolean => {
    if (!toolConfig.enabled) {
      showLimitAlert({
        reason: 'maintenance',
        title: `${toolName} đang bảo trì`,
        message: `Quản trị viên tạm thời đặt công cụ "${toolName}" vào chế độ bảo trì để nâng cấp. Vui lòng quay lại sau hoặc chọn công cụ khác.`,
        toolName,
        showAuthCta: false,
      });
      return false;
    }

    if (toolConfig.badge === 'member-only' && role === 'guest') {
      showLimitAlert({
        reason: 'member-only',
        title: 'Công cụ chỉ dành cho Thành viên',
        message: `Quản trị viên đã bật chế độ "Chỉ dành cho Thành viên" cho công cụ ${toolName}. Vui lòng đăng nhập hoặc đăng ký tài khoản miễn phí để tiếp tục.`,
        toolName,
        showAuthCta: true,
      });
      return false;
    }

    if (
      role !== 'admin' &&
      remainingDailyUses !== null &&
      remainingDailyUses <= 0
    ) {
      const roleLabel = role === 'guest' ? 'Khách' : 'Thành viên';
      const extraHint =
        role === 'guest'
          ? ' Vui lòng đăng nhập hoặc đăng ký tài khoản miễn phí để nhận nhiều lượt xử lý hơn mỗi ngày!'
          : ' Hạn mức sẽ tự động làm mới vào ngày mai.';
      showLimitAlert({
        reason: 'daily-quota',
        title: 'Đã hết lượt xử lý hôm nay',
        message: `Tài khoản chế độ ${roleLabel} tối đa ${dailyLimit} lượt/ngày và bạn đã sử dụng hết lượt hôm nay.${extraHint}`,
        toolName,
        showAuthCta: role === 'guest',
      });
      return false;
    }

    return true;
  }, [
    toolConfig.enabled,
    toolConfig.badge,
    toolName,
    role,
    remainingDailyUses,
    dailyLimit,
    showLimitAlert,
  ]);

  const validateFiles = useCallback(
    (files: File[], options?: ValidateFilesOptions): boolean => {
      if (!checkAccessAndQuota()) return false;
      if (files.length === 0) return true;
      if (role === 'admin') return true;

      const existingCount = options?.existingCount ?? 0;
      const totalFilesCount = existingCount + files.length;
      const shouldCheckBatch =
        options?.isBatchTool ||
        Boolean(toolMeta?.supportsMultiFile) ||
        toolId === 'image-to-pdf' ||
        totalFilesCount > 1;

      if (shouldCheckBatch && totalFilesCount > activeLimits.maxFilesPerBatch) {
        const roleLabel = role === 'guest' ? 'Khách' : 'Thành viên';
        showLimitAlert({
          reason: 'batch-count',
          title: 'Vượt quá số lượng tệp tối đa',
          message:
            role === 'guest'
              ? `Chế độ ${roleLabel} chỉ hỗ trợ tối đa ${activeLimits.maxFilesPerBatch} tệp trong 1 lần xử lý (hiện chọn ${totalFilesCount} tệp). Vui lòng đăng nhập để nâng giới hạn lên ${useMemberBatchFallback(activeLimits.maxFilesPerBatch)} hoặc giảm bớt tệp.`
              : `Hạn mức ${roleLabel} hiện cho phép tối đa ${activeLimits.maxFilesPerBatch} tệp mỗi lần xử lý.`,
          toolName,
          showAuthCta: role === 'guest',
        });
        return false;
      }

      const maxBytes = activeLimits.maxFileSizeMB * 1024 * 1024;
      const oversized = files.find((f) => f.size > maxBytes);
      if (oversized) {
        const fileSizeMb = (oversized.size / (1024 * 1024)).toFixed(1);
        const roleLabel = role === 'guest' ? 'Khách' : 'Thành viên';
        showLimitAlert({
          reason: 'file-size',
          title: 'Tệp vượt quá dung lượng cho phép',
          message:
            role === 'guest'
              ? `Tệp "${oversized.name}" (${fileSizeMb} MB) vượt quá giới hạn ${activeLimits.maxFileSizeMB} MB của chế độ ${roleLabel}. Vui lòng đăng nhập để nâng giới hạn dung lượng!`
              : `Tệp "${oversized.name}" (${fileSizeMb} MB) vượt quá giới hạn ${activeLimits.maxFileSizeMB} MB cho phép của tài khoản ${roleLabel}.`,
          toolName,
          showAuthCta: role === 'guest',
        });
        return false;
      }

      return true;
    },
    [
      checkAccessAndQuota,
      role,
      toolMeta?.supportsMultiFile,
      toolId,
      activeLimits.maxFilesPerBatch,
      activeLimits.maxFileSizeMB,
      toolName,
      showLimitAlert,
    ]
  );

  const validatePageCount = useCallback(
    (pageCount: number): boolean => {
      if (role === 'admin') return true;
      if (pageCount > activeLimits.maxPagesPerPdf) {
        const roleLabel = role === 'guest' ? 'Khách' : 'Thành viên';
        showLimitAlert({
          reason: 'page-count',
          title: 'Số trang PDF vượt quá giới hạn',
          message:
            role === 'guest'
              ? `Tài liệu có ${pageCount} trang, vượt quá giới hạn tối đa ${activeLimits.maxPagesPerPdf} trang/tệp của chế độ ${roleLabel}. Vui lòng đăng nhập để mở khóa giới hạn trang cao hơn!`
              : `Tài liệu có ${pageCount} trang, vượt quá giới hạn tối đa ${activeLimits.maxPagesPerPdf} trang/tệp của tài khoản ${roleLabel}.`,
          toolName,
          showAuthCta: role === 'guest',
        });
        return false;
      }
      return true;
    },
    [role, activeLimits.maxPagesPerPdf, toolName, showLimitAlert]
  );

  const validateBeforeProcess = useCallback((): boolean => {
    return checkAccessAndQuota();
  }, [checkAccessAndQuota]);

  const recordSuccess = useCallback(
    (fileName: string, fileSize: number) => {
      consumeUsage();
      recordActivity({
        userId: currentUser?.id ?? null,
        userName: currentUser?.name ?? 'Khách vãng lai',
        userEmail: currentUser?.email ?? null,
        role,
        toolId,
        toolName,
        fileName,
        fileSize: Math.max(0, fileSize),
      });
    },
    [consumeUsage, recordActivity, currentUser, role, toolId, toolName]
  );

  return {
    toolConfig,
    activeLimits,
    role,
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  };
}

function useMemberBatchFallback(currentMax: number): string {
  return currentMax < 30 ? 'nhiều tệp hơn' : `${currentMax} tệp`;
}
