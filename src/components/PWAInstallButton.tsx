import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { tr } = useLanguage();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{tr('تثبيت التطبيق', 'Install app')}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 transition whitespace-nowrap shrink-0"
      >
        <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
        <span>{tr('تثبيت الاختصار', 'Install shortcut')}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {tr('تثبيت اختصار التطبيق على شاشتك', 'Add app shortcut to your home screen')}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                {tr(
                  '1. افتح رابط التطبيق في متصفح Safari. 2. اضغط زر المشاركة (Share) ثم اختر إضافة إلى الشاشة الرئيسية (Add to Home Screen). 3. سجّل الدخول مرة واحدة للمتابعة بسهولة.',
                  '1. Open the app link in Safari. 2. Tap the Share button and choose Add to Home Screen. 3. Sign in once to access your account quickly.'
                )}
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                {tr(
                  '1. افتح رابط التطبيق في متصفح Chrome أو Edge. 2. من قائمة المتصفح (⋮) اختر تثبيت التطبيق (Install app) أو إضافة إلى الشاشة الرئيسية. 3. افتح التطبيق مباشرة من شاشتك.',
                  '1. Open the app link in Chrome or Edge. 2. From the browser menu (⋮), choose Install app or Add to Home Screen. 3. Launch the app directly from your home screen.'
                )}
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              {tr('فهمت', 'Got it')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
