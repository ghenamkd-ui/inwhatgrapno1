import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Download,
  FileDown,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  Maximize2,
  Minus,
  Palette,
  Pause,
  Play,
  Plus,
  Presentation,
  Send,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { PostItem, StoryItem } from '../types';
import { apiRequest, fileToDataUrl, uploadDataUrl, uploadMediaFile } from '../utils/api';
import {
  buildLocalPresentationDeck,
  executeSlideCommand,
  type DeckStyleKey,
} from '../utils/presentationCommands';

import { useLanguage } from '../contexts/LanguageContext';

type StudioProjectKind = 'image' | 'video' | 'presentation';
type CanvasAspect = '1:1' | '9:16' | '16:9';
type SlideMotion = 'none' | 'zoom' | 'slide' | 'pulse';
type SlideTransition =
  | 'none'
  | 'fade'
  | 'push-right'
  | 'push-left'
  | 'push-up'
  | 'cover'
  | 'zoom'
  | 'flip'
  | 'wipe'
  | 'split';

const SLIDE_TRANSITION_META: Array<{
  key: SlideTransition;
  label: string;
  labelEn: string;
  shortLabel: string;
  shortLabelEn: string;
  inAnim: string;
  outAnim: string;
}> = [
  { key: 'none', label: 'بدون انتقال', labelEn: 'No transition', shortLabel: 'بدون', shortLabelEn: 'None', inAnim: '', outAnim: '' },
  { key: 'fade', label: 'تلاشي ناعم (Fade)', labelEn: 'Smooth Fade', shortLabel: 'تلاشي', shortLabelEn: 'Fade', inAnim: 'pptFadeIn', outAnim: 'pptFadeOut' },
  { key: 'push-right', label: 'دفع أفقي ←', labelEn: 'Push Left ←', shortLabel: 'دفع ←', shortLabelEn: 'Push ←', inAnim: 'pptPushRightIn', outAnim: 'pptPushRightOut' },
  { key: 'push-left', label: 'دفع أفقي →', labelEn: 'Push Right →', shortLabel: 'دفع →', shortLabelEn: 'Push →', inAnim: 'pptPushLeftIn', outAnim: 'pptPushLeftOut' },
  { key: 'push-up', label: 'دفع للأعلى ↑', labelEn: 'Push Up ↑', shortLabel: 'أعلى ↑', shortLabelEn: 'Up ↑', inAnim: 'pptPushUpIn', outAnim: 'pptPushUpOut' },
  { key: 'cover', label: 'تغطية انسيابية', labelEn: 'Smooth Cover', shortLabel: 'تغطية', shortLabelEn: 'Cover', inAnim: 'pptCoverIn', outAnim: 'pptCoverOut' },
  { key: 'zoom', label: 'تكبير متدرج', labelEn: 'Zoom Scale', shortLabel: 'تكبير', shortLabelEn: 'Zoom', inAnim: 'pptZoomIn', outAnim: 'pptZoomOut' },
  { key: 'flip', label: 'قلب ثلاثي الأبعاد', labelEn: '3D Flip', shortLabel: 'قلب 3D', shortLabelEn: '3D Flip', inAnim: 'pptFlipIn', outAnim: 'pptFlipOut' },
  { key: 'wipe', label: 'مسح تدريجي (Wipe)', labelEn: 'Gradual Wipe', shortLabel: 'مسح', shortLabelEn: 'Wipe', inAnim: 'pptWipeIn', outAnim: 'pptFadeOut' },
  { key: 'split', label: 'انفتاح ستائري (Split)', labelEn: 'Curtain Split', shortLabel: 'انفتاح', shortLabelEn: 'Split', inAnim: 'pptSplitIn', outAnim: 'pptFadeOut' },
];

function getTransitionMeta(kind?: SlideTransition, lang: 'ar' | 'en' = 'ar') {
  const item = SLIDE_TRANSITION_META.find((t) => t.key === kind) || SLIDE_TRANSITION_META[0];
  return {
    ...item,
    displayLabel: lang === 'en' ? item.labelEn : item.label,
    displayShortLabel: lang === 'en' ? item.shortLabelEn : item.shortLabel,
  };
}

interface DesignElement {
  id: string;
  type: 'text' | 'shape' | 'image';
  x: number; // % 0..100 (left edge)
  y: number; // % 0..100 (top edge)
  w: number; // % 5..100
  h: number; // % 5..100
  opacity: number;
  // Text
  text?: string;
  fontSize?: number; // px relative to 1080 base width
  fontWeight?: '400' | '700';
  color?: string;
  textAlign?: 'right' | 'center' | 'left';
  bgColor?: string;
  // Shape
  shapeKind?: 'rect' | 'circle' | 'line';
  borderRadius?: number;
  // Image
  src?: string;
}

interface DesignSlide {
  id: string;
  name: string;
  bgType: 'solid' | 'gradient';
  bgColor1: string;
  bgColor2: string;
  motion: SlideMotion;
  transition?: SlideTransition;
  transitionDurationMs?: number;
  durationSec: number;
  elements: DesignElement[];
}

interface StudioTemplate {
  id: string;
  label: string;
  kind: StudioProjectKind;
  aspect: CanvasAspect;
  slides: DesignSlide[];
}

interface DesignStudioViewProps {
  onPublishedPost: (post: PostItem, snapCount?: number) => void;
  onPublishedStory: (story: StoryItem, snapCount?: number) => void;
  onNotify?: (msg: string) => void;
}

function getAspectDimensions(lang: 'ar' | 'en'): Record<CanvasAspect, { w: number; h: number; label: string }> {
  return {
    '1:1': { w: 1080, h: 1080, label: lang === 'en' ? 'Square 1:1' : 'مربع 1:1' },
    '9:16': { w: 1080, h: 1920, label: lang === 'en' ? 'Vertical 9:16' : 'عمودي 9:16' },
    '16:9': { w: 1280, h: 720, label: lang === 'en' ? 'Widescreen 16:9' : 'عرضي 16:9' },
  };
}

function getBgPresets(lang: 'ar' | 'en'): Array<{ label: string; bgType: 'solid' | 'gradient'; c1: string; c2: string }> {
  return [
    { label: lang === 'en' ? 'Deep Emerald' : 'زمردي داكن', bgType: 'gradient', c1: '#064e3b', c2: '#0f766e' },
    { label: lang === 'en' ? 'Golden Dawn' : 'فجر ذهبي', bgType: 'gradient', c1: '#f59e0b', c2: '#e11d48' },
    { label: lang === 'en' ? 'Sleek Night' : 'ليلي أنيق', bgType: 'gradient', c1: '#0f172a', c2: '#1e293b' },
    { label: lang === 'en' ? 'Soft Sky' : 'سماوي ناعم', bgType: 'gradient', c1: '#0284c7', c2: '#0f766e' },
    { label: lang === 'en' ? 'Clean White' : 'أبيض نظيف', bgType: 'solid', c1: '#ffffff', c2: '#f8fafc' },
    { label: lang === 'en' ? 'Warm Sand' : 'رملي دافئ', bgType: 'solid', c1: '#fef3c7', c2: '#fde68a' },
  ];
}

function getTemplates(lang: 'ar' | 'en'): StudioTemplate[] {
  const isEn = lang === 'en';
  const align: 'right' | 'left' = isEn ? 'left' : 'right';
  return [
    {
      id: 'tpl_poster_quote',
      label: isEn ? 'Quote & Announcement Card' : 'بطاقة اقتباس وإعلان',
      kind: 'image',
      aspect: '1:1',
      slides: [
        {
          id: 'sl_q1',
          name: isEn ? 'Main Design' : 'التصميم الرئيسي',
          bgType: 'gradient',
          bgColor1: '#064e3b',
          bgColor2: '#0f766e',
          motion: 'none',
          durationSec: 3,
          elements: [
            {
              id: 'el_q_bg',
              type: 'shape',
              shapeKind: 'circle',
              x: 62,
              y: -8,
              w: 48,
              h: 48,
              color: '#10b981',
              opacity: 0.22,
              borderRadius: 999,
            },
            {
              id: 'el_q_card',
              type: 'shape',
              shapeKind: 'rect',
              x: 8,
              y: 16,
              w: 84,
              h: 68,
              color: '#ffffff',
              opacity: 0.12,
              borderRadius: 36,
            },
            {
              id: 'el_q_title',
              type: 'text',
              x: 12,
              y: 26,
              w: 76,
              h: 28,
              text: isEn ? 'Create an unforgettable impact every day' : 'اصنع أثراً لا يُنسى في كل يوم جديد',
              fontSize: 64,
              fontWeight: '700',
              color: '#ffffff',
              textAlign: 'center',
              opacity: 1,
            },
            {
              id: 'el_q_sub',
              type: 'text',
              x: 16,
              y: 58,
              w: 68,
              h: 16,
              text: isEn ? 'Designed directly inside inwhatgrap Studio' : 'صُمم مباشرة داخل استوديو inwhatgrap',
              fontSize: 32,
              fontWeight: '400',
              color: '#d1fae5',
              textAlign: 'center',
              opacity: 0.95,
            },
          ],
        },
      ],
    },
    {
      id: 'tpl_reel_promo',
      label: isEn ? 'Animated Promo Reel' : 'ريلز ترويجي متحرك',
      kind: 'video',
      aspect: '9:16',
      slides: [
        {
          id: 'sl_r1',
          name: isEn ? 'Scene 1 · Title' : 'المشهد 1 · العنوان',
          bgType: 'gradient',
          bgColor1: '#0f172a',
          bgColor2: '#065f46',
          motion: 'zoom',
          transition: 'zoom',
          transitionDurationMs: 650,
          durationSec: 2.5,
          elements: [
            {
              id: 'el_r1_ring',
              type: 'shape',
              shapeKind: 'circle',
              x: 15,
              y: 20,
              w: 70,
              h: 39,
              color: '#10b981',
              opacity: 0.25,
              borderRadius: 999,
            },
            {
              id: 'el_r1_txt',
              type: 'text',
              x: 10,
              y: 34,
              w: 80,
              h: 22,
              text: isEn ? 'New 2026 Collection Launch' : 'إطلاق التشكيلة الجديدة 2026',
              fontSize: 72,
              fontWeight: '700',
              color: '#ffffff',
              textAlign: 'center',
              opacity: 1,
            },
            {
              id: 'el_r1_cta',
              type: 'text',
              x: 20,
              y: 64,
              w: 60,
              h: 10,
              text: isEn ? 'View Details Now' : 'شاهد التفاصيل الآن',
              fontSize: 36,
              fontWeight: '700',
              color: '#0f172a',
              bgColor: '#fbbf24',
              textAlign: 'center',
              borderRadius: 18,
              opacity: 1,
            },
          ],
        },
        {
          id: 'sl_r2',
          name: isEn ? 'Scene 2 · Feature' : 'المشهد 2 · الميزة',
          bgType: 'gradient',
          bgColor1: '#be123c',
          bgColor2: '#f59e0b',
          motion: 'slide',
          transition: 'push-right',
          transitionDurationMs: 650,
          durationSec: 2.5,
          elements: [
            {
              id: 'el_r2_txt',
              type: 'text',
              x: 10,
              y: 38,
              w: 80,
              h: 22,
              text: isEn ? 'High quality & modern design' : 'جودة عالية وتصميم عربي احترافي',
              fontSize: 66,
              fontWeight: '700',
              color: '#ffffff',
              textAlign: 'center',
              opacity: 1,
            },
          ],
        },
      ],
    },
    {
      id: 'tpl_deck_pitch',
      label: isEn ? 'Pro Presentation (3 Slides)' : 'عرض تقديمي احترافي (3 شرائح)',
      kind: 'presentation',
      aspect: '16:9',
      slides: [
        {
          id: 'sl_p1',
          name: isEn ? '1. Cover' : '1. الغلاف',
          bgType: 'gradient',
          bgColor1: '#0f172a',
          bgColor2: '#1e293b',
          motion: 'zoom',
          transition: 'zoom',
          transitionDurationMs: 650,
          durationSec: 3,
          elements: [
            {
              id: 'el_p1_bar',
              type: 'shape',
              shapeKind: 'rect',
              x: 8,
              y: 22,
              w: 12,
              h: 2,
              color: '#10b981',
              opacity: 1,
              borderRadius: 6,
            },
            {
              id: 'el_p1_h1',
              type: 'text',
              x: 8,
              y: 28,
              w: 84,
              h: 24,
              text: isEn ? 'Creative Project Plan 2026' : 'خطة المشروع الإبداعية 2026',
              fontSize: 74,
              fontWeight: '700',
              color: '#ffffff',
              textAlign: align,
              opacity: 1,
            },
            {
              id: 'el_p1_sub',
              type: 'text',
              x: 8,
              y: 56,
              w: 75,
              h: 16,
              text: isEn ? 'Presentation crafted in inwhatgrap Studio' : 'عرض تقديمي مصمم في استوديو inwhatgrap',
              fontSize: 36,
              fontWeight: '400',
              color: '#94a3b8',
              textAlign: align,
              opacity: 1,
            },
          ],
        },
        {
          id: 'sl_p2',
          name: isEn ? '2. Key Objectives' : '2. الأهداف الرئيسية',
          bgType: 'solid',
          bgColor1: '#f8fafc',
          bgColor2: '#e2e8f0',
          motion: 'slide',
          transition: 'push-right',
          transitionDurationMs: 650,
          durationSec: 3,
          elements: [
            {
              id: 'el_p2_h',
              type: 'text',
              x: 8,
              y: 12,
              w: 84,
              h: 16,
              text: isEn ? 'Upcoming Phase Goals' : 'أهداف المرحلة القادمة',
              fontSize: 58,
              fontWeight: '700',
              color: '#0f172a',
              textAlign: align,
              opacity: 1,
            },
            {
              id: 'el_p2_b1',
              type: 'text',
              x: isEn ? 8 : 52,
              y: 34,
              w: 40,
              h: 44,
              text: isEn ? '01. Enhance visual identity and publish interactive content daily' : '01. تطوير الهوية البصرية ونشر المحتوى التفاعلي يومياً',
              fontSize: 34,
              fontWeight: '700',
              color: '#ffffff',
              bgColor: '#059669',
              borderRadius: 24,
              textAlign: align,
              opacity: 1,
            },
            {
              id: 'el_p2_b2',
              type: 'text',
              x: isEn ? 52 : 8,
              y: 34,
              w: 40,
              h: 44,
              text: isEn ? '02. Launch weekly challenges and grow member engagement' : '02. إطلاق التحديات الأسبوعية وزيادة التفاعل بين الأعضاء',
              fontSize: 34,
              fontWeight: '700',
              color: '#0f172a',
              bgColor: '#fde68a',
              borderRadius: 24,
              textAlign: align,
              opacity: 1,
            },
          ],
        },
        {
          id: 'sl_p3',
          name: isEn ? '3. Closing' : '3. الختام',
          bgType: 'gradient',
          bgColor1: '#059669',
          bgColor2: '#0f766e',
          motion: 'pulse',
          transition: 'fade',
          transitionDurationMs: 750,
          durationSec: 3,
          elements: [
            {
              id: 'el_p3_h',
              type: 'text',
              x: 12,
              y: 36,
              w: 76,
              h: 26,
              text: isEn ? 'Thank you for watching' : 'شكراً لحسن استماعكم',
              fontSize: 74,
              fontWeight: '700',
              color: '#ffffff',
              textAlign: 'center',
              opacity: 1,
            },
          ],
        },
      ],
    },
  ];
}

function cloneSlides(slides: DesignSlide[]): DesignSlide[] {
  return JSON.parse(JSON.stringify(slides)) as DesignSlide[];
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function renderSlideToCanvas(
  ctx: CanvasRenderingContext2D,
  slide: DesignSlide,
  width: number,
  height: number,
  progress: number,
  imageCache: Map<string, HTMLImageElement>,
  lang: 'ar' | 'en' = 'ar'
) {
  ctx.clearRect(0, 0, width, height);

  // Background
  if (slide.bgType === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, slide.bgColor1);
    grad.addColorStop(1, slide.bgColor2);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = slide.bgColor1;
  }
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  if (slide.motion === 'zoom') {
    const scale = 1 + 0.05 * progress;
    ctx.translate(width / 2, height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-width / 2, -height / 2);
  } else if (slide.motion === 'slide') {
    const ease = Math.min(1, progress * 2.5);
    const offset = (1 - ease) * width * 0.06;
    ctx.translate(offset, 0);
  } else if (slide.motion === 'pulse') {
    const scale = 1 + 0.03 * Math.sin(progress * Math.PI * 2);
    ctx.translate(width / 2, height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-width / 2, -height / 2);
  }

  const baseScale = width / 1080;

  for (const el of slide.elements) {
    const ex = (el.x / 100) * width;
    const ey = (el.y / 100) * height;
    const ew = (el.w / 100) * width;
    const eh = (el.h / 100) * height;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, el.opacity ?? 1));

    if (el.type === 'shape') {
      ctx.fillStyle = el.color || '#10b981';
      if (el.shapeKind === 'circle') {
        ctx.beginPath();
        ctx.ellipse(ex + ew / 2, ey + eh / 2, ew / 2, eh / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        drawRoundedRectPath(ctx, ex, ey, ew, eh, (el.borderRadius || 0) * baseScale);
        ctx.fill();
      }
    } else if (el.type === 'image' && el.src) {
      const img = imageCache.get(el.src);
      if (img && img.complete && img.naturalWidth > 0) {
        drawRoundedRectPath(ctx, ex, ey, ew, eh, (el.borderRadius || 0) * baseScale);
        ctx.clip();
        const imgAspect = img.naturalWidth / img.naturalHeight;
        const boxAspect = ew / eh;
        let dw = ew;
        let dh = eh;
        let dx = ex;
        let dy = ey;
        if (imgAspect > boxAspect) {
          dw = eh * imgAspect;
          dx = ex - (dw - ew) / 2;
        } else {
          dh = ew / imgAspect;
          dy = ey - (dh - eh) / 2;
        }
        ctx.drawImage(img, dx, dy, dw, dh);
      }
    } else if (el.type === 'text' && el.text) {
      if (el.bgColor) {
        ctx.fillStyle = el.bgColor;
        drawRoundedRectPath(ctx, ex, ey, ew, eh, (el.borderRadius || 16) * baseScale);
        ctx.fill();
      }
      const fontSizePx = Math.max(16, (el.fontSize || 48) * baseScale);
      ctx.font = `${el.fontWeight || '700'} ${fontSizePx}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = el.color || '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.direction = lang === 'en' ? 'ltr' : 'rtl';
      const pad = el.bgColor ? 24 * baseScale : 8 * baseScale;
      const lines = wrapTextLines(ctx, el.text, Math.max(40, ew - pad * 2));
      const lineHeight = fontSizePx * 1.35;
      const totalH = lines.length * lineHeight;
      let startY = ey + Math.max(lineHeight / 2, (eh - totalH) / 2 + lineHeight / 2);

      const align = el.textAlign || 'center';
      ctx.textAlign = align;
      const anchorX =
        align === 'right'
          ? ex + ew - pad
          : align === 'left'
            ? ex + pad
            : ex + ew / 2;

      for (const line of lines) {
        ctx.fillText(line, anchorX, startY);
        startY += lineHeight;
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

export const DesignStudioView: React.FC<DesignStudioViewProps> = ({
  onPublishedPost,
  onPublishedStory,
  onNotify,
}) => {
  const { tr, language, isRtl } = useLanguage();
  const templates = getTemplates(language);
  const aspectDimensions = getAspectDimensions(language);
  const bgPresets = getBgPresets(language);

  const [projectKind, setProjectKind] = useState<StudioProjectKind>('image');
  const [aspect, setAspect] = useState<CanvasAspect>('1:1');
  const [slides, setSlides] = useState<DesignSlide[]>(() => cloneSlides(getTemplates(language)[0].slides));
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [selectedElId, setSelectedElId] = useState<string | null>(
    getTemplates(language)[0].slides[0]?.elements[2]?.id || null
  );
  const [leftToolTab, setLeftToolTab] = useState<
    'templates' | 'text' | 'elements' | 'media' | 'transitions'
  >('templates');

  // Playback / Slideshow Preview & PowerPoint Transitions
  const [isPlaying, setIsPlaying] = useState(false);
  const [playTick, setPlayTick] = useState(0);
  const [fullscreenDeck, setFullscreenDeck] = useState(false);
  const [outgoingSlide, setOutgoingSlide] = useState<DesignSlide | null>(null);
  const [slideAnimNonce, setSlideAnimNonce] = useState(0);
  const [activeTransition, setActiveTransition] = useState<{
    kind: SlideTransition;
    durationMs: number;
    key: number;
  } | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const activeSlideIndexRef = useRef(activeSlideIndex);
  activeSlideIndexRef.current = activeSlideIndex;

  // Export / Publish state
  const [exporting, setExporting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishCaption, setPublishCaption] = useState('');
  const [publishTarget, setPublishTarget] = useState<'post' | 'reel' | 'story'>('post');

  // Instant Command-Based Presentation Builder state (zero external AI calls)
  const [showAiDeckModal, setShowAiDeckModal] = useState(false);
  const [aiDeckTopic, setAiDeckTopic] = useState('');
  const [aiDeckAudience, setAiDeckAudience] = useState('');
  const [aiDeckNotes, setAiDeckNotes] = useState('');
  const [aiDeckSlideCount, setAiDeckSlideCount] = useState<number>(5);
  const [aiDeckStyle, setAiDeckStyle] = useState<DeckStyleKey>('modern');
  const [generatingAiDeck, setGeneratingAiDeck] = useState(false);
  const [aiDeckError, setAiDeckError] = useState<string | null>(null);
  const [slideCommand, setSlideCommand] = useState('');
  const [slideCommandFeedback, setSlideCommandFeedback] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    elId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const activeSlide = slides[activeSlideIndex] || slides[0];
  const selectedEl =
    activeSlide?.elements.find((e) => e.id === selectedElId) || null;
  const dims = aspectDimensions[aspect];

  const triggerSlideTransition = (
    prevSlide: DesignSlide | null,
    nextSlide: DesignSlide | undefined,
    overrideKind?: SlideTransition,
    overrideDurationMs?: number
  ) => {
    if (transitionTimerRef.current) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    const kind = overrideKind ?? nextSlide?.transition ?? 'none';
    const durationMs = overrideDurationMs ?? nextSlide?.transitionDurationMs ?? 650;
    if (kind === 'none' || !nextSlide) {
      setOutgoingSlide(null);
      setActiveTransition(null);
      return;
    }
    const animKey = Date.now() + Math.random();
    setOutgoingSlide(prevSlide);
    setSlideAnimNonce((n) => n + 1);
    setActiveTransition({ kind, durationMs, key: animKey });
    transitionTimerRef.current = window.setTimeout(() => {
      setOutgoingSlide(null);
      setActiveTransition(null);
      transitionTimerRef.current = null;
    }, durationMs + 40);
  };

  const navigateToSlide = (nextIdx: number) => {
    if (slides.length === 0) return;
    const bounded = ((nextIdx % slides.length) + slides.length) % slides.length;
    if (bounded === activeSlideIndex) return;
    const prevSlide = slides[activeSlideIndex] || null;
    const targetSlide = slides[bounded];
    setActiveSlideIndex(bounded);
    setSelectedElId(null);
    triggerSlideTransition(prevSlide, targetSlide);
  };

  const previewCurrentTransition = (
    overrideKind?: SlideTransition,
    overrideDurationMs?: number
  ) => {
    if (!activeSlide) return;
    const fallbackPrev =
      slides.length > 1
        ? slides[(activeSlideIndex - 1 + slides.length) % slides.length]
        : activeSlide;
    triggerSlideTransition(fallbackPrev, activeSlide, overrideKind, overrideDurationMs);
  };

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  // Auto-playback timer for video & presentation preview (triggers real PowerPoint transitions)
  useEffect(() => {
    if (!isPlaying) return;
    let tickCount = 0;
    const interval = window.setInterval(() => {
      tickCount += 1;
      setPlayTick(tickCount);
      if (slides.length > 1 && tickCount % 32 === 0) {
        const currIdx = activeSlideIndexRef.current;
        const nextIdx = (currIdx + 1) % slides.length;
        const prevSlide = slides[currIdx] || null;
        const targetSlide = slides[nextIdx];
        setActiveSlideIndex(nextIdx);
        setSelectedElId(null);
        const kind = targetSlide?.transition || 'none';
        const durationMs = targetSlide?.transitionDurationMs || 650;
        if (kind !== 'none' && targetSlide) {
          if (transitionTimerRef.current) window.clearTimeout(transitionTimerRef.current);
          setOutgoingSlide(prevSlide);
          setSlideAnimNonce((n) => n + 1);
          setActiveTransition({ kind, durationMs, key: Date.now() + Math.random() });
          transitionTimerRef.current = window.setTimeout(() => {
            setOutgoingSlide(null);
            setActiveTransition(null);
            transitionTimerRef.current = null;
          }, durationMs + 40);
        }
      }
    }, 80);
    return () => window.clearInterval(interval);
  }, [isPlaying, slides]);

  // Keyboard navigation in Fullscreen Presentation Mode
  useEffect(() => {
    if (!fullscreenDeck) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFullscreenDeck(false);
        setIsPlaying(false);
      } else if (e.key === 'ArrowLeft' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        navigateToSlide(activeSlideIndexRef.current + 1);
      } else if (e.key === 'ArrowRight' || e.key === 'PageUp') {
        e.preventDefault();
        navigateToSlide(activeSlideIndexRef.current - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenDeck, slides]);

  // Global pointer drag handlers
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      const stage = stageRef.current;
      if (!drag || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dxPct = ((e.clientX - drag.startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - drag.startClientY) / rect.height) * 100;

      setSlides((prev) =>
        prev.map((sl, idx) =>
          idx !== activeSlideIndex
            ? sl
            : {
                ...sl,
                elements: sl.elements.map((el) =>
                  el.id === drag.elId
                    ? {
                        ...el,
                        x: Math.max(-20, Math.min(92, Math.round((drag.origX + dxPct) * 10) / 10)),
                        y: Math.max(-20, Math.min(92, Math.round((drag.origY + dyPct) * 10) / 10)),
                      }
                    : el
                ),
              }
        )
      );
    };
    const onUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [activeSlideIndex]);

  const updateActiveSlide = (updater: (slide: DesignSlide) => DesignSlide) => {
    setSlides((prev) => prev.map((sl, idx) => (idx === activeSlideIndex ? updater(sl) : sl)));
  };

  const updateSelectedElement = (patch: Partial<DesignElement>) => {
    if (!selectedElId) return;
    updateActiveSlide((sl) => ({
      ...sl,
      elements: sl.elements.map((el) => (el.id === selectedElId ? { ...el, ...patch } : el)),
    }));
  };

  const handleSwitchProjectKind = (kind: StudioProjectKind) => {
    setProjectKind(kind);
    setIsPlaying(false);
    const matching = templates.find((t) => t.kind === kind);
    if (matching) {
      const cloned = cloneSlides(matching.slides);
      setAspect(matching.aspect);
      setSlides(cloned);
      setActiveSlideIndex(0);
      setSelectedElId(cloned[0]?.elements[0]?.id || null);
      setPublishTarget(kind === 'video' ? 'reel' : 'post');
    }
  };

  const handleApplyTemplate = (tpl: StudioTemplate) => {
    const cloned = cloneSlides(tpl.slides);
    setProjectKind(tpl.kind);
    setAspect(tpl.aspect);
    setSlides(cloned);
    setActiveSlideIndex(0);
    setSelectedElId(cloned[0]?.elements[0]?.id || null);
    setPublishTarget(tpl.kind === 'video' ? 'reel' : 'post');
  };

  const handleAddText = (preset: 'heading' | 'body' | 'badge') => {
    const el: DesignElement = {
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'text',
      x: 15,
      y: 35,
      w: 70,
      h: preset === 'heading' ? 20 : 14,
      text:
        preset === 'heading'
          ? tr('عنوان رئيسي بارز', 'Bold Main Heading')
          : preset === 'badge'
            ? tr('عرض خاص لفترة محدودة', 'Limited-Time Offer')
            : tr('أضف نصك التفصيلي هنا بوضوح', 'Add your detailed text clearly here'),
      fontSize: preset === 'heading' ? 68 : preset === 'badge' ? 36 : 40,
      fontWeight: preset === 'body' ? '400' : '700',
      color: preset === 'badge' ? '#0f172a' : '#ffffff',
      bgColor: preset === 'badge' ? '#fbbf24' : undefined,
      borderRadius: preset === 'badge' ? 18 : 0,
      textAlign: 'center',
      opacity: 1,
    };
    updateActiveSlide((sl) => ({ ...sl, elements: [...sl.elements, el] }));
    setSelectedElId(el.id);
  };

  const handleAddShape = (shapeKind: 'rect' | 'circle' | 'line') => {
    const el: DesignElement = {
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'shape',
      shapeKind,
      x: 25,
      y: shapeKind === 'line' ? 50 : 30,
      w: shapeKind === 'line' ? 50 : 36,
      h: shapeKind === 'line' ? 2 : 36,
      color: '#10b981',
      opacity: shapeKind === 'line' ? 1 : 0.35,
      borderRadius: shapeKind === 'circle' ? 999 : 24,
    };
    updateActiveSlide((sl) => ({ ...sl, elements: [...sl.elements, el] }));
    setSelectedElId(el.id);
  };

  const handleAddUploadedImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      const el: DesignElement = {
        id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'image',
        x: 20,
        y: 22,
        w: 60,
        h: 45,
        src: dataUrl,
        opacity: 1,
        borderRadius: 24,
      };
      updateActiveSlide((sl) => ({ ...sl, elements: [...sl.elements, el] }));
      setSelectedElId(el.id);
    } catch {
      setStudioError(tr('تعذر إدراج الصورة في مساحة العمل.', 'Could not insert image into workspace.'));
    }
  };

  const handleAddAssetImage = (src: string) => {
    const el: DesignElement = {
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'image',
      x: 20,
      y: 20,
      w: 60,
      h: 45,
      src,
      opacity: 1,
      borderRadius: 24,
    };
    updateActiveSlide((sl) => ({ ...sl, elements: [...sl.elements, el] }));
    setSelectedElId(el.id);
  };

  const handleMoveLayer = (dir: 'up' | 'down') => {
    if (!selectedElId || !activeSlide) return;
    const idx = activeSlide.elements.findIndex((e) => e.id === selectedElId);
    if (idx === -1) return;
    const targetIdx = dir === 'up' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= activeSlide.elements.length) return;
    updateActiveSlide((sl) => {
      const copy = [...sl.elements];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return { ...sl, elements: copy };
    });
  };

  const handleDuplicateSelected = () => {
    if (!selectedEl) return;
    const dup: DesignElement = {
      ...selectedEl,
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: Math.min(85, selectedEl.x + 4),
      y: Math.min(85, selectedEl.y + 4),
    };
    updateActiveSlide((sl) => ({ ...sl, elements: [...sl.elements, dup] }));
    setSelectedElId(dup.id);
  };

  const handleDeleteSelected = () => {
    if (!selectedElId) return;
    updateActiveSlide((sl) => ({
      ...sl,
      elements: sl.elements.filter((e) => e.id !== selectedElId),
    }));
    setSelectedElId(null);
  };

  const handleAddSlide = () => {
    const nextSlide: DesignSlide = {
      id: `sl_${Date.now()}`,
      name: tr(`شريحة ${slides.length + 1}`, `Slide ${slides.length + 1}`),
      bgType: activeSlide?.bgType || 'gradient',
      bgColor1: activeSlide?.bgColor1 || '#0f172a',
      bgColor2: activeSlide?.bgColor2 || '#065f46',
      motion: projectKind === 'video' ? 'zoom' : 'none',
      transition: activeSlide?.transition && activeSlide.transition !== 'none' ? activeSlide.transition : 'fade',
      transitionDurationMs: activeSlide?.transitionDurationMs || 650,
      durationSec: 2.5,
      elements: [
        {
          id: `el_${Date.now()}_txt`,
          type: 'text',
          x: 12,
          y: 38,
          w: 76,
          h: 24,
          text: tr(`عنوان الشريحة ${slides.length + 1}`, `Slide ${slides.length + 1} Title`),
          fontSize: 64,
          fontWeight: '700',
          color: '#ffffff',
          textAlign: 'center',
          opacity: 1,
        },
      ],
    };
    const prev = activeSlide || null;
    setSlides((s) => [...s, nextSlide]);
    setActiveSlideIndex(slides.length);
    setSelectedElId(nextSlide.elements[0].id);
    triggerSlideTransition(prev, nextSlide);
  };

  const handleApplyTransitionToAll = () => {
    if (!activeSlide) return;
    const chosen = activeSlide.transition || 'none';
    const dur = activeSlide.transitionDurationMs || 650;
    setSlides((prev) =>
      prev.map((sl) => ({
        ...sl,
        transition: chosen,
        transitionDurationMs: dur,
      }))
    );
    const meta = getTransitionMeta(chosen, language);
    onNotify?.(
      tr(
        `تم تطبيق انتقال «${meta.displayLabel}» على جميع الشرائح (${slides.length})`,
        `Applied "${meta.displayLabel}" transition to all slides (${slides.length})`
      )
    );
  };

  const handleDuplicateSlide = (idx: number) => {
    const src = slides[idx];
    if (!src) return;
    const copy: DesignSlide = {
      ...cloneSlides([src])[0],
      id: `sl_${Date.now()}`,
      name: `${src.name} (${tr('نسخة', 'Copy')})`,
    };
    setSlides((prev) => [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]);
    setActiveSlideIndex(idx + 1);
    setSelectedElId(null);
  };

  const handleDeleteSlide = (idx: number) => {
    if (slides.length <= 1) return;
    setSlides((prev) => prev.filter((_, i) => i !== idx));
    setActiveSlideIndex(Math.max(0, idx - 1));
    setSelectedElId(null);
  };

  const preloadImagesForSlides = async (targetSlides: DesignSlide[]) => {
    const cache = new Map<string, HTMLImageElement>();
    const urls = new Set<string>();
    for (const s of targetSlides) {
      for (const el of s.elements) {
        if (el.type === 'image' && el.src) urls.add(el.src);
      }
    }
    await Promise.all(
      Array.from(urls).map(
        (src) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              cache.set(src, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = src;
          })
      )
    );
    return cache;
  };

  const renderSlideToDataUrl = async (slide: DesignSlide): Promise<string> => {
    const cache = await preloadImagesForSlides([slide]);
    const canvas = document.createElement('canvas');
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(tr('تعذر تهيئة لوحة الرسم.', 'Failed to initialize drawing canvas.'));
    renderSlideToCanvas(ctx, slide, dims.w, dims.h, 1, cache, language);
    return canvas.toDataURL('image/png');
  };

  const recordVideoBlob = async (): Promise<Blob> => {
    const canvas = document.createElement('canvas');
    // Keep video export crisp & fast (max 720p/1080p proportional)
    const scale = dims.w > 1080 ? 1080 / dims.w : 0.75;
    canvas.width = Math.round(dims.w * scale);
    canvas.height = Math.round(dims.h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      throw new Error(
        tr(
          'المتصفح لا يدعم تسجيل الفيديو مباشرة؛ يمكنك تنزيل التصاميم كصور PNG.',
          'Your browser does not support direct video recording; you can download slides as PNG images.'
        )
      );
    }

    const cache = await preloadImagesForSlides(slides);
    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        if (blob.size === 0) reject(new Error(tr('تعذر توليد ملف الفيديو.', 'Failed to generate video file.')));
        else resolve(blob);
      };
      recorder.onerror = () => reject(new Error(tr('حدث خطأ أثناء ترميز الفيديو.', 'An error occurred while encoding video.')));
    });

    const prevCanvas = document.createElement('canvas');
    prevCanvas.width = canvas.width;
    prevCanvas.height = canvas.height;
    const prevCtx = prevCanvas.getContext('2d');

    const nextCanvas = document.createElement('canvas');
    nextCanvas.width = canvas.width;
    nextCanvas.height = canvas.height;
    const nextCtx = nextCanvas.getContext('2d');

    recorder.start(100);

    for (let sIdx = 0; sIdx < slides.length; sIdx += 1) {
      const sl = slides[sIdx];
      const prevSl = sIdx > 0 ? slides[sIdx - 1] : null;
      const transKind = sl.transition || 'none';
      const transMs = Math.max(250, Math.min(1400, sl.transitionDurationMs || 650));

      if (prevSl && transKind !== 'none' && prevCtx && nextCtx) {
        renderSlideToCanvas(prevCtx, prevSl, canvas.width, canvas.height, 1, cache, language);
        renderSlideToCanvas(nextCtx, sl, canvas.width, canvas.height, 0, cache, language);
        const transFrames = Math.max(8, Math.round((transMs / 1000) * 24));
        for (let tf = 0; tf < transFrames; tf += 1) {
          const rawP = tf / Math.max(1, transFrames - 1);
          const p = 1 - Math.pow(1 - rawP, 3); // cubic ease-out
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          if (transKind === 'fade') {
            ctx.drawImage(prevCanvas, 0, 0);
            ctx.save();
            ctx.globalAlpha = p;
            ctx.drawImage(nextCanvas, 0, 0);
            ctx.restore();
          } else if (transKind === 'push-right') {
            ctx.drawImage(prevCanvas, -p * canvas.width, 0);
            ctx.drawImage(nextCanvas, (1 - p) * canvas.width, 0);
          } else if (transKind === 'push-left') {
            ctx.drawImage(prevCanvas, p * canvas.width, 0);
            ctx.drawImage(nextCanvas, -(1 - p) * canvas.width, 0);
          } else if (transKind === 'push-up') {
            ctx.drawImage(prevCanvas, 0, -p * canvas.height);
            ctx.drawImage(nextCanvas, 0, (1 - p) * canvas.height);
          } else if (transKind === 'cover') {
            ctx.save();
            const bgScale = 1 - p * 0.04;
            ctx.globalAlpha = 1 - p * 0.4;
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.scale(bgScale, bgScale);
            ctx.translate(-canvas.width / 2, -canvas.height / 2);
            ctx.drawImage(prevCanvas, 0, 0);
            ctx.restore();
            ctx.drawImage(nextCanvas, (1 - p) * canvas.width, 0);
          } else if (transKind === 'zoom') {
            ctx.save();
            ctx.globalAlpha = 1 - p;
            const outS = 1 + p * 0.14;
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.scale(outS, outS);
            ctx.translate(-canvas.width / 2, -canvas.height / 2);
            ctx.drawImage(prevCanvas, 0, 0);
            ctx.restore();
            ctx.save();
            ctx.globalAlpha = p;
            const inS = 0.74 + p * 0.26;
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.scale(inS, inS);
            ctx.translate(-canvas.width / 2, -canvas.height / 2);
            ctx.drawImage(nextCanvas, 0, 0);
            ctx.restore();
          } else if (transKind === 'wipe') {
            ctx.drawImage(prevCanvas, 0, 0);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, canvas.width * p, canvas.height);
            ctx.clip();
            ctx.drawImage(nextCanvas, 0, 0);
            ctx.restore();
          } else if (transKind === 'split') {
            ctx.drawImage(prevCanvas, 0, 0);
            ctx.save();
            const halfW = (canvas.width * p) / 2;
            ctx.beginPath();
            ctx.rect(canvas.width / 2 - halfW, 0, halfW * 2, canvas.height);
            ctx.clip();
            ctx.drawImage(nextCanvas, 0, 0);
            ctx.restore();
          } else if (transKind === 'flip') {
            ctx.fillStyle = '#09090b';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.save();
            if (p < 0.5) {
              const sx = Math.max(0.02, Math.cos(p * Math.PI));
              ctx.translate(canvas.width / 2, canvas.height / 2);
              ctx.scale(sx, 1);
              ctx.translate(-canvas.width / 2, -canvas.height / 2);
              ctx.drawImage(prevCanvas, 0, 0);
            } else {
              const sx = Math.max(0.02, Math.cos((1 - p) * Math.PI));
              ctx.translate(canvas.width / 2, canvas.height / 2);
              ctx.scale(sx, 1);
              ctx.translate(-canvas.width / 2, -canvas.height / 2);
              ctx.drawImage(nextCanvas, 0, 0);
            }
            ctx.restore();
          }
          await new Promise((r) => setTimeout(r, Math.round(transMs / transFrames)));
        }
      }

      const durMs = Math.max(1200, Math.min(6000, (sl.durationSec || 2.5) * 1000));
      const frames = Math.max(15, Math.round((durMs / 1000) * 24));
      for (let f = 0; f < frames; f += 1) {
        const p = f / Math.max(1, frames - 1);
        renderSlideToCanvas(ctx, sl, canvas.width, canvas.height, p, cache, language);
        await new Promise((r) => setTimeout(r, Math.round(durMs / frames)));
      }
    }

    recorder.stop();
    return donePromise;
  };

  const handleDownloadPng = async () => {
    if (!activeSlide || exporting) return;
    setStudioError(null);
    setExporting(true);
    try {
      const dataUrl = await renderSlideToDataUrl(activeSlide);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `inwhatgrap-design-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onNotify?.(tr('تم تنزيل التصميم بجودة عالية (PNG)', 'Design downloaded in high quality (PNG)'));
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : tr('تعذر تصدير الصورة.', 'Failed to export image.'));
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadVideo = async () => {
    if (exporting) return;
    setStudioError(null);
    setExporting(true);
    try {
      const blob = await recordVideoBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `inwhatgrap-video-${Date.now()}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify?.(tr('تم تصدير الفيديو المتحرك بنجاح', 'Animated video exported successfully'));
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : tr('تعذر تصدير الفيديو.', 'Failed to export video.'));
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!slides.length || exporting) return;
    setStudioError(null);
    setExporting(true);
    try {
      const { jsPDF } = await import('jspdf');
      const cache = await preloadImagesForSlides(slides);
      const canvas = document.createElement('canvas');
      canvas.width = dims.w;
      canvas.height = dims.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error(tr('تعذر تهيئة لوحة الرسم.', 'Failed to initialize drawing canvas.'));

      const pageW = Math.round(dims.w * 0.75);
      const pageH = Math.round(dims.h * 0.75);
      const orientation = pageW >= pageH ? 'landscape' : 'portrait';
      const pdf = new jsPDF({
        orientation,
        unit: 'pt',
        format: [pageW, pageH],
      });

      slides.forEach((slide, idx) => {
        renderSlideToCanvas(ctx, slide, dims.w, dims.h, 1, cache, language);
        const imgData = canvas.toDataURL('image/png');
        if (idx > 0) {
          pdf.addPage([pageW, pageH], orientation);
        }
        pdf.addImage(imgData, 'PNG', 0, 0, pageW, pageH, undefined, 'FAST');
      });

      const filePrefix = projectKind === 'presentation' ? 'presentation' : 'design';
      pdf.save(`inwhatgrap-${filePrefix}-${Date.now()}.pdf`);
      onNotify?.(
        slides.length > 1
          ? tr(`تم تنزيل العرض (${slides.length} شرائح) بصيغة PDF`, `Downloaded presentation (${slides.length} slides) as PDF`)
          : tr('تم تنزيل التصميم بصيغة PDF', 'Downloaded design as PDF')
      );
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : tr('تعذر تصدير ملف PDF.', 'Failed to export PDF file.'));
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadWord = async () => {
    if (!slides.length || exporting) return;
    setStudioError(null);
    setExporting(true);
    try {
      const {
        AlignmentType,
        Document,
        HeadingLevel,
        ImageRun,
        Packer,
        PageBreak,
        PageOrientation,
        Paragraph,
        TextRun,
      } = await import('docx');
      const cache = await preloadImagesForSlides(slides);
      const canvas = document.createElement('canvas');
      canvas.width = dims.w;
      canvas.height = dims.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error(tr('تعذر تهيئة لوحة الرسم.', 'Failed to initialize drawing canvas.'));

      const isLandscape = aspect === '16:9';
      const targetWidth = isLandscape ? 660 : aspect === '1:1' ? 460 : 280;
      const targetHeight = Math.round(targetWidth * (dims.h / dims.w));

      const docChildren: InstanceType<typeof Paragraph>[] = [];

      for (let idx = 0; idx < slides.length; idx += 1) {
        const slide = slides[idx];
        renderSlideToCanvas(ctx, slide, dims.w, dims.h, 1, cache, language);

        const pngBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error(tr('تعذر تحويل الشريحة إلى صورة لملف Word.', 'Failed to convert slide to image for Word document.')));
          }, 'image/png');
        });
        const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

        docChildren.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            bidirectional: isRtl,
            alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `${tr('الشريحة', 'Slide')} ${idx + 1}: ${slide.name}`,
                bold: true,
                size: 28,
                rightToLeft: isRtl,
              }),
            ],
          })
        );

        docChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 180 },
            children: [
              new ImageRun({
                type: 'png',
                data: pngBytes,
                transformation: {
                  width: targetWidth,
                  height: targetHeight,
                },
              }),
            ],
          })
        );

        const textElements = slide.elements.filter(
          (el) => el.type === 'text' && el.text && el.text.trim().length > 0
        );
        for (const textEl of textElements) {
          docChildren.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
              spacing: { after: 100 },
              children: [
                new TextRun({
                  text: textEl.text!.trim(),
                  bold: textEl.fontWeight === '700',
                  size: (textEl.fontSize || 40) >= 56 ? 26 : 22,
                  rightToLeft: isRtl,
                }),
              ],
            })
          );
        }

        if (idx < slides.length - 1) {
          docChildren.push(
            new Paragraph({
              children: [new PageBreak()],
            })
          );
        }
      }

      const wordDoc = new Document({
        sections: [
          {
            properties: {
              page: {
                size: {
                  orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
                },
              },
            },
            children: docChildren,
          },
        ],
      });

      const blob = await Packer.toBlob(wordDoc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const filePrefix = projectKind === 'presentation' ? 'presentation' : 'design';
      a.download = `inwhatgrap-${filePrefix}-${Date.now()}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify?.(
        slides.length > 1
          ? tr(`تم تنزيل العرض (${slides.length} شرائح) بصيغة Word`, `Downloaded presentation (${slides.length} slides) as Word`)
          : tr('تم تنزيل التصميم بصيغة Word', 'Downloaded design as Word')
      );
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : tr('تعذر تصدير ملف Word.', 'Failed to export Word document.'));
    } finally {
      setExporting(false);
    }
  };

  const handlePublishToApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSlide || publishing) return;
    setStudioError(null);
    setPublishing(true);
    try {
      let mediaUrl = '';
      let mediaType: 'image' | 'video' = 'image';

      if (publishTarget === 'reel' && projectKind === 'video') {
        const blob = await recordVideoBlob();
        const file = new File([blob], `studio-${Date.now()}.webm`, { type: 'video/webm' });
        const uploaded = await uploadMediaFile(file);
        mediaUrl = uploaded.url;
        mediaType = 'video';
      } else {
        const dataUrl = await renderSlideToDataUrl(activeSlide);
        const uploaded = await uploadDataUrl(dataUrl);
        mediaUrl = uploaded.url;
        mediaType = 'image';
      }

      if (publishTarget === 'story') {
        const res = await apiRequest<{ story: StoryItem; snapCount?: number }>('/api/stories', {
          method: 'POST',
          body: JSON.stringify({
            mediaUrl,
            mediaType,
            textOverlay: publishCaption.trim(),
          }),
        });
        onPublishedStory(res.story, res.snapCount);
      } else {
        const res = await apiRequest<{ post: PostItem; snapCount?: number }>('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            kind: publishTarget === 'reel' ? 'reel' : 'post',
            mediaUrl,
            mediaType,
            caption: publishCaption.trim() || tr('تصميم جديد من استوديو inwhatgrap', 'New design from inwhatgrap Studio'),
            location: tr('استوديو التصاميم', 'Design Studio'),
          }),
        });
        onPublishedPost(res.post, res.snapCount);
      }

      setShowPublishModal(false);
      setPublishCaption('');
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : tr('تعذر نشر التصميم في التطبيق.', 'Failed to publish design to the app.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleGenerateAiPresentation = (topicOverride?: string) => {
    const topicText = (topicOverride ?? aiDeckTopic).trim();
    if (topicText.length < 2) {
      setAiDeckError(tr('يرجى كتابة عنوان أو موضوع العرض التقديمي أولاً.', 'Please enter a presentation title or topic first.'));
      return;
    }
    setAiDeckError(null);
    setStudioError(null);
    setGeneratingAiDeck(true);
    try {
      const res = buildLocalPresentationDeck({
        topic: topicText,
        slideCount: aiDeckSlideCount,
        style: aiDeckStyle,
        audience: aiDeckAudience.trim() || undefined,
        customNotes: aiDeckNotes.trim() || undefined,
        lang: language,
      });
      setProjectKind('presentation');
      setAspect('16:9');
      setIsPlaying(false);
      setSlides(res.slides as DesignSlide[]);
      setActiveSlideIndex(0);
      setSelectedElId(res.slides[0]?.elements[2]?.id || res.slides[0]?.elements[0]?.id || null);
      setPublishTarget('post');
      setShowAiDeckModal(false);
      setSlideCommandFeedback(
        tr(
          `تم إنشاء "${res.deckTitle}" (${res.slides.length} شرائح). اكتب أي أمر هنا لتعديل الشريحة فوراً.`,
          `Created "${res.deckTitle}" (${res.slides.length} slides). Type any command below to edit the slide immediately.`
        )
      );
      onNotify?.(
        tr(
          `تم إنشاء عرض "${res.deckTitle}" (${res.slides.length} شرائح) فوراً!`,
          `Created presentation "${res.deckTitle}" (${res.slides.length} slides) instantly!`
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : tr('تعذر تجهيز العرض التقديمي.', 'Failed to build presentation.');
      setAiDeckError(msg);
      setStudioError(msg);
    } finally {
      setGeneratingAiDeck(false);
    }
  };

  const handleRunSlideCommand = (commandOverride?: string) => {
    const raw = (commandOverride ?? slideCommand).trim();
    if (!raw || slides.length === 0) return;
    const result = executeSlideCommand({
      commandText: raw,
      slides: slides as any,
      activeSlideIndex,
      style: aiDeckStyle,
      lang: language,
    });
    setSlides(result.slides as DesignSlide[]);
    setActiveSlideIndex(result.activeSlideIndex);
    setSelectedElId(result.selectedElId);
    setSlideCommand('');
    setSlideCommandFeedback(result.message);
    onNotify?.(result.message);
  };

  // Visual preview transform during playback
  const animProgress = isPlaying ? ((playTick % 30) / 30) : 0;
  const stageTransformStyle: React.CSSProperties =
    isPlaying && activeSlide?.motion === 'zoom'
      ? { transform: `scale(${1 + 0.04 * animProgress})` }
      : isPlaying && activeSlide?.motion === 'pulse'
        ? { transform: `scale(${1 + 0.025 * Math.sin(animProgress * Math.PI * 2)})` }
        : isPlaying && activeSlide?.motion === 'slide'
          ? { transform: `translateX(${(1 - Math.min(1, animProgress * 2.5)) * 18}px)` }
          : {};

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-5 space-y-4">
      {/* Studio Top Bar */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Project Mode Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
            <button
              type="button"
              onClick={() => handleSwitchProjectKind('image')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                projectKind === 'image'
                  ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>{tr('تصميم صورة', 'Image Design')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchProjectKind('video')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                projectKind === 'video'
                  ? 'bg-white dark:bg-zinc-900 text-rose-600 dark:text-rose-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>{tr('مقطع فيديو', 'Video Clip')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchProjectKind('presentation')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                projectKind === 'presentation'
                  ? 'bg-white dark:bg-zinc-900 text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <Presentation className="w-4 h-4" />
              <span>{tr('عرض تقديمي', 'Presentation')}</span>
            </button>
          </div>

          {/* Aspect Switcher */}
          <select
            value={aspect}
            onChange={(e) => setAspect(e.target.value as CanvasAspect)}
            className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs font-semibold border border-slate-200 dark:border-zinc-700"
            aria-label={tr('مقاس التصميم', 'Canvas aspect ratio')}
          >
            <option value="1:1">{tr('مربع 1:1 (1080×1080)', 'Square 1:1 (1080×1080)')}</option>
            <option value="9:16">{tr('عمودي ريلز/قصة 9:16', 'Vertical Reel/Story 9:16')}</option>
            <option value="16:9">{tr('عرض تقديمي / غلاف 16:9', 'Widescreen / Slides 16:9')}</option>
          </select>
        </div>

        {/* Actions: Play, Present, Download, Publish */}
        <div className="flex flex-wrap items-center gap-2">
          {(projectKind === 'video' || slides.length > 1) && (
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlaying ? tr('إيقاف المعاينة', 'Stop Preview') : tr('تشغيل الحركة', 'Play Motion')}</span>
            </button>
          )}

          {projectKind === 'presentation' && (
            <button
              type="button"
              onClick={() => {
                setAiDeckError(null);
                setShowAiDeckModal(true);
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
            >
              <Wand2 className="w-4 h-4" />
              <span>{tr('إنشاء عرض فوري', 'Instant Deck')}</span>
            </button>
          )}

          {(projectKind === 'presentation' || slides.length > 1) && (
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setFullscreenDeck(true);
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-4 h-4" />
              <span>{tr('بدء العرض التقديمي', 'Present Fullscreen')}</span>
            </button>
          )}

          <button
            type="button"
            disabled={exporting}
            onClick={handleDownloadPng}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>{tr('تنزيل PNG', 'Download PNG')}</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleDownloadPdf}
            className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
            <span>{tr('تنزيل PDF', 'Download PDF')}</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleDownloadWord}
            className="min-h-[40px] px-3.5 rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 hover:bg-sky-100/70 dark:hover:bg-sky-950/50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            <span>{tr('تنزيل Word', 'Download Word')}</span>
          </button>

          {(projectKind === 'video' || (projectKind === 'presentation' && slides.length > 1)) && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadVideo}
              className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
              <span>{tr('تصدير فيديو WebM', 'Export Video WebM')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setStudioError(null);
              setPublishTarget(projectKind === 'video' ? 'reel' : 'post');
              setShowPublishModal(true);
            }}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{tr('نشر في التطبيق', 'Publish to App')}</span>
          </button>
        </div>
      </div>

      {studioError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{studioError}</span>
          <button type="button" onClick={() => setStudioError(null)} aria-label={tr('إغلاق', 'Close')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Instant Local Presentation Builder Bar inside Presentations mode */}
      {projectKind === 'presentation' && (
        <div className="bg-gradient-to-l from-amber-500/10 via-emerald-500/10 to-transparent bg-white dark:bg-zinc-900 border border-amber-300/70 dark:border-amber-800/60 rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Presentation className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-bold">{tr('مصمم العروض التقديمية بالأوامر (فوري)', 'Command-Based Slide Builder (Instant)')}</h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {tr(
                  'اكتب عنوان العرض ليُبنى فوراً بدون إنترنت أو خادم خارجي، ثم وجّه أوامرك لتعديل كل شريحة',
                  'Enter a presentation title to generate slides instantly offline, then type commands to edit any slide'
                )}
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleGenerateAiPresentation();
            }}
            className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2"
          >
            <input
              type="text"
              value={aiDeckTopic}
              onChange={(e) => setAiDeckTopic(e.target.value)}
              placeholder={tr('اكتب عنوان العرض: مثلاً الطاقة المتجددة في سلطنة عمان...', 'Enter presentation title: e.g., Renewable Energy Future...')}
              className="flex-1 min-w-[200px] h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={generatingAiDeck || aiDeckTopic.trim().length < 2}
              className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {generatingAiDeck ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              <span>{tr('بناء الشرائح فوراً', 'Build Slides')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAiDeckError(null);
                setShowAiDeckModal(true);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              {tr('تخصيص القالب والنقاط', 'Customize Style & Points')}
            </button>
          </form>
        </div>
      )}

      {/* Main 3-Column Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Start Toolbox */}
        <aside className="lg:col-span-3 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="grid grid-cols-5 border-b border-slate-200 dark:border-zinc-800 text-[10px] sm:text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setLeftToolTab('templates')}
              className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition ${
                leftToolTab === 'templates'
                  ? 'border-emerald-600 text-emerald-600'
                  : 'border-transparent text-slate-500 dark:text-zinc-400'
              }`}
            >
              <LayoutTemplate className="w-4 h-4" />
              <span>{tr('القوالب', 'Templates')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftToolTab('transitions')}
              className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition ${
                leftToolTab === 'transitions'
                  ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                  : 'border-transparent text-slate-500 dark:text-zinc-400'
              }`}
            >
              <Wand2 className="w-4 h-4" />
              <span>{tr('الانتقالات', 'Transitions')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftToolTab('text')}
              className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition ${
                leftToolTab === 'text'
                  ? 'border-emerald-600 text-emerald-600'
                  : 'border-transparent text-slate-500 dark:text-zinc-400'
              }`}
            >
              <Type className="w-4 h-4" />
              <span>{tr('نصوص', 'Text')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftToolTab('elements')}
              className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition ${
                leftToolTab === 'elements'
                  ? 'border-emerald-600 text-emerald-600'
                  : 'border-transparent text-slate-500 dark:text-zinc-400'
              }`}
            >
              <Palette className="w-4 h-4" />
              <span>{tr('الخلفيات', 'Styles')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftToolTab('media')}
              className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition ${
                leftToolTab === 'media'
                  ? 'border-emerald-600 text-emerald-600'
                  : 'border-transparent text-slate-500 dark:text-zinc-400'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>{tr('صور', 'Images')}</span>
            </button>
          </div>

          <div className="p-4 space-y-3 max-h-[540px] overflow-y-auto">
            {leftToolTab === 'templates' && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setAiDeckError(null);
                    setShowAiDeckModal(true);
                  }}
                  className="w-full p-3 rounded-xl bg-amber-500/10 border border-amber-400/60 dark:border-amber-700 hover:bg-amber-500/15 text-start space-y-1 transition"
                >
                  <p className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <Wand2 className="w-4 h-4 shrink-0" />
                    <span>{tr('إنشاء عرض تقديمي بالأوامر (فوري)', 'Command-Based Deck Builder (Instant)')}</span>
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                    {tr('أنشئ حتى 20 شريحة فوراً وعدّلها بأوامرك المباشرة', 'Create up to 20 slides instantly and customize with commands')}
                  </p>
                </button>

                <p className="text-xs font-bold text-slate-500 dark:text-zinc-400 pt-1">
                  {tr('قوالب جاهزة للتعديل الفوري', 'Ready-to-edit Templates')}
                </p>
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplyTemplate(tpl)}
                    className="w-full p-3 rounded-xl border border-slate-200 dark:border-zinc-800 hover:border-emerald-500 text-start space-y-1 transition"
                  >
                    <p className="text-xs font-bold">{tpl.label}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {tpl.kind === 'image'
                        ? tr('تصميم صورة', 'Image Design')
                        : tpl.kind === 'video'
                          ? tr('فيديو متحرك', 'Animated Video')
                          : tr('عرض تقديمي', 'Presentation')}{' '}
                      · {aspectDimensions[tpl.aspect].label} · {tpl.slides.length} {tr('شرائح', 'slides')}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {leftToolTab === 'transitions' && activeSlide && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                      {tr('تأثير انتقال الشريحة (مثل بوربوينت)', 'Slide Transition Effect')}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {tr('يُفعّل عند الانتقال إلى:', 'Plays on entering:')} {activeSlide.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => previewCurrentTransition()}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <Play className="w-3 h-3" />
                    <span>{tr('معاينة', 'Preview')}</span>
                  </button>
                </div>

                {slides.length === 1 && (
                  <button
                    type="button"
                    onClick={handleAddSlide}
                    className="w-full py-2 px-3 rounded-xl border border-dashed border-amber-400 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-300 text-[11px] font-bold flex items-center justify-center gap-1.5 hover:bg-amber-100/70"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr('أضف شريحة ثانية لتجربة التنقل بينها', 'Add a second slide to test transitions')}</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {SLIDE_TRANSITION_META.map((tItem) => {
                    const selected = (activeSlide.transition || 'none') === tItem.key;
                    return (
                      <button
                        key={tItem.key}
                        type="button"
                        onClick={() => {
                          updateActiveSlide((sl) => ({
                            ...sl,
                            transition: tItem.key,
                          }));
                          if (tItem.key !== 'none') {
                            previewCurrentTransition(
                              tItem.key,
                              activeSlide.transitionDurationMs || 650
                            );
                          }
                        }}
                        className={`p-2 rounded-xl border text-start text-[11px] font-bold transition ${
                          selected
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300'
                            : 'border-slate-200 dark:border-zinc-700 hover:border-amber-400 text-slate-700 dark:text-zinc-200'
                        }`}
                      >
                        {language === 'en' ? tItem.labelEn : tItem.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                    {tr('سرعة الانتقال', 'Transition Speed')}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { ms: 400, label: tr('سريع (0.4ث)', 'Fast (0.4s)') },
                      { ms: 650, label: tr('متوسط (0.65ث)', 'Normal (0.65s)') },
                      { ms: 1050, label: tr('سينمائي (1ث)', 'Cinema (1s)') },
                    ].map((spd) => {
                      const activeSpd = (activeSlide.transitionDurationMs || 650) === spd.ms;
                      return (
                        <button
                          key={spd.ms}
                          type="button"
                          onClick={() => {
                            updateActiveSlide((sl) => ({
                              ...sl,
                              transitionDurationMs: spd.ms,
                            }));
                            if ((activeSlide.transition || 'none') !== 'none') {
                              previewCurrentTransition(activeSlide.transition, spd.ms);
                            }
                          }}
                          className={`py-1.5 px-1.5 rounded-lg border text-[10px] font-bold transition ${
                            activeSpd
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                          }`}
                        >
                          {spd.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {slides.length > 1 && (
                  <button
                    type="button"
                    onClick={handleApplyTransitionToAll}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100/70 transition"
                  >
                    {tr(`تطبيق هذا الانتقال على كل الشرائح (${slides.length})`, `Apply to all slides (${slides.length})`)}
                  </button>
                )}
              </div>
            )}

            {leftToolTab === 'text' && (
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                  {tr('إضافة نصوص إلى الشريحة', 'Add text to slide')}
                </p>
                <button
                  type="button"
                  onClick={() => handleAddText('heading')}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-start text-sm font-bold"
                >
                  {tr('+ إضافة عنوان رئيسي كبير', '+ Add Large Heading')}
                </button>
                <button
                  type="button"
                  onClick={() => handleAddText('body')}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-start text-xs font-medium"
                >
                  {tr('+ إضافة فقرة نصية تفصيلية', '+ Add Body Paragraph')}
                </button>
                <button
                  type="button"
                  onClick={() => handleAddText('badge')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-amber-400/20 border border-amber-300 dark:border-amber-800 text-start text-xs font-bold text-amber-800 dark:text-amber-300"
                >
                  {tr('+ إضافة بطاقة دعوة / زر تفاعلي', '+ Add Callout Badge / CTA')}
                </button>
              </div>
            )}

            {leftToolTab === 'elements' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                    {tr('إضافة أشكال هندسية', 'Add Geometric Shapes')}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddShape('rect')}
                      className="min-h-[44px] rounded-xl border border-slate-200 dark:border-zinc-700 flex flex-col items-center justify-center gap-1 text-[11px] hover:bg-slate-50 dark:hover:bg-zinc-800"
                    >
                      <Square className="w-4 h-4" />
                      <span>{tr('مربع', 'Square')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddShape('circle')}
                      className="min-h-[44px] rounded-xl border border-slate-200 dark:border-zinc-700 flex flex-col items-center justify-center gap-1 text-[11px] hover:bg-slate-50 dark:hover:bg-zinc-800"
                    >
                      <Circle className="w-4 h-4" />
                      <span>{tr('دائرة', 'Circle')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddShape('line')}
                      className="min-h-[44px] rounded-xl border border-slate-200 dark:border-zinc-700 flex flex-col items-center justify-center gap-1 text-[11px] hover:bg-slate-50 dark:hover:bg-zinc-800"
                    >
                      <Minus className="w-4 h-4" />
                      <span>{tr('خط', 'Line')}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                    {tr('خلفية الشريحة', 'Slide Background')}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {bgPresets.map((bg) => (
                      <button
                        key={bg.label}
                        type="button"
                        onClick={() =>
                          updateActiveSlide((sl) => ({
                            ...sl,
                            bgType: bg.bgType,
                            bgColor1: bg.c1,
                            bgColor2: bg.c2,
                          }))
                        }
                        className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 flex items-center gap-2 text-[11px] font-medium hover:border-emerald-500"
                      >
                        <span
                          className="w-5 h-5 rounded-md border border-black/10 shrink-0"
                          style={{
                            background:
                              bg.bgType === 'gradient'
                                ? `linear-gradient(135deg, ${bg.c1}, ${bg.c2})`
                                : bg.c1,
                          }}
                        />
                        <span className="truncate">{bg.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {activeSlide && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
                    <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                      {tr('ألوان مخصصة وحركة الشريحة', 'Custom Colors & Slide Motion')}
                    </p>
                    <div className="flex items-center gap-2">
                      <label className="flex-1 text-[11px] space-y-1">
                        <span>{tr('لون 1', 'Color 1')}</span>
                        <input
                          type="color"
                          value={activeSlide.bgColor1}
                          onChange={(e) =>
                            updateActiveSlide((sl) => ({ ...sl, bgColor1: e.target.value }))
                          }
                          className="w-full h-9 rounded-lg cursor-pointer"
                        />
                      </label>
                      {activeSlide.bgType === 'gradient' && (
                        <label className="flex-1 text-[11px] space-y-1">
                          <span>{tr('لون 2', 'Color 2')}</span>
                          <input
                            type="color"
                            value={activeSlide.bgColor2}
                            onChange={(e) =>
                              updateActiveSlide((sl) => ({ ...sl, bgColor2: e.target.value }))
                            }
                            className="w-full h-9 rounded-lg cursor-pointer"
                          />
                        </label>
                      )}
                    </div>
                    <select
                      value={activeSlide.motion}
                      onChange={(e) =>
                        updateActiveSlide((sl) => ({
                          ...sl,
                          motion: e.target.value as SlideMotion,
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                    >
                      <option value="none">{tr('حركة: ثابت', 'Motion: Static')}</option>
                      <option value="zoom">{tr('حركة: تكبير سينمائي', 'Motion: Cinematic Zoom')}</option>
                      <option value="slide">{tr('حركة: انزلاق أفقي', 'Motion: Horizontal Slide')}</option>
                      <option value="pulse">{tr('حركة: نبض هادئ', 'Motion: Gentle Pulse')}</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {leftToolTab === 'media' && (
              <div className="space-y-3">
                <label className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>{tr('رفع صورة من جهازك للتصميم', 'Upload Image from Device')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAddUploadedImage}
                    className="hidden"
                  />
                </label>

                <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                  {tr('صور جاهزة سريعة', 'Quick Stock Images')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    '/src/assets/images/feed_courtyard_photo_1795889558383.jpg',
                    '/src/assets/images/reel_espresso_vertical_1795889559742.jpg',
                    '/src/assets/images/story_skyline_vertical_1795889560027.jpg',
                    '/pwa-512x512.png',
                  ].map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => handleAddAssetImage(src)}
                      className="rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 hover:border-emerald-500 aspect-square"
                    >
                      <img
                        src={src}
                        alt={tr('عنصر صورة', 'Image element')}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Center Interactive Stage + Live Slide Command Bar + Quick PowerPoint Transition Bar + Bottom Slides Filmstrip */}
        <section className="lg:col-span-6 space-y-3">
          {/* Live Slide Command Helper */}
          <div className="bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    `أوامر مساعدة للشريحة ${activeSlideIndex + 1}:`,
                    `Quick Slide Commands (Slide ${activeSlideIndex + 1}):`
                  )}
                </span>
              </div>
              <span className="text-[10px] text-slate-400">
                {tr('تنفيذ فوري بدون انتظار', 'Instant local execution')}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunSlideCommand();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={slideCommand}
                onChange={(e) => setSlideCommand(e.target.value)}
                placeholder={tr(
                  'مثال: "ضيف لي كذا وكذا للشريحة" أو "أضف شريحة عن ..." أو "غيّر الخلفية أزرق"',
                  'e.g. "add slide about ..." or "add bullet ..." or "change background blue"'
                )}
                className="flex-1 h-9 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={!slideCommand.trim()}
                className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-45 shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>{tr('تنفيذ', 'Run')}</span>
              </button>
            </form>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[
                {
                  label: tr('+ شريحة جديدة', '+ New Slide'),
                  cmd: tr(
                    'أضف شريحة عن محور جديد، نقطة أولى، نقطة ثانية',
                    'add slide about New Topic, first point, second point'
                  ),
                },
                {
                  label: tr('+ نقطة للشريحة', '+ Bullet Point'),
                  cmd: tr('ضيف للشريحة: نقطة جديدة مهمة', 'add bullet: Key insight'),
                },
                {
                  label: tr('+ بطاقة مميزة', '+ Callout Card'),
                  cmd: tr('ضيف بطاقة: خلاصة سريعة', 'add card: Quick Summary'),
                },
                {
                  label: tr('خلفية أزرق', 'Blue Background'),
                  cmd: tr('غيّر الخلفية إلى أزرق', 'change background to blue'),
                },
                {
                  label: tr('خلفية زمردي', 'Emerald Background'),
                  cmd: tr('غيّر الخلفية إلى زمردي', 'change background to emerald'),
                },
                {
                  label: tr('تكبير الخط', 'Larger Text'),
                  cmd: tr('كبّر الخط', 'bigger text'),
                },
                {
                  label: tr('توسيط النص', 'Center Text'),
                  cmd: tr('وسّط النص', 'center text'),
                },
                {
                  label: tr('تكرار الشريحة', 'Duplicate Slide'),
                  cmd: tr('كرر الشريحة', 'duplicate slide'),
                },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => handleRunSlideCommand(chip.cmd)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 hover:border-emerald-500 text-[11px] font-semibold text-slate-700 dark:text-zinc-200 whitespace-nowrap shrink-0 transition"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {slideCommandFeedback && (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 rounded-lg">
                ✓ {slideCommandFeedback}
              </p>
            )}
          </div>

          <div className="bg-slate-200/70 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 flex items-center justify-center min-h-[420px]">
            {activeSlide && (
              <div
                ref={stageRef}
                onClick={(e) => {
                  if (e.target === e.currentTarget) setSelectedElId(null);
                }}
                className="relative overflow-hidden shadow-xl rounded-xl select-none touch-none transition-transform duration-150"
                style={{
                  width: aspect === '9:16' ? 'min(100%, 310px)' : '100%',
                  maxWidth: aspect === '1:1' ? '440px' : aspect === '16:9' ? '640px' : '310px',
                  aspectRatio: `${dims.w} / ${dims.h}`,
                  perspective: '1200px',
                  background:
                    activeSlide.bgType === 'gradient'
                      ? `linear-gradient(135deg, ${activeSlide.bgColor1}, ${activeSlide.bgColor2})`
                      : activeSlide.bgColor1,
                  ...stageTransformStyle,
                }}
              >
                {/* Outgoing Slide Layer during PowerPoint Transition */}
                {outgoingSlide && activeTransition && getTransitionMeta(activeTransition.kind, language).outAnim && (
                  <div
                    key={`out_${activeTransition.key}`}
                    className="absolute inset-0 pointer-events-none ppt-anim-layer z-10"
                    style={{
                      background:
                        outgoingSlide.bgType === 'gradient'
                          ? `linear-gradient(135deg, ${outgoingSlide.bgColor1}, ${outgoingSlide.bgColor2})`
                          : outgoingSlide.bgColor1,
                      animationName: getTransitionMeta(activeTransition.kind, language).outAnim,
                      animationDuration: `${activeTransition.durationMs}ms`,
                      backfaceVisibility: 'hidden',
                    }}
                  >
                    {outgoingSlide.elements.map((el) => (
                      <div
                        key={el.id}
                        className="absolute"
                        style={{
                          left: `${el.x}%`,
                          top: `${el.y}%`,
                          width: `${el.w}%`,
                          height: `${el.h}%`,
                          opacity: el.opacity ?? 1,
                        }}
                      >
                        {el.type === 'shape' && (
                          <div
                            className="w-full h-full"
                            style={{
                              backgroundColor: el.color || '#10b981',
                              borderRadius:
                                el.shapeKind === 'circle' ? '9999px' : `${(el.borderRadius || 0) * 0.4}px`,
                            }}
                          />
                        )}
                        {el.type === 'image' && el.src && (
                          <img
                            src={el.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            style={{ borderRadius: `${(el.borderRadius || 0) * 0.4}px` }}
                          />
                        )}
                        {el.type === 'text' && (
                          <div
                            className="w-full h-full flex items-center px-2 overflow-hidden leading-snug"
                            style={{
                              color: el.color || '#ffffff',
                              backgroundColor: el.bgColor || 'transparent',
                              borderRadius: el.bgColor ? `${(el.borderRadius || 16) * 0.4}px` : 0,
                              fontWeight: el.fontWeight || '700',
                              fontSize: `clamp(11px, ${(el.fontSize || 48) * 0.036}vw, ${(el.fontSize || 48) * 0.45}px)`,
                              justifyContent:
                                el.textAlign === 'right'
                                  ? 'flex-start'
                                  : el.textAlign === 'left'
                                    ? 'flex-end'
                                    : 'center',
                              textAlign: el.textAlign || 'center',
                            }}
                          >
                            <span className="w-full whitespace-pre-wrap break-words">{el.text}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Active Incoming / Interactive Slide Layer (stable key per transition trigger avoids post-animation flicker) */}
                <div
                  key={`${activeSlide.id}_${slideAnimNonce}`}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setSelectedElId(null);
                  }}
                  className={`absolute inset-0 ${activeTransition && getTransitionMeta(activeTransition.kind, language).inAnim ? 'ppt-anim-layer z-20' : ''}`}
                  style={{
                    background:
                      activeSlide.bgType === 'gradient'
                        ? `linear-gradient(135deg, ${activeSlide.bgColor1}, ${activeSlide.bgColor2})`
                        : activeSlide.bgColor1,
                    animationName: activeTransition ? getTransitionMeta(activeTransition.kind, language).inAnim : undefined,
                    animationDuration: activeTransition ? `${activeTransition.durationMs}ms` : undefined,
                    backfaceVisibility: 'hidden',
                  }}
                >
                  {activeSlide.elements.map((el) => {
                    const isSel = el.id === selectedElId;
                    return (
                      <div
                        key={el.id}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedElId(el.id);
                          dragStateRef.current = {
                            elId: el.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: el.x,
                            origY: el.y,
                          };
                        }}
                        className={`absolute cursor-move ${
                          isSel ? 'ring-2 ring-amber-400 ring-offset-1' : 'hover:ring-1 hover:ring-white/60'
                        }`}
                        style={{
                          left: `${el.x}%`,
                          top: `${el.y}%`,
                          width: `${el.w}%`,
                          height: `${el.h}%`,
                          opacity: el.opacity ?? 1,
                        }}
                      >
                        {el.type === 'shape' && (
                          <div
                            className="w-full h-full"
                            style={{
                              backgroundColor: el.color || '#10b981',
                              borderRadius:
                                el.shapeKind === 'circle' ? '9999px' : `${(el.borderRadius || 0) * 0.4}px`,
                            }}
                          />
                        )}

                        {el.type === 'image' && el.src && (
                          <img
                            src={el.src}
                            alt={tr('عنصر تصميم', 'Design element')}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover pointer-events-none"
                            style={{ borderRadius: `${(el.borderRadius || 0) * 0.4}px` }}
                          />
                        )}

                        {el.type === 'text' && (
                          <div
                            className="w-full h-full flex items-center px-2 overflow-hidden leading-snug"
                            style={{
                              color: el.color || '#ffffff',
                              backgroundColor: el.bgColor || 'transparent',
                              borderRadius: el.bgColor ? `${(el.borderRadius || 16) * 0.4}px` : 0,
                              fontWeight: el.fontWeight || '700',
                              fontSize: `clamp(11px, ${(el.fontSize || 48) * 0.036}vw, ${(el.fontSize || 48) * 0.45}px)`,
                              justifyContent:
                                el.textAlign === 'right'
                                  ? 'flex-start'
                                  : el.textAlign === 'left'
                                    ? 'flex-end'
                                    : 'center',
                              textAlign: el.textAlign || 'center',
                            }}
                          >
                            <span className="w-full whitespace-pre-wrap break-words">
                              {el.text}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* PowerPoint-style Per-Slide Transition Quick Bar */}
          {activeSlide && (slides.length > 1 || projectKind === 'presentation' || projectKind === 'video') && (
            <div className="bg-white dark:bg-zinc-900 border border-amber-200/80 dark:border-amber-900/50 rounded-2xl p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <Wand2 className="w-4 h-4 shrink-0" />
                  <span>
                    {tr(
                      `حركة انتقال الشريحة (${activeSlideIndex + 1}/${slides.length}):`,
                      `Slide Transition (${activeSlideIndex + 1}/${slides.length}):`
                    )}
                  </span>
                  <span className="text-slate-700 dark:text-zinc-200">
                    {getTransitionMeta(activeSlide.transition, language).displayLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => previewCurrentTransition()}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <Play className="w-3 h-3" />
                    <span>{tr('معاينة', 'Preview')}</span>
                  </button>
                  {slides.length > 1 && (
                    <button
                      type="button"
                      onClick={handleApplyTransitionToAll}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 hover:border-amber-400 text-[11px] font-semibold"
                    >
                      {tr('تطبيق على الكل', 'Apply to All')}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {SLIDE_TRANSITION_META.map((tItem) => {
                  const selected = (activeSlide.transition || 'none') === tItem.key;
                  return (
                    <button
                      key={tItem.key}
                      type="button"
                      onClick={() => {
                        updateActiveSlide((sl) => ({ ...sl, transition: tItem.key }));
                        if (tItem.key !== 'none') {
                          previewCurrentTransition(
                            tItem.key,
                            activeSlide.transitionDurationMs || 650
                          );
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 border transition ${
                        selected
                          ? 'bg-amber-500 border-amber-500 text-white shadow-xs'
                          : 'bg-slate-50 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:border-amber-400'
                      }`}
                    >
                      {language === 'en' ? tItem.shortLabelEn : tItem.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Slides Filmstrip (Canva / PowerPoint Deck Manager) */}
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {slides.map((sl, idx) => {
              const tMeta = getTransitionMeta(sl.transition, language);
              return (
                <div
                  key={sl.id}
                  className={`shrink-0 rounded-xl border p-2 flex items-center gap-2 transition ${
                    idx === activeSlideIndex
                      ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-zinc-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => navigateToSlide(idx)}
                    className="flex items-center gap-2 text-start"
                  >
                    <span
                      className="w-8 h-6 rounded-md border border-black/10 shrink-0"
                      style={{
                        background:
                          sl.bgType === 'gradient'
                            ? `linear-gradient(135deg, ${sl.bgColor1}, ${sl.bgColor2})`
                            : sl.bgColor1,
                      }}
                    />
                    <div className="text-start">
                      <span className="block text-xs font-semibold whitespace-nowrap max-w-[110px] truncate">
                        {sl.name}
                      </span>
                      {tMeta.key !== 'none' && (
                        <span className="block text-[10px] font-medium text-amber-600 dark:text-amber-400">
                          {tMeta.displayShortLabel}
                        </span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDuplicateSlide(idx)}
                    className="p-1 text-slate-400 hover:text-emerald-600"
                    title={tr('تكرار الشريحة', 'Duplicate slide')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {slides.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSlide(idx)}
                      className="p-1 text-slate-400 hover:text-rose-500"
                      title={tr('حذف الشريحة', 'Delete slide')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddSlide}
              className="min-h-[40px] px-3 rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:border-emerald-500 shrink-0 flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('شريحة جديدة', 'New Slide')}</span>
            </button>
          </div>
        </section>

        {/* Left/End Properties Inspector */}
        <aside className="lg:col-span-3 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-2.5">
            <h3 className="text-xs font-bold flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-emerald-600" />
              <span>{tr('خصائص العنصر المحدد', 'Selected Element Properties')}</span>
            </h3>
            {selectedEl && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleMoveLayer('up')}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                  title={tr('تقديم للأمام', 'Bring forward')}
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveLayer('down')}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                  title={tr('إرسال للخلف', 'Send backward')}
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                  title={tr('نسخ العنصر', 'Duplicate element')}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title={tr('حذف العنصر', 'Delete element')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {!selectedEl ? (
            <div className="py-6 text-center text-xs text-slate-400 space-y-2">
              <Sparkles className="w-6 h-6 mx-auto opacity-60" />
              <p>
                {tr(
                  'اضغط على أي نص أو شكل أو صورة داخل التصميم لتحريرها أو اسحبها لتحريك مكانها.',
                  'Click any text, shape, or image on the canvas to edit it, or drag to reposition.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {selectedEl.type === 'text' && (
                <>
                  <div>
                    <label className="block font-medium text-slate-500 mb-1">
                      {tr('النص', 'Text')}
                    </label>
                    <textarea
                      rows={3}
                      value={selectedEl.text || ''}
                      onChange={(e) => updateSelectedElement({ text: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium text-slate-500 mb-1">
                        {tr(`حجم الخط (${selectedEl.fontSize || 48})`, `Font Size (${selectedEl.fontSize || 48})`)}
                      </label>
                      <input
                        type="range"
                        min={20}
                        max={120}
                        value={selectedEl.fontSize || 48}
                        onChange={(e) =>
                          updateSelectedElement({ fontSize: Number(e.target.value) })
                        }
                        className="w-full accent-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-500 mb-1">
                        {tr('لون النص', 'Text Color')}
                      </label>
                      <input
                        type="color"
                        value={selectedEl.color || '#ffffff'}
                        onChange={(e) => updateSelectedElement({ color: e.target.value })}
                        className="w-full h-8 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ textAlign: 'right' })}
                        className={`p-1.5 rounded ${selectedEl.textAlign === 'right' ? 'bg-white dark:bg-zinc-900 shadow-xs' : ''}`}
                      >
                        <AlignRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ textAlign: 'center' })}
                        className={`p-1.5 rounded ${selectedEl.textAlign === 'center' ? 'bg-white dark:bg-zinc-900 shadow-xs' : ''}`}
                      >
                        <AlignCenter className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedElement({ textAlign: 'left' })}
                        className={`p-1.5 rounded ${selectedEl.textAlign === 'left' ? 'bg-white dark:bg-zinc-900 shadow-xs' : ''}`}
                      >
                        <AlignLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedElement({
                          fontWeight: selectedEl.fontWeight === '700' ? '400' : '700',
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg border font-bold ${
                        selectedEl.fontWeight === '700'
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700'
                          : 'border-slate-200 dark:border-zinc-700'
                      }`}
                    >
                      {tr('عريض B', 'Bold B')}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="text-slate-500">{tr('خلفية للنص', 'Text Background')}</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={selectedEl.bgColor || '#0f172a'}
                        onChange={(e) => updateSelectedElement({ bgColor: e.target.value })}
                        className="w-8 h-7 rounded cursor-pointer"
                      />
                      {selectedEl.bgColor && (
                        <button
                          type="button"
                          onClick={() => updateSelectedElement({ bgColor: undefined })}
                          className="text-[11px] text-rose-500 hover:underline"
                        >
                          {tr('إزالة', 'Remove')}
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}

              {selectedEl.type === 'shape' && (
                <div>
                  <label className="block font-medium text-slate-500 mb-1">
                    {tr('لون الشكل', 'Shape Color')}
                  </label>
                  <input
                    type="color"
                    value={selectedEl.color || '#10b981'}
                    onChange={(e) => updateSelectedElement({ color: e.target.value })}
                    className="w-full h-9 rounded-lg cursor-pointer"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
                <div>
                  <label className="block text-slate-500 mb-1 tabular-nums">
                    {tr(`العرض (${Math.round(selectedEl.w)}%)`, `Width (${Math.round(selectedEl.w)}%)`)}
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={selectedEl.w}
                    onChange={(e) => updateSelectedElement({ w: Number(e.target.value) })}
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1 tabular-nums">
                    {tr(`الارتفاع (${Math.round(selectedEl.h)}%)`, `Height (${Math.round(selectedEl.h)}%)`)}
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={100}
                    value={selectedEl.h}
                    onChange={(e) => updateSelectedElement({ h: Number(e.target.value) })}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1 tabular-nums">
                    {tr(
                      `الشفافية (${Math.round((selectedEl.opacity ?? 1) * 100)}%)`,
                      `Opacity (${Math.round((selectedEl.opacity ?? 1) * 100)}%)`
                    )}
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round((selectedEl.opacity ?? 1) * 100)}
                    onChange={(e) =>
                      updateSelectedElement({ opacity: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1 tabular-nums">
                    {tr('استدارة الحواف', 'Corner Radius')}
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={selectedEl.borderRadius || 0}
                    onChange={(e) =>
                      updateSelectedElement({ borderRadius: Number(e.target.value) })
                    }
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Fullscreen Presentation Mode with PowerPoint Transitions */}
      {fullscreenDeck && activeSlide && (
        <div className="fixed inset-0 z-50 bg-zinc-950 text-white flex flex-col">
          <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-white/85 tabular-nums">
                {tr(
                  `شريحة ${activeSlideIndex + 1} من ${slides.length} · ${activeSlide.name}`,
                  `Slide ${activeSlideIndex + 1} of ${slides.length} · ${activeSlide.name}`
                )}
              </span>
              {activeSlide.transition && activeSlide.transition !== 'none' && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[11px] font-bold">
                  {tr('انتقال:', 'Transition:')}{' '}
                  {getTransitionMeta(activeSlide.transition, language).displayShortLabel}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {slides.length > 1 && (
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                    isPlaying
                      ? 'bg-amber-500 text-white'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>
                    {isPlaying
                      ? tr('إيقاف التشغيل التلقائي', 'Stop Auto Play')
                      : tr('تشغيل تلقائي', 'Auto Play')}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={exporting}
                onClick={handleDownloadPdf}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <FileDown className="w-4 h-4" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleDownloadWord}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <FileText className="w-4 h-4" />
                <span>Word</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setFullscreenDeck(false);
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5"
              >
                <X className="w-4 h-4" />
                <span>{tr('إنهاء العرض', 'Exit Presentation')}</span>
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center p-4 sm:p-8 relative">
            <button
              type="button"
              onClick={() => navigateToSlide(activeSlideIndex - 1)}
              className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
              aria-label={tr('الشريحة السابقة', 'Previous slide')}
            >
              {isRtl ? <ChevronRight className="w-6 h-6" /> : <ChevronLeft className="w-6 h-6" />}
            </button>

            <div
              onClick={() => {
                if (slides.length > 1) navigateToSlide(activeSlideIndex + 1);
              }}
              className={`relative overflow-hidden shadow-2xl rounded-2xl mx-4 ${slides.length > 1 ? 'cursor-pointer' : ''}`}
              title={
                slides.length > 1
                  ? tr('اضغط للانتقال إلى الشريحة التالية', 'Click to advance to the next slide')
                  : undefined
              }
              style={{
                width: aspect === '9:16' ? 'min(80vh * 0.56, 400px)' : 'min(86vw, 960px)',
                aspectRatio: `${dims.w} / ${dims.h}`,
                perspective: '1400px',
                background:
                  activeSlide.bgType === 'gradient'
                    ? `linear-gradient(135deg, ${activeSlide.bgColor1}, ${activeSlide.bgColor2})`
                    : activeSlide.bgColor1,
              }}
            >
              {outgoingSlide && activeTransition && getTransitionMeta(activeTransition.kind, language).outAnim && (
                <div
                  key={`fs_out_${activeTransition.key}`}
                  className="absolute inset-0 pointer-events-none ppt-anim-layer z-10"
                  style={{
                    background:
                      outgoingSlide.bgType === 'gradient'
                        ? `linear-gradient(135deg, ${outgoingSlide.bgColor1}, ${outgoingSlide.bgColor2})`
                        : outgoingSlide.bgColor1,
                    animationName: getTransitionMeta(activeTransition.kind, language).outAnim,
                    animationDuration: `${activeTransition.durationMs}ms`,
                    backfaceVisibility: 'hidden',
                  }}
                >
                  {outgoingSlide.elements.map((el) => (
                    <div
                      key={el.id}
                      className="absolute"
                      style={{
                        left: `${el.x}%`,
                        top: `${el.y}%`,
                        width: `${el.w}%`,
                        height: `${el.h}%`,
                        opacity: el.opacity ?? 1,
                      }}
                    >
                      {el.type === 'shape' && (
                        <div
                          className="w-full h-full"
                          style={{
                            backgroundColor: el.color || '#10b981',
                            borderRadius:
                              el.shapeKind === 'circle' ? '9999px' : `${(el.borderRadius || 0) * 0.6}px`,
                          }}
                        />
                      )}
                      {el.type === 'image' && el.src && (
                        <img
                          src={el.src}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          style={{ borderRadius: `${(el.borderRadius || 0) * 0.6}px` }}
                        />
                      )}
                      {el.type === 'text' && (
                        <div
                          className="w-full h-full flex items-center px-3"
                          style={{
                            color: el.color || '#ffffff',
                            backgroundColor: el.bgColor || 'transparent',
                            borderRadius: el.bgColor ? `${(el.borderRadius || 16) * 0.6}px` : 0,
                            fontWeight: el.fontWeight || '700',
                            fontSize: `clamp(16px, ${(el.fontSize || 48) * 0.055}vw, ${(el.fontSize || 48) * 0.72}px)`,
                            justifyContent:
                              el.textAlign === 'right'
                                ? 'flex-start'
                                : el.textAlign === 'left'
                                  ? 'flex-end'
                                  : 'center',
                            textAlign: el.textAlign || 'center',
                          }}
                        >
                          <span className="w-full whitespace-pre-wrap">{el.text}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div
                key={`fs_${activeSlide.id}_${slideAnimNonce}`}
                className={`absolute inset-0 ${activeTransition && getTransitionMeta(activeTransition.kind, language).inAnim ? 'ppt-anim-layer z-20' : ''}`}
                style={{
                  background:
                    activeSlide.bgType === 'gradient'
                      ? `linear-gradient(135deg, ${activeSlide.bgColor1}, ${activeSlide.bgColor2})`
                      : activeSlide.bgColor1,
                  animationName: activeTransition ? getTransitionMeta(activeTransition.kind, language).inAnim : undefined,
                  animationDuration: activeTransition ? `${activeTransition.durationMs}ms` : undefined,
                  backfaceVisibility: 'hidden',
                }}
              >
                {activeSlide.elements.map((el) => (
                  <div
                    key={el.id}
                    className="absolute"
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.w}%`,
                      height: `${el.h}%`,
                      opacity: el.opacity ?? 1,
                    }}
                  >
                    {el.type === 'shape' && (
                      <div
                        className="w-full h-full"
                        style={{
                          backgroundColor: el.color || '#10b981',
                          borderRadius:
                            el.shapeKind === 'circle' ? '9999px' : `${(el.borderRadius || 0) * 0.6}px`,
                        }}
                      />
                    )}
                    {el.type === 'image' && el.src && (
                      <img
                        src={el.src}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        style={{ borderRadius: `${(el.borderRadius || 0) * 0.6}px` }}
                      />
                    )}
                    {el.type === 'text' && (
                      <div
                        className="w-full h-full flex items-center px-3"
                        style={{
                          color: el.color || '#ffffff',
                          backgroundColor: el.bgColor || 'transparent',
                          borderRadius: el.bgColor ? `${(el.borderRadius || 16) * 0.6}px` : 0,
                          fontWeight: el.fontWeight || '700',
                          fontSize: `clamp(16px, ${(el.fontSize || 48) * 0.055}vw, ${(el.fontSize || 48) * 0.72}px)`,
                          justifyContent:
                            el.textAlign === 'right'
                              ? 'flex-start'
                              : el.textAlign === 'left'
                                ? 'flex-end'
                                : 'center',
                          textAlign: el.textAlign || 'center',
                        }}
                      >
                        <span className="w-full whitespace-pre-wrap">{el.text}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigateToSlide(activeSlideIndex + 1)}
              className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
              aria-label={tr('الشريحة التالية', 'Next slide')}
            >
              {isRtl ? <ChevronLeft className="w-6 h-6" /> : <ChevronRight className="w-6 h-6" />}
            </button>
          </div>

          {slides.length > 1 && (
            <div className="px-5 py-2.5 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto no-scrollbar">
              {slides.map((sl, idx) => (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => navigateToSlide(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                    idx === activeSlideIndex
                      ? 'bg-amber-500 text-white'
                      : 'bg-white/10 text-white/75 hover:bg-white/20'
                  }`}
                >
                  {idx + 1}. {getTransitionMeta(sl.transition, language).displayShortLabel}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Direct Publish to App Modal */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[86dvh] overflow-hidden">
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {tr('نشر التصميم في inwhatgrap', 'Publish Design to inwhatgrap')}
              </h3>
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handlePublishToApp} className="p-4 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPublishTarget('post')}
                  className={`py-2 rounded-lg ${
                    publishTarget === 'post' ? 'bg-white dark:bg-zinc-900 shadow-xs' : ''
                  }`}
                >
                  {tr('منشور', 'Post')}
                </button>
                <button
                  type="button"
                  onClick={() => setPublishTarget('reel')}
                  className={`py-2 rounded-lg ${
                    publishTarget === 'reel' ? 'bg-white dark:bg-zinc-900 shadow-xs' : ''
                  }`}
                >
                  {tr('ريلز', 'Reel')}
                </button>
                <button
                  type="button"
                  onClick={() => setPublishTarget('story')}
                  className={`py-2 rounded-lg ${
                    publishTarget === 'story' ? 'bg-white dark:bg-zinc-900 shadow-xs' : ''
                  }`}
                >
                  {tr('قصة 24س', '24h Story')}
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {tr('وصف التصميم', 'Description')}
                </label>
                <textarea
                  rows={3}
                  value={publishCaption}
                  onChange={(e) => setPublishCaption(e.target.value)}
                  placeholder={tr('أضف تعليقاً على تصميمك...', 'Add a caption for your design...')}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPublishModal(false)}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={publishing}
                  className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {publishing
                      ? tr('جاري التجهيز والنشر...', 'Preparing & Publishing...')
                      : tr('نشر الآن', 'Publish Now')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Instant Command-Based Presentation Builder Modal */}
      {showAiDeckModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden">
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Presentation className="w-4 h-4 text-amber-500" />
                <h3 className="font-bold text-sm">
                  {tr(
                    'إنشاء عرض تقديمي بنفسك (أوامر فورية)',
                    'Build Your Presentation (Instant Commands)'
                  )}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAiDeckModal(false)}
                className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
                aria-label={tr('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleGenerateAiPresentation();
              }}
              className="flex-1 overflow-y-auto p-4 space-y-4"
            >
              {aiDeckError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {aiDeckError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200 mb-1.5">
                  {tr('عنوان وموضوع العرض التقديمي', 'Presentation Title & Topic')}
                </label>
                <textarea
                  rows={2}
                  value={aiDeckTopic}
                  onChange={(e) => setAiDeckTopic(e.target.value)}
                  placeholder={tr(
                    'اكتب عنوان العرض أو الفكرة الرئيسية...',
                    'Enter the presentation title or main idea...'
                  )}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    tr(
                      'مستقبل الطاقة المتجددة في سلطنة عمان',
                      'Future of Renewable Energy in Oman'
                    ),
                    tr('خطة إطلاق متجر إلكتروني ناجح', 'Launch Plan for an Online Store'),
                    tr(
                      'أهمية التكنولوجيا في التعليم الحديث',
                      'Role of Technology in Modern Education'
                    ),
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setAiDeckTopic(sample)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-[11px] font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200 mb-1.5">
                  {tr(
                    'نقاط أو سطور تود توزيعها على الشرائح (اختياري)',
                    'Bullet points / lines to distribute across slides (optional)'
                  )}
                </label>
                <textarea
                  rows={3}
                  value={aiDeckNotes}
                  onChange={(e) => setAiDeckNotes(e.target.value)}
                  placeholder={tr(
                    'اكتب كل نقطة أو محور في سطر جديد ليتم توزيعه تلقائياً على الشرائح...',
                    'Write each point or section on a new line to distribute across slides...'
                  )}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200">
                      {tr('عدد الشرائح (حتى 20 شريحة)', 'Slide Count (up to 20)')}
                    </label>
                    <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                      {tr(`${aiDeckSlideCount} شريحة`, `${aiDeckSlideCount} slides`)}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
                    {[4, 6, 8, 12, 16, 20].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setAiDeckSlideCount(n)}
                        className={`py-1.5 rounded-lg text-xs font-bold tabular-nums transition ${
                          aiDeckSlideCount === n
                            ? 'bg-white dark:bg-zinc-900 text-amber-600 shadow-xs'
                            : 'text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={20}
                    step={1}
                    value={aiDeckSlideCount}
                    onChange={(e) => setAiDeckSlideCount(Number(e.target.value))}
                    className="w-full mt-2 accent-amber-500 cursor-pointer"
                    aria-label={tr('عدد الشرائح', 'Slide count')}
                  />
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {tr(
                      'تُبنى الشرائح فوراً على جهازك دون انتظار أو أخطاء خادم.',
                      'Slides build instantly on your device with zero server wait.'
                    )}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200 mb-1.5">
                    {tr('الجمهور أو النبرة (اختياري)', 'Audience or Tone (optional)')}
                  </label>
                  <input
                    type="text"
                    value={aiDeckAudience}
                    onChange={(e) => setAiDeckAudience(e.target.value)}
                    placeholder={tr(
                      'مثال: طلاب، مستثمرون، مبسط...',
                      'e.g. Students, investors, concise...'
                    )}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200 mb-1.5">
                  {tr('نمط الألوان والتصميم', 'Color & Design Style')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: 'modern', label: tr('عصري داكن', 'Modern Dark'), c1: '#0f172a', c2: '#10b981' },
                      { key: 'academic', label: tr('أكاديمي نظيف', 'Clean Academic'), c1: '#1e3a8a', c2: '#eff6ff' },
                      { key: 'vibrant', label: tr('إبداعي دافئ', 'Warm Creative'), c1: '#be123c', c2: '#f59e0b' },
                      { key: 'emerald', label: tr('زمردي احترافي', 'Pro Emerald'), c1: '#064e3b', c2: '#059669' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setAiDeckStyle(st.key)}
                      className={`p-2.5 rounded-xl border text-start flex items-center gap-2.5 text-xs font-bold transition ${
                        aiDeckStyle === st.key
                          ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200 dark:border-zinc-700 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-lg shrink-0 border border-black/10"
                        style={{ background: `linear-gradient(135deg, ${st.c1}, ${st.c2})` }}
                      />
                      <span>{st.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowAiDeckModal(false)}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={generatingAiDeck || aiDeckTopic.trim().length < 2}
                  className="min-h-[42px] px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>{tr('بناء العرض الآن', 'Build Presentation')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
