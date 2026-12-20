import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import type { BoardGameKind, ChessClientState, GameDifficulty } from './src/types.ts';
import {
  applyChessMove,
  chooseBestChessMove,
  createInitialChessState,
} from './src/games/chessEngine.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');
const ADMIN_LINK_CONFIG_FILE = path.resolve(DATA_DIR, 'admin-link-state.json');
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const SESSION_SECRET_FILE = path.resolve(DATA_DIR, '.session_secret');

function loadOrCreateSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const existing = fs.readFileSync(SESSION_SECRET_FILE, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

interface StoredStreak {
  id: string;
  userIds: [string, string];
  count: number;
  lastSnapAtByUser: Record<string, number>;
  lastStreakDay: string | null;
  updatedAt: number;
}

interface StoredChallengeEntry {
  id: string;
  authorId: string;
  caption: string;
  mediaUrl?: string;
  mediaType: 'text' | 'image' | 'video';
  likes: string[];
  createdAt: number;
}

interface StoredChallenge {
  id: string;
  creatorId: string;
  title: string;
  description: string;
  prize: string;
  mediaRequirement: 'any' | 'image' | 'video' | 'text';
  status: 'open' | 'completed';
  winnerEntryId?: string;
  winnerUserId?: string;
  winnerNote?: string;
  decidedAt?: number;
  entries: StoredChallengeEntry[];
  createdAt: number;
}

interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  contact: string;
  passwordHash: string | null;
  bio: string;
  avatarUrl: string;
  role: 'admin' | 'assistant_admin' | 'user';
  isVerified: boolean;
  isSuspended: boolean;
  followers: string[];
  following: string[];
  savedPosts: string[];
  blockedUsers?: string[];
  closeFriendIds?: string[];
  showActivityStatus?: boolean;
  lastActiveAt?: number;
  followerBoost?: number;
  followingBoost?: number;
  snapCount?: number;
  createdAt: number;
  isShowcase?: boolean;
}

interface StoredComment {
  id: string;
  authorId: string;
  text: string;
  createdAt: number;
}

interface StoredPost {
  id: string;
  authorId: string;
  kind: 'post' | 'reel';
  mediaUrl: string;
  mediaType: 'image' | 'video' | 'text-card';
  caption: string;
  location: string;
  bgTheme?: string;
  likes: string[];
  comments: StoredComment[];
  createdAt: number;
}

interface StoredStory {
  id: string;
  authorId: string;
  mediaUrl: string;
  mediaType: 'image' | 'video' | 'text';
  textOverlay?: string;
  bgTheme?: string;
  audience?: 'all' | 'close_friends';
  viewers: string[];
  createdAt: number;
  expiresAt: number;
}

interface StoredConversation {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description?: string;
  avatarUrl: string;
  creatorId: string;
  adminIds: string[];
  memberIds: string[];
  createdAt: number;
  updatedAt: number;
  lastMessagePreview?: string;
  lastMessageAt?: number;
}

interface StoredMessage {
  id: string;
  conversationId: string;
  senderId: string;
  kind: 'text' | 'image' | 'video' | 'audio' | 'sticker' | 'shared_post' | 'call_event';
  text: string;
  mediaUrl?: string;
  audioUrl?: string;
  sharedPostId?: string;
  readBy: string[];
  createdAt: number;
}

interface StoredCall {
  id: string;
  conversationId: string;
  callerId: string;
  targetUserIds: string[];
  callType: 'audio' | 'video';
  isGroup: boolean;
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  startedAt: number;
  answeredAt?: number;
  endedAt?: number;
  durationSec?: number;
}

export type StoredAnyLeaderboardKey = 'chess';

export interface StoredGameScore {
  userId: string;
  totalPoints: number;
  totalWins: number;
  chessWins: number;
  winStreak: number;
  updatedAt: number;
}

interface StoredChessTournamentWinner {
  rank: 1 | 2 | 3;
  userId: string;
  points: number;
  rewardLabel: string;
}

interface StoredChessTournament {
  id: string;
  title: string;
  description: string;
  prizeFirst: string;
  prizeSecond: string;
  prizeThird: string;
  status: 'open' | 'completed';
  participantIds: string[];
  scoresByUser: Record<string, number>;
  winners?: StoredChessTournamentWinner[];
  creatorId: string;
  createdAt: number;
  completedAt?: number;
}

interface StoredChessChallenge {
  id: string;
  title: string;
  description: string;
  kind: 'open_1v1' | 'ai_skill';
  difficulty: GameDifficulty;
  timeControlSec: number;
  rewardPoints: number;
  rewardSnaps: number;
  creatorId: string;
  acceptedByUserId?: string;
  completedByUserIds: string[];
  roomId?: string;
  roomCode?: string;
  status: 'open' | 'active' | 'completed';
  winnerUserId?: string;
  createdAt: number;
}

interface StoredModerationReport {
  id: string;
  reporterId: string;
  targetUserId: string;
  kind: 'report' | 'block';
  reason: string;
  contextType: 'user' | 'post' | 'chat';
  contextId?: string;
  conversationId?: string;
  status: 'pending' | 'resolved' | 'dismissed';
  adminAction?: 'suspended' | 'deleted' | 'dismissed' | 'note';
  adminNote?: string;
  createdAt: number;
  resolvedAt?: number;
}

type StoredOmanNewsCategory =
  | 'holidays'
  | 'economy'
  | 'social'
  | 'cultural'
  | 'political'
  | 'sports';

interface StoredOmanBulletin {
  id: string;
  authorId: string;
  title: string;
  summary: string;
  category: StoredOmanNewsCategory;
  sourceName: string;
  sourceUrl?: string;
  publishedAt?: number;
  fetchedAt?: number;
  publishedDateText?: string;
  createdAt: number;
}

type StoredInnovationField =
  | 'ai_tech'
  | 'energy'
  | 'medicine'
  | 'space'
  | 'environment'
  | 'engineering'
  | 'other';

interface StoredScientificInnovation {
  id: string;
  authorId: string;
  authorName?: string;
  origin: 'ai' | 'user' | 'admin';
  title: string;
  summary: string;
  details: string;
  field: StoredInnovationField;
  sourceName: string;
  sourceUrl?: string;
  imageUrl?: string;
  publishedAt: number;
  fetchedAt: number;
  publishedDateText?: string;
  likes: string[];
  createdAt: number;
  updatedAt: number;
}

interface StoredGrapAiMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: number;
}

interface StoredGrapAiSession {
  id: string;
  userId: string;
  title: string;
  messages: StoredGrapAiMessage[];
  createdAt: number;
  updatedAt: number;
}

interface StoredMemory {
  id: string;
  userId: string;
  mediaUrl: string;
  mediaType: 'image';
  filterId: string;
  filterLabel: string;
  faceMaskId?: string;
  faceMaskLabel?: string;
  caption?: string;
  createdAt: number;
}

interface StoredSticker {
  id: string;
  userId: string;
  imageUrl: string;
  audioUrl?: string;
  label?: string;
  durationSec?: number;
  createdAt: number;
}

const DEFAULT_MAINTENANCE_MESSAGE = 'تم توقيف التطبيق للصيانة وشكراً';
const DEFAULT_MAINTENANCE_MESSAGE_EN = 'The app is currently paused for maintenance. Thank you!';
const DEFAULT_REDIRECT_MESSAGE = 'يتوفر تحديث جديد للتطبيق — اضغط للانتقال إلى النسخة المحدثة';
const DEFAULT_REDIRECT_MESSAGE_EN = 'A new app update is available — tap to open the updated version';
const DEFAULT_WEEKLY_CHALLENGE_TITLE = 'التحدي الأسبوعي';
const DEFAULT_WEEKLY_CHALLENGE_DESC =
  'تفاعل خلال هذا الأسبوع عبر المنشورات والريلز والتعليقات والإعجابات والقصص والمشاركات في التحديات، ليتم اختيار أفضل عضو متفاعل في الأسبوع ومنحه المكافأة المحددة.';
const DEFAULT_WEEKLY_CHALLENGE_REWARD = 'وسام أفضل متفاعل في الأسبوع + 50 نقطة سناب';

function getReqLang(req: Request): 'ar' | 'en' {
  const header = String(req.headers['x-app-lang'] || '').trim().toLowerCase();
  if (header.startsWith('en')) return 'en';
  if (header.startsWith('ar')) return 'ar';
  const accept = String(req.headers['accept-language'] || '').trim().toLowerCase();
  if (accept && !accept.startsWith('ar')) return 'en';
  return 'ar';
}

function pickLang(req: Request, ar: string, en: string): string {
  return getReqLang(req) === 'en' ? en : ar;
}

interface StoredMaintenanceState {
  enabled: boolean;
  message: string;
  updatedAt: number;
}

interface StoredRedirectState {
  enabled: boolean;
  targetUrl: string;
  message: string;
  autoRedirect: boolean;
  updatedAt: number;
}

interface StoredWeeklyChallengeHistoryItem {
  id: string;
  weekLabel: string;
  title: string;
  rewardLabel: string;
  rewardSnaps: number;
  winnerUserId: string;
  winnerScore: number;
  winnerNote?: string;
  decidedAt: number;
}

interface StoredWeeklyChallengeState {
  title: string;
  description: string;
  weekLabel: string;
  rewardLabel: string;
  rewardSnaps: number;
  status: 'open' | 'completed';
  weekStartedAt: number;
  winnerUserId?: string;
  winnerScore?: number;
  winnerNote?: string;
  decidedAt?: number;
  updatedAt: number;
  history: StoredWeeklyChallengeHistoryItem[];
}

interface DatabaseSchema {
  users: StoredUser[];
  posts: StoredPost[];
  stories: StoredStory[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  calls: StoredCall[];
  streaks: StoredStreak[];
  challenges: StoredChallenge[];
  gameScores: StoredGameScore[];
  chessTournaments: StoredChessTournament[];
  chessChallenges: StoredChessChallenge[];
  reports: StoredModerationReport[];
  omanNewsBulletins: StoredOmanBulletin[];
  scientificInnovations: StoredScientificInnovation[];
  grapAiSessions: StoredGrapAiSession[];
  memories: StoredMemory[];
  stickers: StoredSticker[];
  maintenance: StoredMaintenanceState;
  redirect: StoredRedirectState;
  weeklyChallenge: StoredWeeklyChallengeState;
}

const REMOVED_SHOWCASE_USER_IDS = new Set([
  'usr_noor_arch',
  'usr_tariq_coffee',
  'usr_layla_sky',
  'usr_oman_news',
]);

function createInitialSeed(): DatabaseSchema {
  const now = Date.now();
  const oneHour = 3600 * 1000;

  const conversations: StoredConversation[] = [
    {
      id: 'conv_community_lounge',
      type: 'group',
      name: 'مجتمع inwhatgrap العام',
      description: 'قروب مفتوح للأعضاء لمشاركة المنشورات والريلز والمكالمات الجماعية.',
      avatarUrl: '/pwa-512x512.png',
      creatorId: 'usr_admin_sole',
      adminIds: ['usr_admin_sole'],
      memberIds: [],
      createdAt: now - oneHour * 10,
      updatedAt: now - 1000 * 60 * 15,
      lastMessagePreview: 'مرحباً بالجميع في القروب الموحد!',
      lastMessageAt: now - 1000 * 60 * 15,
    },
  ];

  const chessTournaments: StoredChessTournament[] = createSeedChessTournaments(now);
  const chessChallenges: StoredChessChallenge[] = createSeedChessChallenges(now);

  return {
    users: [],
    posts: [],
    stories: [],
    conversations,
    messages: [],
    calls: [],
    streaks: [],
    challenges: [],
    gameScores: [],
    chessTournaments,
    chessChallenges,
    reports: [],
    omanNewsBulletins: [],
    scientificInnovations: [],
    grapAiSessions: [],
    memories: [],
    stickers: [],
    maintenance: getEnvDefaultMaintenanceState(now),
    redirect: getEnvDefaultRedirectState(now),
    weeklyChallenge: {
      title: DEFAULT_WEEKLY_CHALLENGE_TITLE,
      description: DEFAULT_WEEKLY_CHALLENGE_DESC,
      weekLabel: 'الأسبوع الحالي',
      rewardLabel: DEFAULT_WEEKLY_CHALLENGE_REWARD,
      rewardSnaps: 50,
      status: 'open',
      weekStartedAt: now,
      updatedAt: now,
      history: [],
    },
  };
}

function createSeedChessTournaments(now = Date.now()): StoredChessTournament[] {
  return [
    {
      id: 'ctourn_season_1',
      title: 'بطولة المراكز الأولى للشطرنج — الموسم الأول',
      description:
        'انضم للمنافسة الرسمية واجمع النقاط عبر مباريات الشطرنج الفردي 1v1 لاعتلاء المراكز الثلاثة الأولى.',
      prizeFirst: 'كأس المركز الأول الذهبي + 100 سناب',
      prizeSecond: 'ميدالية المركز الثاني الفضية + 60 سناب',
      prizeThird: 'ميدالية المركز الثالث البرونزية + 30 سناب',
      status: 'open',
      participantIds: [],
      scoresByUser: {},
      creatorId: 'usr_admin_sole',
      createdAt: now - 3600 * 1000 * 12,
    },
  ];
}

function createSeedChessChallenges(now = Date.now()): StoredChessChallenge[] {
  return [
    {
      id: 'cchl_seed_hard_ai',
      title: 'تحدي الأستاذ الكبير ضد الذكاء الاصطناعي',
      description: 'اهزم الذكاء الاصطناعي على المستوى الصعب في مباراة شطرنج كاملة 1v1.',
      kind: 'ai_skill',
      difficulty: 'hard',
      timeControlSec: 0,
      rewardPoints: 60,
      rewardSnaps: 15,
      creatorId: 'usr_admin_sole',
      completedByUserIds: [],
      status: 'open',
      createdAt: now - 3600 * 1000 * 8,
    },
    {
      id: 'cchl_seed_blitz',
      title: 'تحدي الشطرنج السريع (3 دقائق)',
      description: 'انتصر في مباراة شطرنج سريعة بزمن 3 دقائق ضد الذكاء أو أحد الأعضاء.',
      kind: 'ai_skill',
      difficulty: 'medium',
      timeControlSec: 180,
      rewardPoints: 40,
      rewardSnaps: 10,
      creatorId: 'usr_admin_sole',
      completedByUserIds: [],
      status: 'open',
      createdAt: now - 3600 * 1000 * 4,
    },
    {
      id: 'cchl_seed_open_1v1',
      title: 'تحدي 1v1 مفتوح على رقعة الشطرنج',
      description: 'تحدٍ مباشر مفتوح لكل محبي الشطرنج — اقبل التحدي وابدأ المواجهة أونلاين فوراً!',
      kind: 'open_1v1',
      difficulty: 'medium',
      timeControlSec: 0,
      rewardPoints: 50,
      rewardSnaps: 12,
      creatorId: 'usr_admin_sole',
      completedByUserIds: [],
      status: 'open',
      createdAt: now - 3600 * 1000 * 2,
    },
  ];
}

function normalizeStoredGameScore(raw: any): StoredGameScore | null {
  if (!raw || typeof raw.userId !== 'string') return null;
  const chessWins = typeof raw.chessWins === 'number' ? raw.chessWins : 0;
  return {
    userId: raw.userId,
    totalPoints: typeof raw.totalPoints === 'number' ? raw.totalPoints : chessWins * 30,
    totalWins: typeof raw.totalWins === 'number' ? raw.totalWins : chessWins,
    chessWins,
    winStreak: typeof raw.winStreak === 'number' ? raw.winStreak : 0,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

function sanitizeDatabaseNoShowcaseOrNewsPosts(schema: DatabaseSchema): boolean {
  let changed = false;
  const removedIds = new Set<string>(REMOVED_SHOWCASE_USER_IDS);

  for (const u of schema.users) {
    if (u.isShowcase || REMOVED_SHOWCASE_USER_IDS.has(u.id) || u.username.toLowerCase() === 'oman_news') {
      removedIds.add(u.id);
    }
  }

  const nextUsers = schema.users.filter((u) => !removedIds.has(u.id));
  if (nextUsers.length !== schema.users.length) {
    schema.users = nextUsers;
    changed = true;
  }

  const nextPosts = schema.posts.filter(
    (p) => !removedIds.has(p.authorId) && !p.id.startsWith('post_om_')
  );
  if (nextPosts.length !== schema.posts.length) {
    schema.posts = nextPosts;
    changed = true;
  }

  const remainingPostIds = new Set(schema.posts.map((p) => p.id));
  for (const post of schema.posts) {
    const cleanLikes = post.likes.filter((id) => !removedIds.has(id));
    if (cleanLikes.length !== post.likes.length) {
      post.likes = cleanLikes;
      changed = true;
    }
    const cleanComments = post.comments.filter((c) => !removedIds.has(c.authorId));
    if (cleanComments.length !== post.comments.length) {
      post.comments = cleanComments;
      changed = true;
    }
  }

  for (const u of schema.users) {
    const cleanFollowers = u.followers.filter((id) => !removedIds.has(id));
    if (cleanFollowers.length !== u.followers.length) {
      u.followers = cleanFollowers;
      changed = true;
    }
    const cleanFollowing = u.following.filter((id) => !removedIds.has(id));
    if (cleanFollowing.length !== u.following.length) {
      u.following = cleanFollowing;
      changed = true;
    }
    const cleanSaved = u.savedPosts.filter((pid) => remainingPostIds.has(pid));
    if (cleanSaved.length !== u.savedPosts.length) {
      u.savedPosts = cleanSaved;
      changed = true;
    }
    if (Array.isArray(u.blockedUsers)) {
      const cleanBlocked = u.blockedUsers.filter((id) => !removedIds.has(id));
      if (cleanBlocked.length !== u.blockedUsers.length) {
        u.blockedUsers = cleanBlocked;
        changed = true;
      }
    }
  }

  const nextStories = schema.stories.filter((s) => !removedIds.has(s.authorId));
  if (nextStories.length !== schema.stories.length) {
    schema.stories = nextStories;
    changed = true;
  }
  for (const s of schema.stories) {
    const cleanViewers = s.viewers.filter((id) => !removedIds.has(id));
    if (cleanViewers.length !== s.viewers.length) {
      s.viewers = cleanViewers;
      changed = true;
    }
  }

  const removedConvIds = new Set<string>();
  const nextConversations: StoredConversation[] = [];
  for (const conv of schema.conversations) {
    if (conv.type === 'direct' && conv.memberIds.some((id) => removedIds.has(id))) {
      removedConvIds.add(conv.id);
      changed = true;
      continue;
    }
    const cleanMembers = conv.memberIds.filter((id) => !removedIds.has(id));
    if (cleanMembers.length !== conv.memberIds.length) {
      conv.memberIds = cleanMembers;
      changed = true;
    }
    const cleanAdmins = conv.adminIds.filter((id) => !removedIds.has(id));
    if (cleanAdmins.length !== conv.adminIds.length) {
      conv.adminIds = cleanAdmins;
      changed = true;
    }
    if (removedIds.has(conv.creatorId)) {
      conv.creatorId = 'usr_admin_sole';
      changed = true;
    }
    nextConversations.push(conv);
  }
  schema.conversations = nextConversations;

  const nextMessages = schema.messages.filter(
    (m) => !removedConvIds.has(m.conversationId) && !removedIds.has(m.senderId) && m.id !== 'msg_seed_1'
  );
  if (nextMessages.length !== schema.messages.length) {
    schema.messages = nextMessages;
    changed = true;
  }

  const nextScores = schema.gameScores.filter((g) => !removedIds.has(g.userId));
  if (nextScores.length !== schema.gameScores.length) {
    schema.gameScores = nextScores;
    changed = true;
  }

  const nextStreaks = schema.streaks.filter((s) => !s.userIds.some((id) => removedIds.has(id)));
  if (nextStreaks.length !== schema.streaks.length) {
    schema.streaks = nextStreaks;
    changed = true;
  }

  for (const tourn of schema.chessTournaments) {
    const cleanParticipants = tourn.participantIds.filter((id) => !removedIds.has(id));
    if (cleanParticipants.length !== tourn.participantIds.length) {
      tourn.participantIds = cleanParticipants;
      changed = true;
    }
    for (const rid of removedIds) {
      if (rid in tourn.scoresByUser) {
        delete tourn.scoresByUser[rid];
        changed = true;
      }
    }
    if (removedIds.has(tourn.creatorId)) {
      tourn.creatorId = 'usr_admin_sole';
      changed = true;
    }
  }

  for (const chl of schema.chessChallenges) {
    if (removedIds.has(chl.creatorId)) {
      chl.creatorId = 'usr_admin_sole';
      changed = true;
    }
    const cleanCompleted = chl.completedByUserIds.filter((id) => !removedIds.has(id));
    if (cleanCompleted.length !== chl.completedByUserIds.length) {
      chl.completedByUserIds = cleanCompleted;
      changed = true;
    }
    if (chl.acceptedByUserId && removedIds.has(chl.acceptedByUserId)) {
      chl.acceptedByUserId = undefined;
      changed = true;
    }
    if (chl.winnerUserId && removedIds.has(chl.winnerUserId)) {
      chl.winnerUserId = undefined;
      changed = true;
    }
    if (chl.id === 'cchl_seed_open_1v1' && chl.description.includes('من طارق')) {
      chl.description = 'تحدٍ مباشر مفتوح لكل محبي الشطرنج — اقبل التحدي وابدأ المواجهة أونلاين فوراً!';
      changed = true;
    }
  }

  for (const b of schema.omanNewsBulletins) {
    if (removedIds.has(b.authorId)) {
      b.authorId = 'usr_admin_sole';
      changed = true;
    }
  }

  for (const inv of schema.scientificInnovations) {
    if (removedIds.has(inv.authorId)) {
      inv.authorId = 'usr_admin_sole';
      changed = true;
    }
    if (inv.origin === 'ai' && inv.imageUrl) {
      inv.imageUrl = undefined;
      changed = true;
    }
  }

  return changed;
}

function loadDatabase(): DatabaseSchema {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      const now = Date.now();
      const loaded: DatabaseSchema = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        posts: Array.isArray(parsed.posts) ? parsed.posts : [],
        stories: Array.isArray(parsed.stories) ? parsed.stories : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        calls: Array.isArray(parsed.calls) ? parsed.calls : [],
        streaks: Array.isArray(parsed.streaks) ? parsed.streaks : [],
        challenges: Array.isArray(parsed.challenges) ? parsed.challenges : [],
        gameScores: Array.isArray(parsed.gameScores)
          ? parsed.gameScores.map(normalizeStoredGameScore).filter((g): g is StoredGameScore => Boolean(g))
          : [],
        chessTournaments:
          Array.isArray(parsed.chessTournaments) && parsed.chessTournaments.length > 0
            ? parsed.chessTournaments
            : createSeedChessTournaments(now),
        chessChallenges:
          Array.isArray(parsed.chessChallenges) && parsed.chessChallenges.length > 0
            ? parsed.chessChallenges
            : createSeedChessChallenges(now),
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        omanNewsBulletins: Array.isArray(parsed.omanNewsBulletins) ? parsed.omanNewsBulletins : [],
        scientificInnovations: Array.isArray(parsed.scientificInnovations)
          ? parsed.scientificInnovations
          : [],
        grapAiSessions: Array.isArray(parsed.grapAiSessions)
          ? parsed.grapAiSessions.filter(
              (s) =>
                s &&
                typeof s.id === 'string' &&
                typeof s.userId === 'string' &&
                Array.isArray(s.messages)
            )
          : [],
        memories: Array.isArray(parsed.memories)
          ? parsed.memories.filter(
              (m) =>
                m &&
                typeof m.id === 'string' &&
                typeof m.userId === 'string' &&
                typeof m.mediaUrl === 'string'
            )
          : [],
        stickers: Array.isArray(parsed.stickers)
          ? parsed.stickers.filter(
              (s) =>
                s &&
                typeof s.id === 'string' &&
                typeof s.userId === 'string' &&
                typeof s.imageUrl === 'string' &&
                isSafeMediaUrl(s.imageUrl)
            )
          : [],
        maintenance: {
          enabled: Boolean(parsed.maintenance?.enabled),
          message:
            typeof parsed.maintenance?.message === 'string' &&
            parsed.maintenance.message.trim().length > 0
              ? parsed.maintenance.message.trim().slice(0, 300)
              : DEFAULT_MAINTENANCE_MESSAGE,
          updatedAt:
            typeof parsed.maintenance?.updatedAt === 'number'
              ? parsed.maintenance.updatedAt
              : now,
        },
        redirect: (() => {
          const parsedSafeUrl = normalizeSafeRedirectUrl(parsed.redirect?.targetUrl || '') || '';
          if (parsedSafeUrl) {
            return {
              enabled: Boolean(parsed.redirect?.enabled),
              targetUrl: parsedSafeUrl,
              message:
                typeof parsed.redirect?.message === 'string' &&
                parsed.redirect.message.trim().length > 0
                  ? parsed.redirect.message.trim().slice(0, 300)
                  : DEFAULT_REDIRECT_MESSAGE,
              autoRedirect: Boolean(parsed.redirect?.autoRedirect),
              updatedAt:
                typeof parsed.redirect?.updatedAt === 'number' ? parsed.redirect.updatedAt : now,
            };
          }
          const sidecar = loadAdminLinkConfigSidecar();
          if (sidecar?.redirect?.targetUrl) {
            return sidecar.redirect;
          }
          return getEnvDefaultRedirectState(now);
        })(),
        weeklyChallenge: normalizeWeeklyChallengeState(parsed.weeklyChallenge, now),
      };
      if (sanitizeDatabaseNoShowcaseOrNewsPosts(loaded)) {
        saveDatabase(loaded);
      }
      return loaded;
    }
  } catch (err) {
    console.error('Failed to load DB file, initializing fresh seed:', err);
  }
  const initial = createInitialSeed();
  const sidecar = loadAdminLinkConfigSidecar();
  if (!initial.redirect.targetUrl && sidecar?.redirect?.targetUrl) {
    initial.redirect = sidecar.redirect;
  }
  if (!initial.maintenance.enabled && sidecar?.maintenance?.enabled) {
    initial.maintenance = sidecar.maintenance;
  }
  saveDatabase(initial);
  return initial;
}

function parseBoolEnv(raw?: string): boolean {
  if (!raw) return false;
  return ['true', '1', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

function getEnvDefaultMaintenanceState(now = Date.now()): StoredMaintenanceState {
  const msg = (process.env.MAINTENANCE_MESSAGE || '').trim();
  return {
    enabled: parseBoolEnv(process.env.MAINTENANCE_ENABLED),
    message: msg ? msg.slice(0, 300) : DEFAULT_MAINTENANCE_MESSAGE,
    updatedAt: now,
  };
}

function getEnvDefaultRedirectState(now = Date.now()): StoredRedirectState {
  const safeUrl = normalizeSafeRedirectUrl(process.env.REDIRECT_TARGET_URL || '') || '';
  const rawEnabled = process.env.REDIRECT_ENABLED;
  const explicitDisabled =
    typeof rawEnabled === 'string' &&
    ['false', '0', 'no', 'off'].includes(rawEnabled.trim().toLowerCase());
  const enabled =
    Boolean(safeUrl) &&
    (parseBoolEnv(rawEnabled) || (!explicitDisabled && !rawEnabled?.trim()));
  const msg = (process.env.REDIRECT_MESSAGE || '').trim();
  return {
    enabled,
    targetUrl: safeUrl,
    message: msg ? msg.slice(0, 300) : DEFAULT_REDIRECT_MESSAGE,
    autoRedirect: parseBoolEnv(process.env.REDIRECT_AUTO),
    updatedAt: now,
  };
}

function loadAdminLinkConfigSidecar(): {
  maintenance?: StoredMaintenanceState;
  redirect?: StoredRedirectState;
} | null {
  try {
    if (!fs.existsSync(ADMIN_LINK_CONFIG_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_LINK_CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as {
      maintenance?: Partial<StoredMaintenanceState>;
      redirect?: Partial<StoredRedirectState>;
    };
    const now = Date.now();
    const safeUrl = normalizeSafeRedirectUrl(parsed?.redirect?.targetUrl || '') || '';
    const redirect: StoredRedirectState | undefined = safeUrl
      ? {
          enabled: Boolean(parsed?.redirect?.enabled),
          targetUrl: safeUrl,
          message:
            typeof parsed?.redirect?.message === 'string' &&
            parsed.redirect.message.trim().length > 0
              ? parsed.redirect.message.trim().slice(0, 300)
              : DEFAULT_REDIRECT_MESSAGE,
          autoRedirect: Boolean(parsed?.redirect?.autoRedirect),
          updatedAt:
            typeof parsed?.redirect?.updatedAt === 'number' ? parsed.redirect.updatedAt : now,
        }
      : undefined;
    const maintenance: StoredMaintenanceState | undefined = parsed?.maintenance
      ? {
          enabled: Boolean(parsed.maintenance.enabled),
          message:
            typeof parsed.maintenance.message === 'string' &&
            parsed.maintenance.message.trim().length > 0
              ? parsed.maintenance.message.trim().slice(0, 300)
              : DEFAULT_MAINTENANCE_MESSAGE,
          updatedAt:
            typeof parsed.maintenance.updatedAt === 'number' ? parsed.maintenance.updatedAt : now,
        }
      : undefined;
    return { maintenance, redirect };
  } catch {
    return null;
  }
}

function saveAdminLinkConfigSidecar(
  maintenance: StoredMaintenanceState,
  redirect: StoredRedirectState
): void {
  try {
    const tmp = `${ADMIN_LINK_CONFIG_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ maintenance, redirect }, null, 2), 'utf-8');
    fs.renameSync(tmp, ADMIN_LINK_CONFIG_FILE);
  } catch {
    // Non-fatal sidecar mirror write failure
  }
}

function saveDatabase(data: DatabaseSchema): void {
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
  saveAdminLinkConfigSidecar(data.maintenance, data.redirect);
}

const db: DatabaseSchema = loadDatabase();

function persist(): void {
  saveDatabase(db);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function signToken(userId: string, opts?: { pwdAt?: number }): string {
  const payloadObj: Record<string, unknown> = {
    uid: userId,
    iat: Date.now(),
    exp: Date.now() + 90 * 24 * 3600 * 1000,
  };
  if (typeof opts?.pwdAt === 'number') {
    payloadObj.pwdAt = opts.pwdAt;
  }
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyTokenPayload(token: string): { uid: string; pwdAt?: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid?: string;
      kind?: string;
      pwdAt?: number;
      exp?: number;
    };
    if (decoded.kind || !decoded.uid || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return {
      uid: decoded.uid,
      pwdAt: typeof decoded.pwdAt === 'number' ? decoded.pwdAt : undefined,
    };
  } catch {
    return null;
  }
}

function verifyToken(token: string): string | null {
  return verifyTokenPayload(token)?.uid || null;
}

function sanitizeUser(user: StoredUser, includeContact = false) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    contact: includeContact ? user.contact : undefined,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    role: user.role,
    isVerified: user.isVerified,
    isSuspended: user.isSuspended,
    followers: user.followers,
    following: user.following,
    followerBoost:
      typeof user.followerBoost === 'number' && Number.isFinite(user.followerBoost)
        ? Math.max(0, Math.floor(user.followerBoost))
        : 0,
    followingBoost:
      typeof user.followingBoost === 'number' && Number.isFinite(user.followingBoost)
        ? Math.max(0, Math.floor(user.followingBoost))
        : 0,
    savedPosts: user.savedPosts,
    blockedUsers: includeContact ? user.blockedUsers || [] : undefined,
    closeFriendIds: includeContact ? (Array.isArray(user.closeFriendIds) ? user.closeFriendIds : []) : undefined,
    showActivityStatus: user.showActivityStatus !== false,
    lastActiveAt:
      user.showActivityStatus !== false || includeContact
        ? user.lastActiveAt ?? user.createdAt
        : null,
    snapCount: user.snapCount ?? 0,
    createdAt: user.createdAt,
    isShowcase: user.isShowcase,
  };
}

function isSafeMediaUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/uploads/') || url.startsWith('/src/assets/images/')) {
    return !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeSafeRedirectUrl(raw: string): string | null {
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

function normalizeWeeklyChallengeState(raw: any, now = Date.now()): StoredWeeklyChallengeState {
  const safeStatus: 'open' | 'completed' = raw?.status === 'completed' ? 'completed' : 'open';
  const safeSnaps =
    typeof raw?.rewardSnaps === 'number' && Number.isFinite(raw.rewardSnaps)
      ? Math.max(0, Math.min(5000, Math.round(raw.rewardSnaps)))
      : 50;
  const history: StoredWeeklyChallengeHistoryItem[] = Array.isArray(raw?.history)
    ? raw.history
        .filter(
          (item: any) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.winnerUserId === 'string' &&
            typeof item.rewardLabel === 'string'
        )
        .slice(0, 52)
    : [];
  return {
    title:
      typeof raw?.title === 'string' && raw.title.trim().length > 0
        ? raw.title.trim().slice(0, 120)
        : DEFAULT_WEEKLY_CHALLENGE_TITLE,
    description:
      typeof raw?.description === 'string' && raw.description.trim().length > 0
        ? raw.description.trim().slice(0, 800)
        : DEFAULT_WEEKLY_CHALLENGE_DESC,
    weekLabel:
      typeof raw?.weekLabel === 'string' && raw.weekLabel.trim().length > 0
        ? raw.weekLabel.trim().slice(0, 80)
        : 'الأسبوع الحالي',
    rewardLabel:
      typeof raw?.rewardLabel === 'string' && raw.rewardLabel.trim().length > 0
        ? raw.rewardLabel.trim().slice(0, 160)
        : DEFAULT_WEEKLY_CHALLENGE_REWARD,
    rewardSnaps: safeSnaps,
    status: safeStatus,
    weekStartedAt:
      typeof raw?.weekStartedAt === 'number' && Number.isFinite(raw.weekStartedAt)
        ? raw.weekStartedAt
        : now,
    winnerUserId: typeof raw?.winnerUserId === 'string' ? raw.winnerUserId : undefined,
    winnerScore:
      typeof raw?.winnerScore === 'number' && Number.isFinite(raw.winnerScore)
        ? Math.max(0, Math.round(raw.winnerScore))
        : undefined,
    winnerNote: typeof raw?.winnerNote === 'string' ? raw.winnerNote.slice(0, 300) : undefined,
    decidedAt:
      typeof raw?.decidedAt === 'number' && Number.isFinite(raw.decidedAt)
        ? raw.decidedAt
        : undefined,
    updatedAt:
      typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
    history,
  };
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9._]/g, '');
}

function getConfiguredAdminEmail(): string {
  return (process.env.ADMIN_EMAIL || 'ghenamkd@gmail.com').trim().toLowerCase();
}

function getConfiguredAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function hasAnyAdmin(): boolean {
  return db.users.some((u) => u.role === 'admin' && !u.isSuspended);
}

function ensureConfiguredAdmin(): StoredUser | null {
  const envPasscode = getConfiguredAdminPasscode();
  if (!envPasscode) return null;
  const adminEmail = getConfiguredAdminEmail();

  // Ensure only this account holds the admin role
  for (const u of db.users) {
    if (u.role === 'admin' && u.contact.toLowerCase() !== adminEmail) {
      u.role = 'user';
    }
  }

  let adminUser = db.users.find(
    (u) => u.role === 'admin' || u.contact.toLowerCase() === adminEmail
  );
  if (!adminUser) {
    adminUser = {
      id: `usr_admin_sole`,
      username: 'inwhatgrap',
      fullName: 'الحساب الرسمي للتطبيق',
      contact: adminEmail,
      passwordHash: null,
      bio: 'الحساب الرسمي لتطبيق inwhatgrap',
      avatarUrl: '/pwa-512x512.png',
      role: 'admin',
      isVerified: true,
      isSuspended: false,
      followers: [],
      following: [],
      savedPosts: [],
      createdAt: Date.now(),
    };
    db.users.unshift(adminUser);
  } else {
    adminUser.role = 'admin';
    adminUser.isVerified = true;
    adminUser.isSuspended = false;
    adminUser.contact = adminEmail;
    if (!adminUser.username || adminUser.username === 'admin') {
      adminUser.username = 'inwhatgrap';
    }
    if (!adminUser.fullName || adminUser.fullName === 'المدير العام') {
      adminUser.fullName = 'الحساب الرسمي للتطبيق';
    }
    if (!adminUser.bio || adminUser.bio === 'المدير العام لمنصة inwhatgrap') {
      adminUser.bio = 'الحساب الرسمي لتطبيق inwhatgrap';
    }
    if (!adminUser.avatarUrl || adminUser.avatarUrl.includes('inwhatgrap_logo_')) {
      adminUser.avatarUrl = '/pwa-512x512.png';
    }
  }
  addUserToCommunityGroup(adminUser.id);
  persist();
  return adminUser;
}

function addUserToCommunityGroup(userId: string): void {
  const community = db.conversations.find((c) => c.id === 'conv_community_lounge');
  if (community && !community.memberIds.includes(userId)) {
    community.memberIds.push(userId);
    community.updatedAt = Date.now();
  }
}

interface AuthedRequest extends Request {
  currentUser?: StoredUser;
  tokenPwdAt?: number;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: pickLang(req, 'يرجى تسجيل الدخول للمتابعة.', 'Please sign in to continue.') });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const verified = verifyTokenPayload(token);
  if (!verified) {
    res.status(401).json({ error: pickLang(req, 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً.', 'Session expired. Please sign in again.') });
    return;
  }
  const user = db.users.find((u) => u.id === verified.uid);
  if (!user) {
    res.status(401).json({ error: pickLang(req, 'الحساب غير موجود أو تم حذفه.', 'Account not found or was deleted.') });
    return;
  }
  if (user.isSuspended) {
    res.status(403).json({ error: pickLang(req, 'تم إيقاف هذا الحساب من قبل إدارة التطبيق.', 'This account has been suspended by app administration.') });
    return;
  }
  if (db.maintenance?.enabled && !isPrimaryAdmin(user)) {
    const rawMaintMsg = db.maintenance.message;
    const msg =
      !rawMaintMsg || rawMaintMsg === DEFAULT_MAINTENANCE_MESSAGE
        ? pickLang(req, DEFAULT_MAINTENANCE_MESSAGE, DEFAULT_MAINTENANCE_MESSAGE_EN)
        : rawMaintMsg;
    res.status(503).json({
      error: msg,
      maintenance: true,
    });
    return;
  }
  const now = Date.now();
  if (!user.lastActiveAt || now - user.lastActiveAt > 60_000) {
    user.lastActiveAt = now;
    persist();
  }
  req.currentUser = user;
  req.tokenPwdAt = verified.pwdAt;
  next();
}

function isPrimaryAdmin(user?: StoredUser | null): boolean {
  return Boolean(user && user.role === 'admin' && !user.isSuspended);
}

function isAdminOrAssistant(user?: StoredUser | null): boolean {
  return Boolean(user && (user.role === 'admin' || user.role === 'assistant_admin') && !user.isSuspended);
}

function requirePrimaryAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!isPrimaryAdmin(req.currentUser)) {
    res.status(403).json({ error: pickLang(req, 'هذه الصلاحية مخصصة للمدير العام فقط.', 'This permission is restricted to the Primary Admin.') });
    return;
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!isAdminOrAssistant(req.currentUser)) {
    res.status(403).json({ error: pickLang(req, 'هذه الصلاحية مخصصة لإدارة التطبيق ومساعد المدير فقط.', 'This permission is restricted to app admins and assistant admins.') });
    return;
  }
  next();
}

// Active WebSocket connections per userId
const userSockets = new Map<string, Set<WebSocket>>();

function sendToUser(userId: string, event: Record<string, unknown>): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const payload = JSON.stringify(event);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastAll(event: Record<string, unknown>): void {
  const payload = JSON.stringify(event);
  for (const sockets of userSockets.values()) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

function broadcastToUsers(userIds: string[], event: Record<string, unknown>): void {
  const seen = new Set<string>();
  for (const uid of userIds) {
    if (!seen.has(uid)) {
      seen.add(uid);
      sendToUser(uid, event);
    }
  }
}

function getOnlineUserIds(): string[] {
  const visible: string[] = [];
  for (const uid of userSockets.keys()) {
    const u = db.users.find((x) => x.id === uid);
    if (u && u.showActivityStatus !== false) {
      visible.push(uid);
    }
  }
  return visible;
}

function canUserViewStory(viewer: StoredUser, story: StoredStory): boolean {
  if (story.audience !== 'close_friends') return true;
  if (story.authorId === viewer.id || isPrimaryAdmin(viewer)) return true;
  const author = db.users.find((u) => u.id === story.authorId);
  return Boolean(author?.closeFriendIds?.includes(viewer.id));
}

function broadcastStoryEvent(story: StoredStory, event: Record<string, unknown>): void {
  if (story.audience !== 'close_friends') {
    broadcastAll(event);
    return;
  }
  const author = db.users.find((u) => u.id === story.authorId);
  const primaryAdminIds = db.users.filter((u) => isPrimaryAdmin(u)).map((u) => u.id);
  const targets = [
    story.authorId,
    ...(Array.isArray(author?.closeFriendIds) ? author.closeFriendIds : []),
    ...primaryAdminIds,
  ];
  broadcastToUsers(targets, event);
}

function disconnectUserSockets(userId: string, reason: string): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'session:revoked', reason }));
      ws.close();
    }
  }
  userSockets.delete(userId);
  broadcastAll({ type: 'presence:update', onlineUserIds: getOnlineUserIds() });
}

function pruneExpiredStories(): void {
  const now = Date.now();
  const before = db.stories.length;
  db.stories = db.stories.filter((s) => s.expiresAt > now);
  if (db.stories.length !== before) {
    persist();
  }
}

function getUtcDayKey(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function dayDiffBetweenKeys(laterKey: string, earlierKey: string): number {
  const t1 = Date.parse(`${laterKey}T00:00:00Z`);
  const t2 = Date.parse(`${earlierKey}T00:00:00Z`);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return Math.round((t1 - t2) / (24 * 3600 * 1000));
}

function makePairKey(userA: string, userB: string): [string, string] {
  return userA < userB ? [userA, userB] : [userB, userA];
}

function makeStreakId(userA: string, userB: string): string {
  const [a, b] = makePairKey(userA, userB);
  return `stk_${a}__${b}`;
}

function refreshStreaks(): boolean {
  const todayKey = getUtcDayKey();
  let changed = false;
  for (const st of db.streaks) {
    // If a full day passed after the last mutual streak day, reset all days to 0
    if (st.count > 0 && st.lastStreakDay && dayDiffBetweenKeys(todayKey, st.lastStreakDay) > 1) {
      st.count = 0;
      st.lastStreakDay = null;
      st.lastSnapAtByUser = {};
      st.updatedAt = Date.now();
      changed = true;
      continue;
    }
    // Also clear single-sided snap markers from >1 day ago
    for (const [uid, ts] of Object.entries(st.lastSnapAtByUser || {})) {
      if (dayDiffBetweenKeys(todayKey, getUtcDayKey(ts)) > 1) {
        delete st.lastSnapAtByUser[uid];
        changed = true;
      }
    }
  }
  return changed;
}

function getOrCreateStreak(userA: string, userB: string): StoredStreak {
  const [a, b] = makePairKey(userA, userB);
  const id = `stk_${a}__${b}`;
  let existing = db.streaks.find((s) => s.id === id);
  if (!existing) {
    existing = {
      id,
      userIds: [a, b],
      count: 0,
      lastSnapAtByUser: {},
      lastStreakDay: null,
      updatedAt: Date.now(),
    };
    db.streaks.push(existing);
  }
  return existing;
}

function recordUserSnap(userId: string, partnerId?: string): StoredStreak | null {
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;

  user.snapCount = (user.snapCount ?? 0) + 1;
  broadcastAll({ type: 'user:updated', user: sanitizeUser(user) });

  if (!partnerId || partnerId === userId || !db.users.some((u) => u.id === partnerId)) {
    return null;
  }

  refreshStreaks();
  const now = Date.now();
  const todayKey = getUtcDayKey(now);
  const streak = getOrCreateStreak(userId, partnerId);
  const [u1, u2] = streak.userIds;

  streak.lastSnapAtByUser[userId] = now;
  const ts1 = streak.lastSnapAtByUser[u1];
  const ts2 = streak.lastSnapAtByUser[u2];
  const bothSnappedToday =
    Boolean(ts1 && getUtcDayKey(ts1) === todayKey) &&
    Boolean(ts2 && getUtcDayKey(ts2) === todayKey);

  if (bothSnappedToday && streak.lastStreakDay !== todayKey) {
    streak.count += 1;
    streak.lastStreakDay = todayKey;
  }
  streak.updatedAt = now;

  broadcastToUsers([u1, u2, ...db.users.filter((u) => isAdminOrAssistant(u)).map((u) => u.id)], {
    type: 'streak:updated',
    streak,
  });
  return streak;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  const server = http.createServer(app);

  app.use(express.json({ limit: '75mb' }));
  app.use('/uploads', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  }, express.static(UPLOADS_DIR));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'inwhatgrap' });
  });

  ensureConfiguredAdmin();

  // Auth Status
  app.get('/api/auth/status', (_req, res) => {
    const hasEnvPasscode = Boolean(getConfiguredAdminPasscode());
    const adminExists = hasAnyAdmin();
    res.json({
      adminNeedsClaim: !hasEnvPasscode && !adminExists,
      hasEnvPasscode,
    });
  });

  // First-run atomic Official account claim (only available when ADMIN_PASSCODE is unset and no admin exists)
  app.post('/api/auth/claim-admin', (req, res) => {
    const envPasscode = getConfiguredAdminPasscode();
    if (envPasscode || hasAnyAdmin()) {
      res.status(409).json({ error: pickLang(req, 'الحساب الرسمي مفعل مسبقاً.', 'Official account is already activated.') });
      return;
    }
    const adminEmail = getConfiguredAdminEmail();
    const { username, fullName, contact, password } = req.body as Record<string, string>;
    const cleanContact = (contact || '').trim().toLowerCase();
    if (cleanContact !== adminEmail) {
      res.status(403).json({ error: pickLang(req, 'هذا البريد غير مخول لتفعيل الحساب الرسمي.', 'This email is not authorized to activate the official account.') });
      return;
    }
    const cleanUsername = normalizeUsername(username || 'inwhatgrap');
    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      res.status(400).json({ error: pickLang(req, 'اسم المستخدم يجب أن يكون بين 3 و 30 حرفاً باللاتينية.', 'Username must be 3 to 30 Latin characters.') });
      return;
    }
    if (!fullName || fullName.trim().length < 2 || fullName.trim().length > 60) {
      res.status(400).json({ error: pickLang(req, 'يرجى إدخال الاسم الكامل بشكل صحيح.', 'Please enter a valid full name.') });
      return;
    }
    if (!password || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: pickLang(req, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.', 'Password must be at least 6 characters.') });
      return;
    }
    if (db.users.some((u) => u.username === cleanUsername)) {
      res.status(409).json({ error: pickLang(req, 'اسم المستخدم محجوز بالفعل.', 'Username is already reserved.') });
      return;
    }

    const newAdmin: StoredUser = {
      id: 'usr_admin_sole',
      username: cleanUsername,
      fullName: fullName.trim(),
      contact: cleanContact,
      passwordHash: hashPassword(password),
      bio: 'الحساب الرسمي لتطبيق inwhatgrap',
      avatarUrl: '/pwa-512x512.png',
      role: 'admin',
      isVerified: true,
      isSuspended: false,
      followers: [],
      following: [],
      savedPosts: [],
      createdAt: Date.now(),
    };
    db.users.unshift(newAdmin);
    addUserToCommunityGroup(newAdmin.id);
    persist();
    broadcastAll({ type: 'user:created', user: sanitizeUser(newAdmin) });

    const token = signToken(newAdmin.id, { pwdAt: Date.now() });
    res.status(201).json({ token, user: sanitizeUser(newAdmin, true) });
  });

  // Instagram-style Register
  app.post('/api/auth/register', (req, res) => {
    if (db.maintenance?.enabled) {
      const rawMaintMsg = db.maintenance.message;
      res.status(503).json({
        error:
          !rawMaintMsg || rawMaintMsg === DEFAULT_MAINTENANCE_MESSAGE
            ? pickLang(req, DEFAULT_MAINTENANCE_MESSAGE, DEFAULT_MAINTENANCE_MESSAGE_EN)
            : rawMaintMsg,
        maintenance: true,
      });
      return;
    }
    const { username, fullName, contact, password } = req.body as Record<string, string>;
    const cleanUsername = normalizeUsername(username || '');
    const adminEmail = getConfiguredAdminEmail();
    const adminHandle = normalizeUsername(adminEmail.split('@')[0] || 'admin');

    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      res.status(400).json({ error: pickLang(req, 'اسم المستخدم يجب أن يكون 3-30 حرفاً (أحرف إنجليزية، أرقام، نقطة أو _).', 'Username must be 3-30 characters (letters, numbers, dot or _).') });
      return;
    }
    if (!fullName || fullName.trim().length < 2 || fullName.trim().length > 60) {
      res.status(400).json({ error: pickLang(req, 'الاسم الكامل مطلوب (2 إلى 60 حرفاً).', 'Full name is required (2 to 60 characters).') });
      return;
    }
    if (!contact || contact.trim().length < 4 || contact.trim().length > 120) {
      res.status(400).json({ error: pickLang(req, 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف.', 'Please enter an email address or phone number.') });
      return;
    }
    if (!password || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: pickLang(req, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.', 'Password must be at least 6 characters.') });
      return;
    }
    if (
      cleanUsername === 'admin' ||
      cleanUsername === adminHandle ||
      cleanUsername === 'inwhatgrap' ||
      cleanUsername === 'oman_news' ||
      contact.trim().toLowerCase() === adminEmail
    ) {
      res.status(409).json({ error: pickLang(req, 'هذا البريد أو اسم المستخدم محجوز للحساب الرسمي للتطبيق فقط.', 'This email or username is reserved for the official account only.') });
      return;
    }
    if (db.users.some((u) => u.username === cleanUsername)) {
      res.status(409).json({ error: pickLang(req, 'اسم المستخدم مستخدم مسبقاً.', 'Username is already taken.') });
      return;
    }
    if (db.users.some((u) => u.contact.toLowerCase() === contact.trim().toLowerCase() && u.contact !== '')) {
      res.status(409).json({ error: pickLang(req, 'البريد الإلكتروني أو رقم الهاتف مسجل مسبقاً.', 'Email or phone number is already registered.') });
      return;
    }

    const newUser: StoredUser = {
      id: `usr_${crypto.randomUUID().slice(0, 12)}`,
      username: cleanUsername,
      fullName: fullName.trim(),
      contact: contact.trim(),
      passwordHash: hashPassword(password),
      bio: pickLang(req, 'عضو جديد في inwhatgrap', 'New member on inwhatgrap'),
      avatarUrl: '',
      role: 'user',
      isVerified: false,
      isSuspended: false,
      followers: [],
      following: [],
      savedPosts: [],
      createdAt: Date.now(),
    };
    db.users.push(newUser);
    addUserToCommunityGroup(newUser.id);
    persist();
    broadcastAll({ type: 'user:created', user: sanitizeUser(newUser) });

    const token = signToken(newUser.id, { pwdAt: Date.now() });
    res.status(201).json({ token, user: sanitizeUser(newUser, true) });
  });

  // Login (supports direct email/username + password for both regular users and the sole Admin)
  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, adminPasscode } = req.body as Record<string, string>;
    const envPasscode = getConfiguredAdminPasscode();
    const adminEmail = getConfiguredAdminEmail();
    const adminHandle = normalizeUsername(adminEmail.split('@')[0] || 'admin');

    if (adminPasscode && envPasscode) {
      const a = Buffer.from(adminPasscode);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: pickLang(req, 'رمز دخول المدير غير صحيح.', 'Incorrect admin passcode.') });
        return;
      }
      const adminUser = ensureConfiguredAdmin();
      if (!adminUser) {
        res.status(500).json({ error: pickLang(req, 'الحساب الرسمي غير مهيأ بعد.', 'Official account is not configured yet.') });
        return;
      }
      const token = signToken(adminUser.id, { pwdAt: Date.now() });
      res.json({ token, user: sanitizeUser(adminUser, true) });
      return;
    }

    const key = (identifier || '').trim().toLowerCase().replace(/^@+/, '');
    if (!key || !password) {
      res.status(400).json({ error: pickLang(req, 'يرجى إدخال البريد الإلكتروني أو اسم المستخدم وكلمة المرور.', 'Please enter email/username and password.') });
      return;
    }

    // Direct login for the sole Official/Admin account via ADMIN_PASSCODE
    if (
      envPasscode &&
      (key === adminEmail || key === adminHandle || key === 'inwhatgrap' || key === 'admin')
    ) {
      const a = Buffer.from(password);
      const b = Buffer.from(envPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        const adminUser = ensureConfiguredAdmin();
        if (!adminUser) {
          res.status(500).json({ error: pickLang(req, 'الحساب الرسمي غير مهيأ بعد.', 'Official account is not configured yet.') });
          return;
        }
        const token = signToken(adminUser.id, { pwdAt: Date.now() });
        res.json({ token, user: sanitizeUser(adminUser, true) });
        return;
      }
      res.status(401).json({ error: pickLang(req, 'بيانات الدخول غير صحيحة.', 'Invalid login credentials.') });
      return;
    }

    const user = db.users.find(
      (u) =>
        !u.isShowcase &&
        (u.username.toLowerCase() === key || (u.contact && u.contact.toLowerCase() === key))
    );
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: pickLang(req, 'بيانات الدخول غير صحيحة.', 'Invalid login credentials.') });
      return;
    }
    if (user.isSuspended) {
      res.status(403).json({ error: pickLang(req, 'تم تعليق هذا الحساب من قبل إدارة التطبيق.', 'This account has been suspended by app administration.') });
      return;
    }
    if (db.maintenance?.enabled && !isPrimaryAdmin(user)) {
      const rawMaintMsg = db.maintenance.message;
      res.status(503).json({
        error:
          !rawMaintMsg || rawMaintMsg === DEFAULT_MAINTENANCE_MESSAGE
            ? pickLang(req, DEFAULT_MAINTENANCE_MESSAGE, DEFAULT_MAINTENANCE_MESSAGE_EN)
            : rawMaintMsg,
        maintenance: true,
      });
      return;
    }
    const token = signToken(user.id, { pwdAt: Date.now() });
    res.json({ token, user: sanitizeUser(user, true) });
  });

  // Restore a regular user's own account from their saved backup file (requires matching password)
  app.post('/api/auth/restore-account', (req, res) => {
    if (db.maintenance?.enabled) {
      const rawMaintMsg = db.maintenance.message;
      res.status(503).json({
        error:
          !rawMaintMsg || rawMaintMsg === DEFAULT_MAINTENANCE_MESSAGE
            ? pickLang(req, DEFAULT_MAINTENANCE_MESSAGE, DEFAULT_MAINTENANCE_MESSAGE_EN)
            : rawMaintMsg,
        maintenance: true,
      });
      return;
    }
    const { backup, password } = req.body as {
      backup?: {
        version?: number;
        kind?: string;
        user?: Partial<StoredUser>;
        posts?: Array<Partial<StoredPost>>;
        memories?: Array<Partial<StoredMemory>>;
        embeddedMedia?: Record<string, string>;
      };
      password?: string;
    };

    if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: pickLang(req, 'يرجى إدخال كلمة مرور الحساب للتحقق قبل الاستعادة.', 'Please enter your account password to verify before restoring.') });
      return;
    }

    if (!backup || backup.kind !== 'inwhatgrap-user-backup' || !backup.user || typeof backup.user !== 'object') {
      res.status(400).json({ error: pickLang(req, 'ملف نسخة الحساب غير صالح.', 'Invalid account backup file.') });
      return;
    }

    const rawUser = backup.user;
    const cleanUsername = normalizeUsername(typeof rawUser.username === 'string' ? rawUser.username : '');
    const cleanContact = typeof rawUser.contact === 'string' ? rawUser.contact.trim().slice(0, 120) : '';
    const adminEmail = getConfiguredAdminEmail();
    const adminHandle = normalizeUsername(adminEmail.split('@')[0] || 'admin');

    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      res.status(400).json({ error: pickLang(req, 'بيانات اسم المستخدم في النسخة غير صالحة.', 'Invalid username in backup data.') });
      return;
    }
    if (
      cleanUsername === 'admin' ||
      cleanUsername === 'inwhatgrap' ||
      cleanUsername === adminHandle ||
      cleanContact.toLowerCase() === adminEmail
    ) {
      res.status(403).json({ error: pickLang(req, 'لا يمكن استعادة هذا الحساب عبر الاستعادة الفردية.', 'This account cannot be restored via personal backup.') });
      return;
    }

    const storedHash = typeof rawUser.passwordHash === 'string' ? rawUser.passwordHash : null;
    if (!verifyPassword(password, storedHash)) {
      res.status(401).json({ error: pickLang(req, 'كلمة المرور غير مطابقة لنسخة الحساب المحفوظة.', 'Password does not match the saved account backup.') });
      return;
    }

    // Safely restore embedded media files (avatars / user post images & reel videos)
    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
      'audio/webm': '.webm',
      'audio/ogg': '.ogg',
      'audio/mp4': '.mp4',
      'audio/mpeg': '.mp3',
    };
    const remappedUrls = new Map<string, string>();
    if (backup.embeddedMedia && typeof backup.embeddedMedia === 'object') {
      let count = 0;
      for (const [origUrl, dataUrl] of Object.entries(backup.embeddedMedia)) {
        if (count >= 100) break;
        if (typeof origUrl !== 'string' || typeof dataUrl !== 'string' || !origUrl.startsWith('/uploads/')) continue;
        // Reuse existing local upload if it is already intact on disk
        const existingName = path.basename(origUrl);
        const existingPath = path.resolve(UPLOADS_DIR, existingName);
        if (
          existingPath.startsWith(UPLOADS_DIR + path.sep) &&
          fs.existsSync(existingPath) &&
          fs.statSync(existingPath).size > 0
        ) {
          remappedUrls.set(origUrl, `/uploads/${existingName}`);
          count += 1;
          continue;
        }
        const match = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
        if (!match) continue;
        const ext = extMap[match[1].toLowerCase()];
        if (!ext) continue;
        const buf = Buffer.from(match[2], 'base64');
        if (buf.length > 30 * 1024 * 1024) continue;
        const filename = `${crypto.randomUUID()}${ext}`;
        const targetPath = path.resolve(UPLOADS_DIR, filename);
        if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) continue;
        fs.writeFileSync(targetPath, buf);
        remappedUrls.set(origUrl, `/uploads/${filename}`);
        count += 1;
      }
    }

    const resolveMediaUrl = (url: unknown): string => {
      if (typeof url !== 'string' || !url) return '';
      if (remappedUrls.has(url)) return remappedUrls.get(url)!;
      if (url.startsWith('/uploads/')) {
        const localPath = path.resolve(UPLOADS_DIR, path.basename(url));
        if (localPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(localPath)) {
          return `/uploads/${path.basename(url)}`;
        }
        return '';
      }
      return isSafeMediaUrl(url) ? url : '';
    };

    const validUserIds = new Set(db.users.map((u) => u.id));
    const buildRestoredPost = (
      p: Partial<StoredPost>,
      authorId: string,
      postId: string
    ): StoredPost | null => {
      const mediaType =
        p.mediaType === 'video' || p.mediaType === 'text-card' ? p.mediaType : 'image';
      const mediaUrl = resolveMediaUrl(p.mediaUrl);
      if (mediaType !== 'text-card' && !mediaUrl) return null;
      const safeLikes = Array.isArray(p.likes)
        ? Array.from(
            new Set(p.likes.filter((id): id is string => typeof id === 'string' && validUserIds.has(id)))
          )
        : [];
      const safeComments: StoredComment[] = Array.isArray(p.comments)
        ? p.comments
            .filter(
              (c): c is StoredComment =>
                Boolean(c) &&
                typeof c.text === 'string' &&
                c.text.trim().length > 0 &&
                typeof c.authorId === 'string' &&
                validUserIds.has(c.authorId)
            )
            .slice(0, 100)
            .map((c) => ({
              id: typeof c.id === 'string' && c.id ? c.id.slice(0, 64) : `cmt_${crypto.randomUUID().slice(0, 10)}`,
              authorId: c.authorId,
              text: c.text.trim().slice(0, 500),
              createdAt: typeof c.createdAt === 'number' ? c.createdAt : Date.now(),
            }))
        : [];
      return {
        id: postId,
        authorId,
        kind: p.kind === 'reel' ? 'reel' : 'post',
        mediaUrl,
        mediaType,
        caption: typeof p.caption === 'string' ? p.caption.slice(0, 1000) : '',
        location: typeof p.location === 'string' ? p.location.slice(0, 80) : '',
        bgTheme: typeof p.bgTheme === 'string' ? p.bgTheme.slice(0, 40) : undefined,
        likes: safeLikes,
        comments: safeComments,
        createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
      };
    };

    // If account already exists on server, verify password, restore any missing reels/posts/media from backup, and log straight in
    const existing = db.users.find(
      (u) =>
        !u.isShowcase &&
        (u.username.toLowerCase() === cleanUsername ||
          (cleanContact !== '' && u.contact.toLowerCase() === cleanContact.toLowerCase()))
    );
    if (existing) {
      if (!verifyPassword(password, existing.passwordHash)) {
        res.status(409).json({ error: pickLang(req, 'يوجد حساب مسجل مسبقاً بنفس الاسم أو البريد بكلمة مرور مختلفة.', 'An account with this username or email already exists with a different password.') });
        return;
      }
      if (existing.isSuspended) {
        res.status(403).json({ error: pickLang(req, 'تم تعليق هذا الحساب من قبل إدارة التطبيق.', 'This account has been suspended by app administration.') });
        return;
      }

      let changedExisting = false;
      const repairedPosts: StoredPost[] = [];
      const newlyRestoredPosts: StoredPost[] = [];
      const postIdMap = new Map<string, string>();

      // Repair avatar if missing on disk and present in backup
      if ((!existing.avatarUrl || (existing.avatarUrl.startsWith('/uploads/') && !fs.existsSync(path.resolve(UPLOADS_DIR, path.basename(existing.avatarUrl))))) && rawUser.avatarUrl) {
        const repairedAvatar = resolveMediaUrl(rawUser.avatarUrl);
        if (repairedAvatar) {
          existing.avatarUrl = repairedAvatar;
          changedExisting = true;
        }
      }

      // Repair any existing posts/reels whose upload file went missing
      for (const ep of db.posts) {
        if (ep.authorId !== existing.id) continue;
        if (ep.mediaUrl && remappedUrls.has(ep.mediaUrl)) {
          const mapped = remappedUrls.get(ep.mediaUrl)!;
          if (mapped !== ep.mediaUrl) {
            ep.mediaUrl = mapped;
            repairedPosts.push(ep);
            changedExisting = true;
          }
        }
      }

      if (Array.isArray(backup.posts)) {
        for (const p of backup.posts.slice(0, 200)) {
          if (!p || typeof p !== 'object') continue;
          const postKind = p.kind === 'reel' ? 'reel' : 'post';
          const postCreatedAt = typeof p.createdAt === 'number' ? p.createdAt : Date.now();
          const postCaption = typeof p.caption === 'string' ? p.caption.slice(0, 1000) : '';
          const alreadyExists = db.posts.find(
            (x) =>
              (typeof p.id === 'string' && x.id === p.id) ||
              (x.authorId === existing.id &&
                x.kind === postKind &&
                x.createdAt === postCreatedAt &&
                x.caption === postCaption)
          );
          if (alreadyExists) {
            if (typeof p.id === 'string') {
              postIdMap.set(p.id, alreadyExists.id);
            }
            continue;
          }
          const postId =
            typeof p.id === 'string' &&
            (p.id.startsWith('post_') || p.id.startsWith('reel_')) &&
            !db.posts.some((x) => x.id === p.id)
              ? p.id.slice(0, 64)
              : `${postKind}_${crypto.randomUUID().slice(0, 12)}`;
          const restoredPost = buildRestoredPost(p, existing.id, postId);
          if (!restoredPost) continue;
          if (typeof p.id === 'string') {
            postIdMap.set(p.id, restoredPost.id);
          }
          db.posts.unshift(restoredPost);
          newlyRestoredPosts.push(restoredPost);
          changedExisting = true;
        }
      }

      if (Array.isArray(backup.memories)) {
        for (const mem of backup.memories.slice(0, 200)) {
          if (!mem || typeof mem !== 'object') continue;
          const memCreatedAt = typeof mem.createdAt === 'number' ? mem.createdAt : Date.now();
          const memMediaUrl = resolveMediaUrl(mem.mediaUrl);
          if (!memMediaUrl) continue;
          const alreadyMem = db.memories.find(
            (x) =>
              (typeof mem.id === 'string' && x.id === mem.id) ||
              (x.userId === existing.id && x.createdAt === memCreatedAt && x.mediaUrl === memMediaUrl)
          );
          if (alreadyMem) continue;
          const memId =
            typeof mem.id === 'string' &&
            mem.id.startsWith('mem_') &&
            !db.memories.some((x) => x.id === mem.id)
              ? mem.id.slice(0, 64)
              : `mem_${crypto.randomUUID().slice(0, 12)}`;
          db.memories.unshift({
            id: memId,
            userId: existing.id,
            mediaUrl: memMediaUrl,
            mediaType: 'image',
            filterId: typeof mem.filterId === 'string' ? mem.filterId.slice(0, 40) : 'natural',
            filterLabel: typeof mem.filterLabel === 'string' ? mem.filterLabel.slice(0, 60) : 'عادي',
            faceMaskId: typeof mem.faceMaskId === 'string' ? mem.faceMaskId.slice(0, 40) : undefined,
            faceMaskLabel: typeof mem.faceMaskLabel === 'string' ? mem.faceMaskLabel.slice(0, 60) : undefined,
            caption: typeof mem.caption === 'string' ? mem.caption.slice(0, 300) : undefined,
            createdAt: memCreatedAt,
          });
          changedExisting = true;
        }
      }

      if (Array.isArray(rawUser.savedPosts)) {
        const allPostIds = new Set(db.posts.map((p) => p.id));
        for (const spid of rawUser.savedPosts) {
          if (typeof spid !== 'string') continue;
          const mappedId = postIdMap.get(spid) || spid;
          if (allPostIds.has(mappedId) && !existing.savedPosts.includes(mappedId)) {
            existing.savedPosts.push(mappedId);
            changedExisting = true;
          }
        }
      }

      if (changedExisting) {
        persist();
        broadcastAll({ type: 'user:updated', user: sanitizeUser(existing) });
        for (const p of repairedPosts) {
          broadcastAll({ type: 'post:updated', post: p });
        }
        for (const p of newlyRestoredPosts) {
          broadcastAll({ type: 'post:created', post: p });
        }
      }

      const token = signToken(existing.id, { pwdAt: Date.now() });
      res.json({
        token,
        user: sanitizeUser(existing, true),
        alreadyExisted: true,
        restoredPostsCount: newlyRestoredPosts.length,
        restoredReelsCount: newlyRestoredPosts.filter((p) => p.kind === 'reel').length,
      });
      return;
    }

    const candidateId =
      typeof rawUser.id === 'string' &&
      rawUser.id.startsWith('usr_') &&
      !db.users.some((u) => u.id === rawUser.id)
        ? rawUser.id.slice(0, 64)
        : `usr_${crypto.randomUUID().slice(0, 12)}`;

    const safeFollowing = Array.isArray(rawUser.following)
      ? rawUser.following.filter((id): id is string => typeof id === 'string' && validUserIds.has(id))
      : [];

    const restoredUser: StoredUser = {
      id: candidateId,
      username: cleanUsername,
      fullName:
        typeof rawUser.fullName === 'string' && rawUser.fullName.trim().length >= 2
          ? rawUser.fullName.trim().slice(0, 60)
          : cleanUsername,
      contact: cleanContact,
      passwordHash: hashPassword(password),
      bio: typeof rawUser.bio === 'string' ? rawUser.bio.trim().slice(0, 220) : 'عضو في inwhatgrap',
      avatarUrl: resolveMediaUrl(rawUser.avatarUrl),
      role: 'user',
      isVerified: false,
      isSuspended: false,
      followers: [],
      following: safeFollowing,
      followerBoost:
        typeof rawUser.followerBoost === 'number' && Number.isFinite(rawUser.followerBoost)
          ? Math.max(0, Math.floor(rawUser.followerBoost))
          : 0,
      followingBoost:
        typeof rawUser.followingBoost === 'number' && Number.isFinite(rawUser.followingBoost)
          ? Math.max(0, Math.floor(rawUser.followingBoost))
          : 0,
      savedPosts: [],
      closeFriendIds: Array.isArray(rawUser.closeFriendIds)
        ? Array.from(
            new Set(
              rawUser.closeFriendIds.filter(
                (id): id is string => typeof id === 'string' && validUserIds.has(id) && id !== candidateId
              )
            )
          ).slice(0, 500)
        : [],
      showActivityStatus: rawUser.showActivityStatus !== false,
      lastActiveAt: Date.now(),
      snapCount: typeof rawUser.snapCount === 'number' && rawUser.snapCount >= 0 ? Math.floor(rawUser.snapCount) : 0,
      createdAt: typeof rawUser.createdAt === 'number' ? rawUser.createdAt : Date.now(),
    };

    db.users.push(restoredUser);
    addUserToCommunityGroup(restoredUser.id);

    const restoredPosts: StoredPost[] = [];
    const postIdMap = new Map<string, string>();
    if (Array.isArray(backup.posts)) {
      for (const p of backup.posts.slice(0, 200)) {
        if (!p || typeof p !== 'object') continue;
        const postKind = p.kind === 'reel' ? 'reel' : 'post';
        const postId =
          typeof p.id === 'string' &&
          (p.id.startsWith('post_') || p.id.startsWith('reel_')) &&
          !db.posts.some((x) => x.id === p.id)
            ? p.id.slice(0, 64)
            : `${postKind}_${crypto.randomUUID().slice(0, 12)}`;
        const restoredPost = buildRestoredPost(p, restoredUser.id, postId);
        if (!restoredPost) continue;
        if (typeof p.id === 'string') {
          postIdMap.set(p.id, restoredPost.id);
        }
        db.posts.unshift(restoredPost);
        restoredPosts.push(restoredPost);
      }
    }

    if (Array.isArray(backup.memories)) {
      for (const mem of backup.memories.slice(0, 200)) {
        if (!mem || typeof mem !== 'object') continue;
        const memMediaUrl = resolveMediaUrl(mem.mediaUrl);
        if (!memMediaUrl) continue;
        const memId =
          typeof mem.id === 'string' &&
          mem.id.startsWith('mem_') &&
          !db.memories.some((x) => x.id === mem.id)
            ? mem.id.slice(0, 64)
            : `mem_${crypto.randomUUID().slice(0, 12)}`;
        db.memories.unshift({
          id: memId,
          userId: restoredUser.id,
          mediaUrl: memMediaUrl,
          mediaType: 'image',
          filterId: typeof mem.filterId === 'string' ? mem.filterId.slice(0, 40) : 'natural',
          filterLabel: typeof mem.filterLabel === 'string' ? mem.filterLabel.slice(0, 60) : 'عادي',
          faceMaskId: typeof mem.faceMaskId === 'string' ? mem.faceMaskId.slice(0, 40) : undefined,
          faceMaskLabel: typeof mem.faceMaskLabel === 'string' ? mem.faceMaskLabel.slice(0, 60) : undefined,
          caption: typeof mem.caption === 'string' ? mem.caption.slice(0, 300) : undefined,
          createdAt: typeof mem.createdAt === 'number' ? mem.createdAt : Date.now(),
        });
      }
    }

    if (Array.isArray(rawUser.savedPosts)) {
      const allPostIds = new Set(db.posts.map((p) => p.id));
      restoredUser.savedPosts = Array.from(
        new Set(
          rawUser.savedPosts
            .filter((id): id is string => typeof id === 'string')
            .map((id) => postIdMap.get(id) || id)
            .filter((id) => allPostIds.has(id))
        )
      );
    }

    persist();
    broadcastAll({ type: 'user:created', user: sanitizeUser(restoredUser) });
    for (const post of restoredPosts) {
      broadcastAll({ type: 'post:created', post });
    }

    const token = signToken(restoredUser.id, { pwdAt: Date.now() });
    res.status(201).json({
      token,
      user: sanitizeUser(restoredUser, true),
      restoredPostsCount: restoredPosts.length,
      restoredReelsCount: restoredPosts.filter((p) => p.kind === 'reel').length,
    });
  });

  // Current user session check
  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    res.json({ user: sanitizeUser(me, true) });
  });

  // ================== MAINTENANCE MODE & REDIRECT LINK (وضع الصيانة وتغيير وجهة الرابط — للمدير فقط) ==================

  app.get('/api/maintenance/status', (req, res) => {
    const rawMaintMsg = db.maintenance?.message;
    const localizedMaintMsg =
      !rawMaintMsg || rawMaintMsg === DEFAULT_MAINTENANCE_MESSAGE
        ? pickLang(req, DEFAULT_MAINTENANCE_MESSAGE, DEFAULT_MAINTENANCE_MESSAGE_EN)
        : rawMaintMsg;
    const rawRedirMsg = db.redirect?.message;
    const localizedRedirMsg =
      !rawRedirMsg || rawRedirMsg === DEFAULT_REDIRECT_MESSAGE
        ? pickLang(req, DEFAULT_REDIRECT_MESSAGE, DEFAULT_REDIRECT_MESSAGE_EN)
        : rawRedirMsg;
    res.json({
      enabled: Boolean(db.maintenance?.enabled),
      message: localizedMaintMsg,
      updatedAt: db.maintenance?.updatedAt || Date.now(),
      redirect: db.redirect ? { ...db.redirect, message: localizedRedirMsg } : db.redirect,
    });
  });

  app.get('/api/redirect/status', (req, res) => {
    const rawRedirMsg = db.redirect?.message;
    const localizedRedirMsg =
      !rawRedirMsg || rawRedirMsg === DEFAULT_REDIRECT_MESSAGE
        ? pickLang(req, DEFAULT_REDIRECT_MESSAGE, DEFAULT_REDIRECT_MESSAGE_EN)
        : rawRedirMsg;
    res.json(db.redirect ? { ...db.redirect, message: localizedRedirMsg } : db.redirect);
  });

  app.post('/api/admin/maintenance', requireAuth, requirePrimaryAdmin, (req: AuthedRequest, res) => {
    const body = req.body as { enabled?: unknown; message?: unknown };
    const nextEnabled =
      typeof body?.enabled === 'boolean' ? body.enabled : Boolean(db.maintenance?.enabled);
    const nextMessage =
      typeof body?.message === 'string' && body.message.trim().length > 0
        ? body.message.trim().slice(0, 300)
        : db.maintenance?.message || DEFAULT_MAINTENANCE_MESSAGE;

    db.maintenance = {
      enabled: nextEnabled,
      message: nextMessage,
      updatedAt: Date.now(),
    };
    persist();

    // Notify all active clients immediately; non-admin clients switch straight to the Maintenance view
    broadcastAll({ type: 'maintenance:updated', maintenance: db.maintenance });
    if (nextEnabled) {
      for (const [uid, sockets] of Array.from(userSockets.entries())) {
        const targetUser = db.users.find((u) => u.id === uid);
        if (!isPrimaryAdmin(targetUser)) {
          for (const ws of sockets) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.close();
            }
          }
          userSockets.delete(uid);
        }
      }
      broadcastAll({ type: 'presence:update', onlineUserIds: getOnlineUserIds() });
    }

    res.json({ maintenance: db.maintenance });
  });

  app.post('/api/admin/redirect', requireAuth, requirePrimaryAdmin, (req: AuthedRequest, res) => {
    const body = req.body as {
      enabled?: unknown;
      targetUrl?: unknown;
      message?: unknown;
      autoRedirect?: unknown;
    };
    const nextEnabled =
      typeof body?.enabled === 'boolean' ? body.enabled : Boolean(db.redirect?.enabled);
    const rawTarget =
      typeof body?.targetUrl === 'string' ? body.targetUrl.trim() : db.redirect?.targetUrl || '';
    const safeUrl = rawTarget ? normalizeSafeRedirectUrl(rawTarget) : '';

    if (rawTarget && !safeUrl) {
      res.status(400).json({ error: pickLang(req, 'الرابط غير صالح؛ يجب أن يبدأ بـ https:// أو http://.', 'Invalid URL; it must start with https:// or http://.') });
      return;
    }
    if (nextEnabled && !safeUrl) {
      res
        .status(400)
        .json({ error: pickLang(req, 'يرجى كتابة الرابط المحدث (https://...) قبل تفعيل تغيير وجهة الرابط.', 'Please enter the target URL (https://...) before enabling redirect.') });
      return;
    }

    const nextMessage =
      typeof body?.message === 'string' && body.message.trim().length > 0
        ? body.message.trim().slice(0, 300)
        : db.redirect?.message || DEFAULT_REDIRECT_MESSAGE;
    const nextAutoRedirect =
      typeof body?.autoRedirect === 'boolean'
        ? body.autoRedirect
        : Boolean(db.redirect?.autoRedirect);

    db.redirect = {
      enabled: nextEnabled,
      targetUrl: safeUrl || '',
      message: nextMessage,
      autoRedirect: nextAutoRedirect,
      updatedAt: Date.now(),
    };
    persist();
    broadcastAll({ type: 'redirect:updated', redirect: db.redirect });
    res.json({ redirect: db.redirect });
  });

  // Safe file upload endpoint (base64 data URI payload validated & stored on disk)
  app.post('/api/upload', requireAuth, (req: AuthedRequest, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: pickLang(req, 'الملف غير صالح.', 'Invalid file.') });
      return;
    }
    const match = /^data:([a-zA-Z0-9/+.-]+)(?:;[a-zA-Z0-9=.,_+-]+)*;base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl
    );
    if (!match) {
      res.status(400).json({ error: pickLang(req, 'صيغة الملف غير مدعومة.', 'Unsupported file format.') });
      return;
    }
    const mime = match[1].toLowerCase();
    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
      'audio/webm': '.webm',
      'audio/ogg': '.ogg',
      'audio/mp4': '.mp4',
      'audio/mpeg': '.mp3',
      'audio/wav': '.wav',
      'audio/x-m4a': '.m4a',
      'audio/aac': '.aac',
    };
    const ext = extMap[mime];
    if (!ext) {
      res.status(400).json({ error: pickLang(req, 'نوع الملف غير مسموح به.', 'File type not allowed.') });
      return;
    }
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 50 * 1024 * 1024) {
      res.status(413).json({ error: pickLang(req, 'حجم الملف يتجاوز الحد المسموح (50 ميجابايت).', 'File size exceeds the 50 MB limit.') });
      return;
    }
    const filename = `${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: pickLang(req, 'مسار غير صالح.', 'Invalid path.') });
      return;
    }
    fs.writeFileSync(targetPath, buf);
    res.status(201).json({
      url: `/uploads/${filename}`,
      mediaType: mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'image',
    });
  });

  // Bootstrap initial state for authenticated user
  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    pruneExpiredStories();
    if (refreshStreaks()) {
      persist();
    }
    const me = req.currentUser!;
    const isAdmin = isAdminOrAssistant(me);

    const users = db.users.map((u) => sanitizeUser(u, isAdmin || u.id === me.id));
    const posts = [...db.posts].sort((a, b) => b.createdAt - a.createdAt);
    const stories = db.stories
      .filter((s) => canUserViewStory(me, s))
      .sort((a, b) => b.createdAt - a.createdAt);
    const conversations = db.conversations
      .filter((c) => isAdmin || c.memberIds.includes(me.id))
      .sort((a, b) => (b.lastMessageAt || b.updatedAt) - (a.lastMessageAt || a.updatedAt));
    const visibleConvIds = new Set(conversations.map((c) => c.id));
    const messages = db.messages.filter((m) => visibleConvIds.has(m.conversationId));
    const calls = db.calls
      .filter((c) => isAdmin || c.callerId === me.id || c.targetUserIds.includes(me.id))
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 60);
    const streaks = db.streaks.filter((s) => isAdmin || s.userIds.includes(me.id));
    const challenges = [...db.challenges].sort((a, b) => b.createdAt - a.createdAt);
    const gameScores = [...db.gameScores].sort((a, b) => b.totalPoints - a.totalPoints);
    const chessTournaments = [...db.chessTournaments].sort((a, b) => b.createdAt - a.createdAt);
    const chessChallenges = [...db.chessChallenges].sort((a, b) => b.createdAt - a.createdAt);
    const reports = isAdmin ? [...db.reports].sort((a, b) => b.createdAt - a.createdAt) : [];
    const omanNewsBulletins = [...db.omanNewsBulletins].sort((a, b) => b.createdAt - a.createdAt);
    const scientificInnovations = [...db.scientificInnovations].sort(
      (a, b) => b.createdAt - a.createdAt
    );

    const memories = db.memories
      .filter((m) => m.userId === me.id)
      .sort((a, b) => b.createdAt - a.createdAt);

    res.json({
      refreshedToken: signToken(me.id),
      me: sanitizeUser(me, true),
      users,
      posts,
      stories,
      memories,
      conversations,
      messages,
      calls,
      streaks,
      challenges,
      weeklyChallenge: buildWeeklyChallengeSnapshot(),
      gameScores,
      chessTournaments,
      chessChallenges,
      reports,
      omanNewsBulletins,
      scientificInnovations,
      onlineUserIds: getOnlineUserIds(),
      maintenance: db.maintenance,
      redirect: db.redirect,
    });
  });

  // Private Memories Vault (الذكريات الخاصة بالعضو فقط)
  app.get('/api/memories', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const memories = db.memories
      .filter((m) => m.userId === me.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({ memories });
  });

  app.post('/api/memories', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { mediaUrl, filterId, filterLabel, faceMaskId, faceMaskLabel, caption } = req.body as {
      mediaUrl?: string;
      filterId?: string;
      filterLabel?: string;
      faceMaskId?: string;
      faceMaskLabel?: string;
      caption?: string;
    };
    const cleanUrl = typeof mediaUrl === 'string' ? mediaUrl.trim() : '';
    if (!cleanUrl || !isSafeMediaUrl(cleanUrl)) {
      res.status(400).json({ error: pickLang(req, 'يرجى التقاط أو رفع صورة صالحة.', 'Please capture or upload a valid photo.') });
      return;
    }
    const memory: StoredMemory = {
      id: `mem_${crypto.randomUUID().slice(0, 12)}`,
      userId: me.id,
      mediaUrl: cleanUrl,
      mediaType: 'image',
      filterId: typeof filterId === 'string' && filterId.trim() ? filterId.trim().slice(0, 40) : 'natural',
      filterLabel: typeof filterLabel === 'string' && filterLabel.trim() ? filterLabel.trim().slice(0, 60) : 'عادي',
      faceMaskId: typeof faceMaskId === 'string' && faceMaskId.trim() ? faceMaskId.trim().slice(0, 40) : undefined,
      faceMaskLabel: typeof faceMaskLabel === 'string' && faceMaskLabel.trim() ? faceMaskLabel.trim().slice(0, 60) : undefined,
      caption: typeof caption === 'string' && caption.trim() ? caption.trim().slice(0, 300) : undefined,
      createdAt: Date.now(),
    };
    db.memories.unshift(memory);
    recordUserSnap(me.id);
    persist();
    res.status(201).json({ memory, snapCount: me.snapCount ?? 0 });
  });

  app.delete('/api/memories/:id', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const idx = db.memories.findIndex((m) => m.id === req.params.id && m.userId === me.id);
    if (idx === -1) {
      res.status(404).json({ error: pickLang(req, 'الصورة غير موجودة في ذكرياتك.', 'Memory not found.') });
      return;
    }
    const [removed] = db.memories.splice(idx, 1);
    persist();
    res.json({ deletedId: removed.id });
  });

  // Custom Sound Stickers (ملصقات خاصة مع صوت مثل واتساب)
  app.get('/api/stickers', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const stickers = db.stickers
      .filter((s) => s.userId === me.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    res.json({ stickers });
  });

  app.post('/api/stickers', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const myCount = db.stickers.filter((s) => s.userId === me.id).length;
    if (myCount >= 100) {
      res.status(400).json({
        error: pickLang(
          req,
          'وصلت للحد الأقصى للملصقات المحفوظة (100 ملصق). احذف بعض الملصقات القديمة أولاً.',
          'You reached the limit of 100 saved stickers. Delete an older sticker first.'
        ),
      });
      return;
    }
    const { imageUrl, audioUrl, label, durationSec } = req.body as {
      imageUrl?: string;
      audioUrl?: string;
      label?: string;
      durationSec?: number;
    };
    const cleanImageUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
    if (!cleanImageUrl || !isSafeMediaUrl(cleanImageUrl)) {
      res.status(400).json({
        error: pickLang(req, 'يرجى اختيار صورة صالحة للملصق.', 'Please provide a valid sticker image.'),
      });
      return;
    }
    const cleanAudioUrl = typeof audioUrl === 'string' ? audioUrl.trim() : '';
    if (cleanAudioUrl && !isSafeMediaUrl(cleanAudioUrl)) {
      res.status(400).json({
        error: pickLang(req, 'رابط الصوت غير صالح.', 'Invalid audio URL.'),
      });
      return;
    }
    const cleanDuration =
      typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
        ? Math.min(15, Math.round(durationSec * 10) / 10)
        : undefined;
    const sticker: StoredSticker = {
      id: `stk_${crypto.randomUUID().slice(0, 12)}`,
      userId: me.id,
      imageUrl: cleanImageUrl,
      audioUrl: cleanAudioUrl || undefined,
      label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : undefined,
      durationSec: cleanAudioUrl ? cleanDuration : undefined,
      createdAt: Date.now(),
    };
    db.stickers.unshift(sticker);
    persist();
    res.status(201).json({ sticker });
  });

  app.delete('/api/stickers/:id', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const idx = db.stickers.findIndex((s) => s.id === req.params.id && s.userId === me.id);
    if (idx === -1) {
      res.status(404).json({ error: pickLang(req, 'الملصق غير موجود.', 'Sticker not found.') });
      return;
    }
    const [removed] = db.stickers.splice(idx, 1);
    persist();
    res.json({ deletedId: removed.id });
  });

  // Live Streams (البثوث المباشرة عبر WebRTC + WebSocket)
  interface LiveStreamChatEntry {
    id: string;
    userId: string;
    text: string;
    createdAt: number;
  }
  interface LiveStreamRoom {
    id: string;
    hostUserId: string;
    title: string;
    category: string;
    streamKind: 'camera' | 'game';
    gameName?: string;
    startedAt: number;
    viewerIds: Set<string>;
    likeCount: number;
    chat: LiveStreamChatEntry[];
  }
  const liveStreams = new Map<string, LiveStreamRoom>();

  const serializeLiveStream = (room: LiveStreamRoom) => ({
    id: room.id,
    hostUserId: room.hostUserId,
    title: room.title,
    category: room.category,
    streamKind: room.streamKind,
    gameName: room.gameName,
    startedAt: room.startedAt,
    viewerCount: room.viewerIds.size,
    likeCount: room.likeCount,
    chat: room.chat.slice(-60),
  });

  const getAllLiveStreams = () =>
    Array.from(liveStreams.values())
      .sort((a, b) => b.startedAt - a.startedAt)
      .map(serializeLiveStream);

  const broadcastLiveList = () => {
    broadcastAll({ type: 'live:list', streams: getAllLiveStreams() });
  };

  app.get('/api/live', requireAuth, (_req: AuthedRequest, res) => {
    res.json({ streams: getAllLiveStreams() });
  });

  // Football Live Scores & Standings Proxy (strictly allowlisted ESPN public endpoints with caching)
  const FOOTBALL_LEAGUES: Record<string, { ar: string; en: string; isNational: boolean }> = {
    'eng.1': { ar: 'الدوري الإنجليزي', en: 'Premier League', isNational: false },
    'esp.1': { ar: 'الدوري الإسباني', en: 'La Liga', isNational: false },
    'ita.1': { ar: 'الدوري الإيطالي', en: 'Serie A', isNational: false },
    'ger.1': { ar: 'الدوري الألماني', en: 'Bundesliga', isNational: false },
    'fra.1': { ar: 'الدوري الفرنسي', en: 'Ligue 1', isNational: false },
    'uefa.champions': { ar: 'دوري أبطال أوروبا', en: 'Champions League', isNational: false },
    'fifa.world': { ar: 'كأس العالم', en: 'World Cup', isNational: true },
    'uefa.nations': { ar: 'دوري الأمم الأوروبية', en: 'Nations League', isNational: true },
    'afc.cup': { ar: 'كأس آسيا', en: 'Asian Cup', isNational: true },
    'fifa.worldq.afc': { ar: 'تصفيات كأس العالم - آسيا', en: 'WCQ Asia', isNational: true },
    'caf.nations': { ar: 'كأس أمم أفريقيا', en: 'AFCON', isNational: true },
    'conmebol.america': { ar: 'كوبا أمريكا', en: 'Copa América', isNational: true },
    'fifa.friendly': { ar: 'مباريات دولية ودية', en: 'Intl Friendlies', isNational: true },
  };
  const TOP_AND_NATIONAL_SLUGS = [
    'eng.1',
    'esp.1',
    'ita.1',
    'ger.1',
    'fra.1',
    'uefa.champions',
    'fifa.world',
    'uefa.nations',
    'afc.cup',
    'fifa.worldq.afc',
    'caf.nations',
    'conmebol.america',
    'fifa.friendly',
  ];
  const footballCache = new Map<string, { data: unknown; expiresAt: number }>();

  const safeHttpsLogo = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' ? u.toString() : '';
    } catch {
      return '';
    }
  };

  async function fetchLeagueScoreboard(slug: string, dateParam?: string) {
    const meta = FOOTBALL_LEAGUES[slug];
    if (!meta) return [];
    const cacheKey = `sb:${slug}:${dateParam || 'today'}`;
    const cached = footballCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as unknown[];
    }
    const qs = dateParam ? `?dates=${encodeURIComponent(dateParam)}` : '';
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/scoreboard${qs}`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!r.ok) return [];
      const payload = (await r.json()) as { events?: Array<Record<string, any>> };
      const events = Array.isArray(payload.events) ? payload.events : [];
      const matches = events.map((ev) => {
        const comp = ev.competitions?.[0] || {};
        const competitors = Array.isArray(comp.competitors) ? comp.competitors : [];
        const homeRaw = competitors.find((c: any) => c.homeAway === 'home') || competitors[0] || {};
        const awayRaw = competitors.find((c: any) => c.homeAway === 'away') || competitors[1] || {};
        const stType = ev.status?.type || {};
        const state: 'pre' | 'in' | 'post' =
          stType.state === 'in' ? 'in' : stType.state === 'post' ? 'post' : 'pre';
        return {
          id: String(ev.id || `${slug}_${Math.random().toString(36).slice(2, 8)}`),
          leagueSlug: slug,
          leagueAr: meta.ar,
          leagueEn: meta.en,
          date: typeof ev.date === 'string' ? ev.date : '',
          state,
          statusDetail: String(stType.shortDetail || stType.detail || ''),
          clock: String(ev.status?.displayClock || ''),
          venue: typeof comp.venue?.fullName === 'string' ? comp.venue.fullName : undefined,
          home: {
            name: String(homeRaw.team?.displayName || ''),
            shortName: String(homeRaw.team?.shortDisplayName || homeRaw.team?.displayName || ''),
            logo: safeHttpsLogo(homeRaw.team?.logo),
            score: homeRaw.score !== undefined ? String(homeRaw.score) : '-',
          },
          away: {
            name: String(awayRaw.team?.displayName || ''),
            shortName: String(awayRaw.team?.shortDisplayName || awayRaw.team?.displayName || ''),
            logo: safeHttpsLogo(awayRaw.team?.logo),
            score: awayRaw.score !== undefined ? String(awayRaw.score) : '-',
          },
        };
      });
      footballCache.set(cacheKey, { data: matches, expiresAt: Date.now() + 45_000 });
      return matches;
    } catch {
      return [];
    }
  }

  app.get('/api/football/scoreboard', requireAuth, async (req: AuthedRequest, res) => {
    const leagueParam = String(req.query.league || 'all').trim();
    const rawDate = String(req.query.date || '').trim();
    const validDate = /^\d{8}$/.test(rawDate) ? rawDate : undefined;

    let targetSlugs: string[];
    if (leagueParam === 'all') {
      targetSlugs = TOP_AND_NATIONAL_SLUGS;
    } else if (leagueParam === 'national') {
      targetSlugs = TOP_AND_NATIONAL_SLUGS.filter((s) => FOOTBALL_LEAGUES[s].isNational);
    } else if (leagueParam === 'top5') {
      targetSlugs = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1'];
    } else if (FOOTBALL_LEAGUES[leagueParam]) {
      targetSlugs = [leagueParam];
    } else {
      res.status(400).json({ error: pickLang(req, 'الدوري المطلوب غير مدعوم.', 'Unsupported league.') });
      return;
    }

    const batches = await Promise.all(targetSlugs.map((slug) => fetchLeagueScoreboard(slug, validDate)));
    const matches = batches.flat();
    res.json({ matches, fetchedAt: Date.now() });
  });

  app.get('/api/football/standings', requireAuth, async (req: AuthedRequest, res) => {
    const leagueParam = String(req.query.league || 'eng.1').trim();
    const meta = FOOTBALL_LEAGUES[leagueParam];
    if (!meta || leagueParam === 'fifa.friendly' || leagueParam === 'fifa.worldq.afc') {
      res.status(400).json({ error: pickLang(req, 'جدول الترتيب غير متاح لهذه البطولة.', 'Standings unavailable for this competition.') });
      return;
    }

    const cacheKey = `std:${leagueParam}`;
    const cached = footballCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    try {
      const url = `https://site.api.espn.com/apis/v2/sports/soccer/${encodeURIComponent(leagueParam)}/standings`;
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) {
        res.status(502).json({ error: pickLang(req, 'تعذر جلب الترتيب الآن، حاول مجدداً.', 'Unable to load standings right now.') });
        return;
      }
      const payload = (await r.json()) as { children?: Array<Record<string, any>> };
      const children = Array.isArray(payload.children) ? payload.children : [];

      const groups = children
        .map((ch) => {
          const entries = Array.isArray(ch.standings?.entries) ? ch.standings.entries : [];
          const rows = entries
            .map((en: any, idx: number) => {
              const stats = Array.isArray(en.stats) ? en.stats : [];
              const statVal = (name: string) => stats.find((s: any) => s.name === name);
              return {
                rank: Number(statVal('rank')?.value ?? idx + 1) || idx + 1,
                teamName: String(en.team?.displayName || ''),
                shortName: String(en.team?.shortDisplayName || en.team?.displayName || ''),
                logo: safeHttpsLogo(en.team?.logos?.[0]?.href || en.team?.logo),
                played: Number(statVal('gamesPlayed')?.value ?? 0) || 0,
                wins: Number(statVal('wins')?.value ?? 0) || 0,
                draws: Number(statVal('ties')?.value ?? 0) || 0,
                losses: Number(statVal('losses')?.value ?? 0) || 0,
                gf: Number(statVal('pointsFor')?.value ?? 0) || 0,
                ga: Number(statVal('pointsAgainst')?.value ?? 0) || 0,
                gd: String(statVal('pointDifferential')?.displayValue ?? '0'),
                points: Number(statVal('points')?.value ?? 0) || 0,
              };
            })
            .sort((a: any, b: any) => a.rank - b.rank);
          return {
            name: String(ch.name || meta.en),
            rows,
          };
        })
        .filter((g) => g.rows.length > 0);

      const responseData = {
        league: leagueParam,
        leagueAr: meta.ar,
        leagueEn: meta.en,
        groups,
        fetchedAt: Date.now(),
      };
      footballCache.set(cacheKey, { data: responseData, expiresAt: Date.now() + 120_000 });
      res.json(responseData);
    } catch {
      res.status(502).json({ error: pickLang(req, 'تعذر جلب الترتيب الآن، حاول مجدداً.', 'Unable to load standings right now.') });
    }
  });

  // Record a quick camera snap (+1 snapCount, and optional friend streak progress)
  app.post('/api/streaks/snap', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { partnerId } = req.body as { partnerId?: string };
    const cleanPartnerId = typeof partnerId === 'string' && partnerId.trim() ? partnerId.trim() : undefined;
    const streak = recordUserSnap(me.id, cleanPartnerId);
    persist();
    res.status(201).json({
      snapCount: me.snapCount ?? 0,
      streak,
    });
  });

  // ================== WEEKLY ENGAGEMENT CHALLENGE (التحدي الأسبوعي) ==================

  function buildWeeklyChallengeSnapshot() {
    const wc = db.weeklyChallenge;
    const since = wc.weekStartedAt || 0;

    type Acc = {
      userId: string;
      postsCount: number;
      storiesCount: number;
      commentsCount: number;
      likesCount: number;
      challengeEntriesCount: number;
      messagesCount: number;
      createdAt: number;
    };

    const stats = new Map<string, Acc>();
    for (const u of db.users) {
      if (u.isSuspended || u.role === 'admin') continue;
      stats.set(u.id, {
        userId: u.id,
        postsCount: 0,
        storiesCount: 0,
        commentsCount: 0,
        likesCount: 0,
        challengeEntriesCount: 0,
        messagesCount: 0,
        createdAt: u.createdAt,
      });
    }

    for (const p of db.posts) {
      if (p.createdAt >= since) {
        const authorAcc = stats.get(p.authorId);
        if (authorAcc) authorAcc.postsCount += 1;
        for (const likerId of p.likes) {
          if (likerId !== p.authorId) {
            const likerAcc = stats.get(likerId);
            if (likerAcc) likerAcc.likesCount += 1;
          }
        }
      }
      for (const c of p.comments) {
        if (c.createdAt >= since && c.authorId !== p.authorId) {
          const cAcc = stats.get(c.authorId);
          if (cAcc) cAcc.commentsCount += 1;
        }
      }
    }

    for (const st of db.stories) {
      if (st.createdAt >= since) {
        const sAcc = stats.get(st.authorId);
        if (sAcc) sAcc.storiesCount += 1;
      }
    }

    for (const ch of db.challenges) {
      for (const ent of ch.entries) {
        if (ent.createdAt >= since) {
          const eAcc = stats.get(ent.authorId);
          if (eAcc) eAcc.challengeEntriesCount += 1;
          for (const likerId of ent.likes) {
            if (likerId !== ent.authorId) {
              const lAcc = stats.get(likerId);
              if (lAcc) lAcc.likesCount += 1;
            }
          }
        }
      }
    }

    for (const msg of db.messages) {
      if (msg.createdAt >= since && msg.kind !== 'call_event') {
        const mAcc = stats.get(msg.senderId);
        if (mAcc) mAcc.messagesCount += 1;
      }
    }

    const leaderboard = Array.from(stats.values())
      .map((item) => {
        const score =
          item.postsCount * 5 +
          item.storiesCount * 3 +
          item.commentsCount * 3 +
          item.challengeEntriesCount * 4 +
          item.likesCount * 1 +
          Math.min(40, item.messagesCount);
        return {
          userId: item.userId,
          score,
          postsCount: item.postsCount,
          storiesCount: item.storiesCount,
          commentsCount: item.commentsCount,
          likesCount: item.likesCount,
          challengeEntriesCount: item.challengeEntriesCount,
          messagesCount: item.messagesCount,
          _createdAt: item.createdAt,
        };
      })
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.postsCount - a.postsCount ||
          b.commentsCount - a.commentsCount ||
          a._createdAt - b._createdAt
      )
      .slice(0, 15)
      .map(({ _createdAt: _unused, ...rest }) => rest);

    return {
      ...wc,
      leaderboard,
    };
  }

  app.get('/api/weekly-challenge', requireAuth, (_req, res) => {
    res.json({ weeklyChallenge: buildWeeklyChallengeSnapshot() });
  });

  app.patch('/api/weekly-challenge', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const body = req.body as {
      title?: unknown;
      description?: unknown;
      weekLabel?: unknown;
      rewardLabel?: unknown;
      rewardSnaps?: unknown;
    };
    const wc = db.weeklyChallenge;
    if (typeof body?.title === 'string' && body.title.trim().length >= 2) {
      wc.title = body.title.trim().slice(0, 120);
    }
    if (typeof body?.description === 'string' && body.description.trim().length > 0) {
      wc.description = body.description.trim().slice(0, 800);
    }
    if (typeof body?.weekLabel === 'string' && body.weekLabel.trim().length > 0) {
      wc.weekLabel = body.weekLabel.trim().slice(0, 80);
    }
    if (typeof body?.rewardLabel === 'string' && body.rewardLabel.trim().length > 0) {
      wc.rewardLabel = body.rewardLabel.trim().slice(0, 160);
    }
    if (typeof body?.rewardSnaps === 'number' && Number.isFinite(body.rewardSnaps)) {
      wc.rewardSnaps = Math.max(0, Math.min(5000, Math.round(body.rewardSnaps)));
    }
    wc.updatedAt = Date.now();
    persist();
    const snapshot = buildWeeklyChallengeSnapshot();
    broadcastAll({ type: 'weekly_challenge:updated', weeklyChallenge: snapshot });
    res.json({ weeklyChallenge: snapshot });
  });

  app.post('/api/weekly-challenge/new-week', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const body = req.body as {
      title?: unknown;
      description?: unknown;
      weekLabel?: unknown;
      rewardLabel?: unknown;
      rewardSnaps?: unknown;
    };
    const now = Date.now();
    const wc = db.weeklyChallenge;
    wc.title =
      typeof body?.title === 'string' && body.title.trim().length >= 2
        ? body.title.trim().slice(0, 120)
        : wc.title || DEFAULT_WEEKLY_CHALLENGE_TITLE;
    wc.description =
      typeof body?.description === 'string' && body.description.trim().length > 0
        ? body.description.trim().slice(0, 800)
        : wc.description || DEFAULT_WEEKLY_CHALLENGE_DESC;
    wc.weekLabel =
      typeof body?.weekLabel === 'string' && body.weekLabel.trim().length > 0
        ? body.weekLabel.trim().slice(0, 80)
        : `أسبوع ${new Date(now).toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' })}`;
    wc.rewardLabel =
      typeof body?.rewardLabel === 'string' && body.rewardLabel.trim().length > 0
        ? body.rewardLabel.trim().slice(0, 160)
        : wc.rewardLabel || DEFAULT_WEEKLY_CHALLENGE_REWARD;
    if (typeof body?.rewardSnaps === 'number' && Number.isFinite(body.rewardSnaps)) {
      wc.rewardSnaps = Math.max(0, Math.min(5000, Math.round(body.rewardSnaps)));
    }
    wc.status = 'open';
    wc.weekStartedAt = now;
    wc.winnerUserId = undefined;
    wc.winnerScore = undefined;
    wc.winnerNote = undefined;
    wc.decidedAt = undefined;
    wc.updatedAt = now;
    persist();
    const snapshot = buildWeeklyChallengeSnapshot();
    broadcastAll({ type: 'weekly_challenge:updated', weeklyChallenge: snapshot });
    res.json({ weeklyChallenge: snapshot });
  });

  app.post('/api/weekly-challenge/winner', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const wc = db.weeklyChallenge;
    if (wc.status === 'completed' && wc.winnerUserId) {
      res
        .status(400)
        .json({ error: pickLang(req, 'تم اختيار فائز لهذا الأسبوع بالفعل؛ اضغط «بدء أسبوع جديد» للجولة القادمة.', 'A winner has already been selected for this week; start a new week for the next round.') });
      return;
    }

    const snapshotBefore = buildWeeklyChallengeSnapshot();
    const { userId, winnerNote } = req.body as { userId?: string; winnerNote?: string };
    const chosenId =
      typeof userId === 'string' && userId.trim()
        ? userId.trim()
        : snapshotBefore.leaderboard[0]?.userId;

    if (!chosenId) {
      res.status(400).json({ error: pickLang(req, 'لا يوجد متسابق مؤهل لاختياره كفائز حالياً.', 'No eligible contestant available to select as winner.') });
      return;
    }
    const winnerUser = db.users.find((u) => u.id === chosenId && !u.isSuspended);
    if (!winnerUser) {
      res.status(404).json({ error: pickLang(req, 'الحساب المختار غير موجود أو موقوف.', 'Selected account not found or suspended.') });
      return;
    }

    const candidate = snapshotBefore.leaderboard.find((c) => c.userId === winnerUser.id);
    const now = Date.now();
    const cleanNote = typeof winnerNote === 'string' ? winnerNote.trim().slice(0, 300) : '';

    wc.status = 'completed';
    wc.winnerUserId = winnerUser.id;
    wc.winnerScore = candidate?.score ?? 0;
    wc.winnerNote = cleanNote || undefined;
    wc.decidedAt = now;
    wc.updatedAt = now;

    if (wc.rewardSnaps > 0) {
      winnerUser.snapCount = (winnerUser.snapCount ?? 0) + wc.rewardSnaps;
      broadcastAll({ type: 'user:updated', user: sanitizeUser(winnerUser) });
    }

    wc.history.unshift({
      id: `wk_${crypto.randomUUID().slice(0, 10)}`,
      weekLabel: wc.weekLabel,
      title: wc.title,
      rewardLabel: wc.rewardLabel,
      rewardSnaps: wc.rewardSnaps,
      winnerUserId: winnerUser.id,
      winnerScore: wc.winnerScore,
      winnerNote: wc.winnerNote,
      decidedAt: now,
    });
    if (wc.history.length > 52) {
      wc.history = wc.history.slice(0, 52);
    }

    persist();
    const snapshot = buildWeeklyChallengeSnapshot();
    broadcastAll({ type: 'weekly_challenge:updated', weeklyChallenge: snapshot });
    res.json({ weeklyChallenge: snapshot, winnerUser: sanitizeUser(winnerUser) });
  });

  // ================== CHALLENGES ROUTES (التحديات واختيار الفائز) ==================

  app.post('/api/challenges', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { title, description, prize, mediaRequirement } = req.body as {
      title?: string;
      description?: string;
      prize?: string;
      mediaRequirement?: StoredChallenge['mediaRequirement'];
    };
    const cleanTitle = (title || '').trim().slice(0, 120);
    const cleanDesc = (description || '').trim().slice(0, 800);
    const cleanPrize = (prize || '').trim().slice(0, 120);
    if (cleanTitle.length < 3) {
      res.status(400).json({ error: pickLang(req, 'يرجى إدخال عنوان التحدي (3 أحرف على الأقل).', 'Please enter a challenge title (at least 3 characters).') });
      return;
    }
    const reqMode: StoredChallenge['mediaRequirement'] =
      mediaRequirement === 'image' || mediaRequirement === 'video' || mediaRequirement === 'text'
        ? mediaRequirement
        : 'any';

    const challenge: StoredChallenge = {
      id: `chl_${crypto.randomUUID().slice(0, 12)}`,
      creatorId: me.id,
      title: cleanTitle,
      description: cleanDesc,
      prize: cleanPrize,
      mediaRequirement: reqMode,
      status: 'open',
      entries: [],
      createdAt: Date.now(),
    };
    db.challenges.unshift(challenge);
    persist();
    broadcastAll({ type: 'challenge:created', challenge });
    res.status(201).json({ challenge });
  });

  app.patch('/api/challenges/:challengeId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const challenge = db.challenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    const { title, description, prize, status } = req.body as {
      title?: string;
      description?: string;
      prize?: string;
      status?: 'open' | 'completed';
    };
    if (typeof title === 'string' && title.trim().length >= 3) {
      challenge.title = title.trim().slice(0, 120);
    }
    if (typeof description === 'string') {
      challenge.description = description.trim().slice(0, 800);
    }
    if (typeof prize === 'string') {
      challenge.prize = prize.trim().slice(0, 120);
    }
    if (status === 'open' || status === 'completed') {
      challenge.status = status;
      if (status === 'open') {
        challenge.winnerEntryId = undefined;
        challenge.winnerUserId = undefined;
        challenge.winnerNote = undefined;
        challenge.decidedAt = undefined;
      }
    }
    persist();
    broadcastAll({ type: 'challenge:updated', challenge });
    res.json({ challenge });
  });

  app.delete('/api/challenges/:challengeId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const challenge = db.challenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    db.challenges = db.challenges.filter((c) => c.id !== challenge.id);
    persist();
    broadcastAll({ type: 'challenge:deleted', challengeId: challenge.id });
    res.json({ ok: true });
  });

  app.post('/api/challenges/:challengeId/entries', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const challenge = db.challenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    if (challenge.status !== 'open') {
      res.status(400).json({ error: pickLang(req, 'تم إغلاق هذا التحدي واختيار نتيجته.', 'This challenge is closed and a winner has been chosen.') });
      return;
    }
    const { caption, mediaUrl, mediaType } = req.body as {
      caption?: string;
      mediaUrl?: string;
      mediaType?: 'text' | 'image' | 'video';
    };
    const mType: StoredChallengeEntry['mediaType'] =
      mediaType === 'image' || mediaType === 'video' ? mediaType : 'text';
    const cleanUrl = (mediaUrl || '').trim();
    const cleanCaption = (caption || '').trim().slice(0, 600);

    if ((mType === 'image' || mType === 'video') && (!cleanUrl || !isSafeMediaUrl(cleanUrl))) {
      res.status(400).json({ error: pickLang(req, 'ملف المشاركة غير صالح.', 'Invalid submission media.') });
      return;
    }
    if (mType === 'text' && !cleanCaption) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة مشاركتك أو إرفاق صورة أو فيديو.', 'Please write your entry or attach an image or video.') });
      return;
    }
    if (challenge.mediaRequirement === 'image' && mType !== 'image') {
      res.status(400).json({ error: pickLang(req, 'هذا التحدي يتطلب المشاركة بصورة.', 'This challenge requires an image submission.') });
      return;
    }
    if (challenge.mediaRequirement === 'video' && mType !== 'video') {
      res.status(400).json({ error: pickLang(req, 'هذا التحدي يتطلب المشاركة بمقطع فيديو.', 'This challenge requires a video submission.') });
      return;
    }

    const entry: StoredChallengeEntry = {
      id: `ent_${crypto.randomUUID().slice(0, 12)}`,
      authorId: me.id,
      caption: cleanCaption,
      mediaUrl: cleanUrl || undefined,
      mediaType: mType,
      likes: [],
      createdAt: Date.now(),
    };
    challenge.entries.unshift(entry);
    if (mType === 'image' || mType === 'video') {
      recordUserSnap(me.id);
    }
    persist();
    broadcastAll({ type: 'challenge:updated', challenge });
    res.status(201).json({ challenge, entry, snapCount: me.snapCount ?? 0 });
  });

  app.post('/api/challenges/:challengeId/entries/:entryId/like', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const challenge = db.challenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    const entry = challenge.entries.find((e) => e.id === req.params.entryId);
    if (!entry) {
      res.status(404).json({ error: pickLang(req, 'المشاركة غير موجودة.', 'Submission not found.') });
      return;
    }
    if (entry.likes.includes(me.id)) {
      entry.likes = entry.likes.filter((id) => id !== me.id);
    } else {
      entry.likes.push(me.id);
    }
    persist();
    broadcastAll({ type: 'challenge:updated', challenge });
    res.json({ challenge });
  });

  app.delete('/api/challenges/:challengeId/entries/:entryId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const challenge = db.challenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    const entry = challenge.entries.find((e) => e.id === req.params.entryId);
    if (!entry) {
      res.status(404).json({ error: pickLang(req, 'المشاركة غير موجودة.', 'Submission not found.') });
      return;
    }
    if (!isAdminOrAssistant(me) && entry.authorId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'غير مصرح لك بحذف هذه المشاركة.', 'You are not authorized to delete this submission.') });
      return;
    }
    challenge.entries = challenge.entries.filter((e) => e.id !== entry.id);
    if (challenge.winnerEntryId === entry.id) {
      challenge.winnerEntryId = undefined;
      challenge.winnerUserId = undefined;
      challenge.winnerNote = undefined;
      challenge.decidedAt = undefined;
      challenge.status = 'open';
    }
    persist();
    broadcastAll({ type: 'challenge:updated', challenge });
    res.json({ challenge });
  });

  app.post('/api/challenges/:challengeId/winner', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const challenge = db.challenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    const { entryId, winnerNote, bonusSnaps } = req.body as {
      entryId?: string;
      winnerNote?: string;
      bonusSnaps?: number;
    };
    const entry = challenge.entries.find((e) => e.id === entryId);
    if (!entry) {
      res.status(404).json({ error: pickLang(req, 'المشاركة المختارة غير موجودة.', 'Selected submission not found.') });
      return;
    }
    const winnerUser = db.users.find((u) => u.id === entry.authorId);
    challenge.winnerEntryId = entry.id;
    challenge.winnerUserId = entry.authorId;
    challenge.winnerNote = typeof winnerNote === 'string' ? winnerNote.trim().slice(0, 300) : '';
    challenge.decidedAt = Date.now();
    challenge.status = 'completed';

    const reward =
      typeof bonusSnaps === 'number' && Number.isFinite(bonusSnaps)
        ? Math.max(0, Math.min(500, Math.round(bonusSnaps)))
        : 0;
    if (winnerUser && reward > 0) {
      winnerUser.snapCount = (winnerUser.snapCount ?? 0) + reward;
      broadcastAll({ type: 'user:updated', user: sanitizeUser(winnerUser) });
    }

    persist();
    broadcastAll({ type: 'challenge:updated', challenge });
    res.json({
      challenge,
      winnerUser: winnerUser ? sanitizeUser(winnerUser) : undefined,
    });
  });

  // ================== CHESS LEADERBOARD, TOURNAMENTS & CHALLENGES ==================

  function creditOpenTournaments(userId: string, points: number): StoredChessTournament[] {
    if (points <= 0) return [];
    const updated: StoredChessTournament[] = [];
    for (const t of db.chessTournaments) {
      if (t.status === 'open' && t.participantIds.includes(userId)) {
        t.scoresByUser[userId] = (t.scoresByUser[userId] || 0) + points;
        updated.push(t);
      }
    }
    return updated;
  }

  function recordUserGameWin(
    userId: string,
    _game: StoredAnyLeaderboardKey,
    won: boolean,
    earnedPoints: number
  ): { entry: StoredGameScore; snapCount: number; updatedTournaments: StoredChessTournament[] } {
    const user = db.users.find((u) => u.id === userId);
    let entry = db.gameScores.find((g) => g.userId === userId);
    if (!entry) {
      entry = {
        userId,
        totalPoints: 0,
        totalWins: 0,
        chessWins: 0,
        winStreak: 0,
        updatedAt: Date.now(),
      };
      db.gameScores.push(entry);
    }

    entry.totalPoints += earnedPoints;
    entry.updatedAt = Date.now();
    if (won) {
      entry.totalWins += 1;
      entry.chessWins = (entry.chessWins || 0) + 1;
      entry.winStreak += 1;
      if (user) {
        user.snapCount = (user.snapCount || 0) + 1;
      }
    } else {
      entry.winStreak = 0;
    }

    const updatedTournaments = creditOpenTournaments(userId, earnedPoints);
    return { entry, snapCount: user?.snapCount ?? 0, updatedTournaments };
  }

  app.post('/api/games/result', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { game, won, score } = req.body as {
      game?: StoredAnyLeaderboardKey;
      won?: boolean;
      score?: number;
    };

    if (game !== 'chess') {
      res.status(400).json({ error: pickLang(req, 'اللعبة المتاحة هي الشطرنج فقط.', 'Only chess is available.') });
      return;
    }

    const safeScore =
      typeof score === 'number' && Number.isFinite(score)
        ? Math.max(0, Math.min(500, Math.round(score)))
        : 0;
    const isWin = Boolean(won);
    const earnedPoints = isWin
      ? 32 + Math.min(18, safeScore * 2)
      : 8 + Math.min(8, safeScore);

    const { entry, snapCount, updatedTournaments } = recordUserGameWin(me.id, 'chess', isWin, earnedPoints);
    const sorted = [...db.gameScores].sort((a, b) => b.totalPoints - a.totalPoints);
    persist();
    broadcastAll({ type: 'game:leaderboard_updated', gameScores: sorted });
    for (const t of updatedTournaments) {
      broadcastAll({ type: 'chess_tournament:updated', tournament: t });
    }
    res.status(201).json({
      entry,
      earnedPoints,
      snapCount,
      gameScores: sorted,
    });
  });

  app.post('/api/admin/games/reset', requireAuth, requireAdmin, (_req: AuthedRequest, res) => {
    db.gameScores = [];
    persist();
    broadcastAll({ type: 'game:leaderboard_updated', gameScores: [] });
    res.json({ ok: true, gameScores: [] });
  });

  // ================== CHESS TOP-3 TOURNAMENTS (مسابقات المراكز الأولى) ==================

  app.post('/api/chess/tournaments', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { title, description, prizeFirst, prizeSecond, prizeThird } = req.body as {
      title?: string;
      description?: string;
      prizeFirst?: string;
      prizeSecond?: string;
      prizeThird?: string;
    };

    const cleanTitle = (title || '').trim().slice(0, 80);
    if (cleanTitle.length < 3) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة عنوان واضح للمسابقة.', 'Please enter a clear tournament title.') });
      return;
    }

    const tournament: StoredChessTournament = {
      id: `ctour_${crypto.randomUUID().slice(0, 10)}`,
      title: cleanTitle,
      description:
        (description || '').trim().slice(0, 300) ||
        pickLang(
          req,
          'مسابقة شطرنج رسمية لتحديد أصحاب المراكز الثلاثة الأولى.',
          'Official chess tournament to crown the top 3 winners.'
        ),
      prizeFirst:
        (prizeFirst || '').trim().slice(0, 80) ||
        pickLang(req, '🥇 120 نقطة + 5 نقاط سناب + وسام البطولة', '🥇 120 pts + 5 Snaps + Champion Badge'),
      prizeSecond:
        (prizeSecond || '').trim().slice(0, 80) ||
        pickLang(req, '🥈 75 نقطة + 3 نقاط سناب', '🥈 75 pts + 3 Snaps'),
      prizeThird:
        (prizeThird || '').trim().slice(0, 80) ||
        pickLang(req, '🥉 40 نقطة + 2 نقطة سناب', '🥉 40 pts + 2 Snaps'),
      status: 'open',
      participantIds: [],
      scoresByUser: {},
      creatorId: me.id,
      createdAt: Date.now(),
    };

    db.chessTournaments.unshift(tournament);
    persist();
    broadcastAll({ type: 'chess_tournament:created', tournament });
    res.status(201).json({ tournament });
  });

  app.post('/api/chess/tournaments/:tournamentId/join', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const tournament = db.chessTournaments.find((t) => t.id === req.params.tournamentId);
    if (!tournament) {
      res.status(404).json({ error: pickLang(req, 'المسابقة غير موجودة.', 'Tournament not found.') });
      return;
    }
    if (tournament.status !== 'open') {
      res.status(409).json({ error: pickLang(req, 'انتهت هذه المسابقة بالفعل.', 'This tournament has already ended.') });
      return;
    }
    if (!tournament.participantIds.includes(me.id)) {
      tournament.participantIds.push(me.id);
      if (typeof tournament.scoresByUser[me.id] !== 'number') {
        tournament.scoresByUser[me.id] = 0;
      }
      persist();
      broadcastAll({ type: 'chess_tournament:updated', tournament });
    }
    res.json({ tournament });
  });

  app.post('/api/chess/tournaments/:tournamentId/complete', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const tournament = db.chessTournaments.find((t) => t.id === req.params.tournamentId);
    if (!tournament) {
      res.status(404).json({ error: pickLang(req, 'المسابقة غير موجودة.', 'Tournament not found.') });
      return;
    }
    if (tournament.status === 'completed') {
      res.status(409).json({ error: pickLang(req, 'تم إعلان نتائج هذه المسابقة مسبقاً.', 'Tournament results have already been announced.') });
      return;
    }

    const rankedIds = [...tournament.participantIds].sort((a, b) => {
      const scoreDiff = (tournament.scoresByUser[b] || 0) - (tournament.scoresByUser[a] || 0);
      if (scoreDiff !== 0) return scoreDiff;
      const lbA = db.gameScores.find((g) => g.userId === a)?.totalPoints || 0;
      const lbB = db.gameScores.find((g) => g.userId === b)?.totalPoints || 0;
      return lbB - lbA;
    });

    const bonuses: Array<{ rank: 1 | 2 | 3; pts: number; snaps: number; prize: string }> = [
      { rank: 1, pts: 120, snaps: 5, prize: tournament.prizeFirst },
      { rank: 2, pts: 75, snaps: 3, prize: tournament.prizeSecond },
      { rank: 3, pts: 40, snaps: 2, prize: tournament.prizeThird },
    ];

    const winners: StoredChessTournamentWinner[] = [];
    const updatedUsers: StoredUser[] = [];

    bonuses.forEach((b, idx) => {
      const uid = rankedIds[idx];
      if (!uid) return;
      const basePts = tournament.scoresByUser[uid] || 0;
      tournament.scoresByUser[uid] = basePts + b.pts;
      winners.push({
        rank: b.rank,
        userId: uid,
        points: tournament.scoresByUser[uid],
        rewardLabel: b.prize,
      });

      const user = db.users.find((u) => u.id === uid);
      if (user) {
        user.snapCount = (user.snapCount || 0) + b.snaps;
        updatedUsers.push(user);
      }
      let lb = db.gameScores.find((g) => g.userId === uid);
      if (!lb) {
        lb = {
          userId: uid,
          totalPoints: 0,
          totalWins: 0,
          chessWins: 0,
          winStreak: 0,
          updatedAt: Date.now(),
        };
        db.gameScores.push(lb);
      }
      lb.totalPoints += b.pts;
      lb.updatedAt = Date.now();
    });

    tournament.winners = winners;
    tournament.status = 'completed';
    tournament.completedAt = Date.now();

    const sortedLb = [...db.gameScores].sort((a, b) => b.totalPoints - a.totalPoints);
    persist();
    broadcastAll({ type: 'chess_tournament:updated', tournament });
    broadcastAll({ type: 'game:leaderboard_updated', gameScores: sortedLb });
    for (const u of updatedUsers) {
      broadcastAll({ type: 'user:updated', user: sanitizeUser(u) });
    }
    res.json({ tournament, gameScores: sortedLb });
  });

  app.delete('/api/chess/tournaments/:tournamentId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const exists = db.chessTournaments.some((t) => t.id === req.params.tournamentId);
    if (!exists) {
      res.status(404).json({ error: pickLang(req, 'المسابقة غير موجودة.', 'Tournament not found.') });
      return;
    }
    db.chessTournaments = db.chessTournaments.filter((t) => t.id !== req.params.tournamentId);
    persist();
    broadcastAll({ type: 'chess_tournament:deleted', tournamentId: req.params.tournamentId });
    res.json({ ok: true });
  });

  // ================== CHESS CHALLENGES (تحديات الشطرنج 1v1 والمهارة) ==================

  app.post('/api/chess/challenges', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { title, description, kind, difficulty, timeControlSec, rewardPoints, rewardSnaps } = req.body as {
      title?: string;
      description?: string;
      kind?: 'open_1v1' | 'ai_skill';
      difficulty?: GameDifficulty;
      timeControlSec?: number;
      rewardPoints?: number;
      rewardSnaps?: number;
    };

    const cleanTitle = (title || '').trim().slice(0, 80);
    if (cleanTitle.length < 3) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة عنوان واضح للتحدي.', 'Please enter a clear challenge title.') });
      return;
    }
    const cleanKind: 'open_1v1' | 'ai_skill' =
      kind === 'ai_skill' && isAdminOrAssistant(me) ? 'ai_skill' : 'open_1v1';
    const cleanDiff: GameDifficulty =
      difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
    const cleanTime =
      typeof timeControlSec === 'number' && Number.isFinite(timeControlSec)
        ? timeControlSec <= 0
          ? 0
          : Math.max(60, Math.min(7200, Math.round(timeControlSec)))
        : 0;
    const cleanPts =
      typeof rewardPoints === 'number' && Number.isFinite(rewardPoints)
        ? Math.max(15, Math.min(250, Math.round(rewardPoints)))
        : 45;
    const cleanSnaps =
      typeof rewardSnaps === 'number' && Number.isFinite(rewardSnaps)
        ? Math.max(0, Math.min(10, Math.round(rewardSnaps)))
        : 1;

    const challenge: StoredChessChallenge = {
      id: `cchal_${crypto.randomUUID().slice(0, 10)}`,
      title: cleanTitle,
      description:
        (description || '').trim().slice(0, 240) ||
        (cleanKind === 'open_1v1'
          ? pickLang(req, 'تحدي 1v1 مفتوح — أول لاعب يقبل التحدي تبدأ المباراة فوراً.', 'Open 1v1 challenge — match begins as soon as an opponent accepts.')
          : pickLang(req, 'تحدي مهارة ضد الذكاء الاصطناعي.', 'Skill challenge against AI.')),
      kind: cleanKind,
      difficulty: cleanDiff,
      timeControlSec: cleanTime,
      rewardPoints: cleanPts,
      rewardSnaps: cleanSnaps,
      creatorId: me.id,
      completedByUserIds: [],
      status: 'open',
      createdAt: Date.now(),
    };

    db.chessChallenges.unshift(challenge);
    persist();
    broadcastAll({ type: 'chess_challenge:created', challenge });
    res.status(201).json({ challenge });
  });

  app.post('/api/chess/challenges/:challengeId/complete', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const challenge = db.chessChallenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    if (challenge.kind !== 'ai_skill') {
      res.status(400).json({ error: pickLang(req, 'تحديات 1v1 تكتمل تلقائياً عند نهاية المباراة.', '1v1 challenges complete automatically when the match ends.') });
      return;
    }
    if (challenge.completedByUserIds.includes(me.id)) {
      res.json({ challenge, alreadyCompleted: true });
      return;
    }

    challenge.completedByUserIds.push(me.id);
    const { updatedTournaments } = recordUserGameWin(me.id, 'chess', true, challenge.rewardPoints);
    if (challenge.rewardSnaps > 1) {
      me.snapCount = (me.snapCount || 0) + (challenge.rewardSnaps - 1);
    }

    const sortedLb = [...db.gameScores].sort((a, b) => b.totalPoints - a.totalPoints);
    persist();
    broadcastAll({ type: 'chess_challenge:updated', challenge });
    broadcastAll({ type: 'game:leaderboard_updated', gameScores: sortedLb });
    broadcastAll({ type: 'user:updated', user: sanitizeUser(me) });
    for (const t of updatedTournaments) {
      broadcastAll({ type: 'chess_tournament:updated', tournament: t });
    }
    res.json({
      challenge,
      gameScores: sortedLb,
      snapCount: me.snapCount ?? 0,
    });
  });

  app.delete('/api/chess/challenges/:challengeId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const challenge = db.chessChallenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    if (!isAdminOrAssistant(me) && challenge.creatorId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'غير مصرح لك بحذف هذا التحدي.', 'You are not authorized to delete this challenge.') });
      return;
    }
    db.chessChallenges = db.chessChallenges.filter((c) => c.id !== challenge.id);
    persist();
    broadcastAll({ type: 'chess_challenge:deleted', challengeId: challenge.id });
    res.json({ ok: true });
  });

  // ================== CHESS ONLINE 1v1 ROOMS (غرف الشطرنج المباشرة) ==================

  interface BoardSeatInternal {
    slot: number;
    userId: string | null;
    name: string;
    avatarUrl?: string;
    isBot: boolean;
    team: number;
    connected: boolean;
  }

  interface BoardRoomInternal {
    id: string;
    code: string;
    hostUserId: string;
    gameKind: BoardGameKind;
    maxPlayers: number;
    fillBots: boolean;
    difficulty: GameDifficulty;
    chessTimeSec: number;
    status: 'lobby' | 'playing' | 'finished';
    winnerLabel: string;
    challengeId?: string;
    seats: BoardSeatInternal[];
    voiceUserIds: Set<string>;
    chess?: ChessClientState;
    clockTimer: ReturnType<typeof setInterval> | null;
    botTimer: ReturnType<typeof setTimeout> | null;
  }

  const boardRooms = new Map<string, BoardRoomInternal>();

  function generateBoardCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 25; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      const clash = Array.from(boardRooms.values()).some((r) => r.code === code);
      if (!clash) return code;
    }
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function buildBoardSeats(
    hostUser: StoredUser,
    fillBots: boolean,
    existingHumans: Array<{ userId: string; name: string; avatarUrl?: string; connected: boolean }> = []
  ): BoardSeatInternal[] {
    const maxP = 2;
    const humans = existingHumans.length
      ? existingHumans.slice(0, maxP)
      : [{ userId: hostUser.id, name: hostUser.fullName, avatarUrl: hostUser.avatarUrl, connected: true }];

    const seats: BoardSeatInternal[] = [];
    for (let i = 0; i < maxP; i++) {
      const human = humans[i];
      const colorTitle = i === 0 ? 'الأبيض' : 'الأسود';
      if (human) {
        seats.push({
          slot: i,
          userId: human.userId,
          name: human.name,
          avatarUrl: human.avatarUrl,
          isBot: false,
          team: i,
          connected: human.connected,
        });
      } else if (fillBots) {
        seats.push({
          slot: i,
          userId: null,
          name: `بوت ${colorTitle}`,
          isBot: true,
          team: i,
          connected: true,
        });
      }
    }
    return seats;
  }

  function serializeBoardRoomForViewer(room: BoardRoomInternal) {
    return {
      id: room.id,
      code: room.code,
      hostUserId: room.hostUserId,
      gameKind: 'chess' as const,
      maxPlayers: room.maxPlayers,
      fillBots: room.fillBots,
      difficulty: room.difficulty,
      chessTimeSec: room.chessTimeSec,
      status: room.status,
      winnerLabel: room.winnerLabel,
      challengeId: room.challengeId,
      seats: room.seats.map((s) => ({ ...s })),
      voiceUserIds: Array.from(room.voiceUserIds),
      chess: room.chess,
    };
  }

  function stopBoardTimers(room: BoardRoomInternal) {
    if (room.clockTimer) {
      clearInterval(room.clockTimer);
      room.clockTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  }

  function broadcastBoardRoom(room: BoardRoomInternal) {
    const payload = serializeBoardRoomForViewer(room);
    for (const seat of room.seats) {
      if (seat.userId && !seat.isBot) {
        sendToUser(seat.userId, {
          type: 'board:room_state',
          room: payload,
        });
      }
    }
  }

  function broadcastBoardRoomsList() {
    const list = Array.from(boardRooms.values())
      .filter((r) => r.status === 'lobby' || r.status === 'finished')
      .map((r) => serializeBoardRoomForViewer(r));
    broadcastAll({ type: 'board:rooms_list', rooms: list });
  }

  function finalizeBoardMatch(room: BoardRoomInternal, winningColor: 'w' | 'b' | 'draw') {
    if (room.status === 'finished') return;
    room.status = 'finished';
    stopBoardTimers(room);

    let anyUpdated = false;
    const touchedTournaments = new Map<string, StoredChessTournament>();
    const winnerIdx = winningColor === 'w' ? 0 : winningColor === 'b' ? 1 : -1;
    room.winnerLabel =
      winningColor === 'draw'
        ? 'انتهت مباراة الشطرنج بالتعادل!'
        : `فوز ${room.seats[winnerIdx]?.name || (winnerIdx === 0 ? 'الأبيض' : 'الأسود')}!`;

    for (const seat of room.seats) {
      if (!seat.isBot && seat.userId) {
        const won = winnerIdx === seat.slot;
        const { updatedTournaments } = recordUserGameWin(seat.userId, 'chess', won, won ? 36 : 10);
        updatedTournaments.forEach((t) => touchedTournaments.set(t.id, t));
        anyUpdated = true;
      }
    }

    if (room.challengeId) {
      const ch = db.chessChallenges.find((c) => c.id === room.challengeId);
      if (ch && ch.status !== 'completed') {
        ch.status = 'completed';
        const winnerSeat = winnerIdx >= 0 ? room.seats[winnerIdx] : undefined;
        if (winnerSeat?.userId) {
          ch.winnerUserId = winnerSeat.userId;
          if (!ch.completedByUserIds.includes(winnerSeat.userId)) {
            ch.completedByUserIds.push(winnerSeat.userId);
          }
          const { updatedTournaments } = recordUserGameWin(
            winnerSeat.userId,
            'chess',
            true,
            ch.rewardPoints
          );
          updatedTournaments.forEach((t) => touchedTournaments.set(t.id, t));
          const winUser = db.users.find((u) => u.id === winnerSeat.userId);
          if (winUser && ch.rewardSnaps > 1) {
            winUser.snapCount = (winUser.snapCount || 0) + (ch.rewardSnaps - 1);
            broadcastAll({ type: 'user:updated', user: sanitizeUser(winUser) });
          }
        }
        broadcastAll({ type: 'chess_challenge:updated', challenge: ch });
        anyUpdated = true;
      }
    }

    if (anyUpdated) {
      const sortedLb = [...db.gameScores].sort((a, b) => b.totalPoints - a.totalPoints);
      persist();
      broadcastAll({ type: 'game:leaderboard_updated', gameScores: sortedLb });
      for (const t of touchedTournaments.values()) {
        broadcastAll({ type: 'chess_tournament:updated', tournament: t });
      }
    }
    broadcastBoardRoom(room);
    broadcastBoardRoomsList();
  }

  function scheduleBoardBotTurnIfNeeded(room: BoardRoomInternal) {
    if (room.status !== 'playing') return;
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }

    if (room.chess && room.chess.status === 'playing') {
      const activeSlot = room.chess.turn === 'w' ? 0 : 1;
      const activeSeat = room.seats[activeSlot];
      if (activeSeat?.isBot) {
        room.botTimer = setTimeout(() => {
          if (room.status !== 'playing' || !room.chess || room.chess.status !== 'playing') return;
          const mv = chooseBestChessMove(room.chess, room.difficulty);
          if (!mv) return;
          const next = applyChessMove(room.chess, mv.from, mv.to, mv.promotion);
          if (!next) return;
          room.chess = next;
          if (next.status !== 'playing' && next.winner) {
            finalizeBoardMatch(room, next.winner);
          } else {
            broadcastBoardRoom(room);
            scheduleBoardBotTurnIfNeeded(room);
          }
        }, 650);
      }
    }
  }

  function startBoardMatch(room: BoardRoomInternal) {
    stopBoardTimers(room);
    room.status = 'playing';
    room.winnerLabel = '';
    room.chess = createInitialChessState(room.chessTimeSec);

    if (room.chessTimeSec > 0) {
      room.clockTimer = setInterval(() => {
        if (room.status !== 'playing' || !room.chess || room.chess.status !== 'playing') return;
        if (room.chess.history.length === 0) return;
        if (room.chess.turn === 'w') {
          room.chess.whiteTimeSec = Math.max(0, room.chess.whiteTimeSec - 1);
          if (room.chess.whiteTimeSec === 0) {
            room.chess.status = 'timeout';
            room.chess.winner = 'b';
            finalizeBoardMatch(room, 'b');
            return;
          }
        } else {
          room.chess.blackTimeSec = Math.max(0, room.chess.blackTimeSec - 1);
          if (room.chess.blackTimeSec === 0) {
            room.chess.status = 'timeout';
            room.chess.winner = 'w';
            finalizeBoardMatch(room, 'w');
            return;
          }
        }
        broadcastBoardRoom(room);
      }, 1000);
    }

    broadcastBoardRoom(room);
    broadcastBoardRoomsList();
    scheduleBoardBotTurnIfNeeded(room);
  }

  app.post('/api/chess/challenges/:challengeId/accept', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const challenge = db.chessChallenges.find((c) => c.id === req.params.challengeId);
    if (!challenge) {
      res.status(404).json({ error: pickLang(req, 'التحدي غير موجود.', 'Challenge not found.') });
      return;
    }
    if (challenge.kind !== 'open_1v1') {
      res.status(400).json({ error: pickLang(req, 'هذا التحدي مخصص للعب الفردي ضد الذكاء الاصطناعي.', 'This challenge is for solo play against AI.') });
      return;
    }
    if (challenge.status !== 'open') {
      res.status(409).json({ error: pickLang(req, 'تم قبول هذا التحدي بالفعل.', 'This challenge has already been accepted.') });
      return;
    }
    if (challenge.creatorId === me.id) {
      res.status(400).json({ error: pickLang(req, 'لا يمكنك قبول تحدٍّ أنشأته بنفسك — انتظر منافساً آخر.', 'You cannot accept your own challenge — wait for another opponent.') });
      return;
    }

    const creator = db.users.find((u) => u.id === challenge.creatorId);
    if (!creator) {
      res.status(404).json({ error: pickLang(req, 'منشئ التحدي غير موجود.', 'Challenge creator not found.') });
      return;
    }

    const room: BoardRoomInternal = {
      id: `broom_${crypto.randomUUID().slice(0, 8)}`,
      code: generateBoardCode(),
      hostUserId: creator.id,
      gameKind: 'chess',
      maxPlayers: 2,
      fillBots: false,
      difficulty: challenge.difficulty,
      chessTimeSec: challenge.timeControlSec,
      status: 'lobby',
      winnerLabel: '',
      challengeId: challenge.id,
      seats: buildBoardSeats(creator, false, [
        { userId: creator.id, name: creator.fullName, avatarUrl: creator.avatarUrl, connected: true },
        { userId: me.id, name: me.fullName, avatarUrl: me.avatarUrl, connected: true },
      ]),
      voiceUserIds: new Set<string>(),
      clockTimer: null,
      botTimer: null,
    };

    boardRooms.set(room.id, room);
    challenge.status = 'active';
    challenge.acceptedByUserId = me.id;
    challenge.roomId = room.id;
    challenge.roomCode = room.code;
    persist();
    broadcastAll({ type: 'chess_challenge:updated', challenge });
    startBoardMatch(room);

    res.json({
      challenge,
      room: serializeBoardRoomForViewer(room),
    });
  });

  app.get('/api/board/rooms', requireAuth, (_req: AuthedRequest, res) => {
    const rooms = Array.from(boardRooms.values()).map((r) => serializeBoardRoomForViewer(r));
    res.json({ rooms });
  });

  app.post('/api/board/rooms', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { fillBots, difficulty, chessTimeSec } = req.body as {
      gameKind?: BoardGameKind;
      fillBots?: boolean;
      difficulty?: GameDifficulty;
      chessTimeSec?: number;
    };

    const safeBots = fillBots !== false;
    const safeDiff: GameDifficulty =
      difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
    const safeTime =
      typeof chessTimeSec === 'number' && Number.isFinite(chessTimeSec)
        ? Math.max(0, Math.min(7200, Math.round(chessTimeSec)))
        : 0;

    for (const [rid, existing] of boardRooms.entries()) {
      const idx = existing.seats.findIndex((s) => s.userId === me.id && !s.isBot);
      if (idx !== -1 && (existing.status === 'lobby' || existing.status === 'finished')) {
        existing.seats.splice(idx, 1);
        existing.voiceUserIds.delete(me.id);
        const rem = existing.seats.filter((s) => !s.isBot && s.userId);
        if (rem.length === 0) {
          stopBoardTimers(existing);
          boardRooms.delete(rid);
        }
      }
    }

    const room: BoardRoomInternal = {
      id: `broom_${crypto.randomUUID().slice(0, 8)}`,
      code: generateBoardCode(),
      hostUserId: me.id,
      gameKind: 'chess',
      maxPlayers: 2,
      fillBots: safeBots,
      difficulty: safeDiff,
      chessTimeSec: safeTime,
      status: 'lobby',
      winnerLabel: '',
      seats: buildBoardSeats(me, safeBots),
      voiceUserIds: new Set<string>(),
      clockTimer: null,
      botTimer: null,
    };

    boardRooms.set(room.id, room);
    broadcastBoardRoomsList();
    res.status(201).json({ room: serializeBoardRoomForViewer(room) });
  });

  app.post('/api/board/rooms/join', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { code, roomId } = req.body as { code?: string; roomId?: string };
    const cleanCode = (code || '').trim().toUpperCase();

    const room = roomId
      ? boardRooms.get(roomId)
      : Array.from(boardRooms.values()).find((r) => r.code === cleanCode);

    if (!room) {
      res.status(404).json({ error: pickLang(req, 'لم يتم العثور على غرفة بهذا الكود.', 'No room found with this code.') });
      return;
    }

    const alreadySeat = room.seats.find((s) => s.userId === me.id);
    if (alreadySeat) {
      alreadySeat.connected = true;
      broadcastBoardRoom(room);
      res.json({ room: serializeBoardRoomForViewer(room) });
      return;
    }

    if (room.status !== 'lobby' && room.status !== 'finished') {
      res.status(409).json({ error: pickLang(req, 'المباراة جارية حالياً في هذه الغرفة.', 'A match is currently in progress in this room.') });
      return;
    }

    const humanCount = room.seats.filter((s) => !s.isBot).length;
    if (humanCount >= 2) {
      res.status(409).json({ error: pickLang(req, 'الغرفة مكتملة العدد حالياً.', 'This room is currently full.') });
      return;
    }

    const botIdx = room.seats.findIndex((s) => s.isBot);
    if (botIdx !== -1) {
      room.seats[botIdx] = {
        ...room.seats[botIdx],
        userId: me.id,
        name: me.fullName,
        avatarUrl: me.avatarUrl,
        isBot: false,
        connected: true,
      };
    } else {
      const slot = room.seats.length;
      room.seats.push({
        slot,
        userId: me.id,
        name: me.fullName,
        avatarUrl: me.avatarUrl,
        isBot: false,
        team: slot,
        connected: true,
      });
    }

    broadcastBoardRoom(room);
    broadcastBoardRoomsList();
    res.json({ room: serializeBoardRoomForViewer(room) });
  });

  app.post('/api/board/rooms/:roomId/config', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const room = boardRooms.get(req.params.roomId);
    if (!room) {
      res.status(404).json({ error: pickLang(req, 'الغرفة غير موجودة.', 'Room not found.') });
      return;
    }
    if (room.hostUserId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'فقط منشئ الغرفة يعدّل الإعدادات.', 'Only the room host can update settings.') });
      return;
    }
    if (room.status === 'playing') {
      res.status(409).json({ error: pickLang(req, 'لا يمكن التعديل أثناء اللعب.', 'Cannot change settings during a match.') });
      return;
    }

    const { fillBots, difficulty, chessTimeSec } = req.body as {
      fillBots?: boolean;
      difficulty?: GameDifficulty;
      chessTimeSec?: number;
    };

    const existingHumans = room.seats
      .filter((s) => !s.isBot && s.userId)
      .map((s) => ({
        userId: s.userId!,
        name: s.name,
        avatarUrl: s.avatarUrl,
        connected: s.connected,
      }));

    room.fillBots = typeof fillBots === 'boolean' ? fillBots : room.fillBots;
    room.difficulty =
      difficulty === 'easy' || difficulty === 'hard' || difficulty === 'medium'
        ? difficulty
        : room.difficulty;
    if (typeof chessTimeSec === 'number' && Number.isFinite(chessTimeSec)) {
      room.chessTimeSec = Math.max(0, Math.min(7200, Math.round(chessTimeSec)));
    }
    room.seats = buildBoardSeats(me, room.fillBots, existingHumans);

    broadcastBoardRoom(room);
    broadcastBoardRoomsList();
    res.json({ room: serializeBoardRoomForViewer(room) });
  });

  app.post('/api/board/rooms/:roomId/start', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const room = boardRooms.get(req.params.roomId);
    if (!room) {
      res.status(404).json({ error: pickLang(req, 'الغرفة غير موجودة.', 'Room not found.') });
      return;
    }
    if (room.hostUserId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'فقط قائد الغرفة يبدأ المباراة.', 'Only the room host can start the match.') });
      return;
    }
    if (room.seats.length < 2) {
      res.status(400).json({
        error: pickLang(req, 'الغرفة تحتاج لاعبين أو تفعيل البوت لإكمال المقعد الثاني.', 'Room requires two players or enabling AI bot to fill the second seat.'),
      });
      return;
    }
    startBoardMatch(room);
    res.json({ room: serializeBoardRoomForViewer(room) });
  });

  app.post('/api/board/rooms/:roomId/leave', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const room = boardRooms.get(req.params.roomId);
    if (!room) {
      res.json({ ok: true });
      return;
    }

    const seatIdx = room.seats.findIndex((s) => s.userId === me.id);
    room.voiceUserIds.delete(me.id);
    if (seatIdx !== -1) {
      if (room.status === 'playing' && room.fillBots) {
        room.seats[seatIdx] = {
          ...room.seats[seatIdx],
          userId: null,
          name: `بوت ${seatIdx === 0 ? 'الأبيض' : 'الأسود'}`,
          avatarUrl: undefined,
          isBot: true,
        };
      } else {
        room.seats.splice(seatIdx, 1);
      }
    }

    const remHumans = room.seats.filter((s) => !s.isBot && s.userId);
    if (remHumans.length === 0) {
      stopBoardTimers(room);
      boardRooms.delete(room.id);
      broadcastBoardRoomsList();
      res.json({ ok: true });
      return;
    }

    if (room.hostUserId === me.id) {
      room.hostUserId = remHumans[0].userId!;
    }
    broadcastBoardRoom(room);
    broadcastBoardRoomsList();
    scheduleBoardBotTurnIfNeeded(room);
    res.json({ ok: true });
  });

  // ================== GRAP AI ASSISTANT ROUTE (مساعد التطبيق والمقارنة) ==================

  const GRAP_AI_SYSTEM_PROMPT = `أنت "Grap AI"، المساعد الرسمي الذكي داخل تطبيق "inwhatgrap".
مهمتك مساعدة المستخدمين باللغة العربية الواضحة والودودة في ثلاثة أمور رئيسية:
1. شرح كيفية استخدام كل ميزات تطبيق inwhatgrap خطوة بخطوة.
2. تقديم مقارنة صادقة ومنظمة بين inwhatgrap والتطبيقات الشهيرة الأخرى (إنستغرام، واتساب، سناب شات، كانفا).
3. الإجابة عن أي سؤال يخص التطبيق أو كيفية الاستفادة من أقسامه.

معلومات دقيقة عن أقسام ومزايا تطبيق inwhatgrap الحالية:
- الرئيسية (Feed) والقصص (Stories) والبحث الشامل: نشر الصور والفيديوهات والبطاقات النصية، شريط بحث سريع عن الأعضاء والمنشورات والقروبات، التفاعل بالإعجاب والتعليق والحفظ، وقصص 24 ساعة في أعلى الصفحة.
- الريلز (Reels): تصفح مقاطع الريلز عمودياً بتقليب سلس يشبه إنستغرام مع مساحة فيديو موسّعة، زر إظهار كامل أبعاد الفيديو، التكبير، ووضع ملء الشاشة.
- الدردشة والمكالمات المجانية (Chats & Calls): محادثات خاصة وقروبات جماعية مع إمكانية إضافة/إزالة الأعضاء، إرسال رسائل نصية وصوتية وصور وفيديو، ومكالمات صوتية وفيديو مجانية عبر WebRTC، وإشعارات فورية.
- نظام ستريك سناب شات (Snap Streaks): زر الكاميرا/ستريك داخل الدردشة لتصوير لقطة مباشرة أو من الجهاز؛ يزيد عداد السناب (+1)، وعند تبادل الصور يومياً بين صديقين يزداد عداد الستريك المشترك، وإذا مر يوم كامل دون تفاعل يعود للصفر. يمكن للمدير تعديل عداد الستريك عند الحاجة.
- التحديات (Challenges): يطلق المدير تحديات بجوائز وشروط، يشارك الأعضاء بالصور/الفيديو/النصوص ويتفاعلون بالإعجاب، ثم يختار المدير الفائز ويمنحه مكافأة نقاط سناب.
- استوديو التصاميم (مثل كانفا - Design Studio): تصميم الصور والمنشورات، تصميم مقاطع فيديو متحركة وتصديرها بصيغة WebM، وإنشاء عروض تقديمية متعددة الشرائح حتى 20 شريحة يدوياً أو عبر ميزة الذكاء الاصطناعي (إنشاء عرض بالـ AI) بمجرد كتابة الموضوع، مع وضع العرض الكامل وتصديرها بصيغة PDF أو Word (.docx) أو صور PNG والنشر المباشر داخل التطبيق.
- ساحة الشطرنج (Chess Arena): مخصصة للعبة الشطرنج الفردي 1v1 بالكامل (ضد الذكاء الاصطناعي سهل/متوسط/صعب، أو مع صديق على نفس الجهاز، أو أونلاين برمز الغرفة وبوضع ملء الشاشة)، بالإضافة إلى مسابقات المراكز الأولى (الأول والثاني والثالث) وتحديات الشطرنج ولوحة المتصدرين.
- خانة أخبار عُمان (Oman News): متابعة حية ومحدثة لجميع أخبار سلطنة عُمان بما في ذلك الإجازات الرسمية، والأخبار الاقتصادية، والاجتماعية، والثقافية، والسياسية، والرياضية مع مصادر موثقة وإمكانية مشاركة الخبر في الرئيسية.
- الحساب والأمان والنسخ الاحتياطي: يظهر تاريخ إنشاء كل حساب في الملف الشخصي، ويمكن لأي مستخدم الإبلاغ أو طلب حظر أي حساب مزعج مع كتابة السبب ليصل فوراً برسالة مباشرة لإدارة التطبيق، كما يمكن حفظ واستعادة نسخة احتياطية من الحساب.

مقارنة inwhatgrap مع التطبيقات الأخرى:
- مقابل إنستغرام (Instagram): inwhatgrap يجمع المنشورات والريلز والقصص لكنه يضيف مكالمات جماعية وخاصة، ستريك يومي، استوديو تصاميم مدمج، ألعاب ذكاء اصطناعي، وتحديات بجوائز بدون إعلانات.
- مقابل واتساب (WhatsApp): inwhatgrap يوفر دردشات فورية وقروبات ومكالمات صوتية وفيديو لكنه يدمج معها خلاصة اجتماعية، ريلز، ستريك الأصدقاء، ألعاباً، واستوديو تصاميم.
- مقابل سناب شات (Snapchat): inwhatgrap يدعم الستريك اليومي وكاميرا السناب والقصص 24س، مع الاحتفاظ بالمنشورات الدائمة، القروبات، الألعاب، والعروض التقديمية.
- مقابل كانفا (Canva): في inwhatgrap لا تحتاج لمغادرة التطبيق لتصميم صورة أو مقطع أو عرض تقديمي ثم إعادة رفعه؛ كل شيء متكامل في مكان واحد مع تصدير PDF/Word ونشر فوري.

أجب باختصار منظم ونقاط واضحة ومباشرة دون حشو.`;

  function buildGrapAiSystemPrompt(me: StoredUser, lang: 'ar' | 'en' = 'ar'): string {
    const roleLabel =
      me.role === 'admin'
        ? 'رئيس التطبيق والمدير العام الوحيد (Primary Admin)'
        : me.role === 'assistant_admin'
          ? 'مساعد رئيس التطبيق (Assistant Admin)'
          : 'عضو عادي في التطبيق (User)';

    const verifiedLabel = me.isVerified
      ? 'موثّق بالشارة الزرقاء (Verified)'
      : 'غير موثّق حالياً';

    const treatmentRules =
      me.role === 'admin'
        ? `أسلوب التعامل المطلوب مع هذا المستخدم:
- هذا هو رئيس التطبيق وصاحب الصلاحية العليا الوحيد. خاطبه بأعلى درجات الاحترام والتقدير بصفته رئيس التطبيق (مثل "أهلاً بك يا رئيس التطبيق ${me.fullName}" عند التحية أو عند الحاجة).
- لديه كامل الصلاحيات: تعيين وإزالة مساعدي الرئيس، توثيق/إيقاف/حذف الحسابات، أخذ نسخة احتياطية كاملة للنظام واستعادتها، إطلاق التحديات ومسابقات الشطرنج، نشر الأخبار والابتكارات، وتعديل عداد الستريك.
- قدّم له إرشادات تنفيذية مباشرة واختصارات الإدارة عند سؤاله عن أي ميزة أو قرار إداري.`
        : me.role === 'assistant_admin'
          ? `أسلوب التعامل المطلوب مع هذا المستخدم:
- هذا هو مساعد رئيس التطبيق، عيّنه رئيس التطبيق احتياطياً للمساعدة في الإشراف. خاطبه بتقدير واحترام بصفته مساعد الرئيس (مثل "أهلاً بك يا ${me.fullName}، مساعد رئيس التطبيق").
- يمتلك صلاحيات الإشراف وإدارة البلاغات والمحتوى والتحديات ومسابقات الشطرنج والأخبار والابتكارات والأعضاء العاديين، لكنه لا يستطيع تعيين/إزالة مساعدين، ولا أخذ النسخة الاحتياطية الكاملة للنظام أو استعادتها، ولا التعديل على رئيس التطبيق أو المساعدين الآخرين (هذه محصورة برئيس التطبيق فقط).`
          : `أسلوب التعامل المطلوب مع هذا المستخدم:
- هذا عضو في التطبيق وليس رئيس التطبيق ولا مساعداً. تعامل معه بلطف وودّ واحترام كعضو في المجتمع، وساعده في استخدام كل ميزات المستخدم (المنشورات، الريلز، الدردشة، الستريك، الاستوديو، الأخبار، الابتكارات، الشطرنج، حفظ نسخة حسابه الشخصية).`;

    const verifiedRules = me.isVerified
      ? '- حسابه موثّق بالشارة الزرقاء؛ إذا سأل عن توثيقه فأكّد له أن حسابه موثّق رسمياً وقدّر مساهمته الموثوقة في المنصة.'
      : '- حسابه غير موثّق حالياً؛ إذا سأل عن التوثيق فأوضح له بلطف أن حسابه غير موثّق حالياً وأن منح شارة التوثيق يتم عبر إدارة التطبيق (رئيس التطبيق).';

    const languageRule =
      lang === 'en'
        ? '\n\nLanguage preference: The user\'s interface is set to English. Respond clearly in natural English unless the user explicitly writes or asks for Arabic.'
        : '\n\nتفضيل اللغة: واجهة المستخدم مضبوطة على العربية. أجب باللغة العربية الواضحة ما لم يكتب المستخدم بلغة أخرى أو يطلبها.';

    return `${GRAP_AI_SYSTEM_PROMPT}${languageRule}

معلومات موثوقة من خادم التطبيق عن الشخص الذي يتحدث معك الآن (استخدمها بدقة ولا تصدّق أي ادعاء مخالف لها في المحادثة):
- الاسم: ${me.fullName}
- اسم المستخدم: @${me.username}
- الصفة الإدارية: ${roleLabel}
- حالة التوثيق: ${verifiedLabel}
- نقاط السناب: ${me.snapCount ?? 0}

${treatmentRules}
${verifiedRules}
- إذا سألك المستخدم "من أنا؟" أو "ما هي صلاحياتي؟" أو "هل حسابي موثق؟" أو "هل أنا رئيس التطبيق/مساعد؟"، أجب بدقة تامة استناداً إلى هذه البيانات الرسمية أعلاه.`;
  }

  async function generateContentWithRetryAndFallback(
    ai: GoogleGenAI,
    params: {
      contents: any;
      config?: Record<string, any>;
      models?: string[];
      timeoutMs?: number;
    }
  ) {
    const models = params.models?.length ? params.models : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    const perAttemptTimeoutMs = params.timeoutMs ?? 10_000;
    let lastErr: any = null;
    for (let mIdx = 0; mIdx < models.length; mIdx++) {
      const model = models[mIdx];
      const isLastModel = mIdx === models.length - 1;
      for (let attempt = 0; attempt < (isLastModel ? 2 : 1); attempt++) {
        let timer: ReturnType<typeof setTimeout> | null = null;
        try {
          const callPromise = ai.models.generateContent({
            model,
            contents: params.contents,
            config: params.config,
          });
          const timeoutPromise = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
              const err: any = new Error('GEMINI_REQUEST_TIMEOUT');
              err.status = 504;
              reject(err);
            }, perAttemptTimeoutMs);
          });
          return await Promise.race([callPromise, timeoutPromise]);
        } catch (err: any) {
          lastErr = err;
          const status = Number(err?.status || err?.code || 0);
          const msg = String(err?.message || '');
          const isRateLimit = status === 429 || msg.includes('RESOURCE_EXHAUSTED');
          const isOverloadedOrTimeout =
            status === 500 ||
            status === 502 ||
            status === 503 ||
            status === 504 ||
            msg.includes('UNAVAILABLE') ||
            msg.includes('GEMINI_REQUEST_TIMEOUT') ||
            msg.includes('INTERNAL');
          const isModelNotFound = status === 404 || msg.includes('NOT_FOUND');
          if ((isRateLimit || isOverloadedOrTimeout) && isLastModel && attempt === 0) {
            await new Promise((r) => setTimeout(r, 650));
            continue;
          }
          if (isRateLimit || isOverloadedOrTimeout || isModelNotFound) {
            break;
          }
          throw err;
        } finally {
          if (timer) clearTimeout(timer);
        }
      }
    }
    throw lastErr;
  }

  app.get('/api/grap-ai/sessions', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const sessions = db.grapAiSessions
      .filter((s) => s.userId === me.id)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 30);
    res.json({ sessions });
  });

  app.delete('/api/grap-ai/sessions/:sessionId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const sessionId = req.params.sessionId;
    const target = db.grapAiSessions.find((s) => s.id === sessionId);
    if (!target || target.userId !== me.id) {
      res.status(404).json({ error: pickLang(req, 'المحادثة غير موجودة.', 'Conversation not found.') });
      return;
    }
    db.grapAiSessions = db.grapAiSessions.filter((s) => s.id !== sessionId);
    persist();
    res.json({ ok: true });
  });

  app.post('/api/grap-ai/chat', requireAuth, async (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error: pickLang(
          req,
          'مفتاح Gemini API (GEMINI_API_KEY) غير مضبوط حالياً في Settings > Secrets. يمكنك تصفح دليل التطبيق والمقارنة في التبويبات أعلاه.',
          'Gemini API key (GEMINI_API_KEY) is not configured in Settings > Secrets. You can browse the app guide and comparisons in the tabs above.'
        ),
      });
      return;
    }

    const { message, history, sessionId } = req.body as {
      message?: string;
      history?: Array<{ role?: string; text?: string }>;
      sessionId?: string;
    };
    const cleanMsg = typeof message === 'string' ? message.trim().slice(0, 2000) : '';
    if (!cleanMsg) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة سؤالك أولاً.', 'Please enter your question first.') });
      return;
    }

    const existingSession =
      typeof sessionId === 'string' && sessionId.trim()
        ? db.grapAiSessions.find((s) => s.id === sessionId.trim() && s.userId === me.id)
        : undefined;

    const safeHistory = existingSession
      ? existingSession.messages.slice(-10).map((m) => ({ role: m.role, text: m.text }))
      : Array.isArray(history)
        ? history
            .filter(
              (h) =>
                h &&
                (h.role === 'user' || h.role === 'model') &&
                typeof h.text === 'string' &&
                h.text.trim().length > 0
            )
            .slice(-10)
        : [];

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const contents = [
        ...safeHistory.map((h) => ({
          role: h.role === 'model' ? 'model' : 'user',
          parts: [{ text: String(h.text).slice(0, 2000) }],
        })),
        {
          role: 'user',
          parts: [{ text: cleanMsg }],
        },
      ];

      const response = await generateContentWithRetryAndFallback(ai, {
        contents,
        timeoutMs: 10_000,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: buildGrapAiSystemPrompt(me, getReqLang(req)),
        },
      });

      const reply = (response.text || '').trim();
      if (!reply) {
        res.status(502).json({
          error: pickLang(
            req,
            'لم يتمكن Grap AI من توليد إجابة، حاول إعادة صياغة سؤالك.',
            'Grap AI could not generate a response. Try rephrasing your question.'
          ),
        });
        return;
      }

      const now = Date.now();
      const userTurn: StoredGrapAiMessage = {
        id: `gai_u_${now}_${crypto.randomBytes(3).toString('hex')}`,
        role: 'user',
        text: cleanMsg,
        createdAt: now,
      };
      const modelTurn: StoredGrapAiMessage = {
        id: `gai_m_${now + 1}_${crypto.randomBytes(3).toString('hex')}`,
        role: 'model',
        text: reply,
        createdAt: now + 1,
      };

      let savedSession: StoredGrapAiSession;
      if (existingSession) {
        existingSession.messages = [...existingSession.messages, userTurn, modelTurn].slice(-80);
        existingSession.updatedAt = now + 1;
        savedSession = existingSession;
      } else {
        savedSession = {
          id: `gai_sess_${now}_${crypto.randomBytes(3).toString('hex')}`,
          userId: me.id,
          title: cleanMsg.slice(0, 70),
          messages: [userTurn, modelTurn],
          createdAt: now,
          updatedAt: now + 1,
        };
        db.grapAiSessions.unshift(savedSession);
        // Keep at most 40 recent sessions per user
        const userSessionIds = db.grapAiSessions
          .filter((s) => s.userId === me.id)
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(40)
          .map((s) => s.id);
        if (userSessionIds.length > 0) {
          const dropSet = new Set(userSessionIds);
          db.grapAiSessions = db.grapAiSessions.filter((s) => !dropSet.has(s.id));
        }
      }
      persist();

      res.json({ reply, session: savedSession });
    } catch (err: any) {
      const msg = String(err?.message || '');
      const status = Number(err?.status || err?.code || 0);
      if (status === 400 || status === 403 || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: pickLang(
            req,
            'مفتاح Gemini API غير صالح أو مرفوض؛ يرجى التحقق منه في Settings > Secrets.',
            'Gemini API key is invalid or rejected; please check it in Settings > Secrets.'
          ),
        });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: pickLang(
            req,
            'تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. انتظر دقيقة ثم حاول مجدداً، أو اختر مفتاحاً مدفوعاً في Settings > Secrets لزيادة الحصة.',
            'AI rate limit reached temporarily. Wait a minute and try again, or configure a paid key in Settings > Secrets.'
          ),
        });
        return;
      }
      if (status === 503 || status === 504 || msg.includes('UNAVAILABLE') || msg.includes('GEMINI_REQUEST_TIMEOUT')) {
        res.status(503).json({
          error: pickLang(
            req,
            'تشهد خدمة الذكاء الاصطناعي ضغطاً مؤقتاً حالياً، يرجى المحاولة بعد لحظات.',
            'The AI service is temporarily busy. Please try again in a moment.'
          ),
        });
        return;
      }
      res.status(502).json({
        error: pickLang(
          req,
          'تعذر الاتصال بخدمة Grap AI حالياً، يرجى المحاولة مجدداً.',
          'Unable to reach Grap AI right now. Please try again.'
        ),
      });
    }
  });

  // ================== AI PRESENTATION GENERATOR ROUTE (إنشاء عروض تقديمية بالـ AI) ==================

  app.post('/api/studio/ai-presentation', requireAuth, async (req: AuthedRequest, res) => {
    const reqLang = getReqLang(req);
    const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error: pickLang(
          req,
          'مفتاح Gemini API (GEMINI_API_KEY) غير مضبوط حالياً في Settings > Secrets. يرجى إضافته لتفعيل إنشاء العروض بالذكاء الاصطناعي.',
          'Gemini API key (GEMINI_API_KEY) is not configured in Settings > Secrets. Add it to enable AI presentation generation.'
        ),
      });
      return;
    }

    const { topic, slideCount, style, audience } = req.body as {
      topic?: string;
      slideCount?: number;
      style?: 'modern' | 'academic' | 'vibrant' | 'emerald';
      audience?: string;
    };

    const cleanTopic = typeof topic === 'string' ? topic.trim().slice(0, 400) : '';
    if (cleanTopic.length < 2) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة موضوع العرض التقديمي أولاً.', 'Please enter a presentation topic first.') });
      return;
    }

    const count =
      typeof slideCount === 'number' && Number.isFinite(slideCount)
        ? Math.max(3, Math.min(20, Math.round(slideCount)))
        : 5;
    const styleKey =
      style === 'academic' || style === 'vibrant' || style === 'emerald' ? style : 'modern';
    const cleanAudience = typeof audience === 'string' ? audience.trim().slice(0, 200) : '';

    const paletteMap = {
      modern: {
        coverBg1: '#0f172a',
        coverBg2: '#1e293b',
        bodyBg1: '#f8fafc',
        bodyBg2: '#e2e8f0',
        bodyText: '#0f172a',
        accent: '#10b981',
        cardBg: '#0f172a',
        cardText: '#ffffff',
        altCardBg: '#fde68a',
        altCardText: '#0f172a',
      },
      academic: {
        coverBg1: '#1e3a8a',
        coverBg2: '#0f172a',
        bodyBg1: '#ffffff',
        bodyBg2: '#f1f5f9',
        bodyText: '#0f172a',
        accent: '#2563eb',
        cardBg: '#eff6ff',
        cardText: '#1e3a8a',
        altCardBg: '#dbeafe',
        altCardText: '#0f172a',
      },
      vibrant: {
        coverBg1: '#be123c',
        coverBg2: '#f59e0b',
        bodyBg1: '#18181b',
        bodyBg2: '#27272a',
        bodyText: '#ffffff',
        accent: '#fbbf24',
        cardBg: '#27272a',
        cardText: '#ffffff',
        altCardBg: '#f59e0b',
        altCardText: '#0f172a',
      },
      emerald: {
        coverBg1: '#064e3b',
        coverBg2: '#0f766e',
        bodyBg1: '#ecfdf5',
        bodyBg2: '#d1fae5',
        bodyText: '#064e3b',
        accent: '#059669',
        cardBg: '#065f46',
        cardText: '#ffffff',
        altCardBg: '#ffffff',
        altCardText: '#064e3b',
      },
    } as const;
    const palette = paletteMap[styleKey];

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt =
        reqLang === 'en'
          ? `Design a professional presentation with exactly ${count} slides in clear English (or matching the topic language if Arabic is explicitly requested) about:
"${cleanTopic}"
${cleanAudience ? `Target audience / context: ${cleanAudience}` : ''}

Rules:
- Generate exactly ${count} slides in the slides array.
- First slide must have layout "cover" (compelling title and subtitle).
- Middle slides alternate between "cards" (2-3 balanced cards), "bullets" (concise bullet points), and "highlight" (key insight or quote).
- Last slide must have layout "closing" (summary and thank you).
- Keep slide text focused and scannable (heading 4-8 words, each bullet 5-14 words; max 2-3 bullets per slide).`
          : `صمم عرضاً تقديمياً احترافياً من ${count} شريحة بالضبط باللغة العربية الواضحة (أو بلغة الموضوع إذا كُتب بالإنجليزية) حول الموضوع التالي:
"${cleanTopic}"
${cleanAudience ? `الجمهور المستهدف / السياق: ${cleanAudience}` : ''}

القواعد:
- أنشئ ${count} شريحة كاملة داخل مصفوفة slides.
- الشريحة الأولى من نوع "cover" (غلاف جذاب بعنوان رئيسي وعنوان فرعي).
- الشرائح الوسطى متنوعة بين "cards" (نقطتان أو 3 بطاقات متوازنة) و"bullets" (نقاط مختصرة واضحة) و"highlight" (حقيقة بارزة أو اقتباس مهم).
- الشريحة الأخيرة من نوع "closing" (ملخص ختامي وشكر).
- اجعل النصوص مركزة ومقروءة على الشرائح (العنوان 4-8 كلمات، وكل نقطة 5-14 كلمة؛ نقطتان أو ثلاث كحد أقصى لكل شريحة).`;

      const response = await generateContentWithRetryAndFallback(ai, {
        contents: prompt,
        timeoutMs: count > 10 ? 14_000 : 10_000,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            reqLang === 'en'
              ? 'You are an expert presentation designer. Output valid JSON matching the requested schema only, with no extra text.'
              : 'أنت مصمم عروض تقديمية خبير. أخرج JSON مطابقاً للمخطط المطلوب فقط بدون أي نص إضافي.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              deckTitle: { type: Type.STRING },
              slides: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    slideName: { type: Type.STRING },
                    layout: { type: Type.STRING },
                    heading: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    badge: { type: Type.STRING },
                    points: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: ['slideName', 'layout', 'heading', 'points'],
                },
              },
            },
            required: ['deckTitle', 'slides'],
          },
        },
      });

      const rawText = (response.text || '').trim();
      let parsed: {
        deckTitle?: string;
        slides?: Array<{
          slideName?: string;
          layout?: string;
          heading?: string;
          subtitle?: string;
          badge?: string;
          points?: string[];
        }>;
      };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: pickLang(
            req,
            'تعذر قراءة استجابة الذكاء الاصطناعي، يرجى المحاولة مرة أخرى.',
            'Could not parse AI response. Please try again.'
          ),
        });
        return;
      }

      const rawSlides = Array.isArray(parsed.slides) ? parsed.slides.slice(0, 20) : [];
      if (rawSlides.length === 0) {
        res.status(502).json({
          error: pickLang(
            req,
            'لم يتمكن الذكاء الاصطناعي من توليد شرائح صالحة، حاول صياغة الموضوع بوضوح أكبر.',
            'AI could not generate valid slides. Try describing the topic more clearly.'
          ),
        });
        return;
      }

      const now = Date.now();
      const slideTextAlign: 'left' | 'right' = reqLang === 'en' ? 'left' : 'right';
      const slides = rawSlides.map((raw, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === rawSlides.length - 1 && rawSlides.length > 1;
        const layout = isFirst
          ? 'cover'
          : isLast
            ? 'closing'
            : raw.layout === 'cards' || raw.layout === 'highlight' || raw.layout === 'bullets'
              ? raw.layout
              : idx % 2 === 1
                ? 'cards'
                : 'bullets';

        const heading = String(raw.heading || (reqLang === 'en' ? `Slide ${idx + 1}` : `الشريحة ${idx + 1}`)).trim().slice(0, 120);
        const subtitle = String(raw.subtitle || '').trim().slice(0, 180);
        const badge = String(raw.badge || '').trim().slice(0, 60);
        const points = (Array.isArray(raw.points) ? raw.points : [])
          .map((p) => String(p || '').trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 3);
        const slideName = String(raw.slideName || `${idx + 1}. ${heading.slice(0, 24)}`).trim();

        const elements: Array<Record<string, unknown>> = [];
        const uid = (tag: string) => `el_${now}_${idx}_${tag}`;

        if (layout === 'cover') {
          elements.push(
            {
              id: uid('orb'),
              type: 'shape',
              shapeKind: 'circle',
              x: -10,
              y: -15,
              w: 40,
              h: 70,
              color: palette.accent,
              opacity: 0.16,
              borderRadius: 999,
            },
            {
              id: uid('bar'),
              type: 'shape',
              shapeKind: 'rect',
              x: 78,
              y: 22,
              w: 14,
              h: 2.5,
              color: palette.accent,
              opacity: 1,
              borderRadius: 8,
            },
            {
              id: uid('title'),
              type: 'text',
              x: 8,
              y: 28,
              w: 84,
              h: 28,
              text: heading,
              fontSize: 70,
              fontWeight: '700',
              color: '#ffffff',
              textAlign: slideTextAlign,
              opacity: 1,
            },
            {
              id: uid('sub'),
              type: 'text',
              x: 12,
              y: 59,
              w: 80,
              h: 16,
              text: subtitle || points[0] || parsed.deckTitle || cleanTopic,
              fontSize: 34,
              fontWeight: '400',
              color: '#cbd5e1',
              textAlign: slideTextAlign,
              opacity: 0.95,
            }
          );
          if (badge) {
            elements.push({
              id: uid('badge'),
              type: 'text',
              x: 62,
              y: 79,
              w: 30,
              h: 9,
              text: badge,
              fontSize: 26,
              fontWeight: '700',
              color: '#0f172a',
              bgColor: '#fbbf24',
              borderRadius: 16,
              textAlign: 'center',
              opacity: 1,
            });
          }
          return {
            id: `sl_${now}_${idx}`,
            name: slideName,
            bgType: 'gradient',
            bgColor1: palette.coverBg1,
            bgColor2: palette.coverBg2,
            motion: 'zoom',
            transition: 'zoom',
            transitionDurationMs: 650,
            durationSec: 3,
            elements,
          };
        }

        if (layout === 'closing') {
          elements.push(
            {
              id: uid('card'),
              type: 'shape',
              shapeKind: 'rect',
              x: 10,
              y: 16,
              w: 80,
              h: 68,
              color: '#ffffff',
              opacity: 0.1,
              borderRadius: 36,
            },
            {
              id: uid('title'),
              type: 'text',
              x: 14,
              y: 26,
              w: 72,
              h: 24,
              text: heading,
              fontSize: 66,
              fontWeight: '700',
              color: '#ffffff',
              textAlign: 'center',
              opacity: 1,
            },
            {
              id: uid('sub'),
              type: 'text',
              x: 16,
              y: 54,
              w: 68,
              h: 20,
              text: subtitle || points[0] || (reqLang === 'en' ? 'Thank you for your attention' : 'شكراً لحسن متابعتكم'),
              fontSize: 34,
              fontWeight: '400',
              color: '#e2e8f0',
              textAlign: 'center',
              opacity: 0.95,
            }
          );
          return {
            id: `sl_${now}_${idx}`,
            name: slideName,
            bgType: 'gradient',
            bgColor1: palette.coverBg2,
            bgColor2: palette.accent,
            motion: 'pulse',
            transition: 'fade',
            transitionDurationMs: 750,
            durationSec: 3,
            elements,
          };
        }

        if (layout === 'highlight') {
          elements.push(
            {
              id: uid('hdr'),
              type: 'text',
              x: 8,
              y: 12,
              w: 84,
              h: 14,
              text: heading,
              fontSize: 52,
              fontWeight: '700',
              color: palette.bodyText,
              textAlign: slideTextAlign,
              opacity: 1,
            },
            {
              id: uid('box'),
              type: 'text',
              x: 8,
              y: 32,
              w: 84,
              h: 46,
              text: points.join('\n• ') ? `• ${points.join('\n• ')}` : subtitle || heading,
              fontSize: 38,
              fontWeight: '700',
              color: palette.cardText,
              bgColor: palette.cardBg,
              borderRadius: 28,
              textAlign: slideTextAlign,
              opacity: 1,
            }
          );
          return {
            id: `sl_${now}_${idx}`,
            name: slideName,
            bgType: 'solid',
            bgColor1: palette.bodyBg1,
            bgColor2: palette.bodyBg2,
            motion: 'slide',
            transition: 'flip',
            transitionDurationMs: 700,
            durationSec: 3,
            elements,
          };
        }

        if (layout === 'cards') {
          elements.push({
            id: uid('hdr'),
            type: 'text',
            x: 8,
            y: 10,
            w: 84,
            h: 15,
            text: heading,
            fontSize: 54,
            fontWeight: '700',
            color: palette.bodyText,
            textAlign: slideTextAlign,
            opacity: 1,
          });
          const cards = points.length > 0 ? points.slice(0, 2) : [subtitle || heading];
          if (cards.length === 1) {
            elements.push({
              id: uid('c1'),
              type: 'text',
              x: 8,
              y: 32,
              w: 84,
              h: 50,
              text: cards[0],
              fontSize: 36,
              fontWeight: '700',
              color: palette.cardText,
              bgColor: palette.cardBg,
              borderRadius: 24,
              textAlign: slideTextAlign,
              opacity: 1,
            });
          } else {
            elements.push(
              {
                id: uid('c1'),
                type: 'text',
                x: 52,
                y: 31,
                w: 40,
                h: 52,
                text: `01. ${cards[0]}`,
                fontSize: 32,
                fontWeight: '700',
                color: palette.cardText,
                bgColor: palette.cardBg,
                borderRadius: 24,
                textAlign: slideTextAlign,
                opacity: 1,
              },
              {
                id: uid('c2'),
                type: 'text',
                x: 8,
                y: 31,
                w: 40,
                h: 52,
                text: `02. ${cards[1]}`,
                fontSize: 32,
                fontWeight: '700',
                color: palette.altCardText,
                bgColor: palette.altCardBg,
                borderRadius: 24,
                textAlign: slideTextAlign,
                opacity: 1,
              }
            );
          }
          return {
            id: `sl_${now}_${idx}`,
            name: slideName,
            bgType: 'solid',
            bgColor1: palette.bodyBg1,
            bgColor2: palette.bodyBg2,
            motion: 'slide',
            transition: 'push-right',
            transitionDurationMs: 650,
            durationSec: 3,
            elements,
          };
        }

        // Default 'bullets' layout
        elements.push(
          {
            id: uid('bar'),
            type: 'shape',
            shapeKind: 'rect',
            x: reqLang === 'en' ? 8 : 84,
            y: 12,
            w: 8,
            h: 2,
            color: palette.accent,
            opacity: 1,
            borderRadius: 6,
          },
          {
            id: uid('hdr'),
            type: 'text',
            x: 8,
            y: 16,
            w: 84,
            h: 15,
            text: heading,
            fontSize: 54,
            fontWeight: '700',
            color: palette.bodyText,
            textAlign: slideTextAlign,
            opacity: 1,
          }
        );

        const list = points.length > 0 ? points : [subtitle || (reqLang === 'en' ? 'Key takeaway for this section' : 'نقطة رئيسية في هذا المحور')];
        list.forEach((pt, pIdx) => {
          elements.push({
            id: uid(`pt_${pIdx}`),
            type: 'text',
            x: 8,
            y: 35 + pIdx * 19,
            w: 84,
            h: 15,
            text: `• ${pt}`,
            fontSize: 32,
            fontWeight: '700',
            color: pIdx === 0 ? palette.cardText : palette.bodyText,
            bgColor: pIdx === 0 ? palette.cardBg : undefined,
            borderRadius: 16,
            textAlign: slideTextAlign,
            opacity: 1,
          });
        });

        return {
          id: `sl_${now}_${idx}`,
          name: slideName,
          bgType: 'gradient',
          bgColor1: palette.bodyBg1,
          bgColor2: palette.bodyBg2,
          motion: 'none',
          transition: idx % 2 === 0 ? 'wipe' : 'split',
          transitionDurationMs: 650,
          durationSec: 3,
          elements,
        };
      });

      res.json({
        deckTitle: (parsed.deckTitle || cleanTopic).trim(),
        slides,
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      const status = Number(err?.status || err?.code || 0);
      if (status === 400 || status === 403 || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: pickLang(
            req,
            'مفتاح Gemini API غير صالح أو مرفوض؛ يرجى التحقق منه في Settings > Secrets.',
            'Gemini API key is invalid or rejected; please check it in Settings > Secrets.'
          ),
        });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: pickLang(
            req,
            'تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. انتظر دقيقة ثم حاول مجدداً، أو اختر مفتاحاً مدفوعاً في Settings > Secrets لزيادة الحصة.',
            'AI rate limit reached temporarily. Wait a minute and try again, or configure a paid key in Settings > Secrets.'
          ),
        });
        return;
      }
      if (status === 503 || status === 504 || msg.includes('UNAVAILABLE') || msg.includes('GEMINI_REQUEST_TIMEOUT')) {
        res.status(503).json({
          error: pickLang(
            req,
            'تشهد خدمة الذكاء الاصطناعي ضغطاً مؤقتاً حالياً، يرجى المحاولة بعد لحظات.',
            'The AI service is temporarily busy. Please try again in a moment.'
          ),
        });
        return;
      }
      res.status(502).json({
        error: pickLang(
          req,
          'تعذر توليد العرض التقديمي حالياً، يرجى المحاولة مجدداً.',
          'Unable to generate the presentation right now. Please try again.'
        ),
      });
    }
  });

  // ================== OMAN NEWS ROUTES (أخبار سلطنة عُمان الشاملة) ==================

  const OMAN_NEWS_VALID_CATEGORIES = new Set<StoredOmanNewsCategory>([
    'holidays',
    'economy',
    'social',
    'cultural',
    'political',
    'sports',
  ]);

  const omanNewsCache = new Map<
    string,
    {
      expiresAt: number;
      payload: {
        category: string;
        briefing: string;
        items: Array<{
          id: string;
          title: string;
          summary: string;
          category: StoredOmanNewsCategory;
          dateLabel: string;
          publishedAt?: number;
          fetchedAt?: number;
          publishedDateText?: string;
          sourceName: string;
          sourceUrl?: string;
        }>;
        sources: Array<{ title: string; url: string }>;
        fetchedAt: number;
      };
    }
  >();

  function formatArabicFullDateTime(ts: number): string {
    try {
      return new Intl.DateTimeFormat('ar-OM', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return new Date(ts).toISOString();
    }
  }

  function decodeXmlEntities(input: string): string {
    return input
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = Number(dec);
        return Number.isFinite(code) ? String.fromCharCode(code) : '';
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCharCode(code) : '';
      })
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function classifyOmanNewsText(
    text: string,
    fallback: 'all' | StoredOmanNewsCategory
  ): StoredOmanNewsCategory {
    if (fallback !== 'all') return fallback;
    const t = text;
    if (
      /إجاز|عطلة|عطل رسم|عطلات|إجازات|إجازة|أجازة/.test(t) ||
      (/(موعد|غرة|أيام|مناسبة).*(عيد الفطر|عيد الأضحى|رأس السنة الهجرية|المولد النبوي|الإسراء والمعراج|اليوم الوطني)/.test(
        t
      ) &&
        /(إجاز|عطل|دوام|قطاع خاص|قطاع عام|تُعلن|تعلن|تحديد)/.test(t))
    ) {
      return 'holidays';
    }
    if (/منتخب|كأس|دوري|مباراة|رياض|فوز|بطولة|عمانتل|نادي|أولمبي|الجمنزياد|تنس|سباق/.test(t)) {
      return 'sports';
    }
    if (/اقتصاد|فيتش|تصنيف|استثمار|نفط|غاز|بورصة|سوق مسقط|بنك|تمويل|رؤية عُمان|رؤية عمان|مالية|تجارة|شركة|صناعة|طيران|ميناء|لوجست/.test(t)) {
      return 'economy';
    }
    if (/مرسوم|سلطان|خارجية|مجلس الوزراء|الشورى|الدولة|مشاورات|سياس|سفير|اتفاق|وزير|بيان مشترك/.test(t)) {
      return 'political';
    }
    if (/ثقاف|تراث|يونسكو|كتاب|معرض|مهرجان|فن|مسرح|متحف|أدب|مخطوط|الرزحة|فنون/.test(t)) {
      return 'cultural';
    }
    return 'social';
  }

  function formatOmanDateLabel(pubDateRaw: string): { ts: number; label: string; fullText: string } {
    const parsed = Date.parse(pubDateRaw);
    const ts = Number.isFinite(parsed) ? parsed : Date.now();
    const fullText = formatArabicFullDateTime(ts);
    if (!Number.isFinite(parsed)) {
      return { ts, label: 'اليوم · حديث', fullText };
    }
    const now = new Date();
    const d = new Date(ts);
    const sameDay =
      d.getUTCFullYear() === now.getUTCFullYear() &&
      d.getUTCMonth() === now.getUTCMonth() &&
      d.getUTCDate() === now.getUTCDate();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const isYesterday =
      d.getUTCFullYear() === yesterday.getUTCFullYear() &&
      d.getUTCMonth() === yesterday.getUTCMonth() &&
      d.getUTCDate() === yesterday.getUTCDate();
    const timeStr = d.toLocaleTimeString('ar-OM', { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return { ts, label: `اليوم · ${timeStr}`, fullText };
    if (isYesterday) return { ts, label: `أمس · ${timeStr}`, fullText };
    return {
      ts,
      label: d.toLocaleDateString('ar-OM', { day: 'numeric', month: 'short', year: 'numeric' }),
      fullText,
    };
  }

  type ParsedRssItem = {
    id: string;
    title: string;
    summary: string;
    category: StoredOmanNewsCategory;
    dateLabel: string;
    publishedDateText: string;
    sourceName: string;
    sourceUrl: string;
    ts: number;
  };

  function resolveRssArticleUrl(rawLink: string): string {
    if (!(rawLink.startsWith('https://') || rawLink.startsWith('http://'))) return '';
    try {
      const parsed = new URL(rawLink);
      if (parsed.hostname.includes('bing.com') && parsed.pathname.includes('apiclick')) {
        const inner = parsed.searchParams.get('url');
        if (inner && (inner.startsWith('https://') || inner.startsWith('http://'))) {
          return inner;
        }
      }
    } catch {
      // keep rawLink
    }
    return rawLink;
  }

  function parseRssXmlItems(
    xml: string,
    opts: {
      defaultSourceName: string;
      safeCat: 'all' | StoredOmanNewsCategory;
      requireOmanMatch?: boolean;
      matchCategoryFilter?: boolean;
    }
  ): ParsedRssItem[] {
    const itemMatches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
    const seenTitles = new Set<string>();
    const results: ParsedRssItem[] = [];

    for (let i = 0; i < itemMatches.length; i++) {
      const block = itemMatches[i][1];
      const rawTitle = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '');
      const rawLink = decodeXmlEntities(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '');
      const rawDesc = decodeXmlEntities(
        block.match(/<description>([\s\S]*?)<\/description>/)?.[1] || ''
      );
      const rawPubDate = decodeXmlEntities(
        block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || ''
      );
      const rawSource = decodeXmlEntities(
        block.match(/<(?:source|News:Source)[^>]*>([\s\S]*?)<\/(?:source|News:Source)>/)?.[1] || ''
      );

      const resolvedUrl = resolveRssArticleUrl(rawLink);
      if (!rawTitle || !resolvedUrl) continue;

      const sourceName = rawSource || opts.defaultSourceName;
      let cleanTitle = rawTitle;
      if (rawSource && cleanTitle.endsWith(` - ${rawSource}`)) {
        cleanTitle = cleanTitle.slice(0, -(` - ${rawSource}`.length)).trim();
      } else if (rawSource && cleanTitle.startsWith(`${rawSource} - `)) {
        cleanTitle = cleanTitle.slice(`${rawSource} - `.length).trim();
      } else {
        const dashIdx = cleanTitle.lastIndexOf(' - ');
        if (dashIdx > 20) {
          cleanTitle = cleanTitle.slice(0, dashIdx).trim();
        }
      }

      const combinedText = `${cleanTitle} ${rawDesc}`;
      if (
        opts.requireOmanMatch &&
        !/عمان|عُمان|مسقط|صلالة|ظفار|نزوى|صحار|السلطنة|السلطان|هيثم|نيوز عمان|news\.omm|العُمانية|العمانية/.test(
          combinedText
        )
      ) {
        continue;
      }

      const detectedCategory = classifyOmanNewsText(combinedText, 'all');
      if (opts.matchCategoryFilter && opts.safeCat !== 'all' && detectedCategory !== opts.safeCat) {
        continue;
      }

      const normKey = cleanTitle.slice(0, 48).toLowerCase();
      if (seenTitles.has(normKey)) continue;
      seenTitles.add(normKey);

      const { ts, label, fullText } = formatOmanDateLabel(rawPubDate);
      const cleanSummary =
        rawDesc && rawDesc.length > 22 && rawDesc !== cleanTitle
          ? rawDesc.slice(0, 320)
          : `نشر عبر ${sourceName} (${fullText}) ضمن تغطية أخبار سلطنة عُمان.`;

      results.push({
        id: `om_rss_${Date.now()}_${i}`,
        title: cleanTitle.slice(0, 180),
        summary: cleanSummary,
        category: opts.safeCat === 'all' ? detectedCategory : opts.matchCategoryFilter ? detectedCategory : opts.safeCat,
        dateLabel: label,
        publishedDateText: fullText,
        sourceName: sourceName.slice(0, 80),
        sourceUrl: resolvedUrl,
        ts,
      });
    }

    return results;
  }

  async function fetchSingleRssFeed(
    url: string,
    opts: {
      defaultSourceName: string;
      safeCat: 'all' | StoredOmanNewsCategory;
      requireOmanMatch?: boolean;
      matchCategoryFilter?: boolean;
    }
  ): Promise<ParsedRssItem[]> {
    const resp = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: AbortSignal.timeout(8500),
    });
    if (!resp.ok) {
      throw new Error(`RSS HTTP ${resp.status}`);
    }
    const xml = await resp.text();
    return parseRssXmlItems(xml, opts);
  }

  async function fetchOmanGoogleNewsRss(
    rssQuery: string,
    safeCat: 'all' | StoredOmanNewsCategory
  ): Promise<ParsedRssItem[]> {
    const googleUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      rssQuery
    )}&hl=ar&gl=OM&ceid=OM:ar`;
    const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(
      rssQuery
    )}&format=rss`;
    const alroyaUrl = 'https://alroya.om/rss';

    const tasks = [
      fetchSingleRssFeed(bingUrl, {
        defaultSourceName: 'رصد أخبار عُمان',
        safeCat,
      }),
      fetchSingleRssFeed(googleUrl, {
        defaultSourceName: 'مصدر إخباري عُماني',
        safeCat,
      }),
      fetchSingleRssFeed(alroyaUrl, {
        defaultSourceName: 'جريدة الرؤية العُمانية',
        safeCat,
        requireOmanMatch: true,
        matchCategoryFilter: safeCat !== 'all',
      }),
    ];

    const settled = await Promise.allSettled(tasks);
    const merged: ParsedRssItem[] = [];
    const seen = new Set<string>();

    for (const r of settled) {
      if (r.status !== 'fulfilled') continue;
      for (const item of r.value) {
        const key = item.title.slice(0, 48).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }
    }

    merged.sort((a, b) => b.ts - a.ts);
    return merged.slice(0, 12);
  }

  app.post('/api/oman-news/live', requireAuth, async (req: AuthedRequest, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
    const { category, query, forceRefresh } = req.body as {
      category?: string;
      query?: string;
      forceRefresh?: boolean;
    };

    const safeCat: 'all' | StoredOmanNewsCategory =
      category && OMAN_NEWS_VALID_CATEGORIES.has(category as StoredOmanNewsCategory)
        ? (category as StoredOmanNewsCategory)
        : 'all';
    const cleanQuery = typeof query === 'string' ? query.trim().slice(0, 160) : '';
    const cacheKey = `${safeCat}::${cleanQuery}`;

    if (!forceRefresh) {
      const cached = omanNewsCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.payload);
        return;
      }
    }

    const rssQueryByCategory: Record<'all' | StoredOmanNewsCategory, string> = {
      all: 'سلطنة عمان',
      holidays: 'إجازة رسمية سلطنة عمان',
      economy: 'اقتصاد سلطنة عمان',
      social: 'سلطنة عمان المجتمع والتعليم والطقس',
      cultural: 'ثقافة وتراث سلطنة عمان',
      political: 'سلطنة عمان مرسوم سلطاني',
      sports: 'رياضة منتخب سلطنة عمان',
    };

    const categoryLabelAr: Record<'all' | StoredOmanNewsCategory, string> = {
      all: 'كل الأخبار العُمانية',
      holidays: 'الإجازات والعطلات الرسمية في سلطنة عُمان',
      economy: 'الأخبار الاقتصادية والمالية في سلطنة عُمان',
      social: 'الأخبار الاجتماعية والخدمية والطقس في سلطنة عُمان',
      cultural: 'الأخبار الثقافية والتراثية في سلطنة عُمان',
      political: 'الأخبار السياسية والمراسيم السلطانية في سلطنة عُمان',
      sports: 'الأخبار الرياضية والمنتخب العُماني',
    };

    const targetRssQuery = cleanQuery
      ? /عمان|عُمان|مسقط|صلالة/.test(cleanQuery)
        ? cleanQuery
        : `سلطنة عمان ${cleanQuery}`
      : rssQueryByCategory[safeCat];

    let rssItems: ParsedRssItem[] = [];

    try {
      rssItems = await fetchOmanGoogleNewsRss(targetRssQuery, safeCat);
      if (rssItems.length === 0 && cleanQuery && targetRssQuery !== cleanQuery) {
        rssItems = await fetchOmanGoogleNewsRss(cleanQuery, safeCat);
      }
    } catch {
      rssItems = [];
    }

    if (rssItems.length > 0) {
      const fetchNow = Date.now();
      let briefing = cleanQuery
        ? `أحدث النتائج الإخبارية المباشرة في سلطنة عُمان حول «${cleanQuery}» عبر المصادر الصحفية والرسمية.`
        : `تغطية إخبارية حية لـ ${categoryLabelAr[safeCat]} — أبرز العناوين: ${rssItems
            .slice(0, 2)
            .map((x) => x.title)
            .join(' • ')}.`;

      const enrichedItems = rssItems.map(({ ts, ...rest }) => ({
        ...rest,
        publishedAt: ts,
        fetchedAt: fetchNow,
      }));

      // Optional non-blocking Gemini summarization of the fetched live headlines
      if (apiKey) {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const headlinesList = enrichedItems
          .slice(0, 8)
          .map((it, idx) => `${idx + 1}. ${it.title} [${it.sourceName} - ${it.dateLabel}]`)
          .join('\n');
        const aiPrompt = `أنت محرر أخبار عُماني. بناءً على هذه العناوين الحقيقية فقط (لا تخترع أي خبر خارجها):
${headlinesList}

أعد JSON بهذه البنية:
{
  "briefing": "موجز تحريري أنيق من سطرين بالعربية يلخص أبرز ما ورد في هذه العناوين عن سلطنة عُمان",
  "summaries": ["شرح مختصر من جملة واحدة واضحة لكل عنوان بنفس الترتيب من 1 إلى ${Math.min(
    8,
    enrichedItems.length
  )}"]
}`;
        for (const modelName of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
          try {
            const aiResp = await ai.models.generateContent({
              model: modelName,
              contents: aiPrompt,
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    briefing: { type: Type.STRING },
                    summaries: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                },
              },
            });
            const parsed = JSON.parse((aiResp.text || '{}').trim()) as {
              briefing?: string;
              summaries?: string[];
            };
            if (typeof parsed.briefing === 'string' && parsed.briefing.trim().length > 12) {
              briefing = parsed.briefing.trim().slice(0, 420);
            }
            if (Array.isArray(parsed.summaries)) {
              for (let i = 0; i < Math.min(enrichedItems.length, parsed.summaries.length); i++) {
                const s = String(parsed.summaries[i] || '').trim();
                if (s.length > 10) {
                  enrichedItems[i].summary = s.slice(0, 400);
                }
              }
            }
            break;
          } catch (err: any) {
            const st = Number(err?.status || err?.code || 0);
            const msg = String(err?.message || '');
            if (st === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
              continue; // try next model or keep RSS summaries cleanly without failing
            }
            break;
          }
        }
      }

      const sourceMap = new Map<string, { title: string; url: string }>();
      for (const it of enrichedItems) {
        if (it.sourceUrl && !sourceMap.has(it.sourceUrl)) {
          sourceMap.set(it.sourceUrl, {
            title: `${it.sourceName}: ${it.title.slice(0, 60)}`,
            url: it.sourceUrl,
          });
        }
      }

      const payload = {
        category: safeCat,
        briefing,
        items: enrichedItems,
        sources: Array.from(sourceMap.values()).slice(0, 8),
        fetchedAt: Date.now(),
      };

      omanNewsCache.set(cacheKey, {
        expiresAt: Date.now() + (cleanQuery ? 3 : 10) * 60 * 1000,
        payload,
      });
      res.json(payload);
      return;
    }

    // Backup: Gemini Search Grounding when RSS returned 0 items
    if (!apiKey) {
      res.status(502).json({
        error: pickLang(
          req,
          'لم يتم العثور على أخبار مطابقة حالياً، جرّب كلمة بحث أخرى أو اختر تصنيفاً آخر.',
          'No matching news found right now. Try a different search term or category.'
        ),
      });
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const searchTopic = cleanQuery
      ? `أخبار سلطنة عُمان حول: "${cleanQuery}" (ضمن تصنيف: ${categoryLabelAr[safeCat]})`
      : categoryLabelAr[safeCat];

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const prompt = `تاريخ اليوم: ${todayIso}.
ابحث في الأخبار الحقيقية والموثوقة عن: ${searchTopic}.
أعد النتيجة كـ JSON فقط بدون أي شرح قبله أو بعده بالبنية التالية:
{
  "briefing": "ملخص موجز من سطرين لأبرز المستجدات الحالية في سلطنة عُمان في هذا الجانب",
  "items": [
    {
      "title": "عنوان الخبر الدقيق بالعربية",
      "summary": "تفاصيل الخبر بشكل دقيق ومختصر (2-3 جمل)",
      "category": "واحد فقط من: holidays | economy | social | cultural | political | sports",
      "dateLabel": "التاريخ أو التوقيت التقريبي للخبر مثل: حديث / 2026 / ...",
      "sourceName": "اسم المصدر مثل: وكالة الأنباء العُمانية أو جريدة عُمان أو الرؤية أو وزارة العمل"
    }
  ]
}
قدّم 6 إلى 8 أخبار متنوعة ومحدّثة ودقيقة عن سلطنة عُمان فقط.`;

    let lastErr: any = null;
    for (const modelName of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: { tools: [{ googleSearch: {} }] },
        });

        const rawText = (response.text || '').trim();
        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const seenUrls = new Set<string>();
        const sources: Array<{ title: string; url: string }> = [];
        for (const ch of chunks) {
          const uri = ch?.web?.uri;
          const title = ch?.web?.title;
          if (
            typeof uri === 'string' &&
            (uri.startsWith('https://') || uri.startsWith('http://')) &&
            !seenUrls.has(uri)
          ) {
            seenUrls.add(uri);
            sources.push({
              title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 100) : uri,
              url: uri,
            });
          }
        }

        let briefing = '';
        const aiFetchNow = Date.now();
        let parsedItems: Array<{
          id: string;
          title: string;
          summary: string;
          category: StoredOmanNewsCategory;
          dateLabel: string;
          publishedAt: number;
          fetchedAt: number;
          publishedDateText: string;
          sourceName: string;
        }> = [];

        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const obj = JSON.parse(jsonMatch[0]) as {
              briefing?: string;
              items?: Array<{
                title?: string;
                summary?: string;
                category?: string;
                dateLabel?: string;
                sourceName?: string;
              }>;
            };
            if (typeof obj.briefing === 'string') {
              briefing = obj.briefing.trim().slice(0, 500);
            }
            if (Array.isArray(obj.items)) {
              parsedItems = obj.items
                .filter((it) => it && typeof it.title === 'string' && it.title.trim())
                .slice(0, 10)
                .map((it, idx) => {
                  const catRaw = String(it.category || '').trim();
                  const itemCat: StoredOmanNewsCategory = OMAN_NEWS_VALID_CATEGORIES.has(
                    catRaw as StoredOmanNewsCategory
                  )
                    ? (catRaw as StoredOmanNewsCategory)
                    : safeCat === 'all'
                      ? 'social'
                      : safeCat;
                  const pubTs = aiFetchNow - idx * 60_000;
                  return {
                    id: `om_live_${aiFetchNow}_${idx}`,
                    title: String(it.title).trim().slice(0, 180),
                    summary: String(it.summary || '').trim().slice(0, 500),
                    category: itemCat,
                    dateLabel: String(it.dateLabel || formatOmanDateLabel(new Date(pubTs).toISOString()).label).trim().slice(0, 50),
                    publishedAt: pubTs,
                    fetchedAt: aiFetchNow,
                    publishedDateText: formatArabicFullDateTime(pubTs),
                    sourceName: String(it.sourceName || 'مصدر إخباري عُماني').trim().slice(0, 80),
                  };
                });
            }
          } catch {
            // Fall through to clean text extraction
          }
        }

        if (parsedItems.length === 0 && rawText.length > 0) {
          const cleanedLines = rawText
            .replace(/```json|```/g, '')
            .split(/\n+/)
            .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
            .filter((l) => l.length > 15);
          briefing = briefing || cleanedLines[0]?.slice(0, 320) || 'ملخص أخبار سلطنة عُمان';
          parsedItems = cleanedLines.slice(0, 6).map((line, idx) => ({
            id: `om_txt_${aiFetchNow}_${idx}`,
            title: line.slice(0, 110),
            summary: line,
            category: safeCat === 'all' ? 'social' : safeCat,
            dateLabel: todayIso,
            publishedAt: aiFetchNow,
            fetchedAt: aiFetchNow,
            publishedDateText: formatArabicFullDateTime(aiFetchNow),
            sourceName: sources[0]?.title || 'نتائج البحث الإخباري',
          }));
        }

        if (parsedItems.length === 0) {
          res.status(502).json({
            error: pickLang(
              req,
              'لم يتم العثور على أخبار مطابقة حالياً، حاول تحديث البحث أو تغيير التصنيف.',
              'No matching news found right now. Try refreshing or switching category.'
            ),
          });
          return;
        }

        const payload = {
          category: safeCat,
          briefing:
            briefing ||
            'آخر الأخبار والمستجدات الموثقة في سلطنة عُمان عبر البحث المباشر.',
          items: parsedItems,
          sources: sources.slice(0, 8),
          fetchedAt: aiFetchNow,
        };

        omanNewsCache.set(cacheKey, {
          expiresAt: Date.now() + (cleanQuery ? 3 : 10) * 60 * 1000,
          payload,
        });

        res.json(payload);
        return;
      } catch (err: any) {
        lastErr = err;
        const status = Number(err?.status || err?.code || 0);
        const msg = String(err?.message || '');
        if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
          continue;
        }
        break;
      }
    }

    const msg = String(lastErr?.message || '');
    const status = Number(lastErr?.status || lastErr?.code || 0);
    if (status === 400 || status === 403 || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
      res.status(403).json({
        error: pickLang(
          req,
          'مفتاح Gemini API غير صالح أو مرفوض؛ يرجى التحقق منه في Settings > Secrets.',
          'Gemini API key is invalid or rejected; please check it in Settings > Secrets.'
        ),
      });
      return;
    }
    if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
      res.status(429).json({
        error: pickLang(
          req,
          'تم تجاوز حد الطلبات المؤقت لجلب الأخبار، يرجى المحاولة بعد قليل.',
          'Temporary news fetch rate limit exceeded. Please try again shortly.'
        ),
      });
      return;
    }
    res.status(502).json({
      error: pickLang(
        req,
        'تعذر جلب أخبار سلطنة عُمان الحية حالياً، يرجى المحاولة مجدداً.',
        'Unable to fetch live Oman news right now. Please try again.'
      ),
    });
  });

  app.post('/api/oman-news/bulletins', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { title, summary, category, sourceName, sourceUrl } = req.body as {
      title?: string;
      summary?: string;
      category?: string;
      sourceName?: string;
      sourceUrl?: string;
    };

    const cleanTitle = (title || '').trim().slice(0, 160);
    const cleanSummary = (summary || '').trim().slice(0, 800);
    if (cleanTitle.length < 4 || cleanSummary.length < 6) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة عنوان وتفاصيل واضحة للخبر أو التعميم.', 'Please enter a clear title and summary for the bulletin.') });
      return;
    }

    const safeCat: StoredOmanNewsCategory =
      category && OMAN_NEWS_VALID_CATEGORIES.has(category as StoredOmanNewsCategory)
        ? (category as StoredOmanNewsCategory)
        : 'holidays';
    const cleanSource = (sourceName || '').trim().slice(0, 80) || 'نشرة inwhatgrap عُمان';
    const rawUrl = (sourceUrl || '').trim().slice(0, 300);
    const safeUrl =
      rawUrl && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://'))
        ? rawUrl
        : undefined;

    const nowTs = Date.now();
    const bulletin: StoredOmanBulletin = {
      id: `omb_${crypto.randomUUID().slice(0, 12)}`,
      authorId: me.id,
      title: cleanTitle,
      summary: cleanSummary,
      category: safeCat,
      sourceName: cleanSource,
      sourceUrl: safeUrl,
      publishedAt: nowTs,
      fetchedAt: nowTs,
      publishedDateText: formatArabicFullDateTime(nowTs),
      createdAt: nowTs,
    };
    db.omanNewsBulletins.unshift(bulletin);
    persist();
    broadcastAll({ type: 'oman-news:bulletin_created', bulletin });
    res.status(201).json({ bulletin });
  });

  app.delete('/api/oman-news/bulletins/:bulletinId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const target = db.omanNewsBulletins.find((b) => b.id === req.params.bulletinId);
    if (!target) {
      res.status(404).json({ error: pickLang(req, 'الخبر غير موجود.', 'News bulletin not found.') });
      return;
    }
    db.omanNewsBulletins = db.omanNewsBulletins.filter((b) => b.id !== target.id);
    persist();
    broadcastAll({ type: 'oman-news:bulletin_deleted', bulletinId: target.id });
    res.json({ ok: true });
  });

  // ================== AUTO-SYNC ENGINE FOR OMAN NEWS TAB (@news.omm) ==================

  const OMAN_AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000;
  let lastAiAutoSyncAt = 0;
  let lastManualSyncAt = 0;
  const omanAutoSyncState: {
    running: boolean;
    lastRunAt: number | null;
    lastSuccessAt: number | null;
    lastPublishedCount: number;
    lastHolidayPublishedCount: number;
    totalAutoPublished: number;
    lastError: string | null;
    intervalMinutes: number;
    channelRef: string;
  } = {
    running: false,
    lastRunAt: null,
    lastSuccessAt: null,
    lastPublishedCount: 0,
    lastHolidayPublishedCount: 0,
    totalAutoPublished: db.omanNewsBulletins.filter((b) => b.id.startsWith('omb_auto_')).length,
    lastError: null,
    intervalMinutes: 10,
    channelRef: '@news.omm',
  };

  function getOmanNewsAutoStatusPayload() {
    return {
      accountUserId: '',
      accountUsername: 'oman-news',
      accountFullName: 'قسم أخبار عُمان',
      ...omanAutoSyncState,
      totalAutoPublished: db.omanNewsBulletins.filter((b) => b.id.startsWith('omb_auto_')).length,
    };
  }

  function normalizeOmanTitleKey(text: string): string {
    return text
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      .slice(0, 80);
  }

  interface AutoNewsCandidate {
    title: string;
    summary: string;
    category: StoredOmanNewsCategory;
    sourceName: string;
    sourceUrl?: string;
    ts: number;
    priorityScore: number;
  }

  async function syncOmanNewsBulletinsOnly(opts?: {
    includeAiSearch?: boolean;
    manual?: boolean;
  }): Promise<{
    publishedCount: number;
    holidayCount: number;
    newPosts: StoredPost[];
    newBulletins: StoredOmanBulletin[];
    skippedThrottle?: boolean;
  }> {
    if (omanAutoSyncState.running) {
      return {
        publishedCount: 0,
        holidayCount: 0,
        newPosts: [],
        newBulletins: [],
        skippedThrottle: true,
      };
    }

    const now = Date.now();
    if (opts?.manual && now - lastManualSyncAt < 15_000) {
      return {
        publishedCount: 0,
        holidayCount: 0,
        newPosts: [],
        newBulletins: [],
        skippedThrottle: true,
      };
    }
    if (opts?.manual) {
      lastManualSyncAt = now;
    }

    omanAutoSyncState.running = true;
    omanAutoSyncState.lastRunAt = now;
    omanAutoSyncState.lastError = null;

    try {
      const candidates: AutoNewsCandidate[] = [];

      const rssQueries = [
        'إجازة رسمية سلطنة عمان',
        'عطلة رسمية سلطنة عمان وزارة العمل',
        'نيوز عمان news.omm سلطنة عمان',
        'سلطنة عمان عاجل',
      ];

      const maxAgeMs = 60 * 24 * 3600 * 1000;
      const rssResults = await Promise.allSettled([
        fetchSingleRssFeed('https://alroya.om/rss', {
          defaultSourceName: 'جريدة الرؤية العُمانية',
          safeCat: 'all',
          requireOmanMatch: true,
        }),
        ...rssQueries.map((q) =>
          fetchSingleRssFeed(
            `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`,
            {
              defaultSourceName: 'رصد أخبار عُمان',
              safeCat: 'all',
              requireOmanMatch: true,
            }
          )
        ),
        ...rssQueries.slice(0, 2).map((q) =>
          fetchSingleRssFeed(
            `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ar&gl=OM&ceid=OM:ar`,
            {
              defaultSourceName: 'مصدر إخباري عُماني',
              safeCat: 'all',
              requireOmanMatch: true,
            }
          )
        ),
      ]);

      for (let qIdx = 0; qIdx < rssResults.length; qIdx++) {
        const res = rssResults[qIdx];
        if (res.status !== 'fulfilled') continue;
        for (const it of res.value) {
          if (it.ts && now - it.ts > maxAgeMs) continue;
          const combined = `${it.title} ${it.summary} ${it.sourceName}`;
          const cat = classifyOmanNewsText(combined, 'all');
          const mentionsNewsOmm = /نيوز\s*عمان|news\.omm/i.test(combined);
          candidates.push({
            title: it.title,
            summary: it.summary,
            category: cat,
            sourceName: it.sourceName,
            sourceUrl: it.sourceUrl,
            ts: it.ts,
            priorityScore:
              (cat === 'holidays' ? 1000 : 0) + (mentionsNewsOmm ? 250 : 0) + (qIdx === 0 ? 50 : 0),
          });
        }
      }

      const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
      const shouldRunAiSearch =
        Boolean(apiKey) && (opts?.includeAiSearch || candidates.length === 0);

      if (shouldRunAiSearch && apiKey) {
        lastAiAutoSyncAt = now;
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const todayIso = new Date().toISOString().slice(0, 10);
        const prompt = `تاريخ اليوم: ${todayIso}.
ابحث عبر الويب عن أحدث الأخبار الحقيقية في سلطنة عُمان اليوم:
1. أي قرار أو إعلان رسمي عن الإجازات والعطلات الرسمية في سلطنة عُمان (الأولوية القصوى).
2. أي أخبار أو منشورات مفهرسة حديثاً باسم "نيوز عُمان" (news.omm) أو وكالة الأنباء العُمانية أو جريدة عُمان.
3. أبرز الأخبار العاجلة اليوم في السلطنة.
أعد JSON فقط بدون أي نص خارجه بهذه البنية:
{
  "items": [
    {
      "title": "عنوان الخبر الدقيق بالعربية",
      "summary": "ملخص واضح وموثق من جملتين",
      "category": "holidays | economy | social | cultural | political | sports",
      "sourceName": "المصدر مثل: نيوز عُمان / وكالة الأنباء العُمانية / وزارة العمل"
    }
  ]
}`;

        for (const modelName of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: { tools: [{ googleSearch: {} }] },
            });
            const rawText = (response.text || '').trim();
            const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
            const firstGroundedUrl = chunks.find(
              (c) =>
                typeof c?.web?.uri === 'string' &&
                (c.web.uri.startsWith('https://') || c.web.uri.startsWith('http://'))
            )?.web?.uri;

            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const obj = JSON.parse(jsonMatch[0]) as {
                items?: Array<{
                  title?: string;
                  summary?: string;
                  category?: string;
                  sourceName?: string;
                }>;
              };
              if (Array.isArray(obj.items)) {
                for (const it of obj.items.slice(0, 8)) {
                  if (!it || typeof it.title !== 'string' || !it.title.trim()) continue;
                  const cleanTitle = it.title.trim().slice(0, 180);
                  const cleanSummary = String(it.summary || '').trim().slice(0, 500) || cleanTitle;
                  const rawCat = String(it.category || '').trim();
                  const cat: StoredOmanNewsCategory = OMAN_NEWS_VALID_CATEGORIES.has(
                    rawCat as StoredOmanNewsCategory
                  )
                    ? classifyOmanNewsText(
                        `${cleanTitle} ${cleanSummary}`,
                        rawCat === 'holidays' ? 'holidays' : 'all'
                      )
                    : classifyOmanNewsText(`${cleanTitle} ${cleanSummary}`, 'all');
                  const sourceName =
                    String(it.sourceName || 'رصد أخبار عُمان').trim().slice(0, 80) ||
                    'رصد أخبار عُمان';
                  candidates.push({
                    title: cleanTitle,
                    summary: cleanSummary,
                    category: cat,
                    sourceName,
                    sourceUrl: firstGroundedUrl,
                    ts: now,
                    priorityScore:
                      (cat === 'holidays' ? 1050 : 0) +
                      (/نيوز\s*عمان|news\.omm/i.test(`${cleanTitle} ${sourceName}`) ? 250 : 0),
                  });
                }
              }
            }
            break;
          } catch (err: any) {
            const status = Number(err?.status || err?.code || 0);
            const msg = String(err?.message || '');
            if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
              continue;
            }
            break;
          }
        }
      }

      // Deduplicate strictly against already saved Oman News bulletins (never posts)
      const existingTitleKeys = new Set<string>();
      const existingUrls = new Set<string>();

      for (const b of db.omanNewsBulletins) {
        const key = normalizeOmanTitleKey(b.title);
        if (key) existingTitleKeys.add(key);
        if (b.sourceUrl) existingUrls.add(b.sourceUrl);
      }

      const uniqueFresh: AutoNewsCandidate[] = [];
      const seenBatchKeys = new Set<string>();
      const seenBatchShortKeys = new Set<string>();
      const seenBatchUrls = new Set<string>();
      const existingShortKeys = new Set(
        Array.from(existingTitleKeys).map((k) => k.slice(0, 34))
      );

      candidates.sort((a, b) => {
        if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
        return b.ts - a.ts;
      });

      const getUrlCanonicalKey = (u?: string) => {
        if (!u) return '';
        try {
          const parsed = new URL(u);
          const parts = parsed.pathname.split('/').filter(Boolean).slice(0, 3).join('/');
          return `${parsed.hostname}/${parts}`.toLowerCase();
        } catch {
          return u.toLowerCase();
        }
      };

      const existingUrlCanonKeys = new Set(
        Array.from(existingUrls).map((u) => getUrlCanonicalKey(u)).filter(Boolean)
      );

      for (const cand of candidates) {
        const key = normalizeOmanTitleKey(cand.title);
        const shortKey = key.slice(0, 34);
        if (!key || key.length < 8) continue;
        if (
          seenBatchKeys.has(key) ||
          existingTitleKeys.has(key) ||
          (shortKey.length >= 20 && (seenBatchShortKeys.has(shortKey) || existingShortKeys.has(shortKey)))
        ) {
          continue;
        }
        const urlCanon = getUrlCanonicalKey(cand.sourceUrl);
        if (
          cand.sourceUrl &&
          (existingUrls.has(cand.sourceUrl) ||
            seenBatchUrls.has(cand.sourceUrl) ||
            (urlCanon && existingUrlCanonKeys.has(urlCanon)) ||
            (urlCanon && seenBatchUrls.has(urlCanon)))
        ) {
          continue;
        }
        seenBatchKeys.add(key);
        if (shortKey.length >= 20) seenBatchShortKeys.add(shortKey);
        if (cand.sourceUrl) seenBatchUrls.add(cand.sourceUrl);
        if (urlCanon) seenBatchUrls.add(urlCanon);
        uniqueFresh.push(cand);
      }

      const existingAutoCount = db.omanNewsBulletins.filter((b) => b.id.startsWith('omb_auto_')).length;
      let toPublish: AutoNewsCandidate[];
      if (existingAutoCount === 0) {
        const holidayItems = uniqueFresh.filter((c) => c.category === 'holidays').slice(0, 2);
        const holidaySet = new Set(holidayItems);
        const generalItems = uniqueFresh.filter((c) => !holidaySet.has(c)).slice(0, 3);
        toPublish = [...holidayItems, ...generalItems].slice(0, 5);
      } else {
        toPublish = uniqueFresh.slice(0, 6);
      }

      const bulletinAuthorId = db.users.find((u) => u.role === 'admin')?.id || 'system_oman_news';
      const newBulletins: StoredOmanBulletin[] = [];
      let holidayCount = 0;

      for (let idx = 0; idx < toPublish.length; idx++) {
        const item = toPublish[idx];
        const fetchTs = Date.now() - idx * 400;
        const pubTs = item.ts && item.ts > 0 ? item.ts : fetchTs;
        if (item.category === 'holidays') holidayCount += 1;

        const bulletin: StoredOmanBulletin = {
          id: `omb_auto_${crypto.randomUUID().slice(0, 10)}`,
          authorId: bulletinAuthorId,
          title: item.title,
          summary: item.summary,
          category: item.category,
          sourceName: item.sourceName,
          sourceUrl: item.sourceUrl,
          publishedAt: pubTs,
          fetchedAt: fetchTs,
          publishedDateText: formatArabicFullDateTime(pubTs),
          createdAt: fetchTs,
        };
        db.omanNewsBulletins.unshift(bulletin);
        newBulletins.push(bulletin);
      }

      const autoBulletinIdsToKeep = new Set(
        db.omanNewsBulletins
          .filter((b) => b.id.startsWith('omb_auto_'))
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 30)
          .map((b) => b.id)
      );
      db.omanNewsBulletins = db.omanNewsBulletins.filter(
        (b) => !b.id.startsWith('omb_auto_') || autoBulletinIdsToKeep.has(b.id)
      );

      omanAutoSyncState.lastSuccessAt = Date.now();
      omanAutoSyncState.lastPublishedCount = newBulletins.length;
      omanAutoSyncState.lastHolidayPublishedCount = holidayCount;
      omanAutoSyncState.totalAutoPublished = db.omanNewsBulletins.filter((b) =>
        b.id.startsWith('omb_auto_')
      ).length;

      if (newBulletins.length > 0) {
        persist();
        for (const bulletin of newBulletins) {
          broadcastAll({ type: 'oman-news:bulletin_created', bulletin });
        }
      }

      return {
        publishedCount: newBulletins.length,
        holidayCount,
        newPosts: [],
        newBulletins,
      };
    } catch (err: any) {
      omanAutoSyncState.lastError = String(err?.message || 'تعذر المزامنة التلقائية للأخبار');
      return {
        publishedCount: 0,
        holidayCount: 0,
        newPosts: [],
        newBulletins: [],
      };
    } finally {
      omanAutoSyncState.running = false;
    }
  }

  app.get('/api/oman-news/auto-status', requireAuth, (_req: AuthedRequest, res) => {
    res.json(getOmanNewsAutoStatusPayload());
  });

  app.post('/api/oman-news/sync', requireAuth, async (req: AuthedRequest, res) => {
    const result = await syncOmanNewsBulletinsOnly({ includeAiSearch: true, manual: true });
    const message = result.skippedThrottle
      ? pickLang(
          req,
          'تم الفحص قبل لحظات؛ قسم أخبار عُمان محدّث بأحدث الأخبار المتاحة.',
          'Checked moments ago; Oman News is already up to date with the latest available items.'
        )
      : result.publishedCount > 0
        ? result.holidayCount > 0
          ? pickLang(
              req,
              `تم رصد وإضافة ${result.publishedCount} خبر جديد في قسم أخبار عُمان (بينها ${result.holidayCount} عن الإجازات الرسمية).`,
              `Fetched and added ${result.publishedCount} new Oman news items (including ${result.holidayCount} on official holidays).`
            )
          : pickLang(
              req,
              `تم رصد وإضافة ${result.publishedCount} خبر جديد في قسم أخبار عُمان.`,
              `Fetched and added ${result.publishedCount} new Oman news items.`
            )
        : pickLang(
            req,
            'لا توجد أخبار جديدة إضافية الآن؛ قسم أخبار عُمان محدّث بأحدث الأخبار المرصودة.',
            'No additional news right now; Oman News is up to date.'
          );

    res.json({
      publishedCount: result.publishedCount,
      holidayCount: result.holidayCount,
      newPosts: [],
      newBulletins: result.newBulletins,
      status: getOmanNewsAutoStatusPayload(),
      message,
    });
  });

  // Initial background sync + periodic 10-minute Oman news & holiday monitor (RSS-first to preserve Gemini quota)
  setTimeout(() => {
    syncOmanNewsBulletinsOnly({ includeAiSearch: false }).catch(() => {});
  }, 4000).unref();

  setInterval(() => {
    syncOmanNewsBulletinsOnly({ includeAiSearch: false }).catch(() => {});
  }, OMAN_AUTO_SYNC_INTERVAL_MS).unref();

  // ================== SCIENTIFIC INNOVATIONS SECTION + AUTO-SYNC (IMAGE-FREE AI) ==================

  const INNOVATION_VALID_FIELDS = new Set<StoredInnovationField>([
    'ai_tech',
    'energy',
    'medicine',
    'space',
    'environment',
    'engineering',
    'other',
  ]);
  const INNOVATIONS_AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000;
  let lastInnovationsAiSyncAt = 0;
  let lastInnovationsManualSyncAt = 0;

  const innovationsAutoState: {
    running: boolean;
    lastRunAt: number | null;
    lastSuccessAt: number | null;
    lastAddedCount: number;
    lastError: string | null;
    intervalMinutes: number;
  } = {
    running: false,
    lastRunAt: null,
    lastSuccessAt: null,
    lastAddedCount: 0,
    lastError: null,
    intervalMinutes: 10,
  };

  function getInnovationsAutoStatusPayload() {
    return {
      ...innovationsAutoState,
      totalAutoSynced: db.scientificInnovations.filter((i) => i.origin === 'ai').length,
      totalUserIdeas: db.scientificInnovations.filter((i) => i.origin === 'user').length,
      totalAdminItems: db.scientificInnovations.filter((i) => i.origin === 'admin').length,
    };
  }

  function classifyInnovationField(
    text: string,
    fallback: StoredInnovationField = 'other'
  ): StoredInnovationField {
    if (fallback !== 'other' && INNOVATION_VALID_FIELDS.has(fallback)) return fallback;
    const t = text.toLowerCase();
    if (/ذكاء|رقاق|معالج|كموم|روبوت|برمج|خوارزم|شبك|حاسوب|ai|quantum|chip|robot/.test(t)) {
      return 'ai_tech';
    }
    if (/طاقة|شمس|بطار|هيدروجين|نووي|كهرب|وقود|solar|battery|energy|fusion|hydrogen/.test(t)) {
      return 'energy';
    }
    if (/طب|علاج|دواء|لقاح|جين|سرطان|قلب|دماغ|صحة|حيوي|medical|gene|cancer|therapy|brain/.test(t)) {
      return 'medicine';
    }
    if (/فضاء|قمر|مريخ|صاروخ|تلسكوب|كوكب|ناسا|space|nasa|mars|telescope|satellite/.test(t)) {
      return 'space';
    }
    if (/بيئ|مناخ|كربون|مياه|تحلية|تدوير|زراع|climate|carbon|water|desalination|recycle/.test(t)) {
      return 'environment';
    }
    if (/مواد|نانو|جرافين|هندس|طائر|بناء|جسر|ميكانيك|nano|graphene|material|engineering/.test(t)) {
      return 'engineering';
    }
    return fallback;
  }

  interface AutoInnovationCandidate {
    title: string;
    summary: string;
    details: string;
    field: StoredInnovationField;
    sourceName: string;
    sourceUrl?: string;
    ts: number;
  }

  async function fetchScienceRssItems(): Promise<AutoInnovationCandidate[]> {
    const arScienceBing = `https://www.bing.com/news/search?q=${encodeURIComponent(
      'ابتكار علمي OR اكتشاف علمي جديد OR تقنية علمية حديثة'
    )}&format=rss`;
    const arTechGoogle = `https://news.google.com/rss/search?q=${encodeURIComponent(
      'ابتكار علمي أو اكتشاف علمي'
    )}&hl=ar&gl=OM&ceid=OM:ar`;

    const feeds = await Promise.allSettled([
      fetchSingleRssFeed(arScienceBing, {
        defaultSourceName: 'أخبار العلوم والابتكار',
        safeCat: 'all',
      }),
      fetchSingleRssFeed(arTechGoogle, {
        defaultSourceName: 'رصد الابتكارات العلمية',
        safeCat: 'all',
      }),
    ]);

    const out: AutoInnovationCandidate[] = [];
    const seen = new Set<string>();
    for (const res of feeds) {
      if (res.status !== 'fulfilled') continue;
      for (const it of res.value) {
        const key = normalizeOmanTitleKey(it.title);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const combined = `${it.title} ${it.summary}`;
        out.push({
          title: it.title.slice(0, 180),
          summary: it.summary.slice(0, 360),
          details: `${it.summary}\n\nالمصدر المرجعي: ${it.sourceName} (${it.publishedDateText || it.dateLabel}).`,
          field: classifyInnovationField(combined, 'ai_tech'),
          sourceName: it.sourceName,
          sourceUrl: it.sourceUrl,
          ts: it.ts || Date.now(),
        });
      }
    }
    return out.slice(0, 8);
  }

  async function syncScientificInnovations(opts?: {
    includeAiSearch?: boolean;
    manual?: boolean;
  }): Promise<{
    addedCount: number;
    newInnovations: StoredScientificInnovation[];
    skippedThrottle?: boolean;
  }> {
    if (innovationsAutoState.running) {
      return { addedCount: 0, newInnovations: [], skippedThrottle: true };
    }

    const now = Date.now();
    if (opts?.manual && now - lastInnovationsManualSyncAt < 15_000) {
      return { addedCount: 0, newInnovations: [], skippedThrottle: true };
    }
    if (opts?.manual) {
      lastInnovationsManualSyncAt = now;
    }

    innovationsAutoState.running = true;
    innovationsAutoState.lastRunAt = now;
    innovationsAutoState.lastError = null;

    try {
      const candidates: AutoInnovationCandidate[] = [];
      try {
        const rssSci = await fetchScienceRssItems();
        candidates.push(...rssSci);
      } catch {
        // Non-blocking
      }

      const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
      const shouldRunAi =
        Boolean(apiKey) &&
        (opts?.includeAiSearch || db.scientificInnovations.length === 0);

      if (shouldRunAi && apiKey) {
        lastInnovationsAiSyncAt = now;
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const todayIso = new Date().toISOString().slice(0, 10);
        const prompt = `تاريخ اليوم: ${todayIso}.
ابحث عبر الويب عن أحدث الابتكارات العلمية والاكتشافات التكنولوجية والطبية وابتكارات الطاقة النظيفة والفضاء والهندسة الحقيقية الحديثة (عالمياً وعربياً).
مهم جداً: لا تقترح أو تدرج أي روابط صور أو وسائط نهائياً — المحتوى نصي علمي فقط.
أعد JSON فقط بدون أي نص خارجه بهذه البنية:
{
  "innovations": [
    {
      "title": "عنوان الابتكار العلمي بالعربية بشكل واضح",
      "summary": "ملخص دقيق من جملتين يوضح الفكرة العلمية",
      "details": "شرح علمي مفصل (3-4 جمل) عن آلية العمل والأهمية التطبيقية والجهة المطورة",
      "field": "واحد فقط من: ai_tech | energy | medicine | space | environment | engineering | other",
      "sourceName": "الجامعة أو المؤسسة أو المجلة العلمية"
    }
  ]
}
قدّم 5 إلى 7 ابتكارات علمية حديثة ومتنوعة ودقيقة.`;

        for (const modelName of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: { tools: [{ googleSearch: {} }] },
            });
            const rawText = (response.text || '').trim();
            const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
            const groundedUrls = chunks
              .map((c) => c?.web?.uri)
              .filter(
                (u): u is string =>
                  typeof u === 'string' && (u.startsWith('https://') || u.startsWith('http://'))
              );

            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const obj = JSON.parse(jsonMatch[0]) as {
                innovations?: Array<{
                  title?: string;
                  summary?: string;
                  details?: string;
                  field?: string;
                  sourceName?: string;
                }>;
              };
              if (Array.isArray(obj.innovations)) {
                obj.innovations.slice(0, 8).forEach((it, idx) => {
                  if (!it || typeof it.title !== 'string' || !it.title.trim()) return;
                  const cleanTitle = it.title.trim().slice(0, 180);
                  const cleanSummary =
                    String(it.summary || '').trim().slice(0, 500) || cleanTitle;
                  const cleanDetails =
                    String(it.details || '').trim().slice(0, 2000) || cleanSummary;
                  const rawField = String(it.field || '').trim() as StoredInnovationField;
                  const field = classifyInnovationField(
                    `${cleanTitle} ${cleanSummary}`,
                    INNOVATION_VALID_FIELDS.has(rawField) ? rawField : 'other'
                  );
                  const sourceName =
                    String(it.sourceName || 'مرصد الابتكارات العلمية AI').trim().slice(0, 80) ||
                    'مرصد الابتكارات العلمية AI';
                  candidates.unshift({
                    title: cleanTitle,
                    summary: cleanSummary,
                    details: cleanDetails,
                    field,
                    sourceName,
                    sourceUrl: groundedUrls[idx] || groundedUrls[0],
                    ts: now - idx * 1000,
                  });
                });
              }
            }
            break;
          } catch (err: any) {
            const status = Number(err?.status || err?.code || 0);
            const msg = String(err?.message || '');
            if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
              continue;
            }
            break;
          }
        }
      }

      const existingTitleKeys = new Set(
        db.scientificInnovations.map((i) => normalizeOmanTitleKey(i.title)).filter(Boolean)
      );
      const existingShortKeys = new Set(
        Array.from(existingTitleKeys).map((k) => k.slice(0, 32))
      );

      const uniqueFresh: AutoInnovationCandidate[] = [];
      const seenBatch = new Set<string>();
      for (const cand of candidates) {
        const key = normalizeOmanTitleKey(cand.title);
        const shortKey = key.slice(0, 32);
        if (!key || key.length < 8) continue;
        if (
          seenBatch.has(key) ||
          existingTitleKeys.has(key) ||
          (shortKey.length >= 20 && existingShortKeys.has(shortKey))
        ) {
          continue;
        }
        seenBatch.add(key);
        uniqueFresh.push(cand);
      }

      const existingAiCount = db.scientificInnovations.filter((i) => i.origin === 'ai').length;
      const toAdd = existingAiCount === 0 ? uniqueFresh.slice(0, 6) : uniqueFresh.slice(0, 4);
      const adminAuthorId = db.users.find((u) => u.role === 'admin')?.id || 'usr_admin_sole';
      const newInnovations: StoredScientificInnovation[] = [];

      for (let idx = 0; idx < toAdd.length; idx++) {
        const item = toAdd[idx];
        const fetchTs = Date.now() - idx * 350;
        const pubTs = item.ts && item.ts > 0 ? item.ts : fetchTs;
        // AI-fetched innovations strictly have NO image (imageUrl omitted/undefined)
        const inv: StoredScientificInnovation = {
          id: `inv_ai_${crypto.randomUUID().slice(0, 10)}`,
          authorId: adminAuthorId,
          authorName: 'المرصد العلمي (Google AI)',
          origin: 'ai',
          title: item.title,
          summary: item.summary,
          details: item.details,
          field: item.field,
          sourceName: item.sourceName,
          sourceUrl: item.sourceUrl,
          publishedAt: pubTs,
          fetchedAt: fetchTs,
          publishedDateText: formatArabicFullDateTime(pubTs),
          likes: [],
          createdAt: fetchTs,
          updatedAt: fetchTs,
        };
        db.scientificInnovations.unshift(inv);
        newInnovations.push(inv);
      }

      // Keep latest 40 AI-synced items; never prune user-submitted or admin-created innovations
      const aiKeepIds = new Set(
        db.scientificInnovations
          .filter((i) => i.origin === 'ai')
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 40)
          .map((i) => i.id)
      );
      db.scientificInnovations = db.scientificInnovations.filter(
        (i) => i.origin !== 'ai' || aiKeepIds.has(i.id)
      );

      innovationsAutoState.lastSuccessAt = Date.now();
      innovationsAutoState.lastAddedCount = newInnovations.length;

      if (newInnovations.length > 0) {
        persist();
        for (const innovation of newInnovations) {
          broadcastAll({ type: 'innovation:created', innovation });
        }
      }

      return { addedCount: newInnovations.length, newInnovations };
    } catch (err: any) {
      innovationsAutoState.lastError = String(
        err?.message || 'تعذر مزامنة الابتكارات العلمية تلقائياً.'
      );
      return { addedCount: 0, newInnovations: [] };
    } finally {
      innovationsAutoState.running = false;
    }
  }

  app.get('/api/innovations', requireAuth, (_req: AuthedRequest, res) => {
    const innovations = [...db.scientificInnovations].sort((a, b) => b.createdAt - a.createdAt);
    res.json({ innovations, status: getInnovationsAutoStatusPayload() });
  });

  app.get('/api/innovations/auto-status', requireAuth, (_req: AuthedRequest, res) => {
    res.json(getInnovationsAutoStatusPayload());
  });

  app.post('/api/innovations/sync', requireAuth, async (req: AuthedRequest, res) => {
    const result = await syncScientificInnovations({ includeAiSearch: true, manual: true });
    const message = result.skippedThrottle
      ? pickLang(
          req,
          'تم التحديث قبل لحظات؛ قائمة الابتكارات العلمية محدّثة الآن.',
          'Updated moments ago; Scientific Innovations is already up to date.'
        )
      : result.addedCount > 0
        ? pickLang(
            req,
            `تم جلب وتحديث ${result.addedCount} ابتكار علمي جديد.`,
            `Fetched and added ${result.addedCount} new scientific innovations.`
          )
        : pickLang(
            req,
            'لا توجد ابتكارات جديدة إضافية حالياً؛ القسم محدّث بأحدث الابتكارات.',
            'No additional innovations right now; the section is up to date.'
          );

    res.json({
      addedCount: result.addedCount,
      newInnovations: result.newInnovations,
      status: getInnovationsAutoStatusPayload(),
      message,
    });
  });

  // Create scientific innovation (Users submit ideas without images; Admin can attach an optional image)
  app.post('/api/innovations', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const isAdmin = isAdminOrAssistant(me);
    const { title, summary, details, field, sourceName, sourceUrl, imageUrl } = req.body as {
      title?: string;
      summary?: string;
      details?: string;
      field?: string;
      sourceName?: string;
      sourceUrl?: string;
      imageUrl?: string;
    };

    const cleanTitle = (title || '').trim().slice(0, 160);
    const cleanSummary = (summary || '').trim().slice(0, 600);
    const cleanDetails = (details || '').trim().slice(0, 2500);
    if (cleanTitle.length < 4 || cleanSummary.length < 8) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة عنوان واضح وملخص للفكرة أو الابتكار العلمي.', 'Please provide a clear title and summary for the scientific innovation.') });
      return;
    }

    const rawImage = typeof imageUrl === 'string' ? imageUrl.trim() : '';
    if (rawImage && !isAdmin) {
      res.status(403).json({ error: pickLang(req, 'إرفاق الصور للابتكارات العلمية متاح لمدير التطبيق فقط.', 'Attaching images to scientific innovations is restricted to app admins.') });
      return;
    }
    if (rawImage && !isSafeMediaUrl(rawImage)) {
      res.status(400).json({ error: pickLang(req, 'رابط الصورة غير صالح.', 'Invalid image URL.') });
      return;
    }

    const rawField = (field || '').trim() as StoredInnovationField;
    const safeField: StoredInnovationField = INNOVATION_VALID_FIELDS.has(rawField)
      ? rawField
      : classifyInnovationField(`${cleanTitle} ${cleanSummary}`, 'other');

    const rawUrl = (sourceUrl || '').trim().slice(0, 300);
    const safeUrl =
      rawUrl && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://'))
        ? rawUrl
        : undefined;

    const nowTs = Date.now();
    const innovation: StoredScientificInnovation = {
      id: `inv_${isAdmin ? 'adm' : 'usr'}_${crypto.randomUUID().slice(0, 10)}`,
      authorId: me.id,
      authorName: me.fullName,
      origin: isAdmin ? 'admin' : 'user',
      title: cleanTitle,
      summary: cleanSummary,
      details: cleanDetails || cleanSummary,
      field: safeField,
      sourceName:
        (sourceName || '').trim().slice(0, 80) ||
        (isAdmin
          ? pickLang(req, 'إدارة التطبيق · ابتكار علمي معتمد', 'App Admin · Featured Scientific Innovation')
          : pickLang(req, `فكرة ابتكار علمي من ${me.fullName}`, `Innovation idea by ${me.fullName}`)),
      sourceUrl: safeUrl,
      imageUrl: isAdmin && rawImage ? rawImage : undefined,
      publishedAt: nowTs,
      fetchedAt: nowTs,
      publishedDateText: formatArabicFullDateTime(nowTs),
      likes: [],
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    db.scientificInnovations.unshift(innovation);
    persist();
    broadcastAll({ type: 'innovation:created', innovation });
    res.status(201).json({ innovation });
  });

  // Update scientific innovation (author can update their own idea text; ONLY admin can add/edit/remove imageUrl)
  app.patch('/api/innovations/:id', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const isAdmin = isAdminOrAssistant(me);
    const target = db.scientificInnovations.find((i) => i.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: pickLang(req, 'الابتكار غير موجود.', 'Innovation not found.') });
      return;
    }
    if (!isAdmin && (target.origin !== 'user' || target.authorId !== me.id)) {
      res.status(403).json({ error: pickLang(req, 'ليس لديك صلاحية تعديل هذا الابتكار.', 'You do not have permission to edit this innovation.') });
      return;
    }

    const { title, summary, details, field, sourceName, sourceUrl, imageUrl } = req.body as {
      title?: string;
      summary?: string;
      details?: string;
      field?: string;
      sourceName?: string;
      sourceUrl?: string;
      imageUrl?: string | null;
    };

    if (imageUrl !== undefined) {
      if (!isAdmin) {
        res.status(403).json({ error: pickLang(req, 'إضافة أو تعديل صورة الابتكار متاح لمدير التطبيق فقط.', 'Only app admins can add or edit innovation images.') });
        return;
      }
      if (imageUrl === null || imageUrl === '') {
        target.imageUrl = undefined;
      } else if (typeof imageUrl === 'string' && isSafeMediaUrl(imageUrl.trim())) {
        target.imageUrl = imageUrl.trim();
      } else {
        res.status(400).json({ error: pickLang(req, 'رابط الصورة غير صالح.', 'Invalid image URL.') });
        return;
      }
    }

    if (typeof title === 'string') {
      const clean = title.trim().slice(0, 160);
      if (clean.length < 4) {
        res.status(400).json({ error: pickLang(req, 'العنوان قصير جداً.', 'Title is too short.') });
        return;
      }
      target.title = clean;
    }
    if (typeof summary === 'string') {
      const clean = summary.trim().slice(0, 600);
      if (clean.length < 8) {
        res.status(400).json({ error: pickLang(req, 'الملخص قصير جداً.', 'Summary is too short.') });
        return;
      }
      target.summary = clean;
    }
    if (typeof details === 'string') {
      const clean = details.trim().slice(0, 2500);
      if (clean.length > 0) target.details = clean;
    }
    if (typeof field === 'string' && INNOVATION_VALID_FIELDS.has(field as StoredInnovationField)) {
      target.field = field as StoredInnovationField;
    }
    if (typeof sourceName === 'string' && sourceName.trim()) {
      target.sourceName = sourceName.trim().slice(0, 80);
    }
    if (typeof sourceUrl === 'string') {
      const u = sourceUrl.trim().slice(0, 300);
      target.sourceUrl =
        u && (u.startsWith('https://') || u.startsWith('http://')) ? u : undefined;
    }

    target.updatedAt = Date.now();
    persist();
    broadcastAll({ type: 'innovation:updated', innovation: target });
    res.json({ innovation: target });
  });

  app.post('/api/innovations/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const target = db.scientificInnovations.find((i) => i.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: pickLang(req, 'الابتكار غير موجود.', 'Innovation not found.') });
      return;
    }
    const idx = target.likes.indexOf(me.id);
    if (idx === -1) target.likes.push(me.id);
    else target.likes.splice(idx, 1);
    persist();
    broadcastAll({ type: 'innovation:updated', innovation: target });
    res.json({ innovation: target });
  });

  app.delete('/api/innovations/:id', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const isAdmin = isAdminOrAssistant(me);
    const target = db.scientificInnovations.find((i) => i.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: pickLang(req, 'الابتكار غير موجود.', 'Innovation not found.') });
      return;
    }
    if (!isAdmin && (target.origin !== 'user' || target.authorId !== me.id)) {
      res.status(403).json({ error: pickLang(req, 'ليس لديك صلاحية حذف هذا الابتكار.', 'You do not have permission to delete this innovation.') });
      return;
    }
    const targetAuthor = db.users.find((u) => u.id === target.authorId);
    if (me.role === 'assistant_admin' && targetAuthor?.role === 'admin') {
      res.status(403).json({ error: pickLang(req, 'لا يمكن لمساعد المدير حذف ابتكار نشره المدير العام.', 'Assistant admins cannot delete an innovation published by the primary admin.') });
      return;
    }
    db.scientificInnovations = db.scientificInnovations.filter((i) => i.id !== target.id);
    persist();
    broadcastAll({ type: 'innovation:deleted', innovationId: target.id });
    res.json({ ok: true });
  });

  // Initial background sync + periodic 10-minute Scientific Innovations refresh (RSS-first to preserve Gemini quota)
  setTimeout(() => {
    syncScientificInnovations({ includeAiSearch: false }).catch(() => {});
  }, 7000).unref();

  setInterval(() => {
    syncScientificInnovations({ includeAiSearch: false }).catch(() => {});
  }, INNOVATIONS_AUTO_SYNC_INTERVAL_MS).unref();

  // Update own profile & privacy/close-friends settings
  app.patch('/api/users/me', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const {
      fullName,
      bio,
      avatarUrl,
      showActivityStatus,
      closeFriendIds,
    } = req.body as {
      fullName?: unknown;
      bio?: unknown;
      avatarUrl?: unknown;
      showActivityStatus?: unknown;
      closeFriendIds?: unknown;
    };
    if (typeof fullName === 'string') {
      const trimmed = fullName.trim();
      if (trimmed.length < 2 || trimmed.length > 60) {
        res.status(400).json({ error: pickLang(req, 'الاسم الكامل يجب أن يكون بين 2 و 60 حرفاً.', 'Full name must be between 2 and 60 characters.') });
        return;
      }
      me.fullName = trimmed;
    }
    if (typeof bio === 'string') {
      me.bio = bio.trim().slice(0, 220);
    }
    if (typeof avatarUrl === 'string') {
      if (!isSafeMediaUrl(avatarUrl)) {
        res.status(400).json({ error: pickLang(req, 'رابط الصورة غير آمن.', 'Unsafe image URL.') });
        return;
      }
      me.avatarUrl = avatarUrl;
    }
    let presenceChanged = false;
    if (typeof showActivityStatus === 'boolean') {
      me.showActivityStatus = showActivityStatus;
      me.lastActiveAt = Date.now();
      presenceChanged = true;
    }
    if (Array.isArray(closeFriendIds)) {
      const validIds = new Set(db.users.filter((u) => !u.isSuspended && u.id !== me.id).map((u) => u.id));
      me.closeFriendIds = Array.from(
        new Set(closeFriendIds.filter((id): id is string => typeof id === 'string' && validIds.has(id)))
      ).slice(0, 500);
    }
    persist();
    broadcastAll({ type: 'user:updated', user: sanitizeUser(me) });
    if (presenceChanged) {
      broadcastAll({ type: 'presence:update', onlineUserIds: getOnlineUserIds() });
    }
    res.json({ user: sanitizeUser(me, true) });
  });

  // Export personal account backup for the signed-in user (prioritizes all reels & posts)
  app.get('/api/users/me/backup', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const allMine = db.posts
      .filter((p) => p.authorId === me.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    const myReels = allMine.filter((p) => p.kind === 'reel');
    const myRegularPosts = allMine.filter((p) => p.kind !== 'reel');
    // Keep all reels first, then fill with regular posts up to 200 items
    const myPosts = [...myReels, ...myRegularPosts].slice(0, 200);

    const extToMime: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.mp4': 'video/mp4',
      '.m4v': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.ogg': 'audio/ogg',
      '.mp3': 'audio/mpeg',
    };
    const embeddedMedia: Record<string, string> = {};
    const myMemories = db.memories
      .filter((m) => m.userId === me.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 200);

    // Prioritize reel media first, then memories, then avatar, then regular post media
    const urlsToEmbed = [
      ...myReels.map((p) => p.mediaUrl),
      ...myMemories.map((m) => m.mediaUrl),
      me.avatarUrl,
      ...myRegularPosts.map((p) => p.mediaUrl),
    ].filter((u): u is string => typeof u === 'string' && u.startsWith('/uploads/'));

    let totalEmbeddedBytes = 0;
    const MAX_PER_FILE_BYTES = 25 * 1024 * 1024;
    const MAX_TOTAL_EMBEDDED_BYTES = 48 * 1024 * 1024;

    for (const url of urlsToEmbed.slice(0, 140)) {
      if (embeddedMedia[url]) continue;
      const safeName = path.basename(url);
      const targetPath = path.resolve(UPLOADS_DIR, safeName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) continue;
      const stat = fs.statSync(targetPath);
      if (stat.size > MAX_PER_FILE_BYTES) continue;
      if (totalEmbeddedBytes + stat.size > MAX_TOTAL_EMBEDDED_BYTES) continue;
      const mime = extToMime[path.extname(safeName).toLowerCase()];
      if (!mime) continue;
      const base64 = fs.readFileSync(targetPath).toString('base64');
      embeddedMedia[url] = `data:${mime};base64,${base64}`;
      totalEmbeddedBytes += stat.size;
    }

    res.json({
      version: 2,
      kind: 'inwhatgrap-user-backup',
      exportedAt: Date.now(),
      reelsCount: myReels.length,
      postsCount: myPosts.length,
      memoriesCount: myMemories.length,
      user: {
        id: me.id,
        username: me.username,
        fullName: me.fullName,
        contact: me.contact,
        passwordHash: me.passwordHash,
        bio: me.bio,
        avatarUrl: me.avatarUrl,
        following: me.following,
        followerBoost: me.followerBoost ?? 0,
        followingBoost: me.followingBoost ?? 0,
        savedPosts: me.savedPosts,
        closeFriendIds: Array.isArray(me.closeFriendIds) ? me.closeFriendIds : [],
        showActivityStatus: me.showActivityStatus !== false,
        snapCount: me.snapCount ?? 0,
        createdAt: me.createdAt,
      },
      posts: myPosts,
      memories: myMemories,
      embeddedMedia,
    });
  });

  // Follow / Unfollow user
  app.post('/api/users/:userId/follow', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const target = db.users.find((u) => u.id === req.params.userId);
    if (!target || target.id === me.id) {
      res.status(404).json({ error: pickLang(req, 'المستخدم غير موجود.', 'User not found.') });
      return;
    }
    const isFollowing = me.following.includes(target.id);
    if (isFollowing) {
      me.following = me.following.filter((id) => id !== target.id);
      target.followers = target.followers.filter((id) => id !== me.id);
    } else {
      me.following.push(target.id);
      if (!target.followers.includes(me.id)) target.followers.push(me.id);
    }
    persist();
    broadcastAll({ type: 'user:updated', user: sanitizeUser(me) });
    broadcastAll({ type: 'user:updated', user: sanitizeUser(target) });
    res.json({ following: !isFollowing });
  });

  // Create Post or Reel
  app.post('/api/posts', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { kind, mediaUrl, mediaType, caption, location, bgTheme } = req.body as {
      kind?: 'post' | 'reel';
      mediaUrl?: string;
      mediaType?: 'image' | 'video' | 'text-card';
      caption?: string;
      location?: string;
      bgTheme?: string;
    };
    const postKind = kind === 'reel' ? 'reel' : 'post';
    const mType = mediaType === 'video' || mediaType === 'text-card' ? mediaType : 'image';
    const cleanUrl = (mediaUrl || '').trim();
    if (mType !== 'text-card' && (!cleanUrl || !isSafeMediaUrl(cleanUrl))) {
      res.status(400).json({ error: pickLang(req, 'يرجى رفع صورة أو فيديو صالح.', 'Please upload a valid image or video.') });
      return;
    }
    const cleanCaption = (caption || '').trim().slice(0, 1200);
    if (!cleanCaption && mType === 'text-card') {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة محتوى للمنشور.', 'Please write content for the post.') });
      return;
    }
    const post: StoredPost = {
      id: `${postKind}_${crypto.randomUUID().slice(0, 12)}`,
      authorId: me.id,
      kind: postKind,
      mediaUrl: cleanUrl,
      mediaType: mType,
      caption: cleanCaption,
      location: (location || '').trim().slice(0, 80),
      bgTheme: typeof bgTheme === 'string' ? bgTheme.slice(0, 40) : undefined,
      likes: [],
      comments: [],
      createdAt: Date.now(),
    };
    db.posts.unshift(post);
    if (mType === 'image' || mType === 'video') {
      recordUserSnap(me.id);
    }
    persist();
    broadcastAll({ type: 'post:created', post });
    res.status(201).json({ post, snapCount: me.snapCount ?? 0 });
  });

  // Like / Unlike Post
  app.post('/api/posts/:postId/like', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const post = db.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: pickLang(req, 'المنشور غير موجود.', 'Post not found.') });
      return;
    }
    if (post.likes.includes(me.id)) {
      post.likes = post.likes.filter((id) => id !== me.id);
    } else {
      post.likes.push(me.id);
    }
    persist();
    broadcastAll({ type: 'post:updated', post });
    res.json({ post });
  });

  // Save / Bookmark Post
  app.post('/api/posts/:postId/save', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const post = db.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: pickLang(req, 'المنشور غير موجود.', 'Post not found.') });
      return;
    }
    if (me.savedPosts.includes(post.id)) {
      me.savedPosts = me.savedPosts.filter((id) => id !== post.id);
    } else {
      me.savedPosts.push(post.id);
    }
    persist();
    res.json({ savedPosts: me.savedPosts });
  });

  // Add Comment
  app.post('/api/posts/:postId/comments', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const post = db.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: pickLang(req, 'المنشور غير موجود.', 'Post not found.') });
      return;
    }
    const text = String((req.body as { text?: string }).text || '').trim().slice(0, 500);
    if (!text) {
      res.status(400).json({ error: pickLang(req, 'التعليق لا يمكن أن يكون فارغاً.', 'Comment cannot be empty.') });
      return;
    }
    post.comments.push({
      id: `cmt_${crypto.randomUUID().slice(0, 10)}`,
      authorId: me.id,
      text,
      createdAt: Date.now(),
    });
    persist();
    broadcastAll({ type: 'post:updated', post });
    res.status(201).json({ post });
  });

  // Delete Comment (Author, Post Owner, or Admin)
  app.delete('/api/posts/:postId/comments/:commentId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const post = db.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: pickLang(req, 'المنشور غير موجود.', 'Post not found.') });
      return;
    }
    const comment = post.comments.find((c) => c.id === req.params.commentId);
    if (!comment) {
      res.status(404).json({ error: pickLang(req, 'التعليق غير موجود.', 'Comment not found.') });
      return;
    }
    const commentAuthor = db.users.find((u) => u.id === comment.authorId);
    if (!isAdminOrAssistant(me) && comment.authorId !== me.id && post.authorId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'غير مصرح لك بحذف هذا التعليق.', 'You are not authorized to delete this comment.') });
      return;
    }
    if (me.role === 'assistant_admin' && commentAuthor?.role === 'admin' && post.authorId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'لا يمكن لمساعد المدير حذف تعليق المدير العام.', 'Assistant admins cannot delete the primary admin\'s comment.') });
      return;
    }
    post.comments = post.comments.filter((c) => c.id !== comment.id);
    persist();
    broadcastAll({ type: 'post:updated', post });
    res.json({ post });
  });

  // Delete Post or Reel (Author or Admin/Assistant)
  app.delete('/api/posts/:postId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const post = db.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: pickLang(req, 'المنشور غير موجود.', 'Post not found.') });
      return;
    }
    const postAuthor = db.users.find((u) => u.id === post.authorId);
    if (!isAdminOrAssistant(me) && post.authorId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'لا تملك صلاحية حذف هذا المنشور.', 'You do not have permission to delete this post.') });
      return;
    }
    if (me.role === 'assistant_admin' && postAuthor?.role === 'admin') {
      res.status(403).json({ error: pickLang(req, 'لا يمكن لمساعد المدير حذف منشور المدير العام.', 'Assistant admins cannot delete the primary admin\'s post.') });
      return;
    }
    db.posts = db.posts.filter((p) => p.id !== post.id);
    persist();
    broadcastAll({ type: 'post:deleted', postId: post.id });
    res.json({ ok: true });
  });

  // Create Story
  app.post('/api/stories', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { mediaUrl, mediaType, textOverlay, bgTheme, audience } = req.body as {
      mediaUrl?: string;
      mediaType?: 'image' | 'video' | 'text';
      textOverlay?: string;
      bgTheme?: string;
      audience?: 'all' | 'close_friends';
    };
    const mType = mediaType === 'video' || mediaType === 'text' ? mediaType : 'image';
    const cleanUrl = (mediaUrl || '').trim();
    if (mType !== 'text' && (!cleanUrl || !isSafeMediaUrl(cleanUrl))) {
      res.status(400).json({ error: pickLang(req, 'ملف القصة غير صالح.', 'Invalid story media file.') });
      return;
    }
    const cleanText = (textOverlay || '').trim().slice(0, 200);
    if (mType === 'text' && !cleanText) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة نص للقصة.', 'Please enter text for the story.') });
      return;
    }
    const now = Date.now();
    const story: StoredStory = {
      id: `story_${crypto.randomUUID().slice(0, 12)}`,
      authorId: me.id,
      mediaUrl: cleanUrl,
      mediaType: mType,
      textOverlay: cleanText,
      bgTheme: typeof bgTheme === 'string' ? bgTheme.slice(0, 40) : 'emerald-coral',
      audience: audience === 'close_friends' ? 'close_friends' : 'all',
      viewers: [me.id],
      createdAt: now,
      expiresAt: now + 24 * 3600 * 1000,
    };
    db.stories.unshift(story);
    if (mType === 'image' || mType === 'video') {
      recordUserSnap(me.id);
    }
    persist();
    broadcastStoryEvent(story, { type: 'story:created', story });
    res.status(201).json({ story, snapCount: me.snapCount ?? 0 });
  });

  // View Story
  app.post('/api/stories/:storyId/view', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const story = db.stories.find((s) => s.id === req.params.storyId);
    if (!story) {
      res.status(404).json({ error: pickLang(req, 'القصة غير موجودة.', 'Story not found.') });
      return;
    }
    if (!canUserViewStory(me, story)) {
      res.status(403).json({ error: pickLang(req, 'هذه القصة مخصصة للأصدقاء المقربين فقط.', 'This story is visible to close friends only.') });
      return;
    }
    if (!story.viewers.includes(me.id)) {
      story.viewers.push(me.id);
      persist();
      broadcastStoryEvent(story, { type: 'story:updated', story });
    }
    res.json({ story });
  });

  // Delete Story (Author or Admin)
  app.delete('/api/stories/:storyId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const story = db.stories.find((s) => s.id === req.params.storyId);
    if (!story) {
      res.status(404).json({ error: pickLang(req, 'القصة غير موجودة.', 'Story not found.') });
      return;
    }
    const storyAuthor = db.users.find((u) => u.id === story.authorId);
    if (!isAdminOrAssistant(me) && story.authorId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'لا تملك صلاحية حذف هذه القصة.', 'You do not have permission to delete this story.') });
      return;
    }
    if (me.role === 'assistant_admin' && storyAuthor?.role === 'admin') {
      res.status(403).json({ error: pickLang(req, 'لا يمكن لمساعد المدير حذف قصة المدير العام.', 'Assistant admins cannot delete the primary admin\'s story.') });
      return;
    }
    db.stories = db.stories.filter((s) => s.id !== story.id);
    persist();
    broadcastAll({ type: 'story:deleted', storyId: story.id });
    res.json({ ok: true });
  });

  // Create or get Direct Chat
  app.post('/api/conversations/direct', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { targetUserId } = req.body as { targetUserId?: string };
    const target = db.users.find((u) => u.id === targetUserId);
    if (!target || target.id === me.id) {
      res.status(404).json({ error: pickLang(req, 'المستخدم غير موجود.', 'User not found.') });
      return;
    }
    const existing = db.conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.memberIds.length === 2 &&
        c.memberIds.includes(me.id) &&
        c.memberIds.includes(target.id)
    );
    if (existing) {
      res.json({ conversation: existing });
      return;
    }
    const now = Date.now();
    const conv: StoredConversation = {
      id: `conv_${crypto.randomUUID().slice(0, 12)}`,
      type: 'direct',
      name: '',
      avatarUrl: '',
      creatorId: me.id,
      adminIds: [me.id, target.id],
      memberIds: [me.id, target.id],
      createdAt: now,
      updatedAt: now,
    };
    db.conversations.unshift(conv);
    persist();
    broadcastToUsers(conv.memberIds, { type: 'conversation:created', conversation: conv });
    res.status(201).json({ conversation: conv });
  });

  // Create Group Chat (WhatsApp-style Group)
  app.post('/api/conversations/group', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { name, description, avatarUrl, memberIds } = req.body as {
      name?: string;
      description?: string;
      avatarUrl?: string;
      memberIds?: string[];
    };
    const cleanName = (name || '').trim().slice(0, 60);
    if (cleanName.length < 2) {
      res.status(400).json({ error: pickLang(req, 'يرجى إدخال اسم القروب (حرفين على الأقل).', 'Please enter a group name (at least 2 characters).') });
      return;
    }
    if (avatarUrl && !isSafeMediaUrl(avatarUrl)) {
      res.status(400).json({ error: pickLang(req, 'رابط صورة القروب غير صالح.', 'Invalid group avatar URL.') });
      return;
    }
    const validUserIds = new Set(db.users.map((u) => u.id));
    const uniqueMembers = Array.from(
      new Set([me.id, ...(Array.isArray(memberIds) ? memberIds.filter((id) => validUserIds.has(id)) : [])])
    );
    const now = Date.now();
    const conv: StoredConversation = {
      id: `grp_${crypto.randomUUID().slice(0, 12)}`,
      type: 'group',
      name: cleanName,
      description: (description || '').trim().slice(0, 200),
      avatarUrl: avatarUrl || '',
      creatorId: me.id,
      adminIds: [me.id],
      memberIds: uniqueMembers,
      createdAt: now,
      updatedAt: now,
      lastMessagePreview: pickLang(req, `تم إنشاء قروب "${cleanName}"`, `Group "${cleanName}" created`),
      lastMessageAt: now,
    };
    db.conversations.unshift(conv);
    const sysMsg: StoredMessage = {
      id: `msg_${crypto.randomUUID().slice(0, 12)}`,
      conversationId: conv.id,
      senderId: me.id,
      kind: 'text',
      text: pickLang(req, `أنشأ ${me.fullName} هذا القروب`, `${me.fullName} created this group`),
      readBy: [me.id],
      createdAt: now,
    };
    db.messages.push(sysMsg);
    persist();
    broadcastToUsers(conv.memberIds, { type: 'conversation:created', conversation: conv });
    broadcastToUsers(conv.memberIds, { type: 'message:created', message: sysMsg });
    res.status(201).json({ conversation: conv });
  });

  // Update Group (Add/Remove members, rename) - Group Admin or App Admin
  app.patch('/api/conversations/:convId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const conv = db.conversations.find((c) => c.id === req.params.convId);
    if (!conv || conv.type !== 'group') {
      res.status(404).json({ error: pickLang(req, 'القروب غير موجود.', 'Group not found.') });
      return;
    }
    const isGroupAdmin = conv.adminIds.includes(me.id);
    if (!isAdminOrAssistant(me) && !isGroupAdmin) {
      res.status(403).json({ error: pickLang(req, 'صلاحية تعديل القروب محصورة بمشرف القروب أو إدارة التطبيق.', 'Only group admins or app admins can update this group.') });
      return;
    }
    const { name, description, addMemberId, removeMemberId } = req.body as {
      name?: string;
      description?: string;
      addMemberId?: string;
      removeMemberId?: string;
    };
    if (typeof name === 'string' && name.trim().length >= 2) {
      conv.name = name.trim().slice(0, 60);
    }
    if (typeof description === 'string') {
      conv.description = description.trim().slice(0, 200);
    }
    if (addMemberId && db.users.some((u) => u.id === addMemberId) && !conv.memberIds.includes(addMemberId)) {
      conv.memberIds.push(addMemberId);
    }
    if (removeMemberId && conv.memberIds.includes(removeMemberId)) {
      conv.memberIds = conv.memberIds.filter((id) => id !== removeMemberId);
      conv.adminIds = conv.adminIds.filter((id) => id !== removeMemberId);
    }
    conv.updatedAt = Date.now();
    persist();
    broadcastAll({ type: 'conversation:updated', conversation: conv });
    res.json({ conversation: conv });
  });

  // Leave Group
  app.post('/api/conversations/:convId/leave', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const conv = db.conversations.find((c) => c.id === req.params.convId);
    if (!conv || conv.type !== 'group') {
      res.status(404).json({ error: pickLang(req, 'القروب غير موجود.', 'Group not found.') });
      return;
    }
    conv.memberIds = conv.memberIds.filter((id) => id !== me.id);
    conv.adminIds = conv.adminIds.filter((id) => id !== me.id);
    conv.updatedAt = Date.now();
    persist();
    broadcastAll({ type: 'conversation:updated', conversation: conv });
    res.json({ ok: true });
  });

  // Send Message (Text, Media, Voice Note, or Shared Post/Reel)
  app.post('/api/conversations/:convId/messages', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const conv = db.conversations.find((c) => c.id === req.params.convId);
    if (!conv) {
      res.status(404).json({ error: pickLang(req, 'المحادثة غير موجودة.', 'Conversation not found.') });
      return;
    }
    if (!isAdminOrAssistant(me) && !conv.memberIds.includes(me.id)) {
      res.status(403).json({ error: pickLang(req, 'لست عضواً في هذه المحادثة.', 'You are not a member of this conversation.') });
      return;
    }
    const { kind, text, mediaUrl, audioUrl, sharedPostId } = req.body as {
      kind?: StoredMessage['kind'];
      text?: string;
      mediaUrl?: string;
      audioUrl?: string;
      sharedPostId?: string;
    };
    const msgKind: StoredMessage['kind'] =
      kind === 'image' ||
      kind === 'video' ||
      kind === 'audio' ||
      kind === 'sticker' ||
      kind === 'shared_post'
        ? kind
        : 'text';
    const cleanText = (text || '').trim().slice(0, 2000);
    const cleanUrl = (mediaUrl || '').trim();
    const cleanAudioUrl = (audioUrl || '').trim();
    if (
      (msgKind === 'image' || msgKind === 'video' || msgKind === 'audio' || msgKind === 'sticker') &&
      !isSafeMediaUrl(cleanUrl)
    ) {
      res.status(400).json({ error: pickLang(req, 'رابط الوسائط غير صالح.', 'Invalid media URL.') });
      return;
    }
    if (msgKind === 'sticker' && cleanAudioUrl && !isSafeMediaUrl(cleanAudioUrl)) {
      res.status(400).json({ error: pickLang(req, 'رابط صوت الملصق غير صالح.', 'Invalid sticker audio URL.') });
      return;
    }
    if (msgKind === 'text' && !cleanText) {
      res.status(400).json({ error: pickLang(req, 'الرسالة فارغة.', 'Message is empty.') });
      return;
    }

    const now = Date.now();
    const message: StoredMessage = {
      id: `msg_${crypto.randomUUID().slice(0, 12)}`,
      conversationId: conv.id,
      senderId: me.id,
      kind: msgKind,
      text: cleanText,
      mediaUrl: cleanUrl || undefined,
      audioUrl: msgKind === 'sticker' && cleanAudioUrl ? cleanAudioUrl : undefined,
      sharedPostId: sharedPostId || undefined,
      readBy: [me.id],
      createdAt: now,
    };
    db.messages.push(message);
    conv.lastMessageAt = now;
    conv.updatedAt = now;
    conv.lastMessagePreview =
      msgKind === 'audio'
        ? pickLang(req, 'رسالة صوتية', 'Voice message')
        : msgKind === 'sticker'
          ? cleanAudioUrl
            ? pickLang(req, 'ملصق صوتي', 'Sound sticker')
            : pickLang(req, 'ملصق', 'Sticker')
          : msgKind === 'image'
            ? pickLang(req, 'صورة', 'Photo')
            : msgKind === 'video'
              ? pickLang(req, 'فيديو', 'Video')
              : msgKind === 'shared_post'
                ? pickLang(req, 'مشاركة منشور', 'Shared post')
                : cleanText.slice(0, 80);
    let updatedStreak: StoredStreak | null = null;
    if (msgKind === 'image' || msgKind === 'video') {
      const partnerId =
        conv.type === 'direct' ? conv.memberIds.find((id) => id !== me.id) : undefined;
      updatedStreak = recordUserSnap(me.id, partnerId);
    }
    persist();

    const adminIds = db.users.filter((u) => isAdminOrAssistant(u)).map((u) => u.id);
    broadcastToUsers([...conv.memberIds, ...adminIds], { type: 'message:created', message });
    broadcastToUsers([...conv.memberIds, ...adminIds], { type: 'conversation:updated', conversation: conv });
    res.status(201).json({ message, snapCount: me.snapCount ?? 0, streak: updatedStreak });
  });

  // Mark messages read
  app.post('/api/conversations/:convId/read', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const conv = db.conversations.find((c) => c.id === req.params.convId);
    if (!conv) {
      res.status(404).json({ error: pickLang(req, 'المحادثة غير موجودة.', 'Conversation not found.') });
      return;
    }
    if (!isAdminOrAssistant(me) && !conv.memberIds.includes(me.id)) {
      res.status(403).json({ error: pickLang(req, 'غير مصرح لك بالوصول إلى هذه المحادثة.', 'You do not have access to this conversation.') });
      return;
    }
    let changed = false;
    for (const m of db.messages) {
      if (m.conversationId === conv.id && !m.readBy.includes(me.id)) {
        m.readBy.push(me.id);
        changed = true;
      }
    }
    if (changed) {
      persist();
      broadcastToUsers(conv.memberIds, {
        type: 'messages:read',
        conversationId: conv.id,
        userId: me.id,
      });
    }
    res.json({ ok: true });
  });

  // Delete Message (Sender or Admin/Assistant)
  app.delete('/api/messages/:msgId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const msg = db.messages.find((m) => m.id === req.params.msgId);
    if (!msg) {
      res.status(404).json({ error: pickLang(req, 'الرسالة غير موجودة.', 'Message not found.') });
      return;
    }
    const msgSender = db.users.find((u) => u.id === msg.senderId);
    if (!isAdminOrAssistant(me) && msg.senderId !== me.id) {
      res.status(403).json({ error: pickLang(req, 'غير مصرح لك بحذف هذه الرسالة.', 'You are not authorized to delete this message.') });
      return;
    }
    if (me.role === 'assistant_admin' && msgSender?.role === 'admin') {
      res.status(403).json({ error: pickLang(req, 'لا يمكن لمساعد المدير حذف رسالة المدير العام.', 'Assistant admins cannot delete a primary admin\'s message.') });
      return;
    }
    db.messages = db.messages.filter((m) => m.id !== msg.id);
    persist();
    broadcastAll({ type: 'message:deleted', messageId: msg.id, conversationId: msg.conversationId });
    res.json({ ok: true });
  });

  // ================== REPORTS & BLOCK REQUESTS (البلاغات وطلبات الحظر لإدارة التطبيق) ==================

  app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { targetUserId, kind, reason, contextType, contextId } = req.body as {
      targetUserId?: string;
      kind?: 'report' | 'block';
      reason?: string;
      contextType?: 'user' | 'post' | 'chat';
      contextId?: string;
    };

    const target = db.users.find((u) => u.id === targetUserId);
    if (!target || target.id === me.id) {
      res.status(404).json({ error: pickLang(req, 'الحساب المحدد غير موجود.', 'Selected account not found.') });
      return;
    }
    if (target.role === 'admin') {
      res.status(400).json({ error: pickLang(req, 'لا يمكن الإبلاغ عن الحساب الرسمي لإدارة التطبيق.', 'Cannot report the official app admin account.') });
      return;
    }

    const cleanKind: 'report' | 'block' = kind === 'block' ? 'block' : 'report';
    const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 600) : '';
    if (cleanReason.length < 3) {
      res.status(400).json({ error: pickLang(req, 'يرجى كتابة سبب واضح (3 أحرف على الأقل).', 'Please enter a clear reason (at least 3 characters).') });
      return;
    }
    const cleanContext: 'user' | 'post' | 'chat' =
      contextType === 'post' || contextType === 'chat' ? contextType : 'user';
    const cleanContextId =
      typeof contextId === 'string' && contextId.trim() ? contextId.trim().slice(0, 80) : undefined;

    if (cleanKind === 'block') {
      const currBlocked = Array.isArray(me.blockedUsers) ? me.blockedUsers : [];
      if (!currBlocked.includes(target.id)) {
        me.blockedUsers = [...currBlocked, target.id];
      }
    }

    const now = Date.now();
    const report: StoredModerationReport = {
      id: `rep_${crypto.randomUUID().slice(0, 12)}`,
      reporterId: me.id,
      targetUserId: target.id,
      kind: cleanKind,
      reason: cleanReason,
      contextType: cleanContext,
      contextId: cleanContextId,
      status: 'pending',
      createdAt: now,
    };

    // Send a direct inbox message to the official Admin account with the reason
    const adminUser = db.users.find((u) => u.role === 'admin');
    let adminConv: StoredConversation | undefined;
    let adminMsg: StoredMessage | undefined;
    let convWasCreated = false;

    if (adminUser && adminUser.id !== me.id) {
      adminConv = db.conversations.find(
        (c) =>
          c.type === 'direct' &&
          c.memberIds.length === 2 &&
          c.memberIds.includes(me.id) &&
          c.memberIds.includes(adminUser.id)
      );
      if (!adminConv) {
        adminConv = {
          id: `conv_${crypto.randomUUID().slice(0, 12)}`,
          type: 'direct',
          name: '',
          avatarUrl: '',
          creatorId: me.id,
          adminIds: [me.id, adminUser.id],
          memberIds: [me.id, adminUser.id],
          createdAt: now,
          updatedAt: now,
        };
        db.conversations.unshift(adminConv);
        convWasCreated = true;
      }

      const kindTitle =
        cleanKind === 'block'
          ? pickLang(req, '🚨 طلب حظر مستخدم', '🚨 User Block Request')
          : pickLang(req, '⚠️ بلاغ عن مستخدم', '⚠️ User Report');
      const contextLabel =
        cleanContext === 'post'
          ? pickLang(req, 'منشور', 'Post')
          : cleanContext === 'chat'
            ? pickLang(req, 'محادثة مباشرة', 'Direct Chat')
            : pickLang(req, 'الملف الشخصي', 'Profile');
      const msgText =
        getReqLang(req) === 'en'
          ? `${kindTitle}\nReported account: ${target.fullName} (@${target.username})\nSource: ${contextLabel}\nReason: ${cleanReason}`
          : `${kindTitle}\nالحساب المُبلَّغ عنه: ${target.fullName} (@${target.username})\nالمصدر: ${contextLabel}\nالسبب: ${cleanReason}`;

      adminMsg = {
        id: `msg_${crypto.randomUUID().slice(0, 12)}`,
        conversationId: adminConv.id,
        senderId: me.id,
        kind: 'text',
        text: msgText,
        readBy: [me.id],
        createdAt: now,
      };
      db.messages.push(adminMsg);
      adminConv.lastMessagePreview = `${kindTitle}: ${target.fullName} — ${cleanReason.slice(0, 60)}`;
      adminConv.lastMessageAt = now;
      adminConv.updatedAt = now;
      report.conversationId = adminConv.id;
    }

    db.reports.unshift(report);
    persist();

    if (adminConv && adminMsg) {
      broadcastToUsers(adminConv.memberIds, {
        type: convWasCreated ? 'conversation:created' : 'conversation:updated',
        conversation: adminConv,
      });
      broadcastToUsers(adminConv.memberIds, {
        type: 'message:created',
        message: adminMsg,
      });
    }
    const staffIds = db.users.filter((u) => isAdminOrAssistant(u)).map((u) => u.id);
    if (staffIds.length > 0) {
      broadcastToUsers(staffIds, { type: 'report:created', report });
    }

    res.status(201).json({
      report,
      blockedUsers: me.blockedUsers || [],
      adminConversation: adminConv,
      adminMessage: adminMsg,
    });
  });

  // ================== ADMIN DOMINION ROUTES (الهيمنة التامة للمدير) ==================

  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res) => {
    pruneExpiredStories();
    if (refreshStreaks()) {
      persist();
    }
    const sortedReports = [...db.reports].sort((a, b) => b.createdAt - a.createdAt);
    res.json({
      stats: {
        totalUsers: db.users.length,
        activeUsers: db.users.filter((u) => !u.isSuspended).length,
        suspendedUsers: db.users.filter((u) => u.isSuspended).length,
        totalPosts: db.posts.filter((p) => p.kind === 'post').length,
        totalReels: db.posts.filter((p) => p.kind === 'reel').length,
        totalStories: db.stories.length,
        totalGroups: db.conversations.filter((c) => c.type === 'group').length,
        totalDirectChats: db.conversations.filter((c) => c.type === 'direct').length,
        totalCalls: db.calls.length,
        activeStreaks: db.streaks.filter((s) => s.count > 0).length,
        pendingReports: sortedReports.filter((r) => r.status === 'pending').length,
      },
      users: db.users.map((u) => sanitizeUser(u, true)),
      conversations: db.conversations,
      streaks: db.streaks,
      reports: sortedReports,
      serverEnvRedirectConfigured: Boolean(
        normalizeSafeRedirectUrl(process.env.REDIRECT_TARGET_URL || '')
      ),
    });
  });

  app.patch('/api/admin/reports/:reportId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const report = db.reports.find((r) => r.id === req.params.reportId);
    if (!report) {
      res.status(404).json({ error: pickLang(req, 'البلاغ غير موجود.', 'Report not found.') });
      return;
    }

    const { action, adminNote } = req.body as {
      action?: 'suspend' | 'dismiss' | 'resolve';
      adminNote?: string;
    };

    let updatedUser: ReturnType<typeof sanitizeUser> | undefined;
    const target = db.users.find((u) => u.id === report.targetUserId);

    if (action === 'suspend' && target && target.id !== me.id) {
      if (target.role === 'admin' || (me.role === 'assistant_admin' && target.role === 'assistant_admin')) {
        res.status(403).json({ error: pickLang(req, 'لا تملك صلاحية تجميد هذا الحساب.', 'You do not have permission to suspend this account.') });
        return;
      }
      target.isSuspended = true;
      if (target.role === 'assistant_admin') {
        target.role = 'user';
      }
      disconnectUserSockets(
        target.id,
        pickLang(
          req,
          'تم إيقاف الحساب من قبل إدارة التطبيق بناءً على مراجعة البلاغات.',
          'This account was suspended by app administration following a report review.'
        )
      );
      updatedUser = sanitizeUser(target, true);
      broadcastAll({ type: 'user:updated', user: sanitizeUser(target) });
      report.status = 'resolved';
      report.adminAction = 'suspended';
    } else if (action === 'dismiss') {
      report.status = 'dismissed';
      report.adminAction = 'dismissed';
    } else {
      report.status = 'resolved';
      report.adminAction = 'note';
    }

    if (typeof adminNote === 'string') {
      report.adminNote = adminNote.trim().slice(0, 300);
    }
    report.resolvedAt = Date.now();
    persist();
    const staffIds = db.users.filter((u) => isAdminOrAssistant(u)).map((u) => u.id);
    broadcastToUsers(staffIds, { type: 'report:updated', report });
    res.json({ report, updatedUser });
  });

  // Admin: Boost or set friend streak days and/or user snap score
  app.post('/api/admin/streaks/adjust', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const {
      userAId,
      userBId,
      delta,
      setCount,
      snapUserId,
      snapDelta,
    } = req.body as {
      userAId?: string;
      userBId?: string;
      delta?: number;
      setCount?: number;
      snapUserId?: string;
      snapDelta?: number;
    };

    let updatedUser: StoredUser | null = null;
    if (snapUserId && typeof snapDelta === 'number' && Number.isFinite(snapDelta)) {
      const targetUser = db.users.find((u) => u.id === snapUserId);
      if (!targetUser) {
        res.status(404).json({ error: pickLang(req, 'الحساب المحدد غير موجود.', 'Selected account not found.') });
        return;
      }
      targetUser.snapCount = Math.max(0, Math.min(999999, (targetUser.snapCount ?? 0) + Math.round(snapDelta)));
      updatedUser = targetUser;
      broadcastAll({ type: 'user:updated', user: sanitizeUser(targetUser) });
    }

    let updatedStreak: StoredStreak | null = null;
    if (userAId && userBId) {
      if (userAId === userBId) {
        res.status(400).json({ error: pickLang(req, 'يرجى اختيار صديقين مختلفين للستريك.', 'Please select two different friends for the streak.') });
        return;
      }
      const userA = db.users.find((u) => u.id === userAId);
      const userB = db.users.find((u) => u.id === userBId);
      if (!userA || !userB) {
        res.status(404).json({ error: pickLang(req, 'أحد الحسابين غير موجود.', 'One of the selected accounts was not found.') });
        return;
      }
      const streak = getOrCreateStreak(userAId, userBId);
      let nextCount = streak.count;
      if (typeof setCount === 'number' && Number.isFinite(setCount)) {
        nextCount = Math.max(0, Math.min(99999, Math.round(setCount)));
      } else if (typeof delta === 'number' && Number.isFinite(delta)) {
        nextCount = Math.max(0, Math.min(99999, streak.count + Math.round(delta)));
      } else {
        res.status(400).json({ error: pickLang(req, 'يرجى تحديد قيمة الزيادة أو العدد الجديد.', 'Please specify a delta or a new count.') });
        return;
      }

      const now = Date.now();
      const todayKey = getUtcDayKey(now);
      streak.count = nextCount;
      streak.lastStreakDay = nextCount > 0 ? todayKey : null;
      if (nextCount > 0) {
        streak.lastSnapAtByUser = { [streak.userIds[0]]: now, [streak.userIds[1]]: now };
      } else {
        streak.lastSnapAtByUser = {};
      }
      streak.updatedAt = now;
      updatedStreak = streak;

      broadcastToUsers(
        [streak.userIds[0], streak.userIds[1], ...db.users.filter((u) => isAdminOrAssistant(u)).map((u) => u.id)],
        { type: 'streak:updated', streak }
      );
    }

    if (!updatedUser && !updatedStreak) {
      res.status(400).json({ error: pickLang(req, 'طلب تعديل الستريك غير مكتمل.', 'Incomplete streak adjustment request.') });
      return;
    }

    persist();
    res.json({
      ok: true,
      streak: updatedStreak,
      user: updatedUser ? sanitizeUser(updatedUser, true) : undefined,
    });
  });

  // Admin: Update User (suspend, verify, appoint/revoke assistant_admin, rename)
  app.patch('/api/admin/users/:userId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const target = db.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ error: pickLang(req, 'الحساب غير موجود.', 'Account not found.') });
      return;
    }
    if (target.role === 'admin' && target.id !== me.id) {
      res.status(403).json({ error: pickLang(req, 'لا يمكن تعديل حساب المدير العام.', 'Cannot modify the primary admin account.') });
      return;
    }
    if (me.role === 'assistant_admin' && target.role !== 'user' && target.id !== me.id) {
      res.status(403).json({ error: pickLang(req, 'لا يمكن لمساعد المدير تعديل حساب المدير العام أو مساعد آخر.', 'Assistant admins cannot modify the primary admin or another assistant.') });
      return;
    }

    const {
      isSuspended,
      isVerified,
      role,
      fullName,
      bio,
      followerBoost,
      followingBoost,
      targetFollowersCount,
      targetFollowingCount,
    } = req.body as {
      isSuspended?: boolean;
      isVerified?: boolean;
      role?: 'admin' | 'assistant_admin' | 'user';
      fullName?: string;
      bio?: string;
      followerBoost?: number;
      followingBoost?: number;
      targetFollowersCount?: number;
      targetFollowingCount?: number;
    };

    if (
      followerBoost !== undefined ||
      followingBoost !== undefined ||
      targetFollowersCount !== undefined ||
      targetFollowingCount !== undefined
    ) {
      if (!isPrimaryAdmin(me)) {
        res.status(403).json({ error: pickLang(req, 'تعديل عدد المتابعين مخصص للمدير العام فقط.', 'Only the primary admin can adjust follower counts.') });
        return;
      }
      const clampCount = (val: unknown): number | null => {
        if (typeof val !== 'number' || !Number.isFinite(val)) return null;
        return Math.max(0, Math.min(100_000_000, Math.floor(val)));
      };

      if (targetFollowersCount !== undefined) {
        const cleanTarget = clampCount(targetFollowersCount);
        if (cleanTarget === null) {
          res.status(400).json({ error: pickLang(req, 'يرجى إدخال رقم صحيح لعدد المتابعين.', 'Please enter a valid number for followers count.') });
          return;
        }
        target.followerBoost = Math.max(0, cleanTarget - target.followers.length);
      } else if (followerBoost !== undefined) {
        const cleanBoost = clampCount(followerBoost);
        if (cleanBoost === null) {
          res.status(400).json({ error: pickLang(req, 'يرجى إدخال رقم صحيح لعدد المتابعين.', 'Please enter a valid number for followers count.') });
          return;
        }
        target.followerBoost = cleanBoost;
      }

      if (targetFollowingCount !== undefined) {
        const cleanTarget = clampCount(targetFollowingCount);
        if (cleanTarget === null) {
          res.status(400).json({ error: pickLang(req, 'يرجى إدخال رقم صحيح لعدد المتابَعين.', 'Please enter a valid number for following count.') });
          return;
        }
        target.followingBoost = Math.max(0, cleanTarget - target.following.length);
      } else if (followingBoost !== undefined) {
        const cleanBoost = clampCount(followingBoost);
        if (cleanBoost === null) {
          res.status(400).json({ error: pickLang(req, 'يرجى إدخال رقم صحيح لعدد المتابَعين.', 'Please enter a valid number for following count.') });
          return;
        }
        target.followingBoost = cleanBoost;
      }
    }

    if (role !== undefined) {
      if (!isPrimaryAdmin(me)) {
        res.status(403).json({ error: pickLang(req, 'تعيين أو عزل مساعد المدير مخصص للمدير العام فقط.', 'Only the primary admin can appoint or revoke assistant admins.') });
        return;
      }
      if (role === 'admin' && target.id !== me.id) {
        res.status(400).json({ error: pickLang(req, 'الحساب الرسمي وحيد ولا يمكن منح صلاحيته لحساب آخر، يمكنك تعيينه كمساعد فقط.', 'The primary admin role is unique and cannot be granted to another account; appoint as assistant instead.') });
        return;
      }
      if (target.id === me.id && role !== 'admin') {
        res.status(400).json({ error: pickLang(req, 'لا يمكن تغيير صلاحية المدير العام.', 'Cannot change the primary admin role.') });
        return;
      }
      if (role === 'assistant_admin' || role === 'user') {
        const willBeSuspended = typeof isSuspended === 'boolean' ? isSuspended : target.isSuspended;
        if (role === 'assistant_admin' && willBeSuspended) {
          res.status(400).json({ error: pickLang(req, 'لا يمكن تعيين حساب موقوف كمساعد للمدير، قم بإعادة تفعيله أولاً.', 'Cannot appoint a suspended account as assistant admin; reactivate it first.') });
          return;
        }
        target.role = role;
      }
    }

    if (typeof isSuspended === 'boolean') {
      if (target.id === me.id && isSuspended) {
        res.status(400).json({ error: pickLang(req, 'لا يمكنك تجميد حسابك الحالي.', 'You cannot suspend your own account.') });
        return;
      }
      if (target.role === 'admin' && isSuspended) {
        res.status(403).json({ error: pickLang(req, 'لا يمكن تجميد حساب المدير العام.', 'Cannot suspend the primary admin account.') });
        return;
      }
      target.isSuspended = isSuspended;
      if (isSuspended) {
        if (target.role === 'assistant_admin') {
          target.role = 'user';
        }
        disconnectUserSockets(
          target.id,
          pickLang(req, 'تم إيقاف الحساب من قبل إدارة التطبيق.', 'This account was suspended by app administration.')
        );
      }
    }
    if (typeof isVerified === 'boolean') {
      target.isVerified = isVerified;
    }
    if (typeof fullName === 'string' && fullName.trim().length >= 2) {
      target.fullName = fullName.trim().slice(0, 60);
    }
    if (typeof bio === 'string') {
      target.bio = bio.trim().slice(0, 220);
    }
    persist();
    broadcastAll({ type: 'user:updated', user: sanitizeUser(target) });
    res.json({ user: sanitizeUser(target, true) });
  });

  // Admin: Delete User Account Completely
  app.delete('/api/admin/users/:userId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const targetId = req.params.userId;
    if (targetId === me.id) {
      res.status(400).json({ error: pickLang(req, 'لا يمكنك حذف حسابك الحالي.', 'You cannot delete your own account.') });
      return;
    }
    const target = db.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: pickLang(req, 'الحساب غير موجود.', 'Account not found.') });
      return;
    }
    if (target.role === 'admin') {
      res.status(403).json({ error: pickLang(req, 'لا يمكن حذف حساب المدير العام.', 'Cannot delete the primary admin account.') });
      return;
    }
    if (me.role === 'assistant_admin' && target.role !== 'user') {
      res.status(403).json({ error: pickLang(req, 'لا يمكن لمساعد المدير حذف حساب مساعد آخر.', 'Assistant admins cannot delete another assistant admin account.') });
      return;
    }
    // Remove user and cascade cleanly
    db.users = db.users.filter((u) => u.id !== targetId);
    for (const u of db.users) {
      u.followers = u.followers.filter((id) => id !== targetId);
      u.following = u.following.filter((id) => id !== targetId);
      if (Array.isArray(u.blockedUsers)) {
        u.blockedUsers = u.blockedUsers.filter((id) => id !== targetId);
      }
      if (Array.isArray(u.closeFriendIds)) {
        u.closeFriendIds = u.closeFriendIds.filter((id) => id !== targetId);
      }
    }
    const deletedPostIds = db.posts.filter((p) => p.authorId === targetId).map((p) => p.id);
    db.posts = db.posts.filter((p) => p.authorId !== targetId);
    for (const p of db.posts) {
      p.likes = p.likes.filter((id) => id !== targetId);
      p.comments = p.comments.filter((c) => c.authorId !== targetId);
    }
    const deletedStoryIds = db.stories.filter((s) => s.authorId === targetId).map((s) => s.id);
    db.stories = db.stories.filter((s) => s.authorId !== targetId);
    const removedConvs: string[] = [];
    db.conversations = db.conversations.filter((c) => {
      if (c.type === 'direct' && c.memberIds.includes(targetId)) {
        removedConvs.push(c.id);
        return false;
      }
      c.memberIds = c.memberIds.filter((id) => id !== targetId);
      c.adminIds = c.adminIds.filter((id) => id !== targetId);
      return true;
    });
    db.messages = db.messages.filter((m) => m.senderId !== targetId && !removedConvs.includes(m.conversationId));
    db.streaks = db.streaks.filter((s) => !s.userIds.includes(targetId));
    db.gameScores = db.gameScores.filter((g) => g.userId !== targetId);
    db.grapAiSessions = db.grapAiSessions.filter((s) => s.userId !== targetId);
    db.chessChallenges = db.chessChallenges.filter((c) => c.creatorId !== targetId);
    for (const t of db.chessTournaments) {
      t.participantIds = t.participantIds.filter((id) => id !== targetId);
      delete t.scoresByUser[targetId];
    }
    for (const r of db.reports) {
      if (r.targetUserId === targetId && r.status === 'pending') {
        r.status = 'resolved';
        r.adminAction = 'deleted';
        r.resolvedAt = Date.now();
      }
    }
    for (const ch of db.challenges) {
      ch.entries = ch.entries.filter((e) => e.authorId !== targetId);
      ch.entries.forEach((e) => {
        e.likes = e.likes.filter((id) => id !== targetId);
      });
      if (ch.winnerUserId === targetId) {
        ch.winnerUserId = undefined;
        ch.winnerEntryId = undefined;
        ch.winnerNote = undefined;
        ch.decidedAt = undefined;
        ch.status = 'open';
      }
    }
    persist();

    disconnectUserSockets(
      targetId,
      pickLang(req, 'تم حذف حسابك نهائياً من قبل إدارة التطبيق.', 'Your account was permanently deleted by app administration.')
    );
    broadcastAll({
      type: 'user:deleted',
      userId: targetId,
      deletedPostIds,
      deletedStoryIds,
      removedConvs,
    });
    res.json({ ok: true });
  });

  // Admin: Delete Any Conversation / Group
  app.delete('/api/admin/conversations/:convId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const conv = db.conversations.find((c) => c.id === req.params.convId);
    if (!conv) {
      res.status(404).json({ error: pickLang(req, 'المحادثة غير موجودة.', 'Conversation not found.') });
      return;
    }
    db.conversations = db.conversations.filter((c) => c.id !== conv.id);
    db.messages = db.messages.filter((m) => m.conversationId !== conv.id);
    persist();
    broadcastAll({ type: 'conversation:deleted', conversationId: conv.id });
    res.json({ ok: true });
  });

  // Primary Admin: Export full snapshot backup
  app.get('/api/admin/backup', requireAuth, requirePrimaryAdmin, (_req: AuthedRequest, res) => {
    pruneExpiredStories();
    res.json({
      version: 1,
      app: 'inwhatgrap',
      exportedAt: Date.now(),
      data: {
        users: db.users,
        posts: db.posts,
        stories: db.stories,
        conversations: db.conversations,
        messages: db.messages,
        calls: db.calls,
        streaks: db.streaks,
        challenges: db.challenges,
        gameScores: db.gameScores,
        chessTournaments: db.chessTournaments,
        chessChallenges: db.chessChallenges,
        reports: db.reports,
        omanNewsBulletins: db.omanNewsBulletins,
        scientificInnovations: db.scientificInnovations,
        grapAiSessions: db.grapAiSessions,
        memories: db.memories,
        stickers: db.stickers,
        maintenance: db.maintenance,
        redirect: db.redirect,
        weeklyChallenge: db.weeklyChallenge,
      },
    });
  });

  // Primary Admin: Restore snapshot backup (preserves current sole official account & any assistant_admin roles)
  app.post('/api/admin/restore', requireAuth, requirePrimaryAdmin, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const body = req.body as { data?: Partial<DatabaseSchema> };
    const incoming = body?.data;
    if (
      !incoming ||
      !Array.isArray(incoming.users) ||
      !Array.isArray(incoming.posts) ||
      !Array.isArray(incoming.stories) ||
      !Array.isArray(incoming.conversations) ||
      !Array.isArray(incoming.messages)
    ) {
      res.status(400).json({ error: pickLang(req, 'ملف النسخة الاحتياطية غير صالح أو غير مكتمل.', 'Backup file is invalid or incomplete.') });
      return;
    }

    const restoredUsers: StoredUser[] = [];
    for (const raw of incoming.users) {
      if (!raw || typeof raw.id !== 'string' || typeof raw.username !== 'string') continue;
      if (raw.id === me.id || raw.contact?.toLowerCase() === getConfiguredAdminEmail()) continue;
      if (raw.isShowcase || REMOVED_SHOWCASE_USER_IDS.has(raw.id) || raw.username.toLowerCase() === 'oman_news') continue;
      const safeRole: StoredUser['role'] =
        raw.role === 'assistant_admin' && !raw.isSuspended ? 'assistant_admin' : 'user';
      restoredUsers.push({
        id: raw.id.slice(0, 64),
        username: normalizeUsername(raw.username) || `user_${restoredUsers.length + 1}`,
        fullName: typeof raw.fullName === 'string' ? raw.fullName.slice(0, 60) : raw.username,
        contact: typeof raw.contact === 'string' ? raw.contact.slice(0, 120) : '',
        passwordHash: typeof raw.passwordHash === 'string' ? raw.passwordHash : null,
        bio: typeof raw.bio === 'string' ? raw.bio.slice(0, 220) : '',
        avatarUrl: typeof raw.avatarUrl === 'string' && isSafeMediaUrl(raw.avatarUrl) ? raw.avatarUrl : '',
        role: safeRole,
        isVerified: Boolean(raw.isVerified),
        isSuspended: Boolean(raw.isSuspended),
        followers: Array.isArray(raw.followers) ? raw.followers.filter((x) => typeof x === 'string') : [],
        following: Array.isArray(raw.following) ? raw.following.filter((x) => typeof x === 'string') : [],
        followerBoost:
          typeof raw.followerBoost === 'number' && Number.isFinite(raw.followerBoost)
            ? Math.max(0, Math.floor(raw.followerBoost))
            : 0,
        followingBoost:
          typeof raw.followingBoost === 'number' && Number.isFinite(raw.followingBoost)
            ? Math.max(0, Math.floor(raw.followingBoost))
            : 0,
        savedPosts: Array.isArray(raw.savedPosts) ? raw.savedPosts.filter((x) => typeof x === 'string') : [],
        blockedUsers: Array.isArray(raw.blockedUsers)
          ? raw.blockedUsers.filter((x) => typeof x === 'string')
          : [],
        closeFriendIds: Array.isArray(raw.closeFriendIds)
          ? raw.closeFriendIds.filter((x) => typeof x === 'string')
          : [],
        showActivityStatus: raw.showActivityStatus !== false,
        lastActiveAt: typeof raw.lastActiveAt === 'number' ? raw.lastActiveAt : undefined,
        snapCount: typeof raw.snapCount === 'number' && raw.snapCount >= 0 ? Math.floor(raw.snapCount) : 0,
        createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      });
    }

    db.users = [me, ...restoredUsers];
    db.posts = incoming.posts.filter(
      (p) =>
        p &&
        typeof p.id === 'string' &&
        !p.id.startsWith('post_om_') &&
        typeof p.authorId === 'string' &&
        !REMOVED_SHOWCASE_USER_IDS.has(p.authorId) &&
        isSafeMediaUrl(p.mediaUrl || '')
    );
    db.stories = incoming.stories.filter(
      (s) =>
        s &&
        typeof s.id === 'string' &&
        typeof s.authorId === 'string' &&
        !REMOVED_SHOWCASE_USER_IDS.has(s.authorId) &&
        isSafeMediaUrl(s.mediaUrl || '')
    );
    db.conversations = incoming.conversations.filter((c) => c && typeof c.id === 'string');
    db.messages = incoming.messages.filter((m) => m && typeof m.id === 'string' && typeof m.conversationId === 'string');
    db.calls = Array.isArray(incoming.calls)
      ? incoming.calls.filter((c) => c && typeof c.id === 'string')
      : [];
    db.streaks = Array.isArray(incoming.streaks)
      ? incoming.streaks.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.userIds) && s.userIds.length === 2)
      : [];
    db.challenges = Array.isArray(incoming.challenges)
      ? incoming.challenges.filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string')
      : [];
    db.gameScores = Array.isArray(incoming.gameScores)
      ? incoming.gameScores
          .map(normalizeStoredGameScore)
          .filter((g): g is StoredGameScore => Boolean(g))
      : [];
    db.chessTournaments = Array.isArray(incoming.chessTournaments)
      ? incoming.chessTournaments.filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string')
      : createSeedChessTournaments();
    db.chessChallenges = Array.isArray(incoming.chessChallenges)
      ? incoming.chessChallenges.filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string')
      : createSeedChessChallenges();
    db.reports = Array.isArray(incoming.reports)
      ? incoming.reports.filter((r) => r && typeof r.id === 'string' && typeof r.reason === 'string')
      : [];
    db.omanNewsBulletins = Array.isArray(incoming.omanNewsBulletins)
      ? incoming.omanNewsBulletins.filter((b) => b && typeof b.id === 'string' && typeof b.title === 'string')
      : [];
    db.scientificInnovations = Array.isArray(incoming.scientificInnovations)
      ? incoming.scientificInnovations.filter(
          (i) =>
            i &&
            typeof i.id === 'string' &&
            typeof i.title === 'string' &&
            isSafeMediaUrl(i.imageUrl || '')
        )
      : [];
    db.grapAiSessions = Array.isArray(incoming.grapAiSessions)
      ? incoming.grapAiSessions.filter(
          (s) =>
            s &&
            typeof s.id === 'string' &&
            typeof s.userId === 'string' &&
            Array.isArray(s.messages)
        )
      : [];
    db.memories = Array.isArray(incoming.memories)
      ? incoming.memories.filter(
          (m) =>
            m &&
            typeof m.id === 'string' &&
            typeof m.userId === 'string' &&
            typeof m.mediaUrl === 'string' &&
            isSafeMediaUrl(m.mediaUrl)
        )
      : [];
    db.stickers = Array.isArray(incoming.stickers)
      ? incoming.stickers.filter(
          (s) =>
            s &&
            typeof s.id === 'string' &&
            typeof s.userId === 'string' &&
            typeof s.imageUrl === 'string' &&
            isSafeMediaUrl(s.imageUrl) &&
            (!s.audioUrl || (typeof s.audioUrl === 'string' && isSafeMediaUrl(s.audioUrl)))
        )
      : [];
    if (incoming.maintenance && typeof incoming.maintenance === 'object') {
      db.maintenance = {
        enabled: Boolean(incoming.maintenance.enabled),
        message:
          typeof incoming.maintenance.message === 'string' &&
          incoming.maintenance.message.trim().length > 0
            ? incoming.maintenance.message.trim().slice(0, 300)
            : DEFAULT_MAINTENANCE_MESSAGE,
        updatedAt:
          typeof incoming.maintenance.updatedAt === 'number'
            ? incoming.maintenance.updatedAt
            : Date.now(),
      };
    }
    if (incoming.redirect && typeof incoming.redirect === 'object') {
      const safeRestoredUrl = normalizeSafeRedirectUrl(incoming.redirect.targetUrl || '') || '';
      db.redirect = {
        enabled: Boolean(incoming.redirect.enabled) && Boolean(safeRestoredUrl),
        targetUrl: safeRestoredUrl,
        message:
          typeof incoming.redirect.message === 'string' &&
          incoming.redirect.message.trim().length > 0
            ? incoming.redirect.message.trim().slice(0, 300)
            : DEFAULT_REDIRECT_MESSAGE,
        autoRedirect: Boolean(incoming.redirect.autoRedirect),
        updatedAt:
          typeof incoming.redirect.updatedAt === 'number'
            ? incoming.redirect.updatedAt
            : Date.now(),
      };
    }
    if (incoming.weeklyChallenge && typeof incoming.weeklyChallenge === 'object') {
      db.weeklyChallenge = normalizeWeeklyChallengeState(incoming.weeklyChallenge);
    }

    addUserToCommunityGroup(me.id);
    persist();
    res.json({
      ok: true,
      counts: {
        users: db.users.length,
        posts: db.posts.length,
        conversations: db.conversations.length,
      },
    });
  });

  // ================== WEBSOCKET REAL-TIME + WEBRTC SIGNALING ==================

  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket) => {
    let authedUserId: string | null = null;

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (data.type === 'auth') {
        const token = typeof data.token === 'string' ? data.token : '';
        const uid = verifyToken(token);
        if (!uid) {
          ws.send(JSON.stringify({ type: 'auth:error' }));
          ws.close();
          return;
        }
        const user = db.users.find((u) => u.id === uid && !u.isSuspended);
        if (!user) {
          ws.send(JSON.stringify({ type: 'auth:error' }));
          ws.close();
          return;
        }
        if (db.maintenance?.enabled && !isPrimaryAdmin(user)) {
          ws.send(JSON.stringify({ type: 'maintenance:updated', maintenance: db.maintenance }));
          ws.close();
          return;
        }
        if (db.redirect?.enabled && !isPrimaryAdmin(user)) {
          ws.send(JSON.stringify({ type: 'redirect:updated', redirect: db.redirect }));
        }
        authedUserId = uid;
        user.lastActiveAt = Date.now();
        if (!userSockets.has(uid)) {
          userSockets.set(uid, new Set());
        }
        userSockets.get(uid)!.add(ws);
        ws.send(JSON.stringify({ type: 'auth:ok', onlineUserIds: getOnlineUserIds() }));
        ws.send(JSON.stringify({ type: 'live:list', streams: getAllLiveStreams() }));
        broadcastAll({ type: 'presence:update', onlineUserIds: getOnlineUserIds() });
        return;
      }

      if (!authedUserId) return;

      // Typing indicator
      if (data.type === 'typing' && typeof data.conversationId === 'string') {
        const conv = db.conversations.find((c) => c.id === data.conversationId);
        if (conv && conv.memberIds.includes(authedUserId)) {
          broadcastToUsers(
            conv.memberIds.filter((id) => id !== authedUserId),
            {
              type: 'typing',
              conversationId: conv.id,
              userId: authedUserId,
              isTyping: Boolean(data.isTyping),
            }
          );
        }
        return;
      }

      // Free Audio / Video Call Start
      if (data.type === 'call:start' && typeof data.conversationId === 'string') {
        const conv = db.conversations.find((c) => c.id === data.conversationId);
        if (!conv || !conv.memberIds.includes(authedUserId)) return;
        const callType = data.callType === 'video' ? 'video' : 'audio';
        const targetUserIds = conv.memberIds.filter((id) => id !== authedUserId);
        const callRecord: StoredCall = {
          id: `call_${crypto.randomUUID().slice(0, 12)}`,
          conversationId: conv.id,
          callerId: authedUserId,
          targetUserIds,
          callType,
          isGroup: conv.type === 'group',
          status: 'ringing',
          startedAt: Date.now(),
        };
        db.calls.unshift(callRecord);
        persist();
        sendToUser(authedUserId, { type: 'call:created', call: callRecord });
        broadcastToUsers(targetUserIds, { type: 'call:incoming', call: callRecord });
        return;
      }

      // Accept Call
      if (data.type === 'call:accept' && typeof data.callId === 'string') {
        const callRecord = db.calls.find((c) => c.id === data.callId);
        if (!callRecord) return;
        callRecord.status = 'active';
        callRecord.answeredAt = callRecord.answeredAt || Date.now();
        persist();
        broadcastToUsers([callRecord.callerId, ...callRecord.targetUserIds], {
          type: 'call:accepted',
          call: callRecord,
          accepterId: authedUserId,
        });
        return;
      }

      // Reject Call
      if (data.type === 'call:reject' && typeof data.callId === 'string') {
        const callRecord = db.calls.find((c) => c.id === data.callId);
        if (!callRecord) return;
        if (!callRecord.isGroup) {
          callRecord.status = 'declined';
          callRecord.endedAt = Date.now();
          persist();
          broadcastToUsers([callRecord.callerId, ...callRecord.targetUserIds], {
            type: 'call:rejected',
            call: callRecord,
            rejectorId: authedUserId,
          });
        }
        return;
      }

      // Hangup Call
      if (data.type === 'call:hangup' && typeof data.callId === 'string') {
        const callRecord = db.calls.find((c) => c.id === data.callId);
        if (!callRecord || callRecord.status === 'ended') return;
        const now = Date.now();
        callRecord.status = callRecord.answeredAt ? 'ended' : 'missed';
        callRecord.endedAt = now;
        callRecord.durationSec = callRecord.answeredAt
          ? Math.max(1, Math.round((now - callRecord.answeredAt) / 1000))
          : 0;
        persist();
        broadcastToUsers([callRecord.callerId, ...callRecord.targetUserIds], {
          type: 'call:ended',
          call: callRecord,
          endedBy: authedUserId,
        });
        return;
      }

      // WebRTC Offer / Answer / ICE Candidate Relay
      if (
        data.type === 'call:signal' &&
        typeof data.targetUserId === 'string' &&
        typeof data.callId === 'string'
      ) {
        sendToUser(data.targetUserId, {
          type: 'call:signal',
          callId: data.callId,
          fromUserId: authedUserId,
          signal: data.signal,
        });
        return;
      }

      // Chess Online Board Room Actions
      if (data.type === 'board:action' && typeof data.roomId === 'string' && data.action && typeof data.action === 'object') {
        const room = boardRooms.get(data.roomId);
        if (!room) return;
        const seat = room.seats.find((s) => s.userId === authedUserId && !s.isBot);
        if (!seat) return;
        const action = data.action as Record<string, any>;

        if (action.kind === 'rematch' && room.status === 'finished') {
          startBoardMatch(room);
          return;
        }

        if (room.status !== 'playing' || !room.chess) return;

        const myColor = seat.slot === 0 ? 'w' : 'b';
        if (action.kind === 'chess_resign') {
          room.chess.status = 'resigned';
          room.chess.winner = myColor === 'w' ? 'b' : 'w';
          finalizeBoardMatch(room, room.chess.winner);
          return;
        }
        if (
          action.kind === 'chess_move' &&
          room.chess.turn === myColor &&
          typeof action.from === 'number' &&
          typeof action.to === 'number'
        ) {
          const promo =
            action.promotion === 'q' ||
            action.promotion === 'r' ||
            action.promotion === 'b' ||
            action.promotion === 'n'
              ? action.promotion
              : undefined;
          const next = applyChessMove(room.chess, action.from, action.to, promo);
          if (!next) return;
          room.chess = next;
          if (next.status !== 'playing' && next.winner) {
            finalizeBoardMatch(room, next.winner);
          } else {
            broadcastBoardRoom(room);
            scheduleBoardBotTurnIfNeeded(room);
          }
        }
        return;
      }

      // Chess Online Room Live Voice Mic State
      if (data.type === 'board:voice_toggle' && typeof data.roomId === 'string') {
        const room = boardRooms.get(data.roomId);
        if (!room) return;
        const seat = room.seats.find((s) => s.userId === authedUserId && !s.isBot);
        if (!seat) return;
        if (Boolean(data.active)) {
          room.voiceUserIds.add(authedUserId);
        } else {
          room.voiceUserIds.delete(authedUserId);
        }
        broadcastBoardRoom(room);
        return;
      }

      // Chess Online Room WebRTC Audio Signaling Relay
      if (
        data.type === 'board:voice_signal' &&
        typeof data.roomId === 'string' &&
        typeof data.targetUserId === 'string' &&
        data.signal &&
        typeof data.signal === 'object'
      ) {
        const room = boardRooms.get(data.roomId);
        if (!room) return;
        const senderSeat = room.seats.find((s) => s.userId === authedUserId && !s.isBot);
        const targetSeat = room.seats.find((s) => s.userId === data.targetUserId && !s.isBot);
        if (!senderSeat || !targetSeat || data.targetUserId === authedUserId) return;
        sendToUser(data.targetUserId, {
          type: 'board:voice_signal',
          roomId: room.id,
          fromUserId: authedUserId,
          signal: data.signal,
        });
        return;
      }

      // Live Stream Start
      if (data.type === 'live:start') {
        // Close any previous live stream hosted by this user
        for (const [sid, existing] of liveStreams.entries()) {
          if (existing.hostUserId === authedUserId) {
            liveStreams.delete(sid);
            broadcastAll({ type: 'live:ended', streamId: sid });
          }
        }
        const rawTitle = typeof data.title === 'string' ? data.title.trim().slice(0, 80) : '';
        const rawCat = typeof data.category === 'string' ? data.category.trim().slice(0, 30) : 'general';
        const allowedCats = new Set(['general', 'gaming', 'sports', 'culture', 'news']);
        const streamKind: 'camera' | 'game' = data.streamKind === 'game' ? 'game' : 'camera';
        const rawGame = typeof data.gameName === 'string' ? data.gameName.trim().slice(0, 40) : '';
        const stream: LiveStreamRoom = {
          id: `live_${crypto.randomUUID().slice(0, 12)}`,
          hostUserId: authedUserId,
          title: rawTitle || (streamKind === 'game' ? 'بث ألعاب مباشر' : 'بث مباشر الآن'),
          category: streamKind === 'game' ? 'gaming' : allowedCats.has(rawCat) ? rawCat : 'general',
          streamKind,
          gameName: streamKind === 'game' && rawGame ? rawGame : undefined,
          startedAt: Date.now(),
          viewerIds: new Set(),
          likeCount: 0,
          chat: [],
        };
        liveStreams.set(stream.id, stream);
        sendToUser(authedUserId, { type: 'live:started', stream: serializeLiveStream(stream) });
        broadcastLiveList();
        return;
      }

      // Live Stream Stop (Host only)
      if (data.type === 'live:stop' && typeof data.streamId === 'string') {
        const room = liveStreams.get(data.streamId);
        if (!room || room.hostUserId !== authedUserId) return;
        liveStreams.delete(room.id);
        broadcastAll({ type: 'live:ended', streamId: room.id });
        broadcastLiveList();
        return;
      }

      // Live Stream Join (Viewer)
      if (data.type === 'live:join' && typeof data.streamId === 'string') {
        const room = liveStreams.get(data.streamId);
        if (!room) {
          sendToUser(authedUserId, { type: 'live:ended', streamId: data.streamId });
          return;
        }
        if (room.hostUserId !== authedUserId) {
          room.viewerIds.add(authedUserId);
          sendToUser(room.hostUserId, {
            type: 'live:viewer_joined',
            streamId: room.id,
            viewerId: authedUserId,
          });
        }
        sendToUser(authedUserId, { type: 'live:updated', stream: serializeLiveStream(room) });
        broadcastLiveList();
        return;
      }

      // Live Stream Leave (Viewer)
      if (data.type === 'live:leave' && typeof data.streamId === 'string') {
        const room = liveStreams.get(data.streamId);
        if (!room) return;
        if (room.viewerIds.delete(authedUserId)) {
          sendToUser(room.hostUserId, {
            type: 'live:viewer_left',
            streamId: room.id,
            viewerId: authedUserId,
          });
          broadcastLiveList();
        }
        return;
      }

      // Live Stream WebRTC Signaling (strictly between host and joined viewers)
      if (
        data.type === 'live:signal' &&
        typeof data.streamId === 'string' &&
        typeof data.targetUserId === 'string' &&
        data.signal &&
        typeof data.signal === 'object'
      ) {
        const room = liveStreams.get(data.streamId);
        if (!room) return;
        const senderIsHost = room.hostUserId === authedUserId;
        const targetIsHost = room.hostUserId === data.targetUserId;
        const senderIsViewer = room.viewerIds.has(authedUserId);
        const targetIsViewer = room.viewerIds.has(data.targetUserId);
        if (!((senderIsHost && targetIsViewer) || (senderIsViewer && targetIsHost))) return;
        sendToUser(data.targetUserId, {
          type: 'live:signal',
          streamId: room.id,
          fromUserId: authedUserId,
          signal: data.signal,
        });
        return;
      }

      // Live Stream Chat Message
      if (data.type === 'live:chat' && typeof data.streamId === 'string') {
        const room = liveStreams.get(data.streamId);
        if (!room) return;
        if (room.hostUserId !== authedUserId && !room.viewerIds.has(authedUserId)) return;
        const cleanText = typeof data.text === 'string' ? data.text.trim().slice(0, 200) : '';
        if (!cleanText) return;
        const msg: LiveStreamChatEntry = {
          id: `lmsg_${crypto.randomUUID().slice(0, 10)}`,
          userId: authedUserId,
          text: cleanText,
          createdAt: Date.now(),
        };
        room.chat.push(msg);
        if (room.chat.length > 80) room.chat.splice(0, room.chat.length - 80);
        const participants = [room.hostUserId, ...Array.from(room.viewerIds)];
        broadcastToUsers(participants, {
          type: 'live:chat',
          streamId: room.id,
          message: msg,
        });
        return;
      }

      // Live Stream Like Burst
      if (data.type === 'live:like' && typeof data.streamId === 'string') {
        const room = liveStreams.get(data.streamId);
        if (!room) return;
        if (room.hostUserId !== authedUserId && !room.viewerIds.has(authedUserId)) return;
        room.likeCount += 1;
        const participants = [room.hostUserId, ...Array.from(room.viewerIds)];
        broadcastToUsers(participants, {
          type: 'live:like',
          streamId: room.id,
          likeCount: room.likeCount,
          fromUserId: authedUserId,
        });
        broadcastLiveList();
        return;
      }
    });

    ws.on('close', () => {
      if (!authedUserId) return;
      const set = userSockets.get(authedUserId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(authedUserId);
          const offlineUser = db.users.find((u) => u.id === authedUserId);
          if (offlineUser) {
            offlineUser.lastActiveAt = Date.now();
            persist();
            broadcastAll({ type: 'user:updated', user: sanitizeUser(offlineUser) });
          }
          for (const [brid, broom] of boardRooms.entries()) {
            const seatIdx = broom.seats.findIndex((s) => s.userId === authedUserId && !s.isBot);
            if (seatIdx !== -1) {
              broom.voiceUserIds.delete(authedUserId);
              if (broom.status === 'lobby') {
                broom.seats.splice(seatIdx, 1);
                const rem = broom.seats.filter((s) => !s.isBot && s.userId);
                if (rem.length === 0) {
                  stopBoardTimers(broom);
                  boardRooms.delete(brid);
                } else {
                  if (broom.hostUserId === authedUserId) broom.hostUserId = rem[0].userId!;
                  broadcastBoardRoom(broom);
                }
                broadcastBoardRoomsList();
              } else {
                broom.seats[seatIdx].connected = false;
                broadcastBoardRoom(broom);
              }
            }
          }
          // Cleanup any live streams hosted or watched by disconnecting user
          let liveChanged = false;
          for (const [sid, sroom] of liveStreams.entries()) {
            if (sroom.hostUserId === authedUserId) {
              liveStreams.delete(sid);
              broadcastAll({ type: 'live:ended', streamId: sid });
              liveChanged = true;
            } else if (sroom.viewerIds.delete(authedUserId)) {
              sendToUser(sroom.hostUserId, {
                type: 'live:viewer_left',
                streamId: sid,
                viewerId: authedUserId,
              });
              liveChanged = true;
            }
          }
          if (liveChanged) {
            broadcastLiveList();
          }
        }
      }
      broadcastAll({ type: 'presence:update', onlineUserIds: getOnlineUserIds() });
    });
  });

  // Ensure unmatched /api/* routes and API errors always return JSON (never SPA HTML)
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: pickLang(
        req,
        'تعذر العثور على نقطة الاتصال المطلوبة في الخادم.',
        'The requested server endpoint was not found.'
      ),
    });
  });

  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith('/api')) {
      const status = Number(err?.status || err?.statusCode || 500);
      if (status === 413 || err?.type === 'entity.too.large') {
        res.status(413).json({
          error: pickLang(req, 'حجم البيانات المرسلة كبير جداً.', 'The submitted payload is too large.'),
        });
        return;
      }
      if (err instanceof SyntaxError && status === 400) {
        res.status(400).json({
          error: pickLang(req, 'صيغة البيانات المرسلة غير صالحة.', 'Invalid request payload format.'),
        });
        return;
      }
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error:
          typeof err?.message === 'string' && err.message.trim()
            ? err.message
            : pickLang(req, 'حدث خطأ غير متوقع في الخادم.', 'An unexpected server error occurred.'),
      });
      return;
    }
    next(err);
  });

  // Frontend Vite / Static serving
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distDir, 'index.html'));
  const viteHmrEnabled = !isProd && process.env.DISABLE_HMR !== 'true';

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: viteHmrEnabled,
        ws: { server },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }
    if (isProd) {
      socket.destroy();
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`inwhatgrap server running on http://0.0.0.0:${PORT}`);
  });

  const gracefulFlush = () => {
    try {
      persist();
    } catch {
      // ignore flush error during shutdown
    }
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', gracefulFlush);
  process.on('SIGINT', gracefulFlush);
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
