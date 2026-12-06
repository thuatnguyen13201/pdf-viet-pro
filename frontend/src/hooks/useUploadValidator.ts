"use client";

import { useCallback, useEffect, useState } from "react";
import { useSessionState } from "@/hooks/useGuestSession";
import { toolService } from "@/services/toolService";
import type { ToolItem } from "@/types";

const ALLOWED_IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp"];
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export interface UploadValidationResult {
  valid: boolean;
  error?: string;
  maxSizeMb: number;
  tool?: ToolItem;
}

export function useUploadValidator(toolSlug: string) {
  const { user, loading: sessionLoading } = useSessionState();
  const [toolConfig, setToolConfig] = useState<ToolItem | null>(null);
  const [globalMaxMb, setGlobalMaxMb] = useState<number>(50);
  const [loadingConfig, setLoadingConfig] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    toolService
      .getCatalog()
      .then((catalog) => {
        if (!active) return;
        setGlobalMaxMb(catalog.max_upload_size_mb ?? 50);
        for (const cat of catalog.categories) {
          const found = cat.tools.find((t) => t.slug === toolSlug);
          if (found) {
            setToolConfig(found);
            break;
          }
        }
      })
      .catch(() => {
        // Fallback giữ nguyên cấu hình mặc định nếu mất kết nối tạm thời
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [toolSlug]);

  const effectiveMaxMb = toolConfig?.max_file_size_mb ?? globalMaxMb;

  const accessError = (() => {
    if (loadingConfig || sessionLoading || !toolConfig) return null;
    if (toolConfig.status === "maintenance") {
      return `Công cụ "${toolConfig.name}" hiện đang tạm bảo trì theo cấu hình Quản trị viên.`;
    }
    if (toolConfig.status === "planned") {
      return `Công cụ "${toolConfig.name}" hiện đang tạm tắt bởi Quản trị viên.`;
    }
    if (!toolConfig.is_guest_allowed && !user) {
      return `Công cụ "${toolConfig.name}" chỉ dành cho Thành viên đã đăng nhập. Vui lòng đăng nhập để sử dụng.`;
    }
    return null;
  })();

  const validateImageFile = useCallback(
    async (file: File): Promise<UploadValidationResult> => {
      if (accessError) {
        return {
          valid: false,
          error: accessError,
          maxSizeMb: effectiveMaxMb,
          tool: toolConfig || undefined,
        };
      }

      const lower = file.name.toLowerCase();
      const hasAllowedExt = ALLOWED_IMAGE_EXTS.some((ext) => lower.endsWith(ext));
      const hasAllowedMime = !file.type || ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase());
      if (!hasAllowedExt || !hasAllowedMime) {
        return {
          valid: false,
          error: "Định dạng ảnh không hợp lệ. Vui lòng chọn tệp .JPG, .JPEG, .PNG hoặc .WEBP.",
          maxSizeMb: effectiveMaxMb,
          tool: toolConfig || undefined,
        };
      }

      if (file.size <= 0) {
        return {
          valid: false,
          error: "Tệp ảnh bị rỗng (0 byte). Vui lòng chọn ảnh khác.",
          maxSizeMb: effectiveMaxMb,
          tool: toolConfig || undefined,
        };
      }

      const maxBytes = effectiveMaxMb * 1024 * 1024;
      if (file.size > maxBytes) {
        return {
          valid: false,
          error: `Dung lượng ảnh (${(file.size / (1024 * 1024)).toFixed(
            1
          )} MB) vượt quá giới hạn ${effectiveMaxMb} MB do Quản trị viên quy định.`,
          maxSizeMb: effectiveMaxMb,
          tool: toolConfig || undefined,
        };
      }

      // Kiểm tra ảnh có bị hỏng hay giả mạo phần mở rộng không
      try {
        const bitmap = await createImageBitmap(file);
        bitmap.close();
      } catch {
        return {
          valid: false,
          error: `Không thể giải mã tệp ảnh "${file.name}". Tệp có thể bị hỏng hoặc sai định dạng.`,
          maxSizeMb: effectiveMaxMb,
          tool: toolConfig || undefined,
        };
      }

      return {
        valid: true,
        maxSizeMb: effectiveMaxMb,
        tool: toolConfig || undefined,
      };
    },
    [accessError, effectiveMaxMb, toolConfig]
  );

  return {
    toolConfig,
    effectiveMaxMb,
    loadingConfig,
    accessError,
    validateImageFile,
  };
}
