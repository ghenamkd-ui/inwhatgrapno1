import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

export type SnapColorFilterId =
  | 'natural'
  | 'glow'
  | 'golden'
  | 'vintage'
  | 'pastel'
  | 'noir'
  | 'cinema';

export type SnapFaceMaskId =
  | 'none'
  | 'cat'
  | 'crown'
  | 'shades'
  | 'hearts'
  | 'bunny'
  | 'halo'
  | 'party'
  | 'frost';

export interface SnapColorFilter {
  id: SnapColorFilterId;
  arLabel: string;
  enLabel: string;
  cssFilter: string;
  swatchClass: string;
  overlayColor?: string;
  vignetteAlpha?: number;
  dateStamp?: boolean;
}

export interface SnapFaceMask {
  id: SnapFaceMaskId;
  arLabel: string;
  enLabel: string;
  icon: string;
}

export interface NormPoint {
  x: number;
  y: number;
}

export interface FaceAnchor {
  detected: boolean;
  // Normalized [0..1] coordinates in UNMIRRORED source image space
  cx: number;
  cy: number;
  size: number;
  // Optional exact MediaPipe landmark points (unmirrored source space [0..1])
  forehead?: NormPoint;
  chin?: NormPoint;
  leftCheek?: NormPoint;
  rightCheek?: NormPoint;
  leftEye?: NormPoint;
  rightEye?: NormPoint;
  noseTip?: NormPoint;
}

export const DEFAULT_FACE_ANCHOR: FaceAnchor = {
  detected: false,
  cx: 0.5,
  cy: 0.44,
  size: 0.36,
};

export const SNAP_COLOR_FILTERS: SnapColorFilter[] = [
  {
    id: 'natural',
    arLabel: 'عادي',
    enLabel: 'Natural',
    cssFilter: 'none',
    swatchClass: 'from-slate-500 to-zinc-700',
  },
  {
    id: 'glow',
    arLabel: 'توهج البشرة',
    enLabel: 'Soft Glow',
    cssFilter: 'brightness(1.09) contrast(1.04) saturate(1.16)',
    swatchClass: 'from-rose-400 to-amber-300',
    overlayColor: 'rgba(255, 224, 200, 0.12)',
    vignetteAlpha: 0.14,
  },
  {
    id: 'golden',
    arLabel: 'ساعة ذهبية',
    enLabel: 'Golden Hour',
    cssFilter: 'sepia(0.22) saturate(1.38) brightness(1.06) contrast(1.05)',
    swatchClass: 'from-amber-400 to-orange-600',
    overlayColor: 'rgba(255, 175, 64, 0.16)',
    vignetteAlpha: 0.18,
  },
  {
    id: 'vintage',
    arLabel: 'كلاسيك 90s',
    enLabel: '90s Vintage',
    cssFilter: 'contrast(0.92) sepia(0.28) brightness(1.03) saturate(0.86)',
    swatchClass: 'from-amber-700 to-stone-700',
    overlayColor: 'rgba(255, 232, 190, 0.11)',
    vignetteAlpha: 0.28,
    dateStamp: true,
  },
  {
    id: 'pastel',
    arLabel: 'باستيل وردي',
    enLabel: 'Pastel Pop',
    cssFilter: 'brightness(1.07) saturate(1.24) hue-rotate(-6deg)',
    swatchClass: 'from-pink-400 to-violet-500',
    overlayColor: 'rgba(244, 114, 182, 0.11)',
    vignetteAlpha: 0.12,
  },
  {
    id: 'noir',
    arLabel: 'أبيض وأسود',
    enLabel: 'Noir',
    cssFilter: 'grayscale(1) contrast(1.25) brightness(1.02)',
    swatchClass: 'from-zinc-400 to-zinc-950',
    vignetteAlpha: 0.34,
  },
  {
    id: 'cinema',
    arLabel: 'سينمائي',
    enLabel: 'Cinema',
    cssFilter: 'contrast(1.16) saturate(1.14) brightness(0.96)',
    swatchClass: 'from-teal-500 to-slate-900',
    overlayColor: 'rgba(20, 184, 166, 0.08)',
    vignetteAlpha: 0.28,
  },
];

export const SNAP_FACE_MASKS: SnapFaceMask[] = [
  { id: 'none', arLabel: 'بدون قناع', enLabel: 'No Mask', icon: '✨' },
  { id: 'cat', arLabel: 'قطة لطيفة', enLabel: 'Cute Cat', icon: '🐱' },
  { id: 'crown', arLabel: 'تاج ملكي', enLabel: 'Royal Crown', icon: '👑' },
  { id: 'shades', arLabel: 'نظارة أنيقة', enLabel: 'Cool Shades', icon: '🕶️' },
  { id: 'hearts', arLabel: 'قلوب وخدود', enLabel: 'Heart Blush', icon: '💖' },
  { id: 'bunny', arLabel: 'أذنا أرنب', enLabel: 'Bunny Ears', icon: '🐰' },
  { id: 'halo', arLabel: 'هالة النجوم', enLabel: 'Starry Halo', icon: '😇' },
  { id: 'party', arLabel: 'حفلة وشارب', enLabel: 'Party Look', icon: '🥸' },
  { id: 'frost', arLabel: 'تأثير الثلج', enLabel: 'Winter Frost', icon: '❄️' },
];

export type FaceTrackerEngineStatus = 'idle' | 'loading' | 'mediapipe' | 'native' | 'unavailable';

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarkerPromise: Promise<FaceLandmarker | null> | null = null;
let landmarkerInstance: FaceLandmarker | null = null;
let landmarkerMode: 'VIDEO' | 'IMAGE' = 'VIDEO';
let trackerStatus: FaceTrackerEngineStatus = 'idle';
let lastVideoTimestampMs = -1;

type NativeFaceDetectorInstance = {
  detect: (
    source: CanvasImageSource
  ) => Promise<Array<{ boundingBox: { x: number; y: number; width: number; height: number } }>>;
};

let nativeDetector: NativeFaceDetectorInstance | null | undefined;

function getNativeDetector(): NativeFaceDetectorInstance | null {
  if (nativeDetector !== undefined) return nativeDetector;
  try {
    const Win = window as unknown as {
      FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => NativeFaceDetectorInstance;
    };
    if (typeof window !== 'undefined' && typeof Win.FaceDetector === 'function') {
      nativeDetector = new Win.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      return nativeDetector;
    }
  } catch {
    // ignore
  }
  nativeDetector = null;
  return null;
}

export function getFaceTrackerStatus(): FaceTrackerEngineStatus {
  return trackerStatus;
}

export async function preloadFaceTracker(): Promise<FaceTrackerEngineStatus> {
  if (landmarkerInstance) return 'mediapipe';
  if (!landmarkerPromise) {
    trackerStatus = 'loading';
    landmarkerPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        try {
          landmarkerInstance = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: FACE_LANDMARKER_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            minFaceDetectionConfidence: 0.58,
            minFacePresenceConfidence: 0.58,
            minTrackingConfidence: 0.58,
          });
        } catch {
          landmarkerInstance = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: FACE_LANDMARKER_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            minFaceDetectionConfidence: 0.58,
            minFacePresenceConfidence: 0.58,
            minTrackingConfidence: 0.58,
          });
        }
        landmarkerMode = 'VIDEO';
        trackerStatus = 'mediapipe';
        return landmarkerInstance;
      } catch {
        const native = getNativeDetector();
        trackerStatus = native ? 'native' : 'unavailable';
        return null;
      }
    })();
  }
  await landmarkerPromise;
  return trackerStatus;
}

function buildAnchorFromLandmarks(
  lm: Array<{ x: number; y: number; z?: number }>
): FaceAnchor | null {
  const forehead = lm[10];
  const chin = lm[152];
  const leftCheek = lm[234];
  const rightCheek = lm[454];
  const leftEye = lm[33];
  const rightEye = lm[263];
  const noseTip = lm[1];
  if (!forehead || !chin || !leftCheek || !rightCheek || !leftEye || !rightEye || !noseTip) {
    return null;
  }

  const cx = (leftCheek.x + rightCheek.x + noseTip.x) / 3;
  const cy = (forehead.y + chin.y) / 2;
  const faceW = Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y);
  const faceH = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);

  // Reject degenerate tiny/bogus detections
  if (faceW < 0.05 || faceH < 0.06) return null;

  return {
    detected: true,
    cx,
    cy,
    size: Math.max(faceW, faceH * 0.85),
    forehead: { x: forehead.x, y: forehead.y },
    chin: { x: chin.x, y: chin.y },
    leftCheek: { x: leftCheek.x, y: leftCheek.y },
    rightCheek: { x: rightCheek.x, y: rightCheek.y },
    leftEye: { x: leftEye.x, y: leftEye.y },
    rightEye: { x: rightEye.x, y: rightEye.y },
    noseTip: { x: noseTip.x, y: noseTip.y },
  };
}

export async function detectFaceAnchor(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  _mirrored: boolean,
  mode: 'video' | 'image' = source instanceof HTMLVideoElement ? 'video' : 'image'
): Promise<FaceAnchor> {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;
  if (!srcW || !srcH) return DEFAULT_FACE_ANCHOR;

  // Ensure MediaPipe tracker is initialized (non-blocking once ready)
  if (!landmarkerInstance) {
    if (!landmarkerPromise) {
      void preloadFaceTracker();
    } else if (mode === 'image') {
      await landmarkerPromise;
    }
  }

  // 1) Primary: MediaPipe 478-point real-time FaceLandmarker
  if (landmarkerInstance) {
    try {
      const targetMode = mode === 'video' ? 'VIDEO' : 'IMAGE';
      if (landmarkerMode !== targetMode) {
        await landmarkerInstance.setOptions({ runningMode: targetMode });
        landmarkerMode = targetMode;
      }

      if (targetMode === 'VIDEO' && source instanceof HTMLVideoElement) {
        const ts = Math.max(Math.round(performance.now()), lastVideoTimestampMs + 1);
        lastVideoTimestampMs = ts;
        const result = landmarkerInstance.detectForVideo(source, ts);
        const lm = result.faceLandmarks?.[0];
        if (lm && lm.length >= 455) {
          const anchor = buildAnchorFromLandmarks(lm);
          if (anchor) return anchor;
        }
        return DEFAULT_FACE_ANCHOR;
      }

      const result = landmarkerInstance.detect(source);
      const lm = result.faceLandmarks?.[0];
      if (lm && lm.length >= 455) {
        const anchor = buildAnchorFromLandmarks(lm);
        if (anchor) return anchor;
      }
      return DEFAULT_FACE_ANCHOR;
    } catch {
      // Fall through to native detector below
    }
  }

  // 2) Secondary fallback: browser-native FaceDetector API (strict real face detection only)
  const detector = getNativeDetector();
  if (detector) {
    try {
      const faces = await detector.detect(source);
      if (faces.length > 0 && faces[0].boundingBox) {
        const box = faces[0].boundingBox;
        if (box.width >= srcW * 0.06 && box.height >= srcH * 0.06) {
          const cx = (box.x + box.width / 2) / srcW;
          const cy = (box.y + box.height * 0.5) / srcH;
          const foreheadY = (box.y + box.height * 0.06) / srcH;
          const chinY = (box.y + box.height * 0.96) / srcH;
          const eyeY = (box.y + box.height * 0.36) / srcH;
          return {
            detected: true,
            cx,
            cy,
            size: box.width / srcW,
            forehead: { x: cx, y: foreheadY },
            chin: { x: cx, y: chinY },
            leftCheek: { x: box.x / srcW, y: cy },
            rightCheek: { x: (box.x + box.width) / srcW, y: cy },
            leftEye: { x: (box.x + box.width * 0.3) / srcW, y: eyeY },
            rightEye: { x: (box.x + box.width * 0.7) / srcW, y: eyeY },
            noseTip: { x: cx, y: (box.y + box.height * 0.56) / srcH },
          };
        }
      }
    } catch {
      // ignore
    }
  }

  // NO skin-color fallback — strictly hide filters when no face is detected
  return DEFAULT_FACE_ANCHOR;
}

function lerpPt(a: NormPoint | undefined, b: NormPoint | undefined, alpha: number): NormPoint | undefined {
  if (!b) return undefined;
  if (!a) return b;
  return { x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha };
}

export function lerpFaceAnchor(prev: FaceAnchor, next: FaceAnchor, alpha = 0.36): FaceAnchor {
  if (!next.detected) {
    return DEFAULT_FACE_ANCHOR;
  }
  if (!prev.detected) {
    return next;
  }
  return {
    detected: true,
    cx: prev.cx + (next.cx - prev.cx) * alpha,
    cy: prev.cy + (next.cy - prev.cy) * alpha,
    size: prev.size + (next.size - prev.size) * alpha,
    forehead: lerpPt(prev.forehead, next.forehead, alpha),
    chin: lerpPt(prev.chin, next.chin, alpha),
    leftCheek: lerpPt(prev.leftCheek, next.leftCheek, alpha),
    rightCheek: lerpPt(prev.rightCheek, next.rightCheek, alpha),
    leftEye: lerpPt(prev.leftEye, next.leftEye, alpha),
    rightEye: lerpPt(prev.rightEye, next.rightEye, alpha),
    noseTip: lerpPt(prev.noseTip, next.noseTip, alpha),
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.3);
  ctx.bezierCurveTo(-size * 0.65, -size * 0.25, -size * 0.55, -size * 0.8, 0, -size * 0.35);
  ctx.bezierCurveTo(size * 0.55, -size * 0.8, size * 0.65, -size * 0.25, 0, size * 0.3);
  ctx.fill();
  ctx.restore();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number,
  color: string
) {
  ctx.save();
  ctx.beginPath();
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawSnowflake(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, alpha = 0.88) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = `rgba(224, 247, 255, ${alpha})`;
  ctx.lineWidth = Math.max(1.5, r * 0.16);
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(-r * 0.28, -r * 0.58);
    ctx.lineTo(0, -r * 0.78);
    ctx.lineTo(r * 0.28, -r * 0.58);
    ctx.stroke();
  }
  ctx.restore();
}

interface CropProjection {
  sw: number;
  sh: number;
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
  cw: number;
  ch: number;
  mirrored: boolean;
}

function projectToCanvas(pt: NormPoint, proj: CropProjection): NormPoint {
  const px = pt.x * proj.sw;
  const py = pt.y * proj.sh;
  let x = ((px - proj.sx) / proj.sWidth) * proj.cw;
  const y = ((py - proj.sy) / proj.sHeight) * proj.ch;
  if (proj.mirrored) x = proj.cw - x;
  return { x, y };
}

export function drawFaceMaskOnCanvas(
  ctx: CanvasRenderingContext2D,
  maskId: SnapFaceMaskId,
  width: number,
  height: number,
  anchor: FaceAnchor,
  timeMs = Date.now(),
  offset: { dx: number; dy: number; scale: number } = { dx: 0, dy: 0, scale: 1 },
  cropProj?: CropProjection
): void {
  // STRICT RULE: If no mask selected OR no real face detected, draw NOTHING.
  if (maskId === 'none' || !anchor.detected) return;

  const projPoint = (pt: NormPoint): NormPoint =>
    cropProj
      ? projectToCanvas(pt, cropProj)
      : { x: pt.x * width, y: pt.y * height };

  const dxPx = offset.dx * width;
  const dyPx = offset.dy * height;

  const rawForehead = anchor.forehead
    ? projPoint(anchor.forehead)
    : { x: anchor.cx * width, y: (anchor.cy - anchor.size * 0.45) * height };
  const rawChin = anchor.chin
    ? projPoint(anchor.chin)
    : { x: anchor.cx * width, y: (anchor.cy + anchor.size * 0.5) * height };
  const rawCheek1 = anchor.leftCheek
    ? projPoint(anchor.leftCheek)
    : { x: (anchor.cx - anchor.size * 0.45) * width, y: anchor.cy * height };
  const rawCheek2 = anchor.rightCheek
    ? projPoint(anchor.rightCheek)
    : { x: (anchor.cx + anchor.size * 0.45) * width, y: anchor.cy * height };
  const rawEye1 = anchor.leftEye
    ? projPoint(anchor.leftEye)
    : { x: (anchor.cx - anchor.size * 0.22) * width, y: (anchor.cy - anchor.size * 0.1) * height };
  const rawEye2 = anchor.rightEye
    ? projPoint(anchor.rightEye)
    : { x: (anchor.cx + anchor.size * 0.22) * width, y: (anchor.cy - anchor.size * 0.1) * height };
  const rawNose = anchor.noseTip
    ? projPoint(anchor.noseTip)
    : { x: anchor.cx * width, y: (anchor.cy + anchor.size * 0.08) * height };

  // Sort eyes left-to-right so roll angle is always clean regardless of camera mirroring
  const [eyeL, eyeR] = rawEye1.x <= rawEye2.x ? [rawEye1, rawEye2] : [rawEye2, rawEye1];
  const eyeCenter: NormPoint = {
    x: (eyeL.x + eyeR.x) / 2 + dxPx,
    y: (eyeL.y + eyeR.y) / 2 + dyPx,
  };
  const eyeSpan = Math.max(12, Math.hypot(eyeR.x - eyeL.x, eyeR.y - eyeL.y) * offset.scale);
  const roll = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);

  const faceW = Math.max(
    44,
    Math.hypot(rawCheek2.x - rawCheek1.x, rawCheek2.y - rawCheek1.y) * offset.scale
  );
  const faceH = Math.max(
    52,
    Math.hypot(rawChin.x - rawForehead.x, rawChin.y - rawForehead.y) * offset.scale
  );

  const forehead: NormPoint = { x: rawForehead.x + dxPx, y: rawForehead.y + dyPx };
  const nose: NormPoint = { x: rawNose.x + dxPx, y: rawNose.y + dyPx };
  const centerX = (rawCheek1.x + rawCheek2.x) / 2 + dxPx;
  const centerY = (rawForehead.y + rawChin.y) / 2 + dyPx;
  const bob = Math.sin(timeMs / 420) * (faceW * 0.015);

  ctx.save();

  if (maskId === 'cat') {
    // Ears locked right above the forehead, tilted with head roll
    ctx.save();
    ctx.translate(forehead.x, forehead.y);
    ctx.rotate(roll);
    const earBaseY = -faceH * 0.06;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * faceW * 0.34, earBaseY);
      ctx.rotate(side * 0.24);
      ctx.beginPath();
      ctx.moveTo(-faceW * 0.17, faceW * 0.11);
      ctx.lineTo(0, -faceW * 0.28);
      ctx.lineTo(faceW * 0.17, faceW * 0.11);
      ctx.closePath();
      ctx.fillStyle = '#27272a';
      ctx.fill();
      ctx.lineWidth = Math.max(2, faceW * 0.018);
      ctx.strokeStyle = '#fb7185';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-faceW * 0.095, faceW * 0.08);
      ctx.lineTo(0, -faceW * 0.16);
      ctx.lineTo(faceW * 0.095, faceW * 0.08);
      ctx.closePath();
      ctx.fillStyle = '#fda4af';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Nose & whiskers locked to nose tip
    ctx.save();
    ctx.translate(nose.x, nose.y);
    ctx.rotate(roll);
    ctx.beginPath();
    ctx.moveTo(-faceW * 0.068, -faceW * 0.03);
    ctx.lineTo(faceW * 0.068, -faceW * 0.03);
    ctx.quadraticCurveTo(0, faceW * 0.06, -faceW * 0.068, -faceW * 0.03);
    ctx.fillStyle = '#fb7185';
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = Math.max(2, faceW * 0.014);
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      for (let w = -1; w <= 1; w++) {
        ctx.beginPath();
        ctx.moveTo(side * faceW * 0.15, w * faceW * 0.038);
        ctx.lineTo(side * faceW * 0.43, w * faceW * 0.082 - faceW * 0.012);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (maskId === 'crown') {
    // Royal crown sitting cleanly on top of the forehead/hairline
    ctx.save();
    ctx.translate(forehead.x, forehead.y - faceH * 0.04 + bob);
    ctx.rotate(roll);
    const cw = faceW * 0.72;
    const ch = faceW * 0.36;
    const left = -cw / 2;

    const grad = ctx.createLinearGradient(left, -ch, left + cw, 0);
    grad.addColorStop(0, '#fde047');
    grad.addColorStop(0.5, '#f59e0b');
    grad.addColorStop(1, '#fbbf24');

    ctx.beginPath();
    ctx.moveTo(left + cw * 0.06, 0);
    ctx.lineTo(left, -ch * 0.72);
    ctx.lineTo(left + cw * 0.25, -ch * 0.36);
    ctx.lineTo(0, -ch);
    ctx.lineTo(left + cw * 0.75, -ch * 0.36);
    ctx.lineTo(left + cw, -ch * 0.72);
    ctx.lineTo(left + cw * 0.94, 0);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = Math.max(2, faceW * 0.016);
    ctx.strokeStyle = '#92400e';
    ctx.stroke();

    const gems = [
      { x: 0, y: -ch * 0.32, r: faceW * 0.038, color: '#10b981' },
      { x: -cw * 0.24, y: -ch * 0.2, r: faceW * 0.028, color: '#f43f5e' },
      { x: cw * 0.24, y: -ch * 0.2, r: faceW * 0.028, color: '#f43f5e' },
    ];
    for (const gem of gems) {
      ctx.beginPath();
      ctx.arc(gem.x, gem.y, gem.r, 0, Math.PI * 2);
      ctx.fillStyle = gem.color;
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    drawStar(ctx, -cw * 0.62, -ch * 0.62, 4, faceW * 0.055, faceW * 0.02, '#fef08a');
    drawStar(ctx, cw * 0.64, -ch * 0.52, 4, faceW * 0.045, faceW * 0.016, '#fde047');
    ctx.restore();
  } else if (maskId === 'shades') {
    // Sunglasses locked directly onto the eyes with real eye distance & roll
    ctx.save();
    ctx.translate(eyeCenter.x, eyeCenter.y);
    ctx.rotate(roll);
    const lensW = eyeSpan * 0.6;
    const lensH = eyeSpan * 0.36;
    const gap = eyeSpan * 0.09;

    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = Math.max(3, eyeSpan * 0.045);
    ctx.beginPath();
    ctx.moveTo(-gap, -lensH * 0.14);
    ctx.quadraticCurveTo(0, -lensH * 0.32, gap, -lensH * 0.14);
    ctx.stroke();

    for (const side of [-1, 1]) {
      const lx = side === -1 ? -gap - lensW : gap;
      const ly = -lensH / 2;
      drawRoundedRect(ctx, lx, ly, lensW, lensH, lensH * 0.28);
      const lensGrad = ctx.createLinearGradient(lx, ly, lx + lensW, ly + lensH);
      lensGrad.addColorStop(0, 'rgba(24, 24, 27, 0.94)');
      lensGrad.addColorStop(0.55, 'rgba(39, 39, 42, 0.92)');
      lensGrad.addColorStop(1, 'rgba(9, 9, 11, 0.96)');
      ctx.fillStyle = lensGrad;
      ctx.fill();
      ctx.lineWidth = Math.max(2, eyeSpan * 0.032);
      ctx.strokeStyle = '#fbbf24';
      ctx.stroke();

      ctx.save();
      drawRoundedRect(ctx, lx, ly, lensW, lensH, lensH * 0.28);
      ctx.clip();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.beginPath();
      ctx.moveTo(lx + lensW * 0.18, ly);
      ctx.lineTo(lx + lensW * 0.42, ly);
      ctx.lineTo(lx + lensW * 0.16, ly + lensH);
      ctx.lineTo(lx - lensW * 0.08, ly + lensH);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  } else if (maskId === 'hearts') {
    // Rosy cheeks locked around nose/cheekbone level
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(roll);
    for (const side of [-1, 1]) {
      const chX = side * faceW * 0.26;
      const chY = faceH * 0.08;
      const blushGrad = ctx.createRadialGradient(chX, chY, 0, chX, chY, faceW * 0.15);
      blushGrad.addColorStop(0, 'rgba(244, 63, 94, 0.45)');
      blushGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = blushGrad;
      ctx.beginPath();
      ctx.arc(chX, chY, faceW * 0.15, 0, Math.PI * 2);
      ctx.fill();
      drawHeart(ctx, chX, chY, faceW * 0.06, '#f43f5e');
    }
    ctx.restore();

    // Floating hearts halo crowning the forehead
    ctx.save();
    ctx.translate(forehead.x, forehead.y);
    ctx.rotate(roll);
    const heartPoints = [
      { dx: -0.44, dy: -0.05, s: 0.11, c: '#fb7185' },
      { dx: -0.18, dy: -0.22, s: 0.13, c: '#f43f5e' },
      { dx: 0.18, dy: -0.22, s: 0.12, c: '#fb7185' },
      { dx: 0.44, dy: -0.04, s: 0.1, c: '#fda4af' },
    ];
    for (let i = 0; i < heartPoints.length; i++) {
      const hp = heartPoints[i];
      const floatY = Math.sin(timeMs / 350 + i) * faceW * 0.022;
      drawHeart(ctx, hp.dx * faceW, hp.dy * faceH + floatY, faceW * hp.s, hp.c);
    }
    ctx.restore();
  } else if (maskId === 'bunny') {
    // Tall bunny ears sitting on top of forehead
    ctx.save();
    ctx.translate(forehead.x, forehead.y - faceH * 0.04);
    ctx.rotate(roll);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * faceW * 0.22, 0);
      ctx.rotate(side * 0.15);
      ctx.beginPath();
      ctx.ellipse(0, -faceW * 0.25, faceW * 0.11, faceW * 0.31, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = Math.max(2, faceW * 0.015);
      ctx.strokeStyle = '#e2e8f0';
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(0, -faceW * 0.23, faceW * 0.062, faceW * 0.21, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fda4af';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(nose.x, nose.y);
    ctx.rotate(roll);
    ctx.beginPath();
    ctx.ellipse(0, 0, faceW * 0.055, faceW * 0.038, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fb7185';
    ctx.fill();
    ctx.restore();
  } else if (maskId === 'halo') {
    // Floating glowing halo right above the head
    ctx.save();
    ctx.translate(forehead.x, forehead.y - faceH * 0.22 + bob);
    ctx.rotate(roll);
    ctx.save();
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = faceW * 0.12;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(4, faceW * 0.042);
    ctx.beginPath();
    ctx.ellipse(0, 0, faceW * 0.36, faceW * 0.095, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawStar(ctx, -faceW * 0.45, faceW * 0.06, 4, faceW * 0.065, faceW * 0.022, '#fef08a');
    drawStar(ctx, faceW * 0.45, faceW * 0.05, 4, faceW * 0.065, faceW * 0.022, '#fde047');
    drawStar(ctx, 0, -faceW * 0.15, 4, faceW * 0.05, faceW * 0.018, '#ffffff');
    ctx.restore();
  } else if (maskId === 'party') {
    // Round party glasses centered on eyes
    ctx.save();
    ctx.translate(eyeCenter.x, eyeCenter.y);
    ctx.rotate(roll);
    const radius = eyeSpan * 0.27;
    const offsetEye = eyeSpan * 0.35;

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(3, eyeSpan * 0.04);
    ctx.beginPath();
    ctx.moveTo(-offsetEye + radius, 0);
    ctx.lineTo(offsetEye - radius, 0);
    ctx.stroke();

    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * offsetEye, 0, radius, 0, Math.PI * 2);
      ctx.fillStyle = side === -1 ? 'rgba(16, 185, 129, 0.24)' : 'rgba(244, 63, 94, 0.24)';
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.stroke();
    }
    ctx.restore();

    // Dapper mustache locked below nose tip
    ctx.save();
    ctx.translate(nose.x, nose.y + faceH * 0.1);
    ctx.rotate(roll);
    ctx.fillStyle = '#27272a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(
        side * faceW * 0.12,
        -faceW * 0.08,
        side * faceW * 0.24,
        faceW * 0.06,
        side * faceW * 0.28,
        -faceW * 0.03
      );
      ctx.bezierCurveTo(
        side * faceW * 0.2,
        faceW * 0.12,
        side * faceW * 0.06,
        faceW * 0.05,
        0,
        faceW * 0.02
      );
      ctx.fill();
    }
    ctx.restore();
  } else if (maskId === 'frost') {
    const grad = ctx.createRadialGradient(centerX, centerY, faceW * 0.35, centerX, centerY, Math.min(width, height) * 0.72);
    grad.addColorStop(0, 'rgba(186, 230, 253, 0)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(forehead.x, forehead.y);
    ctx.rotate(roll);
    const flakes = [
      { x: -faceW * 0.45, y: -faceH * 0.02, r: faceW * 0.08 },
      { x: faceW * 0.46, y: 0, r: faceW * 0.075 },
      { x: 0, y: -faceH * 0.2 + bob, r: faceW * 0.1 },
    ];
    for (const fl of flakes) {
      drawSnowflake(ctx, fl.x, fl.y, fl.r);
    }
    ctx.restore();
  }

  ctx.restore();
}

export function renderSnapFrameToCanvas(opts: {
  targetCanvas: HTMLCanvasElement;
  source: HTMLVideoElement | HTMLImageElement;
  mirrored: boolean;
  colorFilterId: SnapColorFilterId;
  faceMaskId: SnapFaceMaskId;
  anchor: FaceAnchor;
  maskOffset?: { dx: number; dy: number; scale: number };
  captionOverlay?: string;
  timeMs?: number;
}): void {
  const {
    targetCanvas,
    source,
    mirrored,
    colorFilterId,
    faceMaskId,
    anchor,
    maskOffset,
    captionOverlay,
    timeMs = Date.now(),
  } = opts;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const cw = targetCanvas.width;
  const ch = targetCanvas.height;
  const sw =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const sh =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!sw || !sh) return;

  const filterMeta =
    SNAP_COLOR_FILTERS.find((f) => f.id === colorFilterId) || SNAP_COLOR_FILTERS[0];

  // Compute cover-fit crop rectangle so preview and final photo match identically
  const targetRatio = cw / ch;
  const srcRatio = sw / sh;
  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;

  if (srcRatio > targetRatio) {
    sWidth = sh * targetRatio;
    sx = (sw - sWidth) / 2;
  } else {
    sHeight = sw / targetRatio;
    sy = (sh - sHeight) / 2;
  }

  ctx.save();
  ctx.clearRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = filterMeta.cssFilter || 'none';
  if (mirrored) {
    ctx.translate(cw, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, sWidth, sHeight, 0, 0, cw, ch);
  ctx.restore();

  if (filterMeta.overlayColor) {
    ctx.save();
    ctx.fillStyle = filterMeta.overlayColor;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }

  if (filterMeta.vignetteAlpha && filterMeta.vignetteAlpha > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      cw / 2,
      ch / 2,
      Math.min(cw, ch) * 0.34,
      cw / 2,
      ch / 2,
      Math.max(cw, ch) * 0.72
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${filterMeta.vignetteAlpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }

  if (filterMeta.dateStamp) {
    ctx.save();
    const d = new Date(timeMs);
    const stamp = `'${String(d.getFullYear()).slice(-2)} ${String(d.getMonth() + 1).padStart(
      2,
      '0'
    )} ${String(d.getDate()).padStart(2, '0')}`;
    ctx.font = `700 ${Math.round(cw * 0.032)}px monospace`;
    ctx.fillStyle = 'rgba(255, 168, 52, 0.92)';
    ctx.shadowColor = 'rgba(234, 88, 12, 0.8)';
    ctx.shadowBlur = 6;
    ctx.fillText(stamp, cw * 0.06, ch * 0.94);
    ctx.restore();
  }

  // Draw AR Face Mask ONLY when a real face is detected, mapped with exact crop projection
  if (anchor.detected) {
    drawFaceMaskOnCanvas(ctx, faceMaskId, cw, ch, anchor, timeMs, maskOffset, {
      sw,
      sh,
      sx,
      sy,
      sWidth,
      sHeight,
      cw,
      ch,
      mirrored,
    });
  }

  const cleanCaption = captionOverlay?.trim();
  if (cleanCaption) {
    ctx.save();
    const fontSize = Math.round(cw * 0.044);
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const barH = Math.round(fontSize * 1.9);
    const barY = Math.round(ch * 0.72);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.62)';
    ctx.fillRect(0, barY, cw, barH);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanCaption.slice(0, 70), cw / 2, barY + barH / 2, cw * 0.88);
    ctx.restore();
  }
}
