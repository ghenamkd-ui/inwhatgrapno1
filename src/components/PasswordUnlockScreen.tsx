import React, { useState } from 'react';
import { Bot, Eye, EyeOff, KeyRound, Loader2, Lock, Moon, Sun, UserPlus, WifiOff } from 'lucide-react';
import { useDeviceLayout } from '../contexts/DeviceLayoutContext';
import { useLanguage } from '../contexts/LanguageContext';
import type { User } from '../types';
import { ApiError, apiRequest } from '../utils/api';
import { findPersonalVaultByIdentifier } from '../utils/accountVault';
import type { RememberedAccountProfile } from '../utils/rememberedAccount';
import { Avatar, UserBadges } from './Avatar';
import { CreatorCopyrightBanner } from './CreatorCopyrightBanner';
import { DeviceModeCycleButton } from './DeviceModeSwitcher';
import { LanguageQuickToggle } from './LanguageQuickToggle';

interface PasswordUnlockScreenProps {
  rememberedUser: RememberedAccountProfile;
  darkMode: boolean;
  onToggleDark: () => void;
  onUnlocked: (token: string, user: User) => Promise<void> | void;
  onUseAnotherAccount: () => void;
  onMaintenanceBlocked?: (message: string) => void;
  authNoticeError?: string | null;
  isOffline?: boolean;
  onPlayOfflineChess?: () => void;
}

export const PasswordUnlockScreen: React.FC<PasswordUnlockScreenProps> = ({
  rememberedUser,
  darkMode,
  onToggleDark,
  onUnlocked,
  onUseAnotherAccount,
  onMaintenanceBlocked,
  authNoticeError = null,
  isOffline = false,
  onPlayOfflineChess,
}) => {
  const { resolvedMode } = useDeviceLayout();
  const { tr } = useLanguage();
  const isPhone = resolvedMode === 'phone';
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [networkErrorDetected, setNetworkErrorDetected] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError(tr('يرجى إدخال كلمة مرور الحساب.', 'Please enter your account password.'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: rememberedUser.username,
          password,
        }),
      });
      if (!res?.token || !res?.user?.id) {
        throw new Error(tr('تعذر استلام بيانات الدخول من الخادم.', 'Unable to receive login credentials from the server.'));
      }
      setPassword('');
      await onUnlocked(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError && err.maintenance && onMaintenanceBlocked) {
        onMaintenanceBlocked(err.message);
        return;
      }
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 404) &&
        rememberedUser.role !== 'admin'
      ) {
        const vaultBackup = await findPersonalVaultByIdentifier(rememberedUser.username);
        if (vaultBackup) {
          try {
            const restored = await apiRequest<{ token: string; user: User }>(
              '/api/auth/restore-account',
              {
                method: 'POST',
                body: JSON.stringify({ backup: vaultBackup, password }),
              }
            );
            if (restored?.token && restored?.user?.id) {
              setPassword('');
              await onUnlocked(restored.token, restored.user);
              return;
            }
          } catch (restoreErr) {
            setError(
              restoreErr instanceof Error
                ? restoreErr.message
                : tr('كلمة المرور غير صحيحة.', 'Incorrect password.')
            );
            return;
          }
        }
      }
      if (err instanceof ApiError && err.status === 0) {
        setNetworkErrorDetected(true);
      }
      setError(err instanceof Error ? err.message : tr('كلمة المرور غير صحيحة.', 'Incorrect password.'));
    } finally {
      setLoading(false);
    }
  };

  const showOfflineCard = Boolean(onPlayOfflineChess && (isOffline || networkErrorDetected));

  return (
    <div
      className={`min-h-[100dvh] bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 flex flex-col ${
        isPhone
          ? 'max-w-[440px] mx-auto w-full sm:border-x sm:border-slate-200 dark:sm:border-zinc-800 sm:shadow-xl'
          : ''
      }`}
    >
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <img
            src="/pwa-512x512.png"
            alt="inwhatgrap"
            referrerPolicy="no-referrer"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover shadow-sm"
          />
          <span className="text-lg sm:text-xl font-bold tracking-tight font-['Plus_Jakarta_Sans']">
            inwhatgrap
          </span>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <DeviceModeCycleButton compact={isPhone} />
          <LanguageQuickToggle compact={isPhone} />
          <button
            type="button"
            onClick={onToggleDark}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-slate-600 dark:text-zinc-300"
            aria-label={tr('تبديل المظهر', 'Toggle theme')}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center gap-4 px-4 py-6">
        <CreatorCopyrightBanner variant="compact" className="w-full max-w-md shadow-xs" />
        <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <Avatar src={rememberedUser.avatarUrl} name={rememberedUser.fullName} size="xl" />
            <div>
              <h1 className="text-lg font-bold flex items-center justify-center gap-1.5">
                <span>{rememberedUser.fullName}</span>
                <UserBadges
                  isVerified={rememberedUser.isVerified}
                  isAdmin={rememberedUser.role === 'admin'}
                  isAssistantAdmin={rememberedUser.role === 'assistant_admin'}
                />
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400" dir="ltr">
                @{rememberedUser.username}
              </p>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
              {tr(
                'أدخل كلمة مرور الحساب للمتابعة مباشرة إلى حسابك',
                'Enter your account password to continue straight to your account'
              )}
            </p>
          </div>

          {showOfflineCard && onPlayOfflineChess && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/80 space-y-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <WifiOff className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {tr('الجهاز غير متصل بالإنترنت', 'Device is offline')}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {tr(
                      'لا يمكنك الدخول للحساب بدون شبكة، لكن يمكنك اللعب فوراً بدون اتصال ضد البوت.',
                      'No internet connection right now — play Chess vs Bot offline without signing in.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onPlayOfflineChess}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition"
              >
                <Bot className="w-4 h-4" />
                <span>{tr('اللعب بدون اتصال', 'Play Offline')}</span>
                <span className="text-[10px] font-semibold opacity-90">
                  · {tr('شطرنج ضد البوت (سهل / متوسط / صعب)', 'Chess vs Bot (Easy / Medium / Hard)')}
                </span>
              </button>
            </div>
          )}

          {(error || authNoticeError) && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 text-center leading-relaxed">
              {error || authNoticeError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1.5">
                {tr('كلمة مرور الحساب', 'Account password')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  autoFocus
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tr('أدخل كلمة المرور...', 'Enter password...')}
                  className="w-full h-12 ps-10 pe-11 rounded-2xl bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute end-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
                  aria-label={tr('إظهار أو إخفاء كلمة المرور', 'Show or hide password')}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !password}
              className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition shadow-sm"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              <span>{loading ? tr('جاري التحقق...', 'Verifying...') : tr('دخول', 'Sign in')}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 dark:border-zinc-800">
            <button
              type="button"
              disabled={loading}
              onClick={onUseAnotherAccount}
              className="w-full min-h-[42px] rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-center gap-1.5 transition"
            >
              <UserPlus className="w-4 h-4 text-emerald-600" />
              <span>{tr('الدخول بحساب آخر أو إنشاء حساب جديد', 'Sign in with another account or create one')}</span>
            </button>
          </div>
        </div>
      </main>

      <CreatorCopyrightBanner variant="footer" className="border-t border-slate-200/70 dark:border-zinc-800/70" />
    </div>
  );
};
