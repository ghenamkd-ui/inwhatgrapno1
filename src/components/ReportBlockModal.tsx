import React, { useState } from 'react';
import { Ban, CheckCircle2, Flag, Loader2, ShieldAlert, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { Conversation, ChatMessage, ModerationReport, User } from '../types';
import { apiRequest } from '../utils/api';
import { Avatar } from './Avatar';

export interface ReportTarget {
  user: User;
  initialKind?: 'report' | 'block';
  contextType: 'user' | 'post' | 'chat';
  contextId?: string;
}

interface ReportBlockModalProps {
  target: ReportTarget | null;
  onClose: () => void;
  onSubmitted: (result: {
    report: ModerationReport;
    blockedUsers?: string[];
    adminConversation?: Conversation;
    adminMessage?: ChatMessage;
  }) => void;
}

export const ReportBlockModal: React.FC<ReportBlockModalProps> = ({
  target,
  onClose,
  onSubmitted,
}) => {
  const { tr } = useLanguage();
  const [kind, setKind] = useState<'report' | 'block'>(target?.initialKind || 'report');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!target) return null;

  const quickReasons = [
    tr('إساءة لفظية أو تنمر', 'Harassment or bullying'),
    tr('محتوى غير لائق أو مخالف', 'Inappropriate or violating content'),
    tr('إزعاج ورسائل متكررة', 'Spam or repeated unwanted messages'),
    tr('انتحال شخصية أو احتيال', 'Impersonation or scam'),
    tr('غش أو مخالفة في المسابقات', 'Cheating or contest violation'),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = reason.trim();
    if (clean.length < 3) {
      setError(
        tr(
          'يرجى كتابة سبب الإبلاغ أو الحظر (3 أحرف على الأقل) ليصل لإدارة التطبيق.',
          'Please enter a reason (at least 3 characters) to send to app moderation.'
        )
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        report: ModerationReport;
        blockedUsers?: string[];
        adminConversation?: Conversation;
        adminMessage?: ChatMessage;
      }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId: target.user.id,
          kind,
          reason: clean,
          contextType: target.contextType,
          contextId: target.contextId,
        }),
      });
      setDone(true);
      onSubmitted(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('تعذر إرسال الطلب حالياً.', 'Unable to submit request right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold flex items-center gap-2 text-rose-600 dark:text-rose-400">
            <ShieldAlert className="w-5 h-5" />
            <span>{tr('إبلاغ أو طلب حظر لإدارة التطبيق', 'Report or block request to admin')}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
            aria-label={tr('إغلاق', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Target user summary */}
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 flex items-center gap-3">
          <Avatar src={target.user.avatarUrl} name={target.user.fullName} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{target.user.fullName}</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400" dir="ltr">
              @{target.user.username}
            </p>
          </div>
        </div>

        {done ? (
          <div className="space-y-4 py-2 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {kind === 'block'
                  ? tr('تم إرسال طلب الحظر وإبلاغ المدير مع السبب بنجاح', 'Block request & report with reason sent successfully')
                  : tr('تم إرسال البلاغ مع السبب إلى مدير التطبيق بنجاح', 'Report with reason sent to app admin')}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                {tr(
                  'وصلت رسالة مباشرة إلى حساب إدارة التطبيق متضمنة اسم الحساب والسبب لاتخاذ الإجراء المناسب فوراً.',
                  'A direct notice has been delivered to app moderation including the account and reason.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
            >
              {tr('إغلاق', 'Close')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
              <button
                type="button"
                onClick={() => setKind('report')}
                className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  kind === 'report'
                    ? 'bg-white dark:bg-zinc-900 text-amber-600 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{tr('إبلاغ مع السبب', 'Report with reason')}</span>
              </button>
              <button
                type="button"
                onClick={() => setKind('block')}
                className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  kind === 'block'
                    ? 'bg-white dark:bg-zinc-900 text-rose-600 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                <span>{tr('حظر وإبلاغ المدير', 'Block & notify admin')}</span>
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300">
                {tr('اختر سبباً سريعاً أو اكتب السبب بالتفصيل:', 'Choose a quick reason or describe details:')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickReasons.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => setReason(qr)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                      reason === qr
                        ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        : 'border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-slate-300'
                    }`}
                  >
                    {qr}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={tr('اكتب سبب البلاغ أو طلب الحظر بوضوح ليصل لمدير التطبيق...', 'Clearly describe your report or block reason...')}
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                {tr('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {kind === 'block'
                    ? tr('إرسال طلب الحظر والسبب', 'Send block request')
                    : tr('إرسال البلاغ للمدير', 'Submit report')}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
