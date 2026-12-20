import type { User, UserRole } from '../types';

export function getAppLanguage(): 'ar' | 'en' {
  if (typeof document !== 'undefined') {
    const docLang = document.documentElement?.getAttribute('data-app-lang') || document.documentElement?.lang;
    if (docLang === 'en') return 'en';
    if (docLang === 'ar') return 'ar';
  }
  if (typeof navigator !== 'undefined') {
    const first = (navigator.languages?.[0] || navigator.language || '').toLowerCase();
    if (first.startsWith('ar')) return 'ar';
    if (first) return 'en';
  }
  return 'ar';
}

function l(ar: string, en: string): string {
  return getAppLanguage() === 'en' ? en : ar;
}

const LEGACY_KEYS_TO_PURGE = [
  'inwhatgrap_auth_token',
  'inwhatgrap_saved_accounts',
  'inwhatgrap_quick_lock_session',
  'inwhatgrap_biometric_accounts',
];

function purgeLegacyPersistentAuthKeys(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    for (const key of LEGACY_KEYS_TO_PURGE) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage privacy restrictions
  }
}

purgeLegacyPersistentAuthKeys();

const ADMIN_REDIRECT_VAULT_KEY = 'inwhatgrap_admin_redirect_vault';

export interface AdminRedirectVault {
  enabled: boolean;
  targetUrl: string;
  message: string;
  autoRedirect: boolean;
  updatedAt: number;
}

export function saveAdminRedirectVault(state: {
  enabled: boolean;
  targetUrl: string;
  message: string;
  autoRedirect: boolean;
  updatedAt?: number;
}): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const safeUrl = getSafeExternalHttpUrl(state.targetUrl);
    if (!safeUrl) {
      window.localStorage.removeItem(ADMIN_REDIRECT_VAULT_KEY);
      return;
    }
    const payload: AdminRedirectVault = {
      enabled: Boolean(state.enabled),
      targetUrl: safeUrl,
      message: (state.message || '').trim().slice(0, 300),
      autoRedirect: Boolean(state.autoRedirect),
      updatedAt: typeof state.updatedAt === 'number' ? state.updatedAt : Date.now(),
    };
    window.localStorage.setItem(ADMIN_REDIRECT_VAULT_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export function loadAdminRedirectVault(): AdminRedirectVault | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ADMIN_REDIRECT_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AdminRedirectVault>;
    const safeUrl = getSafeExternalHttpUrl(parsed?.targetUrl || '');
    if (!safeUrl) return null;
    return {
      enabled: Boolean(parsed?.enabled),
      targetUrl: safeUrl,
      message: typeof parsed?.message === 'string' ? parsed.message.trim().slice(0, 300) : '',
      autoRedirect: Boolean(parsed?.autoRedirect),
      updatedAt: typeof parsed?.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearAdminRedirectVault(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(ADMIN_REDIRECT_VAULT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isPrimaryAdmin(user?: { role?: UserRole } | null): boolean {
  return user?.role === 'admin';
}

export function isAdminOrAssistant(user?: { role?: UserRole } | null): boolean {
  return user?.role === 'admin' || user?.role === 'assistant_admin';
}

export function getSafeExternalHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getDisplayedFollowersCount(
  user?: Pick<User, 'followers' | 'followerBoost'> | null
): number {
  if (!user) return 0;
  const realCount = Array.isArray(user.followers) ? user.followers.length : 0;
  const boost =
    typeof user.followerBoost === 'number' && Number.isFinite(user.followerBoost)
      ? Math.max(0, Math.floor(user.followerBoost))
      : 0;
  return realCount + boost;
}

export function getDisplayedFollowingCount(
  user?: Pick<User, 'following' | 'followingBoost'> | null
): number {
  if (!user) return 0;
  const realCount = Array.isArray(user.following) ? user.following.length : 0;
  const boost =
    typeof user.followingBoost === 'number' && Number.isFinite(user.followingBoost)
      ? Math.max(0, Math.floor(user.followingBoost))
      : 0;
  return realCount + boost;
}

export interface SavedAccountSession {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  role: UserRole;
  isVerified: boolean;
  token: string;
  lastUsedAt: number;
}

// Strict in-memory token and session list (never persisted to localStorage so every reopen asks for password)
let authToken: string | null = null;
let inMemorySavedAccounts: SavedAccountSession[] = [];

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function getSavedAccounts(): SavedAccountSession[] {
  return [...inMemorySavedAccounts].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
}

export function upsertSavedAccount(
  user: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
    role: UserRole;
    isVerified: boolean;
  } | null | undefined,
  token: string
): SavedAccountSession[] {
  if (!user?.id || !token || !token.trim()) return getSavedAccounts();
  const current = inMemorySavedAccounts.filter((acc) => acc.id !== user.id);
  const next: SavedAccountSession = {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl || '',
    role: user.role,
    isVerified: Boolean(user.isVerified),
    token: token.trim(),
    lastUsedAt: Date.now(),
  };
  inMemorySavedAccounts = [next, ...current].sort(
    (a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0)
  );
  return getSavedAccounts();
}

export function updateSavedAccountUser(
  user: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
    role: UserRole;
    isVerified: boolean;
  } | null | undefined
): SavedAccountSession[] {
  if (!user?.id) return getSavedAccounts();
  inMemorySavedAccounts = inMemorySavedAccounts.map((acc) =>
    acc.id === user.id
      ? {
          ...acc,
          username: user.username,
          fullName: user.fullName,
          avatarUrl: user.avatarUrl || '',
          role: user.role,
          isVerified: Boolean(user.isVerified),
        }
      : acc
  );
  return getSavedAccounts();
}

export function removeSavedAccount(userId: string): SavedAccountSession[] {
  inMemorySavedAccounts = inMemorySavedAccounts.filter((acc) => acc.id !== userId);
  return getSavedAccounts();
}

export function clearInMemorySavedAccounts(): SavedAccountSession[] {
  inMemorySavedAccounts = [];
  return [];
}

export class ApiError extends Error {
  status: number;
  maintenance?: boolean;
  constructor(message: string, status: number, maintenance?: boolean) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.maintenance = maintenance;
  }
}

function extractHtmlTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return '';
  return match[1].replace(/\s+/g, ' ').trim().slice(0, 70);
}

function isProxyAuthHtmlOrRedirect(res: Response, bodyText: string): boolean {
  if (
    res.redirected &&
    /accounts\.google\.com|aistudio\.google\.com|\/_?auth|signin|login/i.test(res.url || '')
  ) {
    return true;
  }
  return /accounts\.google\.com|ServiceLogin|Sign in - Google Accounts|تسجيل الدخول - حسابات Google/i.test(
    bodyText
  );
}

function emitNetworkStatus(online: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(online ? 'inwhatgrap:network-online' : 'inwhatgrap:network-offline')
  );
}

async function waitForBackendHealth(maxWaitMs = 14000): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return false;
    }
    try {
      const probe = await fetch('/api/health', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const ct = (probe.headers.get('content-type') || '').toLowerCase();
      if (probe.ok && ct.includes('application/json')) {
        emitNetworkStatus(true);
        return true;
      }
      if (isProxyAuthHtmlOrRedirect(probe, '')) {
        return false;
      }
    } catch {
      // keep waiting until maxWaitMs
    }
    await new Promise((r) => setTimeout(r, 900));
  }
  return false;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    emitNetworkStatus(false);
    throw new ApiError(
      l('أنت غير متصل بالإنترنت حالياً.', 'You are currently offline.'),
      0
    );
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('X-App-Lang')) {
    headers.set('X-App-Lang', getAppLanguage());
  }
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const retryDelaysMs = isGet ? [800, 1400, 2000, 2600] : [1200, 2200];
  const maxAttempts = retryDelaysMs.length + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      emitNetworkStatus(false);
      throw new ApiError(
        l('أنت غير متصل بالإنترنت حالياً.', 'You are currently offline.'),
        0
      );
    }
    const canRetry = attempt < retryDelaysMs.length;
    const retryWaitMs = retryDelaysMs[attempt] || 1200;
    const timeoutController = !options.signal ? new AbortController() : null;
    const timeoutHandle = timeoutController
      ? setTimeout(() => timeoutController.abort(), url.includes('/api/upload') ? 60_000 : 40_000)
      : null;

    let res: Response;
    try {
      res = await fetch(url, {
        ...options,
        headers,
        cache: options.cache ?? 'no-store',
        credentials: options.credentials ?? 'same-origin',
        signal: options.signal ?? timeoutController?.signal,
      });
    } catch (err) {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        emitNetworkStatus(false);
        throw new ApiError(
          l('أنت غير متصل بالإنترنت حالياً.', 'You are currently offline.'),
          0
        );
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new ApiError(
          l(
            'استغرق الخادم وقتاً أطول من المعتاد؛ يرجى المحاولة مرة أخرى.',
            'The server took longer than usual; please try again.'
          ),
          0
        );
      }
      if (canRetry) {
        const recovered = await waitForBackendHealth(isGet ? 6000 : 5000);
        if (recovered || (isGet && (typeof navigator === 'undefined' || navigator.onLine !== false))) {
          continue;
        }
      }
      emitNetworkStatus(false);
      throw new ApiError(
        l(
          'تعذر الاتصال بالخادم حالياً، يرجى التحقق من الاتصال أو إعادة المحاولة.',
          'Unable to reach the server right now. Please check your connection and try again.'
        ),
        0
      );
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }

    emitNetworkStatus(true);

    if (res.status === 204) {
      return {} as T;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    let rawText = '';
    try {
      rawText = await res.text();
    } catch {
      if (isGet && canRetry) {
        await new Promise((r) => setTimeout(r, retryWaitMs));
        continue;
      }
      throw new Error(
        l(
          'تعذر قراءة استجابة الخادم، يرجى المحاولة مرة أخرى.',
          'Could not read server response. Please try again.'
        )
      );
    }

    const trimmed = rawText.trim();
    const looksLikeHtml =
      contentType.includes('text/html') ||
      /^<!doctype\s+html/i.test(trimmed) ||
      /^<html[\s>]/i.test(trimmed);

    let data: unknown = null;
    let parseFailed = false;
    if (trimmed.length > 0 && !looksLikeHtml) {
      try {
        data = JSON.parse(trimmed);
      } catch {
        parseFailed = true;
      }
    } else if (trimmed.length === 0) {
      data = {};
    } else {
      parseFailed = true;
    }

    if (!res.ok) {
      const hasBackendJsonError =
        !looksLikeHtml &&
        !parseFailed &&
        data !== null &&
        typeof data === 'object' &&
        'error' in data &&
        typeof (data as { error?: unknown }).error === 'string';
      if (
        !hasBackendJsonError &&
        canRetry &&
        (res.status === 502 || res.status === 503 || res.status === 504)
      ) {
        const backendReady = await waitForBackendHealth(14000);
        if (backendReady) {
          continue;
        }
        await new Promise((r) => setTimeout(r, retryWaitMs));
        continue;
      }
      const isMaintenanceError = Boolean(
        !looksLikeHtml &&
          !parseFailed &&
          data !== null &&
          typeof data === 'object' &&
          'maintenance' in data &&
          (data as { maintenance?: unknown }).maintenance === true
      );
      const errMsg =
        hasBackendJsonError
          ? (data as { error: string }).error
          : res.status === 413
            ? l(
                'حجم الملف أو البيانات المرسلة أكبر من الحد المسموح.',
                'The uploaded file or payload is too large.'
              )
            : res.status >= 500
              ? l(
                  'الخادم قيد التحديث أو مشغول مؤقتاً، يرجى المحاولة بعد لحظات.',
                  'The server is updating or temporarily busy. Please try again in a moment.'
                )
              : l('حدث خطأ أثناء الاتصال بالخادم.', 'An error occurred while contacting the server.');
      throw new ApiError(errMsg, res.status, isMaintenanceError);
    }

    if (looksLikeHtml) {
      const isAuthRedirect = isProxyAuthHtmlOrRedirect(res, trimmed);
      if (!isAuthRedirect && canRetry) {
        const backendHealthy = await waitForBackendHealth(12000);
        if (backendHealthy) {
          continue;
        }
        if (isGet) {
          await new Promise((r) => setTimeout(r, retryWaitMs));
          continue;
        }
      }
      const title = extractHtmlTitle(trimmed);
      const isStandalone =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(display-mode: standalone)').matches ||
          (window.navigator as { standalone?: boolean }).standalone === true);
      const diag = [
        `HTTP ${res.status}`,
        res.redirected ? 'redirect' : '',
        title ? title : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (isAuthRedirect) {
        throw new Error(
          isStandalone
            ? l(
                `انتهت جلسة الدخول الخاصة بـ Google في التطبيق المثبّت؛ افتح رابط التطبيق من Google AI Studio لتجديد الجلسة ثم عد إلى هنا. (${diag})`,
                `Your Google sign-in session expired in the installed app; open the app link from Google AI Studio to refresh and return. (${diag})`
              )
            : l(
                `انتهت جلسة المعاينة في Google AI Studio؛ أعد تحميل الصفحة من المتصفح ثم حاول مجدداً. (${diag})`,
                `Your Google AI Studio preview session expired; reload the page and try again. (${diag})`
              )
        );
      }
      throw new Error(
        l(
          `انتهت مهلة جلسة المعاينة أو أن الخادم كان يعيد التشغيل؛ أعد تحميل الصفحة (أو افتح الرابط من Google AI Studio إذا كنت تستخدم التطبيق المثبت) ثم حاول مجدداً. (${diag})`,
          `The preview session timed out or the server restarted; reload the page and try again. (${diag})`
        )
      );
    }

    if (parseFailed || data === null || typeof data !== 'object') {
      throw new Error(
        l(
          'تعذر قراءة استجابة الخادم، يرجى المحاولة مرة أخرى.',
          'Could not parse server response. Please try again.'
        )
      );
    }

    return data as T;
  }

  throw new Error('تعذر قراءة استجابة الخادم، يرجى المحاولة مرة أخرى.');
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الملف.'));
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(file: File): Promise<string> {
  const rawDataUrl = await fileToDataUrl(file);
  if (file.type === 'image/gif' || file.size <= 1.6 * 1024 * 1024) {
    return rawDataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export async function uploadDataUrl(
  dataUrl: string
): Promise<{ url: string; mediaType: 'image' | 'video' | 'audio' }> {
  return apiRequest('/api/upload', {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
}

export async function uploadMediaFile(
  file: File
): Promise<{ url: string; mediaType: 'image' | 'video' | 'audio' }> {
  const dataUrl = file.type.startsWith('image/')
    ? await compressImageIfNeeded(file)
    : await fileToDataUrl(file);
  return uploadDataUrl(dataUrl);
}

export async function uploadAudioBlob(blob: Blob): Promise<{ url: string; mediaType: 'audio' }> {
  const baseMime = (blob.type || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
  const safeMime =
    baseMime === 'audio/mp4' ||
    baseMime === 'audio/ogg' ||
    baseMime === 'audio/mpeg' ||
    baseMime === 'audio/wav' ||
    baseMime === 'audio/aac' ||
    baseMime === 'audio/x-m4a'
      ? baseMime
      : 'audio/webm';
  const ext =
    safeMime === 'audio/mp4' || safeMime === 'audio/x-m4a'
      ? 'm4a'
      : safeMime === 'audio/ogg'
        ? 'ogg'
        : safeMime === 'audio/mpeg'
          ? 'mp3'
          : safeMime === 'audio/wav'
            ? 'wav'
            : safeMime === 'audio/aac'
              ? 'aac'
              : 'webm';
  const file = new File([blob], `voice-clip.${ext}`, { type: safeMime });
  const dataUrl = await fileToDataUrl(file);
  return apiRequest('/api/upload', {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
}

export function formatRelativeTime(ts: number, lang?: 'ar' | 'en'): string {
  const activeLang = lang ?? getAppLanguage();
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (activeLang === 'en') {
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  if (mins < 1) return 'الآن';
  if (mins < 60) return `منذ ${mins} د`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} س`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `منذ ${days} ي`;
  return new Date(ts).toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatUserActivityText(
  user: Pick<User, 'id' | 'showActivityStatus' | 'lastActiveAt'> | null | undefined,
  onlineUserIds: string[],
  lang?: 'ar' | 'en'
): { isOnline: boolean; label: string } {
  const activeLang = lang ?? getAppLanguage();
  if (!user || user.showActivityStatus === false) {
    return { isOnline: false, label: '' };
  }
  if (onlineUserIds.includes(user.id)) {
    return { isOnline: true, label: activeLang === 'en' ? 'Active now' : 'نشط الآن' };
  }
  if (typeof user.lastActiveAt === 'number' && user.lastActiveAt > 0) {
    const diff = Math.max(0, Date.now() - user.lastActiveAt);
    const mins = Math.floor(diff / 60000);
    if (activeLang === 'en') {
      if (mins < 1) return { isOnline: false, label: 'Active moments ago' };
      if (mins < 60) return { isOnline: false, label: `Active ${mins}m ago` };
      const hours = Math.floor(mins / 60);
      if (hours < 24) return { isOnline: false, label: `Active ${hours}h ago` };
      const days = Math.floor(hours / 24);
      if (days < 7) return { isOnline: false, label: `Active ${days}d ago` };
      return {
        isOnline: false,
        label: `Last active ${new Date(user.lastActiveAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        })}`,
      };
    }
    if (mins < 1) return { isOnline: false, label: 'كان نشطاً منذ لحظات' };
    if (mins < 60) return { isOnline: false, label: `كان نشطاً منذ ${mins} د` };
    const hours = Math.floor(mins / 60);
    if (hours < 24) return { isOnline: false, label: `كان نشطاً منذ ${hours} س` };
    const days = Math.floor(hours / 24);
    if (days < 7) return { isOnline: false, label: `كان نشطاً منذ ${days} ي` };
    return {
      isOnline: false,
      label: `كان نشطاً في ${new Date(user.lastActiveAt).toLocaleDateString('ar-EG', {
        month: 'short',
        day: 'numeric',
      })}`,
    };
  }
  return { isOnline: false, label: '' };
}
