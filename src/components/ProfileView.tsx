import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Bookmark,
  Calendar,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Film,
  Flag,
  Flame,
  Gamepad2,
  Globe,
  Grid,
  Images,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreVertical,
  Phone,
  Play,
  RotateCcw,
  Shield,
  ShieldCheck,
  ShieldOff,
  Star,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FriendStreak, GameScoreEntry, MemoryItem, PostItem, User } from '../types';
import {
  apiRequest,
  formatRelativeTime,
  formatUserActivityText,
  getDisplayedFollowersCount,
  getDisplayedFollowingCount,
  isAdminOrAssistant,
  isPrimaryAdmin,
  uploadMediaFile,
} from '../utils/api';
import { useLanguage } from '../contexts/LanguageContext';
import { Avatar, UserBadges } from './Avatar';
import { ImageLightboxModal } from './ImageLightboxModal';
import type { ReportTarget } from './ReportBlockModal';

interface ProfileViewProps {
  me: User;
  profileUser: User;
  posts: PostItem[];
  streaks?: FriendStreak[];
  gameScore?: GameScoreEntry;
  onlineUserIds: string[];
  onUpdatedMe: (user: User) => void;
  onToggleFollow: (userId: string) => void;
  onStartDirectChat: (userId: string) => void;
  onStartDirectCall: (userId: string, callType: 'audio' | 'video') => void;
  onDeletePost: (postId: string) => void;
  onAdminUpdateUser: (
    userId: string,
    patch: Partial<User> & { targetFollowersCount?: number; targetFollowingCount?: number }
  ) => Promise<void>;
  onAdminDeleteUser: (userId: string) => Promise<void>;
  onReportUser?: (target: ReportTarget) => void;
  onOpenAccountSwitcher?: () => void;
  savedAccountsCount?: number;
  onManageCloseFriends?: () => void;
  memories?: MemoryItem[];
  onOpenSnapCamera?: (initialView?: 'camera' | 'memories') => void;
  onDeleteMemory?: (id: string) => Promise<void> | void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  me,
  profileUser,
  posts,
  streaks = [],
  gameScore,
  onlineUserIds,
  onUpdatedMe,
  onToggleFollow,
  onStartDirectChat,
  onStartDirectCall,
  onDeletePost,
  onAdminUpdateUser,
  onAdminDeleteUser,
  onReportUser,
  onOpenAccountSwitcher,
  savedAccountsCount = 1,
  onManageCloseFriends,
  memories = [],
  onOpenSnapCamera,
  onDeleteMemory,
}) => {
  const [tab, setTab] = useState<'posts' | 'reels' | 'saved' | 'memories'>('posts');
  const [confirmDeleteMemory, setConfirmDeleteMemory] = useState<MemoryItem | null>(null);
  const [deletingMemoryId, setDeletingMemoryId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profileUser.fullName);
  const [bio, setBio] = useState(profileUser.bio);
  const [avatarUrl, setAvatarUrl] = useState(profileUser.avatarUrl);
  const [saving, setSaving] = useState(false);
  const [togglingActivity, setTogglingActivity] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [zoomImage, setZoomImage] = useState<{ src: string; caption?: string; item?: PostItem } | null>(null);
  const [previewItem, setPreviewItem] = useState<PostItem | null>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [previewMenuOpen, setPreviewMenuOpen] = useState(false);
  const [openGridMenuId, setOpenGridMenuId] = useState<string | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<PostItem | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [editingFollowers, setEditingFollowers] = useState(false);
  const [followersDraft, setFollowersDraft] = useState('0');
  const [followingDraft, setFollowingDraft] = useState('0');
  const [followersSaving, setFollowersSaving] = useState(false);

  const { tr, language, deviceLanguage, preference, setPreference } = useLanguage();
  const isMe = me.id === profileUser.id;
  const profileActivity = formatUserActivityText(profileUser, onlineUserIds, language);
  const activityEnabled = me.showActivityStatus !== false;

  const handleToggleActivityStatus = async () => {
    if (togglingActivity) return;
    setTogglingActivity(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ showActivityStatus: !activityEnabled }),
      });
      onUpdatedMe(res.user);
    } finally {
      setTogglingActivity(false);
    }
  };

  useEffect(() => {
    setPreviewScale(1);
    setPreviewMenuOpen(false);
  }, [previewItem?.id]);

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          setPreviewItem(null);
        }
      }
    };
    const onFsChange = () => {
      setPreviewFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [previewItem]);

  useEffect(() => {
    setEditingFollowers(false);
    setFollowersDraft(String(getDisplayedFollowersCount(profileUser)));
    setFollowingDraft(String(getDisplayedFollowingCount(profileUser)));
  }, [profileUser]);

  const handleSaveAdminFollowers = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextFollowers = Math.max(0, Math.floor(Number(followersDraft) || 0));
    const nextFollowing = Math.max(0, Math.floor(Number(followingDraft) || 0));
    setFollowersSaving(true);
    try {
      await onAdminUpdateUser(profileUser.id, {
        targetFollowersCount: nextFollowers,
        targetFollowingCount: nextFollowing,
      });
      setEditingFollowers(false);
    } finally {
      setFollowersSaving(false);
    }
  };

  const handleDownloadMyBackup = async () => {
    setBackingUp(true);
    setBackupMsg(null);
    try {
      const snapshot = await apiRequest<Record<string, unknown>>('/api/users/me/backup');
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `inwhatgrap-account-${profileUser.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupMsg(
        tr(
          'تم حفظ نسخة كاملة من حسابك (مع جميع الريلز والمنشورات) في التنزيلات؛ يمكنك استخدامها لاستعادة الحساب من شاشة الدخول في أي وقت.',
          'A full backup of your account (including all reels and posts) has been downloaded; you can restore it anytime from the sign-in screen.'
        )
      );
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : tr('تعذر حفظ نسخة الحساب.', 'Unable to download account backup.'));
    } finally {
      setBackingUp(false);
    }
  };
  const isFollowing = me.following.includes(profileUser.id);
  const userPosts = posts.filter((p) => p.authorId === profileUser.id && p.kind === 'post');
  const userReels = posts.filter((p) => p.authorId === profileUser.id && p.kind === 'reel');
  const savedItems = isMe ? posts.filter((p) => me.savedPosts.includes(p.id)) : [];

  const activeList = tab === 'posts' ? userPosts : tab === 'reels' ? userReels : savedItems;

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await uploadMediaFile(file);
    if (res.mediaType === 'image') {
      setAvatarUrl(res.url);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, bio, avatarUrl }),
      });
      onUpdatedMe(res.user);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Profile Card */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
          <Avatar
            src={profileUser.avatarUrl}
            name={profileUser.fullName}
            size="xl"
            isOnline={profileActivity.isOnline}
            onClick={
              profileUser.avatarUrl
                ? () => setZoomImage({ src: profileUser.avatarUrl, caption: profileUser.fullName })
                : undefined
            }
          />

          <div className="flex-1 text-center sm:text-start space-y-4 w-full">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h1 className="text-xl font-bold">{profileUser.fullName}</h1>
                  <UserBadges
                    isVerified={profileUser.isVerified}
                    isAdmin={profileUser.role === 'admin'}
                    isAssistantAdmin={profileUser.role === 'assistant_admin'}
                  />
                </div>
                <p className="text-sm text-slate-500 dark:text-zinc-400" dir="ltr">
                  @{profileUser.username}
                </p>
                {profileActivity.label && (
                  <p
                    className={`mt-1 inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-medium ${
                      profileActivity.isOnline
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-zinc-400'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        profileActivity.isOnline ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-zinc-500'
                      }`}
                    />
                    <span>{profileActivity.label}</span>
                  </p>
                )}
                {profileUser.role === 'admin' && (
                  <p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {tr('المدير العام · الحساب الرسمي', 'General Admin · Official Account')}
                  </p>
                )}
                {profileUser.role === 'assistant_admin' && (
                  <p className="mt-1 inline-flex items-center justify-center sm:justify-start gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{tr('مساعد المدير (احتياطي)', 'Assistant Admin')}</span>
                  </p>
                )}
                {profileUser.createdAt && (
                  <p className="mt-1 inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      {tr('انضم في', 'Joined')}{' '}
                      {new Date(profileUser.createdAt).toLocaleDateString(
                        language === 'en' ? 'en-US' : 'ar-OM',
                        {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        }
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr" className="tabular-nums">
                      {new Date(profileUser.createdAt).toISOString().slice(0, 10).replace(/-/g, '/')}
                    </span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
                {isMe ? (
                  <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFullName(profileUser.fullName);
                        setBio(profileUser.bio);
                        setAvatarUrl(profileUser.avatarUrl);
                        setEditing(true);
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-zinc-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{tr('تعديل الملف', 'Edit profile')}</span>
                    </button>
                    {onOpenAccountSwitcher && (
                      <button
                        type="button"
                        onClick={onOpenAccountSwitcher}
                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-zinc-800"
                      >
                        <Users className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{tr('تبديل / إضافة حساب', 'Switch / Add account')}</span>
                        {savedAccountsCount > 1 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold tabular-nums">
                            {savedAccountsCount}
                          </span>
                        )}
                      </button>
                    )}
                    {me.role !== 'admin' && (
                      <button
                        type="button"
                        disabled={backingUp}
                        onClick={handleDownloadMyBackup}
                        className="px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{backingUp ? tr('جاري التجهيز...', 'Preparing...') : tr('حفظ نسخة من حسابي', 'Download backup')}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleFollow(profileUser.id)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                        isFollowing
                          ? 'bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {isFollowing ? tr('إلغاء المتابعة', 'Unfollow') : tr('متابعة', 'Follow')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartDirectChat(profileUser.id)}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-zinc-800"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{tr('مراسلة', 'Message')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartDirectCall(profileUser.id, 'audio')}
                      className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-600"
                      title={tr('اتصال صوتي مجاني', 'Free voice call')}
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartDirectCall(profileUser.id, 'video')}
                      className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-600"
                      title={tr('مكالمة فيديو مجانية', 'Free video call')}
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    {profileUser.role !== 'admin' && onReportUser && (
                      <button
                        type="button"
                        onClick={() =>
                          onReportUser({
                            user: profileUser,
                            initialKind: 'report',
                            contextType: 'user',
                            contextId: profileUser.id,
                          })
                        }
                        className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold flex items-center gap-1.5 transition"
                        title={tr('إبلاغ أو حظر هذا الحساب (يُرسل السبب للمدير)', 'Report or block this account')}
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>{tr('إبلاغ / حظر', 'Report / Block')}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {!isMe && me.blockedUsers?.includes(profileUser.id) && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                <Ban className="w-3.5 h-3.5" />
                <span>{tr('تم إرسال طلب حظر هذا الحساب مع السبب إلى مدير التطبيق للمراجعة', 'A block request for this account was sent to the admin for review')}</span>
              </p>
            )}

            {profileUser.bio && (
              <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed max-w-xl">
                {profileUser.bio}
              </p>
            )}

            {backupMsg && isMe && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                {backupMsg}
              </div>
            )}

            {isMe && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700/80 space-y-3 text-start">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                    {tr('إعدادات الحساب واللغة والنشاط', 'Account, Language & Activity Settings')}
                  </h2>
                </div>

                {/* Language Preference (Auto Device by default) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                        {tr('لغة التطبيق', 'App Language')}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                        {preference === 'auto'
                          ? tr(
                              `تلقائي حسب الجهاز (${deviceLanguage === 'ar' ? 'العربية' : 'English'})`,
                              `Auto from device (${deviceLanguage === 'ar' ? 'Arabic' : 'English'})`
                            )
                          : preference === 'ar'
                            ? tr('تم اختيار العربية يدوياً', 'Arabic selected manually')
                            : tr('تم اختيار الإنجليزية يدوياً', 'English selected manually')}
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreference('auto')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                        preference === 'auto'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-700 dark:text-zinc-300 hover:bg-white/60 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {tr('تلقائي', 'Auto')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreference('ar')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                        preference === 'ar'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-700 dark:text-zinc-300 hover:bg-white/60 dark:hover:bg-zinc-800'
                      }`}
                    >
                      العربية
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreference('en')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                        preference === 'en'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-700 dark:text-zinc-300 hover:bg-white/60 dark:hover:bg-zinc-800'
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-slate-200 dark:border-zinc-700/70">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {activityEnabled ? (
                      <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                        {tr('إظهار حالة النشاط («نشط الآن» / «كان نشطاً منذ...»)', 'Show Activity Status ("Active now" / "Active ... ago")')}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                        {activityEnabled
                          ? tr('مفعّل: يظهر للآخرين متى كنت نشطاً الآن أو آخر ظهور لك.', 'Enabled: Others can see when you are active or last seen.')
                          : tr('معطّل: لا يظهر للآخرين أنك نشط الآن ولا آخر ظهور لك.', 'Disabled: Your online and last-seen status is hidden.')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={activityEnabled}
                    disabled={togglingActivity}
                    onClick={handleToggleActivityStatus}
                    className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                      activityEnabled
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-slate-200 dark:bg-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-300 dark:hover:bg-zinc-600'
                    }`}
                  >
                    <span>
                      {togglingActivity
                        ? tr('جاري التحديث...', 'Updating...')
                        : activityEnabled
                          ? tr('نشط ومفعّل', 'Active & On')
                          : tr('معطّل (مخفي)', 'Off (Hidden)')}
                    </span>
                  </button>
                </div>

                {onManageCloseFriends && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-slate-200 dark:border-zinc-700/70">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Star className="w-4 h-4 text-emerald-600 fill-emerald-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                          {tr('قائمة الأصدقاء المقربين للستوري', 'Close Friends Story List')}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                          {tr(
                            `اختر الأشخاص الذين يشاهدون قصص الأصدقاء المقربين (${me.closeFriendIds?.length || 0} صديق).`,
                            `Choose who can view your Close Friends stories (${me.closeFriendIds?.length || 0} friends).`
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onManageCloseFriends}
                      className="shrink-0 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-semibold transition"
                    >
                      {tr('تعديل القائمة', 'Edit list')}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Stats Row */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-6 sm:gap-8 pt-1">
              <div>
                <span className="text-base font-bold tabular-nums">
                  {userPosts.length + userReels.length}
                </span>
                <span className="text-xs text-slate-500 dark:text-zinc-400 ms-1.5">{tr('منشورات', 'Posts')}</span>
              </div>
              <div>
                <span className="text-base font-bold tabular-nums">
                  {getDisplayedFollowersCount(profileUser).toLocaleString('en-US')}
                </span>
                <span className="text-xs text-slate-500 dark:text-zinc-400 ms-1.5">{tr('متابعون', 'Followers')}</span>
              </div>
              <div>
                <span className="text-base font-bold tabular-nums">
                  {getDisplayedFollowingCount(profileUser).toLocaleString('en-US')}
                </span>
                <span className="text-xs text-slate-500 dark:text-zinc-400 ms-1.5">{tr('يتابع', 'Following')}</span>
              </div>
              <div className="flex items-center gap-1">
                <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
                <span className="text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {profileUser.snapCount ?? 0}
                </span>
                <span className="text-xs text-slate-500 dark:text-zinc-400 ms-1">{tr('نقاط سناب', 'Snap points')}</span>
              </div>
              {gameScore && gameScore.totalPoints > 0 && (
                <div className="flex items-center gap-1">
                  <Gamepad2 className="w-4 h-4 text-emerald-500" />
                  <span className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {gameScore.totalPoints}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-zinc-400 ms-1">
                    {tr(`نقاط ألعاب (${gameScore.totalWins} فوز)`, `Game pts (${gameScore.totalWins} wins)`)}
                  </span>
                </div>
              )}
              {(() => {
                const pairStreak =
                  !isMe
                    ? streaks.find(
                        (s) => s.userIds.includes(me.id) && s.userIds.includes(profileUser.id) && s.count > 0
                      )
                    : null;
                const activeTotal = streaks
                  .filter((s) => s.userIds.includes(profileUser.id) && s.count > 0)
                  .reduce((sum, s) => sum + s.count, 0);
                if (!pairStreak && activeTotal <= 0) return null;
                return (
                  <div>
                    <span className="text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {pairStreak ? pairStreak.count : activeTotal}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-zinc-400 ms-1.5">
                      {pairStreak ? tr('ستريك بينكما', 'Pair streak') : tr('مجموع الستريك', 'Total streak')}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Admin Dominion Bar when Primary Admin or Assistant views a target they can moderate */}
            {isAdminOrAssistant(me) &&
              !isMe &&
              profileUser.role !== 'admin' &&
              (isPrimaryAdmin(me) || profileUser.role === 'user') && (
                <div className="pt-4 mt-4 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1 me-2">
                    <Shield className="w-3.5 h-3.5" />
                    <span>{tr('إدارة الحساب:', 'Account admin:')}</span>
                  </span>
                  {isPrimaryAdmin(me) && (
                    <button
                      type="button"
                      disabled={profileUser.isSuspended}
                      onClick={() =>
                        onAdminUpdateUser(profileUser.id, {
                          role: profileUser.role === 'assistant_admin' ? 'user' : 'assistant_admin',
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1 disabled:opacity-50 ${
                        profileUser.role === 'assistant_admin'
                          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                          : 'border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                      }`}
                    >
                      {profileUser.role === 'assistant_admin' ? (
                        <>
                          <ShieldOff className="w-3.5 h-3.5" />
                          <span>{tr('إزالة صلاحية المساعد', 'Remove assistant')}</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{tr('تعيين كمساعد مدير', 'Set as assistant')}</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onAdminUpdateUser(profileUser.id, { isVerified: !profileUser.isVerified })
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{profileUser.isVerified ? tr('إلغاء التوثيق', 'Remove badge') : tr('توثيق الحساب', 'Verify account')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAdminUpdateUser(profileUser.id, { isSuspended: !profileUser.isSuspended })
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>{profileUser.isSuspended ? tr('فك التجميد', 'Unsuspend') : tr('تجميد الحساب', 'Suspend')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdminDeleteUser(profileUser.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr('حذف الحساب نهائياً', 'Delete account')}</span>
                  </button>
                </div>
              )}

            {/* Primary Admin: Followers & Following Control (works on any profile including Admin's own profile) */}
            {isPrimaryAdmin(me) && (
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-zinc-800 space-y-2.5 text-start">
                <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFollowersDraft(String(getDisplayedFollowersCount(profileUser)));
                      setFollowingDraft(String(getDisplayedFollowingCount(profileUser)));
                      setEditingFollowers((v) => !v);
                    }}
                    className="px-3.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50 transition"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>
                      {editingFollowers
                        ? tr('إغلاق تعديل المتابعين', 'Close follower editor')
                        : tr('تعديل المتابعين والمتابَعين (للمدير)', 'Edit followers/following (Admin)')}
                    </span>
                  </button>
                </div>

                {editingFollowers && (
                  <form
                    onSubmit={handleSaveAdminFollowers}
                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300 mb-1">
                          {tr(
                            `عدد المتابعين المعروض (الفعلي: ${profileUser.followers.length})`,
                            `Displayed followers (actual: ${profileUser.followers.length})`
                          )}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100000000}
                          value={followersDraft}
                          onChange={(e) => setFollowersDraft(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          dir="ltr"
                        />
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {[100, 1000, 10000].map((inc) => (
                            <button
                              key={inc}
                              type="button"
                              onClick={() =>
                                setFollowersDraft(
                                  String((Number(followersDraft) || 0) + inc)
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100"
                            >
                              +{inc >= 1000 ? `${inc / 1000}K` : inc}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-300 mb-1">
                          {tr(
                            `عدد «يتابع» المعروض (الفعلي: ${profileUser.following.length})`,
                            `Displayed following (actual: ${profileUser.following.length})`
                          )}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100000000}
                          value={followingDraft}
                          onChange={(e) => setFollowingDraft(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          dir="ltr"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingFollowers(false)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-700"
                      >
                        {tr('إلغاء', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={followersSaving}
                        className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold"
                      >
                        {followersSaving ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ العدد', 'Save counts')}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Quick-PIN and Biometric sections removed: users re-enter with account password only */}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-center gap-2 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('posts')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
            tab === 'posts'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-zinc-900'
              : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Grid className="w-4 h-4" />
          <span>{tr('المنشورات', 'Posts')} ({userPosts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('reels')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
            tab === 'reels'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-zinc-900'
              : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Film className="w-4 h-4" />
          <span>{tr('الريلز', 'Reels')} ({userReels.length})</span>
        </button>
        {isMe && (
          <>
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                tab === 'saved'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-zinc-900'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>{tr('المحفوظات', 'Saved')} ({savedItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('memories')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                tab === 'memories'
                  ? 'bg-amber-500 text-zinc-950 font-bold'
                  : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <Images className="w-4 h-4" />
              <span>{tr('الذكريات', 'Memories')} ({memories.length})</span>
            </button>
          </>
        )}
      </div>

      {/* Grid */}
      {tab === 'memories' && isMe ? (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                  {tr('ذكرياتك الخاصة الدائمة', 'Your Private Permanent Memories')}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {tr(
                    'هذه الصور لا يراها أحد سواك وتبقى محفوظة في حسابك السحابي دائماً.',
                    'Only you can see these photos and they stay saved permanently in your cloud account.'
                  )}
                </p>
              </div>
            </div>
            {onOpenSnapCamera && (
              <button
                type="button"
                onClick={() => onOpenSnapCamera('camera')}
                className="min-h-[40px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition"
              >
                <Camera className="w-4 h-4" />
                <span>{tr('فتح كاميرا الفلاتر', 'Open Filter Camera')}</span>
              </button>
            )}
          </div>

          {memories.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-zinc-400 space-y-3">
              <p>{tr('لا توجد صور في الذكريات بعد.', 'No saved Memories yet.')}</p>
              {onOpenSnapCamera && (
                <button
                  type="button"
                  onClick={() => onOpenSnapCamera('camera')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <Camera className="w-4 h-4" />
                  <span>{tr('التقاط أول صورة بفلتر', 'Take first filtered photo')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {memories.map((mem) => (
                <div
                  key={mem.id}
                  onClick={() =>
                    setZoomImage({
                      src: mem.mediaUrl,
                      caption: mem.caption || (mem.faceMaskLabel ? `${mem.faceMaskLabel} · ${mem.filterLabel}` : mem.filterLabel),
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setZoomImage({
                        src: mem.mediaUrl,
                        caption: mem.caption || mem.filterLabel,
                      });
                    }
                  }}
                  className="group relative aspect-[3/4] rounded-2xl overflow-hidden bg-zinc-900 border border-slate-200 dark:border-zinc-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <img
                    src={mem.mediaUrl}
                    alt={mem.caption || mem.filterLabel}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 px-2.5 py-2 bg-gradient-to-t from-black/85 via-black/35 to-transparent text-white pointer-events-none">
                    <p className="text-[11px] font-bold truncate">
                      {mem.faceMaskLabel || mem.filterLabel}
                    </p>
                    <p className="text-[10px] text-zinc-300">
                      {formatRelativeTime(mem.createdAt, language)}
                    </p>
                  </div>
                  {onDeleteMemory && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteMemory(mem);
                      }}
                      className="absolute top-2 end-2 w-8 h-8 rounded-full bg-black/60 hover:bg-rose-600 text-white flex items-center justify-center transition"
                      aria-label={tr('حذف من الذكريات', 'Delete memory')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeList.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-zinc-400">
          {tr('لا يوجد محتوى في هذا القسم حتى الآن.', 'No content in this section yet.')}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {activeList.map((item) => {
            const canDelete =
              (isAdminOrAssistant(me) || item.authorId === me.id) &&
              !(me.role === 'assistant_admin' && profileUser.role === 'admin');

            const handleOpenItem = () => {
              setOpenGridMenuId(null);
              if (item.mediaType === 'image' && item.mediaUrl) {
                setZoomImage({ src: item.mediaUrl, caption: item.caption, item });
              } else {
                setPreviewItem(item);
              }
            };

            return (
              <div
                key={item.id}
                onClick={handleOpenItem}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenItem();
                  }
                }}
                className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {item.mediaType === 'video' ? (
                  <video
                    src={item.mediaUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : item.mediaType === 'text-card' ? (
                  <div className="w-full h-full p-4 bg-gradient-to-br from-emerald-600 to-rose-600 text-white flex items-center justify-center text-center text-xs font-bold">
                    {item.caption}
                  </div>
                ) : (
                  <img
                    src={item.mediaUrl}
                    alt={item.caption}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}

                {item.mediaType === 'video' && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-xs text-white flex items-center justify-center shadow-md">
                      <Play className="w-5 h-5 fill-white" />
                    </span>
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 px-2.5 py-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex items-center justify-between gap-2 text-white text-[11px] font-semibold pointer-events-none">
                  <span className="tabular-nums">{tr(`${item.likes.length} إعجاب`, `${item.likes.length} likes`)}</span>
                  {item.kind === 'reel' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-600/85 text-[10px]">
                      <Film className="w-3 h-3" />
                      <span>{tr('ريلز', 'Reel')}</span>
                    </span>
                  )}
                </div>

                {canDelete && (
                  <div
                    className="absolute top-2 end-2 z-20"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenGridMenuId((curr) => (curr === item.id ? null : item.id))
                      }
                      className="w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center shadow-sm transition"
                      title={tr('خيارات المقطع', 'Media options')}
                      aria-label={tr('خيارات المقطع', 'Media options')}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    {openGridMenuId === item.id && (
                      <div className="absolute end-0 mt-1.5 w-36 rounded-2xl bg-zinc-900/95 border border-zinc-700 shadow-2xl py-1.5 z-30">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenGridMenuId(null);
                            handleOpenItem();
                          }}
                          className="w-full px-3 py-2 text-start text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-2"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>{tr('تكبير وعرض', 'Zoom & View')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenGridMenuId(null);
                            setConfirmDeleteItem(item);
                          }}
                          className="w-full px-3 py-2 text-start text-xs font-semibold text-rose-400 hover:bg-rose-600/20 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{tr('حذف المقطع', 'Delete item')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Profile Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{tr('تعديل الملف الشخصي', 'Edit Profile')}</h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-4">
                <Avatar src={avatarUrl} name={fullName} size="lg" />
                <label className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{tr('تغيير الصورة', 'Change photo')}</span>
                  <input type="file" accept="image/*" onChange={handleUploadAvatar} className="hidden" />
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  {tr('الاسم الكامل', 'Full name')}
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  {tr('النبذة التعريفية', 'Bio')}
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  {saving ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ التغييرات', 'Save changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImageLightboxModal
        src={zoomImage?.src || null}
        caption={zoomImage?.caption}
        authorName={profileUser.fullName}
        onRequestDelete={
          zoomImage?.item &&
          (isAdminOrAssistant(me) || zoomImage.item.authorId === me.id) &&
          !(me.role === 'assistant_admin' && profileUser.role === 'admin')
            ? () => {
                const target = zoomImage.item!;
                setZoomImage(null);
                setConfirmDeleteItem(target);
              }
            : undefined
        }
        onClose={() => setZoomImage(null)}
      />

      {previewItem && (
        <div
          ref={previewContainerRef}
          className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-md flex flex-col justify-between select-none"
        >
          {/* Full-screen Lightbox Top Toolbar (same style as ImageLightboxModal) */}
          <div className="relative z-20 px-4 py-3 flex items-center justify-between gap-3 bg-gradient-to-b from-black/85 to-transparent">
            <div className="min-w-0 text-white">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold truncate">{profileUser.fullName}</p>
                {previewItem.kind === 'reel' && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-600 text-[10px] font-bold">
                    {tr('ريلز', 'Reel')}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-300 tabular-nums">
                {tr('التكبير', 'Zoom')}: {Math.round(previewScale * 100)}%
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setPreviewScale((s) => Math.max(1, Math.round((s - 0.5) * 100) / 100))
                }
                disabled={previewScale <= 1}
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center disabled:opacity-40"
                title={tr('تصغير', 'Zoom out')}
                aria-label={tr('تصغير', 'Zoom out')}
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setPreviewScale((s) => Math.min(3, Math.round((s + 0.5) * 100) / 100))
                }
                disabled={previewScale >= 3}
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center disabled:opacity-40"
                title={tr('تكبير', 'Zoom in')}
                aria-label={tr('تكبير', 'Zoom in')}
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {previewScale > 1 && (
                <button
                  type="button"
                  onClick={() => setPreviewScale(1)}
                  className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                  title={tr('الحجم الأصلي', 'Reset zoom')}
                  aria-label={tr('إعادة الضبط', 'Reset')}
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (document.fullscreenElement) {
                      await document.exitFullscreen();
                      setPreviewFullscreen(false);
                    } else if (previewContainerRef.current?.requestFullscreen) {
                      await previewContainerRef.current.requestFullscreen();
                      setPreviewFullscreen(true);
                    } else {
                      setPreviewFullscreen((f) => !f);
                    }
                  } catch {
                    setPreviewFullscreen((f) => !f);
                  }
                }}
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                title={previewFullscreen ? tr('إنهاء ملء الشاشة', 'Exit fullscreen') : tr('ملء الشاشة', 'Fullscreen')}
                aria-label={tr('ملء الشاشة', 'Fullscreen')}
              >
                {previewFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              {(isAdminOrAssistant(me) || previewItem.authorId === me.id) &&
                !(me.role === 'assistant_admin' && profileUser.role === 'admin') && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setPreviewMenuOpen((v) => !v)}
                      className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                      title={tr('خيارات المقطع', 'Media options')}
                      aria-label={tr('خيارات المقطع', 'Media options')}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    {previewMenuOpen && (
                      <div className="absolute end-0 mt-2 w-40 rounded-2xl bg-zinc-900/95 border border-zinc-700 shadow-2xl py-1.5 z-30">
                        <button
                          type="button"
                          onClick={() => {
                            const target = previewItem;
                            setPreviewMenuOpen(false);
                            setPreviewItem(null);
                            setConfirmDeleteItem(target);
                          }}
                          className="w-full px-3.5 py-2 text-start text-xs font-semibold text-rose-400 hover:bg-rose-600/20 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{tr('حذف المقطع', 'Delete item')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

              <button
                type="button"
                onClick={() => {
                  if (document.fullscreenElement) {
                    document.exitFullscreen().catch(() => {});
                  }
                  setPreviewItem(null);
                }}
                className="w-10 h-10 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white flex items-center justify-center"
                title={tr('إغلاق', 'Close')}
                aria-label={tr('إغلاق المعاينة', 'Close preview')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Full-screen Zoomable Video / Text Stage */}
          <div className="flex-1 overflow-hidden flex items-center justify-center p-2">
            {previewItem.mediaType === 'video' ? (
              <video
                src={previewItem.mediaUrl}
                controls
                autoPlay
                playsInline
                style={{
                  transform: `scale(${previewScale})`,
                  transition: 'transform 160ms ease-out',
                }}
                className="max-w-full max-h-[82vh] w-full object-contain rounded-lg"
              />
            ) : (
              <div
                style={{
                  transform: `scale(${previewScale})`,
                  transition: 'transform 160ms ease-out',
                }}
                className="w-full max-w-2xl rounded-3xl p-10 bg-gradient-to-br from-emerald-600 to-rose-600 text-white text-center text-xl sm:text-2xl font-bold leading-relaxed shadow-2xl"
              >
                {previewItem.caption}
              </div>
            )}
          </div>

          {previewItem.mediaType === 'video' && previewItem.caption && (
            <div className="relative z-20 px-5 py-3 bg-gradient-to-t from-black/85 to-transparent text-center">
              <p className="text-xs sm:text-sm text-zinc-100 max-w-2xl mx-auto leading-relaxed">
                {previewItem.caption}
              </p>
            </div>
          )}
        </div>
      )}

      {confirmDeleteItem && (
        <div
          className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteItem(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {confirmDeleteItem.kind === 'reel' ? tr('تأكيد حذف الريلز', 'Confirm reel deletion') : tr('تأكيد حذف المنشور', 'Confirm post deletion')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                  {confirmDeleteItem.kind === 'reel'
                    ? tr('هل تريد بالفعل حذف هذا الريلز؟ لا يمكن التراجع بعد الحذف.', 'Are you sure you want to delete this reel? This cannot be undone.')
                    : tr('هل تريد بالفعل حذف هذا المنشور؟ لا يمكن التراجع بعد الحذف.', 'Are you sure you want to delete this post? This cannot be undone.')}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                {tr('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = confirmDeleteItem.id;
                  setConfirmDeleteItem(null);
                  onDeletePost(targetId);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tr('حذف نهائياً', 'Delete permanently')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteMemory && onDeleteMemory && (
        <div
          className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteMemory(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {tr('حذف الصورة من الذكريات', 'Delete memory photo')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                  {tr('هل تريد حذف هذه الصورة نهائياً من ذكرياتك الخاصة؟', 'Permanently delete this photo from your private Memories?')}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setConfirmDeleteMemory(null)}
                className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                {tr('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={Boolean(deletingMemoryId)}
                onClick={async () => {
                  const targetId = confirmDeleteMemory.id;
                  setDeletingMemoryId(targetId);
                  try {
                    await onDeleteMemory(targetId);
                    setConfirmDeleteMemory(null);
                  } finally {
                    setDeletingMemoryId(null);
                  }
                }}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tr('حذف نهائياً', 'Delete permanently')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
