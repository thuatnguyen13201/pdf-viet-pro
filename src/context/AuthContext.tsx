import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import {
  ADMIN_ALIAS_EMAIL,
  isSupabaseConfigured,
  supabase,
  supabaseConfigError,
} from '../lib/supabase';
import { useSystemConfig } from './SystemConfigContext';
import type {
  AccountModalTab,
  AuthModalTab,
  LimitViolation,
  RoleLimits,
  UserAccount,
  UserRole,
  UserStatus,
} from '../types/auth';

const USERS_STORAGE_KEY = 'pdfviet_users_v2';
const SESSION_STORAGE_KEY = 'pdfviet_session_user_id_v2';
const GUEST_USAGE_STORAGE_KEY = 'pdfviet_guest_usage_v1';

export function getLocalTodayKey(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createInitialUsers(): UserAccount[] {
  return [
    {
      id: 'admin-default',
      name: 'Quản trị viên',
      email: 'admin',
      password: 'Admin@123',
      provider: 'email',
      role: 'admin',
      status: 'active',
      createdAt: '2026-01-10T08:00:00.000Z',
      totalUses: 0,
      dailyUses: {},
    },
  ];
}

function loadUsersFromStorage(): UserAccount[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) {
      const seed = createInitialUsers();
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return createInitialUsers();
    }
    return parsed;
  } catch {
    return createInitialUsers();
  }
}

function loadSessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function loadGuestUsage(): Record<string, number> {
  try {
    const raw = localStorage.getItem(GUEST_USAGE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

interface SupabaseProfileRow {
  id: string;
  name: string;
  email: string;
  avatar_url?: string | null;
  role: 'member' | 'admin';
  status: UserStatus;
  created_at: string;
  total_uses: number;
  daily_uses: Record<string, number> | null;
}

function mapSupabaseProfile(row: SupabaseProfileRow): UserAccount {
  const normalizedRole =
    typeof row.role === 'string' ? row.role.trim().toLowerCase() : 'member';
  const normalizedStatus =
    typeof row.status === 'string' ? row.status.trim().toLowerCase() : 'active';
  return {
    id: row.id,
    name: row.name || 'Thành viên',
    email: row.email,
    avatarUrl: row.avatar_url ?? null,
    role: normalizedRole === 'admin' ? 'admin' : 'member',
    status: normalizedStatus === 'locked' ? 'locked' : 'active',
    createdAt: row.created_at,
    totalUses: Number(row.total_uses) || 0,
    dailyUses:
      row.daily_uses && typeof row.daily_uses === 'object' ? row.daily_uses : {},
  };
}

function fallbackAccountFromAuthUser(authUser: SupabaseAuthUser): UserAccount {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const provider =
    authUser.app_metadata?.provider === 'google' ? 'google' : 'email';
  return {
    id: authUser.id,
    name:
      (meta.full_name as string) ||
      (meta.name as string) ||
      authUser.email?.split('@')[0] ||
      'Thành viên',
    email: authUser.email ?? '',
    avatarUrl:
      (meta.avatar_url as string) || (meta.picture as string) || null,
    provider,
    role: 'member',
    status: 'active',
    createdAt: authUser.created_at ?? new Date().toISOString(),
    totalUses: 0,
    dailyUses: {},
  };
}

export interface AuthActionResult {
  ok: boolean;
  message?: string;
}

export const ADMIN_UNLIMITED_LIMITS: RoleLimits = {
  maxFileSizeMB: 1024,
  maxDailyUses: null,
  maxPagesPerPdf: 5000,
  maxFilesPerBatch: 100,
};

interface AuthContextValue {
  users: UserAccount[];
  currentUser: UserAccount | null;
  role: UserRole;
  isCloudAuth: boolean;
  isPasswordRecovery: boolean;
  profileSyncError: string | null;
  todayKey: string;
  dailyUsed: number;
  dailyLimit: number | null;
  remainingDailyUses: number | null;
  activeLimits: RoleLimits;
  // Auth actions (async to support Supabase Cloud + Local Fallback)
  login: (email: string, password: string) => Promise<AuthActionResult>;
  loginWithGoogle: () => Promise<AuthActionResult>;
  register: (
    name: string,
    email: string,
    password: string
  ) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  // Admin user management
  updateUserRole: (
    userId: string,
    newRole: 'member' | 'admin'
  ) => Promise<AuthActionResult>;
  toggleUserLock: (userId: string) => Promise<AuthActionResult>;
  // Usage tracking
  consumeUsage: () => void;
  // Auth Modal
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  authModalReason: string | null;
  openAuthModal: (tab?: AuthModalTab, reason?: string | null) => void;
  closeAuthModal: () => void;
  setAuthModalTab: (tab: AuthModalTab) => void;
  // Account Modal
  accountModalOpen: boolean;
  accountModalTab: AccountModalTab;
  openAccountModal: (tab?: AccountModalTab) => void;
  closeAccountModal: () => void;
  setAccountModalTab: (tab: AccountModalTab) => void;
  // Limit Alert Modal
  limitAlert: LimitViolation | null;
  showLimitAlert: (violation: LimitViolation) => void;
  closeLimitAlert: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { config, refreshCloudLogs } = useSystemConfig();
  const isCloudAuth = isSupabaseConfigured && Boolean(supabase);

  // Local mode states
  const [localUsers, setLocalUsers] = useState<UserAccount[]>(
    loadUsersFromStorage
  );
  const [localSessionUserId, setLocalSessionUserId] = useState<string | null>(
    loadSessionUserId
  );

  // Cloud mode states
  const [cloudUser, setCloudUser] = useState<UserAccount | null>(null);
  const [cloudUsers, setCloudUsers] = useState<UserAccount[]>([]);
  const [profileSyncError, setProfileSyncError] = useState<string | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
    try {
      return (
        window.location.hash.includes('type=recovery') ||
        window.location.search.includes('type=recovery')
      );
    } catch {
      return false;
    }
  });

  const [guestUsage, setGuestUsage] =
    useState<Record<string, number>>(loadGuestUsage);

  // Modal states
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] =
    useState<AccountModalTab>('profile');

  const [limitAlert, setLimitAlert] = useState<LimitViolation | null>(null);

  useEffect(() => {
    if (isCloudAuth) return;
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(localUsers));
    } catch {
      // ignore
    }
  }, [localUsers, isCloudAuth]);

  useEffect(() => {
    if (isCloudAuth) return;
    try {
      if (localSessionUserId) {
        localStorage.setItem(SESSION_STORAGE_KEY, localSessionUserId);
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [localSessionUserId, isCloudAuth]);

  useEffect(() => {
    try {
      localStorage.setItem(GUEST_USAGE_STORAGE_KEY, JSON.stringify(guestUsage));
    } catch {
      // ignore
    }
  }, [guestUsage]);

  const loadCloudProfileAndRoster = useCallback(
    async (authUser: SupabaseAuthUser) => {
      if (!supabase) return;
      const client = supabase;
      setProfileSyncError(null);

      let { data: profileRow, error: profileErr } = await client
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      // Brief retry in case handle_new_user trigger finished just milliseconds later
      if (!profileRow && !profileErr) {
        await new Promise((r) => setTimeout(r, 400));
        const retry = await client
          .from('profiles')
          .select('*')
          .eq('id', authUser.id)
          .maybeSingle();
        profileRow = retry.data;
        profileErr = retry.error;
      }

      if (profileErr) {
        setProfileSyncError(
          `Lỗi đọc bảng profiles từ Supabase: ${profileErr.message}`
        );
      } else if (!profileRow) {
        setProfileSyncError(
          `Chưa tìm thấy hồ sơ trong bảng public.profiles cho tài khoản ${authUser.email ?? authUser.id}. Hãy chạy lại file supabase/schema.sql mới nhất trong SQL Editor.`
        );
      }

      const mapped = profileRow
        ? mapSupabaseProfile(profileRow as SupabaseProfileRow)
        : fallbackAccountFromAuthUser(authUser);

      if (mapped.status === 'locked') {
        await client.auth.signOut();
        setCloudUser(null);
        setCloudUsers([]);
        setLimitAlert({
          reason: 'member-only',
          title: 'Tài khoản đang bị tạm khóa',
          message:
            'Tài khoản này đã bị Quản trị viên tạm khóa. Vui lòng liên hệ hỗ trợ.',
          showAuthCta: false,
        });
        return;
      }

      const metaProvider =
        authUser.app_metadata?.provider === 'google' ? 'google' : 'email';
      setCloudUser({ ...mapped, provider: metaProvider });

      if (mapped.role === 'admin') {
        const { data: allRows } = await client
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false });
        if (Array.isArray(allRows)) {
          setCloudUsers(
            allRows.map((r) => mapSupabaseProfile(r as SupabaseProfileRow))
          );
        }
        await refreshCloudLogs();
      } else {
        setCloudUsers([mapped]);
        await refreshCloudLogs();
      }
    },
    [refreshCloudLogs]
  );

  const refreshProfile = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      await loadCloudProfileAndRoster(data.user);
    }
  }, [loadCloudProfileAndRoster]);

  // Supabase Auth session & OAuth callback listener
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let mounted = true;

    (async () => {
      const { data } = await client.auth.getSession();
      if (mounted && data.session?.user) {
        await loadCloudProfileAndRoster(data.session.user);
      }
    })();

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        setCloudUser(null);
        setCloudUsers([]);
        setProfileSyncError(null);
        setIsPasswordRecovery(false);
        return;
      }
      if (session?.user) {
        const sessionUser = session.user;
        // Defer query outside onAuthStateChange callback to avoid GoTrue lock contention
        window.setTimeout(() => {
          if (mounted) {
            void loadCloudProfileAndRoster(sessionUser);
          }
        }, 0);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadCloudProfileAndRoster]);

  const users = isCloudAuth ? cloudUsers : localUsers;

  const currentUser = useMemo(() => {
    if (isCloudAuth) return cloudUser;
    if (!localSessionUserId) return null;
    const found = localUsers.find((u) => u.id === localSessionUserId);
    if (!found || found.status === 'locked') return null;
    return found;
  }, [isCloudAuth, cloudUser, localSessionUserId, localUsers]);

  useEffect(() => {
    if (!isCloudAuth && localSessionUserId && !currentUser) {
      setLocalSessionUserId(null);
    }
  }, [isCloudAuth, localSessionUserId, currentUser]);

  const role: UserRole = currentUser ? currentUser.role : 'guest';
  const todayKey = getLocalTodayKey();

  const dailyUsed = useMemo(() => {
    if (currentUser) {
      return currentUser.dailyUses[todayKey] ?? 0;
    }
    return guestUsage[todayKey] ?? 0;
  }, [currentUser, guestUsage, todayKey]);

  const activeLimits = useMemo<RoleLimits>(() => {
    if (role === 'admin') return ADMIN_UNLIMITED_LIMITS;
    if (role === 'member') return config.memberLimits;
    return config.guestLimits;
  }, [role, config.guestLimits, config.memberLimits]);

  const dailyLimit = activeLimits.maxDailyUses;

  const remainingDailyUses = useMemo(() => {
    if (dailyLimit === null) return null;
    return Math.max(0, dailyLimit - dailyUsed);
  }, [dailyLimit, dailyUsed]);

  const login = useCallback(
    async (identifier: string, password: string): Promise<AuthActionResult> => {
      const cleanInput = identifier.trim();
      if (!cleanInput || !password) {
        return {
          ok: false,
          message: 'Vui lòng nhập đầy đủ Tài khoản/Email và Mật khẩu.',
        };
      }

      if (isCloudAuth && supabase) {
        const targetEmail =
          cleanInput.toLowerCase() === 'admin'
            ? ADMIN_ALIAS_EMAIL
            : cleanInput.toLowerCase();

        const { data, error } = await supabase.auth.signInWithPassword({
          email: targetEmail,
          password,
        });

        if (error || !data.user) {
          return {
            ok: false,
            message:
              'Tài khoản/Email hoặc mật khẩu không chính xác. Vui lòng thử lại.',
          };
        }

        await loadCloudProfileAndRoster(data.user);
        setAuthModalOpen(false);
        setAuthModalReason(null);
        return { ok: true };
      }

      // Local fallback mode
      const normalized = cleanInput.toLowerCase();
      const user = localUsers.find((u) => u.email.toLowerCase() === normalized);
      if (!user || user.password !== password) {
        return {
          ok: false,
          message: 'Email hoặc mật khẩu không chính xác. Vui lòng thử lại.',
        };
      }
      if (user.status === 'locked') {
        return {
          ok: false,
          message:
            'Tài khoản này đã bị Quản trị viên tạm khóa. Vui lòng liên hệ hỗ trợ.',
        };
      }
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, user.id);
      } catch {
        // ignore
      }
      setLocalSessionUserId(user.id);
      setAuthModalOpen(false);
      setAuthModalReason(null);
      return { ok: true };
    },
    [isCloudAuth, localUsers, loadCloudProfileAndRoster]
  );

  const loginWithGoogle = useCallback(async (): Promise<AuthActionResult> => {
    if (!isCloudAuth || !supabase) {
      return {
        ok: false,
        message:
          supabaseConfigError ??
          'Đăng nhập bằng Google cần kết nối Supabase OAuth. Hãy điền VITE_SUPABASE_URL (dạng https://<ref>.supabase.co) & VITE_SUPABASE_ANON_KEY theo hướng dẫn trong tệp SUPABASE_SETUP.md.',
      };
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (error) {
      return {
        ok: false,
        message: `Không thể kết nối Google Sign-In: ${error.message}`,
      };
    }

    return { ok: true };
  }, [isCloudAuth]);

  const register = useCallback(
    async (
      name: string,
      email: string,
      password: string
    ): Promise<AuthActionResult> => {
      const cleanName = name.trim();
      const normalizedEmail = email.trim().toLowerCase();
      if (!cleanName || cleanName.length < 2) {
        return {
          ok: false,
          message: 'Vui lòng nhập họ và tên tối thiểu 2 ký tự.',
        };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return {
          ok: false,
          message: 'Địa chỉ Email không hợp lệ.',
        };
      }
      if (password.length < 6) {
        return {
          ok: false,
          message: 'Mật khẩu phải có ít nhất 6 ký tự.',
        };
      }

      if (isCloudAuth && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: { full_name: cleanName },
            emailRedirectTo: window.location.origin,
          },
        });

        if (error) {
          const msg = error.message.toLowerCase();
          if (msg.includes('already') || msg.includes('registered')) {
            return {
              ok: false,
              message: 'Email này đã được đăng ký. Vui lòng đăng nhập.',
            };
          }
          return {
            ok: false,
            message: `Không thể tạo tài khoản: ${error.message}`,
          };
        }

        if (data.session?.user) {
          await loadCloudProfileAndRoster(data.session.user);
          setAuthModalOpen(false);
          setAuthModalReason(null);
          return { ok: true };
        }

        return {
          ok: true,
          message: `Đăng ký thành công! Vui lòng mở hộp thư ${normalizedEmail} để bấm link xác nhận trước khi đăng nhập.`,
        };
      }

      // Local fallback mode
      const duplicate = localUsers.some(
        (u) => u.email.toLowerCase() === normalizedEmail
      );
      if (duplicate) {
        return {
          ok: false,
          message: 'Email này đã được đăng ký. Vui lòng đăng nhập.',
        };
      }

      const newUser: UserAccount = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        email: normalizedEmail,
        password,
        provider: 'email',
        role: 'member',
        status: 'active',
        createdAt: new Date().toISOString(),
        totalUses: 0,
        dailyUses: {},
      };

      setLocalUsers((prev) => {
        const next = [newUser, ...prev];
        try {
          localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, newUser.id);
      } catch {
        // ignore
      }
      setLocalSessionUserId(newUser.id);
      setAuthModalOpen(false);
      setAuthModalReason(null);
      return { ok: true };
    },
    [isCloudAuth, localUsers, loadCloudProfileAndRoster]
  );

  const logout = useCallback(async () => {
    setAccountModalOpen(false);
    if (isCloudAuth && supabase) {
      await supabase.auth.signOut();
      setCloudUser(null);
      setCloudUsers([]);
      return;
    }
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setLocalSessionUserId(null);
  }, [isCloudAuth]);

  const requestPasswordReset = useCallback(
    async (email: string): Promise<AuthActionResult> => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        return {
          ok: false,
          message: 'Vui lòng nhập địa chỉ Email hợp lệ.',
        };
      }

      if (isCloudAuth && supabase) {
        const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
          redirectTo: `${window.location.origin}/dat-lai-mat-khau`,
        });

        if (error) {
          return {
            ok: false,
            message: `Không thể gửi email khôi phục: ${error.message}`,
          };
        }

        return {
          ok: true,
          message: `Đã gửi liên kết đặt lại mật khẩu tới ${normalized}. Hãy kiểm tra hộp thư đến (và mục Thư rác/Spam) rồi bấm vào liên kết để tạo mật khẩu mới.`,
        };
      }

      return {
        ok: false,
        message:
          supabaseConfigError ??
          'Gửi email đặt lại mật khẩu thật yêu cầu kết nối Supabase Auth (biến môi trường VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY trong SUPABASE_SETUP.md). Nếu bạn dùng tài khoản Admin cục bộ mặc định: tài khoản "admin", mật khẩu "Admin@123".',
      };
    },
    [isCloudAuth]
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      if (newPassword.length < 6) {
        return {
          ok: false,
          message: 'Mật khẩu mới phải có ít nhất 6 ký tự.',
        };
      }

      if (!isCloudAuth || !supabase) {
        return {
          ok: false,
          message: 'Tính năng đặt lại mật khẩu qua Email chỉ hoạt động khi đã kết nối Supabase.',
        };
      }

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        return {
          ok: false,
          message: `Không thể cập nhật mật khẩu: ${error.message}`,
        };
      }

      setIsPasswordRecovery(false);
      return {
        ok: true,
        message: 'Đã đặt lại mật khẩu mới thành công!',
      };
    },
    [isCloudAuth]
  );

  const updateUserRole = useCallback(
    async (
      userId: string,
      newRole: 'member' | 'admin'
    ): Promise<AuthActionResult> => {
      if (currentUser && userId === currentUser.id && newRole !== 'admin') {
        return {
          ok: false,
          message:
            'Không thể tự hạ quyền tài khoản Quản trị viên đang đăng nhập.',
        };
      }

      if (isCloudAuth && supabase) {
        const { error } = await supabase
          .from('profiles')
          .update({ role: newRole })
          .eq('id', userId);
        if (error) {
          return { ok: false, message: error.message };
        }
        setCloudUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
        );
        return { ok: true };
      }

      setLocalUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
      );
      return { ok: true };
    },
    [currentUser, isCloudAuth]
  );

  const toggleUserLock = useCallback(
    async (userId: string): Promise<AuthActionResult> => {
      if (currentUser && userId === currentUser.id) {
        return {
          ok: false,
          message:
            'Không thể tự khóa tài khoản Quản trị viên đang đăng nhập.',
        };
      }

      if (isCloudAuth && supabase) {
        const target = cloudUsers.find((u) => u.id === userId);
        if (!target) {
          return { ok: false, message: 'Không tìm thấy người dùng.' };
        }
        const nextStatus: UserStatus =
          target.status === 'active' ? 'locked' : 'active';
        const { error } = await supabase
          .from('profiles')
          .update({ status: nextStatus })
          .eq('id', userId);
        if (error) {
          return { ok: false, message: error.message };
        }
        setCloudUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u))
        );
        return { ok: true };
      }

      setLocalUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? { ...u, status: u.status === 'active' ? 'locked' : 'active' }
            : u
        )
      );
      return { ok: true };
    },
    [currentUser, isCloudAuth, cloudUsers]
  );

  const consumeUsage = useCallback(() => {
    const key = getLocalTodayKey();
    if (currentUser) {
      const nextTotal = currentUser.totalUses + 1;
      const nextDaily = {
        ...currentUser.dailyUses,
        [key]: (currentUser.dailyUses[key] ?? 0) + 1,
      };

      if (isCloudAuth && supabase) {
        setCloudUser((prev) =>
          prev
            ? { ...prev, totalUses: nextTotal, dailyUses: nextDaily }
            : prev
        );
        setCloudUsers((prev) =>
          prev.map((u) =>
            u.id === currentUser.id
              ? { ...u, totalUses: nextTotal, dailyUses: nextDaily }
              : u
          )
        );
        void supabase
          .from('profiles')
          .update({ total_uses: nextTotal, daily_uses: nextDaily })
          .eq('id', currentUser.id);
        return;
      }

      setLocalUsers((prev) =>
        prev.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                totalUses: nextTotal,
                dailyUses: nextDaily,
              }
            : u
        )
      );
    } else {
      setGuestUsage((prev) => ({
        ...prev,
        [key]: (prev[key] ?? 0) + 1,
      }));
    }
  }, [currentUser, isCloudAuth]);

  const openAuthModal = useCallback(
    (tab: AuthModalTab = 'login', reason: string | null = null) => {
      setLimitAlert(null);
      setAuthModalTab(tab);
      setAuthModalReason(reason);
      setAuthModalOpen(true);
    },
    []
  );

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalReason(null);
  }, []);

  const openAccountModal = useCallback((tab: AccountModalTab = 'profile') => {
    setAccountModalTab(tab);
    setAccountModalOpen(true);
  }, []);

  const closeAccountModal = useCallback(() => {
    setAccountModalOpen(false);
  }, []);

  const showLimitAlert = useCallback((violation: LimitViolation) => {
    setLimitAlert(violation);
  }, []);

  const closeLimitAlert = useCallback(() => {
    setLimitAlert(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      users,
      currentUser,
      role,
      isCloudAuth,
      isPasswordRecovery,
      profileSyncError,
      todayKey,
      dailyUsed,
      dailyLimit,
      remainingDailyUses,
      activeLimits,
      login,
      loginWithGoogle,
      register,
      logout,
      refreshProfile,
      requestPasswordReset,
      updatePassword,
      updateUserRole,
      toggleUserLock,
      consumeUsage,
      authModalOpen,
      authModalTab,
      authModalReason,
      openAuthModal,
      closeAuthModal,
      setAuthModalTab,
      accountModalOpen,
      accountModalTab,
      openAccountModal,
      closeAccountModal,
      setAccountModalTab,
      limitAlert,
      showLimitAlert,
      closeLimitAlert,
    }),
    [
      users,
      currentUser,
      role,
      isCloudAuth,
      isPasswordRecovery,
      profileSyncError,
      todayKey,
      dailyUsed,
      dailyLimit,
      remainingDailyUses,
      activeLimits,
      login,
      loginWithGoogle,
      register,
      logout,
      refreshProfile,
      requestPasswordReset,
      updatePassword,
      updateUserRole,
      toggleUserLock,
      consumeUsage,
      authModalOpen,
      authModalTab,
      authModalReason,
      openAuthModal,
      closeAuthModal,
      accountModalOpen,
      accountModalTab,
      openAccountModal,
      closeAccountModal,
      limitAlert,
      showLimitAlert,
      closeLimitAlert,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth phải được sử dụng bên trong AuthProvider');
  }
  return ctx;
}
