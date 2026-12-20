import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Loader2,
  Moon,
  PauseCircle,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useDeviceLayout } from '../contexts/DeviceLayoutContext';
import { useLanguage } from '../contexts/LanguageContext';
import type { RedirectState } from '../types';
import { getSafeExternalHttpUrl } from '../utils/api';
import { CreatorCopyrightBanner } from './CreatorCopyrightBanner';
import { DeviceModeCycleButton } from './DeviceModeSwitcher';
import { LanguageQuickToggle } from './LanguageQuickToggle';

interface RedirectScreenProps {
  redirect: RedirectState;
  darkMode: boolean;
  onToggleDark: () => void;
  onRefreshStatus: () => Promise<void>;
  onAdminLoginClick: () => void;
  isSignedInNonAdmin?: boolean;
  isOffline?: boolean;
  onPlayOfflineChess?: () => void;
}

export const RedirectScreen: React.FC<RedirectScreenProps> = ({
  redirect,
  darkMode,
  onToggleDark,
  onRefreshStatus,
  onAdminLoginClick,
  isSignedInNonAdmin = false,
  isOffline = false,
  onPlayOfflineChess,
}) => {
  const { resolvedMode } = useDeviceLayout();
  const { tr } = useLanguage();
  const isPhone = resolvedMode === 'phone';
  const safeTargetUrl = getSafeExternalHttpUrl(redirect.targetUrl);
  const [countdown, setCountdown] = useState<number>(redirect.autoRedirect ? 3 : 0);
  const [autoCancelled, setAutoCancelled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setCountdown(redirect.autoRedirect ? 3 : 0);
    setAutoCancelled(false);
  }, [redirect.autoRedirect, redirect.targetUrl, redirect.updatedAt]);

  useEffect(() => {
    if (!redirect.autoRedirect || autoCancelled || !safeTargetUrl) return;
    if (countdown <= 0) {
      window.location.assign(safeTargetUrl);
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [redirect.autoRedirect, autoCancelled, countdown, safeTargetUrl]);

  const targetHost = (() => {
    if (!safeTargetUrl) return '';
    try {
      return new URL(safeTargetUrl).host;
    } catch {
      return '';
    }
  })();

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  };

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

      <main className="flex-1 flex flex-col items-center justify-center gap-4 px-4 py-8">
        <CreatorCopyrightBanner variant="compact" className="w-full max-w-md shadow-xs" />
        <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-7 sm:p-9 shadow-sm text-center space-y-6">
          <div className="w-16 h-16 rounded-3xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <Sparkles className="w-8 h-8" />
          </div>

          <div className="space-y-2.5">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {tr('يتوفر تحديث جديد للمنصة', 'A new version is available')}
            </h1>
            <p className="text-base font-semibold text-emerald-700 dark:text-emerald-300 leading-relaxed">
              {redirect.message ||
                tr(
                  'يتوفر تحديث جديد للتطبيق — اضغط للانتقال إلى النسخة المحدثة',
                  'A new app update is available — tap to open the updated version'
                )}
            </p>
            {targetHost && (
              <p className="text-xs text-slate-500 dark:text-zinc-400" dir="ltr">
                {targetHost}
              </p>
            )}
            {redirect.autoRedirect && !autoCancelled && safeTargetUrl && (
              <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {tr(
                  `جاري نقلك تلقائياً للصفحة المحدثة خلال ${countdown} ثوانٍ...`,
                  `Redirecting automatically in ${countdown}s...`
                )}
              </p>
            )}
          </div>

          <div className="space-y-2.5 pt-2">
            {safeTargetUrl && (
              <a
                href={safeTargetUrl}
                rel="noopener noreferrer"
                className="w-full h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition"
              >
                <span>{tr('الانتقال للصفحة المحدثة الآن', 'Open updated app now')}</span>
                <ArrowUpRight className="w-4 h-4" />
              </a>
            )}

            {redirect.autoRedirect && !autoCancelled && safeTargetUrl && (
              <button
                type="button"
                onClick={() => setAutoCancelled(true)}
                className="w-full h-10 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <PauseCircle className="w-4 h-4" />
                <span>{tr('إيقاف الانتقال التلقائي', 'Stop auto-redirect')}</span>
              </button>
            )}

            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefresh}
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              {refreshing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{tr('التحقق من الحالة مجدداً', 'Check status again')}</span>
            </button>

            {isOffline && onPlayOfflineChess && (
              <button
                type="button"
                onClick={() => {
                  setAutoCancelled(true);
                  onPlayOfflineChess();
                }}
                className="w-full h-11 rounded-2xl bg-slate-900 dark:bg-emerald-700 hover:opacity-90 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <Bot className="w-4 h-4" />
                <span>{tr('اللعب بدون اتصال (شطرنج ضد البوت)', 'Play Offline (Chess vs Bot)')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setAutoCancelled(true);
                onAdminLoginClick();
              }}
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Shield className="w-3.5 h-3.5 text-rose-500" />
              <span>
                {isSignedInNonAdmin
                  ? tr('تسجيل الخروج والدخول بحساب المدير', 'Sign out and login as Admin')
                  : tr('دخول المدير فقط', 'Admin login only')}
              </span>
            </button>
          </div>
        </div>
      </main>

      <CreatorCopyrightBanner variant="footer" className="border-t border-slate-200/70 dark:border-zinc-800/70" />
    </div>
  );
};
