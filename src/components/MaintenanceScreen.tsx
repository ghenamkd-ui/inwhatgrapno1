import React, { useState } from 'react';
import { Bot, Loader2, Moon, RefreshCw, Shield, Sun, Wrench } from 'lucide-react';
import { useDeviceLayout } from '../contexts/DeviceLayoutContext';
import { useLanguage } from '../contexts/LanguageContext';
import type { MaintenanceState } from '../types';
import { CreatorCopyrightBanner } from './CreatorCopyrightBanner';
import { DeviceModeCycleButton } from './DeviceModeSwitcher';
import { LanguageQuickToggle } from './LanguageQuickToggle';

interface MaintenanceScreenProps {
  maintenance: MaintenanceState;
  darkMode: boolean;
  onToggleDark: () => void;
  onRefreshStatus: () => Promise<void>;
  onAdminLoginClick: () => void;
  isSignedInNonAdmin?: boolean;
  isOffline?: boolean;
  onPlayOfflineChess?: () => void;
}

export const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({
  maintenance,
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
  const [refreshing, setRefreshing] = useState(false);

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
          <div className="w-16 h-16 rounded-3xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Wrench className="w-8 h-8" />
          </div>

          <div className="space-y-2.5">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {tr('توقف مؤقت للصيانة والتحديث', 'Temporary maintenance pause')}
            </h1>
            <p className="text-base font-semibold text-emerald-700 dark:text-emerald-300 leading-relaxed">
              {maintenance.message || tr('تم توقيف التطبيق للصيانة وشكراً', 'The app is temporarily paused for maintenance. Thank you.')}
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
              {tr(
                'يقوم فريق الإدارة بتحديث التطبيق وتحسينه على نفس الرابط، وسيعود للعمل فور انتهاء الصيانة.',
                'The management team is updating the app and it will be back online once maintenance is complete.'
              )}
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefresh}
              className="w-full h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition"
            >
              {refreshing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {refreshing
                  ? tr('جاري التحقق...', 'Checking...')
                  : tr('تحديث والتحقق من عودة التطبيق', 'Refresh & check availability')}
              </span>
            </button>

            {isOffline && onPlayOfflineChess && (
              <button
                type="button"
                onClick={onPlayOfflineChess}
                className="w-full h-11 rounded-2xl bg-slate-900 dark:bg-emerald-700 hover:opacity-90 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <Bot className="w-4 h-4" />
                <span>{tr('اللعب بدون اتصال (شطرنج ضد البوت)', 'Play Offline (Chess vs Bot)')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onAdminLoginClick}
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
