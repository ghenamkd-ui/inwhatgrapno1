import type { User, UserRole } from '../types';

const REMEMBERED_USER_STORAGE_KEY = 'inwhatgrap_remembered_user';

export interface RememberedAccountProfile {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  role: UserRole;
  isVerified: boolean;
  savedAt: number;
}

export function getRememberedUser(): RememberedAccountProfile | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(REMEMBERED_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedAccountProfile>;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.username !== 'string') {
      return null;
    }
    const role: UserRole =
      parsed.role === 'admin' || parsed.role === 'assistant_admin' ? parsed.role : 'user';
    return {
      id: parsed.id,
      username: parsed.username,
      fullName: typeof parsed.fullName === 'string' && parsed.fullName ? parsed.fullName : parsed.username,
      avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : '',
      role,
      isVerified: Boolean(parsed.isVerified),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveRememberedUser(
  user: Pick<User, 'id' | 'username' | 'fullName' | 'avatarUrl' | 'role' | 'isVerified'> | null | undefined
): RememberedAccountProfile | null {
  if (!user?.id || !user?.username) return null;
  const profile: RememberedAccountProfile = {
    id: user.id,
    username: user.username,
    fullName: user.fullName || user.username,
    avatarUrl: user.avatarUrl || '',
    role: user.role,
    isVerified: Boolean(user.isVerified),
    savedAt: Date.now(),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(REMEMBERED_USER_STORAGE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage quota/privacy mode restrictions
  }
  return profile;
}

export function clearRememberedUser(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(REMEMBERED_USER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
