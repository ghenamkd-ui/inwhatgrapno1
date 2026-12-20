import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Flag,
  Globe,
  RefreshCw,
  Shield,
  Trophy,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type {
  FootballMatch,
  FootballStandingGroup,
  FootballStandingRow,
} from '../types';
import { apiRequest } from '../utils/api';

type MainView = 'scores' | 'standings';

interface LeagueOption {
  slug: string;
  ar: string;
  en: string;
  badge: string;
  group: 'filter' | 'top5' | 'europe' | 'national';
  hasStandings?: boolean;
}

const SCORE_FILTERS: LeagueOption[] = [
  { slug: 'all', ar: 'الكل', en: 'All', badge: '⚽', group: 'filter' },
  { slug: 'top5', ar: 'الدوريات الخمس الكبار', en: 'Top 5 Leagues', badge: '🏆', group: 'filter' },
  { slug: 'eng.1', ar: 'الإنجليزي', en: 'Premier League', badge: '🏴', group: 'top5' },
  { slug: 'esp.1', ar: 'الإسباني', en: 'La Liga', badge: '🇪🇸', group: 'top5' },
  { slug: 'ita.1', ar: 'الإيطالي', en: 'Serie A', badge: '🇮🇹', group: 'top5' },
  { slug: 'ger.1', ar: 'الألماني', en: 'Bundesliga', badge: '🇩🇪', group: 'top5' },
  { slug: 'fra.1', ar: 'الفرنسي', en: 'Ligue 1', badge: '🇫🇷', group: 'top5' },
  { slug: 'uefa.champions', ar: 'أبطال أوروبا', en: 'Champions League', badge: '⭐', group: 'europe' },
  { slug: 'national', ar: 'المنتخبات', en: 'National Teams', badge: '🌍', group: 'national' },
];

const STANDING_LEAGUES: LeagueOption[] = [
  { slug: 'eng.1', ar: 'الدوري الإنجليزي', en: 'Premier League', badge: '🏴', group: 'top5', hasStandings: true },
  { slug: 'esp.1', ar: 'الدوري الإسباني', en: 'La Liga', badge: '🇪🇸', group: 'top5', hasStandings: true },
  { slug: 'ita.1', ar: 'الدوري الإيطالي', en: 'Serie A', badge: '🇮🇹', group: 'top5', hasStandings: true },
  { slug: 'ger.1', ar: 'الدوري الألماني', en: 'Bundesliga', badge: '🇩🇪', group: 'top5', hasStandings: true },
  { slug: 'fra.1', ar: 'الدوري الفرنسي', en: 'Ligue 1', badge: '🇫🇷', group: 'top5', hasStandings: true },
  { slug: 'uefa.champions', ar: 'دوري أبطال أوروبا', en: 'Champions League', badge: '⭐', group: 'europe', hasStandings: true },
  { slug: 'fifa.world', ar: 'كأس العالم', en: 'World Cup', badge: '🏆', group: 'national', hasStandings: true },
  { slug: 'uefa.nations', ar: 'دوري الأمم الأوروبية', en: 'UEFA Nations', badge: '🇪🇺', group: 'national', hasStandings: true },
  { slug: 'afc.cup', ar: 'كأس آسيا', en: 'AFC Asian Cup', badge: '🌏', group: 'national', hasStandings: true },
  { slug: 'caf.nations', ar: 'كأس أمم أفريقيا', en: 'AFCON', badge: '🌍', group: 'national', hasStandings: true },
  { slug: 'conmebol.america', ar: 'كوبا أمريكا', en: 'Copa America', badge: '🌎', group: 'national', hasStandings: true },
];

// Lightweight localization dictionary for popular Top-5 clubs and national teams in Arabic mode
const TEAM_AR_MAP: Record<string, string> = {
  // Premier League
  Arsenal: 'آرسنال',
  'Aston Villa': 'أستون فيلا',
  Bournemouth: 'بورنموث',
  'AFC Bournemouth': 'بورنموث',
  Brentford: 'برينتفورد',
  'Brighton & Hove Albion': 'برايتون',
  Brighton: 'برايتون',
  Burnley: 'بيرنلي',
  Chelsea: 'تشيلسي',
  'Crystal Palace': 'كريستال بالاس',
  Everton: 'إيفرتون',
  Fulham: 'فولهام',
  Ipswich: 'إبسويتش',
  'Ipswich Town': 'إبسويتش تاون',
  Leeds: 'ليدز يونايتد',
  'Leeds United': 'ليدز يونايتد',
  Leicester: 'ليستر سيتي',
  'Leicester City': 'ليستر سيتي',
  Liverpool: 'ليفربول',
  'Manchester City': 'مانشستر سيتي',
  'Man City': 'مانشستر سيتي',
  'Manchester United': 'مانشستر يونايتد',
  'Man United': 'مانشستر يونايتد',
  'Newcastle United': 'نيوكاسل يونايتد',
  Newcastle: 'نيوكاسل',
  'Nottingham Forest': 'نوتنغهام فورست',
  Southampton: 'ساوثهامبتون',
  Sunderland: 'سندرلاند',
  'Tottenham Hotspur': 'توتنهام',
  Tottenham: 'توتنهام',
  'West Ham United': 'وست هام',
  'West Ham': 'وست هام',
  'Wolverhampton Wanderers': 'وولفرهامبتون',
  Wolves: 'وولفرهامبتون',
  // La Liga
  'Real Madrid': 'ريال مدريد',
  Barcelona: 'برشلونة',
  'Atletico Madrid': 'أتلتيكو مدريد',
  'Atlético Madrid': 'أتلتيكو مدريد',
  Sevilla: 'إشبيلية',
  'Athletic Club': 'أتلتيك بلباو',
  'Athletic Bilbao': 'أتلتيك بلباو',
  'Real Sociedad': 'ريال سوسيداد',
  'Real Betis': 'ريال بيتيس',
  Villarreal: 'فياريال',
  Valencia: 'فالنسيا',
  Girona: 'جيرونا',
  Osasuna: 'أوساسونا',
  'Celta Vigo': 'سيلتا فيغو',
  Getafe: 'خيتافي',
  Mallorca: 'مايوركا',
  'Rayo Vallecano': 'رايو فاليكانو',
  'Las Palmas': 'لاس بالماس',
  Alaves: 'ألافيس',
  Espanyol: 'إسبانيول',
  Leganes: 'ليغانيس',
  // Serie A
  'AC Milan': 'ميلان',
  Milan: 'ميلان',
  'Internazionale': 'إنتر ميلان',
  'Inter Milan': 'إنتر ميلان',
  Inter: 'إنتر ميلان',
  Juventus: 'يوفنتوس',
  Napoli: 'نابولي',
  'AS Roma': 'روما',
  Roma: 'روما',
  Lazio: 'لاتسيو',
  Atalanta: 'أتالانتا',
  Fiorentina: 'فيورنتينا',
  Bologna: 'بولونيا',
  Torino: 'تورينو',
  Udinese: 'أودينيزي',
  Genoa: 'جنوى',
  Como: 'كومو',
  Parma: 'بارما',
  // Bundesliga
  'Bayern Munich': 'بايرن ميونخ',
  'Bayern München': 'بايرن ميونخ',
  'Borussia Dortmund': 'بوروسيا دورتموند',
  'Bayer Leverkusen': 'باير ليفركوزن',
  'RB Leipzig': 'لايبزيغ',
  'Eintracht Frankfurt': 'آينتراخت فرانكفورت',
  'VfB Stuttgart': 'شتوتغارت',
  'SC Freiburg': 'فرايبورغ',
  'VfL Wolfsburg': 'فولفسبورغ',
  'Borussia Mönchengladbach': 'بوروسيا مونشنغلادباخ',
  'Werder Bremen': 'فيردر بريمن',
  'TSG Hoffenheim': 'هوفنهايم',
  '1. FC Union Berlin': 'يونيون برلين',
  // Ligue 1
  'Paris Saint-Germain': 'باريس سان جيرمان',
  PSG: 'باريس سان جيرمان',
  Marseille: 'مارسيليا',
  'Olympique Marseille': 'مارسيليا',
  Lyon: 'ليون',
  'Olympique Lyonnais': 'ليون',
  Monaco: 'موناكو',
  'AS Monaco': 'موناكو',
  Lille: 'ليل',
  Nice: 'نيس',
  Lens: 'لانس',
  Rennes: 'رين',
  Strasbourg: 'ستراسبورغ',
  Toulouse: 'تولوز',
  Nantes: 'نانت',
  // Arab & Major National Teams
  Oman: 'عُمان',
  'Saudi Arabia': 'السعودية',
  Qatar: 'قطر',
  'United Arab Emirates': 'الإمارات',
  UAE: 'الإمارات',
  Bahrain: 'البحرين',
  Kuwait: 'الكويت',
  Iraq: 'العراق',
  Jordan: 'الأردن',
  Palestine: 'فلسطين',
  Syria: 'سوريا',
  Lebanon: 'لبنان',
  Yemen: 'اليمن',
  Egypt: 'مصر',
  Morocco: 'المغرب',
  Algeria: 'الجزائر',
  Tunisia: 'تونس',
  Sudan: 'السودان',
  Libya: 'ليبيا',
  Mauritania: 'موريتانيا',
  Brazil: 'البرازيل',
  Argentina: 'الأرجنتين',
  France: 'فرنسا',
  Spain: 'إسبانيا',
  England: 'إنجلترا',
  Germany: 'ألمانيا',
  Italy: 'إيطاليا',
  Portugal: 'البرتغال',
  Netherlands: 'هولندا',
  Belgium: 'بلجيكا',
  Croatia: 'كرواتيا',
  Uruguay: 'أوروغواي',
  Colombia: 'كولومبيا',
  Japan: 'اليابان',
  'South Korea': 'كوريا الجنوبية',
  Iran: 'إيران',
  Australia: 'أستراليا',
  Senegal: 'السنغال',
  Nigeria: 'نيجيريا',
  Cameroon: 'الكاميرون',
  'Ivory Coast': 'ساحل العاج',
  'United States': 'أمريكا',
  Mexico: 'المكسيك',
  Canada: 'كندا',
  Switzerland: 'سويسرا',
  Denmark: 'الدنمارك',
  Austria: 'النمسا',
  Turkey: 'تركيا',
  Türkiye: 'تركيا',
  Uzbekistan: 'أوزبكستان',
};

function formatDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function ymdToInputDate(ymd: string): string {
  if (!/^\d{8}$/.test(ymd)) return '';
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
}

function inputDateToYmd(val: string): string {
  return val.replace(/-/g, '');
}

function addDays(base: Date, delta: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return d;
}

export const FootballView: React.FC = () => {
  const { tr, language } = useLanguage();

  const todayYmd = useMemo(() => formatDateYmd(new Date()), []);
  const yesterdayYmd = useMemo(() => formatDateYmd(addDays(new Date(), -1)), []);
  const tomorrowYmd = useMemo(() => formatDateYmd(addDays(new Date(), 1)), []);

  const [mainView, setMainView] = useState<MainView>('scores');
  const [selectedScoreFilter, setSelectedScoreFilter] = useState<string>('all');
  const [selectedDateYmd, setSelectedDateYmd] = useState<string>(todayYmd);

  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [scoresLoading, setScoresLoading] = useState<boolean>(false);
  const [scoresError, setScoresError] = useState<string | null>(null);
  const [scoresFetchedAt, setScoresFetchedAt] = useState<number | null>(null);

  const [selectedStandingLeague, setSelectedStandingLeague] = useState<string>('eng.1');
  const [standingGroups, setStandingGroups] = useState<FootballStandingGroup[]>([]);
  const [standingsLoading, setStandingsLoading] = useState<boolean>(false);
  const [standingsError, setStandingsError] = useState<string | null>(null);

  const localizeTeam = useCallback(
    (name: string, shortName?: string): string => {
      if (language === 'en') return shortName || name;
      return TEAM_AR_MAP[name] || (shortName ? TEAM_AR_MAP[shortName] : undefined) || shortName || name;
    },
    [language]
  );

  const fetchScores = useCallback(
    async (silent = false) => {
      if (!silent) {
        setScoresLoading(true);
        setScoresError(null);
      }
      try {
        const res = await apiRequest<{ matches: FootballMatch[]; fetchedAt: number }>(
          `/api/football/scoreboard?league=${encodeURIComponent(selectedScoreFilter)}&date=${encodeURIComponent(selectedDateYmd)}`
        );
        setMatches(Array.isArray(res.matches) ? res.matches : []);
        setScoresFetchedAt(res.fetchedAt || Date.now());
        setScoresError(null);
      } catch (err) {
        if (!silent) {
          setScoresError(
            err instanceof Error
              ? err.message
              : tr('تعذر جلب المباريات حالياً. حاول مجدداً.', 'Could not load matches right now.')
          );
        }
      } finally {
        if (!silent) setScoresLoading(false);
      }
    },
    [selectedDateYmd, selectedScoreFilter, tr]
  );

  const fetchStandings = useCallback(async () => {
    setStandingsLoading(true);
    setStandingsError(null);
    try {
      const res = await apiRequest<{
        league: string;
        leagueAr: string;
        leagueEn: string;
        groups: FootballStandingGroup[];
        fetchedAt: number;
      }>(`/api/football/standings?league=${encodeURIComponent(selectedStandingLeague)}`);
      setStandingGroups(Array.isArray(res.groups) ? res.groups : []);
    } catch (err) {
      setStandingsError(
        err instanceof Error
          ? err.message
          : tr('تعذر جلب جدول الترتيب حالياً.', 'Could not load standings right now.')
      );
      setStandingGroups([]);
    } finally {
      setStandingsLoading(false);
    }
  }, [selectedStandingLeague, tr]);

  useEffect(() => {
    if (mainView === 'scores') {
      void fetchScores(false);
    }
  }, [mainView, fetchScores]);

  // Auto-refresh live matches every 60s when viewing Today's scores
  useEffect(() => {
    if (mainView !== 'scores' || selectedDateYmd !== todayYmd) return;
    const timer = window.setInterval(() => {
      void fetchScores(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [fetchScores, mainView, selectedDateYmd, todayYmd]);

  useEffect(() => {
    if (mainView === 'standings') {
      void fetchStandings();
    }
  }, [mainView, fetchStandings]);

  // Group matches by league, with live matches pushed first
  const groupedMatches = useMemo(() => {
    const map = new Map<
      string,
      { leagueSlug: string; leagueAr: string; leagueEn: string; items: FootballMatch[]; hasLive: boolean }
    >();
    const sorted = [...matches].sort((a, b) => {
      const order = { in: 0, pre: 1, post: 2 };
      const diff = order[a.state] - order[b.state];
      if (diff !== 0) return diff;
      return new Date(a.date).getTime() - new Date(b.date).getTime();
    });
    for (const m of sorted) {
      let bucket = map.get(m.leagueSlug);
      if (!bucket) {
        bucket = {
          leagueSlug: m.leagueSlug,
          leagueAr: m.leagueAr,
          leagueEn: m.leagueEn,
          items: [],
          hasLive: false,
        };
        map.set(m.leagueSlug, bucket);
      }
      if (m.state === 'in') bucket.hasLive = true;
      bucket.items.push(m);
    }
    return [...map.values()].sort((a, b) => Number(b.hasLive) - Number(a.hasLive));
  }, [matches]);

  const liveMatchCount = useMemo(() => matches.filter((m) => m.state === 'in').length, [matches]);

  const formatKickoff = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString(language === 'ar' ? 'ar-OM' : 'en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '--:--';
    }
  };

  const renderZoneBar = (row: FootballStandingRow, totalRows: number, slug: string) => {
    const isTop5 = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1'].includes(slug);
    if (isTop5) {
      if (row.rank <= 4) return 'bg-emerald-500';
      if (row.rank === 5) return 'bg-sky-500';
      if (row.rank >= Math.max(totalRows - 2, 16)) return 'bg-rose-500';
      return 'bg-transparent';
    }
    if (slug === 'uefa.champions') {
      if (row.rank <= 8) return 'bg-emerald-500';
      if (row.rank <= 24) return 'bg-amber-500';
      return 'bg-rose-500';
    }
    if (row.rank <= 2) return 'bg-emerald-500';
    return 'bg-transparent';
  };

  const renderTeamCrest = (logo: string, alt: string) => {
    if (!logo) {
      return (
        <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
          <Shield className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
        </div>
      );
    }
    return (
      <img
        src={logo}
        alt={alt}
        loading="lazy"
        className="w-7 h-7 object-contain shrink-0"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    );
  };

  const activeStandingMeta = STANDING_LEAGUES.find((l) => l.slug === selectedStandingLeague);

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-5 space-y-5">
      {/* Header Banner */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold flex items-center gap-2">
              <span>{tr('الكورة · النتائج والترتيب', 'Football · Scores & Standings')}</span>
              {liveMatchCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold animate-pulse tabular-nums">
                  {liveMatchCount} {tr('مباشر', 'LIVE')}
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {tr(
                'نتائج مباشرة وجداول ترتيب الدوريات الخمس الكبار ودوري أبطال أوروبا والمنتخبات.',
                'Live scores and standings for the Top 5 leagues, Champions League, and National Teams.'
              )}
            </p>
          </div>
        </div>

        {/* Main Toggle: Scores | Standings */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-zinc-800 rounded-2xl shrink-0">
          <button
            type="button"
            onClick={() => setMainView('scores')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold transition ${
              mainView === 'scores'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-zinc-300'
            }`}
          >
            {tr('النتائج والمباريات', 'Scores')}
          </button>
          <button
            type="button"
            onClick={() => setMainView('standings')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold transition ${
              mainView === 'standings'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-zinc-300'
            }`}
          >
            {tr('جدول الترتيب', 'Standings')}
          </button>
        </div>
      </section>

      {/* SCORES VIEW */}
      {mainView === 'scores' && (
        <div className="space-y-4">
          {/* Date Bar + Refresh */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { ymd: yesterdayYmd, label: tr('أمس', 'Yesterday') },
                { ymd: todayYmd, label: tr('اليوم', 'Today') },
                { ymd: tomorrowYmd, label: tr('غداً', 'Tomorrow') },
              ].map((d) => (
                <button
                  key={d.ymd}
                  type="button"
                  onClick={() => setSelectedDateYmd(d.ymd)}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition ${
                    selectedDateYmd === d.ymd
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {d.label}
                </button>
              ))}
              <label className="relative flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-bold cursor-pointer">
                <Calendar className="w-3.5 h-3.5" />
                <input
                  type="date"
                  value={ymdToInputDate(selectedDateYmd)}
                  onChange={(e) => {
                    const next = inputDateToYmd(e.target.value);
                    if (/^\d{8}$/.test(next)) setSelectedDateYmd(next);
                  }}
                  className="bg-transparent text-xs font-bold focus:outline-none cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center gap-2">
              {scoresFetchedAt && (
                <span className="text-[11px] text-slate-400 dark:text-zinc-500 hidden sm:inline tabular-nums">
                  {tr('آخر تحديث:', 'Updated:')}{' '}
                  {new Date(scoresFetchedAt).toLocaleTimeString(language === 'ar' ? 'ar-OM' : 'en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
              <button
                type="button"
                disabled={scoresLoading}
                onClick={() => void fetchScores(false)}
                className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scoresLoading ? 'animate-spin' : ''}`} />
                <span>{tr('تحديث', 'Refresh')}</span>
              </button>
            </div>
          </div>

          {/* League Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {SCORE_FILTERS.map((opt) => {
              const active = selectedScoreFilter === opt.slug;
              return (
                <button
                  key={opt.slug}
                  type="button"
                  onClick={() => setSelectedScoreFilter(opt.slug)}
                  className={`shrink-0 whitespace-nowrap min-h-[36px] px-3.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
                    active
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <span>{opt.badge}</span>
                  <span>{tr(opt.ar, opt.en)}</span>
                </button>
              );
            })}
          </div>

          {/* Scores Content */}
          {scoresLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 animate-pulse space-y-3"
                >
                  <div className="h-4 w-40 bg-slate-200 dark:bg-zinc-800 rounded-lg" />
                  <div className="h-12 bg-slate-100 dark:bg-zinc-800/60 rounded-2xl" />
                  <div className="h-12 bg-slate-100 dark:bg-zinc-800/60 rounded-2xl" />
                </div>
              ))}
            </div>
          ) : scoresError ? (
            <div className="bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-900/50 rounded-3xl p-8 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{scoresError}</p>
              <button
                type="button"
                onClick={() => void fetchScores(false)}
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-extrabold"
              >
                {tr('إعادة المحاولة', 'Retry')}
              </button>
            </div>
          ) : groupedMatches.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-10 text-center space-y-2">
              <Globe className="w-10 h-10 text-slate-300 dark:text-zinc-600 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-zinc-200">
                {tr('لا توجد مباريات مسجلة في هذا اليوم ضمن الفلتر المختار.', 'No matches found for this date and filter.')}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {tr('جرّب اختيار "الكل" أو تاريخ يوم آخر أو استعرض جدول الترتيب.', 'Try selecting "All", another date, or check the Standings tab.')}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedMatches.map((group) => {
                const canOpenStandings = STANDING_LEAGUES.some((l) => l.slug === group.leagueSlug);
                return (
                  <section
                    key={group.leagueSlug}
                    className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden"
                  >
                    <div className="px-4 py-3 bg-slate-50 dark:bg-zinc-800/60 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                      <h2 className="text-xs sm:text-sm font-extrabold flex items-center gap-2">
                        <Flag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>{language === 'ar' ? group.leagueAr : group.leagueEn}</span>
                        {group.hasLive && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-extrabold animate-pulse">
                            {tr('مباشر', 'LIVE')}
                          </span>
                        )}
                      </h2>
                      {canOpenStandings && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStandingLeague(group.leagueSlug);
                            setMainView('standings');
                          }}
                          className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          {tr('عرض الترتيب', 'View Table')}
                        </button>
                      )}
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                      {group.items.map((m) => {
                        const isLive = m.state === 'in';
                        const isDone = m.state === 'post';
                        return (
                          <div
                            key={m.id}
                            className={`px-3 sm:px-5 py-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 transition ${
                              isLive ? 'bg-rose-50/40 dark:bg-rose-950/15' : 'hover:bg-slate-50 dark:hover:bg-zinc-800/40'
                            }`}
                          >
                            {/* Home Team */}
                            <div className="flex items-center justify-end gap-2 min-w-0 text-end">
                              <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-zinc-100 truncate">
                                {localizeTeam(m.home.name, m.home.shortName)}
                              </span>
                              {renderTeamCrest(m.home.logo, m.home.name)}
                            </div>

                            {/* Score / Time Center Pill */}
                            <div className="min-w-[88px] sm:min-w-[104px] flex flex-col items-center justify-center gap-0.5">
                              {isLive || isDone ? (
                                <div
                                  className={`px-3 py-1 rounded-xl text-sm sm:text-base font-black tabular-nums tracking-wide ${
                                    isLive
                                      ? 'bg-rose-600 text-white shadow-sm'
                                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {m.home.score} - {m.away.score}
                                </div>
                              ) : (
                                <div className="px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-extrabold tabular-nums">
                                  {formatKickoff(m.date)}
                                </div>
                              )}
                              <span
                                className={`text-[10px] font-bold tabular-nums ${
                                  isLive ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400 dark:text-zinc-500'
                                }`}
                              >
                                {isLive
                                  ? m.clock || tr('مباشر', 'LIVE')
                                  : isDone
                                  ? tr('نهاية', 'FT')
                                  : tr('لم تبدأ', 'Scheduled')}
                              </span>
                            </div>

                            {/* Away Team */}
                            <div className="flex items-center justify-start gap-2 min-w-0 text-start">
                              {renderTeamCrest(m.away.logo, m.away.name)}
                              <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-zinc-100 truncate">
                                {localizeTeam(m.away.name, m.away.shortName)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* STANDINGS VIEW */}
      {mainView === 'standings' && (
        <div className="space-y-4">
          {/* Competition Selector */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-3.5 space-y-3">
            <div>
              <p className="text-[11px] font-bold text-slate-500 dark:text-zinc-400 mb-2">
                {tr('الدوريات الخمس الكبار ودوري الأبطال', 'Top 5 Leagues & Champions League')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {STANDING_LEAGUES.filter((l) => l.group !== 'national').map((l) => (
                  <button
                    key={l.slug}
                    type="button"
                    onClick={() => setSelectedStandingLeague(l.slug)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
                      selectedStandingLeague === l.slug
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:border-emerald-400'
                    }`}
                  >
                    <span>{l.badge}</span>
                    <span>{tr(l.ar, l.en)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-zinc-800">
              <p className="text-[11px] font-bold text-slate-500 dark:text-zinc-400 mb-2">
                {tr('المنتخبات والبطولات الدولية', 'National Teams & International Cups')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {STANDING_LEAGUES.filter((l) => l.group === 'national').map((l) => (
                  <button
                    key={l.slug}
                    type="button"
                    onClick={() => setSelectedStandingLeague(l.slug)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
                      selectedStandingLeague === l.slug
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:border-indigo-400'
                    }`}
                  >
                    <span>{l.badge}</span>
                    <span>{tr(l.ar, l.en)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Standings Tables */}
          {standingsLoading ? (
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 animate-pulse space-y-3">
              <div className="h-5 w-48 bg-slate-200 dark:bg-zinc-800 rounded-lg" />
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-9 bg-slate-100 dark:bg-zinc-800/60 rounded-xl" />
              ))}
            </div>
          ) : standingsError ? (
            <div className="bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-900/50 rounded-3xl p-8 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{standingsError}</p>
              <button
                type="button"
                onClick={() => void fetchStandings()}
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-extrabold"
              >
                {tr('إعادة المحاولة', 'Retry')}
              </button>
            </div>
          ) : standingGroups.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-10 text-center text-sm font-bold text-slate-500">
              {tr('لا تتوفر بيانات ترتيب لهذه البطولة حالياً.', 'No standings available for this competition right now.')}
            </div>
          ) : (
            <div className="space-y-4">
              {standingGroups.map((grp, gi) => (
                <section
                  key={`${grp.name}-${gi}`}
                  className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-50 dark:bg-zinc-800/60 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                    <h2 className="text-xs sm:text-sm font-extrabold flex items-center gap-2">
                      <span>{activeStandingMeta?.badge || '🏆'}</span>
                      <span>
                        {grp.name && standingGroups.length > 1
                          ? `${activeStandingMeta ? tr(activeStandingMeta.ar, activeStandingMeta.en) : ''} · ${grp.name}`
                          : activeStandingMeta
                          ? tr(activeStandingMeta.ar, activeStandingMeta.en)
                          : grp.name}
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => void fetchStandings()}
                      className="text-[11px] font-bold text-slate-500 hover:text-emerald-600 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{tr('تحديث', 'Refresh')}</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="text-[11px] text-slate-500 dark:text-zinc-400 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900">
                          <th className="py-2.5 ps-3 pe-1 text-center w-10">#</th>
                          <th className="py-2.5 px-2 text-start min-w-[160px]">{tr('الفريق', 'Team')}</th>
                          <th className="py-2.5 px-1.5 text-center">{tr('لعب', 'P')}</th>
                          <th className="py-2.5 px-1.5 text-center">{tr('ف', 'W')}</th>
                          <th className="py-2.5 px-1.5 text-center">{tr('ت', 'D')}</th>
                          <th className="py-2.5 px-1.5 text-center">{tr('خ', 'L')}</th>
                          <th className="py-2.5 px-1.5 text-center hidden sm:table-cell">{tr('له', 'GF')}</th>
                          <th className="py-2.5 px-1.5 text-center hidden sm:table-cell">{tr('عليه', 'GA')}</th>
                          <th className="py-2.5 px-1.5 text-center">{tr('+/-', 'GD')}</th>
                          <th className="py-2.5 ps-1.5 pe-3 text-center font-black">{tr('ن', 'Pts')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                        {grp.rows.map((row) => {
                          const barColor = renderZoneBar(row, grp.rows.length, selectedStandingLeague);
                          return (
                            <tr
                              key={`${row.rank}-${row.teamName}`}
                              className="hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition"
                            >
                              <td className="relative py-2.5 ps-3 pe-1 text-center font-extrabold tabular-nums text-slate-600 dark:text-zinc-300">
                                <span
                                  className={`absolute inset-y-1 start-0 w-1 rounded-full ${barColor}`}
                                  aria-hidden="true"
                                />
                                {row.rank}
                              </td>
                              <td className="py-2.5 px-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {renderTeamCrest(row.logo, row.teamName)}
                                  <span className="font-bold text-slate-800 dark:text-zinc-100 truncate">
                                    {localizeTeam(row.teamName, row.shortName)}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-1.5 text-center tabular-nums text-slate-600 dark:text-zinc-300">
                                {row.played}
                              </td>
                              <td className="py-2.5 px-1.5 text-center tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                                {row.wins}
                              </td>
                              <td className="py-2.5 px-1.5 text-center tabular-nums text-slate-500 dark:text-zinc-400">
                                {row.draws}
                              </td>
                              <td className="py-2.5 px-1.5 text-center tabular-nums text-rose-600 dark:text-rose-400">
                                {row.losses}
                              </td>
                              <td className="py-2.5 px-1.5 text-center tabular-nums hidden sm:table-cell text-slate-500 dark:text-zinc-400">
                                {row.gf}
                              </td>
                              <td className="py-2.5 px-1.5 text-center tabular-nums hidden sm:table-cell text-slate-500 dark:text-zinc-400">
                                {row.ga}
                              </td>
                              <td className="py-2.5 px-1.5 text-center tabular-nums font-semibold text-slate-700 dark:text-zinc-200">
                                {row.gd}
                              </td>
                              <td className="py-2.5 ps-1.5 pe-3 text-center tabular-nums font-black text-slate-900 dark:text-white">
                                {row.points}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* Legend */}
          {standingGroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-4 px-2 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                {tr('تأهل مباشر / دوري الأبطال', 'Qualification / Champions League')}
              </span>
              {['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1'].includes(selectedStandingLeague) && (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                    {tr('الدوري الأوروبي', 'Europa League')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                    {tr('منطقة الهبوط', 'Relegation Zone')}
                  </span>
                </>
              )}
              {selectedStandingLeague === 'uefa.champions' && (
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  {tr('ملحق التأهل', 'Play-offs')}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
