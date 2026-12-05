import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useSystemConfig } from './SystemConfigContext';
import type {
  AccountModalTab,
  AuthModalTab,
  LimitViolation,
  RoleLimits,
  UserAccount,
  UserRole,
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
  todayKey: string;
  dailyUsed: number;
  dailyLimit: number | null;
  remainingDailyUses: number | null;
  activeLimits: RoleLimits;
  // Auth actions
  login: (email: string, password: string) => AuthActionResult;
  register: (name: string, email: string, password: string) => AuthActionResult;
  logout: () => void;
  requestPasswordReset: (email: string) => AuthActionResult;
  // Admin user management
  updateUserRole: (userId: string, newRole: 'member' | 'admin') => AuthActionResult;
  toggleUserLock: (userId: string) => AuthActionResult;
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
  const { config } = useSystemConfig();

  const [users, setUsers] = useState<UserAccount[]>(loadUsersFromStorage);
  const [sessionUserId, setSessionUserId] = useState<string | null>(
    loadSessionUserId
  );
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
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    } catch {
      // ignore
    }
  }, [users]);

  useEffect(() => {
    try {
      if (sessionUserId) {
        localStorage.setItem(SESSION_STORAGE_KEY, sessionUserId);
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [sessionUserId]);

  useEffect(() => {
    try {
      localStorage.setItem(GUEST_USAGE_STORAGE_KEY, JSON.stringify(guestUsage));
    } catch {
      // ignore
    }
  }, [guestUsage]);

  const currentUser = useMemo(() => {
    if (!sessionUserId) return null;
    const found = users.find((u) => u.id === sessionUserId);
    if (!found || found.status === 'locked') return null;
    return found;
  }, [sessionUserId, users]);

  // If current session user was locked, clear session cleanly
  useEffect(() => {
    if (sessionUserId && !currentUser) {
      setSessionUserId(null);
    }
  }, [sessionUserId, currentUser]);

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
    (email: string, password: string): AuthActionResult => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !password) {
        return {
          ok: false,
          message: 'Vui lòng nhập đầy đủ Email và Mật khẩu.',
        };
      }
      const user = users.find((u) => u.email.toLowerCase() === normalized);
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
      setSessionUserId(user.id);
      setAuthModalOpen(false);
      setAuthModalReason(null);
      return { ok: true };
    },
    [users]
  );

  const register = useCallback(
    (name: string, email: string, password: string): AuthActionResult => {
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
      const duplicate = users.some(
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
        role: 'member',
        status: 'active',
        createdAt: new Date().toISOString(),
        totalUses: 0,
        dailyUses: {},
      };

      setUsers((prev) => {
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
      setSessionUserId(newUser.id);
      setAuthModalOpen(false);
      setAuthModalReason(null);
      return { ok: true };
    },
    [users]
  );

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSessionUserId(null);
    setAccountModalOpen(false);
  }, []);

  const requestPasswordReset = useCallback(
    (email: string): AuthActionResult => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        return {
          ok: false,
          message: 'Vui lòng nhập địa chỉ Email hợp lệ.',
        };
      }
      const exists = users.some((u) => u.email.toLowerCase() === normalized);
      if (!exists) {
        return {
          ok: false,
          message: 'Không tìm thấy tài khoản nào gắn với Email này.',
        };
      }
      return {
        ok: true,
        message: `Đã gửi hướng dẫn khôi phục mật khẩu tới ${normalized}. (Chế độ trình diễn nội bộ: hãy liên hệ Admin hoặc tạo tài khoản mới nếu cần).`,
      };
    },
    [users]
  );

  const updateUserRole = useCallback(
    (userId: string, newRole: 'member' | 'admin'): AuthActionResult => {
      if (currentUser && userId === currentUser.id && newRole !== 'admin') {
        return {
          ok: false,
          message: 'Không thể tự hạ quyền tài khoản Quản trị viên đang đăng nhập.',
        };
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
      );
      return { ok: true };
    },
    [currentUser]
  );

  const toggleUserLock = useCallback(
    (userId: string): AuthActionResult => {
      if (currentUser && userId === currentUser.id) {
        return {
          ok: false,
          message: 'Không thể tự khóa tài khoản Quản trị viên đang đăng nhập.',
        };
      }
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? { ...u, status: u.status === 'active' ? 'locked' : 'active' }
            : u
        )
      );
      return { ok: true };
    },
    [currentUser]
  );

  const consumeUsage = useCallback(() => {
    const key = getLocalTodayKey();
    if (currentUser) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                totalUses: u.totalUses + 1,
                dailyUses: {
                  ...u.dailyUses,
                  [key]: (u.dailyUses[key] ?? 0) + 1,
                },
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
  }, [currentUser]);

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
      todayKey,
      dailyUsed,
      dailyLimit,
      remainingDailyUses,
      activeLimits,
      login,
      register,
      logout,
      requestPasswordReset,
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
      todayKey,
      dailyUsed,
      dailyLimit,
      remainingDailyUses,
      activeLimits,
      login,
      register,
      logout,
      requestPasswordReset,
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
