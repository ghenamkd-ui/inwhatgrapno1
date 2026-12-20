import React, { useMemo, useState } from 'react';
import { Check, Loader2, Search, Star, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { User } from '../types';
import { apiRequest } from '../utils/api';
import { Avatar, UserBadges } from './Avatar';

interface CloseFriendsModalProps {
  me: User;
  users: User[];
  onClose: () => void;
  onUpdatedMe: (user: User) => void;
}

export const CloseFriendsModal: React.FC<CloseFriendsModalProps> = ({
  me,
  users,
  onClose,
  onUpdatedMe,
}) => {
  const { language, tr } = useLanguage();
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    Array.isArray(me.closeFriendIds) ? me.closeFriendIds : []
  );
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => u.id !== me.id && !u.isSuspended)
      .filter((u) => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aSelected = selectedIds.includes(a.id) ? 0 : 1;
        const bSelected = selectedIds.includes(b.id) ? 0 : 1;
        if (aSelected !== bSelected) return aSelected - bSelected;
        return a.fullName.localeCompare(b.fullName, language === 'en' ? 'en' : 'ar');
      });
  }, [users, me.id, search, selectedIds, language]);

  const toggleFriend = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ user: User }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ closeFriendIds: selectedIds }),
      });
      onUpdatedMe(res.user);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('تعذر حفظ قائمة الأصدقاء المقربين.', 'Could not save Close Friends list.')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl sm:rounded-3xl shadow-xl flex flex-col max-h-[85dvh] overflow-hidden">
        <div className="shrink-0 px-4 py-3.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Star className="w-4 h-4 fill-emerald-500 text-emerald-500" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {tr('الأصدقاء المقربون', 'Close Friends')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {tr(
                  `المحددون فقط يشاهدون قصصك الخاصة (${selectedIds.length})`,
                  `Only selected people see your close friends stories (${selectedIds.length})`
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
            aria-label={tr('إغلاق', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-slate-100 dark:border-zinc-800 space-y-2">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr('ابحث عن صديق بالاسم أو المعرف...', 'Search by name or @username...')}
              className="w-full h-10 ps-9 pe-3 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {candidates.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-zinc-400">
              {tr('لا يوجد أعضاء مطابقون.', 'No matching users found.')}
            </div>
          ) : (
            candidates.map((u) => {
              const checked = selectedIds.includes(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleFriend(u.id)}
                  className={`w-full p-2.5 rounded-2xl flex items-center justify-between gap-3 text-start transition border ${
                    checked
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={u.avatarUrl} name={u.fullName} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate flex items-center gap-1">
                        <span className="truncate">{u.fullName}</span>
                        <UserBadges
                          isVerified={u.isVerified}
                          isAdmin={u.role === 'admin'}
                          isAssistantAdmin={u.role === 'assistant_admin'}
                        />
                      </p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 truncate" dir="ltr">
                        @{u.username}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition ${
                      checked
                        ? 'bg-emerald-600 text-white'
                        : 'border-2 border-slate-300 dark:border-zinc-600'
                    }`}
                  >
                    {checked && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 bg-white dark:bg-zinc-900">
          {selectedIds.length > 0 ? (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
            >
              {tr('إزالة الكل', 'Clear all')}
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              {tr('اختر أصدقاءك المقربين', 'Choose your close friends')}
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              {tr('إلغاء', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="min-h-[38px] px-5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{saving ? tr('جاري الحفظ...', 'Saving...') : tr('حفظ القائمة', 'Save list')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
