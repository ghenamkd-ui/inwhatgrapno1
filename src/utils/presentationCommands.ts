export type DeckStyleKey = 'modern' | 'academic' | 'vibrant' | 'emerald';

export type DeckMotion = 'none' | 'zoom' | 'slide' | 'pulse';
export type DeckTransition =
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

export interface DeckElement {
  id: string;
  type: 'text' | 'shape' | 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number;
  text?: string;
  fontSize?: number;
  fontWeight?: '400' | '700';
  color?: string;
  textAlign?: 'right' | 'center' | 'left';
  bgColor?: string;
  shapeKind?: 'rect' | 'circle' | 'line';
  borderRadius?: number;
  src?: string;
}

export interface DeckSlide {
  id: string;
  name: string;
  bgType: 'solid' | 'gradient';
  bgColor1: string;
  bgColor2: string;
  motion: DeckMotion;
  transition?: DeckTransition;
  transitionDurationMs?: number;
  durationSec: number;
  elements: DeckElement[];
}

export const DECK_PALETTES: Record<
  DeckStyleKey,
  {
    coverBg1: string;
    coverBg2: string;
    bodyBg1: string;
    bodyBg2: string;
    bodyText: string;
    accent: string;
    cardBg: string;
    cardText: string;
    altCardBg: string;
    altCardText: string;
  }
> = {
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
};

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 135;
}

const STANDARD_SECTIONS_AR: Array<{
  title: (topic: string) => string;
  layout: 'cards' | 'bullets' | 'highlight';
  points: (topic: string, audience?: string) => string[];
}> = [
  {
    title: (topic) => `نظرة عامة: ${topic}`,
    layout: 'bullets',
    points: (topic, audience) => [
      `أهمية ${topic} وتأثيرها المباشر في الوقت الحاضر`,
      audience ? `أهداف العرض المخصصة لـ ${audience}` : `الأهداف الرئيسية والمحاور الأساسية للموضوع`,
      `النتائج المتوقعة من تطبيق المفاهيم المطروحة`,
    ],
  },
  {
    title: () => `الركائز والمحاور الأساسية`,
    layout: 'cards',
    points: (topic) => [
      `التخطيط الواضح وبناء الأساس المتين في ${topic}`,
      `التنفيذ العملي وقياس جودة المخرجات باستمرار`,
    ],
  },
  {
    title: () => `نقطة ارتكاز محورية`,
    layout: 'highlight',
    points: (topic) => [
      `التركيز على الجودة والاستدامة في ${topic} يحقق أفضل النتائج على المدى الطويل`,
      `التطوير المستمر يفتح آفاقاً جديدة للإبداع والتميّز`,
    ],
  },
  {
    title: () => `المزايا والفوائد الرئيسية`,
    layout: 'bullets',
    points: () => [
      `رفع الكفاءة وتوفير الوقت والجهد بشكل ملحوظ`,
      `تحسين جودة القرارات عبر الوضوح والتنظيم`,
      `قابلية التطوير والتوسع بما يواكب المتطلبات الحديثة`,
    ],
  },
  {
    title: () => `التحديات والحلول المقترحة`,
    layout: 'cards',
    points: () => [
      `التحدي: تسارع المتغيرات وتعدد المتطلبات اليومية`,
      `الحل: اعتماد خطة مرنة وأدوات عملية قابلة للقياس`,
    ],
  },
  {
    title: () => `خطوات التنفيذ العملية`,
    layout: 'bullets',
    points: () => [
      `المرحلة 1: تحديد الأولويات والأهداف بدقة`,
      `المرحلة 2: تطبيق النموذج الأولي ومراجعة الأداء`,
      `المرحلة 3: التوسع والتحسين المستمر للنتائج`,
    ],
  },
  {
    title: () => `أمثلة وتطبيقات واقعية`,
    layout: 'cards',
    points: (topic) => [
      `تطبيق عملي ناجح يبرز أثر ${topic} في الميدان`,
      `مؤشرات أداء واضحة تعكس حجم التقدّم المحقق`,
    ],
  },
  {
    title: () => `النظرة المستقبلية`,
    layout: 'highlight',
    points: (topic) => [
      `آفاق واعدة لتطوير ${topic} خلال المرحلة القادمة`,
      `فرص الابتكار والشراكة لتعزيز القيمة المضافة`,
    ],
  },
];

const STANDARD_SECTIONS_EN: Array<{
  title: (topic: string) => string;
  layout: 'cards' | 'bullets' | 'highlight';
  points: (topic: string, audience?: string) => string[];
}> = [
  {
    title: (topic) => `Overview: ${topic}`,
    layout: 'bullets',
    points: (topic, audience) => [
      `Why ${topic} matters and its direct impact today`,
      audience ? `Tailored presentation goals for ${audience}` : `Key objectives and core pillars of the topic`,
      `Expected outcomes from applying these concepts`,
    ],
  },
  {
    title: () => `Core Pillars & Foundations`,
    layout: 'cards',
    points: (topic) => [
      `Clear planning and strong fundamentals in ${topic}`,
      `Practical execution and continuous quality measurement`,
    ],
  },
  {
    title: () => `Key Takeaway`,
    layout: 'highlight',
    points: (topic) => [
      `Focusing on quality and sustainability in ${topic} yields lasting results`,
      `Continuous improvement unlocks new opportunities for excellence`,
    ],
  },
  {
    title: () => `Main Benefits & Advantages`,
    layout: 'bullets',
    points: () => [
      `Boost efficiency and save significant time and effort`,
      `Improve decision quality through clarity and structure`,
      `Scalable approach built for modern needs`,
    ],
  },
  {
    title: () => `Challenges & Proposed Solutions`,
    layout: 'cards',
    points: () => [
      `Challenge: Rapid changes and evolving daily demands`,
      `Solution: Adopt an agile roadmap and measurable tools`,
    ],
  },
  {
    title: () => `Actionable Roadmap`,
    layout: 'bullets',
    points: () => [
      `Phase 1: Define priorities and measurable goals`,
      `Phase 2: Launch prototype and review performance`,
      `Phase 3: Scale up and iterate continuously`,
    ],
  },
  {
    title: () => `Real-World Applications`,
    layout: 'cards',
    points: (topic) => [
      `Practical use case showcasing the impact of ${topic}`,
      `Clear KPIs reflecting measurable progress`,
    ],
  },
  {
    title: () => `Future Outlook`,
    layout: 'highlight',
    points: (topic) => [
      `Promising horizons for advancing ${topic} in the next stage`,
      `Innovation and partnership opportunities to amplify value`,
    ],
  },
];

function getStandardSections(lang: 'ar' | 'en') {
  return lang === 'en' ? STANDARD_SECTIONS_EN : STANDARD_SECTIONS_AR;
}

function createStructuredSlide(opts: {
  idx: number;
  layout: 'cover' | 'closing' | 'cards' | 'highlight' | 'bullets';
  heading: string;
  subtitle?: string;
  badge?: string;
  points: string[];
  style: DeckStyleKey;
  lang?: 'ar' | 'en';
}): DeckSlide {
  const lang = opts.lang || 'ar';
  const align: 'right' | 'left' = lang === 'en' ? 'left' : 'right';
  const palette = DECK_PALETTES[opts.style];
  const now = Date.now();
  const uid = (tag: string) => `el_${now}_${opts.idx}_${tag}_${Math.random().toString(36).slice(2, 5)}`;
  const slideName = `${opts.idx + 1}. ${opts.heading.slice(0, 24)}`;
  const elements: DeckElement[] = [];

  if (opts.layout === 'cover') {
    elements.push(
      {
        id: uid('orb'),
        type: 'shape',
        shapeKind: 'circle',
        x: lang === 'en' ? 70 : -10,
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
        x: lang === 'en' ? 8 : 78,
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
        text: opts.heading,
        fontSize: 68,
        fontWeight: '700',
        color: '#ffffff',
        textAlign: align,
        opacity: 1,
      },
      {
        id: uid('sub'),
        type: 'text',
        x: lang === 'en' ? 8 : 12,
        y: 59,
        w: 80,
        h: 16,
        text:
          opts.subtitle ||
          opts.points[0] ||
          (lang === 'en' ? 'Presentation ready to customize with commands' : 'عرض تقديمي جاهز للتعديل عبر الأوامر'),
        fontSize: 34,
        fontWeight: '400',
        color: '#cbd5e1',
        textAlign: align,
        opacity: 0.95,
      }
    );
    if (opts.badge) {
      elements.push({
        id: uid('badge'),
        type: 'text',
        x: lang === 'en' ? 8 : 62,
        y: 79,
        w: 30,
        h: 9,
        text: opts.badge,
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
      id: `sl_${now}_${opts.idx}`,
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

  if (opts.layout === 'closing') {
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
        text: opts.heading,
        fontSize: 64,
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
        text:
          opts.subtitle ||
          opts.points[0] ||
          (lang === 'en' ? 'Thank you for listening and following along' : 'شكراً لحسن استماعكم ومتابعتكم'),
        fontSize: 34,
        fontWeight: '400',
        color: '#e2e8f0',
        textAlign: 'center',
        opacity: 0.95,
      }
    );
    return {
      id: `sl_${now}_${opts.idx}`,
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

  if (opts.layout === 'highlight') {
    elements.push(
      {
        id: uid('hdr'),
        type: 'text',
        x: 8,
        y: 12,
        w: 84,
        h: 14,
        text: opts.heading,
        fontSize: 52,
        fontWeight: '700',
        color: palette.bodyText,
        textAlign: align,
        opacity: 1,
      },
      {
        id: uid('box'),
        type: 'text',
        x: 8,
        y: 32,
        w: 84,
        h: 46,
        text: opts.points.length > 0 ? `• ${opts.points.join('\n• ')}` : opts.heading,
        fontSize: 36,
        fontWeight: '700',
        color: palette.cardText,
        bgColor: palette.cardBg,
        borderRadius: 28,
        textAlign: align,
        opacity: 1,
      }
    );
    return {
      id: `sl_${now}_${opts.idx}`,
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

  if (opts.layout === 'cards') {
    elements.push({
      id: uid('hdr'),
      type: 'text',
      x: 8,
      y: 10,
      w: 84,
      h: 15,
      text: opts.heading,
      fontSize: 52,
      fontWeight: '700',
      color: palette.bodyText,
      textAlign: align,
      opacity: 1,
    });
    const cards = opts.points.length > 0 ? opts.points.slice(0, 2) : [opts.heading];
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
        textAlign: align,
        opacity: 1,
      });
    } else {
      elements.push(
        {
          id: uid('c1'),
          type: 'text',
          x: lang === 'en' ? 8 : 52,
          y: 31,
          w: 40,
          h: 52,
          text: `01. ${cards[0]}`,
          fontSize: 30,
          fontWeight: '700',
          color: palette.cardText,
          bgColor: palette.cardBg,
          borderRadius: 24,
          textAlign: align,
          opacity: 1,
        },
        {
          id: uid('c2'),
          type: 'text',
          x: lang === 'en' ? 52 : 8,
          y: 31,
          w: 40,
          h: 52,
          text: `02. ${cards[1]}`,
          fontSize: 30,
          fontWeight: '700',
          color: palette.altCardText,
          bgColor: palette.altCardBg,
          borderRadius: 24,
          textAlign: align,
          opacity: 1,
        }
      );
    }
    return {
      id: `sl_${now}_${opts.idx}`,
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

  // Default 'bullets'
  elements.push(
    {
      id: uid('bar'),
      type: 'shape',
      shapeKind: 'rect',
      x: lang === 'en' ? 8 : 84,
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
      text: opts.heading,
      fontSize: 52,
      fontWeight: '700',
      color: palette.bodyText,
      textAlign: align,
      opacity: 1,
    }
  );

  const list =
    opts.points.length > 0
      ? opts.points.slice(0, 3)
      : [lang === 'en' ? 'Key point in this section' : 'نقطة رئيسية في هذا المحور'];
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
      textAlign: align,
      opacity: 1,
    });
  });

  return {
    id: `sl_${now}_${opts.idx}`,
    name: slideName,
    bgType: 'gradient',
    bgColor1: palette.bodyBg1,
    bgColor2: palette.bodyBg2,
    motion: 'none',
    transition: opts.idx % 2 === 0 ? 'wipe' : 'split',
    transitionDurationMs: 650,
    durationSec: 3,
    elements,
  };
}

export function buildLocalPresentationDeck(params: {
  topic: string;
  slideCount: number;
  style: DeckStyleKey;
  audience?: string;
  customNotes?: string;
  lang?: 'ar' | 'en';
}): { deckTitle: string; slides: DeckSlide[] } {
  const lang = params.lang || 'ar';
  const sections = getStandardSections(lang);
  const cleanTopic =
    params.topic.trim().slice(0, 180) || (lang === 'en' ? 'Presentation' : 'عرض تقديمي');
  const count = Math.max(3, Math.min(20, Math.round(params.slideCount || 5)));
  const audience = params.audience?.trim() || undefined;

  const customLines = (params.customNotes || '')
    .split(/\r?\n|[؛;]/)
    .map((line) => line.replace(/^[-•*\d.)\s]+/, '').trim())
    .filter((line) => line.length >= 2);

  const slides: DeckSlide[] = [];

  // 1. Cover slide
  slides.push(
    createStructuredSlide({
      idx: 0,
      layout: 'cover',
      heading: cleanTopic,
      subtitle: audience
        ? lang === 'en'
          ? `Prepared for: ${audience}`
          : `عرض موجّه إلى: ${audience}`
        : lang === 'en'
          ? 'Professional presentation customizable with commands'
          : 'عرض تقديمي احترافي قابل للتخصيص بالأوامر',
      badge: lang === 'en' ? `${count} Slides` : `${count} شرائح`,
      points: [],
      style: params.style,
      lang,
    })
  );

  // 2. Middle slides (distributing custom lines if provided, else rich structured sections)
  const middleCount = Math.max(1, count - 2);
  let customCursor = 0;

  for (let m = 0; m < middleCount; m++) {
    const idx = m + 1;
    const tpl = sections[m % sections.length];
    let heading = tpl.title(cleanTopic);
    let points = tpl.points(cleanTopic, audience);

    if (customLines.length > 0 && customCursor < customLines.length) {
      const sliceCount = Math.max(1, Math.ceil((customLines.length - customCursor) / (middleCount - m)));
      const chunk = customLines.slice(customCursor, customCursor + sliceCount);
      customCursor += chunk.length;
      if (chunk.length > 0) {
        if (chunk[0].includes(':')) {
          const [hPart, ...rest] = chunk[0].split(':');
          heading = hPart.trim() || heading;
          const firstPoint = rest.join(':').trim();
          points = [firstPoint, ...chunk.slice(1)].filter(Boolean).slice(0, 3);
          if (points.length === 0) points = [heading];
        } else if (chunk.length >= 2) {
          heading = chunk[0].slice(0, 80);
          points = chunk.slice(1, 4);
        } else {
          heading =
            lang === 'en'
              ? `Section ${idx}: ${chunk[0].slice(0, 60)}`
              : `محور ${idx}: ${chunk[0].slice(0, 60)}`;
          points = [chunk[0]];
        }
      }
    }

    slides.push(
      createStructuredSlide({
        idx,
        layout: tpl.layout,
        heading,
        points,
        style: params.style,
        lang,
      })
    );
  }

  // 3. Closing slide
  slides.push(
    createStructuredSlide({
      idx: count - 1,
      layout: 'closing',
      heading: lang === 'en' ? 'Thank You' : 'شكراً لمتابعتكم',
      subtitle: lang === 'en' ? `End of: ${cleanTopic}` : `ختام عرض: ${cleanTopic}`,
      points: [],
      style: params.style,
      lang,
    })
  );

  return { deckTitle: cleanTopic, slides };
}

const COLOR_ALIASES: Array<{
  words: string[];
  labelAr: string;
  labelEn: string;
  bgType: 'solid' | 'gradient';
  c1: string;
  c2: string;
  textColor: string;
}> = [
  { words: ['أزرق', 'ازرق', 'سماوي', 'blue'], labelAr: 'أزرق سماوي', labelEn: 'Sky Blue', bgType: 'gradient', c1: '#1e3a8a', c2: '#0284c7', textColor: '#ffffff' },
  { words: ['أخضر', 'اخضر', 'زمردي', 'green', 'emerald'], labelAr: 'زمردي', labelEn: 'Emerald', bgType: 'gradient', c1: '#064e3b', c2: '#0f766e', textColor: '#ffffff' },
  { words: ['داكن', 'أسود', 'اسود', 'ليلي', 'رمادي', 'dark', 'black'], labelAr: 'ليلي داكن', labelEn: 'Dark Night', bgType: 'gradient', c1: '#0f172a', c2: '#1e293b', textColor: '#ffffff' },
  { words: ['ذهبي', 'برتقالي', 'أحمر', 'احمر', 'دافئ', 'gold', 'red'], labelAr: 'فجر ذهبي', labelEn: 'Golden Dawn', bgType: 'gradient', c1: '#be123c', c2: '#f59e0b', textColor: '#ffffff' },
  { words: ['بنفسجي', 'أرجواني', 'purple'], labelAr: 'بنفسجي أنيق', labelEn: 'Royal Purple', bgType: 'gradient', c1: '#4c1d95', c2: '#7c3aed', textColor: '#ffffff' },
  { words: ['أبيض', 'ابيض', 'فاتح', 'نظيف', 'white'], labelAr: 'أبيض نظيف', labelEn: 'Clean White', bgType: 'solid', c1: '#ffffff', c2: '#f8fafc', textColor: '#0f172a' },
  { words: ['رملي', 'بيج', 'أصفر', 'اصفر', 'sand'], labelAr: 'رملي دافئ', labelEn: 'Warm Sand', bgType: 'solid', c1: '#fef3c7', c2: '#fde68a', textColor: '#0f172a' },
];

export interface SlideCommandResult {
  slides: DeckSlide[];
  activeSlideIndex: number;
  selectedElId: string | null;
  message: string;
}

function cleanCommandContent(raw: string, prefixes: RegExp[]): string {
  let out = raw.trim();
  for (const re of prefixes) {
    out = out.replace(re, '').trim();
  }
  return out.replace(/^[:\-–«»"']+/, '').replace(/[«»"']+$/, '').trim();
}

export function executeSlideCommand(params: {
  commandText: string;
  slides: DeckSlide[];
  activeSlideIndex: number;
  style: DeckStyleKey;
  lang?: 'ar' | 'en';
}): SlideCommandResult {
  const lang = params.lang || 'ar';
  const sections = getStandardSections(lang);
  const cmd = params.commandText.trim();
  const lower = cmd.toLowerCase();
  const slides = params.slides.map((s) => ({
    ...s,
    elements: s.elements.map((e) => ({ ...e })),
  }));
  const idx = Math.max(0, Math.min(slides.length - 1, params.activeSlideIndex));
  const current = slides[idx];
  const palette = DECK_PALETTES[params.style];
  const darkBg = isDarkHex(current.bgColor1);

  // 1. Delete current slide
  if (/^(احذف|حذف|امسح)\s*(هذه\s*)?(الشريحة|شريحة)$/i.test(cmd) || /^(delete|remove)\s*(this\s*)?slide$/i.test(lower)) {
    if (slides.length <= 1) {
      return {
        slides,
        activeSlideIndex: idx,
        selectedElId: null,
        message:
          lang === 'en'
            ? 'Cannot delete the only slide; add a new slide first.'
            : 'لا يمكن حذف الشريحة الوحيدة؛ أضف شريحة جديدة أولاً.',
      };
    }
    const nextSlides = slides.filter((_, i) => i !== idx);
    const nextIdx = Math.max(0, idx - 1);
    return {
      slides: nextSlides,
      activeSlideIndex: nextIdx,
      selectedElId: nextSlides[nextIdx]?.elements[0]?.id || null,
      message: lang === 'en' ? `Deleted slide #${idx + 1}.` : `تم حذف الشريحة رقم ${idx + 1}.`,
    };
  }

  // 2. Duplicate current slide
  if (/^(كرر|نسخ|انسخ)\s*(هذه\s*)?(الشريحة|شريحة)/i.test(cmd) || /^(duplicate|copy|clone)\s*(this\s*)?slide/i.test(lower)) {
    const cloneId = makeUid('sl');
    const copy: DeckSlide = {
      ...current,
      id: cloneId,
      name: `${current.name} (${lang === 'en' ? 'Copy' : 'نسخة'})`,
      elements: current.elements.map((el) => ({ ...el, id: makeUid('el') })),
    };
    slides.splice(idx + 1, 0, copy);
    return {
      slides,
      activeSlideIndex: idx + 1,
      selectedElId: copy.elements[0]?.id || null,
      message:
        lang === 'en'
          ? `Duplicated slide as slide #${idx + 2}.`
          : `تم تكرار الشريحة وإدراجها كشريحة رقم ${idx + 2}.`,
    };
  }

  // 3. Add multiple slides (e.g., "ضيف 3 شرائح عن ..." or "add 3 slides about ...")
  const multiSlideMatch =
    cmd.match(/(?:أضف|اضف|ضيف|أنشئ|انشئ|سو|سوي)\s*(?:لي\s*)?(\d{1,2})\s*شرائح(?:\s*(?:عن|حول|بعنوان))?\s*(.*)/i) ||
    cmd.match(/(?:add|create|make)\s+(\d{1,2})\s+slides?(?:\s+(?:about|on|for|titled))?\s*(.*)/i);
  if (multiSlideMatch) {
    const countToAdd = Math.max(1, Math.min(10, parseInt(multiSlideMatch[1], 10)));
    const fallbackTopic = lang === 'en' ? 'New Section' : 'محور جديد';
    const topicPart = cleanCommandContent(multiSlideMatch[2] || fallbackTopic, []) || fallbackTopic;
    for (let k = 0; k < countToAdd; k++) {
      const tpl = sections[(slides.length + k) % sections.length];
      const newSlide = createStructuredSlide({
        idx: slides.length,
        layout: tpl.layout,
        heading: k === 0 ? topicPart : `${topicPart} (${k + 1})`,
        points: tpl.points(topicPart),
        style: params.style,
        lang,
      });
      slides.push(newSlide);
    }
    const newIndex = slides.length - countToAdd;
    return {
      slides,
      activeSlideIndex: newIndex,
      selectedElId: slides[newIndex]?.elements[0]?.id || null,
      message:
        lang === 'en'
          ? `Added ${countToAdd} new slides about "${topicPart}".`
          : `تمت إضافة ${countToAdd} شرائح جديدة عن "${topicPart}".`,
    };
  }

  // 4. Add a new single slide (e.g., "ضيف لي شريحة عن ..." / "add slide about ...")
  if (/(?:أضف|اضف|ضيف|أنشئ|انشئ|سو|سوي|جديدة)\s*(?:لي\s*)?شريحة/i.test(cmd) || /(?:add|create|new)\s+slide/i.test(cmd)) {
    const body = cleanCommandContent(cmd, [
      /^(?:أضف|اضف|ضيف|أنشئ|انشئ|سو|سوي)\s*(?:لي\s*)?(?:شريحة\s*جديدة|شريحة)\s*(?:عن|حول|بعنوان|فيها|تحتوي على)?/i,
      /^(?:add|create|make)\s+(?:a\s+)?(?:new\s+)?slide\s*(?:about|on|titled|with)?/i,
    ]);
    const parts = body
      .split(/\n|[،,;؛]/)
      .map((p) => p.trim())
      .filter(Boolean);
    const heading = parts[0] || (lang === 'en' ? `Slide ${slides.length + 1}` : `شريحة ${slides.length + 1}`);
    const points = parts.slice(1, 4);
    const newSlide = createStructuredSlide({
      idx: slides.length,
      layout: points.length >= 2 ? 'bullets' : 'highlight',
      heading,
      points:
        points.length > 0
          ? points
          : [lang === 'en' ? `Details and key content on: ${heading}` : `تفاصيل ومحتوى حول: ${heading}`],
      style: params.style,
      lang,
    });
    slides.splice(idx + 1, 0, newSlide);
    return {
      slides,
      activeSlideIndex: idx + 1,
      selectedElId: newSlide.elements[1]?.id || newSlide.elements[0]?.id || null,
      message:
        lang === 'en'
          ? `Added a new slide titled "${heading}".`
          : `تمت إضافة شريحة جديدة بعنوان "${heading}".`,
    };
  }

  // 5. Change background color ("غير الخلفية الى ازرق" / "change background to blue")
  if (/(?:خلفية|الخلفية|لون الشريحة|background)/i.test(cmd)) {
    const matchedColor = COLOR_ALIASES.find((c) => c.words.some((w) => lower.includes(w)));
    if (matchedColor) {
      current.bgType = matchedColor.bgType;
      current.bgColor1 = matchedColor.c1;
      current.bgColor2 = matchedColor.c2;
      for (const el of current.elements) {
        if (el.type === 'text' && !el.bgColor) {
          el.color = matchedColor.textColor;
        }
      }
      return {
        slides,
        activeSlideIndex: idx,
        selectedElId: null,
        message:
          lang === 'en'
            ? `Changed slide background to ${matchedColor.labelEn}.`
            : `تم تغيير خلفية الشريحة إلى اللون ${matchedColor.labelAr}.`,
      };
    }
  }

  // 6. Change main heading / title ("غير العنوان الى ..." / "change title to ...")
  if (
    /(?:غيّر|غير|بدّل|بدل|عدّل|عدل|اكتب في|خلي|اجعل)\s*(?:لي\s*)?(?:العنوان|عنوان الشريحة|النص الرئيسي)/i.test(cmd) ||
    /(?:change|set|update|edit)\s+(?:the\s+)?(?:title|heading)/i.test(cmd)
  ) {
    const newTitle = cleanCommandContent(cmd, [
      /^(?:غيّر|غير|بدّل|بدل|عدّل|عدل|اكتب في|خلي|اجعل)\s*(?:لي\s*)?(?:العنوان|عنوان الشريحة|النص الرئيسي)\s*(?:إلى|الى|لـ|هو)?/i,
      /^(?:change|set|update|edit)\s+(?:the\s+)?(?:title|heading)\s*(?:to|as)?/i,
    ]);
    if (newTitle) {
      const targetTextEl =
        current.elements.find((e) => e.type === 'text' && !e.bgColor) ||
        current.elements.find((e) => e.type === 'text');
      if (targetTextEl) {
        targetTextEl.text = newTitle;
        return {
          slides,
          activeSlideIndex: idx,
          selectedElId: targetTextEl.id,
          message:
            lang === 'en'
              ? `Updated slide title to "${newTitle}".`
              : `تم تحديث عنوان الشريحة إلى "${newTitle}".`,
        };
      }
    }
  }

  // 7. Font size & alignment commands
  if (/(?:كبّر|كبر|تكبير)\s*(?:الخط|النص)/i.test(cmd) || /(?:bigger|increase|larger)\s*(?:font|text)/i.test(cmd)) {
    current.elements.forEach((el) => {
      if (el.type === 'text') el.fontSize = Math.min(110, (el.fontSize || 36) + 8);
    });
    return {
      slides,
      activeSlideIndex: idx,
      selectedElId: null,
      message: lang === 'en' ? 'Increased font size on the current slide.' : 'تم تكبير حجم الخط في الشريحة الحالية.',
    };
  }
  if (/(?:صغّر|صغر|تصغير)\s*(?:الخط|النص)/i.test(cmd) || /(?:smaller|decrease|reduce)\s*(?:font|text)/i.test(cmd)) {
    current.elements.forEach((el) => {
      if (el.type === 'text') el.fontSize = Math.max(18, (el.fontSize || 36) - 6);
    });
    return {
      slides,
      activeSlideIndex: idx,
      selectedElId: null,
      message: lang === 'en' ? 'Decreased font size on the current slide.' : 'تم تصغير حجم الخط في الشريحة الحالية.',
    };
  }
  if (/(?:وسّط|وسط|توسيط|في المنتصف)/i.test(cmd) || /center\s*(?:text|align)/i.test(cmd)) {
    current.elements.forEach((el) => {
      if (el.type === 'text') el.textAlign = 'center';
    });
    return {
      slides,
      activeSlideIndex: idx,
      selectedElId: null,
      message: lang === 'en' ? 'Centered text alignment on the slide.' : 'تم توسيط محاذاة النصوص في الشريحة.',
    };
  }

  // 8. Slide motion / transition
  if (/(?:حركة|انتقال|تأثير|transition|motion|animation)/i.test(cmd)) {
    if (/تلاشي|fade/i.test(cmd)) current.transition = 'fade';
    else if (/دفع|push/i.test(cmd)) current.transition = 'push-right';
    else if (/قلب|flip/i.test(cmd)) current.transition = 'flip';
    else if (/مسح|wipe/i.test(cmd)) current.transition = 'wipe';
    else if (/تكبير|zoom/i.test(cmd)) {
      current.transition = 'zoom';
      current.motion = 'zoom';
    } else if (/نبض|pulse/i.test(cmd)) current.motion = 'pulse';
    else if (/انزلاق|slide/i.test(cmd)) current.motion = 'slide';
    return {
      slides,
      activeSlideIndex: idx,
      selectedElId: null,
      message: lang === 'en' ? 'Applied motion & transition to the slide.' : 'تم تطبيق الحركة والانتقال على الشريحة.',
    };
  }

  // 9. Add shape
  if (
    /(?:أضف|اضف|ضيف)\s*(?:لي\s*)?(?:دائرة|مربع|بطاقة شكل|خط فاصل|مستطيل)/i.test(cmd) ||
    /(?:add|insert)\s*(?:a\s*)?(?:circle|square|rectangle|line|divider)/i.test(cmd)
  ) {
    const isCircle = /دائرة|circle/i.test(cmd);
    const isLine = /خط|line|divider/i.test(cmd);
    const shapeEl: DeckElement = {
      id: makeUid('sh'),
      type: 'shape',
      shapeKind: isCircle ? 'circle' : isLine ? 'line' : 'rect',
      x: isLine ? 12 : 35,
      y: isLine ? 48 : 34,
      w: isLine ? 76 : 28,
      h: isLine ? 2 : 30,
      color: palette.accent,
      opacity: isLine ? 0.9 : 0.25,
      borderRadius: isCircle ? 999 : 24,
    };
    current.elements.push(shapeEl);
    return {
      slides,
      activeSlideIndex: idx,
      selectedElId: shapeEl.id,
      message:
        lang === 'en'
          ? `Added ${isCircle ? 'circle' : isLine ? 'divider line' : 'rectangle'} to the slide.`
          : `تمت إضافة ${isCircle ? 'الدائرة' : isLine ? 'الخط الفاصل' : 'المربع'} إلى الشريحة.`,
    };
  }

  // 10. Default smart action: Add text / point / card to the current slide!
  const isCard = /بطاقة|صندوق|مربع نص|card|box/i.test(cmd);
  const isSubtitle = /عنوان فرعي|فرعي|subtitle/i.test(cmd);
  const contentToAdd = cleanCommandContent(cmd, [
    /^(?:أضف|اضف|ضيف|اكتب|سجل|ضع)\s*(?:لي\s*)?(?:إلى|الى|لـ|في|على)?\s*(?:هذه\s*)?(?:الشريحة|شريحة)?\s*(?:نقطة|نص|جملة|معلومة|بطاقة|عنوان فرعي|عنوان)?\s*(?:عن|باسم|يقول|هو|:)?/i,
    /^(?:add|insert|write)\s*(?:to\s*(?:this\s*)?slide)?\s*(?:a\s*)?(?:bullet|point|text|card|note|subtitle)?\s*(?:about|saying|:)?/i,
  ]);
  const finalContent = contentToAdd || cmd;

  const textEls = current.elements.filter((e) => e.type === 'text');
  const maxBottom = textEls.reduce((maxY, el) => Math.max(maxY, el.y + el.h), 12);
  const nextY = maxBottom + 4 <= 84 ? maxBottom + 4 : 74;

  const addedEl: DeckElement = {
    id: makeUid('txt'),
    type: 'text',
    x: 8,
    y: nextY,
    w: 84,
    h: isCard ? 20 : 14,
    text: isSubtitle || isCard ? finalContent : `• ${finalContent}`,
    fontSize: isSubtitle ? 34 : isCard ? 32 : 30,
    fontWeight: isSubtitle ? '400' : '700',
    color: isCard ? palette.cardText : darkBg ? '#ffffff' : '#0f172a',
    bgColor: isCard ? palette.cardBg : darkBg ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.06)',
    borderRadius: 16,
    textAlign: lang === 'en' ? 'left' : 'right',
    opacity: 1,
  };
  current.elements.push(addedEl);

  return {
    slides,
    activeSlideIndex: idx,
    selectedElId: addedEl.id,
    message:
      lang === 'en'
        ? `Added "${finalContent.slice(0, 40)}" to the current slide.`
        : `تمت إضافة "${finalContent.slice(0, 40)}" إلى الشريحة الحالية.`,
  };
}
