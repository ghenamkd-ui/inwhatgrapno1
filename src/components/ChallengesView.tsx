import React, { useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Edit3,
  Flame,
  Gift,
  Heart,
  History,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  ChallengeEntry,
  ChallengeItem,
  ChallengeMediaRequirement,
  User,
  WeeklyChallengeState,
} from '../types';
import { apiRequest, formatRelativeTime, isAdminOrAssistant, uploadMediaFile } from '../utils/api';
import { useLanguage } from '../contexts/LanguageContext';
import { Avatar, UserBadges } from './Avatar';
import { ImageLightboxModal } from './ImageLightboxModal';

interface ChallengesViewProps {
  me: User;
  users: User[];
  challenges: ChallengeItem[];
  weeklyChallenge?: WeeklyChallengeState | null;
  onWeeklyChallengeUpdated?: (next: WeeklyChallengeState) => void;
  onChallengeCreated: (challenge: ChallengeItem) => void;
  onChallengeUpdated: (challenge: ChallengeItem) => void;
  onChallengeDeleted: (challengeId: string) => void;
  onOpenProfile: (userId: string) => void;
  onMeSnapUpdated?: (snapCount: number) => void;
  onUserUpdated?: (user: User) => void;
  onNotify?: (msg: string) => void;
}

function getRequirementLabel(req: ChallengeMediaRequirement, language: 'ar' | 'en'): string {
  if (language === 'en') {
    switch (req) {
      case 'image':
        return 'Photo required';
      case 'video':
        return 'Video required';
      case 'text':
        return 'Text or creative entry';
      default:
        return 'Photo, video, or text';
    }
  }
  switch (req) {
    case 'image':
      return 'صورة مطلوبة';
    case 'video':
      return 'فيديو مطلوب';
    case 'text':
      return 'مشاركة نصية أو إبداعية';
    default:
      return 'صورة أو فيديو أو نص';
  }
}

export const ChallengesView: React.FC<ChallengesViewProps> = ({
  me,
  users,
  challenges,
  weeklyChallenge,
  onWeeklyChallengeUpdated,
  onChallengeCreated,
  onChallengeUpdated,
  onChallengeDeleted,
  onOpenProfile,
  onMeSnapUpdated,
  onUserUpdated,
  onNotify,
}) => {
  const { tr, language } = useLanguage();
  const isAdmin = isAdminOrAssistant(me);

  const [filter, setFilter] = useState<'all' | 'open' | 'completed'>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Weekly Challenge State
  const [showWeeklyEditModal, setShowWeeklyEditModal] = useState(false);
  const [weeklyTitleInput, setWeeklyTitleInput] = useState(weeklyChallenge?.title || tr('التحدي الأسبوعي', 'Weekly Challenge'));
  const [weeklyWeekLabelInput, setWeeklyWeekLabelInput] = useState(weeklyChallenge?.weekLabel || tr('الأسبوع الحالي', 'Current Week'));
  const [weeklyDescInput, setWeeklyDescInput] = useState(weeklyChallenge?.description || '');
  const [weeklyRewardLabelInput, setWeeklyRewardLabelInput] = useState(weeklyChallenge?.rewardLabel || '');
  const [weeklyRewardSnapsInput, setWeeklyRewardSnapsInput] = useState<number>(weeklyChallenge?.rewardSnaps ?? 50);
  const [savingWeeklyEdit, setSavingWeeklyEdit] = useState(false);
  const [weeklyEditError, setWeeklyEditError] = useState<string | null>(null);

  const [showWeeklyWinnerModal, setShowWeeklyWinnerModal] = useState(false);
  const [weeklySelectedUserId, setWeeklySelectedUserId] = useState<string>('');
  const [weeklyWinnerNote, setWeeklyWinnerNote] = useState('');
  const [crowningWeeklyWinner, setCrowningWeeklyWinner] = useState(false);
  const [weeklyWinnerError, setWeeklyWinnerError] = useState<string | null>(null);

  const [showNewWeekModal, setShowNewWeekModal] = useState(false);
  const [nextWeekLabelInput, setNextWeekLabelInput] = useState('');
  const [nextWeekRewardLabelInput, setNextWeekRewardLabelInput] = useState('');
  const [nextWeekRewardSnapsInput, setNextWeekRewardSnapsInput] = useState<number>(50);
  const [startingNewWeek, setStartingNewWeek] = useState(false);
  const [newWeekError, setNewWeekError] = useState<string | null>(null);

  const [showWeeklyHistory, setShowWeeklyHistory] = useState(false);
  const [refreshingWeekly, setRefreshingWeekly] = useState(false);

  useEffect(() => {
    if (!weeklyChallenge) return;
    setWeeklyTitleInput(weeklyChallenge.title || tr('التحدي الأسبوعي', 'Weekly Challenge'));
    setWeeklyWeekLabelInput(weeklyChallenge.weekLabel || tr('الأسبوع الحالي', 'Current Week'));
    setWeeklyDescInput(weeklyChallenge.description || '');
    setWeeklyRewardLabelInput(weeklyChallenge.rewardLabel || '');
    setWeeklyRewardSnapsInput(weeklyChallenge.rewardSnaps ?? 50);
  }, [weeklyChallenge, tr]);

  // Admin Create Challenge State
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrize, setNewPrize] = useState('');
  const [newRequirement, setNewRequirement] = useState<ChallengeMediaRequirement>('any');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Per-challenge Entry Draft State
  const [activeJoinId, setActiveJoinId] = useState<string | null>(null);
  const [entryCaption, setEntryCaption] = useState('');
  const [entryMediaUrl, setEntryMediaUrl] = useState('');
  const [entryMediaType, setEntryMediaType] = useState<'text' | 'image' | 'video'>('text');
  const [uploadingEntry, setUploadingEntry] = useState(false);
  const [submittingEntry, setSubmittingEntry] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  // Admin Winner Selection Modal
  const [winnerTarget, setWinnerTarget] = useState<{
    challenge: ChallengeItem;
    entry: ChallengeEntry;
    author: User | undefined;
  } | null>(null);
  const [winnerNote, setWinnerNote] = useState('');
  const [bonusSnaps, setBonusSnaps] = useState<number>(20);
  const [declaringWinner, setDeclaringWinner] = useState(false);
  const [winnerError, setWinnerError] = useState<string | null>(null);

  const [zoomImage, setZoomImage] = useState<{ src: string; caption?: string } | null>(null);

  const filteredChallenges = challenges.filter((c) => {
    if (filter === 'open') return c.status === 'open';
    if (filter === 'completed') return c.status === 'completed';
    return true;
  });

  const handleRefreshWeekly = async () => {
    setRefreshingWeekly(true);
    try {
      const res = await apiRequest<{ weeklyChallenge: WeeklyChallengeState }>('/api/weekly-challenge');
      if (res.weeklyChallenge) {
        onWeeklyChallengeUpdated?.(res.weeklyChallenge);
      }
    } catch {
      // ignore transient error
    } finally {
      setRefreshingWeekly(false);
    }
  };

  const handleSaveWeeklyEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || savingWeeklyEdit) return;
    setWeeklyEditError(null);
    setSavingWeeklyEdit(true);
    try {
      const res = await apiRequest<{ weeklyChallenge: WeeklyChallengeState }>('/api/weekly-challenge', {
        method: 'PATCH',
        body: JSON.stringify({
          title: weeklyTitleInput.trim(),
          weekLabel: weeklyWeekLabelInput.trim(),
          description: weeklyDescInput.trim(),
          rewardLabel: weeklyRewardLabelInput.trim(),
          rewardSnaps: Math.max(0, Math.min(10000, Math.round(Number(weeklyRewardSnapsInput) || 0))),
        }),
      });
      onWeeklyChallengeUpdated?.(res.weeklyChallenge);
      setShowWeeklyEditModal(false);
      onNotify?.(tr('تم تحديث تفاصيل ومكافأة التحدي الأسبوعي', 'Weekly challenge details and reward updated'));
    } catch (err) {
      setWeeklyEditError(err instanceof Error ? err.message : tr('تعذر حفظ تعديلات التحدي الأسبوعي.', 'Could not save weekly challenge changes.'));
    } finally {
      setSavingWeeklyEdit(false);
    }
  };

  const openPickWeeklyWinner = (preselectedUserId?: string) => {
    const eligibleUsers = users.filter((u) => !u.isSuspended && u.role !== 'admin');
    const topId = weeklyChallenge?.leaderboard?.[0]?.userId;
    const fallbackId = preselectedUserId || topId || eligibleUsers[0]?.id || '';
    setWeeklySelectedUserId(fallbackId);
    setWeeklyWinnerNote('');
    setWeeklyWinnerError(null);
    setShowWeeklyWinnerModal(true);
  };

  const handleConfirmWeeklyWinner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || crowningWeeklyWinner) return;
    setWeeklyWinnerError(null);
    setCrowningWeeklyWinner(true);
    try {
      const res = await apiRequest<{ weeklyChallenge: WeeklyChallengeState; winnerUser?: User }>(
        '/api/weekly-challenge/winner',
        {
          method: 'POST',
          body: JSON.stringify({
            userId: weeklySelectedUserId || undefined,
            winnerNote: weeklyWinnerNote.trim() || undefined,
          }),
        }
      );
      onWeeklyChallengeUpdated?.(res.weeklyChallenge);
      if (res.winnerUser) {
        onUserUpdated?.(res.winnerUser);
        if (res.winnerUser.id === me.id && typeof res.winnerUser.snapCount === 'number') {
          onMeSnapUpdated?.(res.winnerUser.snapCount);
        }
      }
      setShowWeeklyWinnerModal(false);
      setWeeklyWinnerNote('');
      onNotify?.(
        tr(
          `تم تتويج ${res.winnerUser?.fullName || 'البطل'} كأفضل متفاعل في التحدي الأسبوعي!`,
          `${res.winnerUser?.fullName || 'Champion'} crowned as Weekly Challenge Top Contributor!`
        )
      );
    } catch (err) {
      setWeeklyWinnerError(err instanceof Error ? err.message : tr('تعذر اختيار فائز الأسبوع.', 'Could not select weekly winner.'));
    } finally {
      setCrowningWeeklyWinner(false);
    }
  };

  const openNewWeekModal = () => {
    setNextWeekLabelInput(tr('أسبوع جديد', 'New Week'));
    setNextWeekRewardLabelInput(
      weeklyChallenge?.rewardLabel ||
        tr('وسام أفضل متفاعل في الأسبوع + 50 نقطة سناب', 'Top Weekly Contributor Badge + 50 Snaps')
    );
    setNextWeekRewardSnapsInput(weeklyChallenge?.rewardSnaps ?? 50);
    setNewWeekError(null);
    setShowNewWeekModal(true);
  };

  const handleStartNewWeek = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || startingNewWeek) return;
    setNewWeekError(null);
    setStartingNewWeek(true);
    try {
      const res = await apiRequest<{ weeklyChallenge: WeeklyChallengeState }>(
        '/api/weekly-challenge/new-week',
        {
          method: 'POST',
          body: JSON.stringify({
            weekLabel: nextWeekLabelInput.trim() || undefined,
            rewardLabel: nextWeekRewardLabelInput.trim() || undefined,
            rewardSnaps: Math.max(0, Math.min(10000, Math.round(Number(nextWeekRewardSnapsInput) || 0))),
          }),
        }
      );
      onWeeklyChallengeUpdated?.(res.weeklyChallenge);
      setShowNewWeekModal(false);
      onNotify?.(tr('تم إطلاق أسبوع جديد في التحدي الأسبوعي', 'Started a new week in Weekly Challenge'));
    } catch (err) {
      setNewWeekError(err instanceof Error ? err.message : tr('تعذر بدء أسبوع جديد.', 'Could not start a new week.'));
    } finally {
      setStartingNewWeek(false);
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await apiRequest<{ challenge: ChallengeItem }>('/api/challenges', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim(),
          prize: newPrize.trim(),
          mediaRequirement: newRequirement,
        }),
      });
      onChallengeCreated(res.challenge);
      setNewTitle('');
      setNewDesc('');
      setNewPrize('');
      setNewRequirement('any');
      setShowCreateModal(false);
      onNotify?.(tr('تم نشر التحدي الجديد للجميع', 'New challenge published for everyone'));
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : tr('تعذر إنشاء التحدي.', 'Could not create challenge.'));
    } finally {
      setCreating(false);
    }
  };

  const handleUploadEntryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setEntryError(null);
    setUploadingEntry(true);
    try {
      const uploaded = await uploadMediaFile(file);
      if (uploaded.mediaType === 'audio') {
        throw new Error(tr('يرجى اختيار صورة أو فيديو للمشاركة في التحدي.', 'Please choose a photo or video for the challenge entry.'));
      }
      setEntryMediaUrl(uploaded.url);
      setEntryMediaType(uploaded.mediaType);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : tr('فشل رفع الملف.', 'File upload failed.'));
    } finally {
      setUploadingEntry(false);
    }
  };

  const handleSubmitEntry = async (e: React.FormEvent, challengeId: string) => {
    e.preventDefault();
    setEntryError(null);
    setSubmittingEntry(true);
    try {
      const res = await apiRequest<{ challenge: ChallengeItem; snapCount?: number }>(
        `/api/challenges/${challengeId}/entries`,
        {
          method: 'POST',
          body: JSON.stringify({
            caption: entryCaption.trim(),
            mediaUrl: entryMediaUrl,
            mediaType: entryMediaUrl ? entryMediaType : 'text',
          }),
        }
      );
      onChallengeUpdated(res.challenge);
      if (typeof res.snapCount === 'number') {
        onMeSnapUpdated?.(res.snapCount);
      }
      setActiveJoinId(null);
      setEntryCaption('');
      setEntryMediaUrl('');
      setEntryMediaType('text');
      onNotify?.(tr('تمت مشاركتك في التحدي بنجاح', 'Your challenge entry was submitted'));
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : tr('تعذر إرسال المشاركة.', 'Could not submit entry.'));
    } finally {
      setSubmittingEntry(false);
    }
  };

  const handleToggleLike = async (challengeId: string, entryId: string) => {
    try {
      const res = await apiRequest<{ challenge: ChallengeItem }>(
        `/api/challenges/${challengeId}/entries/${entryId}/like`,
        { method: 'POST' }
      );
      onChallengeUpdated(res.challenge);
    } catch {
      // ignore transient error
    }
  };

  const handleDeleteEntry = async (challengeId: string, entryId: string) => {
    try {
      const res = await apiRequest<{ challenge: ChallengeItem }>(
        `/api/challenges/${challengeId}/entries/${entryId}`,
        { method: 'DELETE' }
      );
      onChallengeUpdated(res.challenge);
      onNotify?.(tr('تم حذف المشاركة', 'Entry deleted'));
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : tr('تعذر حذف المشاركة.', 'Could not delete entry.'));
    }
  };

  const handleToggleStatus = async (challenge: ChallengeItem) => {
    const nextStatus = challenge.status === 'open' ? 'completed' : 'open';
    try {
      const res = await apiRequest<{ challenge: ChallengeItem }>(
        `/api/challenges/${challenge.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      onChallengeUpdated(res.challenge);
      onNotify?.(
        nextStatus === 'completed'
          ? tr('تم إغلاق التحدي', 'Challenge closed')
          : tr('تمت إعادة فتح التحدي للمشاركة', 'Challenge reopened for entries')
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : tr('تعذر تحديث حالة التحدي.', 'Could not update challenge status.'));
    }
  };

  const handleDeleteChallenge = async (challengeId: string) => {
    try {
      await apiRequest(`/api/challenges/${challengeId}`, { method: 'DELETE' });
      onChallengeDeleted(challengeId);
      onNotify?.(tr('تم حذف التحدي', 'Challenge deleted'));
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : tr('تعذر حذف التحدي.', 'Could not delete challenge.'));
    }
  };

  const handleConfirmWinner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!winnerTarget || declaringWinner) return;
    setWinnerError(null);
    setDeclaringWinner(true);
    try {
      const res = await apiRequest<{ challenge: ChallengeItem }>(
        `/api/challenges/${winnerTarget.challenge.id}/winner`,
        {
          method: 'POST',
          body: JSON.stringify({
            entryId: winnerTarget.entry.id,
            winnerNote: winnerNote.trim(),
            bonusSnaps,
          }),
        }
      );
      onChallengeUpdated(res.challenge);
      setWinnerTarget(null);
      setWinnerNote('');
      onNotify?.(
        tr(
          `تم إعلان ${winnerTarget.author?.fullName || 'الفائز'} فائزاً بالتحدي!`,
          `${winnerTarget.author?.fullName || 'Winner'} declared challenge winner!`
        )
      );
    } catch (err) {
      setWinnerError(err instanceof Error ? err.message : tr('تعذر اعتماد الفائز.', 'Could not confirm winner.'));
    } finally {
      setDeclaringWinner(false);
    }
  };

  const openCount = challenges.filter((c) => c.status === 'open').length;
  const completedCount = challenges.filter((c) => c.status === 'completed').length;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      {/* Header & Primary Admin Action */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold">{tr('التحديات والمسابقات', 'Challenges & Contests')}</h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  `${openCount} تحدٍ مفتوح · ${completedCount} تحدٍ مكتمل · شارك بإبداعك ليفوز الأفضل`,
                  `${openCount} open · ${completedCount} completed · Share your creativity to win`
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                filter === 'all'
                  ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {tr('الكل', 'All')} ({challenges.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('open')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                filter === 'open'
                  ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {tr('المفتوحة', 'Open')} ({openCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('completed')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                filter === 'completed'
                  ? 'bg-white dark:bg-zinc-900 text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {tr('الفائزون', 'Winners')} ({completedCount})
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowCreateModal(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 transition shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('إنشاء تحدي جديد', 'New Challenge')}</span>
            </button>
          )}
        </div>
      </section>

      {/* Weekly Engagement Challenge Section (التحدي الأسبوعي) */}
      {weeklyChallenge && (() => {
        const weeklyWinnerUser = weeklyChallenge.winnerUserId
          ? users.find((u) => u.id === weeklyChallenge.winnerUserId)
          : undefined;
        const leaderboard = weeklyChallenge.leaderboard || [];
        const history = weeklyChallenge.history || [];

        return (
          <section className="bg-white dark:bg-zinc-900 border-2 border-amber-300/80 dark:border-amber-700/60 rounded-3xl overflow-hidden shadow-xs">
            {/* Top Banner */}
            <div className="p-5 sm:p-6 bg-gradient-to-l from-amber-50/90 via-white to-emerald-50/60 dark:from-amber-950/30 dark:via-zinc-900 dark:to-emerald-950/20 border-b border-amber-200/70 dark:border-zinc-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Crown className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                        {weeklyChallenge.title || tr('التحدي الأسبوعي', 'Weekly Challenge')}
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-[11px] font-bold flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        <span>{weeklyChallenge.weekLabel}</span>
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                          weeklyChallenge.status === 'open'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500 text-white'
                        }`}
                      >
                        {weeklyChallenge.status === 'open'
                          ? tr('مفتوح للتفاعل والمنافسة', 'Open for Engagement')
                          : tr('تم اختيار بطل الأسبوع', 'Weekly Champion Selected')}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-300 leading-relaxed max-w-2xl">
                      {weeklyChallenge.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={refreshingWeekly}
                    onClick={handleRefreshWeekly}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 flex items-center gap-1.5 transition disabled:opacity-60"
                    title={tr('تحديث قائمة المتفاعلين', 'Refresh leaderboard')}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshingWeekly ? 'animate-spin' : ''}`} />
                    <span>{tr('تحديث', 'Refresh')}</span>
                  </button>

                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setWeeklyEditError(null);
                          setShowWeeklyEditModal(true);
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 text-amber-800 dark:text-amber-200 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{tr('تحديد المكافأة وتعديل التحدي', 'Edit Challenge & Reward')}</span>
                      </button>

                      {weeklyChallenge.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => openPickWeeklyWinner()}
                          className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <Crown className="w-4 h-4" />
                          <span>{tr('اختيار فائز الأسبوع', 'Pick Weekly Winner')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={openNewWeekModal}
                          className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>{tr('بدء أسبوع جديد', 'Start New Week')}</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Pre-defined Weekly Reward Card */}
              <div className="rounded-2xl bg-amber-100/80 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-800/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Gift className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div>
                    <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                      {tr('مكافأة الفائز المحددة مسبقاً لهذا الأسبوع', 'Pre-set Winner Reward for This Week')}
                    </p>
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                      {weeklyChallenge.rewardLabel}
                    </p>
                  </div>
                </div>
                {weeklyChallenge.rewardSnaps > 0 && (
                  <span className="self-start sm:self-center px-3 py-1 rounded-xl bg-amber-500 text-white text-xs font-bold flex items-center gap-1 tabular-nums shrink-0">
                    <Flame className="w-3.5 h-3.5" />
                    <span>
                      {tr(`+${weeklyChallenge.rewardSnaps} نقطة سناب تلقائياً`, `+${weeklyChallenge.rewardSnaps} automatic Snaps`)}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Crowned Winner Spotlight for Current Week */}
            {weeklyChallenge.status === 'completed' && weeklyWinnerUser && (
              <div className="p-5 sm:px-6 bg-amber-50/90 dark:bg-amber-950/35 border-b border-amber-200 dark:border-amber-900/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-extrabold text-sm">
                    <Crown className="w-5 h-5 text-amber-500 fill-amber-500" />
                    <span>{tr('أفضل متفاعل هذا الأسبوع (بطل التحدي الأسبوعي)', 'Top Weekly Contributor (Weekly Champion)')}</span>
                  </div>
                  {weeklyChallenge.decidedAt && (
                    <span className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                      {tr('تُوِّج', 'Crowned')} {formatRelativeTime(weeklyChallenge.decidedAt, language)}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(weeklyWinnerUser.id)}
                    className="flex items-center gap-3 text-start hover:opacity-85"
                  >
                    <Avatar
                      src={weeklyWinnerUser.avatarUrl}
                      name={weeklyWinnerUser.fullName}
                      size="md"
                    />
                    <div>
                      <p className="text-base font-extrabold flex items-center gap-1.5 text-slate-900 dark:text-white">
                        <span>{weeklyWinnerUser.fullName}</span>
                        <UserBadges
                          isVerified={weeklyWinnerUser.isVerified}
                          isAdmin={weeklyWinnerUser.role === 'admin'}
                          isAssistantAdmin={weeklyWinnerUser.role === 'assistant_admin'}
                        />
                      </p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400" dir="ltr">
                        @{weeklyWinnerUser.username}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                      {tr('نقاط التفاعل:', 'Engagement Score:')} {weeklyChallenge.winnerScore ?? 0}
                    </span>
                    <span className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold">
                      {tr('المكافأة:', 'Reward:')} {weeklyChallenge.rewardLabel}
                    </span>
                  </div>
                </div>

                {weeklyChallenge.winnerNote && (
                  <p className="text-xs text-slate-700 dark:text-zinc-200 bg-white/70 dark:bg-zinc-900/60 px-3.5 py-2.5 rounded-xl border border-amber-200/70 dark:border-amber-900/40">
                    «{weeklyChallenge.winnerNote}»
                  </p>
                )}
              </div>
            )}

            {/* Live Weekly Engagement Leaderboard */}
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-amber-500" />
                    <span>{tr('المتصدرون بالتفاعل خلال هذا الأسبوع', 'Top Engaged Members This Week')}</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                    {tr(
                      'يُحسب التفاعل من المنشورات والريلز (+5)، التحديات (+4)، القصص (+3)، التعليقات (+3)، الإعجابات (+1)، والرسائل (+1).',
                      'Engagement points: Posts & Reels (+5), Challenges (+4), Stories (+3), Comments (+3), Likes (+1), Messages (+1).'
                    )}
                  </p>
                </div>

                {isAdmin && weeklyChallenge.status === 'completed' && (
                  <button
                    type="button"
                    onClick={openNewWeekModal}
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr('إطلاق أسبوع جديد', 'Launch New Week')}</span>
                  </button>
                )}
              </div>

              {leaderboard.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-zinc-800 p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                  {tr(
                    'لم يُسجَّل تفاعل بعد منذ بداية هذا الأسبوع — تفاعل بالمنشورات والتعليقات والقصص لتتصدر القائمة!',
                    'No engagement recorded yet this week — post, comment, or share stories to top the leaderboard!'
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {leaderboard.slice(0, 6).map((item, idx) => {
                    const member = users.find((u) => u.id === item.userId);
                    if (!member) return null;
                    const isTop = idx === 0;
                    const isCrownedWinner = weeklyChallenge.winnerUserId === item.userId;

                    return (
                      <div
                        key={item.userId}
                        className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition ${
                          isCrownedWinner
                            ? 'border-amber-400 dark:border-amber-600 bg-amber-50/60 dark:bg-amber-950/25'
                            : isTop
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/15'
                              : 'border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfile(member.id)}
                          className="flex items-center gap-2.5 text-start min-w-0 flex-1"
                        >
                          <span
                            className={`w-7 h-7 rounded-xl text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${
                              idx === 0
                                ? 'bg-amber-500 text-white'
                                : idx === 1
                                  ? 'bg-slate-400 text-white'
                                  : idx === 2
                                    ? 'bg-amber-700 text-white'
                                    : 'bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <Avatar src={member.avatarUrl} name={member.fullName} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold truncate flex items-center gap-1">
                              <span className="truncate">{member.fullName}</span>
                              <UserBadges
                                isVerified={member.isVerified}
                                isAdmin={member.role === 'admin'}
                                isAssistantAdmin={member.role === 'assistant_admin'}
                              />
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate tabular-nums">
                              {tr(
                                `${item.postsCount} منشور · ${item.commentsCount} تعليق · ${item.likesCount} إعجاب · ${item.storiesCount} قصة`,
                                `${item.postsCount} posts · ${item.commentsCount} comments · ${item.likesCount} likes · ${item.storiesCount} stories`
                              )}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                            {item.score} {tr('نقطة', 'pts')}
                          </span>
                          {isAdmin && weeklyChallenge.status === 'open' && (
                            <button
                              type="button"
                              onClick={() => openPickWeeklyWinner(member.id)}
                              className="min-h-[34px] px-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1 transition"
                              title={tr('اختيار هذا العضو كفائز الأسبوع', 'Pick this member as weekly winner')}
                            >
                              <Crown className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">{tr('اختيار', 'Pick')}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Past Weekly Champions History */}
              {history.length > 0 && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowWeeklyHistory((v) => !v)}
                    className="w-full py-2 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-400 transition"
                  >
                    <span className="flex items-center gap-1.5">
                      <History className="w-4 h-4 text-amber-500" />
                      <span>{tr('سجل أبطال التحدي الأسبوعي السابقين', 'Past Weekly Champions')} ({history.length})</span>
                    </span>
                    {showWeeklyHistory ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showWeeklyHistory && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {history.map((h) => {
                        const pastWinner = users.find((u) => u.id === h.winnerUserId);
                        return (
                          <div
                            key={h.id}
                            className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50 p-3 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                src={pastWinner?.avatarUrl}
                                name={pastWinner?.fullName || tr('عضو سابق', 'Former member')}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold truncate flex items-center gap-1">
                                  <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                  <span className="truncate">{pastWinner?.fullName || tr('بطل سابق', 'Past Champion')}</span>
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                                  {h.weekLabel} · {h.rewardLabel}
                                </p>
                              </div>
                            </div>
                            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                              {h.winnerScore} {tr('نقطة', 'pts')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {/* Challenges Stream */}
      {filteredChallenges.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-10 text-center space-y-3">
          <Trophy className="w-10 h-10 text-amber-500 mx-auto opacity-80" />
          <h2 className="text-base font-bold">{tr('لا توجد تحديات في هذا القسم حالياً', 'No challenges in this section yet')}</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
            {isAdmin
              ? tr(
                  'بصفتك المدير يمكنك إطلاق أول تحدي للمجتمع وتحديد الجائزة واختيار الفائز من بين المشاركين.',
                  'As admin, you can launch the first community challenge, set the prize, and pick the winner.'
                )
              : tr(
                  'سيقوم الحساب الرسمي بإطلاق تحديات ومسابقات جديدة قريباً لتشارك فيها وتنافس على الفوز.',
                  'The official account will launch new challenges soon for you to join and compete.'
                )}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('إنشاء تحدي الآن', 'Create Challenge Now')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {filteredChallenges.map((challenge) => {
            const creator = users.find((u) => u.id === challenge.creatorId);
            const winnerEntry = challenge.winnerEntryId
              ? challenge.entries.find((e) => e.id === challenge.winnerEntryId)
              : undefined;
            const winnerUser = challenge.winnerUserId
              ? users.find((u) => u.id === challenge.winnerUserId)
              : undefined;
            const isJoiningThis = activeJoinId === challenge.id;

            return (
              <article
                key={challenge.id}
                className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-xs"
              >
                {/* Challenge Header */}
                <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Avatar
                        src={creator?.avatarUrl}
                        name={creator?.fullName || tr('الحساب الرسمي', 'Official Account')}
                        size="sm"
                      />
                      <div>
                        <p className="text-xs font-bold flex items-center gap-1">
                          <span>{creator?.fullName || tr('الحساب الرسمي للتطبيق', 'Official App Account')}</span>
                          <UserBadges isVerified isAdmin />
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {formatRelativeTime(challenge.createdAt, language)} ·{' '}
                          {getRequirementLabel(challenge.mediaRequirement, language)} ·{' '}
                          <span
                            className={
                              challenge.status === 'open'
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-amber-600 dark:text-amber-400 font-semibold'
                            }
                          >
                            {challenge.status === 'open' ? tr('مفتوح للمشاركة', 'Open') : tr('مكتمل', 'Completed')}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {challenge.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEntryError(null);
                            setEntryCaption('');
                            setEntryMediaUrl('');
                            setEntryMediaType(
                              challenge.mediaRequirement === 'video' ? 'video' : 'text'
                            );
                            setActiveJoinId(isJoiningThis ? null : challenge.id);
                          }}
                          className={`min-h-[42px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                            isJoiningThis
                              ? 'bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          <Award className="w-4 h-4" />
                          <span>{isJoiningThis ? tr('إغلاق نموذج المشاركة', 'Close Entry Form') : tr('شارك في التحدي', 'Join Challenge')}</span>
                        </button>
                      )}

                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(challenge)}
                            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-zinc-800"
                            title={challenge.status === 'open' ? tr('إغلاق التحدي', 'Close challenge') : tr('إعادة فتح التحدي', 'Reopen challenge')}
                          >
                            {challenge.status === 'open' ? (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">{tr('إغلاق', 'Close')}</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">{tr('إعادة فتح', 'Reopen')}</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteChallenge(challenge.id)}
                            className="min-h-[42px] min-w-[42px] rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center"
                            title={tr('حذف التحدي', 'Delete challenge')}
                            aria-label={tr('حذف التحدي', 'Delete challenge')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <h2 className="text-base sm:text-lg font-bold">{challenge.title}</h2>
                    {challenge.description && (
                      <p className="text-sm text-slate-600 dark:text-zinc-300 mt-1 leading-relaxed whitespace-pre-wrap">
                        {challenge.description}
                      </p>
                    )}
                    {challenge.prize && (
                      <div className="mt-2.5 flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                        <Gift className="w-4 h-4 shrink-0" />
                        <span>{tr('الجائزة:', 'Prize:')} {challenge.prize}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Winner Spotlight Banner */}
                {winnerUser && winnerEntry && (
                  <div className="p-5 sm:px-6 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-bold text-sm">
                        <Crown className="w-5 h-5 text-amber-500 fill-amber-500" />
                        <span>{tr('الفائز بالتحدي بإقرار الإدارة', 'Official Challenge Winner')}</span>
                      </div>
                      {challenge.decidedAt && (
                        <span className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                          {formatRelativeTime(challenge.decidedAt, language)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(winnerUser.id)}
                        className="flex items-center gap-2.5 text-start hover:opacity-85"
                      >
                        <Avatar src={winnerUser.avatarUrl} name={winnerUser.fullName} size="md" />
                        <div>
                          <p className="text-sm font-bold flex items-center gap-1">
                            <span>{winnerUser.fullName}</span>
                            <UserBadges
                              isVerified={winnerUser.isVerified}
                              isAdmin={winnerUser.role === 'admin'}
                              isAssistantAdmin={winnerUser.role === 'assistant_admin'}
                            />
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400" dir="ltr">
                            @{winnerUser.username}
                          </p>
                        </div>
                      </button>

                      {challenge.winnerNote && (
                        <p className="text-xs text-slate-700 dark:text-zinc-200 sm:border-s sm:border-amber-300/60 dark:sm:border-amber-800 sm:ps-3">
                          «{challenge.winnerNote}»
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Participation Composer */}
                {isJoiningThis && challenge.status === 'open' && (
                  <form
                    onSubmit={(e) => handleSubmitEntry(e, challenge.id)}
                    className="p-5 sm:px-6 bg-emerald-50/50 dark:bg-emerald-950/20 border-b border-slate-200 dark:border-zinc-800 space-y-3"
                  >
                    <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      {tr(`أرسل مشاركتك في «${challenge.title}»`, `Submit your entry for "${challenge.title}"`)}
                    </p>

                    {entryError && (
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                        {entryError}
                      </div>
                    )}

                    <textarea
                      rows={2}
                      value={entryCaption}
                      onChange={(e) => setEntryCaption(e.target.value)}
                      placeholder={tr('اكتب وصفاً أو تعليقاً لمشاركتك...', 'Write a caption or description for your entry...')}
                      className="w-full p-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />

                    {entryMediaUrl ? (
                      <div className="relative rounded-2xl overflow-hidden bg-black max-h-64 flex items-center justify-center">
                        {entryMediaType === 'video' ? (
                          <video src={entryMediaUrl} controls className="max-h-64 w-full" />
                        ) : (
                          <img
                            src={entryMediaUrl}
                            alt={tr('معاينة المشاركة', 'Entry preview')}
                            className="max-h-64 w-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEntryMediaUrl('');
                            setEntryMediaType('text');
                          }}
                          className="absolute top-2 end-2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                          aria-label={tr('إزالة الملف', 'Remove file')}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      challenge.mediaRequirement !== 'text' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800">
                            {uploadingEntry ? (
                              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                            ) : (
                              <Upload className="w-4 h-4 text-emerald-600" />
                            )}
                            <span>{uploadingEntry ? tr('جاري الرفع...', 'Uploading...') : tr('رفع صورة أو فيديو', 'Upload Photo or Video')}</span>
                            <input
                              type="file"
                              accept={
                                challenge.mediaRequirement === 'video'
                                  ? 'video/mp4,video/webm'
                                  : challenge.mediaRequirement === 'image'
                                    ? 'image/*'
                                    : 'image/*,video/mp4,video/webm'
                              }
                              onChange={handleUploadEntryFile}
                              className="hidden"
                            />
                          </label>

                          {challenge.mediaRequirement !== 'video' && (
                            <label className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition">
                              <Camera className="w-4 h-4" />
                              <span>{tr('تصوير بالكاميرا مباشرة', 'Take Photo Now')}</span>
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                onChange={handleUploadEntryFile}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      )
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveJoinId(null)}
                        className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-800"
                      >
                        {tr('إلغاء', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={
                          submittingEntry ||
                          uploadingEntry ||
                          (!entryCaption.trim() && !entryMediaUrl)
                        }
                        className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Send className="w-4 h-4" />
                        <span>{submittingEntry ? tr('جاري الإرسال...', 'Submitting...') : tr('نشر المشاركة', 'Submit Entry')}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Challenge Entries Grid */}
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                      {tr('مشاركات الأعضاء', 'Member Entries')} ({challenge.entries.length})
                    </h3>
                  </div>

                  {challenge.entries.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">
                      {tr('لا توجد مشاركات حتى الآن — كن أول من يشارك في هذا التحدي!', 'No entries yet — be the first to join this challenge!')}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {challenge.entries.map((entry) => {
                        const author = users.find((u) => u.id === entry.authorId);
                        const isWinner = challenge.winnerEntryId === entry.id;
                        const isLiked = entry.likes.includes(me.id);
                        const canDelete = isAdmin || entry.authorId === me.id;

                        return (
                          <div
                            key={entry.id}
                            className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                              isWinner
                                ? 'border-amber-400 dark:border-amber-600 bg-amber-50/40 dark:bg-amber-950/20'
                                : 'border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/40'
                            }`}
                          >
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => author && onOpenProfile(author.id)}
                                  className="flex items-center gap-2.5 text-start min-w-0"
                                >
                                  <Avatar
                                    src={author?.avatarUrl}
                                    name={author?.fullName || tr('عضو', 'Member')}
                                    size="sm"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold truncate flex items-center gap-1">
                                      <span className="truncate">{author?.fullName || tr('مشارك', 'Participant')}</span>
                                      {author && (
                                        <UserBadges
                                          isVerified={author.isVerified}
                                          isAdmin={author.role === 'admin'}
                                          isAssistantAdmin={author.role === 'assistant_admin'}
                                        />
                                      )}
                                    </p>
                                    <p className="text-[11px] text-slate-400">
                                      {formatRelativeTime(entry.createdAt, language)}
                                    </p>
                                  </div>
                                </button>

                                {isWinner && (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                                    <Crown className="w-4 h-4 fill-amber-500 text-amber-500" />
                                    <span>{tr('الفائز', 'Winner')}</span>
                                  </span>
                                )}
                              </div>

                              {entry.mediaType === 'image' && entry.mediaUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomImage({
                                      src: entry.mediaUrl || '',
                                      caption: entry.caption || undefined,
                                    })
                                  }
                                  className="relative group/entry block w-full overflow-hidden rounded-xl bg-black"
                                >
                                  <img
                                    src={entry.mediaUrl}
                                    alt={entry.caption || tr('صورة مشاركة', 'Entry photo')}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-56 object-cover"
                                  />
                                  <span className="absolute bottom-2 end-2 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover/entry:opacity-100 transition">
                                    <ZoomIn className="w-3.5 h-3.5" />
                                  </span>
                                </button>
                              )}

                              {entry.mediaType === 'video' && entry.mediaUrl && (
                                <video
                                  src={entry.mediaUrl}
                                  controls
                                  className="w-full h-56 rounded-xl bg-black object-cover"
                                />
                              )}

                              {entry.caption && (
                                <p className="text-sm text-slate-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                                  {entry.caption}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-zinc-800">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleToggleLike(challenge.id, entry.id)}
                                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                                    isLiked
                                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600'
                                      : 'hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-400'
                                  }`}
                                >
                                  <Heart
                                    className={`w-4 h-4 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`}
                                  />
                                  <span className="tabular-nums">{entry.likes.length}</span>
                                </button>

                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(challenge.id, entry.id)}
                                    className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition"
                                    title={tr('حذف المشاركة', 'Delete entry')}
                                    aria-label={tr('حذف المشاركة', 'Delete entry')}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>

                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWinnerError(null);
                                    setWinnerNote('');
                                    setBonusSnaps(20);
                                    setWinnerTarget({ challenge, entry, author });
                                  }}
                                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                                    isWinner
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-white'
                                  }`}
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>{isWinner ? tr('فائز معتمد', 'Confirmed Winner') : tr('اختيار كفائز بالتحدي', 'Select as Winner')}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Admin: Create Challenge Modal */}
      {showCreateModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" />
                <span>{tr('إنشاء تحدي جديد للمجتمع', 'Create New Community Challenge')}</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateChallenge} className="p-6 space-y-4">
              {createError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {createError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('عنوان التحدي', 'Challenge Title')}
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={tr('مثال: تحدي أجمل صورة غروب', 'e.g. Best Sunset Photo Challenge')}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('التفاصيل والشروط', 'Details & Rules')}
                </label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={tr('اشرح فكرة التحدي وما المطلوب من المشاركين...', 'Explain the challenge idea and requirements...')}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    {tr('الجائزة (اختياري)', 'Prize (optional)')}
                  </label>
                  <input
                    type="text"
                    value={newPrize}
                    onChange={(e) => setNewPrize(e.target.value)}
                    placeholder={tr('مثال: +20 سناب وتمييز الحساب', 'e.g. +20 Snaps & Featured Account')}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    {tr('نوع المشاركة المطلوب', 'Required Entry Type')}
                  </label>
                  <select
                    value={newRequirement}
                    onChange={(e) =>
                      setNewRequirement(e.target.value as ChallengeMediaRequirement)
                    }
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                  >
                    <option value="any">{tr('صورة أو فيديو أو نص', 'Photo, video, or text')}</option>
                    <option value="image">{tr('صورة فقط', 'Photo only')}</option>
                    <option value="video">{tr('فيديو فقط', 'Video only')}</option>
                    <option value="text">{tr('نص فقط', 'Text only')}</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creating || newTitle.trim().length < 3}
                  className="min-h-[42px] px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold disabled:opacity-50"
                >
                  {creating ? tr('جاري النشر...', 'Publishing...') : tr('إطلاق التحدي', 'Launch Challenge')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin: Declare Challenge Winner Modal */}
      {winnerTarget && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500 fill-amber-500" />
                <span>{tr('اختيار الفائز بالتحدي', 'Select Challenge Winner')}</span>
              </h2>
              <button
                type="button"
                onClick={() => setWinnerTarget(null)}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmWinner} className="p-6 space-y-4">
              {winnerError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {winnerError}
                </div>
              )}

              <div className="flex items-center gap-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
                <Avatar
                  src={winnerTarget.author?.avatarUrl}
                  name={winnerTarget.author?.fullName || tr('عضو', 'Member')}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">
                    {winnerTarget.author?.fullName || tr('المشارك', 'Participant')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                    {tr('التحدي:', 'Challenge:')} {winnerTarget.challenge.title}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('رسالة التهنئة أو سبب الفوز (اختياري)', 'Congratulation note (optional)')}
                </label>
                <input
                  type="text"
                  value={winnerNote}
                  onChange={(e) => setWinnerNote(e.target.value)}
                  placeholder={tr('مثال: مشاركة مميزة واستحقاق المركز الأول', 'e.g. Outstanding entry & well-deserved 1st place')}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('مكافأة نقاط سناب إضافية للفائز', 'Bonus Snap points for winner')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={bonusSnaps}
                  onChange={(e) => setBonusSnaps(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWinnerTarget(null)}
                  className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={declaringWinner}
                  className="min-h-[42px] px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Crown className="w-4 h-4" />
                  <span>{declaringWinner ? tr('جاري الاعتماد...', 'Confirming...') : tr('اعتماد الفائز وإعلان النتيجة', 'Confirm & Announce Winner')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin: Edit Weekly Challenge & Pre-set Reward Modal */}
      {showWeeklyEditModal && isAdmin && weeklyChallenge && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Gift className="w-5 h-5 text-amber-500" />
                <span>{tr('تحديد مكافأة وإعدادات التحدي الأسبوعي', 'Weekly Challenge Settings & Reward')}</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowWeeklyEditModal(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWeeklyEdit} className="p-6 space-y-4">
              {weeklyEditError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {weeklyEditError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    {tr('اسم التحدي', 'Challenge Title')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={weeklyTitleInput}
                    onChange={(e) => setWeeklyTitleInput(e.target.value)}
                    placeholder={tr('التحدي الأسبوعي', 'Weekly Challenge')}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    {tr('تسمية الأسبوع', 'Week Label')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={weeklyWeekLabelInput}
                    onChange={(e) => setWeeklyWeekLabelInput(e.target.value)}
                    placeholder={tr('مثال: الأسبوع الأول', 'e.g. Week 1')}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('وصف التحدي الأسبوعي', 'Weekly Challenge Description')}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={weeklyDescInput}
                  onChange={(e) => setWeeklyDescInput(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    {tr('المكافأة المحددة مسبقاً للفائز', 'Pre-set Winner Reward')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={weeklyRewardLabelInput}
                    onChange={(e) => setWeeklyRewardLabelInput(e.target.value)}
                    placeholder={tr('مثال: وسام أفضل متفاعل + 50 نقطة سناب', 'e.g. Top Contributor Badge + 50 Snaps')}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    {tr('نقاط سناب للمكافأة', 'Reward Snaps')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={weeklyRewardSnapsInput}
                    onChange={(e) => setWeeklyRewardSnapsInput(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWeeklyEditModal(false)}
                  className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingWeeklyEdit}
                  className="min-h-[42px] px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingWeeklyEdit ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ التحدي والمكافأة', 'Save Settings & Reward')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin: Pick Weekly Challenge Winner (Once Per Week) */}
      {showWeeklyWinnerModal && isAdmin && weeklyChallenge && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500 fill-amber-500" />
                <span>{tr('اختيار بطل التحدي الأسبوعي', 'Select Weekly Challenge Champion')}</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowWeeklyWinnerModal(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmWeeklyWinner} className="p-6 space-y-4">
              {weeklyWinnerError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {weeklyWinnerError}
                </div>
              )}

              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs space-y-1">
                <p className="font-bold text-amber-800 dark:text-amber-300">
                  {tr('المكافأة التي سيحصل عليها الفائز:', 'Reward the winner will receive:')}
                </p>
                <p className="font-extrabold text-slate-900 dark:text-white">
                  {weeklyChallenge.rewardLabel}
                  {weeklyChallenge.rewardSnaps > 0
                    ? ` (+${weeklyChallenge.rewardSnaps} ${tr('نقطة سناب', 'Snaps')})`
                    : ''}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('اختر العضو الفائز لهذا الأسبوع', 'Choose this week’s winner')}
                </label>
                <select
                  value={weeklySelectedUserId}
                  onChange={(e) => setWeeklySelectedUserId(e.target.value)}
                  required
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                >
                  {weeklyChallenge.leaderboard.map((c, idx) => {
                    const u = users.find((x) => x.id === c.userId);
                    if (!u) return null;
                    return (
                      <option key={u.id} value={u.id}>
                        #{idx + 1} · {u.fullName} (@{u.username}) — {c.score} {tr('نقطة تفاعل', 'engagement pts')}
                      </option>
                    );
                  })}
                  {users
                    .filter(
                      (u) =>
                        !u.isSuspended &&
                        u.role !== 'admin' &&
                        !weeklyChallenge.leaderboard.some((c) => c.userId === u.id)
                    )
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} (@{u.username})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('كلمة تهنئة تُعرض بجانب اسم الفائز (اختياري)', 'Congratulation note beside winner (optional)')}
                </label>
                <input
                  type="text"
                  maxLength={250}
                  value={weeklyWinnerNote}
                  onChange={(e) => setWeeklyWinnerNote(e.target.value)}
                  placeholder={tr('مثال: الأكثر تفاعلاً وتميزاً طوال الأسبوع!', 'e.g. Most active and inspiring all week!')}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWeeklyWinnerModal(false)}
                  className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={crowningWeeklyWinner || !weeklySelectedUserId}
                  className="min-h-[42px] px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Crown className="w-4 h-4" />
                  <span>{crowningWeeklyWinner ? tr('جاري التتويج...', 'Crowning...') : tr('اعتماد الفائز ومنح المكافأة', 'Confirm & Grant Reward')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin: Start New Week in Weekly Challenge */}
      {showNewWeekModal && isAdmin && weeklyChallenge && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-500" />
                <span>{tr('بدء أسبوع جديد في التحدي الأسبوعي', 'Start a New Weekly Challenge Week')}</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowNewWeekModal(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleStartNewWeek} className="p-6 space-y-4">
              {newWeekError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {newWeekError}
                </div>
              )}

              <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                {tr(
                  'سيبقى الفائز السابق محفوظاً في سجل الأبطال، ويبدأ احتساب نقاط التفاعل للأسبوع الجديد من هذه اللحظة.',
                  'The previous winner stays saved in the Champions history, and engagement points for the new week start counting right now.'
                )}
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('اسم أو رقم الأسبوع الجديد', 'New Week Name or Number')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={nextWeekLabelInput}
                  onChange={(e) => setNextWeekLabelInput(e.target.value)}
                  placeholder={tr('مثال: الأسبوع الثاني', 'e.g. Week 2')}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('المكافأة المحددة مسبقاً للأسبوع الجديد', 'Pre-set Reward for New Week')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={nextWeekRewardLabelInput}
                  onChange={(e) => setNextWeekRewardLabelInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('نقاط سناب للمكافأة', 'Reward Snaps')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={nextWeekRewardSnapsInput}
                  onChange={(e) => setNextWeekRewardSnapsInput(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm tabular-nums"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewWeekModal(false)}
                  className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={startingNewWeek}
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{startingNewWeek ? tr('جاري البدء...', 'Starting...') : tr('إطلاق الأسبوع الجديد', 'Start New Week')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImageLightboxModal
        src={zoomImage?.src || null}
        caption={zoomImage?.caption}
        onClose={() => setZoomImage(null)}
      />
    </div>
  );
};
