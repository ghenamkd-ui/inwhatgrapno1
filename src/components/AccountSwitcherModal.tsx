import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { User } from '../types';
import type { SavedAccountSession } from '../utils/api';
import { apiRequest } from '../utils/api';
import { Avatar, UserBadges } from './Avatar';

interface AccountSwitcherModalProps {
  activeUser: User;
  savedAccounts: SavedAccountSession[];
  switchingAccountId: string | null;
  onClose: () => void;
  onSwitchAccount: (account: SavedAccountSession) => Promise<void>;
  onRemoveAccount: (account: SavedAccountSession) => void;
  onAddedAccount: (token: string, user: User) => Promise<void>;
}

type AddMode = 'login' | 'register';

export const AccountSwitcherModal: React.FC<AccountSwitcherModalProps> = ({
  activeUser,
  savedAccounts,
  switchingAccountId,
  onClose,
  onSwitchAccount,
  onRemoveAccount,
  onAddedAccount,
}) => {
  const { tr } = useLanguage();
  const [showAddForm, setShowAddForm] = useState(savedAccounts.length <= 1);
  const [addMode, setAddMode] = useState<AddMode>('login');

  const [identifier, setIdentifier] = useState('');
  const [contact, setContact] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (addMode === 'login') {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: identifier.trim(), password }),
        });
        if (!res?.token || !res?.user?.id) {
          throw new Error(tr('تعذر استلام بيانات الحساب من الخادم.', 'Could not receive account data from server.'));
        }
        await onAddedAccount(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            contact: contact.trim(),
            fullName: fullName.trim(),
            username: username.trim(),
            password,
          }),
        });
        if (!res?.token || !res?.user?.id) {
          throw new Error(tr('تعذر استلام بيانات الحساب من الخادم.', 'Could not receive account data from server.'));
        }
        await onAddedAccount(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('تعذر إضافة الحساب.', 'Could not add account.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {tr('تبديل الحساب أو إضافة حساب', 'Switch or add account')}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {tr('انتقل بين حساباتك بضغطة واحدة', 'Switch between your accounts with one tap')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 transition"
            aria-label={tr('إغلاق', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Saved Accounts List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
              {tr(`الحسابات المسجّلة على هذا الجهاز (${savedAccounts.length})`, `Signed-in accounts on this device (${savedAccounts.length})`)}
            </span>
          </div>

          <div className="space-y-2">
            {savedAccounts.map((acc) => {
              const isCurrent = acc.id === activeUser.id;
              const isSwitching = switchingAccountId === acc.id;

              return (
                <div
                  key={acc.id}
                  className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition ${
                    isCurrent
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/40 hover:border-slate-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isCurrent || Boolean(switchingAccountId)}
                    onClick={() => onSwitchAccount(acc)}
                    className="flex-1 min-w-0 flex items-center gap-3 text-start disabled:cursor-default"
                  >
                    <Avatar src={acc.avatarUrl} name={acc.fullName} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {acc.fullName}
                        </span>
                        <UserBadges
                          isVerified={acc.isVerified}
                          isAdmin={acc.role === 'admin'}
                          isAssistantAdmin={acc.role === 'assistant_admin'}
                        />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 truncate" dir="ltr">
                        @{acc.username}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{tr('نشط', 'Active')}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(switchingAccountId)}
                        onClick={() => onSwitchAccount(acc)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 transition"
                      >
                        {isSwitching && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{isSwitching ? tr('جاري التبديل...', 'Switching...') : tr('تبديل', 'Switch')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(switchingAccountId)}
                      onClick={() => onRemoveAccount(acc)}
                      title={isCurrent ? tr('تسجيل الخروج من هذا الحساب', 'Sign out of this account') : tr('إزالة الحساب من هذا الجهاز', 'Remove account from this device')}
                      aria-label={isCurrent ? tr('تسجيل الخروج', 'Sign out') : tr('إزالة الحساب', 'Remove account')}
                      className="w-8 h-8 rounded-xl border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                    >
                      {isCurrent ? <LogOut className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Toggle Add Another Account */}
        <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 space-y-3">
          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setError(null);
            }}
            className="w-full py-2.5 px-4 rounded-2xl border border-dashed border-emerald-400 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition"
          >
            <UserPlus className="w-4 h-4" />
            <span>
              {showAddForm
                ? tr('إخفاء نموذج إضافة حساب آخر', 'Hide add account form')
                : tr('إضافة حساب آخر (دخول أو حساب جديد)', 'Add another account (login or sign up)')}
            </span>
          </button>

          {showAddForm && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200 dark:border-zinc-700/80 space-y-3.5">
              {/* Segmented Tabs */}
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-zinc-900 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAddMode('login');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-2.5 text-xs font-semibold rounded-lg transition ${
                    addMode === 'login'
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tr('تسجيل دخول لحساب موجود', 'Log in to existing account')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddMode('register');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-2.5 text-xs font-semibold rounded-lg transition ${
                    addMode === 'register'
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tr('إنشاء حساب جديد', 'Create new account')}
                </button>
              </div>

              {error && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <form onSubmit={handleAddSubmit} className="space-y-3">
                {addMode === 'login' ? (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                      {tr('اسم المستخدم، البريد أو الهاتف', 'Username, email, or phone')}
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={tr('username أو البريد الإلكتروني', 'username or email')}
                        className="w-full h-10 ps-9 pe-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                        {tr('رقم الهاتف أو البريد الإلكتروني', 'Phone number or email')}
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={contact}
                          onChange={(e) => setContact(e.target.value)}
                          placeholder={tr('name@example.com أو +968...', 'name@example.com or +1...')}
                          className="w-full h-10 ps-9 pe-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                        {tr('الاسم الكامل', 'Full name')}
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={tr('مثال: سالم الحارثي', 'e.g. Alex Carter')}
                        className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                        {tr('اسم المستخدم (بالإنجليزية)', 'Username (English letters)')}
                      </label>
                      <div className="relative" dir="ltr">
                        <span className="text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2">@</span>
                        <input
                          type="text"
                          required
                          value={username}
                          onChange={(e) =>
                            setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))
                          }
                          placeholder="username"
                          className="w-full h-10 pl-7 pr-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                    {tr('كلمة المرور', 'Password')}{' '}
                    {addMode === 'register' ? tr('(6 أحرف فأكثر)', '(6+ characters)') : ''}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={addMode === 'register' ? 6 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-10 ps-9 pe-9 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((s) => !s)}
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label={tr('إظهار كلمة المرور', 'Show password')}
                    >
                      {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {submitting
                      ? tr('جاري إضافة الحساب...', 'Adding account...')
                      : addMode === 'login'
                        ? tr('إضافة الحساب والتبديل إليه', 'Add & switch to account')
                        : tr('إنشاء الحساب الجديد والتبديل إليه', 'Create & switch to account')}
                  </span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
