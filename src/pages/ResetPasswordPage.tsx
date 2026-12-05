import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const {
    currentUser,
    isCloudAuth,
    isPasswordRecovery,
    updatePassword,
    openAuthModal,
  } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const canReset = isCloudAuth && (isPasswordRecovery || Boolean(currentUser));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword.length < 6) {
      setErrorMsg('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Mật khẩu xác nhận chưa trùng khớp.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await updatePassword(newPassword);
      if (!res.ok) {
        setErrorMsg(res.message ?? 'Không thể đặt lại mật khẩu.');
      } else {
        setDoneMsg(res.message ?? 'Đã đặt lại mật khẩu mới thành công!');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl sm:p-8"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-[#E5322D]">
          <KeyRound className="h-7 w-7" />
        </div>

        <h1 className="mt-4 text-center text-2xl font-extrabold text-slate-900">
          Đặt lại mật khẩu mới
        </h1>
        <p className="mt-1.5 text-center text-xs leading-relaxed text-slate-500 sm:text-sm">
          Tạo mật khẩu mới an toàn cho tài khoản <strong>PDF VIỆT PRO</strong>{' '}
          của bạn.
        </p>

        {doneMsg ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 sm:text-sm">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <span>{doneMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full cursor-pointer rounded-xl bg-[#E5322D] py-3 text-sm font-bold text-white shadow-sm shadow-rose-500/25 hover:bg-[#d32823]"
            >
              Quay về Trang chủ
            </button>
          </div>
        ) : !canReset ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed font-medium text-amber-900">
              <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600" />
              <span>
                {!isCloudAuth
                  ? 'Trang đặt lại mật khẩu qua Email chỉ hoạt động khi đã kết nối Supabase Auth.'
                  : 'Liên kết khôi phục đã hết hạn hoặc bạn chưa mở trang này từ email khôi phục mật khẩu.'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => openAuthModal('forgot')}
              className="w-full cursor-pointer rounded-xl bg-[#E5322D] py-2.5 text-xs font-bold text-white hover:bg-[#d32823]"
            >
              Gửi lại Email Quên mật khẩu
            </button>

            <div className="text-center">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Về Trang chủ</span>
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Mật khẩu mới
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-10 pl-10 text-sm text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
                >
                  {showPass ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Xác nhận mật khẩu mới
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-3.5 pl-10 text-sm text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full cursor-pointer rounded-xl bg-[#E5322D] py-3 text-sm font-bold text-white shadow-sm shadow-rose-500/25 hover:bg-[#d32823] disabled:opacity-60"
            >
              {isSubmitting ? 'Đang cập nhật...' : 'Xác nhận đặt lại mật khẩu'}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
