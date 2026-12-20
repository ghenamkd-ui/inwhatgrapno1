import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, MoreVertical, RotateCcw, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface ImageLightboxModalProps {
  src: string | null;
  caption?: string;
  authorName?: string;
  onRequestDelete?: () => void;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  src,
  caption,
  authorName,
  onRequestDelete,
  onClose,
}) => {
  const { tr } = useLanguage();
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const pinchDistRef = useRef<number | null>(null);

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setMenuOpen(false);
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      } else if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(4, Math.round((s + 0.35) * 100) / 100));
      } else if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(1, Math.round((s - 0.35) * 100) / 100);
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [src, onClose]);

  if (!src) return null;

  const zoomBy = (delta: number) => {
    setScale((prev) => {
      const next = Math.max(1, Math.min(4, Math.round((prev + delta) * 100) / 100));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsFullscreen((f) => !f);
      }
    } catch {
      setIsFullscreen((f) => !f);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDistRef.current = Math.hypot(dx, dy);
    } else if (e.touches.length === 1 && scale > 1) {
      draggingRef.current = true;
      dragStartRef.current = {
        x: e.touches[0].clientX - offset.x,
        y: e.touches[0].clientY - offset.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchDistRef.current;
      pinchDistRef.current = dist;
      setScale((prev) => {
        const next = Math.max(1, Math.min(4, Math.round(prev * ratio * 100) / 100));
        if (next <= 1) setOffset({ x: 0, y: 0 });
        return next;
      });
    } else if (e.touches.length === 1 && draggingRef.current && scale > 1) {
      setOffset({
        x: e.touches[0].clientX - dragStartRef.current.x,
        y: e.touches[0].clientY - dragStartRef.current.y,
      });
    }
  };

  const handleTouchEnd = () => {
    pinchDistRef.current = null;
    draggingRef.current = false;
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-md flex flex-col justify-between select-none"
      onWheel={(e) => {
        e.preventDefault();
        zoomBy(e.deltaY < 0 ? 0.25 : -0.25);
      }}
    >
      {/* Top Toolbar */}
      <div className="relative z-20 px-4 py-3 flex items-center justify-between gap-3 bg-gradient-to-b from-black/80 to-transparent">
        <div className="min-w-0 text-white">
          {authorName && <p className="text-sm font-bold truncate">{authorName}</p>}
          <p className="text-[11px] text-zinc-300 tabular-nums">
            {tr(
              `التكبير: ${Math.round(scale * 100)}% · اسحب للتحريك عند التكبير أو انقر مرتين`,
              `Zoom: ${Math.round(scale * 100)}% · Drag to pan or double-tap`
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => zoomBy(-0.5)}
            disabled={scale <= 1}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center disabled:opacity-40"
            title={tr('تصغير', 'Zoom out')}
            aria-label={tr('تصغير', 'Zoom out')}
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(0.5)}
            disabled={scale >= 4}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center disabled:opacity-40"
            title={tr('تكبير', 'Zoom in')}
            aria-label={tr('تكبير', 'Zoom in')}
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          {scale > 1 && (
            <button
              type="button"
              onClick={resetZoom}
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
              title={tr('الحجم الأصلي', 'Reset zoom')}
              aria-label={tr('إعادة الضبط', 'Reset zoom')}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
            title={isFullscreen ? tr('إنهاء ملء الشاشة', 'Exit fullscreen') : tr('ملء الشاشة', 'Fullscreen')}
            aria-label={tr('ملء الشاشة', 'Fullscreen')}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          {onRequestDelete && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                title={tr('خيارات', 'Options')}
                aria-label={tr('خيارات', 'Options')}
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {menuOpen && (
                <div className="absolute end-0 mt-2 w-40 rounded-2xl bg-zinc-900/95 border border-zinc-700 shadow-2xl py-1.5 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onRequestDelete();
                    }}
                    className="w-full px-3.5 py-2 text-start text-xs font-semibold text-rose-400 hover:bg-rose-600/20 flex items-center gap-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr('حذف المقطع / الصورة', 'Delete photo / clip')}</span>
                  </button>
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
              }
              onClose();
            }}
            className="w-10 h-10 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white flex items-center justify-center"
            title={tr('إغلاق', 'Close')}
            aria-label={tr('إغلاق', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Zoomable Image Stage */}
      <div
        className="flex-1 overflow-hidden flex items-center justify-center p-2 cursor-grab active:cursor-grabbing"
        onDoubleClick={() => {
          if (scale > 1) resetZoom();
          else setScale(2.25);
        }}
        onMouseDown={(e) => {
          if (scale <= 1) return;
          draggingRef.current = true;
          dragStartRef.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
        }}
        onMouseMove={(e) => {
          if (!draggingRef.current || scale <= 1) return;
          setOffset({
            x: e.clientX - dragStartRef.current.x,
            y: e.clientY - dragStartRef.current.y,
          });
        }}
        onMouseUp={() => {
          draggingRef.current = false;
        }}
        onMouseLeave={() => {
          draggingRef.current = false;
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <img
          src={src}
          alt={caption || tr('صورة مكبرة', 'Zoomed image')}
          referrerPolicy="no-referrer"
          draggable={false}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transition: draggingRef.current ? 'none' : 'transform 160ms ease-out',
          }}
          className="max-w-full max-h-[82vh] object-contain rounded-lg"
        />
      </div>

      {/* Optional Caption Footer */}
      {caption && (
        <div className="relative z-20 px-5 py-3 bg-gradient-to-t from-black/85 to-transparent text-center">
          <p className="text-xs sm:text-sm text-zinc-100 max-w-2xl mx-auto leading-relaxed">
            {caption}
          </p>
        </div>
      )}
    </div>
  );
};
