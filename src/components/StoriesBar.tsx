import React from 'react';
import { Camera, Plus, Star } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { StoryItem, User } from '../types';
import { formatUserActivityText } from '../utils/api';
import { Avatar } from './Avatar';

interface StoriesBarProps {
  me: User;
  users: User[];
  stories: StoryItem[];
  onlineUserIds: string[];
  onCreateStory: () => void;
  onOpenStoryGroup: (authorId: string) => void;
  onManageCloseFriends?: () => void;
  onOpenSnapCamera?: (initialView?: 'camera' | 'memories') => void;
  memoriesCount?: number;
}

export const StoriesBar: React.FC<StoriesBarProps> = ({
  me,
  users,
  stories,
  onlineUserIds,
  onCreateStory,
  onOpenStoryGroup,
  onManageCloseFriends,
  onOpenSnapCamera,
  memoriesCount = 0,
}) => {
  const { language, tr } = useLanguage();
  // Group stories by author
  const authorStoriesMap = new Map<string, StoryItem[]>();
  for (const s of stories) {
    if (!authorStoriesMap.has(s.authorId)) {
      authorStoriesMap.set(s.authorId, []);
    }
    authorStoriesMap.get(s.authorId)!.push(s);
  }

  const myStories = authorStoriesMap.get(me.id) || [];
  const otherAuthorIds = Array.from(authorStoriesMap.keys()).filter((id) => id !== me.id);
  const myHasCloseFriends = myStories.some((s) => s.audience === 'close_friends');

  return (
    <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 space-y-2.5">
      {onManageCloseFriends && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
            {tr('القصص (24 ساعة)', 'Stories (24h)')}
          </span>
          <button
            type="button"
            onClick={onManageCloseFriends}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition"
          >
            <Star className="w-3 h-3 fill-emerald-500 text-emerald-500" />
            <span>
              {tr('الأصدقاء المقربون', 'Close Friends')} ({me.closeFriendIds?.length || 0})
            </span>
          </button>
        </div>
      )}

      <div className="flex items-center gap-4 overflow-x-auto no-scrollbar pb-1">
        {/* My Story / Add Story */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="relative">
            <Avatar
              src={me.avatarUrl}
              name={me.fullName}
              size="lg"
              hasStory={myStories.length > 0}
              storySeen={myStories.length > 0 && myStories.every((s) => s.viewers.includes(me.id))}
              isCloseFriendsStory={myHasCloseFriends}
              onClick={() => {
                if (myStories.length > 0) {
                  onOpenStoryGroup(me.id);
                } else {
                  onCreateStory();
                }
              }}
            />
            <button
              type="button"
              onClick={onCreateStory}
              aria-label={tr('إضافة قصة جديدة', 'Add new story')}
              className="absolute -bottom-0.5 -end-0.5 w-6 h-6 rounded-full bg-emerald-600 text-white border-2 border-white dark:border-zinc-900 flex items-center justify-center hover:bg-emerald-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="text-xs font-medium text-slate-700 dark:text-zinc-300 max-w-[68px] truncate">
            {tr('قصتك', 'Your story')}
          </span>
        </div>

        {/* Snap Camera & Private Memories Shortcut */}
        {onOpenSnapCamera && (
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenSnapCamera('camera')}
              aria-label={tr('كاميرا الفلاتر والذكريات', 'Snap Filters & Memories')}
              className="relative w-14 h-14 rounded-full bg-gradient-to-br from-amber-400 via-yellow-400 to-rose-500 p-[2.5px] shadow-sm hover:scale-[1.03] transition-transform"
            >
              <span className="w-full h-full rounded-full bg-zinc-950 text-amber-300 flex items-center justify-center">
                <Camera className="w-6 h-6" />
              </span>
              {memoriesCount > 0 && (
                <span className="absolute -bottom-0.5 -end-0.5 min-w-[20px] h-5 px-1 rounded-full bg-amber-400 text-zinc-950 border-2 border-white dark:border-zinc-900 text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                  {memoriesCount}
                </span>
              )}
            </button>
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 max-w-[74px] truncate">
              {tr('فلاتر سناب', 'Snap Cam')}
            </span>
          </div>
        )}

        {/* Other users' stories */}
        {otherAuthorIds.map((authorId) => {
          const author = users.find((u) => u.id === authorId);
          if (!author) return null;
          const userStories = authorStoriesMap.get(authorId) || [];
          const allSeen = userStories.every((s) => s.viewers.includes(me.id));
          const hasUnseenCloseFriends = userStories.some(
            (s) => s.audience === 'close_friends' && !s.viewers.includes(me.id)
          );
          const anyCloseFriends = userStories.some((s) => s.audience === 'close_friends');
          const activity = formatUserActivityText(author, onlineUserIds, language);
          return (
            <button
              key={authorId}
              type="button"
              onClick={() => onOpenStoryGroup(authorId)}
              className="flex flex-col items-center gap-1.5 shrink-0 group"
            >
              <Avatar
                src={author.avatarUrl}
                name={author.fullName}
                size="lg"
                hasStory
                storySeen={allSeen}
                isCloseFriendsStory={hasUnseenCloseFriends || (!allSeen && anyCloseFriends)}
                isOnline={activity.isOnline}
              />
              <span className="text-xs font-medium text-slate-700 dark:text-zinc-300 max-w-[68px] truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                {author.fullName.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
