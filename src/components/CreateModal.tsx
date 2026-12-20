import React, { useState } from 'react';
import { Camera, Film, Globe, Image as ImageIcon, Loader2, Sparkles, Star, Type, Upload, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { apiRequest, uploadMediaFile } from '../utils/api';
import type { PostItem, StoryItem } from '../types';

export type CreateKind = 'post' | 'reel' | 'story';

interface CreateModalProps {
  initialKind: CreateKind;
  closeFriendsCount?: number;
  onOpenCloseFriendsManager?: () => void;
  onOpenSnapCamera?: (initialView?: 'camera' | 'memories') => void;
  onClose: () => void;
  onCreatedPost: (post: PostItem, snapCount?: number) => void;
  onCreatedStory: (story: StoryItem, snapCount?: number) => void;
}

const THEMES = [
  { id: 'emerald-coral', arLabel: 'زمردي × مرجاني', enLabel: 'Emerald × Coral', className: 'bg-gradient-to-br from-emerald-600 via-teal-700 to-rose-600' },
  { id: 'midnight-amber', arLabel: 'ليلي × ذهبي', enLabel: 'Midnight × Amber', className: 'bg-gradient-to-br from-zinc-900 via-slate-800 to-amber-700' },
  { id: 'rose-indigo', arLabel: 'وردي × نيلي', enLabel: 'Rose × Indigo', className: 'bg-gradient-to-br from-rose-600 via-pink-700 to-indigo-800' },
];

export const CreateModal: React.FC<CreateModalProps> = ({
  initialKind,
  closeFriendsCount = 0,
  onOpenCloseFriendsManager,
  onOpenSnapCamera,
  onClose,
  onCreatedPost,
  onCreatedStory,
}) => {
  const { tr } = useLanguage();
  const [kind, setKind] = useState<CreateKind>(initialKind);
  const [mode, setMode] = useState<'media' | 'text'>('media');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [bgTheme, setBgTheme] = useState('emerald-coral');
  const [storyAudience, setStoryAudience] = useState<'all' | 'close_friends'>('all');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file);
      if (uploaded.mediaType === 'audio') {
        throw new Error(tr('يرجى اختيار صورة أو فيديو.', 'Please select an image or video.'));
      }
      setMediaUrl(uploaded.url);
      setMediaType(uploaded.mediaType);
      setMode('media');
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('فشل رفع الملف.', 'Failed to upload file.'));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (kind === 'story') {
        const res = await apiRequest<{ story: StoryItem; snapCount?: number }>('/api/stories', {
          method: 'POST',
          body: JSON.stringify({
            mediaUrl: mode === 'media' ? mediaUrl : '',
            mediaType: mode === 'text' ? 'text' : mediaType,
            textOverlay: caption,
            bgTheme,
            audience: storyAudience,
          }),
        });
        onCreatedStory(res.story, res.snapCount);
      } else {
        const res = await apiRequest<{ post: PostItem; snapCount?: number }>('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            kind,
            mediaUrl: mode === 'media' ? mediaUrl : '',
            mediaType: mode === 'text' ? 'text-card' : mediaType,
            caption,
            location,
            bgTheme,
          }),
        });
        onCreatedPost(res.post, res.snapCount);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('تعذر النشر.', 'Could not publish.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl sm:rounded-3xl shadow-xl flex flex-col max-h-[86dvh] overflow-hidden">
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold">{tr('إنشاء محتوى جديد', 'Create new content')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
            aria-label={tr('إغلاق', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {onOpenSnapCamera && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSnapCamera('camera');
                }}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:brightness-105 text-zinc-950 text-xs font-extrabold flex items-center justify-between gap-2 shadow-xs transition"
              >
                <span className="flex items-center gap-2">
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{tr('كاميرا سناب بالفلاتر والذكريات', 'Snap Camera with Face Filters & Memories')}</span>
                </span>
                <Sparkles className="w-4 h-4 shrink-0" />
              </button>
            )}

            {/* Kind Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
              <button
                type="button"
                onClick={() => setKind('post')}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  kind === 'post'
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{tr('منشور', 'Post')}</span>
              </button>
              <button
                type="button"
                onClick={() => setKind('reel')}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  kind === 'reel'
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>{tr('ريلز', 'Reel')}</span>
              </button>
              <button
                type="button"
                onClick={() => setKind('story')}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  kind === 'story'
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{tr('قصة 24س', '24h Story')}</span>
              </button>
            </div>

            {/* Media vs Text Mode */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode('media')}
                className={`px-3 py-1 rounded-lg text-xs font-medium border transition ${
                  mode === 'media'
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
                }`}
              >
                {tr('صورة أو فيديو', 'Photo or Video')}
              </button>
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`px-3 py-1 rounded-lg text-xs font-medium border transition flex items-center gap-1 ${
                  mode === 'text'
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>{tr('بطاقة نصية', 'Text card')}</span>
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {mode === 'media' ? (
              <div className="space-y-2">
                {mediaUrl ? (
                  <div className="relative rounded-2xl overflow-hidden bg-zinc-900 max-h-36 sm:max-h-44 flex items-center justify-center">
                    {mediaType === 'video' ? (
                      <video src={mediaUrl} controls className="max-h-36 sm:max-h-44 w-full object-contain" />
                    ) : (
                      <img
                        src={mediaUrl}
                        alt={tr('معاينة', 'Preview')}
                        referrerPolicy="no-referrer"
                        className="max-h-36 sm:max-h-44 w-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setMediaUrl('')}
                      className="absolute top-2 end-2 w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black"
                      aria-label={tr('إزالة الملف', 'Remove file')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="flex flex-col items-center justify-center gap-1.5 border-2 border-dashed border-slate-300 dark:border-zinc-700 rounded-2xl p-4 cursor-pointer hover:border-emerald-500 transition-colors">
                      {uploading ? (
                        <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                      ) : (
                        <Upload className="w-6 h-6 text-slate-400" />
                      )}
                      <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-zinc-300 text-center">
                        {uploading
                          ? tr('جاري رفع الملف...', 'Uploading file...')
                          : tr('اختر صورة أو فيديو من جهازك (+1 سناب)', 'Choose photo or video from device (+1 Snap)')}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {tr('JPG, PNG, WEBP, MP4, WEBM (حتى 50MB)', 'JPG, PNG, WEBP, MP4, WEBM (up to 50MB)')}
                      </span>
                      <input
                        type="file"
                        accept="image/*,video/mp4,video/webm,video/quicktime"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                    <label className="w-full py-2 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/50 transition">
                      <span>
                        {tr('📸 التقاط صورة بالكاميرا مباشرة (+1 لنقاط السناب)', '📸 Take photo with camera (+1 Snap point)')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBgTheme(t.id)}
                      className={`flex-1 py-1.5 px-2 rounded-xl text-[11px] font-medium text-white ${t.className} ${
                        bgTheme === t.id ? 'ring-2 ring-offset-2 ring-emerald-500 dark:ring-offset-zinc-900' : 'opacity-75'
                      }`}
                    >
                      {tr(t.arLabel, t.enLabel)}
                    </button>
                  ))}
                </div>
                <div
                  className={`rounded-2xl p-4 min-h-[96px] flex items-center justify-center text-center text-white font-bold text-base ${
                    THEMES.find((t) => t.id === bgTheme)?.className || THEMES[0].className
                  }`}
                >
                  {caption || tr('اكتب نصك ليظهر هنا كبطاقة بصرية...', 'Write your text to preview as a card...')}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                {kind === 'story' ? tr('نص أو تعليق على القصة', 'Story caption') : tr('الوصف والتعليق', 'Caption')}
              </label>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={
                  kind === 'reel'
                    ? tr('اكتب وصفاً للريلز...', 'Write a caption for your reel...')
                    : tr('شارك أفكارك مع المتابعين...', 'Share your thoughts with followers...')
                }
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>

            {kind === 'story' ? (
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                    {tr('من يمكنه مشاهدة هذه القصة؟', 'Who can view this story?')}
                  </span>
                  {onOpenCloseFriendsManager && (
                    <button
                      type="button"
                      onClick={onOpenCloseFriendsManager}
                      className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      {tr('إدارة القائمة', 'Manage list')} ({closeFriendsCount})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStoryAudience('all')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      storyAudience === 'all'
                        ? 'border-emerald-500 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                        : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>{tr('الجميع (عام)', 'Everyone (Public)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStoryAudience('close_friends')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      storyAudience === 'close_friends'
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 shadow-sm'
                        : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5 fill-emerald-500 text-emerald-500" />
                    <span>{tr('الأصدقاء المقربون', 'Close Friends')} ({closeFriendsCount})</span>
                  </button>
                </div>
                {storyAudience === 'close_friends' && closeFriendsCount === 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {tr(
                      'لم تضف أصدقاء مقربين بعد — يمكنك اختيارهم من «إدارة القائمة» قبل النشر أو بعده.',
                      'No close friends added yet — select them from "Manage list" anytime.'
                    )}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                  {tr('الموقع (اختياري)', 'Location (optional)')}
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={tr('مثال: مسقط، الرياض، دبي', 'e.g. Muscat, Dubai, London')}
                  className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}
          </div>

          <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              {tr('إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || uploading || (mode === 'media' && !mediaUrl) || (mode === 'text' && !caption.trim())}
              className="min-h-[40px] px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              {submitting ? tr('جاري النشر...', 'Publishing...') : tr('نشر الآن', 'Publish')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
