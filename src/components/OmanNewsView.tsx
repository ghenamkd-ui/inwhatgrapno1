import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Clock,
  ExternalLink,
  Landmark,
  Loader2,
  Newspaper,
  Pin,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type {
  OmanNewsAutoStatus,
  OmanNewsBulletin,
  OmanNewsCategory,
  OmanNewsLiveResponse,
  OmanNewsSyncResponse,
  PostItem,
  User,
} from '../types';
import { apiRequest, isAdminOrAssistant } from '../utils/api';

interface OmanNewsViewProps {
  me: User;
  bulletins: OmanNewsBulletin[];
  onBulletinCreated: (bulletin: OmanNewsBulletin) => void;
  onBulletinDeleted: (bulletinId: string) => void;
  onSharedNewsPost: (post: PostItem) => void;
  onNotify?: (msg: string) => void;
}

const CATEGORY_META: Array<{
  key: OmanNewsCategory;
  labelAr: string;
  labelEn: string;
  badgeColor: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'all',
    labelAr: 'كل الأخبار',
    labelEn: 'All News',
    badgeColor: 'bg-emerald-600 text-white',
    icon: <Newspaper className="w-4 h-4" />,
  },
  {
    key: 'holidays',
    labelAr: 'الإجازات الرسمية',
    labelEn: 'Official Holidays',
    badgeColor: 'bg-rose-600 text-white',
    icon: <CalendarDays className="w-4 h-4" />,
  },
  {
    key: 'economy',
    labelAr: 'الاقتصادية',
    labelEn: 'Economy',
    badgeColor: 'bg-amber-600 text-white',
    icon: <TrendingUp className="w-4 h-4" />,
  },
  {
    key: 'social',
    labelAr: 'الاجتماعية',
    labelEn: 'Social',
    badgeColor: 'bg-sky-600 text-white',
    icon: <Users className="w-4 h-4" />,
  },
  {
    key: 'cultural',
    labelAr: 'الثقافية',
    labelEn: 'Culture',
    badgeColor: 'bg-indigo-600 text-white',
    icon: <BookOpen className="w-4 h-4" />,
  },
  {
    key: 'political',
    labelAr: 'السياسية',
    labelEn: 'Politics',
    badgeColor: 'bg-zinc-700 text-white',
    icon: <Landmark className="w-4 h-4" />,
  },
  {
    key: 'sports',
    labelAr: 'الرياضية',
    labelEn: 'Sports',
    badgeColor: 'bg-teal-600 text-white',
    icon: <Trophy className="w-4 h-4" />,
  },
];

const QUICK_TOPICS_AR = [
  'الإجازات الرسمية القادمة في سلطنة عمان',
  'حالة الطقس في محافظات السلطنة',
  'أخبار اقتصاد عمان ورؤية 2040',
  'أخبار المنتخب العماني والرياضة',
];

const QUICK_TOPICS_EN = [
  'Upcoming official holidays in Oman',
  'Weather forecast across Oman governorates',
  'Oman economy news and Vision 2040',
  'Oman national team and sports news',
];

function getCategoryLabel(cat: Exclude<OmanNewsCategory, 'all'>, lang: 'ar' | 'en'): string {
  const found = CATEGORY_META.find((c) => c.key === cat);
  if (!found) return lang === 'en' ? 'Oman News' : 'أخبار عُمان';
  return lang === 'en' ? found.labelEn : found.labelAr;
}

function getCategoryChipClass(cat: Exclude<OmanNewsCategory, 'all'>): string {
  switch (cat) {
    case 'holidays':
      return 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900';
    case 'economy':
      return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900';
    case 'social':
      return 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-900';
    case 'cultural':
      return 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900';
    case 'political':
      return 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700';
    case 'sports':
      return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900';
  }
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

export const OmanNewsView: React.FC<OmanNewsViewProps> = ({
  me,
  bulletins,
  onBulletinCreated,
  onBulletinDeleted,
  onSharedNewsPost,
  onNotify,
}) => {
  const { tr, language } = useLanguage();
  const locale = language === 'en' ? 'en-US' : 'ar-OM';
  const quickTopics = language === 'en' ? QUICK_TOPICS_EN : QUICK_TOPICS_AR;

  const [selectedCategory, setSelectedCategory] = useState<OmanNewsCategory>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');

  const [cacheByKey, setCacheByKey] = useState<Record<string, OmanNewsLiveResponse>>({});
  const cacheRef = useRef<Record<string, OmanNewsLiveResponse>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const inFlightKeyRef = useRef<string | null>(null);

  const [autoStatus, setAutoStatus] = useState<OmanNewsAutoStatus | null>(null);
  const [syncingAccount, setSyncingAccount] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Admin official bulletin modal state
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [bTitle, setBTitle] = useState('');
  const [bSummary, setBSummary] = useState('');
  const [bCategory, setBCategory] = useState<Exclude<OmanNewsCategory, 'all'>>('holidays');
  const [bSourceName, setBSourceName] = useState(
    language === 'en' ? 'Oman News Agency' : 'وكالة الأنباء العُمانية'
  );
  const [bSourceUrl, setBSourceUrl] = useState('');
  const [submittingBulletin, setSubmittingBulletin] = useState(false);
  const [bulletinError, setBulletinError] = useState<string | null>(null);

  const currentKey = `${selectedCategory}::${activeQuery}`;
  const liveFeed = cacheByKey[currentKey] || null;

  const fetchLiveNews = useCallback(
    async (opts?: { category?: OmanNewsCategory; query?: string; forceRefresh?: boolean }) => {
      const cat = opts?.category ?? selectedCategory;
      const q = (opts?.query ?? activeQuery).trim();
      const key = `${cat}::${q}`;

      if (!opts?.forceRefresh && cacheRef.current[key]) {
        setError(null);
        return;
      }
      if (inFlightKeyRef.current === key) {
        return;
      }

      inFlightKeyRef.current = key;
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<OmanNewsLiveResponse>('/api/oman-news/live', {
          method: 'POST',
          body: JSON.stringify({
            category: cat,
            query: q || undefined,
            forceRefresh: Boolean(opts?.forceRefresh),
          }),
        });
        cacheRef.current = { ...cacheRef.current, [key]: res };
        setCacheByKey(cacheRef.current);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : tr(
                'تعذر تحميل أخبار سلطنة عُمان حالياً، يرجى المحاولة مجدداً.',
                'Unable to load Oman news right now, please try again.'
              )
        );
      } finally {
        if (inFlightKeyRef.current === key) {
          inFlightKeyRef.current = null;
        }
        setLoading(false);
      }
    },
    [activeQuery, selectedCategory, tr]
  );

  useEffect(() => {
    fetchLiveNews({ category: selectedCategory, query: activeQuery });
  }, [selectedCategory, activeQuery, fetchLiveNews]);

  useEffect(() => {
    apiRequest<OmanNewsAutoStatus>('/api/oman-news/auto-status')
      .then(setAutoStatus)
      .catch(() => {});
  }, [bulletins.length]);

  const handleSyncOmanAccount = async () => {
    if (syncingAccount) return;
    setSyncingAccount(true);
    setSyncMessage(null);
    try {
      const res = await apiRequest<OmanNewsSyncResponse>('/api/oman-news/sync', {
        method: 'POST',
      });
      setAutoStatus(res.status);
      if (Array.isArray(res.newBulletins)) {
        for (const b of res.newBulletins) {
          onBulletinCreated(b);
        }
      }
      setSyncMessage(res.message);
      onNotify?.(res.message);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('تعذر مزامنة أخبار عُمان حالياً.', 'Unable to sync Oman news right now.');
      setSyncMessage(msg);
      onNotify?.(msg);
    } finally {
      setSyncingAccount(false);
    }
  };

  const handleSelectCategory = (cat: OmanNewsCategory) => {
    setSelectedCategory(cat);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchInput.trim();
    if (cleaned === activeQuery) {
      fetchLiveNews({ category: selectedCategory, query: cleaned, forceRefresh: true });
    } else {
      setActiveQuery(cleaned);
    }
  };

  const handleShareNewsCard = async (item: {
    id: string;
    title: string;
    summary: string;
    category: Exclude<OmanNewsCategory, 'all'>;
    sourceName: string;
  }) => {
    if (sharingId) return;
    setSharingId(item.id);
    try {
      const catLabel = getCategoryLabel(item.category, language);
      const caption = tr(
        `أخبار سلطنة عُمان · ${catLabel}\n${item.title}\n\n${item.summary}\nالمصدر: ${item.sourceName}`,
        `Oman News · ${catLabel}\n${item.title}\n\n${item.summary}\nSource: ${item.sourceName}`
      );
      const res = await apiRequest<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'post',
          mediaUrl: '',
          mediaType: 'text-card',
          caption,
          location: tr('سلطنة عُمان', 'Sultanate of Oman'),
          bgTheme: item.category === 'holidays' ? 'rose-indigo' : 'emerald-coral',
        }),
      });
      onSharedNewsPost(res.post);
    } catch {
      onNotify?.(tr('تعذر مشاركة الخبر في الرئيسية حالياً.', 'Could not share news to Home right now.'));
    } finally {
      setSharingId(null);
    }
  };

  const handleCreateBulletin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingBulletin) return;
    setBulletinError(null);
    setSubmittingBulletin(true);
    try {
      const res = await apiRequest<{ bulletin: OmanNewsBulletin }>('/api/oman-news/bulletins', {
        method: 'POST',
        body: JSON.stringify({
          title: bTitle,
          summary: bSummary,
          category: bCategory,
          sourceName: bSourceName,
          sourceUrl: bSourceUrl,
        }),
      });
      onBulletinCreated(res.bulletin);
      setBTitle('');
      setBSummary('');
      setBSourceUrl('');
      setShowAdminModal(false);
      onNotify?.(tr('تم تثبيت الخبر العُماني للجميع', 'Oman bulletin pinned for everyone'));
    } catch (err) {
      setBulletinError(err instanceof Error ? err.message : tr('تعذر نشر الخبر.', 'Could not publish bulletin.'));
    } finally {
      setSubmittingBulletin(false);
    }
  };

  const handleDeleteBulletin = async (bulletinId: string) => {
    try {
      await apiRequest(`/api/oman-news/bulletins/${bulletinId}`, { method: 'DELETE' });
      onBulletinDeleted(bulletinId);
      onNotify?.(tr('تم حذف الخبر المثبت', 'Pinned bulletin deleted'));
    } catch {
      onNotify?.(tr('تعذر حذف الخبر.', 'Could not delete bulletin.'));
    }
  };

  const filteredBulletins = bulletins.filter((b) => {
    const matchCat = selectedCategory === 'all' || b.category === selectedCategory;
    const q = activeQuery.toLowerCase();
    const matchQ =
      !q ||
      b.title.toLowerCase().includes(q) ||
      b.summary.toLowerCase().includes(q) ||
      b.sourceName.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-5">
      {/* Header Banner */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-l from-rose-600 via-slate-200 to-emerald-600 dark:via-zinc-700" />
        <div className="p-4 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-600 to-emerald-700 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Newspaper className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold">
                  {tr('بوابة أخبار سلطنة عُمان', 'Sultanate of Oman News Portal')}
                </h1>
                <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {tr('اليوم:', 'Today:')} {formatTodayDateOnly(language)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                {tr(
                  'متابعة شاملة ومباشرة للإجازات الرسمية، الاقتصاد، المجتمع، الثقافة، السياسة، والرياضة في السلطنة مع توقيت النشر والتنزيل الكامل لكل خبر',
                  'Live coverage of Oman official holidays, economy, society, culture, politics, and sports with full publish and fetch timestamps'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => fetchLiveNews({ category: selectedCategory, query: activeQuery, forceRefresh: true })}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
              <span>{loading ? tr('جاري التحديث...', 'Refreshing...') : tr('تحديث الأخبار', 'Refresh News')}</span>
            </button>

            {isAdminOrAssistant(me) && (
              <button
                type="button"
                onClick={() => {
                  setBulletinError(null);
                  setShowAdminModal(true);
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{tr('نشر تعميم رسمي', 'Post Official Bulletin')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-4 sm:px-6 pb-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {CATEGORY_META.map((cat) => {
            const isActive = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleSelectCategory(cat.key)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  isActive
                    ? cat.badgeColor
                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-700'
                }`}
              >
                {cat.icon}
                <span>{language === 'en' ? cat.labelEn : cat.labelAr}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Oman News Tab-Only Auto-Monitoring Status */}
      <section className="bg-white dark:bg-zinc-900 border border-emerald-200/90 dark:border-emerald-900/50 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-bold">
                <span>{tr('الرصد التلقائي في', 'Auto-monitoring in')}</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <span>{tr('قسم أخبار عُمان', 'Oman News section')}</span>
                  <BadgeCheck className="w-4 h-4 text-emerald-500" />
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400" dir="ltr">
                  @news.omm
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                {tr(
                  'أولوية قصوى لأخبار الإجازات الرسمية في سلطنة عُمان ورصد مستجدات «نيوز عُمان» (@news.omm) والأخبار العاجلة كل',
                  'Top priority for Oman official holidays and @news.omm updates every'
                )}{' '}
                <span className="font-semibold tabular-nums">{autoStatus?.intervalMinutes ?? 10}</span>{' '}
                {tr(
                  'دقائق، وتُعرض هنا في قسم الأخبار فقط.',
                  'minutes — displayed inside this News section only.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                <span>
                  {tr('آخر فحص:', 'Last check:')}{' '}
                  {autoStatus?.lastSuccessAt
                    ? new Date(autoStatus.lastSuccessAt).toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : tr('قيد التهيئة', 'Initializing')}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {tr('أخبار مرصودة في القسم:', 'Tracked items in section:')}{' '}
                  {autoStatus?.totalAutoPublished ?? 0}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={syncingAccount}
              onClick={handleSyncOmanAccount}
              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
            >
              {syncingAccount ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {syncingAccount
                  ? tr('جاري المزامنة...', 'Syncing...')
                  : tr('مزامنة الأخبار الآن', 'Sync News Now')}
              </span>
            </button>
          </div>
        </div>

        {syncMessage && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200">
            {syncMessage}
          </div>
        )}

        <p className="text-[11px] text-slate-500 dark:text-zinc-400 border-t border-slate-100 dark:border-zinc-800 pt-2.5 leading-relaxed">
          {tr(
            'ملاحظة تقنية: يتم رصد أخبار الإجازات الرسمية والمستجدات العُمانية المفهرسة لـ @news.omm تلقائياً من مصادر الويب والأخبار وحفظها داخل قسم أخبار عُمان فقط؛ بينما يتطلب السحب اللحظي المباشر فور النشر على إنستغرام ربط واجهة Meta Graph الرسمية من حساب مالك القناة.',
            'Technical note: Official holidays and Oman news indexed for @news.omm are monitored automatically from public web/news sources inside Oman News only; instant Instagram push requires connecting the official Meta Graph API by the channel owner.'
          )}
        </p>
      </section>

      {/* Search Bar & Quick Omani Topics */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3.5 sm:p-4 space-y-2.5">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="relative flex-1 min-w-[210px]">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tr(
                'ابحث عن خبر أو إجازة أو موضوع في سلطنة عُمان...',
                'Search Oman news, holidays, or topics...'
              )}
              className="w-full h-10 ps-10 pe-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {tr('بحث مباشر', 'Live Search')}
          </button>
          {activeQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setActiveQuery('');
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-600 dark:text-zinc-300 whitespace-nowrap shrink-0"
            >
              {tr('إلغاء البحث', 'Clear')}
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {quickTopics.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => {
                setSearchInput(topic);
                if (activeQuery === topic) {
                  fetchLiveNews({ category: selectedCategory, query: topic, forceRefresh: true });
                } else {
                  setActiveQuery(topic);
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 border border-slate-200 dark:border-zinc-700 text-[11px] font-medium text-slate-700 dark:text-zinc-300"
            >
              {topic}
            </button>
          ))}
        </div>
      </section>

      {/* Pinned Admin / Official Bulletins */}
      {filteredBulletins.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-bold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 px-1">
            <Pin className="w-3.5 h-3.5 text-rose-600" />
            <span>{tr('تعميمات وأخبار عُمانية مثبتة', 'Pinned Official Bulletins')}</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredBulletins.map((b) => (
              <article
                key={b.id}
                className="bg-white dark:bg-zinc-900 border border-rose-200/80 dark:border-rose-900/50 rounded-2xl p-4 space-y-2.5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${getCategoryChipClass(
                      b.category
                    )}`}
                  >
                    {getCategoryLabel(b.category, language)}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={sharingId === b.id}
                      onClick={() =>
                        handleShareNewsCard({
                          id: b.id,
                          title: b.title,
                          summary: b.summary,
                          category: b.category,
                          sourceName: b.sourceName,
                        })
                      }
                      className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-zinc-800"
                      title={tr('مشاركة في الرئيسية', 'Share to Home')}
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    {isAdminOrAssistant(me) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteBulletin(b.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title={tr('حذف الخبر المثبت', 'Delete pinned bulletin')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <h3 className="text-sm font-bold leading-snug">{b.title}</h3>
                <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                  {b.summary}
                </p>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 space-y-1 text-[11px] text-slate-600 dark:text-zinc-300 tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span className="font-semibold">{tr('وقت نزول الخبر:', 'Published:')}</span>
                    <span>
                      {b.publishedDateText || formatFullDateTime(b.publishedAt || b.createdAt, language)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-semibold">{tr('وقت التنزيل بالتطبيق:', 'Fetched at:')}</span>
                    <span>{formatFullDateTime(b.fetchedAt || b.createdAt, language)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-zinc-400 pt-0.5">
                    <span>{tr('تاريخ اليوم:', 'Today:')} {formatTodayDateOnly(language)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{tr('التصنيف:', 'Category:')} {getCategoryLabel(b.category, language)}</span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span>{tr('المصدر:', 'Source:')} {b.sourceName}</span>
                  {b.sourceUrl && (
                    <a
                      href={b.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 hover:underline"
                    >
                      <span>{tr('الرابط', 'Link')}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Live Oman News Feed */}
      {loading && !liveFeed && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />
          <p className="text-sm font-bold">
            {tr(
              'جاري جلب أحدث أخبار سلطنة عُمان من المصادر الموثوقة...',
              'Fetching latest Oman news from verified sources...'
            )}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tr(
              'يتم البحث لحظياً في المستجدات الرسمية والإجازات والاقتصاد والرياضة',
              'Searching live updates across official holidays, economy, and sports'
            )}
          </p>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-rose-700 dark:text-rose-300 font-medium">{error}</p>
          <button
            type="button"
            onClick={() => fetchLiveNews({ category: selectedCategory, query: activeQuery, forceRefresh: true })}
            className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0"
          >
            {tr('إعادة المحاولة', 'Retry')}
          </button>
        </div>
      )}

      {liveFeed && (
        <div className="space-y-4">
          {/* Executive Briefing */}
          <section className="bg-gradient-to-l from-emerald-600/10 via-transparent to-rose-500/5 bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900/50 rounded-2xl p-4 sm:p-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {tr('الموجز العُماني المباشر', 'Live Oman Briefing')}
                {activeQuery ? ` · ${tr('بحث:', 'Search:')} «${activeQuery}»` : ''}
              </h2>
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                {tr('آخر تحديث:', 'Updated:')}{' '}
                {new Date(liveFeed.fetchedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-200 leading-relaxed">
              {liveFeed.briefing}
            </p>
          </section>

          {/* News Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {liveFeed.items.map((item) => (
              <article
                key={item.id}
                className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 hover:border-emerald-400/70 transition"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${getCategoryChipClass(
                        item.category
                      )}`}
                    >
                      {getCategoryLabel(item.category, language)}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                      {item.dateLabel}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-bold leading-snug text-slate-900 dark:text-white">
                    {item.title}
                  </h3>

                  <p className="text-xs sm:text-[13px] text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {item.summary}
                  </p>

                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 space-y-1 text-[11px] text-slate-600 dark:text-zinc-300 tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="font-semibold">{tr('وقت نزول الخبر:', 'Published:')}</span>
                      <span>
                        {item.publishedDateText ||
                          (item.publishedAt
                            ? formatFullDateTime(item.publishedAt, language)
                            : item.dateLabel)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="font-semibold">{tr('وقت التنزيل بالتطبيق:', 'Fetched at:')}</span>
                      <span>{formatFullDateTime(item.fetchedAt || liveFeed.fetchedAt, language)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-zinc-400 pt-0.5">
                      <span>{tr('تاريخ اليوم:', 'Today:')} {formatTodayDateOnly(language)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tr('التصنيف:', 'Category:')} {getCategoryLabel(item.category, language)}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 truncate">
                    {tr('المصدر:', 'Source:')} {item.sourceName}
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.sourceUrl &&
                      (item.sourceUrl.startsWith('https://') ||
                        item.sourceUrl.startsWith('http://')) && (
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 hover:border-emerald-500 text-[11px] font-bold flex items-center gap-1 text-slate-700 dark:text-zinc-200"
                        >
                          <span>{tr('المصدر', 'Source')}</span>
                          <ExternalLink className="w-3 h-3 text-emerald-600" />
                        </a>
                      )}
                    <button
                      type="button"
                      disabled={sharingId === item.id}
                      onClick={() => handleShareNewsCard(item)}
                      className="min-h-[34px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 hover:border-emerald-500 text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{tr('مشاركة', 'Share')}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Grounded Verified Sources */}
          {liveFeed.sources.length > 0 && (
            <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 space-y-2.5">
              <h3 className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                {tr('روابط المصادر الإخبارية المرجعية', 'Reference News Sources')}
              </h3>
              <div className="flex flex-wrap gap-2">
                {liveFeed.sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 hover:border-emerald-500 text-xs font-medium flex items-center gap-1.5 max-w-[260px]"
                  >
                    <span className="truncate">{src.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Admin Official Oman Bulletin Modal */}
      {showAdminModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[86dvh] overflow-hidden">
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {tr('نشر خبر أو تعميم عُماني مثبت', 'Publish Pinned Oman Bulletin')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBulletin} className="flex-1 overflow-y-auto p-4 space-y-3">
              {bulletinError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {bulletinError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  {tr('التصنيف', 'Category')}
                </label>
                <select
                  value={bCategory}
                  onChange={(e) =>
                    setBCategory(e.target.value as Exclude<OmanNewsCategory, 'all'>)
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-semibold"
                >
                  {CATEGORY_META.filter((c) => c.key !== 'all').map((c) => (
                    <option key={c.key} value={c.key}>
                      {language === 'en' ? c.labelEn : c.labelAr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  {tr('عنوان الخبر', 'Headline')}
                </label>
                <input
                  type="text"
                  required
                  value={bTitle}
                  onChange={(e) => setBTitle(e.target.value)}
                  placeholder={tr('مثال: إعلان موعد الإجازة الرسمية...', 'e.g. Official holiday announcement...')}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  {tr('التفاصيل', 'Details')}
                </label>
                <textarea
                  rows={3}
                  required
                  value={bSummary}
                  onChange={(e) => setBSummary(e.target.value)}
                  placeholder={tr('اكتب ملخص الخبر أو القرار الرسمي...', 'Write the news summary or official decision...')}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                    {tr('المصدر', 'Source')}
                  </label>
                  <input
                    type="text"
                    value={bSourceName}
                    onChange={(e) => setBSourceName(e.target.value)}
                    placeholder={tr('وكالة الأنباء العُمانية', 'Oman News Agency')}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
                    {tr('رابط المصدر (اختياري)', 'Source URL (optional)')}
                  </label>
                  <input
                    type="url"
                    value={bSourceUrl}
                    onChange={(e) => setBSourceUrl(e.target.value)}
                    placeholder="https://omannews.gov.om"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                    dir="ltr"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowAdminModal(false)}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submittingBulletin}
                  className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submittingBulletin && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{tr('تثبيت الخبر', 'Pin Bulletin')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
