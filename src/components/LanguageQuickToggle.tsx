import React from 'react';
import { Globe } from 'lucide-react';
import { type AppLanguage, useLanguage } from '../contexts/LanguageContext';

interface LanguageQuickToggleProps {
  compact?: boolean;
  onSwitched?: (next: AppLanguage) => void;
}

export const LanguageQuickToggle: React.FC<LanguageQuickToggleProps> = ({
  compact = false,
  onSwitched,
}) => {
  const { language, setPreference, tr } = useLanguage();
  const nextLang: AppLanguage = language === 'ar' ? 'en' : 'ar';
  const label = language === 'ar' ? 'English' : 'عربي';

  const handleClick = () => {
    setPreference(nextLang);
    onSwitched?.(nextLang);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`min-h-[38px] ${
        compact ? 'px-2 text-[11px]' : 'px-2.5 text-xs'
      } rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 font-bold whitespace-nowrap shrink-0 transition`}
      title={tr('التبديل إلى اللغة الإنجليزية', 'Switch to Arabic')}
      aria-label={tr('التبديل إلى اللغة الإنجليزية', 'Switch to Arabic')}
    >
      <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
      <span lang={nextLang} dir={nextLang === 'ar' ? 'rtl' : 'ltr'}>
        {label}
      </span>
    </button>
  );
};
