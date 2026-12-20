import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Compass,
  Crown,
  Gamepad2,
  Headphones,
  MessageCircle,
  Mic,
  MicOff,
  Newspaper,
  Palette,
  Send,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { isAdminOrAssistant, isPrimaryAdmin } from '../utils/api';
import {
  type AppGuideNavTab,
  describeUserIdentity,
  runAppAssistantCommand,
} from '../utils/appAssistantEngine';

interface QuickAssistantModalProps {
  me: User;
  onClose: () => void;
  onNavigateTab: (tab: AppGuideNavTab) => void;
  onOpenCreate: (kind: 'post' | 'reel' | 'story') => void;
  onToggleDark: () => void;
  onNotify?: (msg: string) => void;
}

interface AssistantTurn {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  navTab?: AppGuideNavTab;
  navLabel?: string;
}

export const QuickAssistantModal: React.FC<QuickAssistantModalProps> = ({
  me,
  onClose,
  onNavigateTab,
  onOpenCreate,
  onToggleDark,
  onNotify,
}) => {
  const { language, tr } = useLanguage();
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [turns, setTurns] = useState<AssistantTurn[]>(() => [
    {
      id: 'init',
      sender: 'assistant',
      text: tr(
        `${describeUserIdentity(me, 'ar')}\n\nاضغط أو اكتب أو تكلّم بأمرك، مثل:\n«ادخلني إلى الألعاب» أو «ادخلني إلى التصاميم» أو «ما مواصفات التطبيق؟».`,
        `${describeUserIdentity(me, 'en')}\n\nTap, type, or speak your command, e.g.:\n"Open Games", "Open Studio", or "What are the app features?".`
      ),
    },
  ]);
  const recognitionRef = useRef<any>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const hasSpeechApi =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const handleExecuteCommand = (commandText: string) => {
    const clean = commandText.trim();
    if (!clean) return;

    const result = runAppAssistantCommand(clean, me, language);
    setTurns((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, sender: 'user', text: clean },
      {
        id: `a_${Date.now() + 1}`,
        sender: 'assistant',
        text: result.reply,
        navTab: result.navigateTo,
        navLabel: result.navigateLabel,
      },
    ]);
    setInput('');

    if (result.toggleDark) {
      onToggleDark();
    }
    if (result.openCreateKind) {
      onOpenCreate(result.openCreateKind);
      onClose();
      return;
    }

    // Immediate navigation on action commands
    const isDirectEnterCommand = /(ادخلني|دخلني|ودني|خذني|افتح|انتقل|روح|اذهب|شغل|go to|open)/i.test(
      clean
    );
    if (result.navigateTo && isDirectEnterCommand) {
      onNavigateTab(result.navigateTo);
      onNotify?.(result.reply);
      onClose();
    }
  };

  const toggleVoiceInput = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotify?.(
        tr(
          'متصفحك لا يدعم الإملاء الصوتي؛ يمكنك كتابة الأمر مباشرة.',
          'Your browser does not support voice dictation; please type your command.'
        )
      );
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = language === 'en' ? 'en-US' : 'ar-OM';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        setListening(false);
        if (transcript.trim()) {
          handleExecuteCommand(transcript);
        }
      };
      rec.onerror = () => {
        setListening(false);
        onNotify?.(
          tr(
            'تعذر التقاط الصوت؛ تأكد من إذن الميكروفون أو اكتب الأمر مباشرة.',
            'Could not capture voice; check microphone permission or type your command.'
          )
        );
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const quickShortcuts: Array<{
    label: string;
    tab: AppGuideNavTab;
    icon: React.ReactNode;
  }> = [
    { label: tr('الألعاب والشطرنج', 'Games & Chess'), tab: 'games', icon: <Gamepad2 className="w-3.5 h-3.5 text-emerald-600" /> },
    { label: tr('التصاميم والعروض', 'Studio & Slides'), tab: 'studio', icon: <Palette className="w-3.5 h-3.5 text-indigo-500" /> },
    { label: tr('الدردشة', 'Chats'), tab: 'chats', icon: <MessageCircle className="w-3.5 h-3.5 text-emerald-600" /> },
    { label: tr('أخبار عُمان', 'Oman News'), tab: 'oman-news', icon: <Newspaper className="w-3.5 h-3.5 text-rose-600" /> },
    { label: tr('دليل التطبيق', 'App Guide'), tab: 'grap-ai', icon: <BookOpen className="w-3.5 h-3.5 text-amber-500" /> },
    { label: tr('حسابي', 'Profile'), tab: 'profile', icon: <UserIcon className="w-3.5 h-3.5 text-slate-600 dark:text-zinc-300" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[86dvh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 bg-gradient-to-l from-emerald-500/10 to-transparent">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-sm font-bold">{tr('المساعد السريع', 'Quick Assistant')}</h3>
                {isPrimaryAdmin(me) ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                    <Crown className="w-3 h-3" />
                    <span>{tr('رئيس التطبيق', 'App Director')}</span>
                  </span>
                ) : me.role === 'assistant_admin' ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                    <ShieldCheck className="w-3 h-3" />
                    <span>{tr('مساعد الرئيس', 'Assistant Admin')}</span>
                  </span>
                ) : null}
                {me.isVerified && (
                  <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {tr('قل أو اكتب أمرك للدخول لأي قسم فوراً', 'Say or type a command to jump to any section')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800 shrink-0"
            aria-label={tr('إغلاق المساعد', 'Close assistant')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1-Tap Quick Navigation Grid */}
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/40">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {quickShortcuts.map((item) => (
              <button
                key={item.tab}
                type="button"
                onClick={() => {
                  onNavigateTab(item.tab);
                  onNotify?.(tr(`تم الدخول إلى ${item.label}`, `Opened ${item.label}`));
                  onClose();
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-emerald-500 text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
            {isAdminOrAssistant(me) && (
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('admin');
                  onNotify?.(tr('تم الدخول إلى لوحة الإدارة', 'Opened Admin Panel'));
                  onClose();
                }}
                className="px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{tr('الإدارة', 'Admin')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Conversation Log */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[210px]">
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${
                turn.sender === 'user' ? 'items-start' : 'items-end'
              }`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                  turn.sender === 'user'
                    ? 'bg-emerald-600 text-white rounded-ts-sm'
                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 border border-slate-200 dark:border-zinc-700 rounded-te-sm'
                }`}
              >
                <p>{turn.text}</p>
                {turn.navTab && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateTab(turn.navTab!);
                      onClose();
                    }}
                    className="mt-2 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <span>{tr(`افتح ${turn.navLabel || 'القسم'}`, `Open ${turn.navLabel || 'section'}`)}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Quick Example Chips */}
        <div className="px-4 py-2 border-t border-slate-100 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            tr('ادخلني إلى الألعاب', 'Open Games'),
            tr('ادخلني إلى التصاميم', 'Open Studio'),
            tr('ادخلني إلى الدردشة', 'Open Chats'),
            tr('ما مواصفات التطبيق؟', 'What are the app features?'),
            tr('كيف يعمل الدخول بكلمة المرور؟', 'How does password unlock work?'),
          ].map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => handleExecuteCommand(ex)}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[11px] font-medium text-slate-700 dark:text-zinc-300 whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <Compass className="w-3 h-3 text-emerald-600" />
              <span>{ex}</span>
            </button>
          ))}
        </div>

        {/* Input Form + Voice Mic */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleExecuteCommand(input);
          }}
          className="p-3 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          {hasSpeechApi && (
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={`min-h-[42px] min-w-[42px] rounded-xl border flex items-center justify-center shrink-0 transition ${
                listening
                  ? 'bg-rose-600 border-rose-600 text-white animate-pulse'
                  : 'border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:border-emerald-500'
              }`}
              title={listening ? tr('إيقاف الاستماع', 'Stop listening') : tr('تكلّم بالأمر صوتياً', 'Speak command')}
              aria-label={listening ? tr('إيقاف الاستماع', 'Stop listening') : tr('تكلّم بالأمر صوتياً', 'Speak command')}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              listening
                ? tr('جاري الاستماع... قل مثلاً: ادخلني إلى الألعاب', 'Listening... say e.g. "Open Games"')
                : tr('اكتب أمرك هنا: مثلاً ادخلني إلى الألعاب...', 'Type your command: e.g. "Open Games"...')
            }
            className="flex-1 h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{tr('تنفيذ', 'Run')}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
