import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Atom,
  BadgeCheck,
  BookOpen,
  Check,
  Clock,
  Crown,
  Film,
  Flame,
  Gamepad2,
  Headphones,
  History,
  LayoutGrid,
  Lock,
  MessageCircle,
  MessageSquarePlus,
  Minus,
  Newspaper,
  Palette,
  Scale,
  Send,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { User } from '../types';
import { formatRelativeTime, isPrimaryAdmin } from '../utils/api';
import {
  type AppGuideNavTab,
  describeUserIdentity,
  getAppSpecifications,
  runAppAssistantCommand,
} from '../utils/appAssistantEngine';

type HelpTab = 'guide' | 'assistant' | 'compare';

export type NavDestination = AppGuideNavTab;

interface GrapAiViewProps {
  me: User;
  onNavigateTab: (tab: NavDestination) => void;
  onOpenAssistantModal?: () => void;
}

interface GuideChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt?: number;
  navTab?: AppGuideNavTab;
  navLabel?: string;
}

interface LocalGuideSession {
  id: string;
  title: string;
  messages: GuideChatTurn[];
  updatedAt: number;
}

const GUIDE_STORAGE_PREFIX = 'inwhatgrap_guide_sessions_v1_';

function loadLocalGuideSessions(userId: string): LocalGuideSession[] {
  try {
    const raw = localStorage.getItem(`${GUIDE_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalGuideSessions(userId: string, sessions: LocalGuideSession[]) {
  try {
    localStorage.setItem(
      `${GUIDE_STORAGE_PREFIX}${userId}`,
      JSON.stringify(sessions.slice(0, 20))
    );
  } catch {
    // ignore storage quota errors
  }
}

function buildWelcomeTurn(me: User, lang: 'ar' | 'en'): GuideChatTurn {
  return {
    id: 'welcome_1',
    role: 'assistant',
    text:
      lang === 'en'
        ? `Welcome to the inwhatgrap App Guide & Instant Assistant!\n${describeUserIdentity(me, 'en')}\n\n` +
          `Ask me about any feature or give a direct command such as: "Open Games" or "Open Studio".`
        : `مرحباً بك في دليل تطبيق inwhatgrap ومساعده الفوري!\n${describeUserIdentity(me, 'ar')}\n\n` +
          `يمكنك سؤالي عن أي مواصفة أو ميزة، أو إعطائي أمراً مباشراً مثل: «ادخلني إلى الألعاب» أو «ادخلني إلى التصاميم».`,
  };
}

const STARTER_COMMANDS_AR = [
  'ادخلني إلى الألعاب',
  'ادخلني إلى التصاميم',
  'ما هي مواصفات التطبيق الكاملة؟',
  'كيف يعمل الدخول بكلمة المرور؟',
  'كيف أصمم عرض تقديمي بالأوامر؟',
  'ما الفرق بين inwhatgrap وإنستغرام وواتساب؟',
];

const STARTER_COMMANDS_EN = [
  'Open Games',
  'Open Studio',
  'What are the full app specifications?',
  'How does password unlock work?',
  'How do I build a presentation with commands?',
  'How does inwhatgrap compare to Instagram & WhatsApp?',
];

function getSectionIcon(id: string) {
  switch (id) {
    case 'feed-reels':
      return <LayoutGrid className="w-5 h-5 text-emerald-600" />;
    case 'chats-streaks':
      return <Flame className="w-5 h-5 text-amber-500" />;
    case 'studio':
      return <Palette className="w-5 h-5 text-indigo-600" />;
    case 'biometric':
      return <Lock className="w-5 h-5 text-sky-600" />;
    case 'games':
      return <Gamepad2 className="w-5 h-5 text-emerald-600" />;
    case 'oman-news':
      return <Newspaper className="w-5 h-5 text-rose-600" />;
    case 'innovations':
      return <Atom className="w-5 h-5 text-indigo-600" />;
    case 'challenges':
      return <Trophy className="w-5 h-5 text-amber-500" />;
    default:
      return <BookOpen className="w-5 h-5 text-emerald-600" />;
  }
}

const COMPARISON_ROWS: Array<{
  feature: string;
  inwhatgrap: boolean | string;
  instagram: boolean | string;
  whatsapp: boolean | string;
  snapchat: boolean | string;
  canva: boolean | string;
}> = [
  {
    feature: 'منشورات، ريلز بتقليب عمودي، وقصص 24س',
    inwhatgrap: true,
    instagram: true,
    whatsapp: 'قصص فقط',
    snapchat: 'قصص وسبوتلايت',
    canva: false,
  },
  {
    feature: 'دردشات فورية وقروبات ومكالمات صوت/فيديو',
    inwhatgrap: true,
    instagram: true,
    whatsapp: true,
    snapchat: true,
    canva: false,
  },
  {
    feature: 'نظام ستريك يومي وكاميرا سناب مباشرة',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: true,
    canva: false,
  },
  {
    feature: 'استوديو تصاميم وعروض تقديمية بالأوامر (حتى 20 شريحة) + PDF/Word',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: false,
    canva: true,
  },
  {
    feature: 'دخول مباشر بكلمة مرور الحساب فقط عند العودة',
    inwhatgrap: true,
    instagram: false,
    whatsapp: 'قفل فقط',
    snapchat: false,
    canva: false,
  },
  {
    feature: 'ساحة الشطرنج 1v1 مع الصوت ومسابقات المراكز الأولى',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: 'محدود',
    canva: false,
  },
  {
    feature: 'أخبار سلطنة عُمان والابتكارات العلمية والتحديات',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: false,
    canva: false,
  },
  {
    feature: 'مساعد تنقّل فوري ودليل مواصفات مدمج يعمل بدون خادم خارجي',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: false,
    canva: false,
  },
];

const COMPARISON_ROWS_EN: Array<{
  feature: string;
  inwhatgrap: boolean | string;
  instagram: boolean | string;
  whatsapp: boolean | string;
  snapchat: boolean | string;
  canva: boolean | string;
}> = [
  {
    feature: 'Posts, vertical Reels, & 24h Stories',
    inwhatgrap: true,
    instagram: true,
    whatsapp: 'Stories only',
    snapchat: 'Stories & Spotlight',
    canva: false,
  },
  {
    feature: 'Real-time chats, groups & voice/video calls',
    inwhatgrap: true,
    instagram: true,
    whatsapp: true,
    snapchat: true,
    canva: false,
  },
  {
    feature: 'Daily Snap streaks & live Snap camera',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: true,
    canva: false,
  },
  {
    feature: 'Design & command-based Slide Studio (up to 20 slides) + PDF/Word',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: false,
    canva: true,
  },
  {
    feature: 'Direct password-only unlock for returning accounts',
    inwhatgrap: true,
    instagram: false,
    whatsapp: 'App lock only',
    snapchat: false,
    canva: false,
  },
  {
    feature: '1v1 Chess Arena with voice chat & leaderboard contests',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: 'Limited',
    canva: false,
  },
  {
    feature: 'Oman News, Scientific Innovations & Community Challenges',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: false,
    canva: false,
  },
  {
    feature: 'Built-in instant navigation assistant & offline guide',
    inwhatgrap: true,
    instagram: false,
    whatsapp: false,
    snapchat: false,
    canva: false,
  },
];

function renderCell(val: boolean | string) {
  if (val === true) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <Check className="w-4 h-4" />
      </span>
    );
  }
  if (val === false) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-400">
        <Minus className="w-3.5 h-3.5" />
      </span>
    );
  }
  return <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">{val}</span>;
}

export const GrapAiView: React.FC<GrapAiViewProps> = ({
  me,
  onNavigateTab,
  onOpenAssistantModal,
}) => {
  const { tr, language } = useLanguage();
  const welcomeTurn = buildWelcomeTurn(me, language);
  const starterCommands = language === 'en' ? STARTER_COMMANDS_EN : STARTER_COMMANDS_AR;
  const specifications = getAppSpecifications(language);
  const comparisonRows = language === 'en' ? COMPARISON_ROWS_EN : COMPARISON_ROWS;

  const [subTab, setSubTab] = useState<HelpTab>('guide');
  const [sessions, setSessions] = useState<LocalGuideSession[]>(() =>
    loadLocalGuideSessions(me.id)
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const [messages, setMessages] = useState<GuideChatTurn[]>([welcomeTurn]);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const loaded = loadLocalGuideSessions(me.id);
    setSessions(loaded);
    if (loaded.length > 0) {
      setActiveSessionId(loaded[0].id);
      setMessages(loaded[0].messages.length > 0 ? loaded[0].messages : [buildWelcomeTurn(me, language)]);
    } else {
      setActiveSessionId(null);
      setMessages([buildWelcomeTurn(me, language)]);
    }
  }, [me.id, language]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeSessionId, subTab]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const latestSession = sessions[0] || null;

  const handleSelectSession = (session: LocalGuideSession) => {
    setSubTab('assistant');
    setActiveSessionId(session.id);
    setMessages(session.messages.length > 0 ? session.messages : [welcomeTurn]);
    setShowMobileHistory(false);
  };

  const handleStartNewChat = () => {
    setSubTab('assistant');
    setActiveSessionId(null);
    setMessages([welcomeTurn]);
    setShowMobileHistory(false);
  };

  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    saveLocalGuideSessions(me.id, remaining);
    if (activeSessionId === sessionId) {
      if (remaining.length > 0) {
        setActiveSessionId(remaining[0].id);
        setMessages(remaining[0].messages);
      } else {
        setActiveSessionId(null);
        setMessages([welcomeTurn]);
      }
    }
  };

  const runAssistant = (questionText: string) => {
    const q = questionText.trim();
    if (!q) return;

    setSubTab('assistant');
    setShowMobileHistory(false);

    const result = runAppAssistantCommand(q, me, language);
    const now = Date.now();
    const userTurn: GuideChatTurn = {
      id: `u_${now}`,
      role: 'user',
      text: q,
      createdAt: now,
    };
    const replyTurn: GuideChatTurn = {
      id: `a_${now + 1}`,
      role: 'assistant',
      text: result.reply,
      createdAt: now + 1,
      navTab: result.navigateTo,
      navLabel: result.navigateLabel,
    };

    const nextMessages = [...messages, userTurn, replyTurn];
    setMessages(nextMessages);
    setInput('');

    const sid = activeSessionId || `guide_${now}`;
    const title = activeSession?.title || q.slice(0, 42);
    const updatedSession: LocalGuideSession = {
      id: sid,
      title,
      messages: nextMessages,
      updatedAt: now,
    };
    const nextSessions = [updatedSession, ...sessions.filter((s) => s.id !== sid)].slice(0, 20);
    setActiveSessionId(sid);
    setSessions(nextSessions);
    saveLocalGuideSessions(me.id, nextSessions);

    // If user typed a direct enter command like "ادخلني إلى الألعاب", navigate right away
    const isDirectEnter = /(ادخلني|دخلني|ودني|خذني|افتح|انتقل|روح|اذهب|شغل|go to|open)/i.test(
      q
    );
    if (result.navigateTo && isDirectEnter) {
      onNavigateTab(result.navigateTo);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runAssistant(input);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      {/* Header & Section Tabs */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold">
                {tr('دليل التطبيق ومواصفاته', 'App Guide & Specifications')}
              </h1>
              {isPrimaryAdmin(me) ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                  <Crown className="w-3.5 h-3.5" />
                  <span>{tr('رئيس التطبيق', 'App Director')}</span>
                </span>
              ) : me.role === 'assistant_admin' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{tr('مساعد الرئيس', 'Assistant Director')}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-[11px] font-semibold">
                  <span dir="ltr">@{me.username}</span>
                </span>
              )}
              {me.isVerified && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  <span>{tr('حساب موثّق', 'Verified Account')}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {tr(
                'دليل شامل لمواصفات inwhatgrap مع مساعد أوامر فوري للتنقل بين الأقسام دون أي أخطاء خادم',
                'Complete guide to inwhatgrap features with an instant navigation assistant that runs reliably on-device'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenAssistantModal && (
            <button
              type="button"
              onClick={onOpenAssistantModal}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
            >
              <Headphones className="w-4 h-4" />
              <span>{tr('زر المساعد السريع', 'Quick Assistant')}</span>
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
            <button
              type="button"
              onClick={() => setSubTab('guide')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                subTab === 'guide'
                  ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>{tr('المواصفات والدليل', 'Specs & Guide')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('assistant')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                subTab === 'assistant'
                  ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <Headphones className="w-4 h-4" />
              <span>{tr('المساعد الفوري', 'Instant Assistant')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('compare')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                subTab === 'compare'
                  ? 'bg-white dark:bg-zinc-900 text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <Scale className="w-4 h-4" />
              <span>{tr('المقارنة', 'Compare')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* SubTab 1: Complete App Specifications & Features Guide */}
      {subTab === 'guide' && (
        <div className="space-y-5">
          {/* Highlight Quick Bar */}
          <div className="bg-gradient-to-l from-emerald-600/10 via-sky-500/10 to-transparent bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900/50 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {tr('تنقل سريع بالأوامر عبر «المساعد»', 'Quick Command Navigation via Assistant')}
              </p>
              <p className="text-xs text-slate-600 dark:text-zinc-300">
                {tr(
                  'اضغط زر المساعد واكتب أو قل: «ادخلني إلى الألعاب» أو «ادخلني إلى التصاميم» للانتقال فوراً.',
                  'Tap the Assistant button and type or say: "Open Games" or "Open Studio" to jump instantly.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigateTab('games')}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-bold flex items-center gap-1.5 hover:border-emerald-500"
              >
                <Gamepad2 className="w-4 h-4 text-emerald-600" />
                <span>{tr('دخول الألعاب', 'Open Games')}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('studio')}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-bold flex items-center gap-1.5 hover:border-indigo-500"
              >
                <Palette className="w-4 h-4 text-indigo-600" />
                <span>{tr('العروض التقديمية', 'Presentations')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('assistant')}
                className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{tr('اسأل المساعد', 'Ask Assistant')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {specifications.map((item) => (
              <article
                key={item.id}
                className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                        {getSectionIcon(item.id)}
                      </div>
                      <h2 className="text-sm font-bold">{item.title}</h2>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {item.summary}
                  </p>
                  <ul className="space-y-1.5 pt-1">
                    {item.specs.map((sp) => (
                      <li
                        key={sp}
                        className="text-xs text-slate-700 dark:text-zinc-200 flex items-start gap-2 leading-relaxed"
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{sp}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => onNavigateTab(item.tab)}
                    className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <span>{tr('افتح القسم الآن', 'Open section')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAssistant(
                        language === 'en'
                          ? `Explain specs for: ${item.title}`
                          : `اشرح لي مواصفات: ${item.title}`
                      )
                    }
                    className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-zinc-800"
                  >
                    {tr('استفسر في المساعد', 'Ask Assistant')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* SubTab 2: Local Instant Assistant Chat & Recent Commands */}
      {subTab === 'assistant' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Desktop Sidebar: Recent Logs + Quick Commands */}
          <aside className="hidden lg:block lg:col-span-4 space-y-4">
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                    {tr('المحادثات الأخيرة', 'Recent Chats')} ({sessions.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleStartNewChat}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 transition"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>{tr('جديدة', 'New')}</span>
                </button>
              </div>

              {sessions.length === 0 ? (
                <p className="text-xs text-slate-400 py-2 leading-relaxed">
                  {tr(
                    'اكتب أمراً أو سؤالاً للمساعد وسيُحفظ هنا للرجوع إليه فوراً.',
                    'Type a command or question and it will be saved here for instant access.'
                  )}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-[250px] overflow-y-auto pe-0.5">
                  {sessions.map((sess, idx) => {
                    const isSelected = sess.id === activeSessionId;
                    const lastMsg = sess.messages[sess.messages.length - 1];
                    return (
                      <div
                        key={sess.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectSession(sess)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectSession(sess);
                          }
                        }}
                        className={`w-full p-2.5 rounded-xl border text-start transition cursor-pointer flex items-start justify-between gap-2 ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                            : 'border-slate-200 dark:border-zinc-800 hover:border-emerald-400'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5">
                            {idx === 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold shrink-0">
                                {tr('آخر محادثة', 'Latest')}
                              </span>
                            )}
                            <p className="text-xs font-bold truncate text-slate-800 dark:text-zinc-100">
                              {sess.title}
                            </p>
                          </div>
                          {lastMsg && (
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400 line-clamp-1">
                              {lastMsg.text}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400">
                            {formatRelativeTime(sess.updatedAt, language)} · {sess.messages.length}{' '}
                            {tr('رسالة', 'msgs')}
                          </p>
                        </div>
                        <button
                          type="button"
                          title={tr('حذف', 'Delete')}
                          onClick={(e) => handleDeleteSession(e, sess.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 space-y-2.5">
              <h2 className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                {tr('أوامر وأسئلة سريعة', 'Quick Commands & Questions')}
              </h2>
              <div className="space-y-2">
                {starterCommands.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => runAssistant(q)}
                    className="w-full min-h-[38px] p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 hover:border-emerald-500 text-start text-xs font-medium leading-relaxed transition"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Assistant Thread */}
          <section className="lg:col-span-8 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden flex flex-col h-[580px] relative">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-800/40 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <Headphones className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-bold truncate block max-w-[240px] sm:max-w-[360px]">
                    {activeSession
                      ? activeSession.title
                      : tr('المساعد الفوري لتطبيق inwhatgrap', 'inwhatgrap Instant Assistant')}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {latestSession && activeSessionId !== latestSession.id && (
                  <button
                    type="button"
                    onClick={() => handleSelectSession(latestSession)}
                    className="min-h-[34px] px-2.5 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{tr('آخر محادثة', 'Latest')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowMobileHistory((v) => !v)}
                  className="lg:hidden min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <History className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    {tr('السجل', 'History')} ({sessions.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleStartNewChat}
                  className="min-h-[34px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>{tr('جديدة', 'New')}</span>
                </button>
              </div>
            </div>

            {showMobileHistory && (
              <div className="lg:hidden border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/70 p-3 space-y-2 max-h-[240px] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">
                    {tr('المحادثات الأخيرة', 'Recent Chats')} ({sessions.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMobileHistory(false)}
                    className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-zinc-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {sessions.map((sess) => (
                  <div
                    key={sess.id}
                    onClick={() => handleSelectSession(sess)}
                    className="p-2 rounded-xl border bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-xs font-bold truncate">{sess.title}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(e, sess.id)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-start gap-2.5 ${
                    m.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      m.role === 'user'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <UserCheck className="w-4 h-4" />
                    ) : (
                      <Headphones className="w-4 h-4" />
                    )}
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-emerald-600 text-white rounded-ee-sm'
                        : 'bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 rounded-es-sm'
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.navTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(m.navTab!)}
                        className="mt-2.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <span>
                          {tr(`افتح ${m.navLabel || 'القسم'}`, `Open ${m.navLabel || 'section'}`)}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {typeof m.createdAt === 'number' && (
                      <p
                        className={`text-[10px] mt-1.5 ${
                          m.role === 'user' ? 'text-emerald-100/80' : 'text-slate-400'
                        }`}
                      >
                        {formatRelativeTime(m.createdAt, language)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-3.5 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={tr(
                  'اكتب أمراً مثل «ادخلني إلى الألعاب» أو اسأل عن مواصفات التطبيق...',
                  'Type a command like "Open Games" or ask about app features...'
                )}
                className="flex-1 h-11 px-4 rounded-xl bg-slate-100 dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={!input.trim()}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>{tr('تنفيذ', 'Run')}</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* SubTab 3: Comparison Matrix */}
      {subTab === 'compare' && (
        <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">
                {tr('مقارنة inwhatgrap بالتطبيقات الأخرى', 'Comparing inwhatgrap with Other Apps')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                {tr(
                  'يجمع inwhatgrap تجربة التواصل الاجتماعي، الدردشة والمكالمات، الستريك، التحديات، واستوديو التصاميم في تطبيق واحد.',
                  'inwhatgrap brings social feed, chats & calls, Snap streaks, challenges, and a Design Studio together in one app.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('guide')}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Film className="w-4 h-4 hidden" />
              <BookOpen className="w-4 h-4" />
              <span>{tr('عرض كل المواصفات', 'View All Specs')}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 dark:bg-zinc-800/60 border-b border-slate-200 dark:border-zinc-800">
                <tr>
                  <th className="py-3.5 px-4 font-bold">{tr('الميزة', 'Feature')}</th>
                  <th className="py-3.5 px-3 text-center font-bold text-emerald-700 dark:text-emerald-400">
                    inwhatgrap
                  </th>
                  <th className="py-3.5 px-3 text-center font-semibold text-slate-600 dark:text-zinc-400">
                    {tr('إنستغرام', 'Instagram')}
                  </th>
                  <th className="py-3.5 px-3 text-center font-semibold text-slate-600 dark:text-zinc-400">
                    {tr('واتساب', 'WhatsApp')}
                  </th>
                  <th className="py-3.5 px-3 text-center font-semibold text-slate-600 dark:text-zinc-400">
                    {tr('سناب شات', 'Snapchat')}
                  </th>
                  <th className="py-3.5 px-3 text-center font-semibold text-slate-600 dark:text-zinc-400">
                    {tr('كانفا', 'Canva')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {comparisonRows.map((row) => (
                  <tr
                    key={row.feature}
                    className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/30 transition"
                  >
                    <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-zinc-200">
                      {row.feature}
                    </td>
                    <td className="py-3.5 px-3 text-center bg-emerald-50/40 dark:bg-emerald-950/15">
                      {renderCell(row.inwhatgrap)}
                    </td>
                    <td className="py-3.5 px-3 text-center">{renderCell(row.instagram)}</td>
                    <td className="py-3.5 px-3 text-center">{renderCell(row.whatsapp)}</td>
                    <td className="py-3.5 px-3 text-center">{renderCell(row.snapchat)}</td>
                    <td className="py-3.5 px-3 text-center">{renderCell(row.canva)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
