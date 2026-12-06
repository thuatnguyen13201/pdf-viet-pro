export type UserRole = 'guest' | 'member' | 'admin';

export type UserStatus = 'active' | 'locked';

export type ToolBadgeType =
  | 'none'
  | 'popular'
  | 'new'
  | 'ai-new'
  | 'utility'
  | 'member-only';

export type BannerTone = 'info' | 'promo' | 'warning';

export interface RoleLimits {
  maxFileSizeMB: number;
  maxDailyUses: number | null; // null = Không giới hạn
  maxPagesPerPdf: number;
  maxFilesPerBatch: number;
}

export interface SiteSettings {
  siteName: string;
  slogan: string;
  bannerEnabled: boolean;
  bannerText: string;
  bannerTone: BannerTone;
}

export interface ToolAdminConfig {
  enabled: boolean;
  badge: ToolBadgeType;
}

export interface SystemConfig {
  guestLimits: RoleLimits;
  memberLimits: RoleLimits;
  siteSettings: SiteSettings;
  tools: Record<string, ToolAdminConfig>;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  password?: string;
  avatarUrl?: string | null;
  provider?: 'email' | 'google';
  role: 'member' | 'admin';
  status: UserStatus;
  createdAt: string;
  totalUses: number;
  dailyUses: Record<string, number>; // key: YYYY-MM-DD
}

export type ActivityCategory =
  | 'split'
  | 'merge'
  | 'compress'
  | 'organize'
  | 'convert'
  | 'security'
  | 'image-studio';

export interface ActivityLog {
  id: string;
  timestamp: string;
  userId: string | null;
  userName: string;
  userEmail: string | null;
  role: UserRole;
  toolId: string;
  toolName: string;
  fileName: string;
  fileSize: number;
  category: ActivityCategory;
}

export interface LimitViolation {
  reason:
    | 'maintenance'
    | 'member-only'
    | 'file-size'
    | 'daily-quota'
    | 'page-count'
    | 'batch-count';
  title: string;
  message: string;
  toolName?: string;
  showAuthCta: boolean;
}

export type AuthModalTab = 'login' | 'register' | 'forgot';
export type AccountModalTab = 'profile' | 'history';
