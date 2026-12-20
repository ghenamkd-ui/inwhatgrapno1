import React, { useEffect, useState } from 'react';
import { ArrowRight, Bot, Eye, EyeOff, Loader2, Lock, Mail, Moon, PhoneCall, Shield, Sun, Trash2, Upload, User as UserIcon, WifiOff } from 'lucide-react';
import type { AuthStatusResponse, User } from '../types';
import { useDeviceLayout } from '../contexts/DeviceLayoutContext';
import { useLanguage } from '../contexts/LanguageContext';
import { ApiError, apiRequest, type SavedAccountSession } from '../utils/api';
import { findPersonalVaultByIdentifier } from '../utils/accountVault';
import { Avatar, UserBadges } from './Avatar';
import { CreatorCopyrightBanner } from './CreatorCopyrightBanner';
import { DeviceModeCycleButton, DeviceModeSelector } from './DeviceModeSwitcher';
import { LanguageQuickToggle } from './LanguageQuickToggle';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  darkMode: boolean;
  onToggleDark: () => void;
  onAuthenticated: (token: string, user: User) => Promise<void> | void;
  savedAccounts?: SavedAccountSession[];
  switchingAccountId?: string | null;
  authNoticeError?: string | null;
  onSelectSavedAccount?: (account: SavedAccountSession) => Promise<void>;
  onRemoveSavedAccount?: (userId: string) => void;
  maintenanceAdminMode?: boolean;
  onBackToMaintenance?: () => void;
  onMaintenanceBlocked?: (message: string) => void;
  isOffline?: boolean;
  onPlayOfflineChess?: () => void;
}

type AuthMode = 'login' | 'register';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  darkMode,
  onToggleDark,
  onAuthenticated,
  savedAccounts = [],
  switchingAccountId = null,
  authNoticeError = null,
  onSelectSavedAccount,
  onRemoveSavedAccount,
  maintenanceAdminMode = false,
  onBackToMaintenance,
  onMaintenanceBlocked,
  isOffline = false,
  onPlayOfflineChess,
}) => {
  const { resolvedMode } = useDeviceLayout();
  const { isRtl, tr } = useLanguage();
  const isPhone = resolvedMode === 'phone';
  const isTablet = resolvedMode === 'tablet';
  const [mode, setMode] = useState<AuthMode>('login');
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);

  // Form fields
  const [identifier, setIdentifier] = useState('');
  const [contact, setContact] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [networkErrorDetected, setNetworkErrorDetected] = useState(false);

  const [canInitializeOfficial, setCanInitializeOfficial] = useState(false);

  // Personal account restore from backup on login
  const [showRestoreBox, setShowRestoreBox] = useState(false);
  const [restoreBackupJson, setRestoreBackupJson] = useState<Record<string, unknown> | null>(null);
  const [restoreUsernameLabel, setRestoreUsernameLabel] = useState<string | null>(null);
  const [restorePassword, setRestorePassword] = useState('');

  const handlePickRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { kind?: string; user?: { username?: string } };
      if (parsed?.kind !== 'inwhatgrap-user-backup' || !parsed?.user?.username) {
        setRestoreBackupJson(null);
        setRestoreUsernameLabel(null);
        setError(tr('الملف المختار ليس نسخة حساب صالحة.', 'The selected file is not a valid account backup.'));
        return;
      }
      setRestoreBackupJson(parsed as Record<string, unknown>);
      setRestoreUsernameLabel(parsed.user.username);
    } catch {
      setRestoreBackupJson(null);
      setRestoreUsernameLabel(null);
      setError(tr('تعذر قراءة ملف النسخة الاحتياطية.', 'Could not read the backup file.'));
    }
  };

  const handleRestoreAccountSubmit = async () => {
    if (!restoreBackupJson) {
      setError(tr('يرجى اختيار ملف نسخة الحساب أولاً.', 'Please select an account backup file first.'));
      return;
    }
    if (!restorePassword || restorePassword.length < 6) {
      setError(tr('يرجى إدخال كلمة مرور الحساب للتحقق.', 'Please enter your account password to verify.'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/restore-account', {
        method: 'POST',
        body: JSON.stringify({ backup: restoreBackupJson, password: restorePassword }),
      });
      if (!res?.token || !res?.user?.id) {
        throw new Error(tr('تعذر استلام بيانات الحساب من الخادم.', 'Unable to receive account data from the server.'));
      }
      await onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('تعذر استعادة الحساب.', 'Failed to restore account.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiRequest<AuthStatusResponse>('/api/auth/status')
      .then((res) => setStatus(res))
      .catch(() => {});
  }, []);

  const handleInitializeOfficialAccount = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          contact: identifier.trim(),
          fullName: tr('الحساب الرسمي للتطبيق', 'Official App Account'),
          username: 'inwhatgrap',
          password,
        }),
      });
      if (!res?.token || !res?.user?.id) {
        throw new Error(tr('تعذر استلام بيانات الحساب الرسمي من الخادم.', 'Unable to receive official account data from the server.'));
      }
      await onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('تعذر تفعيل الحساب الرسمي.', 'Failed to activate official account.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCanInitializeOfficial(false);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        });
        if (!res?.token || !res?.user?.id) {
          throw new Error(tr('تعذر استلام بيانات الحساب من الخادم.', 'Unable to receive account data from the server.'));
        }
        await onAuthenticated(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ contact, fullName, username, password }),
        });
        if (!res?.token || !res?.user?.id) {
          throw new Error(tr('تعذر استلام بيانات الحساب من الخادم.', 'Unable to receive account data from the server.'));
        }
        await onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      if (err instanceof ApiError && err.maintenance && onMaintenanceBlocked) {
        onMaintenanceBlocked(err.message);
        return;
      }
      const cleanIdentifier = identifier.trim().toLowerCase();
      if (
        mode === 'login' &&
        err instanceof ApiError &&
        (err.status === 401 || err.status === 404) &&
        cleanIdentifier !== 'ghenamkd@gmail.com' &&
        cleanIdentifier !== 'inwhatgrap'
      ) {
        const vaultBackup = await findPersonalVaultByIdentifier(identifier);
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
              await onAuthenticated(restored.token, restored.user);
              return;
            }
          } catch (restoreErr) {
            setError(
              restoreErr instanceof Error ? restoreErr.message : tr('تعذر إتمام العملية.', 'Unable to complete the request.')
            );
            return;
          }
        }
      }
      if (err instanceof ApiError && err.status === 0) {
        setNetworkErrorDetected(true);
      }
      let currentStatus = status;
      if (!currentStatus && !(err instanceof ApiError && err.status === 0)) {
        currentStatus = await apiRequest<AuthStatusResponse>('/api/auth/status').catch(() => null);
        if (currentStatus) setStatus(currentStatus);
      }
      if (
        mode === 'login' &&
        currentStatus?.adminNeedsClaim &&
        cleanIdentifier === 'ghenamkd@gmail.com' &&
        password.length >= 6
      ) {
        setCanInitializeOfficial(true);
        setError(null);
      } else {
        const msg = err instanceof Error ? err.message : tr('تعذر إتمام العملية.', 'Unable to complete the request.');
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const showOfflineCard = Boolean(onPlayOfflineChess && (isOffline || networkErrorDetected));

  return (
    <div
      className={`min-h-[100dvh] bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 flex flex-col ${
        isPhone ? 'max-w-[440px] mx-auto w-full sm:border-x sm:border-slate-200 dark:sm:border-zinc-800 sm:shadow-xl' : ''
      }`}
    >
      {/* Top minimal bar */}
      <header
        className={`w-full mx-auto flex items-center justify-between gap-2 ${
          isPhone ? 'px-3.5 py-3' : isTablet ? 'max-w-4xl px-5 py-4' : 'max-w-6xl px-6 py-4'
        }`}
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/pwa-512x512.png"
            alt={tr('شعار inwhatgrap', 'inwhatgrap logo')}
            referrerPolicy="no-referrer"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover shadow-sm"
          />
          <span className="text-lg sm:text-xl font-bold tracking-tight font-['Plus_Jakarta_Sans'] whitespace-nowrap">
            inwhatgrap
          </span>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <DeviceModeCycleButton compact={isPhone} />
          <LanguageQuickToggle compact={isPhone} />
          {!isPhone && <PWAInstallButton />}
          <button
            type="button"
            onClick={onToggleDark}
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            aria-label={tr('تبديل المظهر', 'Toggle theme')}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Creator Ownership & Sultanate of Oman Flag */}
      <div
        className={`w-full mx-auto ${
          isPhone ? 'px-3.5 pt-1 pb-2' : isTablet ? 'max-w-3xl px-5 pt-1 pb-2' : 'max-w-6xl px-6 pt-1 pb-2'
        }`}
      >
        <CreatorCopyrightBanner variant="hero" />
      </div>

      {/* Main Split adapted to Phone / iPad / Desktop */}
      <main
        className={`flex-1 w-full mx-auto items-center ${
          isPhone
            ? 'px-3.5 py-3 flex flex-col gap-5'
            : isTablet
              ? 'max-w-3xl px-5 py-5 flex flex-col gap-6'
              : 'max-w-6xl px-6 py-6 grid grid-cols-12 gap-8'
        }`}
      >
        {/* Merged Cover Showcase */}
        <section
          className={
            isPhone
              ? 'order-2 w-full flex flex-col gap-3 pb-4'
              : isTablet
                ? 'order-2 w-full flex flex-col gap-4'
                : 'col-span-7 flex flex-col gap-6'
          }
        >
          <div className="relative rounded-3xl overflow-hidden border border-slate-200 dark:border-zinc-800 bg-zinc-900 aspect-[16/9] shadow-sm">
            <img
              src="/src/assets/images/inwhatgrap_cover_1795889559236.jpg"
              alt={tr('غلاف inwhatgrap المدمج بين انستغرام وواتساب', 'inwhatgrap merged Instagram and WhatsApp cover')}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex flex-col justify-end p-4 sm:p-8">
              <h1 className="text-lg sm:text-3xl font-bold text-white leading-tight [text-wrap:balance]">
                {tr('عالم انستغرام وواتساب في مكان واحد', 'Instagram & WhatsApp together in one place')}
              </h1>
              <p className="mt-1.5 text-xs sm:text-base text-zinc-200 max-w-xl leading-relaxed">
                {tr(
                  'انشر القصص والريلز والمنشورات، وتواصل فوراً في دردشات خاصة وقروبات مع مكالمات صوت وفيديو مجانية.',
                  'Share stories, reels, and posts, and connect instantly in private chats and groups with free voice and video calls.'
                )}
              </p>
            </div>
          </div>

          <div className={`grid gap-3 text-sm ${isPhone ? 'grid-cols-1' : 'grid-cols-3 gap-4'}`}>
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
              <p className="font-semibold text-slate-900 dark:text-white">
                {tr('منشورات وقصص وريلز', 'Posts, Stories & Reels')}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'تغذية بصرية، تفاعل مباشر، ومشاركة فورية في المحادثات.',
                  'Visual feed, live reactions, and instant chat sharing.'
                )}
              </p>
            </div>
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
              <p className="font-semibold text-slate-900 dark:text-white">
                {tr('دردشة وقروبات حية', 'Live Chats & Groups')}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'رسائل فورية، تسجيلات صوتية، وإنشاء مجموعات بمرونة كاملة.',
                  'Instant messaging, voice notes, and flexible group creation.'
                )}
              </p>
            </div>
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
              <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4 text-emerald-500" />
                <span>{tr('اتصالات مجانية', 'Free Calls')}</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'مكالمات صوتية ومرئية فردية وجماعية بدون أي رسوم.',
                  'Free 1-on-1 and group voice & video calls.'
                )}
              </p>
            </div>
          </div>

          {isPhone && (
            <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-3">
              <PWAInstallButton />
              <DeviceModeSelector />
            </div>
          )}
        </section>

        {/* Auth Form Card */}
        <section className={isPhone || isTablet ? 'order-1 w-full' : 'col-span-5'}>
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-8 shadow-sm">
            <div className="flex flex-col items-center text-center mb-6">
              <img
                src="/pwa-512x512.png"
                alt="inwhatgrap"
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-2xl object-cover mb-3 shadow-sm"
              />
              <h2 className="text-2xl font-bold tracking-tight font-['Plus_Jakarta_Sans']">
                inwhatgrap
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                {mode === 'register'
                  ? tr('أنشئ حسابك كما في انستغرام وابدأ التواصل فوراً', 'Create your account and start connecting right away')
                  : tr('سجّل الدخول للوصول إلى حسابك ومحادثاتك', 'Sign in to access your account and chats')}
              </p>
            </div>

            {showOfflineCard && onPlayOfflineChess && (
              <div className="mb-5 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/80 space-y-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <WifiOff className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {tr('لا يوجد اتصال بالإنترنت', 'No internet connection')}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
                      {tr(
                        'بإمكانك اللعب فوراً بدون شبكة وبدون كلمة مرور في لعبة الشطرنج ضد البوت.',
                        'You can play Chess vs Bot offline right away without network or password.'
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
                    · {tr('سهل / متوسط / صعب', 'Easy / Medium / Hard')}
                  </span>
                </button>
              </div>
            )}

            {/* Saved accounts quick entry */}
            {savedAccounts.length > 0 && onSelectSavedAccount && (
              <div className="mb-5 p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700/80 space-y-2">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300 px-0.5">
                  {tr('حسابات محفوظة على هذا الجهاز:', 'Saved accounts on this device:')}
                </p>
                <div className="space-y-1.5">
                  {savedAccounts.map((acc) => {
                    const isSwitching = switchingAccountId === acc.id;
                    return (
                      <div
                        key={acc.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
                      >
                        <button
                          type="button"
                          disabled={Boolean(switchingAccountId)}
                          onClick={() => onSelectSavedAccount(acc)}
                          className="flex-1 min-w-0 flex items-center gap-2.5 text-start"
                        >
                          <Avatar src={acc.avatarUrl} name={acc.fullName} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-bold truncate">{acc.fullName}</span>
                              <UserBadges
                                isVerified={acc.isVerified}
                                isAdmin={acc.role === 'admin'}
                                isAssistantAdmin={acc.role === 'assistant_admin'}
                              />
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate" dir="ltr">
                              @{acc.username}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold shrink-0 flex items-center gap-1">
                            {isSwitching && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>{tr('دخول', 'Sign in')}</span>
                          </span>
                        </button>
                        {onRemoveSavedAccount && (
                          <button
                            type="button"
                            disabled={Boolean(switchingAccountId)}
                            onClick={() => onRemoveSavedAccount(acc.id)}
                            className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0"
                            title={tr('إزالة الحساب المحفوظ', 'Remove saved account')}
                            aria-label={tr('إزالة الحساب المحفوظ', 'Remove saved account')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {maintenanceAdminMode && (
              <div className="mb-5 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{tr('دخول المدير العام للتحكم في التطبيق', 'App Director sign-in for system control')}</span>
                  </span>
                  {onBackToMaintenance && (
                    <button
                      type="button"
                      onClick={onBackToMaintenance}
                      className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300 hover:underline flex items-center gap-1 shrink-0"
                    >
                      <ArrowRight className={`w-3 h-3 ${isRtl ? '' : 'rotate-180'}`} />
                      <span>{tr('رجوع', 'Back')}</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                  {tr(
                    'أدخل بيانات حساب المدير العام للدخول وتعديل التطبيق أو التحكم في وضع الصيانة وتغيير وجهة الرابط.',
                    'Enter the App Director credentials to manage the app, maintenance mode, or redirect settings.'
                  )}
                </p>
              </div>
            )}

            {/* Mode Segmented Tabs (Strictly Login & Register) */}
            {!maintenanceAdminMode && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tr('تسجيل الدخول', 'Sign In')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setShowRestoreBox(false);
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tr('حساب جديد', 'Create Account')}
                </button>
              </div>
            )}

            {(error || authNoticeError) && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {error || authNoticeError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'login' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                      {tr('اسم المستخدم، البريد أو الهاتف', 'Username, email, or phone')}
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={tr('username أو البريد الإلكتروني', 'username or email')}
                        className="w-full h-11 ps-10 pe-3 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                      {tr('كلمة المرور', 'Password')}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 ps-10 pe-10 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        aria-label={tr('إظهار كلمة المرور', 'Show password')}
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                      {tr('رقم الهاتف أو البريد الإلكتروني', 'Phone number or email')}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        placeholder={tr('name@example.com أو +966...', 'name@example.com or +1...')}
                        className="w-full h-11 ps-10 pe-3 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                      {tr('الاسم الكامل', 'Full name')}
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={tr('مثال: أحمد العتيبي', 'e.g. Alex Morgan')}
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                      {tr('اسم المستخدم (بالإنجليزية)', 'Username (English letters/numbers)')}
                    </label>
                    <div className="relative" dir="ltr">
                      <span className="text-slate-400 text-sm absolute left-3.5 top-1/2 -translate-y-1/2">@</span>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))}
                        placeholder="ahmed.dev"
                        className="w-full h-11 pl-8 pr-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                      {tr('كلمة المرور (6 أحرف فأكثر)', 'Password (6+ characters)')}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 ps-10 pe-10 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        aria-label={tr('إظهار كلمة المرور', 'Show password')}
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-xl font-semibold text-sm text-white transition-all flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60"
              >
                {loading
                  ? tr('جاري المعالجة...', 'Processing...')
                  : mode === 'register'
                    ? tr('إنشاء الحساب والدخول', 'Create account & sign in')
                    : tr('تسجيل الدخول', 'Sign In')}
              </button>

              {canInitializeOfficial && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                    {tr(
                      'هذا الحساب الرسمي غير مهيأ بكلمة مرور محفوظة في إعدادات الخادم بعد. اضغط أدناه لاعتماد كلمة المرور الحالية والدخول مباشرة.',
                      'This official account does not yet have a saved password on the server. Click below to set the current password and sign in.'
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleInitializeOfficialAccount}
                    className="w-full h-10 rounded-xl font-semibold text-xs text-white bg-emerald-600 hover:bg-emerald-700 transition"
                  >
                    {tr('اعتماد كلمة المرور والدخول للحساب الرسمي', 'Confirm password & sign in to official account')}
                  </button>
                </div>
              )}

              {mode === 'login' && (
                <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRestoreBox((v) => !v);
                      setError(null);
                    }}
                    className="w-full py-2 rounded-xl text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center justify-center gap-1.5 transition"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {showRestoreBox
                        ? tr('إخفاء استعادة النسخة', 'Hide backup restore')
                        : tr('استعادة حسابك من نسخة محفوظة', 'Restore account from backup')}
                    </span>
                  </button>

                  {showRestoreBox && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 space-y-2.5">
                      <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-relaxed">
                        {tr(
                          'اختر ملف نسخة الحساب الذي حفظته مسبقاً من ملفك الشخصي ثم أدخل كلمة المرور للدخول فوراً:',
                          'Select the account backup file you exported from your profile, then enter your password to sign in:'
                        )}
                      </p>
                      <label className="w-full h-10 px-3 rounded-xl border border-dashed border-emerald-400 dark:border-emerald-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-2 cursor-pointer hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition">
                        <Upload className="w-4 h-4" />
                        <span>
                          {restoreUsernameLabel
                            ? tr(`تم اختيار حساب @${restoreUsernameLabel}`, `Selected @${restoreUsernameLabel}`)
                            : tr('اختيار ملف نسخة الحساب (.json)', 'Choose account backup file (.json)')}
                        </span>
                        <input
                          type="file"
                          accept="application/json,.json"
                          onChange={handlePickRestoreFile}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="password"
                        value={restorePassword}
                        onChange={(e) => setRestorePassword(e.target.value)}
                        placeholder={tr('أدخل كلمة مرور الحساب للتحقق', 'Enter account password to verify')}
                        className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={loading || !restoreBackupJson}
                        onClick={handleRestoreAccountSubmit}
                        className="w-full h-10 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition"
                      >
                        {loading ? tr('جاري الاستعادة...', 'Restoring...') : tr('استعادة الحساب والدخول', 'Restore account & sign in')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>
        </section>
      </main>

      <CreatorCopyrightBanner variant="footer" className="border-t border-slate-200/70 dark:border-zinc-800/70 mt-4" />
    </div>
  );
};
