import React, { useState } from 'react';
import omanFlagImg from '../assets/images/oman_flag_emblem_1797612220962.jpg';
import { useLanguage } from '../contexts/LanguageContext';

interface CreatorCopyrightBannerProps {
  variant?: 'hero' | 'compact' | 'footer';
  className?: string;
}

const OmanFlagFallback: React.FC<{ className?: string }> = ({ className = 'w-12 h-8' }) => (
  <svg
    viewBox="0 0 600 400"
    className={`${className} rounded-md shrink-0 ring-1 ring-black/10 dark:ring-white/15`}
    role="img"
    aria-label="علم سلطنة عُمان"
  >
    <rect x="0" y="0" width="600" height="400" fill="#db161b" />
    <rect x="180" y="0" width="420" height="133.3" fill="#ffffff" />
    <rect x="180" y="133.3" width="420" height="133.4" fill="#db161b" />
    <rect x="180" y="266.7" width="420" height="133.3" fill="#008000" />
    <g transform="translate(90 88) scale(0.9)" stroke="#ffffff" strokeWidth="6" fill="none" strokeLinecap="round">
      <line x1="-26" y1="36" x2="26" y2="-28" />
      <line x1="26" y1="36" x2="-26" y2="-28" />
      <path d="M-22 10 Q0 28 22 4" strokeWidth="9" />
      <line x1="-30" y1="2" x2="30" y2="2" strokeWidth="5" />
    </g>
  </svg>
);

const OmanFlag: React.FC<{ size: 'lg' | 'md' | 'sm' }> = ({ size }) => {
  const [failed, setFailed] = useState(false);
  const { tr } = useLanguage();
  const dims =
    size === 'lg'
      ? 'w-16 h-11 sm:w-[74px] sm:h-[50px]'
      : size === 'md'
        ? 'w-11 h-7 sm:w-12 sm:h-8'
        : 'w-7 h-[18px]';

  if (failed) {
    return <OmanFlagFallback className={dims} />;
  }

  return (
    <img
      src={omanFlagImg}
      alt={tr('علم سلطنة عُمان', 'Flag of the Sultanate of Oman')}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dims} object-cover rounded-md shrink-0 shadow-xs ring-1 ring-black/15 dark:ring-white/20`}
    />
  );
};

export const CreatorCopyrightBanner: React.FC<CreatorCopyrightBannerProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { tr } = useLanguage();

  if (variant === 'hero') {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs ${className}`}
        role="region"
        aria-label={tr('صاحب التطبيق', 'App Owner')}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <OmanFlag size="lg" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {tr('صاحب التطبيق: عمر بن أحمد الذهلي', 'App Owner: Omar bin Ahmed Al-Dhahli')}
              </p>
              <p className="text-[11px] sm:text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {tr('سلطنة عُمان', 'Sultanate of Oman')}
              </p>
            </div>
          </div>
        </div>
        <div className="h-[3px] w-full flex" aria-hidden="true">
          <div className="flex-1 bg-rose-600" />
          <div className="flex-1 bg-slate-100 dark:bg-zinc-300" />
          <div className="flex-1 bg-emerald-600" />
        </div>
      </div>
    );
  }

  if (variant === 'footer') {
    return (
      <footer
        className={`w-full py-3.5 px-4 text-center ${className}`}
        aria-label={tr('صاحب التطبيق', 'App Owner')}
      >
        <div className="inline-flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-600 dark:text-zinc-300">
          <OmanFlag size="sm" />
          <span className="font-semibold text-slate-800 dark:text-zinc-100">
            {tr('صاحب التطبيق: عمر بن أحمد الذهلي', 'App Owner: Omar bin Ahmed Al-Dhahli')}
          </span>
          <span className="text-slate-400 dark:text-zinc-500" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-500 dark:text-zinc-400">
            {tr('سلطنة عُمان', 'Sultanate of Oman')}
          </span>
        </div>
      </footer>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 px-3.5 py-2.5 flex items-center gap-3 ${className}`}
      role="region"
      aria-label={tr('صاحب التطبيق', 'App Owner')}
    >
      <OmanFlag size="md" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
          {tr('صاحب التطبيق: عمر بن أحمد الذهلي', 'App Owner: Omar bin Ahmed Al-Dhahli')}
        </p>
        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
          {tr('سلطنة عُمان', 'Sultanate of Oman')}
        </p>
      </div>
    </div>
  );
};
