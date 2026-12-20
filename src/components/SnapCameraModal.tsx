import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Images,
  Loader2,
  Lock,
  Move,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Timer,
  Trash2,
  Type,
  Upload,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { MemoryItem, PostItem, StoryItem, User } from '../types';
import { apiRequest, formatRelativeTime, uploadDataUrl } from '../utils/api';
import {
  DEFAULT_FACE_ANCHOR,
  detectFaceAnchor,
  getFaceTrackerStatus,
  lerpFaceAnchor,
  preloadFaceTracker,
  renderSnapFrameToCanvas,
  SNAP_COLOR_FILTERS,
  SNAP_FACE_MASKS,
  type FaceAnchor,
  type FaceTrackerEngineStatus,
  type SnapColorFilterId,
  type SnapFaceMaskId,
} from '../utils/snapFilters';

interface SnapCameraModalProps {
  me: User;
  memories: MemoryItem[];
  initialView?: 'camera' | 'memories';
  onClose: () => void;
  onMemorySaved: (memory: MemoryItem, snapCount?: number) => void;
  onMemoryDeleted: (memoryId: string) => void;
  onCreatedStory?: (story: StoryItem, snapCount?: number) => void;
  onCreatedPost?: (post: PostItem, snapCount?: number) => void;
  onNotify?: (msg: string) => void;
}

const PREVIEW_W = 720;
const PREVIEW_H = 960;
const MAX_CAPTURE_LONG = 4000;
const MAX_CAPTURE_SHORT = 3000;
const FALLBACK_CAPTURE_W = 1200;
const FALLBACK_CAPTURE_H = 1600;

function computeOptimalCaptureSize(sourceW: number, sourceH: number): { w: number; h: number } {
  if (!sourceW || !sourceH) {
    return { w: FALLBACK_CAPTURE_W, h: FALLBACK_CAPTURE_H };
  }
  const targetRatio = 3 / 4;
  const srcRatio = sourceW / sourceH;
  // Exact real pixels inside the 3:4 cover-crop rectangle (never artificially bloat past native sensor detail)
  const cropW = srcRatio > targetRatio ? sourceH * targetRatio : sourceW;
  const cropH = srcRatio > targetRatio ? sourceH : sourceW / targetRatio;

  const scale = Math.min(1, MAX_CAPTURE_SHORT / cropW, MAX_CAPTURE_LONG / cropH);
  const w = Math.max(2, Math.round(cropW * scale));
  const h = Math.max(2, Math.round(cropH * scale));
  return { w, h };
}

export const SnapCameraModal: React.FC<SnapCameraModalProps> = ({
  memories,
  initialView = 'camera',
  onClose,
  onMemorySaved,
  onMemoryDeleted,
  onCreatedStory,
  onCreatedPost,
  onNotify,
}) => {
  const { tr, language } = useLanguage();
  const [view, setView] = useState<'camera' | 'preview' | 'memories'>(initialView);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [colorFilterId, setColorFilterId] = useState<SnapColorFilterId>('glow');
  const [faceMaskId, setFaceMaskId] = useState<SnapFaceMaskId>('cat');
  const [timerSeconds, setTimerSeconds] = useState<0 | 3>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flashGlow, setFlashGlow] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedPhotoImg, setUploadedPhotoImg] = useState<HTMLImageElement | null>(null);
  const [maskOffset, setMaskOffset] = useState<{ dx: number; dy: number; scale: number }>({
    dx: 0,
    dy: 0,
    scale: 1,
  });
  const [faceDetected, setFaceDetected] = useState(false);
  const [trackerStatus, setTrackerStatus] = useState<FaceTrackerEngineStatus>(() =>
    getFaceTrackerStatus()
  );

  // Captured snapshot state (stores raw clean frame so caption & filters can adjust in preview)
  const [rawCaptureImg, setRawCaptureImg] = useState<HTMLImageElement | null>(null);
  const [rawCaptureMirrored, setRawCaptureMirrored] = useState(false);
  const [rawCaptureAnchor, setRawCaptureAnchor] = useState<FaceAnchor>(DEFAULT_FACE_ANCHOR);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);
  const [publishingAction, setPublishingAction] = useState<'story' | 'post' | null>(null);
  const [savedSuccessId, setSavedSuccessId] = useState<string | null>(null);

  // Memories gallery view state
  const [memoriesFilter, setMemoriesFilter] = useState<'all' | 'masks'>('all');
  const [selectedMemory, setSelectedMemory] = useState<MemoryItem | null>(null);
  const [confirmDeleteMemory, setConfirmDeleteMemory] = useState<MemoryItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [memoryActionBusy, setMemoryActionBusy] = useState<'story' | 'post' | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const anchorRef = useRef<FaceAnchor>(DEFAULT_FACE_ANCHOR);
  const rawObjectUrlRef = useRef<string | null>(null);
  const missCountRef = useRef(0);
  const captureTokenRef = useRef(0);
  const uploadTokenRef = useRef(0);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origDx: number;
    origDy: number;
  } | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  // Preload real face tracker as soon as the modal opens
  useEffect(() => {
    let cancelled = false;
    setTrackerStatus('loading');
    preloadFaceTracker()
      .then((status) => {
        if (!cancelled) setTrackerStatus(status);
      })
      .catch(() => {
        if (!cancelled) setTrackerStatus('unavailable');
      });
    return () => {
      cancelled = true;
      if (rawObjectUrlRef.current) {
        URL.revokeObjectURL(rawObjectUrlRef.current);
        rawObjectUrlRef.current = null;
      }
    };
  }, []);

  // Manage live camera lifecycle while in camera view without an uploaded fallback photo
  useEffect(() => {
    if (view !== 'camera' || uploadedPhotoImg) {
      stopCameraStream();
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setCameraReady(false);

    const startCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraError(
            tr(
              'المتصفح الحالي لا يدعم الوصول المباشر للكاميرا؛ يمكنك رفع صورة وتجربة جميع فلاتر الوجه وحفظها في الذكريات.',
              'Live camera access is unavailable in this browser; upload a photo to try all face filters and save it to Memories.'
            )
          );
        }
        return;
      }

      try {
        let stream: MediaStream;
        try {
          // Request the highest real resolution the phone camera supports
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode,
              width: { ideal: 4096 },
              height: { ideal: 4096 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode },
            audio: false,
          });
        }
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const vid = videoRef.current;
        if (vid) {
          vid.srcObject = stream;
          await vid.play().catch(() => {});
          if (!cancelled) setCameraReady(true);
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            tr(
              'تعذر تشغيل الكاميرا (تأكد من منح الإذن أو استخدم زر رفع صورة من الجهاز لتطبيق الفلاتر وحفظها في الذكريات).',
              'Could not start camera (allow permission or upload a photo from your device to apply filters and save to Memories).'
            )
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [view, facingMode, uploadedPhotoImg, stopCameraStream, tr]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeleteMemory) setConfirmDeleteMemory(null);
        else if (selectedMemory) setSelectedMemory(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDeleteMemory, selectedMemory, onClose]);

  // Live render loop for camera + filters + AR face mask
  useEffect(() => {
    if (view !== 'camera') return;
    let rafId = 0;
    let cancelled = false;
    let lastDetectAt = 0;
    let detecting = false;

    const tick = (now: number) => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const source: HTMLVideoElement | HTMLImageElement | null = uploadedPhotoImg
        ? uploadedPhotoImg
        : cameraReady && videoRef.current && videoRef.current.readyState >= 2
          ? videoRef.current
          : null;
      const mirrored = !uploadedPhotoImg && facingMode === 'user';

      if (canvas && source) {
        if (!uploadedPhotoImg && faceMaskId !== 'none' && !detecting && now - lastDetectAt > 70) {
          lastDetectAt = now;
          detecting = true;
          detectFaceAnchor(source, mirrored, 'video')
            .then((detected) => {
              if (cancelled) return;
              const nextStatus = getFaceTrackerStatus();
              setTrackerStatus((prev) => (prev === nextStatus ? prev : nextStatus));
              if (detected.detected) {
                missCountRef.current = 0;
                anchorRef.current = lerpFaceAnchor(anchorRef.current, detected, 0.42);
                setFaceDetected(true);
              } else {
                missCountRef.current += 1;
                if (missCountRef.current >= 2) {
                  anchorRef.current = DEFAULT_FACE_ANCHOR;
                  setFaceDetected(false);
                }
              }
            })
            .catch(() => {
              if (cancelled) return;
              missCountRef.current += 1;
              if (missCountRef.current >= 2) {
                anchorRef.current = DEFAULT_FACE_ANCHOR;
                setFaceDetected(false);
              }
            })
            .finally(() => {
              detecting = false;
            });
        }

        renderSnapFrameToCanvas({
          targetCanvas: canvas,
          source,
          mirrored,
          colorFilterId,
          faceMaskId,
          anchor: anchorRef.current,
          maskOffset,
          timeMs: Date.now(),
        });
      } else if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#09090b';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [view, uploadedPhotoImg, cameraReady, facingMode, colorFilterId, faceMaskId, maskOffset]);

  // Re-render preview JPEG whenever rawCaptureImg, caption, filter, or mask changes in preview
  useEffect(() => {
    if (view !== 'preview' || !rawCaptureImg) return;
    const { w, h } = computeOptimalCaptureSize(
      rawCaptureImg.naturalWidth,
      rawCaptureImg.naturalHeight
    );
    const offscreen = document.createElement('canvas');
    offscreen.width = w;
    offscreen.height = h;
    renderSnapFrameToCanvas({
      targetCanvas: offscreen,
      source: rawCaptureImg,
      mirrored: rawCaptureMirrored,
      colorFilterId,
      faceMaskId,
      anchor: rawCaptureAnchor,
      maskOffset,
      captionOverlay: caption,
      timeMs: Date.now(),
    });
    setCapturedDataUrl(offscreen.toDataURL('image/jpeg', 0.95));
  }, [
    view,
    rawCaptureImg,
    rawCaptureMirrored,
    colorFilterId,
    faceMaskId,
    rawCaptureAnchor,
    maskOffset,
    caption,
  ]);

  const executeCapture = useCallback(async () => {
    const source: HTMLVideoElement | HTMLImageElement | null = uploadedPhotoImg
      ? uploadedPhotoImg
      : cameraReady && videoRef.current && videoRef.current.readyState >= 2
        ? videoRef.current
        : null;
    if (!source) {
      onNotify?.(
        tr(
          'شغّل الكاميرا أو ارفع صورة أولاً قبل الالتقاط.',
          'Enable the camera or upload a photo first before capturing.'
        )
      );
      return;
    }

    const mirrored = !uploadedPhotoImg && facingMode === 'user';
    const token = ++captureTokenRef.current;
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 180);

    let captureSrc: string | null = null;
    let isObjectUrl = false;

    // Prefer native ImageCapture.takePhoto() on supported phones for full sensor resolution
    if (!uploadedPhotoImg && streamRef.current) {
      const track = streamRef.current.getVideoTracks()[0];
      const Win = window as unknown as {
        ImageCapture?: new (t: MediaStreamTrack) => {
          takePhoto: () => Promise<Blob>;
        };
      };
      if (track && typeof Win.ImageCapture === 'function') {
        try {
          const ic = new Win.ImageCapture(track);
          const photoBlob = await Promise.race([
            ic.takePhoto(),
            new Promise<never>((_, reject) =>
              window.setTimeout(() => reject(new Error('takePhoto timeout')), 2200)
            ),
          ]);
          if (photoBlob && photoBlob.size > 0) {
            captureSrc = URL.createObjectURL(photoBlob);
            isObjectUrl = true;
          }
        } catch {
          // Fall back seamlessly to video frame capture
        }
      }
    }

    if (captureTokenRef.current !== token) {
      if (isObjectUrl && captureSrc) URL.revokeObjectURL(captureSrc);
      return;
    }

    if (!captureSrc) {
      const rawCanvas = document.createElement('canvas');
      if (source instanceof HTMLVideoElement) {
        rawCanvas.width = source.videoWidth || FALLBACK_CAPTURE_W;
        rawCanvas.height = source.videoHeight || FALLBACK_CAPTURE_H;
      } else {
        rawCanvas.width = source.naturalWidth || FALLBACK_CAPTURE_W;
        rawCanvas.height = source.naturalHeight || FALLBACK_CAPTURE_H;
      }
      const rawCtx = rawCanvas.getContext('2d');
      if (!rawCtx) return;
      rawCtx.imageSmoothingEnabled = true;
      rawCtx.imageSmoothingQuality = 'high';
      rawCtx.drawImage(source, 0, 0, rawCanvas.width, rawCanvas.height);
      captureSrc = rawCanvas.toDataURL('image/jpeg', 0.96);
    }

    const img = new Image();
    img.onload = () => {
      if (captureTokenRef.current !== token) {
        if (isObjectUrl && captureSrc) URL.revokeObjectURL(captureSrc);
        return;
      }
      if (rawObjectUrlRef.current) {
        URL.revokeObjectURL(rawObjectUrlRef.current);
        rawObjectUrlRef.current = null;
      }
      if (isObjectUrl) {
        rawObjectUrlRef.current = captureSrc;
      }

      setRawCaptureAnchor(uploadedPhotoImg ? anchorRef.current : DEFAULT_FACE_ANCHOR);
      setRawCaptureMirrored(mirrored);
      setRawCaptureImg(img);
      setCaption('');
      setSavedSuccessId(null);
      setView('preview');

      if (!uploadedPhotoImg) {
        detectFaceAnchor(img, mirrored, 'image')
          .then((found) => {
            if (captureTokenRef.current !== token) return;
            setRawCaptureAnchor(found);
          })
          .catch(() => {
            if (captureTokenRef.current !== token) return;
            setRawCaptureAnchor(DEFAULT_FACE_ANCHOR);
          });
      }
    };
    img.onerror = () => {
      if (isObjectUrl && captureSrc) URL.revokeObjectURL(captureSrc);
    };
    img.src = captureSrc;
  }, [uploadedPhotoImg, cameraReady, facingMode, onNotify, tr]);

  const handleShutterPress = () => {
    if (countdown !== null) return;
    if (timerSeconds === 0) {
      executeCapture();
      return;
    }
    setCountdown(timerSeconds);
  };

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      executeCapture();
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((c) => (c !== null ? c - 1 : null));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [countdown, executeCapture]);

  const handleUploadSampleImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const token = ++uploadTokenRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        if (uploadTokenRef.current !== token) return;
        setUploadedPhotoImg(img);
        setCameraError(null);
        missCountRef.current = 0;
        anchorRef.current = DEFAULT_FACE_ANCHOR;
        setFaceDetected(false);
        setMaskOffset({ dx: 0, dy: 0, scale: 1 });
        detectFaceAnchor(img, false, 'image')
          .then((found) => {
            if (uploadTokenRef.current !== token) return;
            const nextStatus = getFaceTrackerStatus();
            setTrackerStatus((prev) => (prev === nextStatus ? prev : nextStatus));
            anchorRef.current = found;
            setFaceDetected(found.detected);
          })
          .catch(() => {
            if (uploadTokenRef.current !== token) return;
            anchorRef.current = DEFAULT_FACE_ANCHOR;
            setFaceDetected(false);
          });
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const handlePointerDownStage = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (faceMaskId === 'none' || !faceDetected) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origDx: maskOffset.dx,
      origDy: maskOffset.dy,
    };
  };

  const handlePointerMoveStage = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragStateRef.current;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!st?.active || !rect || !rect.width || !rect.height) return;
    const dx = Math.max(-0.4, Math.min(0.4, st.origDx + (e.clientX - st.startX) / rect.width));
    const dy = Math.max(-0.4, Math.min(0.4, st.origDy + (e.clientY - st.startY) / rect.height));
    setMaskOffset((prev) => ({ ...prev, dx, dy }));
  };

  const handlePointerUpStage = () => {
    dragStateRef.current = null;
  };

  const activeColorMeta =
    SNAP_COLOR_FILTERS.find((f) => f.id === colorFilterId) || SNAP_COLOR_FILTERS[0];
  const activeMaskMeta =
    SNAP_FACE_MASKS.find((m) => m.id === faceMaskId) || SNAP_FACE_MASKS[0];

  const handleSaveToMemories = async () => {
    if (!capturedDataUrl || savingMemory) return;
    setSavingMemory(true);
    try {
      const uploaded = await uploadDataUrl(capturedDataUrl);
      const res = await apiRequest<{ memory: MemoryItem; snapCount?: number }>('/api/memories', {
        method: 'POST',
        body: JSON.stringify({
          mediaUrl: uploaded.url,
          filterId: activeColorMeta.id,
          filterLabel: language === 'en' ? activeColorMeta.enLabel : activeColorMeta.arLabel,
          faceMaskId: activeMaskMeta.id !== 'none' ? activeMaskMeta.id : undefined,
          faceMaskLabel:
            activeMaskMeta.id !== 'none'
              ? language === 'en'
                ? activeMaskMeta.enLabel
                : activeMaskMeta.arLabel
              : undefined,
          caption: caption.trim() || undefined,
        }),
      });
      setSavedSuccessId(res.memory.id);
      onMemorySaved(res.memory, res.snapCount);
      onNotify?.(
        tr(
          'تم حفظ الصورة في ذكرياتك الخاصة الدائمة (+1 لنقاط السناب)',
          'Saved to your permanent private Memories (+1 Snap point)'
        )
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : tr('تعذر حفظ الصورة في الذكريات.', 'Unable to save photo to Memories.')
      );
    } finally {
      setSavingMemory(false);
    }
  };

  const handlePublishCaptureAsStory = async () => {
    if (!capturedDataUrl || publishingAction) return;
    setPublishingAction('story');
    try {
      const uploaded = await uploadDataUrl(capturedDataUrl);
      const res = await apiRequest<{ story: StoryItem; snapCount?: number }>('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          mediaUrl: uploaded.url,
          mediaType: 'image',
          textOverlay: caption.trim(),
          audience: 'all',
        }),
      });
      onCreatedStory?.(res.story, res.snapCount);
      onNotify?.(tr('تم نشر اللقطة كقصة لمدة 24 ساعة', 'Published snap as a 24h story'));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : tr('تعذر نشر القصة.', 'Unable to publish story.')
      );
    } finally {
      setPublishingAction(null);
    }
  };

  const handlePublishCaptureAsPost = async () => {
    if (!capturedDataUrl || publishingAction) return;
    setPublishingAction('post');
    try {
      const uploaded = await uploadDataUrl(capturedDataUrl);
      const res = await apiRequest<{ post: PostItem; snapCount?: number }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'post',
          mediaUrl: uploaded.url,
          mediaType: 'image',
          caption: caption.trim(),
        }),
      });
      onCreatedPost?.(res.post, res.snapCount);
      onNotify?.(tr('تم نشر اللقطة في الرئيسية', 'Published snap to Home feed'));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : tr('تعذر نشر المنشور.', 'Unable to publish post.')
      );
    } finally {
      setPublishingAction(null);
    }
  };

  const handleDownloadDataUrl = (src: string, filename: string) => {
    const a = document.createElement('a');
    a.href = src;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDeleteMemory = async (mem: MemoryItem) => {
    if (deletingId) return;
    setDeletingId(mem.id);
    try {
      await apiRequest(`/api/memories/${mem.id}`, { method: 'DELETE' });
      onMemoryDeleted(mem.id);
      if (selectedMemory?.id === mem.id) setSelectedMemory(null);
      setConfirmDeleteMemory(null);
      onNotify?.(tr('تم حذف الصورة من الذكريات', 'Memory deleted'));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : tr('تعذر حذف الذكرى.', 'Unable to delete memory.')
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handlePublishMemoryAsStory = async (mem: MemoryItem) => {
    if (memoryActionBusy) return;
    setMemoryActionBusy('story');
    try {
      const res = await apiRequest<{ story: StoryItem; snapCount?: number }>('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          mediaUrl: mem.mediaUrl,
          mediaType: 'image',
          textOverlay: mem.caption || '',
          audience: 'all',
        }),
      });
      onCreatedStory?.(res.story, res.snapCount);
      onNotify?.(tr('تم نشر الذكرى كقصة لمدة 24 ساعة', 'Memory published as 24h story'));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : tr('تعذر نشر القصة.', 'Unable to publish story.')
      );
    } finally {
      setMemoryActionBusy(null);
    }
  };

  const handlePublishMemoryAsPost = async (mem: MemoryItem) => {
    if (memoryActionBusy) return;
    setMemoryActionBusy('post');
    try {
      const res = await apiRequest<{ post: PostItem; snapCount?: number }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'post',
          mediaUrl: mem.mediaUrl,
          mediaType: 'image',
          caption: mem.caption || '',
        }),
      });
      onCreatedPost?.(res.post, res.snapCount);
      onNotify?.(tr('تم نشر الذكرى في الرئيسية', 'Memory published to Home feed'));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : tr('تعذر نشر المنشور.', 'Unable to publish post.')
      );
    } finally {
      setMemoryActionBusy(null);
    }
  };

  const filteredMemories =
    memoriesFilter === 'masks'
      ? memories.filter((m) => Boolean(m.faceMaskId && m.faceMaskId !== 'none'))
      : memories;

  const hasLiveSource = Boolean(uploadedPhotoImg || cameraReady);

  return (
    <div className="fixed inset-0 z-[65] bg-black/90 backdrop-blur-md flex items-center justify-center sm:p-4 select-none">
      {/* Screen flash glow effect for dark rooms */}
      {flashGlow && view === 'camera' && (
        <div className="fixed inset-0 pointer-events-none border-[14px] border-white/80 shadow-[inset_0_0_80px_rgba(255,255,255,0.65)] z-[66]" />
      )}

      <div
        className={`w-full h-full sm:h-[min(92dvh,860px)] sm:max-w-[520px] sm:rounded-3xl overflow-hidden flex flex-col border border-zinc-800 shadow-2xl ${
          view === 'memories'
            ? 'bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100'
            : 'bg-zinc-950 text-white'
        }`}
      >
        {/* Top Header */}
        <div
          className={`shrink-0 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b ${
            view === 'memories'
              ? 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
              : 'bg-zinc-950/90 border-zinc-800/80'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className={`min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center transition ${
                view === 'memories'
                  ? 'hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-white'
              }`}
              aria-label={tr('إغلاق الكاميرا', 'Close camera')}
            >
              <X className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate flex items-center gap-1.5">
                {view === 'memories' ? (
                  <>
                    <Lock className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{tr('الذكريات الخاصة', 'Private Memories')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{tr('كاميرا الفلاتر والذكريات', 'Snap Filters & Memories')}</span>
                  </>
                )}
              </p>
              <p
                className={`text-[11px] truncate ${
                  view === 'memories' ? 'text-slate-500 dark:text-zinc-400' : 'text-zinc-400'
                }`}
              >
                {view === 'memories'
                  ? tr(
                      `${memories.length} صورة محفوظة لك وحدك في السحابة`,
                      `${memories.length} private cloud photos saved only for you`
                    )
                  : view === 'preview'
                    ? faceMaskId !== 'none' && !rawCaptureAnchor.detected
                      ? tr('لا يوجد وجه في هذه الصورة لتركيب الفلتر', 'No face detected in this photo')
                      : tr('عاين اللقطة واحفظها في ذكرياتك الدائمة', 'Preview and save to permanent Memories')
                    : hasLiveSource && faceMaskId !== 'none'
                      ? trackerStatus === 'loading'
                        ? tr('جاري تفعيل تتبع الوجه...', 'Loading face tracking...')
                        : trackerStatus === 'unavailable'
                          ? tr('تعذر تفعيل كاشف الوجه في هذا المتصفح', 'Face detector unavailable on this browser')
                          : !faceDetected
                            ? tr('لا يوجد وجه — وجّه الكاميرا نحو وجهك', 'No face detected — point camera at your face')
                            : tr('تم تثبيت الفلتر على الوجه — اسحب للضبط', 'Filter locked to face — drag to adjust')
                      : tr('اختر فلتراً أو قناع وجه ثم التقط صورتك', 'Pick a filter or face mask and snap')}
              </p>
            </div>
          </div>

          {view === 'camera' ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setFlashGlow((f) => !f)}
                className={`min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center transition ${
                  flashGlow ? 'bg-amber-400 text-zinc-950' : 'bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                }`}
                title={tr('إضاءة السيلفي', 'Screen flash glow')}
                aria-label={tr('إضاءة السيلفي', 'Screen flash glow')}
              >
                <Zap className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setTimerSeconds((t) => (t === 0 ? 3 : 0))}
                className={`min-h-[44px] px-2.5 rounded-2xl flex items-center gap-1 text-xs font-bold transition ${
                  timerSeconds === 3
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                }`}
                title={tr('مؤقت 3 ثوانٍ', '3s timer')}
                aria-label={tr('مؤقت التصوير', 'Capture timer')}
              >
                <Timer className="w-4 h-4" />
                <span>{timerSeconds === 3 ? '3s' : tr('فوري', '0s')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  uploadTokenRef.current += 1;
                  missCountRef.current = 0;
                  anchorRef.current = DEFAULT_FACE_ANCHOR;
                  setFaceDetected(false);
                  setUploadedPhotoImg(null);
                  setFacingMode((m) => (m === 'user' ? 'environment' : 'user'));
                }}
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 flex items-center justify-center transition"
                title={tr('تبديل الكاميرا (أمامية / خلفية)', 'Flip camera (front / back)')}
                aria-label={tr('تبديل الكاميرا', 'Flip camera')}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          ) : view === 'memories' ? (
            <button
              type="button"
              onClick={() => {
                setSelectedMemory(null);
                setView('camera');
              }}
              className="min-h-[44px] px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
            >
              <Camera className="w-4 h-4" />
              <span>{tr('تصوير جديد', 'Take Photo')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView('memories')}
              className="min-h-[44px] px-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
            >
              <Images className="w-4 h-4 text-amber-400" />
              <span>
                {tr('الذكريات', 'Memories')} ({memories.length})
              </span>
            </button>
          )}
        </div>

        {/* VIEW 1: LIVE CAMERA + FILTERS + BOTTOM "الذكريات" BUTTON */}
        {view === 'camera' && (
          <div className="flex-1 min-h-0 flex flex-col justify-between relative bg-zinc-950">
            {/* Hidden video stream element */}
            <video ref={videoRef} playsInline muted className="hidden" />

            {/* Camera Stage */}
            <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black">
              <canvas
                ref={canvasRef}
                width={PREVIEW_W}
                height={PREVIEW_H}
                onPointerDown={handlePointerDownStage}
                onPointerMove={handlePointerMoveStage}
                onPointerUp={handlePointerUpStage}
                onPointerCancel={handlePointerUpStage}
                className="w-full h-full object-contain touch-none"
              />

              {shutterFlash && (
                <div className="absolute inset-0 bg-white pointer-events-none z-20" />
              )}

              {countdown !== null && countdown > 0 && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none z-20">
                  <span className="w-24 h-24 rounded-full bg-black/70 border-4 border-amber-400 text-white text-4xl font-extrabold flex items-center justify-center tabular-nums shadow-2xl">
                    {countdown}
                  </span>
                </div>
              )}

              {/* Subtle guidance when a mask is selected but no face is visible */}
              {hasLiveSource && faceMaskId !== 'none' && !faceDetected && (
                <div className="pointer-events-none absolute bottom-3 inset-x-3 z-10 flex justify-center">
                  <div className="px-3.5 py-2 rounded-2xl bg-black/70 backdrop-blur-md border border-white/15 text-xs font-semibold text-zinc-100 flex items-center gap-2 shadow-lg">
                    {trackerStatus === 'loading' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                        <span>{tr('جاري تفعيل تتبع الوجه...', 'Loading face tracking...')}</span>
                      </>
                    ) : trackerStatus === 'unavailable' ? (
                      <span>
                        {tr(
                          'تعذر تفعيل كاشف الوجه في هذا المتصفح',
                          'Face detector unavailable on this browser'
                        )}
                      </span>
                    ) : (
                      <span>
                        {tr(
                          'لا يوجد وجه — وجّه الكاميرا نحو وجهك',
                          'No face detected — point camera at your face'
                        )}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Mask Position Fine Controls only when a face is actively detected */}
              {hasLiveSource && faceMaskId !== 'none' && faceDetected && (
                <div className="absolute top-3 end-3 z-10 flex items-center gap-1 bg-black/60 backdrop-blur-md border border-white/15 rounded-2xl p-1">
                  <span className="px-1.5 text-[10px] text-zinc-300 flex items-center gap-1">
                    <Move className="w-3 h-3" />
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setMaskOffset((p) => ({
                        ...p,
                        scale: Math.max(0.65, Math.round((p.scale - 0.1) * 100) / 100),
                      }))
                    }
                    className="w-8 h-8 rounded-xl hover:bg-white/15 text-white flex items-center justify-center"
                    aria-label={tr('تصغير القناع', 'Smaller mask')}
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMaskOffset((p) => ({
                        ...p,
                        scale: Math.min(1.5, Math.round((p.scale + 0.1) * 100) / 100),
                      }))
                    }
                    className="w-8 h-8 rounded-xl hover:bg-white/15 text-white flex items-center justify-center"
                    aria-label={tr('تكبير القناع', 'Larger mask')}
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  {(maskOffset.dx !== 0 || maskOffset.dy !== 0 || maskOffset.scale !== 1) && (
                    <button
                      type="button"
                      onClick={() => setMaskOffset({ dx: 0, dy: 0, scale: 1 })}
                      className="w-8 h-8 rounded-xl hover:bg-white/15 text-amber-300 flex items-center justify-center"
                      title={tr('إعادة ضبط مكان القناع', 'Reset mask position')}
                      aria-label={tr('إعادة ضبط القناع', 'Reset mask')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Clear uploaded fallback photo button */}
              {uploadedPhotoImg && (
                <button
                  type="button"
                  onClick={() => {
                    uploadTokenRef.current += 1;
                    missCountRef.current = 0;
                    anchorRef.current = DEFAULT_FACE_ANCHOR;
                    setFaceDetected(false);
                    setUploadedPhotoImg(null);
                  }}
                  className="absolute top-3 start-3 z-10 min-h-[38px] px-3 rounded-xl bg-black/70 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 border border-white/20"
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tr('العودة للكاميرا الحية', 'Back to live camera')}</span>
                </button>
              )}

              {/* Camera Error / Unavailable Fallback Overlay */}
              {!hasLiveSource && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-zinc-950/90 z-10 space-y-4">
                  <div className="w-16 h-16 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-amber-400">
                    {cameraError ? (
                      <Camera className="w-8 h-8" />
                    ) : (
                      <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                    )}
                  </div>
                  <div className="max-w-xs space-y-1.5">
                    <p className="text-sm font-bold text-white">
                      {cameraError
                        ? tr('الكاميرا غير متاحة حالياً', 'Camera unavailable right now')
                        : tr('جاري تشغيل الكاميرا...', 'Starting camera...')}
                    </p>
                    {cameraError && (
                      <p className="text-xs text-zinc-400 leading-relaxed">{cameraError}</p>
                    )}
                  </div>
                  <label className="min-h-[44px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition">
                    <Upload className="w-4 h-4" />
                    <span>{tr('اختيار صورة وتجربة الفلاتر', 'Upload photo to test filters')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadSampleImage}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Thumb-zone Controls: Face Masks + Color Filters + Shutter & Memories */}
            <div className="shrink-0 bg-zinc-950 border-t border-zinc-800/80 px-3 pt-2.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] space-y-2.5">
              {/* Row 1: AR Face Lenses */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                {SNAP_FACE_MASKS.map((mask) => {
                  const selected = faceMaskId === mask.id;
                  return (
                    <button
                      key={mask.id}
                      type="button"
                      onClick={() => setFaceMaskId(mask.id)}
                      className={`min-h-[44px] px-3 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition ${
                        selected
                          ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <span className="text-base leading-none">{mask.icon}</span>
                      <span>{language === 'en' ? mask.enLabel : mask.arLabel}</span>
                    </button>
                  );
                })}
              </div>

              {/* Row 2: Color Filters */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                {SNAP_COLOR_FILTERS.map((flt) => {
                  const selected = colorFilterId === flt.id;
                  return (
                    <button
                      key={flt.id}
                      type="button"
                      onClick={() => setColorFilterId(flt.id)}
                      className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 shrink-0 transition ${
                        selected
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full bg-gradient-to-br ${flt.swatchClass} shrink-0 border border-white/25`}
                      />
                      <span>{language === 'en' ? flt.enLabel : flt.arLabel}</span>
                    </button>
                  );
                })}
              </div>

              {/* Row 3: Memories Button ("الذكريات") + Capture Shutter + Upload Photo */}
              <div className="flex items-center justify-between gap-3 pt-1">
                {/* "الذكريات" Button right inside the shooting screen */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMemory(null);
                    setView('memories');
                  }}
                  className="min-h-[52px] min-w-[104px] px-2.5 py-1.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 flex items-center gap-2 transition"
                >
                  {memories[0]?.mediaUrl ? (
                    <img
                      src={memories[0].mediaUrl}
                      alt={tr('الذكريات', 'Memories')}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-xl object-cover border border-white/20 shrink-0"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                      <Images className="w-4 h-4" />
                    </span>
                  )}
                  <div className="text-start min-w-0">
                    <p className="text-xs font-extrabold text-white leading-tight">
                      {tr('الذكريات', 'Memories')}
                    </p>
                    <p className="text-[10px] text-zinc-400 tabular-nums">
                      {memories.length}
                    </p>
                  </div>
                </button>

                {/* Main Capture Shutter */}
                <button
                  type="button"
                  onClick={handleShutterPress}
                  disabled={!hasLiveSource || countdown !== null}
                  aria-label={tr('التقاط الصورة', 'Capture photo')}
                  className="w-[72px] h-[72px] rounded-full border-4 border-white p-1 flex items-center justify-center transition active:scale-95 disabled:opacity-40 shrink-0"
                >
                  <span
                    className={`w-full h-full rounded-full transition ${
                      faceMaskId !== 'none'
                        ? 'bg-gradient-to-br from-amber-300 via-yellow-400 to-rose-400'
                        : 'bg-white'
                    }`}
                  />
                </button>

                {/* Upload Portrait / Gallery Fallback */}
                <label className="min-h-[52px] min-w-[104px] px-2.5 py-1.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 flex items-center justify-center gap-2 cursor-pointer transition">
                  <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-zinc-200">
                    {tr('من الجهاز', 'Gallery')}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadSampleImage}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: CAPTURED PREVIEW & SAVE TO PERMANENT MEMORIES */}
        {view === 'preview' && (
          <div className="flex-1 min-h-0 flex flex-col justify-between bg-zinc-950">
            <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 bg-black overflow-hidden">
              {capturedDataUrl ? (
                <img
                  src={capturedDataUrl}
                  alt={tr('الصورة الملتقطة', 'Captured photo')}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl"
                />
              ) : (
                <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
              )}

              <button
                type="button"
                onClick={() => {
                  captureTokenRef.current += 1;
                  missCountRef.current = 0;
                  anchorRef.current = uploadedPhotoImg ? anchorRef.current : DEFAULT_FACE_ANCHOR;
                  setFaceDetected(uploadedPhotoImg ? faceDetected : false);
                  setCapturedDataUrl(null);
                  setRawCaptureImg(null);
                  setSavedSuccessId(null);
                  setView('camera');
                }}
                className="absolute top-3 start-3 min-h-[40px] px-3 rounded-xl bg-black/70 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 border border-white/20"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{tr('إعادة التصوير', 'Retake')}</span>
              </button>

              {faceMaskId !== 'none' && !rawCaptureAnchor.detected && (
                <div className="pointer-events-none absolute bottom-3 inset-x-3 flex justify-center">
                  <div className="px-3.5 py-2 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 text-xs font-semibold text-zinc-100 shadow-lg">
                    {tr('لا يوجد وجه في هذه الصورة لتركيب الفلتر', 'No face detected in this photo')}
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 bg-zinc-950 border-t border-zinc-800 px-3.5 py-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] space-y-2.5">
              {/* Post-capture Filter & Mask fine tuning */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {SNAP_FACE_MASKS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setFaceMaskId(m.id);
                      setSavedSuccessId(null);
                    }}
                    className={`min-h-[36px] px-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1 shrink-0 ${
                      faceMaskId === m.id
                        ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    <span>{m.icon}</span>
                    <span>{language === 'en' ? m.enLabel : m.arLabel}</span>
                  </button>
                ))}
              </div>

              <div className="relative flex items-center">
                <Type className="w-4 h-4 text-zinc-400 absolute start-3 pointer-events-none" />
                <input
                  type="text"
                  maxLength={70}
                  value={caption}
                  onChange={(e) => {
                    setCaption(e.target.value);
                    setSavedSuccessId(null);
                  }}
                  placeholder={tr('أضف نصاً على الصورة (اختياري)...', 'Add caption overlay (optional)...')}
                  className="w-full h-11 ps-9 pe-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSaveToMemories}
                  disabled={savingMemory || Boolean(savedSuccessId)}
                  className={`col-span-2 min-h-[48px] px-4 rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 transition ${
                    savedSuccessId
                      ? 'bg-emerald-600/20 border border-emerald-500 text-emerald-300'
                      : 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                  }`}
                >
                  {savingMemory ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{tr('جاري الحفظ في السحابة...', 'Saving to cloud...')}</span>
                    </>
                  ) : savedSuccessId ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{tr('تم الحفظ في ذكرياتك الدائمة', 'Saved to Private Memories')}</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{tr('حفظ في الذكريات', 'Save to Memories')}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!capturedDataUrl || Boolean(publishingAction)}
                  onClick={handlePublishCaptureAsStory}
                  className="min-h-[44px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-100 flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {publishingAction === 'story' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>{tr('نشر كقصة 24س', 'Share 24h Story')}</span>
                </button>

                <button
                  type="button"
                  disabled={!capturedDataUrl || Boolean(publishingAction)}
                  onClick={() =>
                    capturedDataUrl &&
                    handleDownloadDataUrl(capturedDataUrl, `inwhatgrap-snap-${Date.now()}.jpg`)
                  }
                  className="min-h-[44px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-100 flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-sky-400" />
                  <span>{tr('تنزيل للجهاز', 'Download')}</span>
                </button>
              </div>

              {savedSuccessId && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setView('memories')}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Images className="w-4 h-4" />
                    <span>{tr('فتح الذكريات الآن', 'Open Memories')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(publishingAction)}
                    onClick={handlePublishCaptureAsPost}
                    className="min-h-[42px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center gap-1.5"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-rose-400" />
                    <span>{tr('نشر كمنشور', 'Post to Feed')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 3: PRIVATE PERMANENT MEMORIES GALLERY ("الذكريات") */}
        {view === 'memories' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {selectedMemory ? (
              <div className="flex-1 min-h-0 flex flex-col justify-between bg-zinc-950 text-white">
                <div className="px-3.5 py-2.5 border-b border-zinc-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMemory(null)}
                    className="min-h-[40px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-zinc-200 flex items-center gap-1.5"
                  >
                    <span>{tr('رجوع للذكريات', 'Back to Memories')}</span>
                  </button>
                  <div className="text-end text-[11px] text-zinc-400">
                    <p className="font-bold text-white">
                      {selectedMemory.faceMaskLabel
                        ? `${selectedMemory.faceMaskLabel} · ${selectedMemory.filterLabel}`
                        : selectedMemory.filterLabel}
                    </p>
                    <p>{formatRelativeTime(selectedMemory.createdAt, language)}</p>
                  </div>
                </div>

                <div className="flex-1 min-h-0 flex items-center justify-center p-3 bg-black">
                  <img
                    src={selectedMemory.mediaUrl}
                    alt={selectedMemory.caption || selectedMemory.filterLabel}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain rounded-2xl"
                  />
                </div>

                <div className="shrink-0 p-3.5 bg-zinc-950 border-t border-zinc-800 space-y-2.5">
                  {selectedMemory.caption && (
                    <p className="text-xs text-zinc-200 text-center">{selectedMemory.caption}</p>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      disabled={Boolean(memoryActionBusy)}
                      onClick={() => handlePublishMemoryAsStory(selectedMemory)}
                      className="min-h-[44px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{tr('قصة 24س', '24h Story')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(memoryActionBusy)}
                      onClick={() => handlePublishMemoryAsPost(selectedMemory)}
                      className="min-h-[44px] px-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Film className="w-3.5 h-3.5 text-rose-400" />
                      <span>{tr('نشر كمنشور', 'Post')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadDataUrl(
                          selectedMemory.mediaUrl,
                          `inwhatgrap-memory-${selectedMemory.id}.jpg`
                        )
                      }
                      className="min-h-[44px] px-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-400" />
                      <span>{tr('تنزيل', 'Download')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMemory(selectedMemory)}
                      className="min-h-[44px] px-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{tr('حذف', 'Delete')}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* Private Vault Info & Filter Tabs */}
                <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2.5">
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
                    <Lock className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {tr(
                        'جميع صور الذكريات خاصة بك وحدك ومحفوظة بشكل دائم في سحابة حسابك.',
                        'All Memories are private to you and stored permanently in your cloud account.'
                      )}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMemoriesFilter('all')}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold transition ${
                        memoriesFilter === 'all'
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-zinc-900'
                          : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {tr('كل الذكريات', 'All Memories')} ({memories.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemoriesFilter('masks')}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold transition ${
                        memoriesFilter === 'masks'
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-zinc-900'
                          : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {tr('بفلاتر الوجه', 'With Face Masks')} (
                      {memories.filter((m) => m.faceMaskId && m.faceMaskId !== 'none').length})
                    </button>
                  </div>
                </div>

                {/* Memories Grid */}
                <div className="flex-1 overflow-y-auto p-3.5">
                  {filteredMemories.length === 0 ? (
                    <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center p-6 space-y-3">
                      <div className="w-16 h-16 rounded-3xl bg-amber-100 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300 flex items-center justify-center">
                        <Images className="w-8 h-8" />
                      </div>
                      <div className="space-y-1 max-w-xs">
                        <p className="text-sm font-bold">
                          {tr('لا توجد صور محفوظة في الذكريات بعد', 'No saved Memories yet')}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                          {tr(
                            'صوّر وجهك مع فلاتر وأقنعة سناب ثم اضغط «حفظ في الذكريات» لتبقى محفوظة هنا بشكل دائم.',
                            'Take a photo with face filters and tap "Save to Memories" to keep it here permanently.'
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setView('camera')}
                        className="min-h-[44px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{tr('افتح الكاميرا وصوّر الآن', 'Open camera & snap')}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {filteredMemories.map((mem) => (
                        <div
                          key={mem.id}
                          onClick={() => setSelectedMemory(mem)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedMemory(mem);
                            }
                          }}
                          className="group relative aspect-[3/4] rounded-2xl overflow-hidden bg-zinc-900 border border-slate-200 dark:border-zinc-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <img
                            src={mem.mediaUrl}
                            alt={mem.caption || mem.filterLabel}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                          <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white">
                            <p className="text-[11px] font-bold truncate">
                              {mem.faceMaskLabel || mem.filterLabel}
                            </p>
                            <p className="text-[10px] text-zinc-300">
                              {formatRelativeTime(mem.createdAt, language)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteMemory(mem);
                            }}
                            aria-label={tr('حذف الذكرى', 'Delete memory')}
                            className="absolute top-2 end-2 w-8 h-8 rounded-full bg-black/60 hover:bg-rose-600 text-white flex items-center justify-center transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirm Delete Memory Dialog */}
      {confirmDeleteMemory && (
        <div
          className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteMemory(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4 text-slate-900 dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">
                  {tr('حذف الصورة من الذكريات', 'Delete memory photo')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                  {tr(
                    'هل تريد حذف هذه الصورة نهائياً من ذكرياتك الخاصة؟',
                    'Are you sure you want to permanently remove this photo from your Memories?'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setConfirmDeleteMemory(null)}
                className="min-h-[42px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                {tr('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => handleDeleteMemory(confirmDeleteMemory)}
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tr('حذف نهائياً', 'Delete permanently')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
