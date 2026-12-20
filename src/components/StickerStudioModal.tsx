import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Square,
  Sticker,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { StickerItem } from '../types';
import { apiRequest, uploadAudioBlob, uploadDataUrl } from '../utils/api';

type StickerShape = 'rounded' | 'circle' | 'heart' | 'star';
type SourceMode = 'photo' | 'emoji';

interface StickerStudioModalProps {
  onClose: () => void;
  onStickerCreated: (sticker: StickerItem) => void;
  onNotify?: (msg: string) => void;
}

const STICKER_SIZE = 512;
const MAX_RECORD_SECONDS = 10;

const QUICK_EMOJIS = [
  '😂', '🤣', '😍', '🔥', '👏', '🎉',
  '😎', '😭', '🤩', '😮', '❤️', '🙏',
  '👍', '👋', '🥳', '🤭', '💀', '⚡',
  '🇴🇲', '🏆', '☕', '🌟', '🤯', '😇',
];

const TEXT_COLORS = ['#ffffff', '#fde047', '#38bdf8', '#fb7185', '#4ade80', '#18181b'];

function traceShape(ctx: CanvasRenderingContext2D, shape: StickerShape, cx: number, cy: number, size: number) {
  const half = size / 2;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(cx, cy, half, 0, Math.PI * 2);
  } else if (shape === 'rounded') {
    const r = size * 0.22;
    const x = cx - half;
    const y = cy - half;
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + size - r, y);
    ctx.quadraticCurveTo(x + size, y, x + size, y + r);
    ctx.lineTo(x + size, y + size - r);
    ctx.quadraticCurveTo(x + size, y + size, x + size - r, y + size);
    ctx.lineTo(x + r, y + size);
    ctx.quadraticCurveTo(x, y + size, x, y + size - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  } else if (shape === 'heart') {
    const s = size * 0.52;
    ctx.moveTo(cx, cy + s * 0.85);
    ctx.bezierCurveTo(cx - s * 1.15, cy + s * 0.15, cx - s * 1.05, cy - s * 0.82, cx, cy - s * 0.22);
    ctx.bezierCurveTo(cx + s * 1.05, cy - s * 0.82, cx + s * 1.15, cy + s * 0.15, cx, cy + s * 0.85);
  } else {
    // Soft badge star
    const spikes = 10;
    const outerR = half;
    const innerR = half * 0.72;
    for (let i = 0; i < spikes * 2; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

export const StickerStudioModal: React.FC<StickerStudioModalProps> = ({
  onClose,
  onStickerCreated,
  onNotify,
}) => {
  const { tr } = useLanguage();
  const [sourceMode, setSourceMode] = useState<SourceMode>('emoji');
  const [selectedEmoji, setSelectedEmoji] = useState('😂');
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [shape, setShape] = useState<StickerShape>('circle');
  const [whiteBorder, setWhiteBorder] = useState(true);
  const [label, setLabel] = useState('');
  const [textColor, setTextColor] = useState('#ffffff');

  // Sound state (recorded via mic OR uploaded audio file)
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [playingPreview, setPlayingPreview] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Cleanup audio URLs, timers, and streams on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (recordStreamRef.current) {
        recordStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
      if (previewAudioRef.current) previewAudioRef.current.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render sticker preview canvas whenever options change
  const renderSticker = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, STICKER_SIZE, STICKER_SIZE);
    const cx = STICKER_SIZE / 2;
    const cy = STICKER_SIZE / 2;
    const outerSize = whiteBorder ? 426 : 456;

    if (whiteBorder) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 8;
      traceShape(ctx, shape, cx, cy, outerSize + 28);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    // Clipped interior
    ctx.save();
    traceShape(ctx, shape, cx, cy, outerSize);
    ctx.clip();

    if (sourceMode === 'photo' && photoImg) {
      const sw = photoImg.naturalWidth;
      const sh = photoImg.naturalHeight;
      const side = Math.min(sw, sh);
      const sx = (sw - side) / 2;
      const sy = (sh - side) / 2;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(photoImg, sx, sy, side, side, cx - outerSize / 2, cy - outerSize / 2, outerSize, outerSize);
    } else {
      // Soft gradient backdrop for emoji sticker
      const bg = ctx.createRadialGradient(cx - 40, cy - 60, 20, cx, cy, outerSize * 0.65);
      bg.addColorStop(0, '#fef3c7');
      bg.addColorStop(0.55, '#e0f2fe');
      bg.addColorStop(1, '#c7d2fe');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, STICKER_SIZE, STICKER_SIZE);

      ctx.font = '230px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(selectedEmoji, cx, label.trim() ? cy - 26 : cy + 6);
    }
    ctx.restore();

    // Optional bold sticker caption with crisp dark outline
    const cleanText = label.trim().slice(0, 28);
    if (cleanText) {
      ctx.save();
      ctx.font = '900 44px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 11;
      ctx.strokeStyle = textColor === '#18181b' ? '#ffffff' : '#09090b';
      ctx.fillStyle = textColor;
      const ty = cy + outerSize * 0.31;
      ctx.strokeText(cleanText, cx, ty, outerSize - 32);
      ctx.fillText(cleanText, cx, ty, outerSize - 32);
      ctx.restore();
    }
  }, [sourceMode, photoImg, selectedEmoji, shape, whiteBorder, label, textColor]);

  useEffect(() => {
    renderSticker();
  }, [renderSticker]);

  const handleUploadPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setPhotoImg(img);
        setSourceMode('photo');
        setSaveError(null);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const clearAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setAudioDurationSec(0);
    setPlayingPreview(false);
    setAudioError(null);
  };

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setRecording(false);
  }, []);

  const startRecording = async () => {
    setAudioError(null);
    clearAudio();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setAudioError(
        tr(
          'الميكروفون غير مدعوم هنا؛ يمكنك رفع ملف صوتي من جهازك.',
          'Microphone is unavailable here; you can upload an audio file instead.'
        )
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const mimeType =
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : undefined;
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recordStartRef.current = Date.now();
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        const duration = Math.max(0.4, Math.min(MAX_RECORD_SECONDS, (Date.now() - recordStartRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) {
          setAudioError(tr('التسجيل قصير جداً، حاول مرة أخرى.', 'Recording too short, try again.'));
          return;
        }
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioPreviewUrl(url);
        setAudioDurationSec(Math.round(duration * 10) / 10);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);

      timerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - recordStartRef.current) / 1000;
        setRecordSeconds(Math.min(MAX_RECORD_SECONDS, elapsed));
        if (elapsed >= MAX_RECORD_SECONDS) {
          stopRecording();
        }
      }, 100);
    } catch {
      setRecording(false);
      setAudioError(
        tr(
          'تعذر الوصول للميكروفون. امنح الإذن أو ارفع ملف صوتي جاهز.',
          'Could not access microphone. Allow permission or upload an audio clip.'
        )
      );
    }
  };

  const handleUploadAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setAudioError(tr('حجم الصوت يجب أن يكون أقل من 8 ميجابايت.', 'Audio must be under 8 MB.'));
      return;
    }
    clearAudio();
    const url = URL.createObjectURL(file);
    setAudioBlob(file);
    setAudioPreviewUrl(url);
    const probe = new Audio(url);
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setAudioDurationSec(Math.min(15, Math.round(probe.duration * 10) / 10));
      }
    };
  };

  const togglePlayPreview = () => {
    if (!audioPreviewUrl) return;
    if (playingPreview && previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      setPlayingPreview(false);
      return;
    }
    const audio = new Audio(audioPreviewUrl);
    previewAudioRef.current = audio;
    setPlayingPreview(true);
    audio.onended = () => setPlayingPreview(false);
    audio.onerror = () => setPlayingPreview(false);
    void audio.play().catch(() => setPlayingPreview(false));
  };

  const handleSaveSticker = async () => {
    if (!canvasRef.current || saving) return;
    setSaveError(null);
    setSaving(true);
    try {
      renderSticker();
      const imageDataUrl = canvasRef.current.toDataURL('image/png');
      const uploadedImg = await uploadDataUrl(imageDataUrl);
      let audioUrl: string | undefined;
      if (audioBlob) {
        const uploadedAudio = await uploadAudioBlob(audioBlob);
        audioUrl = uploadedAudio.url;
      }
      const res = await apiRequest<{ sticker: StickerItem }>('/api/stickers', {
        method: 'POST',
        body: JSON.stringify({
          imageUrl: uploadedImg.url,
          audioUrl,
          label: label.trim() || undefined,
          durationSec: audioUrl && audioDurationSec > 0 ? audioDurationSec : undefined,
        }),
      });
      onStickerCreated(res.sticker);
      onNotify?.(
        audioUrl
          ? tr('تم حفظ الملصق الصوتي في مكتبتك!', 'Sound sticker saved to your tray!')
          : tr('تم حفظ الملصق في مكتبتك!', 'Sticker saved to your tray!')
      );
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : tr('تعذر حفظ الملصق. حاول مرة أخرى.', 'Failed to save sticker.')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[92dvh] bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Sticker className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold truncate">
                {tr('صانع الملصقات الصوتية', 'Sound Sticker Studio')}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {tr('صورة أو إيموجي + صوتك مثل واتساب', 'Photo or emoji + your voice like WhatsApp')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500"
            aria-label={tr('إغلاق', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* Live Sticker Preview on subtle checkerboard */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-3xl border border-slate-200 dark:border-zinc-700 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#3f3f46_1px,transparent_1px)] [background-size:14px_14px] flex items-center justify-center p-2">
              <canvas
                ref={canvasRef}
                width={STICKER_SIZE}
                height={STICKER_SIZE}
                className={`w-full h-full object-contain transition-transform ${
                  playingPreview ? 'scale-105' : 'scale-100'
                }`}
              />
              {audioPreviewUrl && (
                <button
                  type="button"
                  onClick={togglePlayPreview}
                  className="absolute bottom-2 end-2 w-9 h-9 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg flex items-center justify-center"
                  title={tr('تشغيل صوت الملصق', 'Play sticker sound')}
                >
                  {playingPreview ? (
                    <Square className="w-3.5 h-3.5 fill-white" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Source Switch: Emoji vs Photo */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSourceMode('emoji')}
              className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                sourceMode === 'emoji'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
              }`}
            >
              <span className="text-base">😂</span>
              <span>{tr('إيموجي سريع', 'Quick Emoji')}</span>
            </button>
            <label
              className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition ${
                sourceMode === 'photo' && photoImg
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>{photoImg ? tr('تغيير الصورة', 'Change Photo') : tr('اختر صورة', 'Upload Photo')}</span>
              <input type="file" accept="image/*" onChange={handleUploadPhoto} className="hidden" />
            </label>
          </div>

          {/* Emoji Picker Grid */}
          {sourceMode === 'emoji' && (
            <div className="grid grid-cols-6 gap-1.5 bg-slate-50 dark:bg-zinc-800/50 p-2 rounded-2xl border border-slate-200/80 dark:border-zinc-800">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setSelectedEmoji(em)}
                  className={`h-10 rounded-xl text-xl flex items-center justify-center transition ${
                    selectedEmoji === em
                      ? 'bg-emerald-500/20 ring-2 ring-emerald-500 scale-105'
                      : 'hover:bg-white dark:hover:bg-zinc-800'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Shape & White Die-Cut Border */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl">
              {(
                [
                  { id: 'circle', ar: 'دائري', en: 'Circle' },
                  { id: 'rounded', ar: 'مربع', en: 'Rounded' },
                  { id: 'heart', ar: 'قلب', en: 'Heart' },
                  { id: 'star', ar: 'نجمة', en: 'Star' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setShape(item.id)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold transition ${
                    shape === item.id
                      ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {tr(item.ar, item.en)}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setWhiteBorder((b) => !b)}
              className={`min-h-[36px] px-3 rounded-xl text-[11px] font-bold border transition ${
                whiteBorder
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
              }`}
            >
              {tr('إطار أبيض', 'White Border')}
            </button>
          </div>

          {/* Optional Bold Sticker Text */}
          <div className="space-y-2">
            <input
              type="text"
              maxLength={28}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={tr('نص قصير فوق الملصق (اختياري)...', 'Short text on sticker (optional)...')}
              className="w-full h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {label.trim() && (
              <div className="flex items-center gap-2">
                {TEXT_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setTextColor(col)}
                    className={`w-6 h-6 rounded-full border-2 transition ${
                      textColor === col
                        ? 'border-emerald-500 scale-110'
                        : 'border-slate-300 dark:border-zinc-600'
                    }`}
                    style={{ backgroundColor: col }}
                    aria-label={col}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Attach Sound (Record voice up to 10s OR upload MP3/M4A/WAV/OGG) */}
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-800/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-extrabold flex items-center gap-1.5 text-slate-800 dark:text-zinc-100">
                <Volume2 className="w-4 h-4 text-emerald-500" />
                <span>{tr('صوت الملصق (حتى 10 ثوانٍ)', 'Sticker Sound (up to 10s)')}</span>
              </p>
              {audioPreviewUrl && (
                <button
                  type="button"
                  onClick={clearAudio}
                  className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr('حذف الصوت', 'Remove')}</span>
                </button>
              )}
            </div>

            {!audioPreviewUrl ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={recording ? stopRecording : startRecording}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    recording
                      ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {recording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-white" />
                      <span className="tabular-nums">
                        {tr('إيقاف', 'Stop')} ({recordSeconds.toFixed(1)}s)
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>{tr('تسجيل صوت', 'Record Sound')}</span>
                    </>
                  )}
                </button>

                <label className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-slate-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800">
                  <Upload className="w-4 h-4 text-sky-500" />
                  <span>{tr('رفع ملف صوت', 'Upload Audio')}</span>
                  <input
                    type="file"
                    accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,audio/x-m4a,audio/aac,audio/*"
                    onChange={handleUploadAudioFile}
                    className="hidden"
                  />
                </label>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900/60 rounded-xl px-3 py-2">
                <button
                  type="button"
                  onClick={togglePlayPreview}
                  className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  {playingPreview ? (
                    <>
                      <Square className="w-3 h-3 fill-white" />
                      <span>{tr('إيقاف', 'Stop')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>{tr('استماع', 'Play')}</span>
                    </>
                  )}
                </button>
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {audioDurationSec > 0 ? `${audioDurationSec.toFixed(1)}s` : tr('جاهز', 'Ready')}
                </span>
                <button
                  type="button"
                  onClick={startRecording}
                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-[11px] font-semibold flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{tr('إعادة', 'Redo')}</span>
                </button>
              </div>
            )}

            {audioError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">{audioError}</p>
            )}
          </div>

          {saveError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold text-center">
              {saveError}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 p-3.5 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-2xl border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-600 dark:text-zinc-300"
          >
            {tr('إلغاء', 'Cancel')}
          </button>
          <button
            type="button"
            disabled={saving || recording}
            onClick={handleSaveSticker}
            className="flex-1 min-h-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50 transition"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{tr('جاري حفظ الملصق...', 'Saving sticker...')}</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>
                  {audioBlob
                    ? tr('حفظ الملصق الصوتي', 'Save Sound Sticker')
                    : tr('حفظ الملصق', 'Save Sticker')}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
