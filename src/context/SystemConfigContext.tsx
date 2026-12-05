import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { PDF_TOOLS, type ToolDefinition } from '../data/tools';
import type {
  ActivityCategory,
  ActivityLog,
  RoleLimits,
  SystemConfig,
  ToolAdminConfig,
  ToolBadgeType,
  UserRole,
} from '../types/auth';

const CONFIG_STORAGE_KEY = 'pdfviet_system_config_v1';
const LOGS_STORAGE_KEY = 'pdfviet_activity_logs_v2';

function buildDefaultToolsConfig(): Record<string, ToolAdminConfig> {
  const map: Record<string, ToolAdminConfig> = {};
  for (const tool of PDF_TOOLS) {
    let badge: ToolBadgeType = 'none';
    if (tool.badge === 'Phổ biến') badge = 'popular';
    else if (tool.badge === 'Mới') badge = 'new';
    map[tool.id] = {
      enabled: tool.available,
      badge,
    };
  }
  return map;
}

export const DEFAULT_GUEST_LIMITS: RoleLimits = {
  maxFileSizeMB: 15,
  maxDailyUses: 3,
  maxPagesPerPdf: 20,
  maxFilesPerBatch: 3,
};

export const DEFAULT_MEMBER_LIMITS: RoleLimits = {
  maxFileSizeMB: 100,
  maxDailyUses: 50,
  maxPagesPerPdf: 500,
  maxFilesPerBatch: 30,
};

export function createDefaultSystemConfig(): SystemConfig {
  return {
    guestLimits: { ...DEFAULT_GUEST_LIMITS },
    memberLimits: { ...DEFAULT_MEMBER_LIMITS },
    siteSettings: {
      siteName: 'PDF VIỆT PRO',
      slogan:
        'Gộp, cắt tách, chuyển đổi, nén và bảo mật tệp PDF siêu tốc ngay trên trình duyệt. Không cần cài đặt, không tải dữ liệu lên máy chủ.',
      bannerEnabled: false,
      bannerText:
        'Chào mừng đến với PDF VIỆT PRO — Đăng ký tài khoản miễn phí để nhận hạn mức 100 MB & 50 lượt xử lý mỗi ngày!',
      bannerTone: 'promo',
    },
    tools: buildDefaultToolsConfig(),
  };
}

function loadLogsFromStorage(): ActivityLog[] {
  try {
    const raw = localStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mergeWithDefaultConfig(raw: unknown): SystemConfig {
  const defaults = createDefaultSystemConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const parsed = raw as Partial<SystemConfig>;

  const mergedTools: Record<string, ToolAdminConfig> = { ...defaults.tools };
  if (parsed.tools && typeof parsed.tools === 'object') {
    for (const [id, toolCfg] of Object.entries(parsed.tools)) {
      if (mergedTools[id] && toolCfg && typeof toolCfg === 'object') {
        mergedTools[id] = {
          enabled:
            typeof toolCfg.enabled === 'boolean'
              ? toolCfg.enabled
              : mergedTools[id].enabled,
          badge:
            toolCfg.badge === 'none' ||
            toolCfg.badge === 'popular' ||
            toolCfg.badge === 'new' ||
            toolCfg.badge === 'member-only'
              ? toolCfg.badge
              : mergedTools[id].badge,
        };
      }
    }
  }

  return {
    guestLimits: {
      ...defaults.guestLimits,
      ...(parsed.guestLimits ?? {}),
    },
    memberLimits: {
      ...defaults.memberLimits,
      ...(parsed.memberLimits ?? {}),
    },
    siteSettings: {
      ...defaults.siteSettings,
      ...(parsed.siteSettings ?? {}),
    },
    tools: mergedTools,
  };
}

function loadConfigFromStorage(): SystemConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return createDefaultSystemConfig();
    return mergeWithDefaultConfig(JSON.parse(raw));
  } catch {
    return createDefaultSystemConfig();
  }
}

export function resolveToolActivityCategory(toolId: string): ActivityCategory {
  if (toolId === 'split') return 'split';
  if (toolId === 'merge') return 'merge';
  if (toolId === 'compress') return 'compress';
  if (toolId === 'organize') return 'organize';
  const found = PDF_TOOLS.find((t) => t.id === toolId);
  if (found?.category === 'security') return 'security';
  return 'convert';
}

export interface RecordActivityInput {
  userId: string | null;
  userName: string;
  userEmail: string | null;
  role: UserRole;
  toolId: string;
  toolName: string;
  fileName: string;
  fileSize: number;
}

interface SystemConfigContextValue {
  config: SystemConfig;
  activityLogs: ActivityLog[];
  updateConfig: (nextConfig: SystemConfig) => void;
  resetConfigToDefaults: () => SystemConfig;
  updateToolConfig: (toolId: string, patch: Partial<ToolAdminConfig>) => void;
  getToolConfig: (toolId: string) => ToolAdminConfig;
  getToolDisplayBadge: (
    tool: ToolDefinition
  ) => { label: string; type: ToolBadgeType } | null;
  recordActivity: (entry: RecordActivityInput) => void;
  clearActivityLogs: () => void;
}

const SystemConfigContext = createContext<SystemConfigContextValue | null>(
  null
);

export function SystemConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<SystemConfig>(loadConfigFromStorage);
  const [activityLogs, setActivityLogs] =
    useState<ActivityLog[]>(loadLogsFromStorage);

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors in sandboxed browsers
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(activityLogs));
    } catch {
      // Ignore storage quota errors
    }
  }, [activityLogs]);

  // Cross-tab real-time sync if Admin edits in another tab
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CONFIG_STORAGE_KEY && e.newValue) {
        try {
          setConfig(mergeWithDefaultConfig(JSON.parse(e.newValue)));
        } catch {
          // ignore
        }
      }
      if (e.key === LOGS_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setActivityLogs(parsed);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const updateConfig = useCallback((nextConfig: SystemConfig) => {
    setConfig(mergeWithDefaultConfig(nextConfig));
  }, []);

  const resetConfigToDefaults = useCallback(() => {
    const fresh = createDefaultSystemConfig();
    setConfig(fresh);
    return fresh;
  }, []);

  const updateToolConfig = useCallback(
    (toolId: string, patch: Partial<ToolAdminConfig>) => {
      setConfig((prev) => {
        const current = prev.tools[toolId] ?? { enabled: true, badge: 'none' };
        return {
          ...prev,
          tools: {
            ...prev.tools,
            [toolId]: {
              ...current,
              ...patch,
            },
          },
        };
      });
    },
    []
  );

  const getToolConfig = useCallback(
    (toolId: string): ToolAdminConfig => {
      return config.tools[toolId] ?? { enabled: true, badge: 'none' };
    },
    [config.tools]
  );

  const getToolDisplayBadge = useCallback(
    (
      tool: ToolDefinition
    ): { label: string; type: ToolBadgeType } | null => {
      const toolCfg = config.tools[tool.id];
      const badge = toolCfg?.badge ?? 'none';
      if (badge === 'popular') return { label: 'Phổ biến', type: 'popular' };
      if (badge === 'new') return { label: 'Mới', type: 'new' };
      if (badge === 'member-only') {
        return { label: 'Chỉ dành cho Thành viên', type: 'member-only' };
      }
      return null;
    },
    [config.tools]
  );

  const recordActivity = useCallback((entry: RecordActivityInput) => {
    const item: ActivityLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: entry.userId,
      userName: entry.userName,
      userEmail: entry.userEmail,
      role: entry.role,
      toolId: entry.toolId,
      toolName: entry.toolName,
      fileName: entry.fileName,
      fileSize: entry.fileSize,
      category: resolveToolActivityCategory(entry.toolId),
    };
    setActivityLogs((prev) => [item, ...prev].slice(0, 200));
  }, []);

  const clearActivityLogs = useCallback(() => {
    setActivityLogs([]);
  }, []);

  const value = useMemo<SystemConfigContextValue>(
    () => ({
      config,
      activityLogs,
      updateConfig,
      resetConfigToDefaults,
      updateToolConfig,
      getToolConfig,
      getToolDisplayBadge,
      recordActivity,
      clearActivityLogs,
    }),
    [
      config,
      activityLogs,
      updateConfig,
      resetConfigToDefaults,
      updateToolConfig,
      getToolConfig,
      getToolDisplayBadge,
      recordActivity,
      clearActivityLogs,
    ]
  );

  return (
    <SystemConfigContext.Provider value={value}>
      {children}
    </SystemConfigContext.Provider>
  );
}

export function useSystemConfig(): SystemConfigContextValue {
  const ctx = useContext(SystemConfigContext);
  if (!ctx) {
    throw new Error(
      'useSystemConfig phải được sử dụng bên trong SystemConfigProvider'
    );
  }
  return ctx;
}
