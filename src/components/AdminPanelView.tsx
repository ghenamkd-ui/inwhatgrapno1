import React, { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Film,
  Flag,
  Flame,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  Pin,
  Plus,
  Power,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';
import type {
  AdminOverview,
  Conversation,
  FriendStreak,
  MaintenanceState,
  ModerationReport,
  PostItem,
  RedirectState,
  StoryItem,
  User,
} from '../types';
import {
  apiRequest,
  clearAdminRedirectVault,
  formatRelativeTime,
  getDisplayedFollowersCount,
  getDisplayedFollowingCount,
  getSafeExternalHttpUrl,
  loadAdminRedirectVault,
  saveAdminRedirectVault,
} from '../utils/api';
import { Avatar, UserBadges } from './Avatar';
import { useLanguage } from '../contexts/LanguageContext';

interface AdminPanelViewProps {
  me: User;
  users: User[];
  posts: PostItem[];
  stories: StoryItem[];
  conversations: Conversation[];
  streaks: FriendStreak[];
  reports?: ModerationReport[];
  maintenance: MaintenanceState;
  onMaintenanceUpdated: (next: MaintenanceState) => void;
  redirect: RedirectState;
  onRedirectUpdated: (next: RedirectState) => void;
  onPreviewRedirectUrl?: (url: string) => void;
  onOpenWeeklyChallenge?: () => void;
  onAdminUpdateUser: (
    userId: string,
    patch: Partial<User> & { targetFollowersCount?: number; targetFollowingCount?: number }
  ) => Promise<void>;
  onAdminDeleteUser: (userId: string) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onDeleteStory: (storyId: string) => Promise<void>;
  onDeleteConversation: (convId: string) => Promise<void>;
  onStreakUpdated: (streak: FriendStreak) => void;
  onUserUpdated: (user: User) => void;
  onReportUpdated?: (report: ModerationReport) => void;
  onOpenProfile: (userId: string) => void;
  onOpenConversation: (convId: string) => void;
  onRestoredBackup: () => Promise<void>;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  me,
  users,
  posts,
  stories,
  conversations,
  streaks,
  reports = [],
  maintenance,
  onMaintenanceUpdated,
  redirect,
  onRedirectUpdated,
  onPreviewRedirectUrl,
  onOpenWeeklyChallenge,
  onAdminUpdateUser,
  onAdminDeleteUser,
  onDeletePost,
  onDeleteStory,
  onDeleteConversation,
  onStreakUpdated,
  onUserUpdated,
  onReportUpdated,
  onOpenProfile,
  onOpenConversation,
  onRestoredBackup,
}) => {
  const { tr, language, isRtl } = useLanguage();
  const numLocale = language === 'en' ? 'en-US' : 'en-US';
  const [section, setSection] = useState<'users' | 'reports' | 'content' | 'groups' | 'streaks'>('users');
  const [userFilter, setUserFilter] = useState<'all' | 'assistants' | 'suspended'>('all');
  const [query, setQuery] = useState('');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [confirmReportDeleteId, setConfirmReportDeleteId] = useState<string | null>(null);
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const isPrimaryAdmin = me.role === 'admin';

  // Maintenance mode controls (Primary Admin only)
  const defaultMaintenanceMsg = tr(
    'تم توقيف التطبيق للصيانة وشكراً',
    'The app is currently paused for maintenance. Thank you.'
  );
  const [maintenanceDraftMsg, setMaintenanceDraftMsg] = useState(
    maintenance.message || defaultMaintenanceMsg
  );
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);

  // Smart Link Redirect controls (Primary Admin only)
  const defaultRedirectMsg = tr(
    'يتوفر تحديث جديد للتطبيق — اضغط للانتقال إلى النسخة المحدثة',
    'A new update is available — tap to open the updated version'
  );
  const [redirectDraftUrl, setRedirectDraftUrl] = useState(redirect.targetUrl || '');
  const [redirectDraftMsg, setRedirectDraftMsg] = useState(
    redirect.message || defaultRedirectMsg
  );
  const [redirectDraftAuto, setRedirectDraftAuto] = useState<boolean>(redirect.autoRedirect);
  const [redirectBusy, setRedirectBusy] = useState(false);
  const [showPermanentPinBox, setShowPermanentPinBox] = useState(false);
  const [copiedEnvPin, setCopiedEnvPin] = useState(false);

  // Per-user followers/following editor (Primary Admin only)
  const [editingFollowersUserId, setEditingFollowersUserId] = useState<string | null>(null);
  const [targetFollowersInput, setTargetFollowersInput] = useState('');
  const [targetFollowingInput, setTargetFollowingInput] = useState('');
  const [followersBusyId, setFollowersBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (maintenance.message) {
      setMaintenanceDraftMsg(maintenance.message);
    }
  }, [maintenance.message]);

  useEffect(() => {
    setRedirectDraftUrl(redirect.targetUrl || '');
    setRedirectDraftMsg(redirect.message || defaultRedirectMsg);
    setRedirectDraftAuto(Boolean(redirect.autoRedirect));
  }, [redirect.targetUrl, redirect.message, redirect.autoRedirect, defaultRedirectMsg]);

  // Admin Streak Boost state
  const [pairUserA, setPairUserA] = useState<string>(() => me.id);
  const [pairUserB, setPairUserB] = useState<string>(
    () => users.find((u) => u.id !== me.id)?.id || ''
  );
  const [customStreakCount, setCustomStreakCount] = useState('');
  const [snapTargetUserId, setSnapTargetUserId] = useState<string>(() => me.id);
  const [streakBusy, setStreakBusy] = useState(false);

  const handleUpdateMaintenance = async (nextEnabled: boolean, msgOverride?: string) => {
    if (!isPrimaryAdmin) return;
    setMaintenanceBusy(true);
    setBackupNotice(null);
    try {
      const cleanMsg = (msgOverride ?? maintenanceDraftMsg).trim() || defaultMaintenanceMsg;
      const res = await apiRequest<{ maintenance: MaintenanceState }>('/api/admin/maintenance', {
        method: 'POST',
        body: JSON.stringify({ enabled: nextEnabled, message: cleanMsg }),
      });
      onMaintenanceUpdated(res.maintenance);
      setBackupNotice(
        res.maintenance.enabled
          ? tr(
              'تم تفعيل وضع الصيانة: التطبيق متوقف الآن للمستخدمين ويظهر لهم إشعار الصيانة، ويمكنك التعديل بحرية.',
              'Maintenance mode enabled: the app is paused for users with the maintenance notice while you can continue managing freely.'
            )
          : tr(
              'تم إيقاف وضع الصيانة وإعادة تشغيل التطبيق للجميع.',
              'Maintenance mode disabled and the app is back online for everyone.'
            )
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('تعذر تحديث وضع الصيانة.', 'Could not update maintenance mode.')
      );
    } finally {
      setMaintenanceBusy(false);
    }
  };

  const handleUpdateRedirect = async (nextEnabled: boolean) => {
    if (!isPrimaryAdmin) return;
    setBackupNotice(null);
    const trimmedUrl = redirectDraftUrl.trim();
    const safeUrl = trimmedUrl ? getSafeExternalHttpUrl(trimmedUrl) : '';
    if (nextEnabled && !safeUrl) {
      setBackupNotice(
        tr(
          'يرجى إدخال رابط صفحة محدثة صحيح يبدأ بـ https:// أو http://.',
          'Please enter a valid target URL starting with https:// or http://.'
        )
      );
      return;
    }
    if (trimmedUrl && !safeUrl) {
      setBackupNotice(
        tr(
          'صيغة الرابط غير صالحة؛ تأكد من أنه يبدأ بـ https:// أو http://.',
          'Invalid URL format; make sure it starts with https:// or http://.'
        )
      );
      return;
    }
    setRedirectBusy(true);
    try {
      const cleanMsg = redirectDraftMsg.trim() || defaultRedirectMsg;
      const res = await apiRequest<{ redirect: RedirectState }>('/api/admin/redirect', {
        method: 'POST',
        body: JSON.stringify({
          enabled: nextEnabled,
          targetUrl: safeUrl,
          message: cleanMsg,
          autoRedirect: redirectDraftAuto,
        }),
      });
      saveAdminRedirectVault(res.redirect);
      onRedirectUpdated(res.redirect);
      setBackupNotice(
        res.redirect.enabled
          ? tr(
              'تم تفعيل تغيير وجهة الرابط وحفظ نسخة احتياطية في متصفحك لاستعادته تلقائياً.',
              'Redirect enabled and backed up in your browser for automatic restoration.'
            )
          : tr(
              'تم إيقاف تحويل الرابط وعاد التطبيق للعمل محلياً بشكل طبيعي.',
              'Redirect disabled and the app resumed normal operation.'
            )
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error
          ? err.message
          : tr('تعذر تحديث إعدادات تغيير وجهة الرابط.', 'Could not update redirect settings.')
      );
    } finally {
      setRedirectBusy(false);
    }
  };

  const handleClearSavedRedirect = async () => {
    if (!isPrimaryAdmin) return;
    setRedirectBusy(true);
    setBackupNotice(null);
    try {
      const res = await apiRequest<{ redirect: RedirectState }>('/api/admin/redirect', {
        method: 'POST',
        body: JSON.stringify({
          enabled: false,
          targetUrl: '',
          message: defaultRedirectMsg,
          autoRedirect: false,
        }),
      });
      clearAdminRedirectVault();
      setRedirectDraftUrl('');
      onRedirectUpdated(res.redirect);
      setBackupNotice(
        tr('تم مسح الرابط المحفوظ من السيرفر والمتصفح.', 'Saved redirect URL cleared from server and browser.')
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('تعذر مسح الرابط المحفوظ.', 'Could not clear saved redirect URL.')
      );
    } finally {
      setRedirectBusy(false);
    }
  };

  const openFollowersEditor = (target: User) => {
    if (editingFollowersUserId === target.id) {
      setEditingFollowersUserId(null);
      return;
    }
    setEditingFollowersUserId(target.id);
    setTargetFollowersInput(String(getDisplayedFollowersCount(target)));
    setTargetFollowingInput(String(getDisplayedFollowingCount(target)));
  };

  const handleSaveFollowers = async (target: User) => {
    if (!isPrimaryAdmin) return;
    const nextFollowers = Math.max(0, Math.floor(Number(targetFollowersInput) || 0));
    const nextFollowing = Math.max(0, Math.floor(Number(targetFollowingInput) || 0));
    setFollowersBusyId(target.id);
    setBackupNotice(null);
    try {
      await onAdminUpdateUser(target.id, {
        targetFollowersCount: nextFollowers,
        targetFollowingCount: nextFollowing,
      });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.id === target.id
                  ? {
                      ...u,
                      followerBoost: Math.max(0, nextFollowers - u.followers.length),
                      followingBoost: Math.max(0, nextFollowing - u.following.length),
                    }
                  : u
              ),
            }
          : prev
      );
      setEditingFollowersUserId(null);
      setBackupNotice(
        tr(
          `تم تحديث متابعي ${target.fullName} إلى ${nextFollowers.toLocaleString(numLocale)} متابع.`,
          `Updated ${target.fullName}'s followers to ${nextFollowers.toLocaleString(numLocale)}.`
        )
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('تعذر تعديل عدد المتابعين.', 'Could not update followers count.')
      );
    } finally {
      setFollowersBusyId(null);
    }
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const snapshot = await apiRequest<Record<string, unknown>>('/api/admin/backup');
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `inwhatgrap-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupNotice(tr('تم تنزيل ملف النسخة الاحتياطية بنجاح.', 'Backup file downloaded successfully.'));
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('تعذر تنزيل النسخة الاحتياطية.', 'Could not download backup.')
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { data?: unknown };
      const res = await apiRequest<{ ok: boolean; counts: { users: number; posts: number } }>(
        '/api/admin/restore',
        {
          method: 'POST',
          body: JSON.stringify({ data: parsed?.data ?? parsed }),
        }
      );
      await onRestoredBackup();
      setBackupNotice(
        tr(
          `تمت الاستعادة: ${res.counts.users} حساب و${res.counts.posts} منشور.`,
          `Restored: ${res.counts.users} accounts and ${res.counts.posts} posts.`
        )
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('ملف النسخة الاحتياطية غير صالح.', 'Invalid backup file.')
      );
    } finally {
      setBackupBusy(false);
    }
  };

  useEffect(() => {
    apiRequest<AdminOverview>('/api/admin/overview')
      .then(setOverview)
      .catch(() => {});
  }, [users.length, posts.length, stories.length, conversations.length, reports.length]);

  const allUsers = overview?.users || users;
  const allStreaks = overview?.streaks || streaks;

  const mergedReportsMap = new Map<string, ModerationReport>();
  for (const r of overview?.reports || []) mergedReportsMap.set(r.id, r);
  for (const r of reports) mergedReportsMap.set(r.id, r);
  const allReports = Array.from(mergedReportsMap.values()).sort(
    (a, b) => b.createdAt - a.createdAt
  );
  const pendingReportsCount = allReports.filter((r) => r.status === 'pending').length;

  const assistantsCount = allUsers.filter((u) => u.role === 'assistant_admin').length;

  const filteredUsers = allUsers.filter((u) => {
    if (userFilter === 'assistants' && u.role !== 'assistant_admin') return false;
    if (userFilter === 'suspended' && !u.isSuspended) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.contact || '').toLowerCase().includes(q)
    );
  });

  const handleToggleAssistant = async (target: User) => {
    if (!isPrimaryAdmin) return;
    const nextRole = target.role === 'assistant_admin' ? 'user' : 'assistant_admin';
    setRoleBusyId(target.id);
    setBackupNotice(null);
    try {
      await onAdminUpdateUser(target.id, { role: nextRole });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === target.id ? { ...u, role: nextRole } : u)),
            }
          : prev
      );
      setBackupNotice(
        nextRole === 'assistant_admin'
          ? tr(
              `تم تعيين ${target.fullName} كمساعد مدير احتياطي بنجاح.`,
              `Assigned ${target.fullName} as backup assistant admin.`
            )
          : tr(
              `تمت إزالة صلاحية مساعد المدير عن ${target.fullName}.`,
              `Removed assistant admin role from ${target.fullName}.`
            )
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('تعذر تحديث صلاحية المساعد.', 'Could not update assistant role.')
      );
    } finally {
      setRoleBusyId(null);
    }
  };

  const filteredReports = allReports.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const reporter = allUsers.find((u) => u.id === r.reporterId);
    const target = allUsers.find((u) => u.id === r.targetUserId);
    return (
      r.reason.toLowerCase().includes(q) ||
      (reporter?.fullName.toLowerCase().includes(q) ?? false) ||
      (reporter?.username.toLowerCase().includes(q) ?? false) ||
      (target?.fullName.toLowerCase().includes(q) ?? false) ||
      (target?.username.toLowerCase().includes(q) ?? false)
    );
  });

  const handleReportAction = async (
    report: ModerationReport,
    action: 'suspend' | 'dismiss' | 'resolve',
    adminNote?: string
  ) => {
    setReportBusyId(report.id);
    setBackupNotice(null);
    try {
      const res = await apiRequest<{ report: ModerationReport; updatedUser?: User }>(
        `/api/admin/reports/${report.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action, adminNote }),
        }
      );
      onReportUpdated?.(res.report);
      if (res.updatedUser) {
        onUserUpdated(res.updatedUser);
      }
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              reports: prev.reports.map((x) => (x.id === res.report.id ? res.report : x)),
              users: res.updatedUser
                ? prev.users.map((u) => (u.id === res.updatedUser!.id ? res.updatedUser! : u))
                : prev.users,
            }
          : prev
      );
      setBackupNotice(
        action === 'suspend'
          ? tr('تم تجميد الحساب المُبلَّغ عنه وإغلاق البلاغ.', 'Reported account suspended and report closed.')
          : action === 'dismiss'
            ? tr('تم تجاهل البلاغ.', 'Report dismissed.')
            : tr('تم تحديث حالة البلاغ.', 'Report status updated.')
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('تعذر تنفيذ الإجراء على البلاغ.', 'Could not perform report action.')
      );
    } finally {
      setReportBusyId(null);
    }
  };

  const allConversations = overview?.conversations || conversations;

  const adjustFriendStreak = async (
    userAId: string,
    userBId: string,
    opts: { delta?: number; setCount?: number }
  ) => {
    if (!userAId || !userBId || userAId === userBId) {
      setBackupNotice(
        tr('يرجى اختيار حسابين مختلفين لتعديل الستريك بينهما.', 'Please select two different accounts to adjust their streak.')
      );
      return;
    }
    setStreakBusy(true);
    setBackupNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; streak?: FriendStreak }>(
        '/api/admin/streaks/adjust',
        {
          method: 'POST',
          body: JSON.stringify({ userAId, userBId, ...opts }),
        }
      );
      if (res.streak) {
        onStreakUpdated(res.streak);
        setOverview((prev) => {
          if (!prev) return prev;
          const exists = prev.streaks.some((s) => s.id === res.streak!.id);
          const nextStreaks = exists
            ? prev.streaks.map((s) => (s.id === res.streak!.id ? res.streak! : s))
            : [...prev.streaks, res.streak!];
          return { ...prev, streaks: nextStreaks };
        });
        setBackupNotice(
          tr(
            `تم تحديث الستريك بين الصديقين إلى ${res.streak.count} يوم.`,
            `Updated friend streak to ${res.streak.count} days.`
          )
        );
      }
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : tr('تعذر تعديل الستريك.', 'Could not adjust streak.'));
    } finally {
      setStreakBusy(false);
    }
  };

  const adjustUserSnapScore = async (userId: string, snapDelta: number) => {
    if (!userId) return;
    setStreakBusy(true);
    setBackupNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; user?: User }>('/api/admin/streaks/adjust', {
        method: 'POST',
        body: JSON.stringify({ snapUserId: userId, snapDelta }),
      });
      if (res.user) {
        onUserUpdated(res.user);
        setOverview((prev) =>
          prev
            ? { ...prev, users: prev.users.map((u) => (u.id === res.user!.id ? res.user! : u)) }
            : prev
        );
        setBackupNotice(
          tr(
            `تم تحديث نقاط سناب ${res.user.fullName} إلى ${res.user.snapCount ?? 0}.`,
            `Updated ${res.user.fullName}'s snap score to ${res.user.snapCount ?? 0}.`
          )
        );
      }
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : tr('تعذر تعديل نقاط السناب.', 'Could not update snap score.')
      );
    } finally {
      setStreakBusy(false);
    }
  };

  const selectedPairStreak = allStreaks.find(
    (s) => pairUserA && pairUserB && s.userIds.includes(pairUserA) && s.userIds.includes(pairUserB)
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2 text-rose-600 dark:text-rose-400">
            {isPrimaryAdmin ? (
              <Shield className="w-6 h-6" />
            ) : (
              <ShieldCheck className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            )}
            <span>
              {isPrimaryAdmin
                ? tr('لوحة إدارة التطبيق الرسمية', 'Official App Admin Panel')
                : tr('لوحة مساعد المدير الاحتياطي', 'Backup Assistant Admin Panel')}
            </span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {isPrimaryAdmin
              ? tr(
                  'تحكم شامل وفوري في الحسابات، مساعدي المدير الاحتياطيين، المنشورات، الريلز، القصص، والقروبات.',
                  'Full real-time control over accounts, backup assistants, posts, reels, stories, and groups.'
                )
              : tr(
                  'صلاحيات مساعدة لإدارة الأعضاء العاديين، البلاغات، والمحتوى كاحتياط لإدارة التطبيق.',
                  'Assistant permissions to manage standard members, reports, and content.'
                )}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {isPrimaryAdmin && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={backupBusy}
                onClick={handleExportBackup}
                className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{tr('حفظ نسخة احتياطية', 'Export Backup')}</span>
              </button>
              <label className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition">
                <Upload className="w-4 h-4" />
                <span>{tr('استعادة نسخة', 'Restore Backup')}</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  disabled={backupBusy}
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </label>
            </div>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('بحث باسم المستخدم أو البريد...', 'Search by username or email...')}
              className="w-full h-10 ps-10 pe-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>
      </div>

      {backupNotice && (
        <div className="px-4 py-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          {backupNotice}
        </div>
      )}

      {/* Primary Admin Only: Maintenance Mode Toggle */}
      {isPrimaryAdmin && (
        <div
          className={`rounded-3xl border p-5 space-y-4 transition ${
            maintenance.enabled
              ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800'
              : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  maintenance.enabled
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200'
                }`}
              >
                <Wrench className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {tr('وضع الصيانة والتطوير (للمدير فقط)', 'Maintenance & Development Mode (Admin Only)')}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                      maintenance.enabled
                        ? 'bg-amber-500 text-white'
                        : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {maintenance.enabled
                      ? tr('التطبيق متوقف للصيانة', 'Paused for Maintenance')
                      : tr('التطبيق يعمل للجميع', 'App Live for Everyone')}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  {tr(
                    'عند إيقاف التطبيق للصيانة يبقى هذا الرابط ثابتاً، ويظهر لجميع المستخدمين إشعار الصيانة فقط بينما تبقى أنت وحدك كمدير قادراً على الدخول والتعديل.',
                    'When paused for maintenance, this URL stays active and shows a maintenance notice to users while you retain full admin access.'
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={maintenanceBusy}
              onClick={() => handleUpdateMaintenance(!maintenance.enabled)}
              className={`h-10 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition disabled:opacity-60 ${
                maintenance.enabled
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-white'
              }`}
            >
              <Power className="w-4 h-4" />
              <span>
                {maintenance.enabled
                  ? tr('إعادة تشغيل التطبيق للجميع', 'Resume App for Everyone')
                  : tr('توقيف التطبيق للصيانة الآن', 'Pause for Maintenance Now')}
              </span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={maintenanceDraftMsg}
              onChange={(e) => setMaintenanceDraftMsg(e.target.value)}
              maxLength={250}
              placeholder={defaultMaintenanceMsg}
              className="flex-1 h-10 px-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {maintenance.enabled && (
              <button
                type="button"
                disabled={maintenanceBusy}
                onClick={() => handleUpdateMaintenance(true)}
                className="h-10 px-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 text-amber-800 dark:text-amber-200 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-950/40 whitespace-nowrap transition disabled:opacity-60"
              >
                {tr('حفظ نص الصيانة', 'Save Maintenance Notice')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Primary Admin Only: Smart Link Redirect */}
      {isPrimaryAdmin && (
        <div
          className={`rounded-3xl border p-5 space-y-4 transition ${
            redirect.enabled
              ? 'bg-indigo-50/70 dark:bg-indigo-950/25 border-indigo-300 dark:border-indigo-800'
              : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  redirect.enabled
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200'
                }`}
              >
                <Link2 className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {tr(
                      'تغيير وجهة الرابط — التحويل للنسخة المحدثة (للمدير فقط)',
                      'Smart Link Redirect — Route to Updated App (Admin Only)'
                    )}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                      redirect.enabled
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                    }`}
                  >
                    {redirect.enabled ? tr('التحويل مفعّل', 'Redirect Active') : tr('التحويل متوقف', 'Redirect Off')}
                  </span>
                  {overview?.serverEnvRedirectConfigured ? (
                    <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                      {tr('مثبّت في السيرفر', 'Pinned on Server')}
                    </span>
                  ) : loadAdminRedirectVault() ? (
                    <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                      {tr('محفوظ بالمتصفح (استعادة تلقائية)', 'Saved in Browser (Auto-Restore)')}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  {tr(
                    'يبقى هذا الرابط ثابتاً كما هو في التطبيق أو المتجر، وعند التفعيل يُحوَّل المستخدمون مباشرة إلى رابط الصفحة المحدثة الجديدة بينما تبقى أنت كمدير قادراً على الدخول هنا وتغيير الرابط أو إيقافه في أي وقت.',
                    'This entry URL stays fixed. When enabled, visitors are routed to the updated URL while you retain full admin control here.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onOpenWeeklyChallenge && (
                <button
                  type="button"
                  onClick={onOpenWeeklyChallenge}
                  className="h-10 px-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap hover:bg-amber-100 dark:hover:bg-amber-950/60 transition"
                >
                  <Trophy className="w-4 h-4" />
                  <span>{tr('التحدي الأسبوعي', 'Weekly Challenge')}</span>
                </button>
              )}
              <button
                type="button"
                disabled={redirectBusy}
                onClick={() => handleUpdateRedirect(!redirect.enabled)}
                className={`h-10 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap transition disabled:opacity-60 ${
                  redirect.enabled
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                }`}
              >
                <ExternalLink className="w-4 h-4" />
                <span>
                  {redirect.enabled
                    ? tr('إيقاف التحويل الآن', 'Disable Redirect Now')
                    : tr('تفعيل التحويل للرابط الجديد', 'Enable Redirect')}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">
                {tr('رابط الصفحة المحدثة (يبدأ بـ https://)', 'Updated Page URL (starts with https://)')}
              </label>
              <input
                type="url"
                dir="ltr"
                value={redirectDraftUrl}
                onChange={(e) => setRedirectDraftUrl(e.target.value)}
                maxLength={500}
                placeholder="https://example.com/updated-app"
                className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1">
                {tr('رسالة الانتقال للمستخدمين', 'Redirect Message for Users')}
              </label>
              <input
                type="text"
                value={redirectDraftMsg}
                onChange={(e) => setRedirectDraftMsg(e.target.value)}
                maxLength={250}
                placeholder={defaultRedirectMsg}
                className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={redirectDraftAuto}
                onChange={(e) => setRedirectDraftAuto(e.target.checked)}
                className="w-4 h-4 rounded accent-indigo-600"
              />
              <span>
                {tr(
                  'تحويل تلقائي سريع للمستخدمين خلال 3 ثوانٍ (مع زر انتقال مباشر)',
                  'Auto-redirect users after 3 seconds (with direct button)'
                )}
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const safePreview = getSafeExternalHttpUrl(redirectDraftUrl);
                if (!safePreview) return null;
                return onPreviewRedirectUrl ? (
                  <button
                    type="button"
                    onClick={() => onPreviewRedirectUrl(safePreview)}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{tr('تجربة الرابط', 'Test Link')}</span>
                  </button>
                ) : (
                  <a
                    href={safePreview}
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{tr('تجربة الرابط', 'Test Link')}</span>
                  </a>
                );
              })()}
              <button
                type="button"
                onClick={() => setShowPermanentPinBox((v) => !v)}
                className="h-9 px-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 inline-flex items-center gap-1.5"
              >
                <Pin className="w-3.5 h-3.5" />
                <span>{tr('تثبيت دائم لا ينحذف', 'Permanent Pin')}</span>
              </button>
              {(redirect.targetUrl || loadAdminRedirectVault()) && (
                <button
                  type="button"
                  disabled={redirectBusy}
                  onClick={handleClearSavedRedirect}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr('مسح الرابط', 'Clear Link')}</span>
                </button>
              )}
              {redirect.enabled && (
                <button
                  type="button"
                  disabled={redirectBusy}
                  onClick={() => handleUpdateRedirect(true)}
                  className="h-9 px-3.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-zinc-900 text-indigo-700 dark:text-indigo-200 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-950/40 whitespace-nowrap transition disabled:opacity-60"
                >
                  {tr('حفظ تعديلات الرابط', 'Save Link Changes')}
                </button>
              )}
            </div>
          </div>

          {showPermanentPinBox && (() => {
            const safeUrlForEnv =
              getSafeExternalHttpUrl(redirectDraftUrl) ||
              getSafeExternalHttpUrl(redirect.targetUrl) ||
              'https://example.com/updated-app';
            const cleanMsgForEnv = redirectDraftMsg.trim() || defaultRedirectMsg;
            const envBlock = [
              `REDIRECT_ENABLED=${redirect.enabled || Boolean(getSafeExternalHttpUrl(redirectDraftUrl)) ? 'true' : 'false'}`,
              `REDIRECT_TARGET_URL=${safeUrlForEnv}`,
              `REDIRECT_MESSAGE=${cleanMsgForEnv}`,
              `REDIRECT_AUTO=${redirectDraftAuto ? 'true' : 'false'}`,
            ].join('\n');

            return (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    {tr(
                      'طريقة الحفظ الدائم (حتى لو نام السيرفر كل 3 ساعات)',
                      'Permanent Persistence (Even across server restarts)'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(envBlock);
                        setCopiedEnvPin(true);
                        setTimeout(() => setCopiedEnvPin(false), 2500);
                      } catch {
                        setBackupNotice(
                          tr(
                            'تعذر النسخ التلقائي؛ يمكنك تحديد النص ونسخه يدوياً.',
                            'Auto-copy failed; you can select and copy the text manually.'
                          )
                        );
                      }
                    }}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedEnvPin ? tr('تم النسخ!', 'Copied!') : tr('نسخ إعدادات التثبيت', 'Copy Pin Config')}</span>
                  </button>
                </div>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  {tr(
                    'يُحفظ الرابط تلقائياً في متصفحك ليسترجعه التطبيق بمجرد دخولك. ولضمان بقائه مفعّلاً لجميع الزوار قبل دخولك أيضاً، أضف هذه القيم مرة واحدة في إعدادات الأسرار (Secrets) في الاستضافة:',
                    'The URL is saved in your browser for automatic recovery on sign-in. To keep it active for all visitors even before you sign in, add these variables once in your hosting environment Secrets:'
                  )}
                </p>
                <pre
                  dir="ltr"
                  className="text-[11px] bg-white dark:bg-zinc-950 border border-emerald-200 dark:border-emerald-900 rounded-xl p-2.5 overflow-x-auto text-slate-800 dark:text-zinc-200 font-mono select-all"
                >
                  {envBlock}
                </pre>
              </div>
            );
          })()}
        </div>
      )}

      {/* Live Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('إجمالي الحسابات', 'Total Accounts')}</p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            {overview?.stats.totalUsers ?? users.length}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {tr('موقوف', 'Suspended')}: {overview?.stats.suspendedUsers ?? users.filter((u) => u.isSuspended).length}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('المنشورات والريلز', 'Posts & Reels')}</p>
          <p className="text-2xl font-bold tabular-nums mt-1">{posts.length}</p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {tr('قصص نشطة', 'Active stories')}: {stories.length}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('القروبات والمحادثات', 'Groups & Chats')}</p>
          <p className="text-2xl font-bold tabular-nums mt-1">{allConversations.length}</p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {tr('قروبات', 'Groups')}: {allConversations.filter((c) => c.type === 'group').length}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-zinc-400">{tr('سجل المكالمات', 'Call Log')}</p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            {overview?.stats.totalCalls ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">{tr('اتصالات مجانية مسجلة', 'Recorded free calls')}</p>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSection('users')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
            section === 'users'
              ? 'bg-rose-600 text-white'
              : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{tr('الحسابات', 'Accounts')} ({filteredUsers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('reports')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
            section === 'reports'
              ? 'bg-rose-600 text-white'
              : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
          }`}
        >
          <Flag className="w-4 h-4" />
          <span className="tabular-nums">
            {tr('البلاغات وطلبات الحظر', 'Reports & Blocks')} ({pendingReportsCount})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSection('streaks')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
            section === 'streaks'
              ? 'bg-amber-500 text-white'
              : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
          }`}
        >
          <Flame className="w-4 h-4" />
          <span>{tr('الستريكات والسناب', 'Streaks & Snaps')} ({allStreaks.filter((s) => s.count > 0).length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('content')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
            section === 'content'
              ? 'bg-rose-600 text-white'
              : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>{tr('المنشورات والريلز والقصص', 'Posts, Reels & Stories')} ({posts.length + stories.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('groups')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
            section === 'groups'
              ? 'bg-rose-600 text-white'
              : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>{tr('القروبات والمحادثات', 'Groups & Chats')} ({allConversations.length})</span>
        </button>
      </div>

      {/* Users Management */}
      {section === 'users' && (
        <div className="space-y-4">
          {/* Backup Assistants Bar & Filter */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-indigo-500 shrink-0" />
                <span>{tr('طاقم الاحتياط ومساعدو المدير', 'Backup Team & Assistant Admins')} ({assistantsCount})</span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {isPrimaryAdmin
                  ? tr(
                      'يمكنك تعيين أعضاء موثوقين كمساعدين لإدارة التطبيق ومراجعة البلاغات والمحتوى كاحتياط، مع بقاء الصلاحيات العليا للمدير العام فقط.',
                      'Assign trusted members as backup assistants to review reports and content while top privileges remain with the primary admin.'
                    )
                  : tr(
                      'أنت تعمل حالياً بصلاحية مساعد المدير لإدارة الحسابات العادية والبلاغات والمحتوى.',
                      'You currently operate with assistant admin access to manage standard accounts, reports, and content.'
                    )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setUserFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  userFilter === 'all'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-zinc-900'
                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                }`}
              >
                {tr('الكل', 'All')} ({allUsers.length})
              </button>
              <button
                type="button"
                onClick={() => setUserFilter('assistants')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  userFilter === 'assistants'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                }`}
              >
                {tr('مساعدو المدير', 'Assistants')} ({assistantsCount})
              </button>
              <button
                type="button"
                onClick={() => setUserFilter('suspended')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  userFilter === 'suspended'
                    ? 'bg-amber-500 text-white'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                }`}
              >
                {tr('الموقوفون', 'Suspended')} ({allUsers.filter((u) => u.isSuspended).length})
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden">
            {filteredUsers.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
                {tr('لا توجد حسابات مطابقة للتصفية الحالية.', 'No accounts match the current filter.')}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                {filteredUsers.map((u) => {
                  const isSelf = u.id === me.id;
                  const canModerateTarget =
                    !isSelf &&
                    u.role !== 'admin' &&
                    (isPrimaryAdmin || u.role === 'user');
                  const isEditingFollowers = editingFollowersUserId === u.id;

                  return (
                    <div key={u.id} className="p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar src={u.avatarUrl} name={u.fullName} size="md" />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenProfile(u.id)}
                              className="font-bold text-sm flex items-center gap-1 hover:underline truncate"
                            >
                              <span className="truncate">{u.fullName}</span>
                              <UserBadges
                                isVerified={u.isVerified}
                                isAdmin={u.role === 'admin'}
                                isAssistantAdmin={u.role === 'assistant_admin'}
                              />
                            </button>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                              <span dir="ltr">@{u.username}</span>
                              {u.contact && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{u.contact}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums font-medium text-slate-600 dark:text-zinc-300">
                                {tr('متابعون', 'Followers')}: {getDisplayedFollowersCount(u).toLocaleString(numLocale)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {tr('يتابع', 'Following')}: {getDisplayedFollowingCount(u).toLocaleString(numLocale)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{u.isSuspended ? tr('موقوف', 'Suspended') : tr('نشط', 'Active')}</span>
                              {u.role === 'admin' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                    {tr('المدير العام · الحساب الرسمي', 'Primary Admin · Official')}
                                  </span>
                                </>
                              )}
                              {u.role === 'assistant_admin' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                                    {tr('مساعد المدير (احتياطي)', 'Assistant Admin')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {(canModerateTarget || isPrimaryAdmin) && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isPrimaryAdmin && (
                              <button
                                type="button"
                                onClick={() => openFollowersEditor(u)}
                                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition ${
                                  isEditingFollowers
                                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                    : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>{tr('تعديل المتابعين', 'Edit Followers')}</span>
                              </button>
                            )}

                            {canModerateTarget && isPrimaryAdmin && (
                              <button
                                type="button"
                                disabled={roleBusyId === u.id || u.isSuspended}
                                onClick={() => handleToggleAssistant(u)}
                                title={
                                  u.isSuspended
                                    ? tr('يجب إعادة تفعيل الحساب قبل تعيينه كمساعد', 'Reactivate the account before assigning assistant role')
                                    : u.role === 'assistant_admin'
                                      ? tr('إلغاء صلاحية مساعد المدير', 'Revoke assistant role')
                                      : tr('تعيين هذا الحساب كمساعد للمدير فقط', 'Assign account as assistant admin')
                                }
                                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition disabled:opacity-50 ${
                                  u.role === 'assistant_admin'
                                    ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
                                    : 'border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                                }`}
                              >
                                {u.role === 'assistant_admin' ? (
                                  <>
                                    <ShieldOff className="w-3.5 h-3.5" />
                                    <span>{tr('إزالة المساعد', 'Remove Assistant')}</span>
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    <span>{tr('تعيين كمساعد مدير', 'Make Assistant')}</span>
                                  </>
                                )}
                              </button>
                            )}

                            {canModerateTarget && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onAdminUpdateUser(u.id, { isVerified: !u.isVerified })}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>{u.isVerified ? tr('إلغاء توثيق', 'Unverify') : tr('توثيق', 'Verify')}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onAdminUpdateUser(u.id, { isSuspended: !u.isSuspended })}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1 ${
                                    u.isSuspended
                                      ? 'border-emerald-300 text-emerald-700 dark:text-emerald-300'
                                      : 'border-amber-300 text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>{u.isSuspended ? tr('إعادة تفعيل', 'Reactivate') : tr('تجميد', 'Suspend')}</span>
                                </button>

                                {confirmDeleteUserId === u.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await onAdminDeleteUser(u.id);
                                        setConfirmDeleteUserId(null);
                                      }}
                                      className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                                    >
                                      {tr('تأكيد الحذف', 'Confirm Delete')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserId(null)}
                                      className="px-2.5 py-1.5 rounded-xl text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
                                    >
                                      {tr('إلغاء', 'Cancel')}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUserId(u.id)}
                                    className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-600 hover:text-white flex items-center gap-1 transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>{tr('حذف الحساب', 'Delete Account')}</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {isPrimaryAdmin && isEditingFollowers && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveFollowers(u);
                          }}
                          className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                              {tr(`تعديل المتابعين لحساب ${u.fullName}`, `Edit followers for ${u.fullName}`)}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {[100, 1000, 10000].map((delta) => (
                                <button
                                  key={delta}
                                  type="button"
                                  onClick={() => {
                                    const base = Math.max(0, Math.floor(Number(targetFollowersInput) || 0));
                                    setTargetFollowersInput(String(base + delta));
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-700 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition tabular-nums"
                                >
                                  +{delta.toLocaleString(numLocale)}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300 mb-1">
                                {tr('عدد المتابعين', 'Followers Count')}
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100000000}
                                value={targetFollowersInput}
                                onChange={(e) => setTargetFollowersInput(e.target.value)}
                                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300 mb-1">
                                {tr('عدد المتابَعين', 'Following Count')}
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100000000}
                                value={targetFollowingInput}
                                onChange={(e) => setTargetFollowingInput(e.target.value)}
                                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs tabular-nums"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="submit"
                                disabled={followersBusyId === u.id}
                                className="flex-1 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
                              >
                                {followersBusyId === u.id ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ', 'Save')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingFollowersUserId(null)}
                                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs text-slate-600 dark:text-zinc-300"
                              >
                                {tr('إغلاق', 'Close')}
                              </button>
                            </div>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reports & Block Requests */}
      {section === 'reports' && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-600" />
                <span>{tr('البلاغات وطلبات الحظر الواردة من الأعضاء', 'Incoming Reports & Block Requests')}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {tr(
                  'كل بلاغ أو طلب حظر يصل هنا ومعه رسالة مباشرة لصندوق المحادثات تحتوي السبب للتصرف الفوري.',
                  'Every report or block request appears here along with a direct inbox message containing the reason.'
                )}
              </p>
            </div>
            <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
              {tr('بانتظار المراجعة', 'Pending')}: {pendingReportsCount} · {tr('الإجمالي', 'Total')}: {filteredReports.length}
            </span>
          </div>

          {filteredReports.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
              {tr('لا توجد بلاغات أو طلبات حظر مسجلة حالياً.', 'No reports or block requests recorded.')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {filteredReports.map((r) => {
                const reporter = allUsers.find((u) => u.id === r.reporterId);
                const target = allUsers.find((u) => u.id === r.targetUserId);
                const contextLabel =
                  r.contextType === 'post'
                    ? tr('منشور', 'Post')
                    : r.contextType === 'chat'
                      ? tr('محادثة مباشرة', 'Direct Chat')
                      : tr('ملف شخصي', 'Profile');
                const statusLabel =
                  r.status === 'pending'
                    ? tr('بانتظار التصرف', 'Pending Action')
                    : r.adminAction === 'suspended'
                      ? tr('تم تجميد الحساب', 'Account Suspended')
                      : r.status === 'dismissed'
                        ? tr('تم التجاهل', 'Dismissed')
                        : tr('تمت المعالجة', 'Resolved');

                return (
                  <div key={r.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-bold ${
                            r.kind === 'block'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {r.kind === 'block' ? tr('🚨 طلب حظر', '🚨 Block Request') : tr('⚠️ بلاغ', '⚠️ Report')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-zinc-400">
                          {tr('المصدر', 'Source')}: {contextLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-zinc-400 tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{formatRelativeTime(r.createdAt, language)}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            r.status === 'pending'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/70 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={reporter?.avatarUrl}
                            name={reporter?.fullName || tr('مُبلِّغ', 'Reporter')}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('المُبلِّغ', 'Reporter')}</p>
                            {reporter ? (
                              <button
                                type="button"
                                onClick={() => onOpenProfile(reporter.id)}
                                className="font-bold hover:underline truncate block"
                              >
                                {reporter.fullName} (@{reporter.username})
                              </button>
                            ) : (
                              <span className="font-semibold text-slate-400">{tr('حساب محذوف', 'Deleted Account')}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/50 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={target?.avatarUrl}
                            name={target?.fullName || tr('مستهدف', 'Reported')}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-[11px] text-rose-600 dark:text-rose-400">
                              {tr('الحساب المُبلَّغ عنه', 'Reported Account')}
                            </p>
                            {target ? (
                              <button
                                type="button"
                                onClick={() => onOpenProfile(target.id)}
                                className="font-bold hover:underline truncate block"
                              >
                                {target.fullName} (@{target.username})
                                {target.isSuspended ? ` · ${tr('موقوف', 'Suspended')}` : ''}
                              </button>
                            ) : (
                              <span className="font-semibold text-slate-400">{tr('حساب محذوف', 'Deleted Account')}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-950/50 border border-slate-200 dark:border-zinc-800 text-xs leading-relaxed">
                      <span className="font-bold text-slate-700 dark:text-zinc-200 me-1.5">
                        {tr('السبب:', 'Reason:')}
                      </span>
                      <span className="text-slate-700 dark:text-zinc-300 whitespace-pre-wrap">
                        {r.reason}
                      </span>
                      {r.adminNote && (
                        <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                          {tr('ملاحظة الإدارة', 'Admin Note')}: {r.adminNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {target &&
                        !target.isSuspended &&
                        target.role !== 'admin' &&
                        (isPrimaryAdmin || target.role === 'user') && (
                          <button
                            type="button"
                            disabled={reportBusyId === r.id}
                            onClick={() => handleReportAction(r, 'suspend')}
                            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>{tr('تجميد الحساب', 'Suspend Account')}</span>
                          </button>
                        )}

                      {target &&
                        target.role !== 'admin' &&
                        (isPrimaryAdmin || target.role === 'user') &&
                        (confirmReportDeleteId === r.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={reportBusyId === r.id}
                              onClick={async () => {
                                setReportBusyId(r.id);
                                try {
                                  await onAdminDeleteUser(target.id);
                                  await handleReportAction(
                                    r,
                                    'resolve',
                                    tr('تم حذف الحساب نهائياً', 'Account permanently deleted')
                                  );
                                } finally {
                                  setConfirmReportDeleteId(null);
                                  setReportBusyId(null);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                            >
                              {tr('تأكيد الحذف النهائي', 'Confirm Permanent Delete')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmReportDeleteId(null)}
                              className="px-2.5 py-2 rounded-xl text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
                            >
                              {tr('إلغاء', 'Cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={reportBusyId === r.id}
                            onClick={() => setConfirmReportDeleteId(r.id)}
                            className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{tr('حذف الحساب نهائياً', 'Delete Permanently')}</span>
                          </button>
                        ))}

                      {r.conversationId && (
                        <button
                          type="button"
                          onClick={() => onOpenConversation(r.conversationId!)}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold flex items-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{tr('فتح المحادثة', 'Open Chat')}</span>
                        </button>
                      )}

                      {r.status === 'pending' && (
                        <button
                          type="button"
                          disabled={reportBusyId === r.id}
                          onClick={() => handleReportAction(r, 'dismiss')}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs font-semibold text-slate-600 dark:text-zinc-300 disabled:opacity-50"
                        >
                          {tr('تجاهل البلاغ', 'Dismiss Report')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Content Moderation */}
      {section === 'content' && (
        <div className="space-y-4">
          {stories.length > 0 && (
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>{tr('القصص النشطة', 'Active Stories')} ({stories.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {stories.map((st) => {
                  const author = users.find((u) => u.id === st.authorId);
                  return (
                    <div
                      key={st.id}
                      className="p-3 rounded-2xl border border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={author?.avatarUrl} name={author?.fullName || tr('عضو', 'Member')} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{author?.fullName || tr('عضو', 'Member')}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {st.textOverlay || tr('قصة مرئية', 'Visual story')} · {formatRelativeTime(st.createdAt, language)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteStory(st.id)}
                        className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 shrink-0"
                        title={tr('حذف القصة', 'Delete Story')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl divide-y divide-slate-100 dark:divide-zinc-800">
            {posts.map((p) => {
              const author = users.find((u) => u.id === p.authorId);
              return (
                <div key={p.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {p.mediaType === 'image' && p.mediaUrl ? (
                      <img
                        src={p.mediaUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                        <Film className="w-5 h-5 text-rose-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">
                        {author?.fullName || tr('عضو', 'Member')} · {p.kind === 'reel' ? tr('ريلز', 'Reel') : tr('منشور', 'Post')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 truncate max-w-md">
                        {p.caption || tr('بدون وصف', 'No caption')} · {formatRelativeTime(p.createdAt, language)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeletePost(p.id)}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-600 hover:text-white flex items-center gap-1.5 shrink-0 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr('حذف', 'Delete')}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Groups & Conversations Moderation */}
      {section === 'groups' && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl divide-y divide-slate-100 dark:divide-zinc-800">
          {allConversations.map((c) => (
            <div key={c.id} className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={c.avatarUrl} name={c.name || tr('محادثة', 'Chat')} isGroup={c.type === 'group'} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">
                    {c.type === 'group' ? c.name : tr('محادثة ثنائية', 'Direct Chat')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {c.type === 'group' ? tr('قروب', 'Group') : tr('دردشة خاصة', 'Direct Chat')} · {c.memberIds.length} {tr('عضو', 'members')}
                    {c.lastMessagePreview ? ` · ${c.lastMessagePreview}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenConversation(c.id)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-zinc-800"
                >
                  {tr('فتح ومراقبة', 'Open & Review')}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteConversation(c.id)}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-600 hover:text-white flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr('حذف نهائي', 'Delete')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {/* Streaks & Snap Management */}
      {section === 'streaks' && (
        <div className="space-y-5">
          {/* Boost Friend Streak Card */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Flame className="w-5 h-5 text-amber-500 fill-amber-500" />
                  <span>{tr('زيادة أو تعديل الستريك بين صديقين', 'Adjust Friend Streak')}</span>
                </h3>
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {tr('الحالي', 'Current')}: {selectedPairStreak?.count ?? 0} {tr('يوم', 'days')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {tr('الحساب الأول', 'First Account')}
                  </label>
                  <select
                    value={pairUserA}
                    onChange={(e) => setPairUserA(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                  >
                    {allUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} (@{u.username})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {tr('الحساب الثاني', 'Second Account')}
                  </label>
                  <select
                    value={pairUserB}
                    onChange={(e) => setPairUserB(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                  >
                    {allUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} (@{u.username})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[1, 5, 10, 30, 100].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={streakBusy}
                    onClick={() => adjustFriendStreak(pairUserA, pairUserB, { delta: d })}
                    className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-bold hover:bg-amber-500 hover:text-white transition tabular-nums disabled:opacity-50"
                  >
                    +{d} {tr('يوم', 'd')}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={streakBusy}
                  onClick={() => adjustFriendStreak(pairUserA, pairUserB, { setCount: 0 })}
                  className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                >
                  {tr('تصفير', 'Reset')}
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = Number(customStreakCount);
                  if (!Number.isFinite(num) || num < 0) return;
                  adjustFriendStreak(pairUserA, pairUserB, { setCount: num });
                  setCustomStreakCount('');
                }}
                className="flex items-center gap-2 pt-1"
              >
                <input
                  type="number"
                  min={0}
                  max={99999}
                  value={customStreakCount}
                  onChange={(e) => setCustomStreakCount(e.target.value)}
                  placeholder={tr('أو اكتب عدد الأيام المطلوب (مثال: 50)', 'Or enter target days (e.g., 50)')}
                  className="flex-1 h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                />
                <button
                  type="submit"
                  disabled={streakBusy || customStreakCount === ''}
                  className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold disabled:opacity-50"
                >
                  {tr('تعيين', 'Set')}
                </button>
              </form>
            </div>

            {/* Boost User Snap Score Card */}
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-emerald-500" />
                  <span>{tr('زيادة نقاط السناب للحسابات (Snap Score)', 'Boost Account Snap Score')}</span>
                </h3>
                <span className="text-xs font-bold text-emerald-600 tabular-nums">
                  {allUsers.find((u) => u.id === snapTargetUserId)?.snapCount ?? 0} {tr('لقطة', 'snaps')}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {tr('اختر المستخدم', 'Select User')}
                </label>
                <select
                  value={snapTargetUserId}
                  onChange={(e) => setSnapTargetUserId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                >
                  {allUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} (@{u.username}) · {u.snapCount ?? 0} {tr('سناب', 'snaps')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[1, 10, 50, 100, 500].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={streakBusy}
                    onClick={() => adjustUserSnapScore(snapTargetUserId, d)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold hover:bg-emerald-600 hover:text-white transition tabular-nums disabled:opacity-50"
                  >
                    +{d} {tr('سناب', 'Snaps')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* All Friend Streaks List */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h4 className="text-sm font-bold">{tr('سجل الستريكات النشطة بين الأصدقاء', 'Active Friend Streaks Log')}</h4>
              <span className="text-xs text-slate-500 tabular-nums">{allStreaks.length} {tr('سجل', 'entries')}</span>
            </div>
            {allStreaks.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'لا توجد ستريكات مسجلة بعد. عند تبادل الصور اليومية في الدردشة أو زيادتها من الأعلى ستظهر هنا.',
                  'No streaks recorded yet. Exchanging daily snaps or adjusting them above will appear here.'
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                {allStreaks.map((st) => {
                  const u1 = allUsers.find((u) => u.id === st.userIds[0]);
                  const u2 = allUsers.find((u) => u.id === st.userIds[1]);
                  return (
                    <div
                      key={st.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`flex items-center -space-x-2 ${isRtl ? 'space-x-reverse' : ''} shrink-0`}>
                          <Avatar src={u1?.avatarUrl} name={u1?.fullName || tr('عضو', 'Member')} size="sm" />
                          <Avatar src={u2?.avatarUrl} name={u2?.fullName || tr('عضو', 'Member')} size="sm" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">
                            {u1?.fullName || tr('مستخدم', 'User')} × {u2?.fullName || tr('مستخدم', 'User')}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            <span className="text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                              🔥 {st.count} {tr('يوم', 'days')}
                            </span>
                            {st.lastStreakDay
                              ? ` · ${tr('آخر تحديث', 'Last updated')}: ${st.lastStreakDay}`
                              : ` · ${tr('متوقف / بانتظار الصديقين', 'Paused / waiting for both friends')}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {[1, 5, 10].map((d) => (
                          <button
                            key={d}
                            type="button"
                            disabled={streakBusy}
                            onClick={() =>
                              adjustFriendStreak(st.userIds[0], st.userIds[1], { delta: d })
                            }
                            className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-bold hover:bg-amber-500 hover:text-white flex items-center gap-1 tabular-nums"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{d}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
