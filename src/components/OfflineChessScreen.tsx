import React, { useCallback, useMemo, useState } from 'react';
import { ArrowRight, Bot, Moon, Sun, Trophy, Wifi, WifiOff } from 'lucide-react';
import { useDeviceLayout } from '../contexts/DeviceLayoutContext';
import { useLanguage } from '../contexts/LanguageContext';
import type { User } from '../types';
import { ChessArena } from './ChessArena';
import { DeviceModeCycleButton } from './DeviceModeSwitcher';
import { LanguageQuickToggle } from './LanguageQuickToggle';

const OFFLINE_CHESS_STATS_KEY = 'inwhatgrap_offline_chess_stats_v1';

interface OfflineChessStats {
  wins: number;
  losses: number;
}

function loadOfflineStats(): OfflineChessStats {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { wins: 0, losses: 0 };
    }
    const raw = window.localStorage.getItem(OFFLINE_CHESS_STATS_KEY);
    if (!raw) return { wins: 0, losses: 0 };
    const parsed = JSON.parse(raw) as Partial<OfflineChessStats>;
    return {
      wins: typeof parsed.wins === 'number' && parsed.wins >= 0 ? Math.floor(parsed.wins) : 0,
      losses: typeof parsed.losses === 'number' && parsed.losses >= 0 ? Math.floor(parsed.losses) : 0,
    };
  } catch {
    return { wins: 0, losses: 0 };
  }
}

function saveOfflineStats(stats: OfflineChessStats): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(OFFLINE_CHESS_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage limits
  }
}

interface OfflineChessScreenProps {
  darkMode: boolean;
  onToggleDark: () => void;
  isOffline: boolean;
  playerName?: string;
  isSignedIn?: boolean;
  onExit: () => void;
}

export const OfflineChessScreen: React.FC<OfflineChessScreenProps> = ({
  darkMode,
  onToggleDark,
  isOffline,
  playerName,
  isSignedIn = false,
  onExit,
}) => {
  const { resolvedMode } = useDeviceLayout();
  const { isRtl, tr } = useLanguage();
  const isPhone = resolvedMode === 'phone';
  const [stats, setStats] = useState<OfflineChessStats>(() => loadOfflineStats());

  const offlineUser: User = useMemo(
    () => ({
      id: 'offline_bot_player',
      username: 'player',
      fullName: playerName?.trim() || tr('أنت (بدون اتصال)', 'You (Offline)'),
      bio: '',
      avatarUrl: '',
      role: 'user',
      isVerified: false,
      isSuspended: false,
      followers: [],
      following: [],
      closeFriendIds: [],
      blockedUsers: [],
      savedPosts: [],
      showActivityStatus: false,
      lastActiveAt: 0,
      createdAt: 0,
    }),
    [playerName, tr]
  );

  const handleRecordResult = useCallback((won: boolean) => {
    setStats((curr) => {
      const next: OfflineChessStats = {
        wins: won ? curr.wins + 1 : curr.wins,
        losses: won ? curr.losses : curr.losses + 1,
      };
      saveOfflineStats(next);
      return next;
    });
  }, []);

  return (
    <div
      className={`min-h-[100dvh] bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 flex flex-col ${
        isPhone
          ? 'max-w-[440px] mx-auto w-full sm:border-x sm:border-slate-200 dark:sm:border-zinc-800 sm:shadow-xl'
          : ''
      }`}
    >
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-slate-200 dark:border-zinc-800">
        <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className={`min-h-[38px] px-2.5 sm:px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition shrink-0 ${
                !isOffline
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                  : 'border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700'
              }`}
            >
              <ArrowRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              <span>
                {!isOffline
                  ? isSignedIn
                    ? tr('عاد الاتصال · العودة للتطبيق', 'Back online · Return to app')
                    : tr('عاد الاتصال · الدخول', 'Back online · Sign in')
                  : isSignedIn
                    ? tr('رجوع', 'Back')
                    : tr('العودة للدخول', 'Back to Sign In')}
              </span>
            </button>

            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <img
                src="/pwa-512x512.png"
                alt="inwhatgrap"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-lg object-cover shrink-0"
              />
              <span className="text-sm font-bold truncate">
                {tr('الشطرنج بدون اتصال', 'Offline Chess')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`hidden min-[400px]:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                isOffline
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              <span>{isOffline ? tr('أوفلاين', 'Offline') : tr('متصل الآن', 'Online')}</span>
            </span>

            <DeviceModeCycleButton compact={isPhone} />
            <LanguageQuickToggle compact={isPhone} />

            <button
              type="button"
              onClick={onToggleDark}
              className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-slate-600 dark:text-zinc-300"
              aria-label={tr('تبديل المظهر', 'Toggle theme')}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                {tr('وضع اللعب بدون إنترنت — شطرنج ضد البوت فقط', 'Offline Play Mode — Chess vs Bot Only')}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-zinc-300">
                {tr(
                  'اختر المستوى: سهل · متوسط · صعب — لا يتطلب اتصالاً بالشبكة أو تسجيل دخول.',
                  'Choose difficulty: Easy · Medium · Hard — works completely offline with no sign-in needed.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold shrink-0">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-emerald-700 dark:text-emerald-300 tabular-nums">
              <Trophy className="w-3.5 h-3.5 text-amber-500" />
              <span>{tr(`فوز: ${stats.wins}`, `Wins: ${stats.wins}`)}</span>
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 tabular-nums">
              {tr(`خسارة: ${stats.losses}`, `Losses: ${stats.losses}`)}
            </span>
          </div>
        </div>

        <ChessArena
          me={offlineUser}
          onlineRoom={null}
          offlineBotOnly
          onSendBoardWs={() => {}}
          onRecordLocalResult={(won) => handleRecordResult(won)}
          onShareVictory={() => {}}
        />
      </main>
    </div>
  );
};
