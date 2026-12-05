import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSystemConfig } from '../context/SystemConfigContext';
import { cn } from '../utils/cn';
import type { AuthModalTab } from '../types/auth';

const TABS: Array<{ id: AuthModalTab; label: string }> = [
  { id: 'login', label: 'Đăng nhập' },
  { id: 'register', label: 'Đăng ký' },
  { id: 'forgot', label: 'Quên mật khẩu' },
];

function GoogleColorLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthModal() {
  const { config } = useSystemConfig();
  const {
    authModalOpen,
    authModalTab,
    authModalReason,
    setAuthModalTab,
    closeAuthModal,
    login,
    loginWithGoogle,
    register,
    requestPasswordReset,
  } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [authModalTab, authModalOpen]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authModalOpen, closeAuthModal]);

  const { guestLimits, memberLimits, siteSettings } = config;

  const memberQuotaText =
    memberLimits.maxDailyUses === null
      ? 'Không giới hạn lượt/ngày'
      : `${memberLimits.maxDailyUses} lượt xử lý mỗi ngày`;

  const guestQuotaText =
    guestLimits.maxDailyUses === null
      ? 'Không giới hạn'
      : `${guestLimits.maxDailyUses} lượt/ngày`;

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsGoogleLoading(true);
    try {
      const res = await loginWithGoogle();
      if (!res.ok) {
        setErrorMsg(res.message ?? 'Không thể đăng nhập bằng Google.');
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsSubmitting(true);

    try {
      if (authModalTab === 'login') {
        const res = await login(email, password);
        if (!res.ok) setErrorMsg(res.message ?? 'Đăng nhập thất bại.');
      } else if (authModalTab === 'register') {
        const res = await register(name, email, password);
        if (!res.ok) {
          setErrorMsg(res.message ?? 'Đăng ký thất bại.');
        } else if (res.message) {
          setSuccessMsg(res.message);
        }
      } else {
        const res = await requestPasswordReset(email);
        if (!res.ok) {
          setErrorMsg(res.message ?? 'Không thể gửi yêu cầu.');
        } else {
          setSuccessMsg(res.message ?? 'Đã gửi yêu cầu khôi phục mật khẩu.');
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const busy = isSubmitting || isGoogleLoading;

  return (
    <AnimatePresence>
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAuthModal}
            className="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
          />

          {/* Modal Shell */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            role="dialog"
            aria-modal="true"
            aria-label="Đăng nhập hoặc Đăng ký tài khoản"
            className="relative z-10 grid w-full max-w-3xl overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_32px_80px_-20px_rgba(15,23,42,0.35)] md:grid-cols-12"
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={closeAuthModal}
              aria-label="Đóng cửa sổ"
              className="absolute top-4 right-4 z-20 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white/90 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Left Column: Dynamic Member Benefits */}
            <div className="relative flex flex-col justify-between bg-gradient-to-br from-slate-900 via-slate-900 to-[#331015] p-6 text-white sm:p-8 md:col-span-5">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/30 bg-rose-500/15 px-3 py-1 text-[11px] font-bold text-rose-300">
                  <Crown className="h-3.5 w-3.5 text-rose-400" />
                  <span>Quyền lợi Thành viên</span>
                </div>

                <h2 className="mt-4 text-xl font-extrabold tracking-tight sm:text-2xl">
                  Mở khóa sức mạnh{' '}
                  <span className="text-[#FF6B66]">{siteSettings.siteName}</span>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
                  Đăng nhập nhanh bằng Google hoặc Email để nâng cấp hạn mức và
                  lưu giữ lịch sử tài liệu cá nhân.
                </p>

                <ul className="mt-6 space-y-3 text-xs sm:text-[13px]">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      Dung lượng tệp tối đa{' '}
                      <strong className="text-white">
                        {memberLimits.maxFileSizeMB} MB
                      </strong>{' '}
                      <span className="text-slate-400">
                        (Khách: {guestLimits.maxFileSizeMB} MB)
                      </span>
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      Hạn mức sử dụng:{' '}
                      <strong className="text-white">{memberQuotaText}</strong>{' '}
                      <span className="text-slate-400">
                        (Khách: {guestQuotaText})
                      </span>
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      Tối đa{' '}
                      <strong className="text-white">
                        {memberLimits.maxPagesPerPdf} trang
                      </strong>{' '}
                      mỗi tệp &amp; gộp{' '}
                      <strong className="text-white">
                        {memberLimits.maxFilesPerBatch} tệp
                      </strong>{' '}
                      cùng lúc
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      Truy cập công cụ{' '}
                      <strong className="text-white">Chỉ dành cho Thành viên</strong>{' '}
                      &amp; lưu lịch sử tác vụ
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-3.5 text-[11px] leading-relaxed text-slate-300">
                <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  <span>100% xử lý cục bộ trên trình duyệt</span>
                </div>
                <p className="mt-1 text-slate-400">
                  Mọi tệp PDF của bạn luôn ở nguyên trên máy tính cá nhân.
                </p>
              </div>
            </div>

            {/* Right Column: Auth Form */}
            <div className="flex flex-col justify-between p-6 sm:p-8 md:col-span-7">
              <div>
                {authModalReason && (
                  <div className="mb-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>{authModalReason}</span>
                  </div>
                )}

                {/* Animated Tabs */}
                <div className="inline-flex w-full rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1">
                  {TABS.map((tab) => {
                    const active = authModalTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAuthModalTab(tab.id)}
                        className={cn(
                          'relative flex-1 cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold transition-colors',
                          active
                            ? 'text-slate-900'
                            : 'text-slate-500 hover:text-slate-800'
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="auth-modal-tab-pill"
                            transition={{
                              type: 'spring',
                              stiffness: 420,
                              damping: 32,
                            }}
                            className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-slate-200/70"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Google OAuth Button (Login & Register tabs) */}
                {authModalTab !== 'forgot' && (
                  <div className="mt-4">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGoogleLogin}
                      className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 shadow-2xs transition-all hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
                    >
                      {isGoogleLoading ? (
                        <Loader2 className="h-4.5 w-4.5 animate-spin text-[#E5322D]" />
                      ) : (
                        <GoogleColorLogo />
                      )}
                      <span>Tiếp tục với Google</span>
                    </button>

                    <div className="my-4 flex items-center gap-3">
                      <div className="h-px flex-1 bg-slate-200" />
                      <span className="text-[11px] font-semibold text-slate-400">
                        hoặc bằng tài khoản / email
                      </span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>
                  </div>
                )}

                {authModalTab === 'forgot' && (
                  <p className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
                    Nhập Email đã đăng ký để nhận liên kết đặt lại mật khẩu trực
                    tiếp vào hộp thư của bạn.
                  </p>
                )}

                {/* Form */}
                <form
                  onSubmit={handleSubmit}
                  className={cn(
                    'space-y-3.5',
                    authModalTab === 'forgot' ? 'mt-4' : ''
                  )}
                >
                  {authModalTab === 'register' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-slate-700">
                        Họ và tên
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Ví dụ: Nguyễn Văn An"
                          className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pr-3.5 pl-10 text-sm text-slate-900 outline-none transition-all focus:border-[#E5322D] focus:bg-white focus:ring-3 focus:ring-rose-500/10"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-700">
                      {authModalTab === 'login'
                        ? 'Tài khoản hoặc Email'
                        : 'Địa chỉ Email'}
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type={authModalTab === 'login' ? 'text' : 'email'}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={
                          authModalTab === 'login'
                            ? 'Nhập tên tài khoản hoặc Email'
                            : 'ban@gmail.com'
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pr-3.5 pl-10 text-sm text-slate-900 outline-none transition-all focus:border-[#E5322D] focus:bg-white focus:ring-3 focus:ring-rose-500/10"
                      />
                    </div>
                  </div>

                  {authModalTab !== 'forgot' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-slate-700">
                        Mật khẩu
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            authModalTab === 'register'
                              ? 'Tối thiểu 6 ký tự'
                              : 'Nhập mật khẩu của bạn'
                          }
                          className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/50 pr-10 pl-10 text-sm text-slate-900 outline-none transition-all focus:border-[#E5322D] focus:bg-white focus:ring-3 focus:ring-rose-500/10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={
                            showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'
                          }
                          className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {successMsg && (
                    <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E5322D] text-sm font-bold text-white shadow-sm shadow-rose-500/25 transition-all hover:bg-[#d32823] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
                    <span>
                      {authModalTab === 'login' && 'Đăng nhập ngay'}
                      {authModalTab === 'register' && 'Tạo tài khoản miễn phí'}
                      {authModalTab === 'forgot' && 'Gửi liên kết đặt lại mật khẩu'}
                    </span>
                    {!isSubmitting && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>
              </div>

              {/* Continue as Guest */}
              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                <span className="text-[11px] text-slate-400">
                  Không cần tạo tài khoản vẫn dùng được ngay
                </span>
                <button
                  type="button"
                  onClick={closeAuthModal}
                  className="cursor-pointer text-xs font-bold text-slate-600 transition-colors hover:text-[#E5322D]"
                >
                  Tiếp tục với tư cách Khách →
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
