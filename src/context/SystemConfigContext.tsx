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
import { isSupabaseConfigured, supabase } from '../lib/supabase';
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
    else if (tool.badge === 'AI Mới') badge = 'ai-new';
    else if (tool.badge === 'Tiện ích') badge = 'utility';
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
            toolCfg.badge === 'ai-new' ||
            toolCfg.badge === 'utility' ||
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

export function resolveToolActivityCategory(toolId: string): ActivityCategory {
  if (toolId === 'split') return 'split';
  if (toolId === 'merge') return 'merge';
  if (toolId === 'compress') return 'compress';
  if (toolId === 'organize') return 'organize';
  const found = PDF_TOOLS.find((t) => t.id === toolId);
  if (found?.category === 'security') return 'security';
  if (found?.category === 'image-studio') return 'image-studio';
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

interface SupabaseLogRow {
  id: string;
  timestamp: string;
  user_id: string | null;
  user_name: string;
  user_email: string | null;
  role: UserRole;
  tool_id: string;
  tool_name: string;
  file_name: string;
  file_size: number;
  category: ActivityCategory;
}

function mapSupabaseLogRow(row: SupabaseLogRow): ActivityLog {
  return {
    id: row.id,
    timestamp: row.timestamp,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    role: row.role,
    toolId: row.tool_id,
    toolName: row.tool_name,
    fileName: row.file_name,
    fileSize: Number(row.file_size) || 0,
    category: row.category,
  };
}

interface SystemConfigContextValue {
  config: SystemConfig;
  activityLogs: ActivityLog[];
  isCloudConnected: boolean;
  updateConfig: (nextConfig: SystemConfig) => void;
  resetConfigToDefaults: () => SystemConfig;
  updateToolConfig: (toolId: string, patch: Partial<ToolAdminConfig>) => void;
  getToolConfig: (toolId: string) => ToolAdminConfig;
  getToolDisplayBadge: (
    tool: ToolDefinition
  ) => { label: string; type: ToolBadgeType } | null;
  recordActivity: (entry: RecordActivityInput) => void;
  clearActivityLogs: () => void;
  refreshCloudLogs: () => Promise<void>;
}

const SystemConfigContext = createContext<SystemConfigContextValue | null>(
  null
);

export function SystemConfigProvider({ children }: { children: ReactNode }) {
  const isCloudConnected = isSupabaseConfigured && Boolean(supabase);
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

  // Cross-tab localStorage sync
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

  const refreshCloudLogs = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('activity_logs')
        .select('*')
        .order('timestamp', { ascending: false })
        .limit(200);
      if (!error && Array.isArray(data)) {
        setActivityLogs(data.map((r) => mapSupabaseLogRow(r as SupabaseLogRow)));
      }
    } catch {
      // keep existing local cache on transient network errors
    }
  }, []);

  // Load initial config + subscribe to real-time updates when Supabase is enabled
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;

    (async () => {
      try {
        const { data } = await client
          .from('system_config')
          .select('config')
          .eq('id', 'global')
          .maybeSingle();

        if (active && data?.config) {
          setConfig(mergeWithDefaultConfig(data.config));
        }
      } catch {
        // ignore transient network errors
      }
    })();

    void refreshCloudLogs();

    const channel = client
      .channel('public:system_config')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'system_config',
          filter: 'id=eq.global',
        },
        (payload) => {
          const next = (payload.new as { config?: unknown } | null)?.config;
          if (next) {
            setConfig(mergeWithDefaultConfig(next));
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [refreshCloudLogs]);

  const persistConfigToCloud = useCallback((next: SystemConfig) => {
    if (!supabase) return;
    void supabase
      .from('system_config')
      .upsert(
        {
          id: 'global',
          config: next,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      )
      .then(({ error }) => {
        if (error) {
          console.warn('Supabase system_config sync warning:', error.message);
        }
      });
  }, []);

  const updateConfig = useCallback(
    (nextConfig: SystemConfig) => {
      const merged = mergeWithDefaultConfig(nextConfig);
      setConfig(merged);
      persistConfigToCloud(merged);
    },
    [persistConfigToCloud]
  );

  const resetConfigToDefaults = useCallback(() => {
    const fresh = createDefaultSystemConfig();
    setConfig(fresh);
    persistConfigToCloud(fresh);
    return fresh;
  }, [persistConfigToCloud]);

  const updateToolConfig = useCallback(
    (toolId: string, patch: Partial<ToolAdminConfig>) => {
      setConfig((prev) => {
        const current = prev.tools[toolId] ?? { enabled: true, badge: 'none' };
        const next: SystemConfig = {
          ...prev,
          tools: {
            ...prev.tools,
            [toolId]: {
              ...current,
              ...patch,
            },
          },
        };
        persistConfigToCloud(next);
        return next;
      });
    },
    [persistConfigToCloud]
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
      if (badge === 'ai-new') return { label: 'AI Mới', type: 'ai-new' };
      if (badge === 'utility') return { label: 'Tiện ích', type: 'utility' };
      if (badge === 'member-only') {
        return { label: 'Chỉ dành cho Thành viên', type: 'member-only' };
      }
      return null;
    },
    [config.tools]
  );

  const recordActivity = useCallback((entry: RecordActivityInput) => {
    const category = resolveToolActivityCategory(entry.toolId);
    const nowIso = new Date().toISOString();
    const item: ActivityLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: nowIso,
      userId: entry.userId,
      userName: entry.userName,
      userEmail: entry.userEmail,
      role: entry.role,
      toolId: entry.toolId,
      toolName: entry.toolName,
      fileName: entry.fileName,
      fileSize: entry.fileSize,
      category,
    };
    setActivityLogs((prev) => [item, ...prev].slice(0, 200));

    if (supabase) {
      void supabase
        .from('activity_logs')
        .insert({
          timestamp: nowIso,
          user_id: entry.userId,
          user_name: entry.userName,
          user_email: entry.userEmail,
          role: entry.role,
          tool_id: entry.toolId,
          tool_name: entry.toolName,
          file_name: entry.fileName,
          file_size: entry.fileSize,
          category,
        })
        .then(({ error }) => {
          if (error) {
            console.warn('Supabase activity_logs insert warning:', error.message);
          }
        });
    }
  }, []);

  const clearActivityLogs = useCallback(() => {
    setActivityLogs([]);
    if (supabase) {
      void supabase
        .from('activity_logs')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
    }
  }, []);

  const value = useMemo<SystemConfigContextValue>(
    () => ({
      config,
      activityLogs,
      isCloudConnected,
      updateConfig,
      resetConfigToDefaults,
      updateToolConfig,
      getToolConfig,
      getToolDisplayBadge,
      recordActivity,
      clearActivityLogs,
      refreshCloudLogs,
    }),
    [
      config,
      activityLogs,
      isCloudConnected,
      updateConfig,
      resetConfigToDefaults,
      updateToolConfig,
      getToolConfig,
      getToolDisplayBadge,
      recordActivity,
      clearActivityLogs,
      refreshCloudLogs,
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
