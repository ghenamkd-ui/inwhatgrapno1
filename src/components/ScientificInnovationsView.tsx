import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Atom,
  CalendarClock,
  Clock,
  Cpu,
  Edit3,
  ExternalLink,
  Heart,
  ImagePlus,
  Leaf,
  Lightbulb,
  Loader2,
  Microscope,
  Plus,
  Radio,
  RefreshCw,
  Rocket,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type {
  InnovationField,
  InnovationsAutoStatus,
  InnovationsSyncResponse,
  PostItem,
  ScientificInnovation,
  User,
} from '../types';
import { apiRequest, isAdminOrAssistant, uploadMediaFile } from '../utils/api';

interface ScientificInnovationsViewProps {
  me: User;
  innovations: ScientificInnovation[];
  onInnovationCreated: (innovation: ScientificInnovation) => void;
  onInnovationUpdated: (innovation: ScientificInnovation) => void;
  onInnovationDeleted: (innovationId: string) => void;
  onSharedInnovationPost: (post: PostItem) => void;
  onNotify?: (msg: string) => void;
}

const FIELD_META: Array<{
  key: InnovationField;
  labelAr: string;
  labelEn: string;
  chipClass: string;
  activeClass: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'all',
    labelAr: 'كل المجالات',
    labelEn: 'All Fields',
    chipClass: 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900',
    activeClass: 'bg-indigo-600 text-white',
    icon: <Atom className="w-4 h-4" />,
  },
  {
    key: 'ai_tech',
    labelAr: 'الذكاء الاصطناعي والتقنية',
    labelEn: 'AI & Technology',
    chipClass: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-900',
    activeClass: 'bg-sky-600 text-white',
    icon: <Cpu className="w-4 h-4" />,
  },
  {
    key: 'energy',
    labelAr: 'الطاقة النظيفة',
    labelEn: 'Clean Energy',
    chipClass: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900',
    activeClass: 'bg-amber-600 text-white',
    icon: <Zap className="w-4 h-4" />,
  },
  {
    key: 'medicine',
    labelAr: 'الطب والعلوم الحيوية',
    labelEn: 'Medicine & Biotech',
    chipClass: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900',
    activeClass: 'bg-rose-600 text-white',
    icon: <Microscope className="w-4 h-4" />,
  },
  {
    key: 'space',
    labelAr: 'الفضاء والفلك',
    labelEn: 'Space & Astronomy',
    chipClass: 'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-900',
    activeClass: 'bg-violet-600 text-white',
    icon: <Rocket className="w-4 h-4" />,
  },
  {
    key: 'environment',
    labelAr: 'البيئة والمناخ',
    labelEn: 'Environment & Climate',
    chipClass: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900',
    activeClass: 'bg-emerald-600 text-white',
    icon: <Leaf className="w-4 h-4" />,
  },
  {
    key: 'engineering',
    labelAr: 'الهندسة والمواد',
    labelEn: 'Engineering & Materials',
    chipClass: 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-900',
    activeClass: 'bg-teal-600 text-white',
    icon: <Wrench className="w-4 h-4" />,
  },
  {
    key: 'other',
    labelAr: 'ابتكارات عامة',
    labelEn: 'General Innovations',
    chipClass: 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700',
    activeClass: 'bg-zinc-700 text-white',
    icon: <Lightbulb className="w-4 h-4" />,
  },
];

function getFieldMeta(field: Exclude<InnovationField, 'all'>) {
  return FIELD_META.find((f) => f.key === field) || FIELD_META[FIELD_META.length - 1];
}

function formatFullDateTime(ts: number, lang: 'ar' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-OM', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function formatTodayDateOnly(lang: 'ar' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-OM', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toLocaleDateString();
  }
}

export const ScientificInnovationsView: React.FC<ScientificInnovationsViewProps> = ({
  me,
  innovations,
  onInnovationCreated,
  onInnovationUpdated,
  onInnovationDeleted,
  onSharedInnovationPost,
  onNotify,
}) => {
  const { tr, language } = useLanguage();
  const isAdmin = isAdminOrAssistant(me);
  const [selectedField, setSelectedField] = useState<InnovationField>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'ai' | 'user' | 'admin'>('all');
  const [searchText, setSearchText] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const [autoStatus, setAutoStatus] = useState<InnovationsAutoStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const autoBootTriggeredRef = useRef(false);

  const [sharingId, setSharingId] = useState<string | null>(null);
  const [likingId, setLikingId] = useState<string | null>(null);

  // Create / Edit Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<ScientificInnovation | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formField, setFormField] = useState<Exclude<InnovationField, 'all'>>('ai_tech');
  const [formSummary, setFormSummary] = useState('');
  const [formDetails, setFormDetails] = useState('');
  const [formSourceName, setFormSourceName] = useState('');
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const st = await apiRequest<InnovationsAutoStatus>('/api/innovations/auto-status');
      setAutoStatus(st);
    } catch {
      // ignore transient status errors
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus, innovations.length]);

  const handleSyncNow = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await apiRequest<InnovationsSyncResponse>('/api/innovations/sync', {
        method: 'POST',
      });
      setAutoStatus(res.status);
      if (Array.isArray(res.newInnovations)) {
        for (const item of res.newInnovations) {
          onInnovationCreated(item);
        }
      }
      setSyncMessage(res.message);
      onNotify?.(res.message);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('تعذر تحديث الابتكارات العلمية حالياً.', 'Unable to refresh scientific innovations right now.');
      setSyncMessage(msg);
      onNotify?.(msg);
    } finally {
      setSyncing(false);
    }
  }, [syncing, onInnovationCreated, onNotify, tr]);

  // If empty on first visit, automatically trigger sync so innovations populate immediately
  useEffect(() => {
    if (autoBootTriggeredRef.current) return;
    if (innovations.length === 0) {
      autoBootTriggeredRef.current = true;
      handleSyncNow();
    }
  }, [innovations.length, handleSyncNow]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormTitle('');
    setFormField('ai_tech');
    setFormSummary('');
    setFormDetails('');
    setFormSourceName('');
    setFormSourceUrl('');
    setFormImageUrl('');
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (item: ScientificInnovation) => {
    setEditingItem(item);
    setFormTitle(item.title);
    setFormField(item.field);
    setFormSummary(item.summary);
    setFormDetails(item.details);
    setFormSourceName(item.sourceName || '');
    setFormSourceUrl(item.sourceUrl || '');
    setFormImageUrl(item.imageUrl || '');
    setFormError(null);
    setShowModal(true);
  };

  const handleAdminImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) return;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError(
        tr('يرجى اختيار ملف صورة صالح (PNG / JPG / WebP).', 'Please choose a valid image file (PNG / JPG / WebP).')
      );
      return;
    }
    setUploadingImg(true);
    setFormError(null);
    try {
      const uploaded = await uploadMediaFile(file);
      setFormImageUrl(uploaded.url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : tr('تعذر رفع الصورة.', 'Failed to upload image.'));
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || uploadingImg) return;
    setFormError(null);
    setSubmitting(true);

    try {
      if (editingItem) {
        const bodyPayload: Record<string, unknown> = {
          title: formTitle,
          summary: formSummary,
          details: formDetails,
          field: formField,
          sourceName: formSourceName || undefined,
          sourceUrl: formSourceUrl,
        };
        if (isAdmin) {
          bodyPayload.imageUrl = formImageUrl.trim() || null;
        }
        const res = await apiRequest<{ innovation: ScientificInnovation }>(
          `/api/innovations/${editingItem.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify(bodyPayload),
          }
        );
        onInnovationUpdated(res.innovation);
        setShowModal(false);
        onNotify?.(tr('تم تحديث تفاصيل الابتكار العلمي بنجاح', 'Innovation updated successfully'));
      } else {
        const bodyPayload: Record<string, unknown> = {
          title: formTitle,
          summary: formSummary,
          details: formDetails,
          field: formField,
          sourceName: formSourceName || undefined,
          sourceUrl: formSourceUrl || undefined,
        };
        if (isAdmin && formImageUrl.trim()) {
          bodyPayload.imageUrl = formImageUrl.trim();
        }
        const res = await apiRequest<{ innovation: ScientificInnovation }>('/api/innovations', {
          method: 'POST',
          body: JSON.stringify(bodyPayload),
        });
        onInnovationCreated(res.innovation);
        setShowModal(false);
        onNotify?.(
          isAdmin
            ? tr('تم نشر الابتكار العلمي المعتمد بنجاح', 'Official scientific innovation published')
            : tr('تمت إضافة فكرة ابتكارك العلمي في القائمة!', 'Your scientific idea was added!')
        );
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : tr('تعذر حفظ الابتكار العلمي.', 'Could not save innovation.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteInnovation = async (id: string) => {
    try {
      await apiRequest(`/api/innovations/${id}`, { method: 'DELETE' });
      onInnovationDeleted(id);
      onNotify?.(tr('تم حذف الابتكار العلمي', 'Innovation deleted'));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : tr('تعذر حذف الابتكار.', 'Could not delete innovation.')
      );
    }
  };

  const handleToggleLike = async (id: string) => {
    if (likingId) return;
    setLikingId(id);
    try {
      const res = await apiRequest<{ innovation: ScientificInnovation }>(
        `/api/innovations/${id}/like`,
        { method: 'POST' }
      );
      onInnovationUpdated(res.innovation);
    } catch {
      // ignore
    } finally {
      setLikingId(null);
    }
  };

  const handleShareInnovation = async (item: ScientificInnovation) => {
    if (sharingId) return;
    setSharingId(item.id);
    try {
      const fMeta = getFieldMeta(item.field);
      const fieldLabel = language === 'en' ? fMeta.labelEn : fMeta.labelAr;
      const caption = tr(
        `ابتكار علمي · ${fieldLabel}\n${item.title}\n\n${item.summary}\nالمصدر: ${item.sourceName}`,
        `Scientific Innovation · ${fieldLabel}\n${item.title}\n\n${item.summary}\nSource: ${item.sourceName}`
      );
      const res = await apiRequest<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'post',
          mediaUrl: isAdmin && item.imageUrl ? item.imageUrl : '',
          mediaType: isAdmin && item.imageUrl ? 'image' : 'text-card',
          caption,
          location: tr('قسم الابتكارات العلمية', 'Scientific Innovations'),
          bgTheme: 'emerald-coral',
        }),
      });
      onSharedInnovationPost(res.post);
    } catch {
      onNotify?.(tr('تعذر مشاركة الابتكار في الرئيسية حالياً.', 'Could not share innovation to Home right now.'));
    } finally {
      setSharingId(null);
    }
  };

  const q = searchText.trim().toLowerCase();
  const filteredInnovations = innovations.filter((item) => {
    if (selectedField !== 'all' && item.field !== selectedField) return false;
    if (originFilter !== 'all' && item.origin !== originFilter) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      item.details.toLowerCase().includes(q) ||
      item.sourceName.toLowerCase().includes(q) ||
      (item.authorName || '').toLowerCase().includes(q)
    );
  });

  const todayHeaderStr = formatTodayDateOnly(language);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-5">
      {/* Header Banner */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-l from-indigo-600 via-sky-500 to-emerald-500" />
        <div className="p-4 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Atom className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold">
                  {tr('الابتكارات العلمية والأفكار الإبداعية', 'Scientific Innovations & Creative Ideas')}
                </h1>
                <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                  {tr('اليوم:', 'Today:')} {todayHeaderStr}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                {tr(
                  'مرصد متجدد تلقائياً لأحدث الابتكارات العلمية العالمية، ومساحة لطرح أفكارك العلمية وتطويرها باستمرار',
                  'An auto-updated showcase of global scientific breakthroughs and a space to share and refine your own ideas'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncNow}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin text-indigo-600' : ''}`} />
              <span>{syncing ? tr('جاري التحديث...', 'Refreshing...') : tr('تحديث الابتكارات', 'Refresh')}</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>
                {isAdmin
                  ? tr('إضافة ابتكار (مع صورة اختيارية)', 'Add Innovation (optional image)')
                  : tr('ضع فكرة ابتكارك العلمي', 'Submit Scientific Idea')}
              </span>
            </button>
          </div>
        </div>

        {/* Field Filter Tabs */}
        <div className="px-4 sm:px-6 pb-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FIELD_META.map((f) => {
            const isActive = selectedField === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setSelectedField(f.key)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  isActive
                    ? f.activeClass
                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-700'
                }`}
              >
                {f.icon}
                <span>{language === 'en' ? f.labelEn : f.labelAr}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Auto-Refresh Monitoring Bar (same pattern as Oman News) */}
      <section className="bg-white dark:bg-zinc-900 border border-indigo-200/80 dark:border-indigo-900/50 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-600 flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-bold">
                <span>{tr('التحديث التلقائي للابتكارات العلمية', 'Auto-Refresh for Scientific Innovations')}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {tr(`كل ${autoStatus?.intervalMinutes ?? 10} دقائق`, `Every ${autoStatus?.intervalMinutes ?? 10} min`)}
                  </span>
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                {tr(
                  'يتم جلب وتحديث الابتكارات العلمية الجديدة دورياً (بدون صور للابتكارات المجلوبة بالذكاء الاصطناعي). يمكن للأعضاء طرح أفكارهم العلمية وتحديثها في أي وقت، بينما يملك المدير صلاحية إرفاق الصور أو إضافة ابتكارات مصورة.',
                  'New scientific breakthroughs are refreshed periodically (text-only for AI items). Members can publish and update their ideas anytime, while admins can attach illustrations.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                <span>
                  {tr('آخر مزامنة:', 'Last sync:')}{' '}
                  {autoStatus?.lastSuccessAt
                    ? formatFullDateTime(autoStatus.lastSuccessAt, language)
                    : tr('جاري التهيئة', 'Initializing')}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {tr('ابتكارات تلقائية:', 'Auto-synced:')}{' '}
                  {autoStatus?.totalAutoSynced ?? innovations.filter((i) => i.origin === 'ai').length}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {tr('أفكار الأعضاء:', 'Member ideas:')}{' '}
                  {autoStatus?.totalUserIdeas ?? innovations.filter((i) => i.origin === 'user').length}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {tr('ابتكارات الإدارة:', 'Admin items:')}{' '}
                  {autoStatus?.totalAdminItems ?? innovations.filter((i) => i.origin === 'admin').length}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncNow}
              className="min-h-[38px] px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
            >
              {syncing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>{syncing ? tr('جاري التحديث...', 'Updating...') : tr('جلب ابتكارات جديدة الآن', 'Fetch New Innovations')}</span>
            </button>
          </div>
        </div>

        {syncMessage && (
          <div className="px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 text-xs font-medium text-indigo-800 dark:text-indigo-200">
            {syncMessage}
          </div>
        )}
      </section>

      {/* Search & Origin Filter */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={tr('ابحث في الابتكارات العلمية أو أفكار الأعضاء...', 'Search innovations or member ideas...')}
            className="w-full h-10 ps-10 pe-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: tr('الكل', 'All') },
              { key: 'ai', label: tr('محدثة تلقائياً (AI)', 'Auto-synced (AI)') },
              { key: 'user', label: tr('أفكار الأعضاء', 'Member Ideas') },
              { key: 'admin', label: tr('إضافات المدير', 'Admin Picks') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setOriginFilter(tab.key)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-bold transition ${
                originFilter === tab.key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* Loading State on initial empty sync */}
      {syncing && innovations.length === 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
          <p className="text-sm font-bold">
            {tr('جاري جلب أحدث الابتكارات العلمية وتصنيفها...', 'Fetching and classifying latest scientific innovations...')}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tr(
              'يتم تحديث القائمة تلقائياً بمعلومات علمية موثقة وبدون صور للنتائج التلقائية',
              'Updating automatically with verified scientific summaries'
            )}
          </p>
        </div>
      )}

      {/* Innovations Grid */}
      {filteredInnovations.length === 0 && !(syncing && innovations.length === 0) ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
          <Lightbulb className="w-10 h-10 text-indigo-500 mx-auto opacity-80" />
          <p className="text-sm font-bold">
            {tr('لا توجد ابتكارات مطابقة للفلتر الحالي', 'No innovations match the current filter')}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tr(
              'يمكنك تحديث الابتكارات التلقائية أو إضافة فكرة ابتكار علمي جديدة الآن.',
              'Refresh the feed or submit a new scientific innovation idea.'
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredInnovations.map((item) => {
            const fMeta = getFieldMeta(item.field);
            const canEdit = isAdmin || (item.origin === 'user' && item.authorId === me.id);
            const liked = item.likes.includes(me.id);
            const expanded = Boolean(expandedIds[item.id]);
            const showAdminImage = item.origin !== 'ai' && Boolean(item.imageUrl);

            return (
              <article
                key={item.id}
                className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-indigo-400/70 transition"
              >
                <div>
                  {/* Admin-attached image (ONLY displayed on admin/admin-illustrated innovations, never on AI items) */}
                  {showAdminImage && item.imageUrl && (
                    <div className="aspect-[16/9] w-full bg-slate-100 dark:bg-zinc-800 overflow-hidden border-b border-slate-100 dark:border-zinc-800">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold flex items-center gap-1 ${fMeta.chipClass}`}
                        >
                          {fMeta.icon}
                          <span>{language === 'en' ? fMeta.labelEn : fMeta.labelAr}</span>
                        </span>

                        {item.origin === 'ai' && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-[10px] font-semibold flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-indigo-500" />
                            <span>{tr('تحديث تلقائي AI · نصي', 'AI Auto-Update · Text')}</span>
                          </span>
                        )}
                        {item.origin === 'user' && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold flex items-center gap-1">
                            <UserIcon className="w-3 h-3" />
                            <span>
                              {tr('فكرة:', 'By:')} {item.authorName || tr('عضو', 'Member')}
                            </span>
                          </span>
                        )}
                        {item.origin === 'admin' && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[10px] font-semibold flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            <span>{tr('اعتماد المدير', 'Admin Verified')}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-zinc-800"
                            title={isAdmin ? tr('تعديل أو إرفاق صورة', 'Edit or attach image') : tr('تحديث فكرتك', 'Edit your idea')}
                          >
                            {isAdmin ? <ImagePlus className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDeleteInnovation(item.id)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title={tr('حذف الابتكار', 'Delete innovation')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <h3 className="text-sm sm:text-base font-bold leading-snug text-slate-900 dark:text-white">
                      {item.title}
                    </h3>

                    <p className="text-xs sm:text-[13px] text-slate-600 dark:text-zinc-300 leading-relaxed">
                      {item.summary}
                    </p>

                    {item.details && item.details !== item.summary && (
                      <div className="space-y-1.5">
                        {expanded && (
                          <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200/70 dark:border-zinc-700/70 text-xs text-slate-700 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
                            {item.details}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {expanded
                            ? tr('إخفاء التفاصيل العلمية', 'Hide scientific details')
                            : tr('قراءة التفاصيل العلمية الكاملة', 'Read full scientific details')}
                        </button>
                      </div>
                    )}

                    {/* Detailed Release & Download Timestamps */}
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 space-y-1 text-[11px] text-slate-600 dark:text-zinc-300 tabular-nums">
                      <div className="flex items-center gap-1.5">
                        <CalendarClock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className="font-semibold">{tr('نُشر / طُرح:', 'Published:')}</span>
                        <span>{item.publishedDateText || formatFullDateTime(item.publishedAt || item.createdAt, language)}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="font-semibold">{tr('أُضيف/تحدّث بالتطبيق:', 'Updated:')}</span>
                        <span>{formatFullDateTime(item.updatedAt || item.fetchedAt || item.createdAt, language)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 truncate">
                    {item.sourceName}
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={likingId === item.id}
                      onClick={() => handleToggleLike(item.id)}
                      className={`min-h-[34px] px-2.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 transition ${
                        liked
                          ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300'
                          : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:border-rose-400'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                      <span className="tabular-nums">{item.likes.length}</span>
                    </button>

                    {item.sourceUrl &&
                      (item.sourceUrl.startsWith('https://') ||
                        item.sourceUrl.startsWith('http://')) && (
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 hover:border-indigo-500 text-[11px] font-bold flex items-center gap-1 text-slate-700 dark:text-zinc-200"
                        >
                          <span>{tr('المرجع', 'Source')}</span>
                          <ExternalLink className="w-3 h-3 text-indigo-500" />
                        </a>
                      )}

                    <button
                      type="button"
                      disabled={sharingId === item.id}
                      onClick={() => handleShareInnovation(item)}
                      className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 hover:border-emerald-500 text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{tr('مشاركة', 'Share')}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Submit / Edit Innovation Modal (Image input STRICTLY shown to Admin only) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden">
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4 text-indigo-600" />
                <span>
                  {editingItem
                    ? isAdmin
                      ? tr('تعديل الابتكار / إرفاق صورة (المدير)', 'Edit Innovation / Attach Image (Admin)')
                      : tr('تحديث فكرة ابتكارك العلمي', 'Update Your Scientific Idea')
                    : isAdmin
                      ? tr('إضافة ابتكار علمي جديد (المدير)', 'Add New Innovation (Admin)')
                      : tr('طرح فكرة ابتكار علمي جديدة', 'Submit New Scientific Idea')}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  {tr('المجال العلمي', 'Scientific Field')}
                </label>
                <select
                  value={formField}
                  onChange={(e) =>
                    setFormField(e.target.value as Exclude<InnovationField, 'all'>)
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-semibold"
                >
                  {FIELD_META.filter((f) => f.key !== 'all').map((f) => (
                    <option key={f.key} value={f.key}>
                      {language === 'en' ? f.labelEn : f.labelAr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  {tr('عنوان الابتكار أو الفكرة العلمية', 'Innovation or Idea Title')}
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={tr('مثال: جهاز ذكي لتحلية مياه البحر بالطاقة الشمسية...', 'e.g. Smart solar desalination device...')}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  {tr('ملخص الفكرة العلمية', 'Brief Summary')}
                </label>
                <textarea
                  rows={2}
                  required
                  value={formSummary}
                  onChange={(e) => setFormSummary(e.target.value)}
                  placeholder={tr('اشرح باختصار المشكلة التي يعالجها الابتكار والفائدة الأساسية...', 'Briefly explain the problem and core benefit...')}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  {tr('التفاصيل العلمية وطريقة العمل', 'Scientific Details & How It Works')}
                </label>
                <textarea
                  rows={4}
                  value={formDetails}
                  onChange={(e) => setFormDetails(e.target.value)}
                  placeholder={tr(
                    'اكتب الشرح العلمي والتقني الكامل، الخطوات أو المواد المستخدمة، والتطبيقات المستقبلية...',
                    'Write full technical details, materials or steps used, and future applications...'
                  )}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                    {tr('الجهة / المصدر (اختياري)', 'Organization / Source (optional)')}
                  </label>
                  <input
                    type="text"
                    value={formSourceName}
                    onChange={(e) => setFormSourceName(e.target.value)}
                    placeholder={isAdmin ? tr('إدارة التطبيق / معهد أبحاث', 'App Admin / Research Institute') : me.fullName}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                    {tr('رابط مرجعي (اختياري)', 'Reference URL (optional)')}
                  </label>
                  <input
                    type="url"
                    value={formSourceUrl}
                    onChange={(e) => setFormSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Image attachment strictly restricted to Admin only */}
              {isAdmin ? (
                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      <span>{tr('صورة الابتكار (صلاحية المدير فقط · اختيارية)', 'Illustration Image (Admin only · optional)')}</span>
                    </span>
                    {formImageUrl && (
                      <button
                        type="button"
                        onClick={() => setFormImageUrl('')}
                        className="text-[11px] font-bold text-rose-600 hover:underline"
                      >
                        {tr('إزالة الصورة', 'Remove image')}
                      </button>
                    )}
                  </div>

                  {formImageUrl && (
                    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 max-h-44">
                      <img
                        src={formImageUrl}
                        alt={tr('معاينة صورة الابتكار', 'Innovation image preview')}
                        referrerPolicy="no-referrer"
                        className="w-full h-40 object-cover"
                      />
                    </div>
                  )}

                  <label className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center justify-center gap-2 cursor-pointer hover:bg-amber-50 dark:hover:bg-zinc-800">
                    {uploadingImg ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>
                      {uploadingImg
                        ? tr('جاري رفع الصورة...', 'Uploading image...')
                        : tr('رفع صورة للابتكار من جهاز المدير', 'Upload image from device')}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImg}
                      onChange={handleAdminImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-[11px] text-slate-600 dark:text-zinc-300">
                  {tr(
                    'ملاحظة: يمكنك كتابة وتحديث تفاصيل فكرتك العلمية بحرية، بينما إرفاق الصور التوضيحية متاح لمدير التطبيق فقط.',
                    'Note: You can freely write and update your idea details; uploading illustration images is reserved for app admins.'
                  )}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingImg}
                  className="min-h-[40px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {editingItem
                      ? tr('حفظ التعديلات', 'Save Changes')
                      : tr('نشر في الابتكارات', 'Publish Innovation')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
