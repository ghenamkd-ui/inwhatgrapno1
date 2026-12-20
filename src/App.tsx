import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Atom,
  Bell,
  BellRing,
  BookOpen,
  Bot,
  Camera,
  ChevronDown,
  ExternalLink,
  Film,
  Gamepad2,
  Globe,
  Headphones,
  Home,
  Images,
  Link2,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Newspaper,
  Palette,
  PlusSquare,
  Power,
  Radio,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sun,
  Trophy,
  User as UserIcon,
  Users,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { AccountSwitcherModal } from './components/AccountSwitcherModal';
import { AdminPanelView } from './components/AdminPanelView';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CallOverlay } from './components/CallOverlay';
import { ChallengesView } from './components/ChallengesView';
import { ChatsWorkspace } from './components/ChatsWorkspace';
import { CloseFriendsModal } from './components/CloseFriendsModal';
import { type CreateKind, CreateModal } from './components/CreateModal';
import { CreatorCopyrightBanner } from './components/CreatorCopyrightBanner';
import { DesignStudioView } from './components/DesignStudioView';
import { DeviceModeCycleButton, DeviceModeSelector } from './components/DeviceModeSwitcher';
import { FeedView } from './components/FeedView';
import { FootballView } from './components/FootballView';
import { GamesView } from './components/GamesView';
import type { ChessVoiceSignalPayload } from './hooks/useChessVoice';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { GrapAiView } from './components/GrapAiView';
import { LanguageQuickToggle } from './components/LanguageQuickToggle';
import { LiveStreamsView, type LiveWsIncomingEvent } from './components/LiveStreamsView';
import { MaintenanceScreen } from './components/MaintenanceScreen';
import { OfflineChessScreen } from './components/OfflineChessScreen';
import { OmanNewsView } from './components/OmanNewsView';
import { PasswordUnlockScreen } from './components/PasswordUnlockScreen';
import { ProfileView } from './components/ProfileView';
import { QuickAssistantModal } from './components/QuickAssistantModal';
import { RedirectScreen } from './components/RedirectScreen';
import { ReelsView } from './components/ReelsView';
import { ScientificInnovationsView } from './components/ScientificInnovationsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReportBlockModal, type ReportTarget } from './components/ReportBlockModal';
import { ShareToChatModal } from './components/ShareToChatModal';
import { SnapCameraModal } from './components/SnapCameraModal';
import { StoryViewerModal } from './components/StoryViewerModal';
import { useDeviceLayout } from './contexts/DeviceLayoutContext';
import { useLanguage } from './contexts/LanguageContext';
import type {
  BoardRoomSnapshot,
  CallRecord,
  ChallengeItem,
  ChatMessage,
  ChessChallengeItem,
  ChessTournament,
  Conversation,
  FriendStreak,
  GameScoreEntry,
  LiveStreamSnapshot,
  MaintenanceState,
  MemoryItem,
  ModerationReport,
  OmanNewsBulletin,
  PostItem,
  RedirectState,
  ScientificInnovation,
  StoryItem,
  User,
  WeeklyChallengeState,
} from './types';
import {
  ApiError,
  apiRequest,
  clearInMemorySavedAccounts,
  getAuthToken,
  getSafeExternalHttpUrl,
  getSavedAccounts,
  isAdminOrAssistant,
  isPrimaryAdmin,
  loadAdminRedirectVault,
  removeSavedAccount,
  saveAdminRedirectVault,
  setAuthToken,
  updateSavedAccountUser,
  upsertSavedAccount,
  type SavedAccountSession,
} from './utils/api';
import {
  type AdminSnapshotBackup,
  loadAdminVault,
  type PersonalAccountBackup,
  saveAdminVault,
  savePersonalVault,
} from './utils/accountVault';
import {
  clearRememberedUser,
  getRememberedUser,
  type RememberedAccountProfile,
  saveRememberedUser,
} from './utils/rememberedAccount';

type AppTab =
  | 'feed'
  | 'reels'
  | 'live'
  | 'chats'
  | 'studio'
  | 'oman-news'
  | 'innovations'
  | 'games'
  | 'football'
  | 'challenges'
  | 'grap-ai'
  | 'profile'
  | 'admin';

const DEFAULT_MAINTENANCE_STATE: MaintenanceState = {
  enabled: false,
  message: 'تم توقيف التطبيق للصيانة وشكراً',
  updatedAt: 0,
};

const DEFAULT_REDIRECT_STATE: RedirectState = {
  enabled: false,
  targetUrl: '',
  message: 'يتوفر تحديث جديد للتطبيق — اضغط للانتقال إلى النسخة المحدثة',
  autoRedirect: false,
  updatedAt: 0,
};

export default function App() {
  const { tr, language, deviceLanguage, preference, setPreference } = useLanguage();
  const [darkMode, setDarkMode] = useState(false);
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [me, setMe] = useState<User | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(() => Boolean(getAuthToken()));
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSession[]>(() => getSavedAccounts());
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null);
  const [authNoticeError, setAuthNoticeError] = useState<string | null>(null);
  const [rememberedUser, setRememberedUser] = useState<RememberedAccountProfile | null>(() =>
    getRememberedUser()
  );
  const [maintenance, setMaintenance] = useState<MaintenanceState>(DEFAULT_MAINTENANCE_STATE);
  const [redirect, setRedirect] = useState<RedirectState>(DEFAULT_REDIRECT_STATE);
  const [maintenanceAdminLogin, setMaintenanceAdminLogin] = useState(false);
  const [maintenanceQuickBusy, setMaintenanceQuickBusy] = useState(false);
  const [redirectQuickBusy, setRedirectQuickBusy] = useState(false);
  const [adminPreviewUrl, setAdminPreviewUrl] = useState<string | null>(null);
  const [offlineChessActive, setOfflineChessActive] = useState(false);
  const { browserOnline, isOffline, setServerUnreachable } = useNetworkStatus();

  const [users, setUsers] = useState<User[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [streaks, setStreaks] = useState<FriendStreak[]>([]);
  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [weeklyChallenge, setWeeklyChallenge] = useState<WeeklyChallengeState | null>(null);
  const [gameScores, setGameScores] = useState<GameScoreEntry[]>([]);
  const [chessTournaments, setChessTournaments] = useState<ChessTournament[]>([]);
  const [chessChallenges, setChessChallenges] = useState<ChessChallengeItem[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [omanNewsBulletins, setOmanNewsBulletins] = useState<OmanNewsBulletin[]>([]);
  const [scientificInnovations, setScientificInnovations] = useState<ScientificInnovation[]>([]);
  const [boardRoomsList, setBoardRoomsList] = useState<BoardRoomSnapshot[]>([]);
  const [activeBoardRoom, setActiveBoardRoom] = useState<BoardRoomSnapshot | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStreamSnapshot[]>([]);
  const [pendingLiveGamePreset, setPendingLiveGamePreset] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [typingMap, setTypingMap] = useState<Record<string, string[]>>({});

  const { resolvedMode } = useDeviceLayout();
  const isPhoneMode = resolvedMode === 'phone';
  const isTabletMode = resolvedMode === 'tablet';
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window === 'undefined') return 'feed';
    const qTab = new URLSearchParams(window.location.search).get('tab');
    if (qTab === 'reels' || qTab === 'chats' || qTab === 'feed') return qTab;
    return 'feed';
  });
  const [showMobileMore, setShowMobileMore] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);

  // Modals & Overlays
  const [createKind, setCreateKind] = useState<CreateKind | null>(null);
  const [snapCameraView, setSnapCameraView] = useState<'camera' | 'memories' | null>(null);
  const [storyAuthorId, setStoryAuthorId] = useState<string | null>(null);
  const [sharePost, setSharePost] = useState<PostItem | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [showAssistantModal, setShowAssistantModal] = useState(false);
  const [showCloseFriendsModal, setShowCloseFriendsModal] = useState(false);

  // Calling state
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallRecord | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const wsRef = useRef<WebSocket | null>(null);
  const boardVoiceSignalHandlerRef = useRef<((payload: ChessVoiceSignalPayload) => void) | null>(null);
  const liveEventHandlerRef = useRef<((ev: LiveWsIncomingEvent) => void) | null>(null);
  const meIdRef = useRef<string | null>(null);
  const meRoleRef = useRef<User['role'] | null>(null);
  const usersRef = useRef<User[]>([]);
  const conversationsRef = useRef<Conversation[]>([]);
  const activeTabRef = useRef<AppTab>('feed');
  const activeConvRef = useRef<string | null>(null);
  const vaultSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    meIdRef.current = me?.id || null;
  }, [me?.id]);

  useEffect(() => {
    meRoleRef.current = me?.role || null;
  }, [me?.role]);

  const scheduleVaultSync = useCallback((userOverride?: User | null) => {
    const targetUser = userOverride ?? null;
    if (typeof window === 'undefined') return;
    if (vaultSyncTimerRef.current) {
      window.clearTimeout(vaultSyncTimerRef.current);
    }
    vaultSyncTimerRef.current = window.setTimeout(async () => {
      vaultSyncTimerRef.current = null;
      if (!getAuthToken()) return;
      const role = targetUser?.role ?? meRoleRef.current;
      try {
        if (role === 'admin') {
          const snapshot = await apiRequest<AdminSnapshotBackup>('/api/admin/backup');
          await saveAdminVault(snapshot);
        } else if (meIdRef.current || targetUser?.id) {
          const backup = await apiRequest<PersonalAccountBackup>('/api/users/me/backup');
          await savePersonalVault(backup);
        }
      } catch {
        // Silent background sync; non-fatal if offline or throttled
      }
    }, 1200);
  }, []);

  useEffect(() => {
    usersRef.current = users;
  }, [users]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const requestNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast(tr('متصفحك الحالي لا يدعم إشعارات النظام.', 'Your current browser does not support system notifications.'));
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result === 'granted') {
        showToast(tr('تم تفعيل إشعارات الرسائل والمكالمات بنجاح.', 'Message and call notifications enabled.'));
      } else if (result === 'denied') {
        const inIframe = window.self !== window.top;
        showToast(
          inIframe
            ? tr(
                'المتصفح يمنع الإشعارات داخل المعاينة؛ افتح رابط التطبيق مباشرة أو ثبّته لتفعيلها.',
                'The browser blocks notifications inside previews; open the app directly or install it to enable them.'
              )
            : tr(
                'الإشعارات محظورة من المتصفح؛ فعّل «السماح» من أيقونة القفل بجانب الرابط ثم أعد المحاولة.',
                'Notifications are blocked by your browser; enable "Allow" in site permissions and try again.'
              )
        );
      }
    } catch {
      showToast(tr('تعذر طلب إذن الإشعارات.', 'Unable to request notification permission.'));
    }
  }, [showToast, tr]);

  const playSoftPing = useCallback(() => {
    try {
      const ctx = new AudioContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(392, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.014, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
      setTimeout(() => ctx.close().catch(() => {}), 350);
    } catch {
      // Ignore if AudioContext not allowed before user gesture
    }
  }, []);

  const showDeviceNotification = useCallback(
    (opts: {
      title: string;
      body: string;
      tag: string;
      convId?: string;
      requireInteraction?: boolean;
    }) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;

      const options: NotificationOptions = {
        body: opts.body,
        icon: '/pwa-512x512.png',
        badge: '/pwa-192x192.png',
        tag: opts.tag,
        requireInteraction: Boolean(opts.requireInteraction),
      };

      const openTarget = () => {
        try {
          window.focus();
        } catch {
          // ignore
        }
        if (opts.convId) {
          setActiveConversationId(opts.convId);
          setActiveTab('chats');
        }
      };

      try {
        const n = new Notification(opts.title, options);
        n.onclick = () => {
          n.close();
          openTarget();
        };
      } catch {
        navigator.serviceWorker?.getRegistration().then((reg) => {
          reg?.showNotification(opts.title, options).catch(() => {});
        });
      }
    },
    []
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  const refreshMaintenanceStatus = useCallback(async () => {
    try {
      const status = await apiRequest<MaintenanceState & { redirect?: RedirectState }>(
        '/api/maintenance/status'
      );
      if (status && typeof status.enabled === 'boolean') {
        setMaintenance({
          enabled: status.enabled,
          message: status.message,
          updatedAt: status.updatedAt,
        });
      }
      if (status?.redirect && typeof status.redirect.enabled === 'boolean') {
        setRedirect(status.redirect);
      }
    } catch {
      // Ignore network hiccup when checking maintenance/redirect status
    }
  }, []);

  useEffect(() => {
    if (!browserOnline) return;
    refreshMaintenanceStatus();
  }, [browserOnline, refreshMaintenanceStatus]);

  const handleLogout = useCallback(() => {
    clearRememberedUser();
    setRememberedUser(null);
    setSavedAccounts(clearInMemorySavedAccounts());
    setMaintenanceAdminLogin(false);
    setAdminPreviewUrl(null);
    setAuthToken(null);
    setToken(null);
    setMe(null);
    setRestoringSession(false);
    wsRef.current?.close();
    wsRef.current = null;
    setActiveCall(null);
    setIncomingCall(null);
    setActiveConversationId(null);
    setActiveBoardRoom(null);
    setMemories([]);
    setSnapCameraView(null);
    setTypingMap({});
    setShowAccountSwitcher(false);
    setShowMobileMore(false);
  }, []);

  const loadBootstrap = useCallback(async () => {
    type BootstrapPayload = {
      refreshedToken?: string;
      maintenance?: MaintenanceState;
      redirect?: RedirectState;
      me: User;
      users: User[];
      posts: PostItem[];
      stories: StoryItem[];
      conversations: Conversation[];
      messages: ChatMessage[];
      calls: CallRecord[];
      streaks?: FriendStreak[];
      challenges?: ChallengeItem[];
      weeklyChallenge?: WeeklyChallengeState;
      gameScores?: GameScoreEntry[];
      chessTournaments?: ChessTournament[];
      chessChallenges?: ChessChallengeItem[];
      reports?: ModerationReport[];
      omanNewsBulletins?: OmanNewsBulletin[];
      scientificInnovations?: ScientificInnovation[];
      memories?: MemoryItem[];
      onlineUserIds: string[];
    };
    let data = await apiRequest<BootstrapPayload>('/api/bootstrap');
    if (!data || !data.me || !data.me.id) {
      throw new Error(tr('تعذر تحميل بيانات الحساب.', 'Unable to load account data.'));
    }

    if (isPrimaryAdmin(data.me) && data.users.length <= 1 && data.posts.length === 0) {
      const adminVault = await loadAdminVault();
      const savedUsers = adminVault?.data?.users?.length || 0;
      const savedPosts = adminVault?.data?.posts?.length || 0;
      if (adminVault?.data && (savedUsers > 1 || savedPosts > 0)) {
        try {
          await apiRequest('/api/admin/restore', {
            method: 'POST',
            body: JSON.stringify({ data: adminVault.data }),
          });
          const refreshed = await apiRequest<BootstrapPayload>('/api/bootstrap');
          if (refreshed?.me?.id) {
            data = refreshed;
            showToast(tr('تمت استعادة الحسابات والريلز تلقائياً من النسخة المحفوظة', 'Accounts and reels were automatically restored from backup'));
          }
        } catch {
          // Non-fatal; admin can still restore manually
        }
      }
    }

    if (data.maintenance && typeof data.maintenance.enabled === 'boolean') {
      setMaintenance(data.maintenance);
    }
    if (data.redirect && typeof data.redirect.enabled === 'boolean') {
      setRedirect(data.redirect);
    }
    if (data.weeklyChallenge) {
      setWeeklyChallenge(data.weeklyChallenge);
    }
    const effectiveToken = data.refreshedToken || getAuthToken();
    if (data.refreshedToken) {
      setAuthToken(data.refreshedToken);
      setToken(data.refreshedToken);
    }

    if (isPrimaryAdmin(data.me)) {
      const serverHasUrl = Boolean(getSafeExternalHttpUrl(data.redirect?.targetUrl));
      if (serverHasUrl && data.redirect) {
        saveAdminRedirectVault(data.redirect);
      } else if (!serverHasUrl && !data.redirect?.enabled) {
        const vault = loadAdminRedirectVault();
        if (vault && getSafeExternalHttpUrl(vault.targetUrl)) {
          try {
            const restored = await apiRequest<{ redirect: RedirectState }>('/api/admin/redirect', {
              method: 'POST',
              body: JSON.stringify({
                enabled: vault.enabled,
                targetUrl: vault.targetUrl,
                message: vault.message,
                autoRedirect: vault.autoRedirect,
              }),
            });
            setRedirect(restored.redirect);
            saveAdminRedirectVault(restored.redirect);
            showToast(
              restored.redirect.enabled
                ? tr('تمت استعادة رابط التحويل وتفعيله تلقائياً من النسخة المحفوظة', 'Redirect link restored and enabled from backup')
                : tr('تمت استعادة الرابط المحفوظ تلقائياً', 'Saved redirect link restored')
            );
          } catch {
            // Non-fatal if auto-restore fails; admin can still re-apply manually
          }
        }
      }
    }

    const remembered = saveRememberedUser(data.me);
    if (remembered) {
      setRememberedUser(remembered);
    }
    if (effectiveToken) {
      setSavedAccounts(upsertSavedAccount(data.me, effectiveToken));
    }
    setMe(data.me);
    setProfileUserId((curr) => curr || data.me.id);
    setUsers(Array.isArray(data.users) ? data.users : []);
    setPosts(Array.isArray(data.posts) ? data.posts : []);
    setStories(Array.isArray(data.stories) ? data.stories : []);
    setConversations(Array.isArray(data.conversations) ? data.conversations : []);
    setMessages(Array.isArray(data.messages) ? data.messages : []);
    setCalls(Array.isArray(data.calls) ? data.calls : []);
    setStreaks(Array.isArray(data.streaks) ? data.streaks : []);
    setChallenges(Array.isArray(data.challenges) ? data.challenges : []);
    setGameScores(Array.isArray(data.gameScores) ? data.gameScores : []);
    setChessTournaments(Array.isArray(data.chessTournaments) ? data.chessTournaments : []);
    setChessChallenges(Array.isArray(data.chessChallenges) ? data.chessChallenges : []);
    setReports(Array.isArray(data.reports) ? data.reports : []);
    setOmanNewsBulletins(
      Array.isArray(data.omanNewsBulletins) ? data.omanNewsBulletins : []
    );
    setScientificInnovations(
      Array.isArray(data.scientificInnovations) ? data.scientificInnovations : []
    );
    setMemories(Array.isArray(data.memories) ? data.memories : []);
    setOnlineUserIds(Array.isArray(data.onlineUserIds) ? data.onlineUserIds : []);
    scheduleVaultSync(data.me);
    return data.me;
  }, [scheduleVaultSync, showToast]);

  useEffect(() => {
    const savedToken = getAuthToken();
    if (!savedToken) {
      setRestoringSession(false);
      return;
    }
    if (me) {
      setRestoringSession(false);
      return;
    }
    if (!browserOnline) {
      setRestoringSession(false);
      return;
    }
    let cancelled = false;
    setRestoringSession(true);
    loadBootstrap()
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 0) {
          setServerUnreachable(true);
          setRestoringSession(false);
          return;
        }
        if (err instanceof ApiError && err.maintenance) {
          setMaintenance({
            enabled: true,
            message: err.message || 'تم توقيف التطبيق للصيانة وشكراً',
            updatedAt: Date.now(),
          });
          setAuthToken(null);
          setToken(null);
          setMe(null);
          setRestoringSession(false);
          return;
        }
        handleLogout();
      })
      .finally(() => {
        if (!cancelled) {
          setRestoringSession(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [me, browserOnline, loadBootstrap, handleLogout, setServerUnreachable]);

  const resetTransientViewOnAccountChange = useCallback(
    (nextUser?: Partial<Pick<User, 'id' | 'role'>> | null) => {
      setAdminPreviewUrl(null);
      setActiveCall(null);
      setIncomingCall(null);
      setActiveConversationId(null);
      setActiveBoardRoom(null);
      setTypingMap({});
      setCreateKind(null);
      setSnapCameraView(null);
      setStoryAuthorId(null);
      setSharePost(null);
      setReportTarget(null);
      setProfileUserId(nextUser?.id || null);
      setActiveTab((curr) => (curr === 'admin' && !isAdminOrAssistant(nextUser) ? 'feed' : curr));
    },
    []
  );

  const handleAuthenticated = useCallback(
    async (newToken: string, user?: User | null) => {
      if (!newToken) {
        throw new Error(tr('تعذر استلام رمز الجلسة.', 'Failed to receive session token.'));
      }
      const nextUserId = user?.id;
      const wasSignedInAsAnother = Boolean(
        meIdRef.current && nextUserId && meIdRef.current !== nextUserId
      );
      if (wasSignedInAsAnother) {
        wsRef.current?.close();
        wsRef.current = null;
      }
      resetTransientViewOnAccountChange(user);
      setAuthNoticeError(null);
      setMaintenanceAdminLogin(false);
      setAuthToken(newToken);
      setToken(newToken);
      if (user?.id) {
        setMe(user);
        const remembered = saveRememberedUser(user);
        if (remembered) {
          setRememberedUser(remembered);
        }
        setSavedAccounts(upsertSavedAccount(user, newToken));
      }
      setRestoringSession(false);
      setShowAccountSwitcher(false);
      const loadedMe = await loadBootstrap();
      if (wasSignedInAsAnother && loadedMe?.fullName) {
        showToast(tr(`تم التبديل إلى حساب ${loadedMe.fullName}`, `Switched to ${loadedMe.fullName}`));
      }
    },
    [loadBootstrap, resetTransientViewOnAccountChange, showToast, tr]
  );

  const handleSwitchToSavedAccount = useCallback(
    async (account: SavedAccountSession) => {
      if (meIdRef.current && account.id === meIdRef.current) {
        setShowAccountSwitcher(false);
        return;
      }
      const prevToken = getAuthToken();
      setAuthNoticeError(null);
      setSwitchingAccountId(account.id);
      setAuthToken(account.token);
      try {
        wsRef.current?.close();
        wsRef.current = null;
        resetTransientViewOnAccountChange({ id: account.id, role: account.role });
        setToken(account.token);
        await loadBootstrap();
        setShowAccountSwitcher(false);
        showToast(tr(`تم التبديل إلى حساب ${account.fullName}`, `Switched to ${account.fullName}`));
      } catch {
        setAuthToken(prevToken);
        setToken(prevToken);
        setSavedAccounts(removeSavedAccount(account.id));
        const expiredMsg = tr(
          'انتهت صلاحية جلسة هذا الحساب أو تم إيقافه، يرجى تسجيل الدخول إليه مجدداً.',
          'This account session has expired or been suspended; please sign in again.'
        );
        if (meIdRef.current) {
          showToast(expiredMsg);
        } else {
          setAuthNoticeError(expiredMsg);
        }
      } finally {
        setSwitchingAccountId(null);
      }
    },
    [loadBootstrap, resetTransientViewOnAccountChange, showToast, tr]
  );

  const handleRemoveSavedAccount = useCallback(
    (account: SavedAccountSession) => {
      if (account.id === meIdRef.current) {
        handleLogout();
        setAuthNoticeError(null);
        return;
      }
      setSavedAccounts(removeSavedAccount(account.id));
      showToast(tr(`تمت إزالة حساب @${account.username} من هذا الجهاز`, `Removed @${account.username} from this device`));
    },
    [handleLogout, showToast, tr]
  );

  // WebSocket Connection & Real-Time Event Listeners
  useEffect(() => {
    if (!token || !me) return;

    let closedByUser = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        const currentToken = getAuthToken();
        if (currentToken) {
          ws.send(JSON.stringify({ type: 'auth', token: currentToken }));
        }
      };

      ws.onmessage = (event) => {
        let data: Record<string, any>;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }

        switch (data.type) {
          case 'auth:ok':
          case 'presence:update':
            if (Array.isArray(data.onlineUserIds)) {
              setOnlineUserIds(data.onlineUserIds);
            }
            break;

          case 'session:revoked':
            showToast(data.reason || tr('تم إنهاء الجلسة.', 'Session ended.'));
            handleLogout();
            break;

          case 'maintenance:updated':
            if (data.maintenance && typeof data.maintenance.enabled === 'boolean') {
              setMaintenance(data.maintenance as MaintenanceState);
              if (data.maintenance.enabled && meRoleRef.current !== 'admin') {
                setActiveCall(null);
                setIncomingCall(null);
              }
            }
            break;

          case 'redirect:updated':
            if (data.redirect && typeof data.redirect.enabled === 'boolean') {
              setRedirect(data.redirect as RedirectState);
              if (data.redirect.enabled && meRoleRef.current !== 'admin') {
                setActiveCall(null);
                setIncomingCall(null);
              }
            }
            break;

          case 'weekly_challenge:updated':
            if (data.weeklyChallenge) {
              setWeeklyChallenge(data.weeklyChallenge as WeeklyChallengeState);
            }
            break;

          case 'user:created':
            if (!data.user?.id) break;
            setUsers((prev) =>
              prev.some((u) => u.id === data.user.id) ? prev : [...prev, data.user]
            );
            break;

          case 'user:updated':
            if (!data.user?.id) break;
            setUsers((prev) => prev.map((u) => (u.id === data.user.id ? data.user : u)));
            setMe((curr) => (curr && curr.id === data.user.id ? { ...curr, ...data.user } : curr));
            setSavedAccounts(updateSavedAccountUser(data.user));
            if (data.user.id === me.id && meRoleRef.current && meRoleRef.current !== data.user.role) {
              meRoleRef.current = data.user.role;
              if (!isAdminOrAssistant(data.user)) {
                setActiveTab((curr) => (curr === 'admin' ? 'feed' : curr));
              }
              loadBootstrap().catch(() => {});
              showToast(
                data.user.role === 'assistant_admin'
                  ? tr('تم تعيينك كمساعد لمدير التطبيق', 'You have been appointed as Assistant Admin')
                  : tr('تم تحديث صلاحيات حسابك', 'Your account permissions were updated')
              );
            }
            break;

          case 'user:deleted':
            if (!data.userId) break;
            setSavedAccounts(removeSavedAccount(data.userId));
            if (data.userId === me.id) {
              handleLogout();
              return;
            }
            setUsers((prev) => prev.filter((u) => u.id !== data.userId));
            setPosts((prev) => prev.filter((p) => p.authorId !== data.userId));
            setStories((prev) => prev.filter((s) => s.authorId !== data.userId));
            setGameScores((prev) => prev.filter((g) => g.userId !== data.userId));
            if (Array.isArray(data.removedConvs)) {
              setConversations((prev) =>
                prev.filter((c) => !data.removedConvs.includes(c.id))
              );
            }
            break;

          case 'post:created':
            setPosts((prev) =>
              prev.some((p) => p.id === data.post.id) ? prev : [data.post, ...prev]
            );
            break;

          case 'post:updated':
            setPosts((prev) => prev.map((p) => (p.id === data.post.id ? data.post : p)));
            break;

          case 'post:deleted':
            setPosts((prev) => prev.filter((p) => p.id !== data.postId));
            break;

          case 'story:created':
            setStories((prev) =>
              prev.some((s) => s.id === data.story.id) ? prev : [data.story, ...prev]
            );
            break;

          case 'story:updated':
            setStories((prev) => prev.map((s) => (s.id === data.story.id ? data.story : s)));
            break;

          case 'story:deleted':
            setStories((prev) => prev.filter((s) => s.id !== data.storyId));
            break;

          case 'conversation:created':
            setConversations((prev) =>
              prev.some((c) => c.id === data.conversation.id)
                ? prev
                : [data.conversation, ...prev]
            );
            break;

          case 'conversation:updated':
            setConversations((prev) => {
              const exists = prev.some((c) => c.id === data.conversation.id);
              const next = exists
                ? prev.map((c) => (c.id === data.conversation.id ? data.conversation : c))
                : [data.conversation, ...prev];
              return [...next].sort(
                (a, b) => (b.lastMessageAt || b.updatedAt) - (a.lastMessageAt || a.updatedAt)
              );
            });
            break;

          case 'conversation:deleted':
            setConversations((prev) => prev.filter((c) => c.id !== data.conversationId));
            setMessages((prev) => prev.filter((m) => m.conversationId !== data.conversationId));
            setActiveConversationId((curr) => (curr === data.conversationId ? null : curr));
            break;

          case 'message:created': {
            const incomingMsg = data.message as ChatMessage;
            setMessages((prev) =>
              prev.some((m) => m.id === incomingMsg.id) ? prev : [...prev, incomingMsg]
            );
            if (incomingMsg.senderId !== me.id && incomingMsg.kind !== 'call_event') {
              const sender = usersRef.current.find((u) => u.id === incomingMsg.senderId);
              const conv = conversationsRef.current.find((c) => c.id === incomingMsg.conversationId);
              const senderLabel = sender?.fullName || tr('رسالة جديدة', 'New message');
              const title =
                conv?.type === 'group' ? `${conv.name} · ${senderLabel}` : senderLabel;
              const preview =
                incomingMsg.kind === 'audio'
                  ? tr('رسالة صوتية', 'Voice message')
                  : incomingMsg.kind === 'image'
                    ? tr('أرسل صورة', 'Sent a photo')
                    : incomingMsg.kind === 'video'
                      ? tr('أرسل مقطع فيديو', 'Sent a video')
                      : incomingMsg.kind === 'shared_post'
                        ? tr('شارك منشوراً', 'Shared a post')
                        : incomingMsg.text || tr('رسالة جديدة', 'New message');

              const isBackgrounded =
                document.visibilityState !== 'visible' || !document.hasFocus();
              const viewingThisChat =
                !isBackgrounded &&
                activeTabRef.current === 'chats' &&
                activeConvRef.current === incomingMsg.conversationId;

              if (!viewingThisChat) {
                playSoftPing();
                if (isBackgrounded) {
                  showDeviceNotification({
                    title,
                    body: preview,
                    tag: `msg-${incomingMsg.conversationId}`,
                    convId: incomingMsg.conversationId,
                  });
                } else {
                  showToast(`${title}: ${preview.slice(0, 45)}`);
                }
              }
            }
            break;
          }

          case 'message:deleted':
            setMessages((prev) => prev.filter((m) => m.id !== data.messageId));
            break;

          case 'messages:read':
            setMessages((prev) =>
              prev.map((m) =>
                m.conversationId === data.conversationId && !m.readBy.includes(data.userId)
                  ? { ...m, readBy: [...m.readBy, data.userId] }
                  : m
              )
            );
            break;

          case 'typing':
            setTypingMap((prev) => {
              const current = prev[data.conversationId] || [];
              const next = data.isTyping
                ? Array.from(new Set([...current, data.userId]))
                : current.filter((id) => id !== data.userId);
              return { ...prev, [data.conversationId]: next };
            });
            break;

          case 'streak:updated': {
            const updatedStreak = data.streak as FriendStreak | undefined;
            if (updatedStreak?.id) {
              setStreaks((prev) => {
                const exists = prev.some((s) => s.id === updatedStreak.id);
                return exists
                  ? prev.map((s) => (s.id === updatedStreak.id ? updatedStreak : s))
                  : [...prev, updatedStreak];
              });
            }
            break;
          }

          case 'challenge:created': {
            const created = data.challenge as ChallengeItem | undefined;
            if (created?.id) {
              setChallenges((prev) =>
                prev.some((c) => c.id === created.id) ? prev : [created, ...prev]
              );
              if (created.creatorId !== me.id) {
                showToast(tr(`تحدٍ جديد: ${created.title}`, `New challenge: ${created.title}`));
              }
            }
            break;
          }

          case 'challenge:updated': {
            const updated = data.challenge as ChallengeItem | undefined;
            if (updated?.id) {
              setChallenges((prev) => {
                const exists = prev.some((c) => c.id === updated.id);
                return exists
                  ? prev.map((c) => (c.id === updated.id ? updated : c))
                  : [updated, ...prev];
              });
            }
            break;
          }

          case 'challenge:deleted': {
            if (typeof data.challengeId === 'string') {
              setChallenges((prev) => prev.filter((c) => c.id !== data.challengeId));
            }
            break;
          }

          case 'chess_tournament:created': {
            const created = data.tournament as ChessTournament | undefined;
            if (created?.id) {
              setChessTournaments((prev) =>
                prev.some((t) => t.id === created.id) ? prev : [created, ...prev]
              );
            }
            break;
          }

          case 'chess_tournament:updated': {
            const updated = data.tournament as ChessTournament | undefined;
            if (updated?.id) {
              setChessTournaments((prev) =>
                prev.some((t) => t.id === updated.id)
                  ? prev.map((t) => (t.id === updated.id ? updated : t))
                  : [updated, ...prev]
              );
            }
            break;
          }

          case 'chess_tournament:deleted': {
            if (typeof data.tournamentId === 'string') {
              setChessTournaments((prev) =>
                prev.filter((t) => t.id !== data.tournamentId)
              );
            }
            break;
          }

          case 'chess_challenge:created': {
            const created = data.challenge as ChessChallengeItem | undefined;
            if (created?.id) {
              setChessChallenges((prev) =>
                prev.some((c) => c.id === created.id) ? prev : [created, ...prev]
              );
            }
            break;
          }

          case 'chess_challenge:updated': {
            const updated = data.challenge as ChessChallengeItem | undefined;
            if (updated?.id) {
              setChessChallenges((prev) =>
                prev.some((c) => c.id === updated.id)
                  ? prev.map((c) => (c.id === updated.id ? updated : c))
                  : [updated, ...prev]
              );
            }
            break;
          }

          case 'chess_challenge:deleted': {
            if (typeof data.challengeId === 'string') {
              setChessChallenges((prev) =>
                prev.filter((c) => c.id !== data.challengeId)
              );
            }
            break;
          }

          case 'report:created': {
            const rep = data.report as ModerationReport | undefined;
            if (rep?.id) {
              setReports((prev) =>
                prev.some((r) => r.id === rep.id) ? prev : [rep, ...prev]
              );
              showToast(
                rep.kind === 'block'
                  ? tr(`طلب حظر جديد: ${rep.reason.slice(0, 36)}`, `New block request: ${rep.reason.slice(0, 36)}`)
                  : tr(`بلاغ جديد: ${rep.reason.slice(0, 36)}`, `New report: ${rep.reason.slice(0, 36)}`)
              );
            }
            break;
          }

          case 'report:updated': {
            const rep = data.report as ModerationReport | undefined;
            if (rep?.id) {
              setReports((prev) =>
                prev.some((r) => r.id === rep.id)
                  ? prev.map((r) => (r.id === rep.id ? rep : r))
                  : [rep, ...prev]
              );
            }
            break;
          }

          case 'game:leaderboard_updated': {
            if (Array.isArray(data.gameScores)) {
              setGameScores(data.gameScores as GameScoreEntry[]);
            }
            break;
          }

          case 'board:rooms_list': {
            if (Array.isArray(data.rooms)) {
              setBoardRoomsList(data.rooms as BoardRoomSnapshot[]);
            }
            break;
          }

          case 'board:room_state': {
            const boardSnap = data.room as BoardRoomSnapshot | undefined;
            if (boardSnap?.id) {
              setActiveBoardRoom((curr) =>
                curr && curr.id !== boardSnap.id ? curr : boardSnap
              );
            }
            break;
          }

          case 'board:voice_signal': {
            if (
              typeof data.roomId === 'string' &&
              typeof data.fromUserId === 'string' &&
              data.signal &&
              typeof data.signal === 'object'
            ) {
              boardVoiceSignalHandlerRef.current?.({
                roomId: data.roomId,
                fromUserId: data.fromUserId,
                signal: data.signal as ChessVoiceSignalPayload['signal'],
              });
            }
            break;
          }

          case 'live:list': {
            if (Array.isArray(data.streams)) {
              setLiveStreams(data.streams as LiveStreamSnapshot[]);
            }
            liveEventHandlerRef.current?.(data as unknown as LiveWsIncomingEvent);
            break;
          }

          case 'live:started':
          case 'live:updated': {
            const st = data.stream as LiveStreamSnapshot | undefined;
            if (st?.id) {
              setLiveStreams((prev) =>
                prev.some((x) => x.id === st.id)
                  ? prev.map((x) => (x.id === st.id ? st : x))
                  : [st, ...prev]
              );
            }
            liveEventHandlerRef.current?.(data as unknown as LiveWsIncomingEvent);
            break;
          }

          case 'live:ended': {
            const sid = typeof data.streamId === 'string' ? data.streamId : '';
            if (sid) {
              setLiveStreams((prev) => prev.filter((x) => x.id !== sid));
            }
            liveEventHandlerRef.current?.(data as unknown as LiveWsIncomingEvent);
            break;
          }

          case 'live:viewer_joined':
          case 'live:viewer_left':
          case 'live:signal':
          case 'live:chat':
          case 'live:like': {
            liveEventHandlerRef.current?.(data as unknown as LiveWsIncomingEvent);
            break;
          }

          case 'oman-news:bulletin_created': {
            const created = data.bulletin as OmanNewsBulletin | undefined;
            if (created?.id) {
              setOmanNewsBulletins((prev) =>
                prev.some((b) => b.id === created.id) ? prev : [created, ...prev]
              );
              if (created.authorId !== me.id) {
                showToast(tr(`خبر عُماني مثبت: ${created.title}`, `Oman news pinned: ${created.title}`));
              }
            }
            break;
          }

          case 'oman-news:bulletin_deleted': {
            if (typeof data.bulletinId === 'string') {
              setOmanNewsBulletins((prev) =>
                prev.filter((b) => b.id !== data.bulletinId)
              );
            }
            break;
          }

          case 'innovation:created': {
            const created = data.innovation as ScientificInnovation | undefined;
            if (created?.id) {
              setScientificInnovations((prev) =>
                prev.some((i) => i.id === created.id) ? prev : [created, ...prev]
              );
              if (created.authorId !== me.id) {
                showToast(tr(`ابتكار علمي جديد: ${created.title}`, `New innovation: ${created.title}`));
              }
            }
            break;
          }

          case 'innovation:updated': {
            const updated = data.innovation as ScientificInnovation | undefined;
            if (updated?.id) {
              setScientificInnovations((prev) =>
                prev.some((i) => i.id === updated.id)
                  ? prev.map((i) => (i.id === updated.id ? updated : i))
                  : [updated, ...prev]
              );
            }
            break;
          }

          case 'innovation:deleted': {
            if (typeof data.innovationId === 'string') {
              setScientificInnovations((prev) =>
                prev.filter((i) => i.id !== data.innovationId)
              );
            }
            break;
          }

          // Call Events
          case 'call:created':
            setActiveCall(data.call);
            setCalls((prev) => [data.call, ...prev]);
            break;

          case 'call:incoming': {
            const incoming = data.call as CallRecord;
            setIncomingCall(incoming);
            setCalls((prev) =>
              prev.some((c) => c.id === incoming.id) ? prev : [incoming, ...prev]
            );
            try {
              navigator.vibrate?.([220, 120, 220, 120, 220]);
            } catch {
              // ignore vibrate unsupported
            }
            if (document.visibilityState !== 'visible' || !document.hasFocus()) {
              const caller = usersRef.current.find((u) => u.id === incoming.callerId);
              const conv = conversationsRef.current.find((c) => c.id === incoming.conversationId);
              const callerTitle =
                conv?.type === 'group'
                  ? conv.name
                  : caller?.fullName || tr('مكالمة واردة', 'Incoming call');
              showDeviceNotification({
                title:
                  incoming.callType === 'video'
                    ? tr(`مكالمة فيديو واردة من ${callerTitle}`, `Incoming video call from ${callerTitle}`)
                    : tr(`مكالمة صوتية واردة من ${callerTitle}`, `Incoming voice call from ${callerTitle}`),
                body: tr('اضغط هنا للرد أو الرفض في inwhatgrap', 'Tap to answer or decline on inwhatgrap'),
                tag: `call-${incoming.id}`,
                requireInteraction: true,
              });
            }
            break;
          }

          case 'call:accepted':
            setActiveCall((curr) =>
              curr && curr.id === data.call.id ? data.call : curr
            );
            setIncomingCall((curr) => (curr && curr.id === data.call.id ? null : curr));
            setCalls((prev) => prev.map((c) => (c.id === data.call.id ? data.call : c)));
            break;

          case 'call:rejected':
          case 'call:ended':
            setActiveCall((curr) => (curr && curr.id === data.call.id ? null : curr));
            setIncomingCall((curr) => (curr && curr.id === data.call.id ? null : curr));
            setCalls((prev) => prev.map((c) => (c.id === data.call.id ? data.call : c)));
            if (data.type === 'call:rejected') {
              showToast(tr('تم رفض المكالمة.', 'Call declined.'));
            }
            break;
        }
      };

      ws.onclose = () => {
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [token, me?.id, handleLogout, showToast, playSoftPing, showDeviceNotification, tr]);

  // Actions
  const handleToggleFollow = async (targetUserId: string) => {
    await apiRequest(`/api/users/${targetUserId}/follow`, { method: 'POST' });
  };

  const handleStartDirectChat = async (targetUserId: string) => {
    const res = await apiRequest<{ conversation: Conversation }>('/api/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
    setConversations((prev) =>
      prev.some((c) => c.id === res.conversation.id) ? prev : [res.conversation, ...prev]
    );
    setActiveConversationId(res.conversation.id);
    setActiveTab('chats');
  };

  const handleStartCall = (convId: string, callType: 'audio' | 'video') => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'call:start', conversationId: convId, callType })
      );
    } else {
      showToast(tr('جاري إعادة الاتصال بالخادم، حاول بعد لحظة.', 'Reconnecting to server, please try again shortly.'));
    }
  };

  const handleStartDirectCall = async (targetUserId: string, callType: 'audio' | 'video') => {
    const res = await apiRequest<{ conversation: Conversation }>('/api/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
    setConversations((prev) =>
      prev.some((c) => c.id === res.conversation.id) ? prev : [res.conversation, ...prev]
    );
    handleStartCall(res.conversation.id, callType);
  };

  const handleAcceptIncomingCall = (call: CallRecord) => {
    setIncomingCall(null);
    setActiveCall({ ...call, status: 'active', answeredAt: Date.now() });
    wsRef.current?.send(JSON.stringify({ type: 'call:accept', callId: call.id }));
  };

  const handleRejectIncomingCall = (call: CallRecord) => {
    setIncomingCall(null);
    wsRef.current?.send(JSON.stringify({ type: 'call:reject', callId: call.id }));
  };

  const handleHangupActiveCall = (call: CallRecord) => {
    setActiveCall(null);
    wsRef.current?.send(JSON.stringify({ type: 'call:hangup', callId: call.id }));
  };

  const handleSendTyping = (convId: string, isTyping: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'typing', conversationId: convId, isTyping }));
    }
  };

  const handleReplyToStoryAuthor = async (authorId: string, text: string) => {
    const { conversation } = await apiRequest<{ conversation: Conversation }>(
      '/api/conversations/direct',
      {
        method: 'POST',
        body: JSON.stringify({ targetUserId: authorId }),
      }
    );
    await apiRequest(`/api/conversations/${conversation.id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ kind: 'text', text }),
    });
    showToast(tr('تم إرسال ردك في المحادثة المباشرة', 'Your reply was sent in direct chat'));
  };

  // Admin handlers
  const handleAdminUpdateUser = async (
    userId: string,
    patch: Partial<User> & { targetFollowersCount?: number; targetFollowingCount?: number }
  ) => {
    const res = await apiRequest<{ user: User }>(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res?.user?.id) {
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setMe((curr) => (curr && curr.id === res.user.id ? { ...curr, ...res.user } : curr));
      if (res.user.id === meIdRef.current) {
        const remembered = saveRememberedUser(res.user);
        if (remembered) setRememberedUser(remembered);
      }
      setSavedAccounts(updateSavedAccountUser(res.user));
    }
    showToast(tr('تم تحديث بيانات المستخدم بنجاح', 'User updated successfully'));
  };

  const handleAdminDeleteUser = async (userId: string) => {
    await apiRequest(`/api/admin/users/${userId}`, { method: 'DELETE' });
    setUsers((prev) => prev.filter((u) => u.id !== userId));
    if (profileUserId === userId) {
      setProfileUserId(me?.id || null);
      setActiveTab('admin');
    }
    showToast(tr('تم حذف الحساب نهائياً', 'Account permanently deleted'));
  };

  const isNotFoundErr = (err: unknown) =>
    (err instanceof ApiError && err.status === 404) ||
    (err instanceof Error &&
      (err.message.includes('غير موجود') || err.message.toLowerCase().includes('not found')));

  const handleDeletePost = async (postId: string) => {
    try {
      await apiRequest(`/api/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      scheduleVaultSync();
      showToast(tr('تم حذف المحتوى', 'Content deleted'));
    } catch (err) {
      if (isNotFoundErr(err)) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      } else {
        showToast(err instanceof Error ? err.message : tr('تعذر حذف المحتوى.', 'Unable to delete content.'));
      }
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      await apiRequest(`/api/stories/${storyId}`, { method: 'DELETE' });
      setStories((prev) => prev.filter((s) => s.id !== storyId));
      showToast(tr('تم حذف القصة', 'Story deleted'));
    } catch (err) {
      if (isNotFoundErr(err)) {
        setStories((prev) => prev.filter((s) => s.id !== storyId));
      } else {
        showToast(err instanceof Error ? err.message : tr('تعذر حذف القصة.', 'Unable to delete story.'));
      }
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await apiRequest(`/api/admin/conversations/${convId}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      showToast(tr('تم حذف المحادثة/القروب', 'Conversation deleted'));
    } catch (err) {
      if (isNotFoundErr(err)) {
        setConversations((prev) => prev.filter((c) => c.id !== convId));
      } else {
        showToast(err instanceof Error ? err.message : tr('تعذر حذف المحادثة.', 'Unable to delete conversation.'));
      }
    }
  };

  if (offlineChessActive) {
    return (
      <OfflineChessScreen
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        isOffline={isOffline}
        playerName={me?.fullName || rememberedUser?.fullName}
        isSignedIn={Boolean(token && me)}
        onExit={() => setOfflineChessActive(false)}
      />
    );
  }

  if (restoringSession && token && !me) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 flex flex-col items-center justify-center gap-4 p-6">
        <img
          src="/pwa-512x512.png"
          alt="inwhatgrap"
          referrerPolicy="no-referrer"
          className="w-16 h-16 rounded-2xl object-cover shadow-md animate-pulse"
        />
        <div className="text-center space-y-1">
          <p className="text-lg font-bold tracking-tight font-['Plus_Jakarta_Sans']">inwhatgrap</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {tr('جاري الدخول التلقائي إلى حسابك...', 'Signing in automatically...')}
          </p>
        </div>
        {isOffline && (
          <button
            type="button"
            onClick={() => setOfflineChessActive(true)}
            className="mt-2 px-4 h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition"
          >
            <Bot className="w-4 h-4" />
            <span>{tr('اللعب بدون اتصال (شطرنج ضد البوت)', 'Play Offline (Chess vs Bot)')}</span>
          </button>
        )}
        <CreatorCopyrightBanner variant="compact" className="w-full max-w-sm mt-4 shadow-xs" />
      </div>
    );
  }

  if (!token || !me) {
    if (redirect.enabled && getSafeExternalHttpUrl(redirect.targetUrl) && !maintenanceAdminLogin) {
      return (
        <RedirectScreen
          redirect={redirect}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onRefreshStatus={refreshMaintenanceStatus}
          isOffline={isOffline}
          onPlayOfflineChess={() => setOfflineChessActive(true)}
          onAdminLoginClick={() => {
            setAuthNoticeError(null);
            setMaintenanceAdminLogin(true);
          }}
        />
      );
    }

    if (maintenance.enabled && !maintenanceAdminLogin) {
      return (
        <MaintenanceScreen
          maintenance={maintenance}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onRefreshStatus={refreshMaintenanceStatus}
          isOffline={isOffline}
          onPlayOfflineChess={() => setOfflineChessActive(true)}
          onAdminLoginClick={() => {
            setAuthNoticeError(null);
            setMaintenanceAdminLogin(true);
          }}
        />
      );
    }

    if (rememberedUser && !maintenanceAdminLogin) {
      return (
        <PasswordUnlockScreen
          rememberedUser={rememberedUser}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onUnlocked={handleAuthenticated}
          isOffline={isOffline}
          onPlayOfflineChess={() => setOfflineChessActive(true)}
          onUseAnotherAccount={() => {
            clearRememberedUser();
            setRememberedUser(null);
            setAuthNoticeError(null);
          }}
          onMaintenanceBlocked={(msg) =>
            setMaintenance({
              enabled: true,
              message: msg || 'تم توقيف التطبيق للصيانة وشكراً',
              updatedAt: Date.now(),
            })
          }
          authNoticeError={authNoticeError}
        />
      );
    }

    return (
      <AuthScreen
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onAuthenticated={handleAuthenticated}
        savedAccounts={savedAccounts}
        switchingAccountId={switchingAccountId}
        authNoticeError={authNoticeError}
        isOffline={isOffline}
        onPlayOfflineChess={() => setOfflineChessActive(true)}
        maintenanceAdminMode={(maintenance.enabled || redirect.enabled) && maintenanceAdminLogin}
        onBackToMaintenance={() => setMaintenanceAdminLogin(false)}
        onMaintenanceBlocked={(msg) => {
          setMaintenanceAdminLogin(false);
          setMaintenance({
            enabled: true,
            message: msg || 'تم توقيف التطبيق للصيانة وشكراً',
            updatedAt: Date.now(),
          });
        }}
        onSelectSavedAccount={handleSwitchToSavedAccount}
        onRemoveSavedAccount={(userId) => {
          setSavedAccounts(removeSavedAccount(userId));
          setAuthNoticeError(null);
        }}
      />
    );
  }

  if (redirect.enabled && getSafeExternalHttpUrl(redirect.targetUrl) && !isPrimaryAdmin(me)) {
    return (
      <RedirectScreen
        redirect={redirect}
        isSignedInNonAdmin
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onRefreshStatus={refreshMaintenanceStatus}
        isOffline={isOffline}
        onPlayOfflineChess={() => setOfflineChessActive(true)}
        onAdminLoginClick={() => {
          handleLogout();
          setMaintenanceAdminLogin(true);
        }}
      />
    );
  }

  if (maintenance.enabled && !isPrimaryAdmin(me)) {
    return (
      <MaintenanceScreen
        maintenance={maintenance}
        isSignedInNonAdmin
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onRefreshStatus={refreshMaintenanceStatus}
        isOffline={isOffline}
        onPlayOfflineChess={() => setOfflineChessActive(true)}
        onAdminLoginClick={() => {
          handleLogout();
          setMaintenanceAdminLogin(true);
        }}
      />
    );
  }

  const unreadTotal = messages.filter(
    (m) => m.senderId !== me.id && !m.readBy.includes(me.id)
  ).length;

  const viewedProfileUser = users.find((u) => u.id === (profileUserId || me.id)) || me;

  const TAB_TITLES: Record<AppTab, string> = {
    feed: tr('الرئيسية', 'Home'),
    reels: tr('الريلز', 'Reels'),
    live: tr('البث المباشر', 'Live'),
    chats: tr('الدردشة', 'Chats'),
    studio: tr('التصاميم', 'Studio'),
    'oman-news': tr('أخبار عُمان', 'Oman News'),
    innovations: tr('الابتكارات العلمية', 'Innovations'),
    games: tr('الألعاب', 'Games'),
    football: tr('الكورة', 'Football'),
    challenges: tr('التحديات', 'Challenges'),
    'grap-ai': tr('دليل التطبيق', 'App Guide'),
    profile: tr('حسابي', 'Profile'),
    admin: tr('إدارة التطبيق', 'Admin'),
  };

  const isMoreSectionActive = [
    'live',
    'football',
    'oman-news',
    'innovations',
    'games',
    'challenges',
    'grap-ai',
    'profile',
    'admin',
  ].includes(activeTab);

  const safeAdminPreviewUrl =
    adminPreviewUrl && isPrimaryAdmin(me) ? getSafeExternalHttpUrl(adminPreviewUrl) : null;

  if (safeAdminPreviewUrl && isPrimaryAdmin(me)) {
    return (
      <div className="min-h-[100dvh] h-[100dvh] flex flex-col bg-slate-950 text-white">
        <div className="bg-indigo-700 border-b border-indigo-500/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setAdminPreviewUrl(null)}
              className="min-h-[40px] px-4 rounded-xl bg-white text-indigo-800 hover:bg-indigo-50 text-xs font-extrabold flex items-center gap-1.5 shrink-0 shadow-xs transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{tr('إرجاع إلى الرابط الأصلي', 'Return to original URL')}</span>
            </button>
            <div className="min-w-0">
              <p className="text-xs font-bold flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{tr('تجربة الرابط (تظهر للمدير فقط)', 'Link preview (Admin only)')}</span>
              </p>
              <p className="text-[11px] text-indigo-100 truncate" dir="ltr">
                {safeAdminPreviewUrl}
              </p>
            </div>
          </div>

          <a
            href={safeAdminPreviewUrl}
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 border border-indigo-400/50 text-white text-[11px] font-semibold flex items-center gap-1.5 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{tr('فتح في المتصفح', 'Open in browser')}</span>
          </a>
        </div>

        <iframe
          src={safeAdminPreviewUrl}
          title={tr('معاينة الرابط المحدث', 'Updated link preview')}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"
          className="w-full flex-1 border-0 bg-white"
        />
      </div>
    );
  }

  return (
    <div
      className={`min-h-[100dvh] bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 overflow-x-clip ${
        isPhoneMode
          ? 'w-full max-w-[440px] mx-auto sm:border-x sm:border-slate-200 dark:sm:border-zinc-800 sm:shadow-xl pb-[calc(4.75rem+env(safe-area-inset-bottom))]'
          : isTabletMode
            ? 'w-full max-w-[1120px] mx-auto xl:border-x xl:border-slate-200 dark:xl:border-zinc-800 xl:shadow-lg'
            : 'w-full'
      }`}
    >
      {redirect.enabled && isPrimaryAdmin(me) && (() => {
        const safeTarget = getSafeExternalHttpUrl(redirect.targetUrl);
        let targetHost = '';
        if (safeTarget) {
          try {
            targetHost = new URL(safeTarget).host;
          } catch {
            targetHost = safeTarget;
          }
        }
        return (
          <div className="bg-indigo-600 text-white px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Link2 className="w-4 h-4 shrink-0" />
              <span className="font-bold truncate">
                {tr('تغيير وجهة الرابط نشط للمستخدمين', 'URL redirect is active for users')} {targetHost ? `→ ${targetHost}` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {safeTarget && (
                <button
                  type="button"
                  onClick={() => setAdminPreviewUrl(safeTarget)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-[11px] flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{tr('تجربة الرابط', 'Test link')}</span>
                </button>
              )}
              <button
                type="button"
                disabled={redirectQuickBusy}
                onClick={async () => {
                  setRedirectQuickBusy(true);
                  try {
                    const res = await apiRequest<{ redirect: RedirectState }>(
                      '/api/admin/redirect',
                      {
                        method: 'POST',
                        body: JSON.stringify({
                          enabled: false,
                          targetUrl: redirect.targetUrl,
                          message: redirect.message,
                          autoRedirect: redirect.autoRedirect,
                        }),
                      }
                    );
                    setRedirect(res.redirect);
                    saveAdminRedirectVault(res.redirect);
                    showToast(tr('تم إيقاف تحويل الرابط وعاد التطبيق للعمل محلياً', 'Redirect disabled and app restored locally'));
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : tr('تعذر إيقاف تحويل الرابط.', 'Unable to disable redirect.'));
                  } finally {
                    setRedirectQuickBusy(false);
                  }
                }}
                className="px-3 py-1 rounded-lg bg-white text-indigo-700 font-bold text-[11px] hover:bg-indigo-50 flex items-center gap-1 disabled:opacity-60"
              >
                <Power className="w-3.5 h-3.5" />
                <span>{tr('إيقاف التحويل', 'Disable redirect')}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {maintenance.enabled && isPrimaryAdmin(me) && (
        <div className="bg-amber-500 text-white px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Wrench className="w-4 h-4 shrink-0" />
            <span className="font-bold truncate">
              {tr('وضع الصيانة نشط للمستخدمين:', 'Maintenance mode active:')} «{maintenance.message || tr('تم توقيف التطبيق للصيانة وشكراً', 'App paused for maintenance')}»
            </span>
          </div>
          <button
            type="button"
            disabled={maintenanceQuickBusy}
            onClick={async () => {
              setMaintenanceQuickBusy(true);
              try {
                const res = await apiRequest<{ maintenance: MaintenanceState }>(
                  '/api/admin/maintenance',
                  {
                    method: 'POST',
                    body: JSON.stringify({ enabled: false, message: maintenance.message }),
                  }
                );
                setMaintenance(res.maintenance);
                showToast(tr('تم إعادة تشغيل التطبيق للجميع', 'App re-enabled for everyone'));
              } catch (err) {
                showToast(err instanceof Error ? err.message : tr('تعذر إيقاف وضع الصيانة.', 'Unable to disable maintenance mode.'));
              } finally {
                setMaintenanceQuickBusy(false);
              }
            }}
            className="px-3 py-1 rounded-lg bg-white text-amber-800 font-bold text-[11px] hover:bg-amber-50 flex items-center gap-1 shrink-0 disabled:opacity-60"
          >
            <Power className="w-3.5 h-3.5" />
            <span>{tr('تشغيل التطبيق للجميع', 'Enable app')}</span>
          </button>
        </div>
      )}

      {isOffline && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800/80 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 text-amber-900 dark:text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span className="font-bold truncate">
              {tr('انقطع الاتصال بالإنترنت — يمكنك اللعب بدون اتصال', 'Connection lost — play Chess vs Bot offline')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOfflineChessActive(true)}
            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1.5 shrink-0 transition"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{tr('اللعب بدون اتصال', 'Play Offline')}</span>
          </button>
        </div>
      )}

      {/* Dedicated Top Bar per Screen Mode */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-slate-200 dark:border-zinc-800">
        {isPhoneMode ? (
          /* PHONE MODE HEADER: Compact & Overflow-Proof (320px–440px) */
          <div className="w-full px-3 h-14 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className="flex items-center gap-1.5 min-w-0 shrink-0"
            >
              <img
                src="/pwa-512x512.png"
                alt="inwhatgrap"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-lg object-cover shrink-0"
              />
              <span className="hidden min-[380px]:inline text-base font-bold tracking-tight font-['Plus_Jakarta_Sans'] whitespace-nowrap">
                inwhatgrap
              </span>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowAccountSwitcher(true)}
                className="min-h-[38px] px-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/80 dark:bg-zinc-800/70 flex items-center gap-1 transition shrink-0"
                title={tr('تبديل الحساب أو إضافة حساب آخر', 'Switch or add another account')}
                aria-label={tr('تبديل الحساب أو إضافة حساب آخر', 'Switch or add another account')}
              >
                <Avatar src={me.avatarUrl} name={me.fullName} size="xs" />
                {savedAccounts.length > 1 && (
                  <span className="px-1 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold tabular-nums leading-none">
                    {savedAccounts.length}
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
              </button>

              <DeviceModeCycleButton
                compact
                onCycle={(next) => {
                  const labels = {
                    auto: tr('تلقائي حسب الشاشة', 'Auto by screen size'),
                    phone: tr('وضع الهاتف', 'Phone mode'),
                    tablet: tr('وضع الآيباد', 'iPad mode'),
                    desktop: tr('وضع الكمبيوتر', 'Desktop mode'),
                  };
                  showToast(tr(`تم التحويل إلى ${labels[next]}`, `Switched to ${labels[next]}`));
                }}
              />

              <LanguageQuickToggle compact />

              <button
                type="button"
                onClick={() => setShowAssistantModal(true)}
                className="min-h-[38px] px-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                aria-label={tr('المساعد السريع', 'Quick Assistant')}
                title={tr('اضغط وقل: ادخلني إلى الألعاب...', 'Tap and say: Open games...')}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span className="hidden min-[410px]:inline">{tr('المساعد', 'Assistant')}</span>
              </button>

              <button
                type="button"
                onClick={() => setSnapCameraView('camera')}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 flex items-center justify-center shrink-0 transition"
                title={tr('كاميرا الفلاتر والذكريات', 'Snap Filters & Memories')}
                aria-label={tr('كاميرا الفلاتر والذكريات', 'Snap Filters & Memories')}
              >
                <Camera className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setCreateKind('post')}
                className="min-h-[38px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                aria-label={tr('إنشاء محتوى', 'Create content')}
              >
                <PlusSquare className="w-4 h-4" />
                <span>{tr('إنشاء', 'Create')}</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-600 dark:text-zinc-300"
                aria-label={tr('تبديل المظهر', 'Toggle theme')}
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        ) : isTabletMode ? (
          /* IPAD / TABLET MODE HEADER: Clean Title + Device Controls */
          <div className="w-full px-4 h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveTab('feed')}
                className="flex items-center gap-2.5 shrink-0"
              >
                <img
                  src="/pwa-512x512.png"
                  alt="inwhatgrap"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-xl object-cover"
                />
                <span className="text-lg font-bold tracking-tight font-['Plus_Jakarta_Sans'] whitespace-nowrap">
                  inwhatgrap
                </span>
              </button>
              <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">/</span>
              <span className="text-sm font-bold text-slate-700 dark:text-zinc-200 truncate">
                {TAB_TITLES[activeTab]}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <DeviceModeCycleButton
                onCycle={(next) => {
                  const labels = {
                    auto: tr('تلقائي حسب الشاشة', 'Auto by screen size'),
                    phone: tr('وضع الهاتف', 'Phone mode'),
                    tablet: tr('وضع الآيباد', 'iPad mode'),
                    desktop: tr('وضع الكمبيوتر', 'Desktop mode'),
                  };
                  showToast(tr(`تم التحويل إلى ${labels[next]}`, `Switched to ${labels[next]}`));
                }}
              />
              <LanguageQuickToggle />
              <button
                type="button"
                onClick={() => setShowAccountSwitcher(true)}
                className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/80 dark:bg-zinc-800/70 hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 transition shrink-0"
                title={tr('تبديل الحساب أو إضافة حساب آخر', 'Switch or add another account')}
              >
                <Avatar src={me.avatarUrl} name={me.fullName} size="xs" />
                <span className="text-xs font-semibold max-w-[90px] truncate" dir="ltr">
                  @{me.username}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
              <button
                type="button"
                onClick={() => setShowAssistantModal(true)}
                className="min-h-[40px] px-3 rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <Headphones className="w-4 h-4 text-emerald-400" />
                <span>{tr('المساعد', 'Assistant')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSnapCameraView('camera')}
                className="min-h-[40px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                title={tr('كاميرا الفلاتر والذكريات', 'Snap Filters & Memories')}
              >
                <Camera className="w-4 h-4" />
                <span>{tr('سناب', 'Snap')}</span>
              </button>
              <button
                type="button"
                onClick={() => setCreateKind('post')}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <PlusSquare className="w-4 h-4" />
                <span>{tr('إنشاء', 'Create')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('تبديل المظهر', 'Toggle theme')}
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        ) : (
          /* DESKTOP MODE HEADER: Clean 3-Zone Navigation + Always-Visible More Button */
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className="flex items-center gap-2.5 shrink-0"
            >
              <img
                src="/pwa-512x512.png"
                alt="inwhatgrap"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-xl object-cover"
              />
              <span className="text-lg font-bold tracking-tight font-['Plus_Jakarta_Sans'] whitespace-nowrap">
                inwhatgrap
              </span>
            </button>

            {/* Zone 2: Desktop Single-Line Primary Nav + More Menu */}
            <nav className="flex items-center gap-4 text-sm font-medium overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab('feed')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeTab === 'feed'
                    ? 'border-emerald-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tr('الرئيسية', 'Home')}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reels')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeTab === 'reels'
                    ? 'border-rose-500 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tr('الريلز', 'Reels')}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('live')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'live'
                    ? 'border-rose-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Radio className="w-4 h-4 text-rose-600" />
                <span>{tr('مباشر', 'Live')}</span>
                {liveStreams.length > 0 && (
                  <span className="min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center animate-pulse tabular-nums">
                    {liveStreams.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('chats')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'chats'
                    ? 'border-emerald-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{tr('الدردشة', 'Chats')}</span>
                {unreadTotal > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadTotal}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('studio')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 ${
                  activeTab === 'studio'
                    ? 'border-indigo-500 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Palette className="w-4 h-4 text-indigo-500" />
                <span>{tr('التصاميم', 'Studio')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('oman-news')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 ${
                  activeTab === 'oman-news'
                    ? 'border-rose-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Newspaper className="w-4 h-4 text-rose-600" />
                <span>{tr('أخبار عُمان', 'Oman News')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('innovations')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 ${
                  activeTab === 'innovations'
                    ? 'border-indigo-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Atom className="w-4 h-4 text-indigo-600" />
                <span>{tr('الابتكارات', 'Innovations')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('games')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 ${
                  activeTab === 'games'
                    ? 'border-emerald-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Gamepad2 className="w-4 h-4 text-emerald-600" />
                <span>{tr('الألعاب', 'Games')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('football')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 ${
                  activeTab === 'football'
                    ? 'border-emerald-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Trophy className="w-4 h-4 text-emerald-600" />
                <span>{tr('الكورة', 'Football')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMobileMore(true)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 ${
                  showMobileMore || ['challenges', 'grap-ai', 'profile', 'admin'].includes(activeTab)
                    ? 'border-emerald-600 text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Menu className="w-4 h-4" />
                <span>{tr('المزيد', 'More')}</span>
              </button>
            </nav>

            {/* Zone 3: Primary Action + Compact Account & Screen Mode Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <DeviceModeCycleButton
                onCycle={(next) => {
                  const labels = {
                    auto: tr('تلقائي حسب الشاشة', 'Auto by screen size'),
                    phone: tr('وضع الهاتف', 'Phone mode'),
                    tablet: tr('وضع الآيباد', 'iPad mode'),
                    desktop: tr('وضع الكمبيوتر', 'Desktop mode'),
                  };
                  showToast(tr(`تم التحويل إلى ${labels[next]}`, `Switched to ${labels[next]}`));
                }}
              />
              <LanguageQuickToggle />
              <button
                type="button"
                onClick={() => setShowAccountSwitcher(true)}
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/80 dark:bg-zinc-800/70 hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 transition shrink-0"
                title={tr('تبديل الحساب أو إضافة حساب آخر', 'Switch or add another account')}
                aria-label={tr('تبديل الحساب أو إضافة حساب آخر', 'Switch or add another account')}
              >
                <Avatar src={me.avatarUrl} name={me.fullName} size="xs" />
                <span className="text-xs font-semibold max-w-[96px] truncate" dir="ltr">
                  @{me.username}
                </span>
                {savedAccounts.length > 1 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold tabular-nums leading-none">
                    {savedAccounts.length}
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
              </button>
              <button
                type="button"
                onClick={() => setShowAssistantModal(true)}
                className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                title={tr('اضغط وقل أو اكتب أمرك: مثلاً ادخلني إلى الألعاب', 'Tap and speak or type a command: e.g. Open games')}
              >
                <Headphones className="w-4 h-4 text-emerald-400" />
                <span>{tr('المساعد', 'Assistant')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSnapCameraView('camera')}
                className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                title={tr('كاميرا الفلاتر والذكريات', 'Snap Filters & Memories')}
              >
                <Camera className="w-4 h-4" />
                <span>{tr('كاميرا سناب', 'Snap Cam')}</span>
              </button>
              <button
                type="button"
                onClick={() => setCreateKind('post')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <PlusSquare className="w-4 h-4" />
                <span>{tr('إنشاء', 'Create')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('تبديل المظهر', 'Toggle theme')}
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title={tr('تسجيل الخروج', 'Log out')}
                aria-label={tr('تسجيل الخروج', 'Log out')}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Body Wrapper: iPad Side Rail vs Phone/Desktop Full Area */}
      <div className={isTabletMode ? 'flex min-h-[calc(100dvh-3.5rem)]' : ''}>
        {isTabletMode && (
          <aside className="w-[86px] shrink-0 sticky top-14 h-[calc(100dvh-3.5rem)] border-e border-slate-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md flex flex-col items-center justify-between py-3 px-1.5 overflow-y-auto no-scrollbar z-20">
            <div className="w-full space-y-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('feed')}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'feed'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Home className="w-5 h-5" />
                <span>{tr('الرئيسية', 'Home')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('reels')}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'reels'
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Film className="w-5 h-5" />
                <span>{tr('الريلز', 'Reels')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('live')}
                className={`relative w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'live'
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Radio className="w-5 h-5 text-rose-600" />
                <span>{tr('مباشر', 'Live')}</span>
                {liveStreams.length > 0 && (
                  <span className="absolute top-1.5 end-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center animate-pulse tabular-nums">
                    {liveStreams.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('chats')}
                className={`relative w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'chats'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <MessageCircle className="w-5 h-5" />
                <span>{tr('الدردشة', 'Chats')}</span>
                {unreadTotal > 0 && (
                  <span className="absolute top-1.5 end-2 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                    {unreadTotal}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('studio')}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'studio'
                    ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Palette className="w-5 h-5" />
                <span>{tr('التصاميم', 'Studio')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('oman-news')}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'oman-news'
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Newspaper className="w-5 h-5" />
                <span>{tr('الأخبار', 'News')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('innovations')}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'innovations'
                    ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Atom className="w-5 h-5" />
                <span>{tr('الابتكارات', 'Innovations')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('games')}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'games'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Gamepad2 className="w-5 h-5" />
                <span>{tr('الألعاب', 'Games')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('football')}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'football'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Trophy className="w-5 h-5" />
                <span>{tr('الكورة', 'Football')}</span>
              </button>
            </div>

            <div className="w-full space-y-1.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setProfileUserId(me.id);
                  setActiveTab('profile');
                }}
                className={`w-full min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  activeTab === 'profile'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Avatar src={me.avatarUrl} name={me.fullName} size="xs" />
                <span>{tr('حسابي', 'Profile')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMobileMore(true)}
                className={`w-full min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  showMobileMore || ['challenges', 'grap-ai', 'admin'].includes(activeTab)
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Menu className="w-5 h-5" />
                <span>{tr('المزيد', 'More')}</span>
              </button>
            </div>
          </aside>
        )}

        {/* Main Content */}
        <main className={isTabletMode ? 'flex-1 min-w-0' : 'w-full min-w-0'}>
        {activeTab === 'feed' && (
          <FeedView
            me={me}
            users={users}
            posts={posts}
            stories={stories}
            conversations={conversations}
            onlineUserIds={onlineUserIds}
            onCreatePost={() => setCreateKind('post')}
            onCreateStory={() => setCreateKind('story')}
            onOpenStoryGroup={(uid) => setStoryAuthorId(uid)}
            onOpenProfile={(uid) => {
              setProfileUserId(uid);
              setActiveTab('profile');
            }}
            onStartDirectChat={handleStartDirectChat}
            onOpenConversation={(convId) => {
              setActiveConversationId(convId);
              setActiveTab('chats');
            }}
            onStartDirectCall={handleStartDirectCall}
            onSharePost={(post) => setSharePost(post)}
            onPostUpdated={(updated) =>
              setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
            }
            onPostDeleted={(postId) =>
              setPosts((prev) => prev.filter((p) => p.id !== postId))
            }
            onSavedUpdated={(savedPosts) =>
              setMe((curr) => (curr ? { ...curr, savedPosts } : curr))
            }
            onToggleFollow={handleToggleFollow}
            onReportUser={setReportTarget}
            onNotify={showToast}
            onManageCloseFriends={() => setShowCloseFriendsModal(true)}
            onOpenSnapCamera={(v) => setSnapCameraView(v || 'camera')}
            memoriesCount={memories.length}
          />
        )}

        {activeTab === 'reels' && (
          <ReelsView
            me={me}
            users={users}
            posts={posts}
            onCreateReel={() => setCreateKind('reel')}
            onOpenProfile={(uid) => {
              setProfileUserId(uid);
              setActiveTab('profile');
            }}
            onStartDirectChat={handleStartDirectChat}
            onSharePost={(post) => setSharePost(post)}
            onPostUpdated={(updated) =>
              setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
            }
            onPostDeleted={(postId) =>
              setPosts((prev) => prev.filter((p) => p.id !== postId))
            }
            onNotify={showToast}
          />
        )}

        {activeTab === 'live' && (
          <LiveStreamsView
            me={me}
            users={users}
            streams={liveStreams}
            initialGamePreset={pendingLiveGamePreset}
            onClearGamePreset={() => setPendingLiveGamePreset(null)}
            onSendLiveWs={(payload) => {
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify(payload));
              }
            }}
            onRegisterLiveEventHandler={(fn) => {
              liveEventHandlerRef.current = fn;
            }}
            onOpenProfile={(uid) => {
              setProfileUserId(uid);
              setActiveTab('profile');
            }}
            onNotify={showToast}
          />
        )}

        {activeTab === 'football' && <FootballView />}

        {activeTab === 'chats' && (
          <ChatsWorkspace
            me={me}
            users={users}
            posts={posts}
            conversations={conversations}
            messages={messages}
            calls={calls}
            streaks={streaks}
            activeConversationId={activeConversationId}
            onlineUserIds={onlineUserIds}
            typingMap={typingMap}
            onSelectConversation={setActiveConversationId}
            onStartCall={handleStartCall}
            onSendTyping={handleSendTyping}
            onOpenProfile={(uid) => {
              setProfileUserId(uid);
              setActiveTab('profile');
            }}
            onOpenPostView={(post) => {
              setActiveTab(post.kind === 'reel' ? 'reels' : 'feed');
            }}
            onConversationCreated={(conv) =>
              setConversations((prev) =>
                prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]
              )
            }
            onConversationUpdated={(conv) =>
              setConversations((prev) => prev.map((c) => (c.id === conv.id ? conv : c)))
            }
            onConversationDeleted={(convId) =>
              setConversations((prev) => prev.filter((c) => c.id !== convId))
            }
            onMessageCreated={(msg) =>
              setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
            }
            onMessageDeleted={(msgId) =>
              setMessages((prev) => prev.filter((m) => m.id !== msgId))
            }
            onStreakUpdated={(updatedStreak) => {
              setStreaks((prev) => {
                const exists = prev.some((s) => s.id === updatedStreak.id);
                return exists
                  ? prev.map((s) => (s.id === updatedStreak.id ? updatedStreak : s))
                  : [...prev, updatedStreak];
              });
              showToast(tr(`تم تسجيل سناب اليوم · ستريك: ${updatedStreak.count}`, `Today's snap recorded · Streak: ${updatedStreak.count}`));
            }}
            onMeSnapUpdated={(snapCount) => {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }}
            onReportUser={setReportTarget}
          />
        )}

        {activeTab === 'studio' && (
          <DesignStudioView
            onPublishedPost={(post, snapCount) => {
              setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
              if (typeof snapCount === 'number') {
                setMe((curr) => (curr ? { ...curr, snapCount } : curr));
                setUsers((prev) =>
                  prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
                );
              }
              setActiveTab(post.kind === 'reel' ? 'reels' : 'feed');
              showToast(
                post.kind === 'reel'
                  ? tr('تم نشر تصميمك في الريلز', 'Your design was published to Reels')
                  : tr('تم نشر تصميمك في الرئيسية', 'Your design was published to Home')
              );
            }}
            onPublishedStory={(story, snapCount) => {
              setStories((prev) =>
                prev.some((s) => s.id === story.id) ? prev : [story, ...prev]
              );
              if (typeof snapCount === 'number') {
                setMe((curr) => (curr ? { ...curr, snapCount } : curr));
                setUsers((prev) =>
                  prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
                );
              }
              setActiveTab('feed');
              showToast(tr('تم نشر تصميمك كقصة لمدة 24 ساعة', 'Your design was published as a 24-hour story'));
            }}
            onNotify={showToast}
          />
        )}

        {activeTab === 'challenges' && (
          <ChallengesView
            me={me}
            users={users}
            challenges={challenges}
            weeklyChallenge={weeklyChallenge}
            onWeeklyChallengeUpdated={setWeeklyChallenge}
            onChallengeCreated={(ch) =>
              setChallenges((prev) => (prev.some((c) => c.id === ch.id) ? prev : [ch, ...prev]))
            }
            onChallengeUpdated={(ch) =>
              setChallenges((prev) =>
                prev.some((c) => c.id === ch.id)
                  ? prev.map((c) => (c.id === ch.id ? ch : c))
                  : [ch, ...prev]
              )
            }
            onChallengeDeleted={(cid) =>
              setChallenges((prev) => prev.filter((c) => c.id !== cid))
            }
            onOpenProfile={(uid) => {
              setProfileUserId(uid);
              setActiveTab('profile');
            }}
            onMeSnapUpdated={(snapCount) => {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }}
            onUserUpdated={(updated) => {
              setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
              setMe((curr) => (curr && curr.id === updated.id ? { ...curr, ...updated } : curr));
              setSavedAccounts(updateSavedAccountUser(updated));
            }}
            onNotify={showToast}
          />
        )}

        {activeTab === 'games' && (
          <GamesView
            me={me}
            users={users}
            gameScores={gameScores}
            chessTournaments={chessTournaments}
            chessChallenges={chessChallenges}
            boardRoomsList={boardRoomsList}
            activeBoardRoom={activeBoardRoom}
            onSetActiveBoardRoom={setActiveBoardRoom}
            onSetBoardRoomsList={setBoardRoomsList}
            onSendBoardWs={(payload) => {
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify(payload));
              }
            }}
            onRegisterVoiceSignalHandler={(fn) => {
              boardVoiceSignalHandlerRef.current = fn;
            }}
            onGameScoresUpdated={setGameScores}
            onMeSnapUpdated={(snapCount) => {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }}
            onTournamentCreated={(t) =>
              setChessTournaments((prev) =>
                prev.some((x) => x.id === t.id) ? prev : [t, ...prev]
              )
            }
            onTournamentUpdated={(t) =>
              setChessTournaments((prev) =>
                prev.some((x) => x.id === t.id)
                  ? prev.map((x) => (x.id === t.id ? t : x))
                  : [t, ...prev]
              )
            }
            onTournamentDeleted={(id) =>
              setChessTournaments((prev) => prev.filter((x) => x.id !== id))
            }
            onChallengeCreated={(c) =>
              setChessChallenges((prev) =>
                prev.some((x) => x.id === c.id) ? prev : [c, ...prev]
              )
            }
            onChallengeUpdated={(c) =>
              setChessChallenges((prev) =>
                prev.some((x) => x.id === c.id)
                  ? prev.map((x) => (x.id === c.id ? c : x))
                  : [c, ...prev]
              )
            }
            onChallengeDeleted={(id) =>
              setChessChallenges((prev) => prev.filter((x) => x.id !== id))
            }
            onSharedVictoryPost={(post) => {
              setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
              setActiveTab('feed');
              showToast(tr('تمت مشاركة انتصارك في الرئيسية', 'Your victory was shared to Home'));
            }}
            onOpenProfile={(uid) => {
              setProfileUserId(uid);
              setActiveTab('profile');
            }}
            onNotify={showToast}
            onStartGameBroadcast={(gameLabel) => {
              setPendingLiveGamePreset(gameLabel);
              setActiveTab('live');
            }}
          />
        )}

        {activeTab === 'oman-news' && (
          <OmanNewsView
            me={me}
            bulletins={omanNewsBulletins}
            onBulletinCreated={(b) =>
              setOmanNewsBulletins((prev) =>
                prev.some((x) => x.id === b.id) ? prev : [b, ...prev]
              )
            }
            onBulletinDeleted={(id) =>
              setOmanNewsBulletins((prev) => prev.filter((x) => x.id !== id))
            }
            onSharedNewsPost={(post) => {
              setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
              setActiveTab('feed');
              showToast(tr('تمت مشاركة الخبر في الرئيسية', 'News shared to Home'));
            }}
            onNotify={showToast}
          />
        )}

        {activeTab === 'innovations' && (
          <ScientificInnovationsView
            me={me}
            innovations={scientificInnovations}
            onInnovationCreated={(inv) =>
              setScientificInnovations((prev) =>
                prev.some((x) => x.id === inv.id) ? prev : [inv, ...prev]
              )
            }
            onInnovationUpdated={(inv) =>
              setScientificInnovations((prev) =>
                prev.some((x) => x.id === inv.id)
                  ? prev.map((x) => (x.id === inv.id ? inv : x))
                  : [inv, ...prev]
              )
            }
            onInnovationDeleted={(id) =>
              setScientificInnovations((prev) => prev.filter((x) => x.id !== id))
            }
            onSharedInnovationPost={(post) => {
              setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
              setActiveTab('feed');
              showToast(tr('تمت مشاركة الابتكار العلمي في الرئيسية', 'Scientific innovation shared to Home'));
            }}
            onNotify={showToast}
          />
        )}

        {activeTab === 'grap-ai' && (
          <GrapAiView
            me={me}
            onNavigateTab={(tab) => {
              if (tab === 'profile') setProfileUserId(me.id);
              if (tab === 'admin' && !isAdminOrAssistant(me)) return;
              setActiveTab(tab);
            }}
            onOpenAssistantModal={() => setShowAssistantModal(true)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            me={me}
            profileUser={viewedProfileUser}
            posts={posts}
            streaks={streaks}
            onlineUserIds={onlineUserIds}
            gameScore={gameScores.find((g) => g.userId === viewedProfileUser.id)}
            onUpdatedMe={(updated) => {
              setMe(updated);
              setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
              const remembered = saveRememberedUser(updated);
              if (remembered) setRememberedUser(remembered);
              setSavedAccounts(updateSavedAccountUser(updated));
              scheduleVaultSync(updated);
            }}
            onToggleFollow={handleToggleFollow}
            onStartDirectChat={handleStartDirectChat}
            onStartDirectCall={handleStartDirectCall}
            onDeletePost={handleDeletePost}
            onAdminUpdateUser={handleAdminUpdateUser}
            onAdminDeleteUser={handleAdminDeleteUser}
            onReportUser={setReportTarget}
            onOpenAccountSwitcher={() => setShowAccountSwitcher(true)}
            savedAccountsCount={savedAccounts.length}
            onManageCloseFriends={() => setShowCloseFriendsModal(true)}
            memories={memories}
            onOpenSnapCamera={(v) => setSnapCameraView(v || 'camera')}
            onDeleteMemory={async (id) => {
              await apiRequest(`/api/memories/${id}`, { method: 'DELETE' });
              setMemories((prev) => prev.filter((m) => m.id !== id));
              scheduleVaultSync();
              showToast(tr('تم حذف الصورة من الذكريات', 'Memory deleted'));
            }}
          />
        )}

        {activeTab === 'admin' && isAdminOrAssistant(me) && (
          <AdminPanelView
            me={me}
            users={users}
            posts={posts}
            stories={stories}
            conversations={conversations}
            streaks={streaks}
            reports={reports}
            maintenance={maintenance}
            onMaintenanceUpdated={setMaintenance}
            redirect={redirect}
            onRedirectUpdated={(next) => {
              setRedirect(next);
              saveAdminRedirectVault(next);
            }}
            onPreviewRedirectUrl={(url) => setAdminPreviewUrl(url)}
            onOpenWeeklyChallenge={() => setActiveTab('challenges')}
            onAdminUpdateUser={handleAdminUpdateUser}
            onAdminDeleteUser={handleAdminDeleteUser}
            onDeletePost={handleDeletePost}
            onDeleteStory={handleDeleteStory}
            onDeleteConversation={handleDeleteConversation}
            onStreakUpdated={(updatedStreak) =>
              setStreaks((prev) => {
                const exists = prev.some((s) => s.id === updatedStreak.id);
                return exists
                  ? prev.map((s) => (s.id === updatedStreak.id ? updatedStreak : s))
                  : [...prev, updatedStreak];
              })
            }
            onUserUpdated={(updated) => {
              setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
              setMe((curr) => (curr && curr.id === updated.id ? { ...curr, ...updated } : curr));
              setSavedAccounts(updateSavedAccountUser(updated));
            }}
            onReportUpdated={(rep) =>
              setReports((prev) =>
                prev.some((r) => r.id === rep.id)
                  ? prev.map((r) => (r.id === rep.id ? rep : r))
                  : [rep, ...prev]
              )
            }
            onOpenProfile={(uid) => {
              setProfileUserId(uid);
              setActiveTab('profile');
            }}
            onOpenConversation={(convId) => {
              setActiveConversationId(convId);
              setActiveTab('chats');
            }}
            onRestoredBackup={async () => {
              await loadBootstrap();
              showToast(tr('تمت استعادة النسخة الاحتياطية بنجاح', 'Backup restored successfully'));
            }}
          />
        )}
        {activeTab !== 'chats' && activeTab !== 'reels' && (
          <CreatorCopyrightBanner
            variant="footer"
            className="mt-6 border-t border-slate-200/70 dark:border-zinc-800/70 pb-20 md:pb-5"
          />
        )}
        </main>
      </div>

      {/* Unified "المزيد" Sheet/Modal for Phone, iPad & Desktop */}
      {showMobileMore && (
        <div
          className={`fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex ${
            isPhoneMode ? 'items-end justify-center' : 'items-center justify-center p-4'
          }`}
          onClick={() => setShowMobileMore(false)}
        >
          <div
            className={`w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-4 space-y-4 max-h-[88dvh] overflow-y-auto ${
              isPhoneMode
                ? 'max-w-[440px] rounded-t-3xl border-b-0 pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
                : 'max-w-lg rounded-3xl p-5 shadow-xl'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {isPhoneMode && (
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-zinc-700 rounded-full mx-auto" />
            )}
            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {tr('المزيد من أقسام وإعدادات التطبيق', 'More app sections & settings')}
              </span>
              <button
                type="button"
                onClick={() => setShowMobileMore(false)}
                className="w-9 h-9 rounded-full border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('إغلاق القائمة', 'Close menu')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Dedicated Screen Layout Mode Switcher */}
            <DeviceModeSelector
              onChanged={(next) => {
                const labels = {
                  auto: tr('الوضع التلقائي حسب حجم الشاشة', 'Auto mode by screen size'),
                  phone: tr('شاشة الهاتف المخصصة', 'Phone layout mode'),
                  tablet: tr('شاشة الآيباد المخصصة', 'iPad layout mode'),
                  desktop: tr('شاشة الكمبيوتر المخصصة', 'Desktop layout mode'),
                };
                showToast(tr(`تم تفعيل ${labels[next]}`, `Enabled ${labels[next]}`));
              }}
            />

            {/* App Language Switcher */}
            <div className="p-3 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-zinc-200">
                  <Globe className="w-4 h-4 text-emerald-600" />
                  <span>{tr('لغة التطبيق', 'App Language')}</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {preference === 'auto'
                    ? tr(
                        `تلقائي (${deviceLanguage === 'ar' ? 'عربي' : 'إنجليزي'})`,
                        `Auto (${deviceLanguage === 'ar' ? 'Arabic' : 'English'})`
                      )
                    : language === 'ar'
                      ? tr('العربية', 'Arabic')
                      : 'English'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['auto', 'ar', 'en'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setPreference(opt);
                      const msg =
                        opt === 'auto'
                          ? tr('تم ضبط اللغة تلقائياً حسب لغة جهازك', 'Language set to follow device language')
                          : opt === 'ar'
                            ? 'تم تحويل اللغة إلى العربية'
                            : 'Language switched to English';
                      showToast(msg);
                    }}
                    className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold border transition ${
                      preference === opt
                        ? 'border-emerald-500 bg-emerald-600 text-white'
                        : 'border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200'
                    }`}
                  >
                    {opt === 'auto' ? tr('تلقائي', 'Auto') : opt === 'ar' ? 'العربية' : 'English'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowMobileMore(false);
                  setSnapCameraView('camera');
                }}
                className="p-3 rounded-2xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 text-start flex items-center gap-2.5 transition"
              >
                <Camera className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{tr('كاميرا الفلاتر', 'Filter Camera')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('فلاتر وجه سناب', 'Snapchat face lenses')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileMore(false);
                  setSnapCameraView('memories');
                }}
                className="p-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/25 text-start flex items-center gap-2.5 transition"
              >
                <Images className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold">
                    {tr('الذكريات الخاصة', 'Private Memories')} ({memories.length})
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('صورك المحفوظة سحابياً', 'Saved cloud photos')}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('live');
                  setShowMobileMore(false);
                }}
                className={`col-span-2 p-3 rounded-2xl border text-start flex items-center justify-between gap-2.5 transition ${
                  activeTab === 'live'
                    ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                    : 'border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Radio className="w-5 h-5 text-rose-600 shrink-0" />
                  <div>
                    <p className="text-xs font-bold">{tr('البثوث المباشرة', 'Live Broadcasts')}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {tr('ابدأ بثاً مباشراً بالكاميرا والصوت الآن', 'Go live with video & audio now')}
                    </p>
                  </div>
                </div>
                {liveStreams.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold animate-pulse tabular-nums">
                    {liveStreams.length} {tr('مباشر', 'LIVE')}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('oman-news');
                  setShowMobileMore(false);
                }}
                className={`p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                  activeTab === 'oman-news'
                    ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                    : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40'
                }`}
              >
                <Newspaper className="w-5 h-5 text-rose-600 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{tr('أخبار عُمان', 'Oman News')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('إجازات واقتصاد', 'Holidays & economy')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('innovations');
                  setShowMobileMore(false);
                }}
                className={`p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                  activeTab === 'innovations'
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40'
                }`}
              >
                <Atom className="w-5 h-5 text-indigo-600 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{tr('الابتكارات العلمية', 'Scientific Innovations')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('ابتكارات وأفكار', 'Ideas & breakthroughs')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('games');
                  setShowMobileMore(false);
                }}
                className={`p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                  activeTab === 'games'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40'
                }`}
              >
                <Gamepad2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{tr('الألعاب', 'Games')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('شطرنج · هوكي · كيرم', 'Chess · Hockey · Carrom')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('football');
                  setShowMobileMore(false);
                }}
                className={`p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                  activeTab === 'football'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20'
                }`}
              >
                <Trophy className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{tr('الكورة', 'Football')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('النتائج والترتيب المباشر', 'Live scores & tables')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('challenges');
                  setShowMobileMore(false);
                }}
                className={`p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                  activeTab === 'challenges'
                    ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40'
                }`}
              >
                <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{tr('التحديات', 'Challenges')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('شارك واربح', 'Join & win')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('grap-ai');
                  setShowMobileMore(false);
                }}
                className={`p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                  activeTab === 'grap-ai'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40'
                }`}
              >
                <BookOpen className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{tr('دليل التطبيق', 'App Guide')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('مواصفات ومقارنة', 'Specs & compare')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setProfileUserId(me.id);
                  setActiveTab('profile');
                  setShowMobileMore(false);
                }}
                className={`p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                  activeTab === 'profile'
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40'
                }`}
              >
                {me.avatarUrl ? (
                  <Avatar src={me.avatarUrl} name={me.fullName} size="xs" />
                ) : (
                  <UserIcon className="w-5 h-5 text-slate-600 dark:text-zinc-300 shrink-0" />
                )}
                <div>
                  <p className="text-xs font-bold">{tr('حسابي', 'My Profile')}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('الملف والنسخة', 'Profile & backup')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileMore(false);
                  setShowAccountSwitcher(true);
                }}
                className="col-span-2 p-3 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 text-start flex items-center justify-between gap-2.5 transition"
              >
                <div className="flex items-center gap-2.5">
                  <Users className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {tr('تبديل أو إضافة حساب آخر', 'Switch or add another account')}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {tr('الحساب الحالي:', 'Current account:')} @{me.username}
                    </p>
                  </div>
                </div>
                {savedAccounts.length > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold tabular-nums">
                    {savedAccounts.length}
                  </span>
                )}
              </button>

              {isAdminOrAssistant(me) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('admin');
                    setShowMobileMore(false);
                  }}
                  className={`col-span-2 p-3 rounded-2xl border text-start flex items-center gap-2.5 transition ${
                    activeTab === 'admin'
                      ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                      : 'border-rose-200/70 dark:border-rose-900/40 bg-rose-50/40 dark:bg-rose-950/15'
                  }`}
                >
                  {me.role === 'admin' ? (
                    <Shield className="w-5 h-5 text-rose-600 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      {me.role === 'admin'
                        ? tr('إدارة التطبيق', 'App Administration')
                        : tr('لوحة مساعد المدير', 'Assistant Admin Panel')}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {me.role === 'admin'
                        ? tr('لوحة المدير والتحكم الكامل', 'Admin dashboard & full control')
                        : tr('صلاحيات المساعد الاحتياطي لإدارة المحتوى والبلاغات', 'Backup assistant permissions for content & reports')}
                    </p>
                  </div>
                </button>
              )}
            </div>

            {/* Quick Utilities Row */}
            <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <PWAInstallButton />
                {notifPermission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={requestNotifications}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
                      notifPermission === 'granted'
                        ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {notifPermission === 'granted' ? (
                      <BellRing className="w-4 h-4" />
                    ) : (
                      <Bell className="w-4 h-4" />
                    )}
                    <span>
                      {notifPermission === 'granted'
                        ? tr('الإشعارات مفعّلة', 'Notifications enabled')
                        : tr('تفعيل الإشعارات', 'Enable notifications')}
                    </span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <LogOut className="w-4 h-4" />
                <span>{tr('تسجيل الخروج', 'Log out')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Phone Bottom Tab Bar (5 Equal Columns — "المزيد" Always Visible) */}
      {isPhoneMode && (
        <nav
          aria-label={tr('شريط التنقل للهاتف', 'Phone navigation bar')}
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-slate-200 dark:border-zinc-800 grid grid-cols-5 items-stretch pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
        >
          <button
            type="button"
            onClick={() => {
              setShowMobileMore(false);
              setActiveTab('feed');
            }}
            className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap ${
              activeTab === 'feed' && !showMobileMore
                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Home className="w-5 h-5 shrink-0" />
            <span className="text-[11px] leading-tight">{tr('الرئيسية', 'Home')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowMobileMore(false);
              setActiveTab('reels');
            }}
            className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap ${
              activeTab === 'reels' && !showMobileMore
                ? 'text-rose-600 dark:text-rose-400 font-bold'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Film className="w-5 h-5 shrink-0" />
            <span className="text-[11px] leading-tight">{tr('الريلز', 'Reels')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowMobileMore(false);
              setActiveTab('chats');
            }}
            className={`relative min-h-[50px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap ${
              activeTab === 'chats' && !showMobileMore
                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <span className="text-[11px] leading-tight">{tr('الدردشة', 'Chats')}</span>
            {unreadTotal > 0 && (
              <span className="absolute top-1 end-2 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                {unreadTotal}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowMobileMore(false);
              setActiveTab('studio');
            }}
            className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap ${
              activeTab === 'studio' && !showMobileMore
                ? 'text-indigo-600 dark:text-indigo-400 font-bold'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Palette className="w-5 h-5 shrink-0" />
            <span className="text-[11px] leading-tight">{tr('التصاميم', 'Studio')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMobileMore((v) => !v)}
            className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 whitespace-nowrap ${
              showMobileMore || isMoreSectionActive
                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Menu className="w-5 h-5 shrink-0" />
            <span className="text-[11px] leading-tight">{tr('المزيد', 'More')}</span>
          </button>
        </nav>
      )}

      {/* Modals & Real-Time Overlays */}
      {createKind && (
        <CreateModal
          initialKind={createKind}
          closeFriendsCount={me.closeFriendIds?.length || 0}
          onOpenCloseFriendsManager={() => setShowCloseFriendsModal(true)}
          onOpenSnapCamera={(v) => setSnapCameraView(v || 'camera')}
          onClose={() => setCreateKind(null)}
          onCreatedPost={(post, snapCount) => {
            setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
            if (typeof snapCount === 'number') {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }
            setActiveTab(post.kind === 'reel' ? 'reels' : 'feed');
            scheduleVaultSync();
            showToast(
              post.kind === 'reel'
                ? tr('تم نشر الريلز بنجاح', 'Reel published successfully')
                : tr('تم نشر المنشور بنجاح', 'Post published successfully')
            );
          }}
          onCreatedStory={(story, snapCount) => {
            setStories((prev) =>
              prev.some((s) => s.id === story.id) ? prev : [story, ...prev]
            );
            if (typeof snapCount === 'number') {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }
            scheduleVaultSync();
            showToast(
              story.audience === 'close_friends'
                ? tr('تمت إضافة قصتك للأصدقاء المقربين لمدة 24 ساعة', 'Added to Close Friends story for 24 hours')
                : tr('تمت إضافة قصتك لمدة 24 ساعة', 'Your story was added for 24 hours')
            );
          }}
        />
      )}

      {snapCameraView && (
        <SnapCameraModal
          me={me}
          memories={memories}
          initialView={snapCameraView}
          onClose={() => setSnapCameraView(null)}
          onMemorySaved={(memory, snapCount) => {
            setMemories((prev) =>
              prev.some((m) => m.id === memory.id) ? prev : [memory, ...prev]
            );
            if (typeof snapCount === 'number') {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }
            scheduleVaultSync();
          }}
          onMemoryDeleted={(memoryId) => {
            setMemories((prev) => prev.filter((m) => m.id !== memoryId));
            scheduleVaultSync();
          }}
          onCreatedStory={(story, snapCount) => {
            setStories((prev) =>
              prev.some((s) => s.id === story.id) ? prev : [story, ...prev]
            );
            if (typeof snapCount === 'number') {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }
            scheduleVaultSync();
          }}
          onCreatedPost={(post, snapCount) => {
            setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
            if (typeof snapCount === 'number') {
              setMe((curr) => (curr ? { ...curr, snapCount } : curr));
              setUsers((prev) =>
                prev.map((u) => (u.id === me.id ? { ...u, snapCount } : u))
              );
            }
            scheduleVaultSync();
          }}
          onNotify={showToast}
        />
      )}

      {showCloseFriendsModal && (
        <CloseFriendsModal
          me={me}
          users={users}
          onClose={() => setShowCloseFriendsModal(false)}
          onUpdatedMe={(updated) => {
            setMe(updated);
            setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
            const remembered = saveRememberedUser(updated);
            if (remembered) setRememberedUser(remembered);
            setSavedAccounts(updateSavedAccountUser(updated));
            scheduleVaultSync(updated);
            showToast(tr('تم حفظ قائمة الأصدقاء المقربين', 'Close Friends list saved'));
          }}
        />
      )}

      <StoryViewerModal
        me={me}
        users={users}
        stories={stories}
        initialAuthorId={storyAuthorId}
        onClose={() => setStoryAuthorId(null)}
        onViewStory={(storyId) => {
          apiRequest(`/api/stories/${storyId}/view`, { method: 'POST' }).catch(() => {});
        }}
        onDeleteStory={handleDeleteStory}
        onReplyToAuthor={handleReplyToStoryAuthor}
      />

      <ShareToChatModal
        me={me}
        users={users}
        conversations={conversations}
        post={sharePost}
        onClose={() => setSharePost(null)}
        onSent={(convId) => {
          setSharePost(null);
          setActiveConversationId(convId);
          setActiveTab('chats');
          showToast(tr('تمت المشاركة في الدردشة', 'Shared in chat'));
        }}
      />

      {reportTarget && (
        <ReportBlockModal
          key={`${reportTarget.user.id}_${reportTarget.contextType}_${reportTarget.contextId || ''}`}
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onSubmitted={(res) => {
            if (Array.isArray(res.blockedUsers)) {
              setMe((curr) => (curr ? { ...curr, blockedUsers: res.blockedUsers } : curr));
            }
            if (res.adminConversation) {
              const conv = res.adminConversation;
              setConversations((prev) =>
                prev.some((c) => c.id === conv.id)
                  ? prev.map((c) => (c.id === conv.id ? conv : c))
                  : [conv, ...prev]
              );
            }
            if (res.adminMessage) {
              const msg = res.adminMessage;
              setMessages((prev) =>
                prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
              );
            }
            setReports((prev) =>
              prev.some((r) => r.id === res.report.id) ? prev : [res.report, ...prev]
            );
            showToast(
              res.report.kind === 'block'
                ? tr('تم إرسال طلب الحظر والسبب للمدير', 'Block request and reason sent to admin')
                : tr('تم إرسال البلاغ والسبب للمدير', 'Report and reason sent to admin')
            );
          }}
        />
      )}

      <CallOverlay
        me={me}
        users={users}
        conversations={conversations}
        activeCall={activeCall}
        incomingCall={incomingCall}
        wsRef={wsRef}
        onAcceptIncoming={handleAcceptIncomingCall}
        onRejectIncoming={handleRejectIncomingCall}
        onHangupActive={handleHangupActiveCall}
      />

      {showAccountSwitcher && (
        <AccountSwitcherModal
          activeUser={me}
          savedAccounts={savedAccounts}
          switchingAccountId={switchingAccountId}
          onClose={() => setShowAccountSwitcher(false)}
          onSwitchAccount={handleSwitchToSavedAccount}
          onRemoveAccount={handleRemoveSavedAccount}
          onAddedAccount={handleAuthenticated}
        />
      )}

      {showAssistantModal && (
        <QuickAssistantModal
          me={me}
          onClose={() => setShowAssistantModal(false)}
          onNavigateTab={(tab) => {
            if (tab === 'profile') setProfileUserId(me.id);
            if (tab === 'admin' && !isAdminOrAssistant(me)) return;
            setActiveTab(tab);
          }}
          onOpenCreate={(kind) => setCreateKind(kind)}
          onToggleDark={() => setDarkMode((d) => !d)}
          onNotify={showToast}
        />
      )}

      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
