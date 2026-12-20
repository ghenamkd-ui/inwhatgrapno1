import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Crown,
  Maximize2,
  Minimize2,
  RotateCcw,
  Share2,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GameDifficulty } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

type CarromMode = 'bot' | 'local';
type CoinKind = 'white' | 'black' | 'red' | 'striker';

interface Piece {
  id: string;
  kind: CoinKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  mass: number;
  pocketed: boolean;
}

interface CarromStats {
  wins: number;
  losses: number;
  bestScore: number;
}

interface CarromArenaProps {
  onShareVictory?: (text: string) => void;
  onNotify?: (msg: string) => void;
}

const BOARD_SIZE = 600;
const RAIL = 44;
const PLAY_MIN = RAIL;
const PLAY_MAX = BOARD_SIZE - RAIL;
const POCKET_R = 25;
const COIN_R = 13.5;
const STRIKER_R = 17.5;
const BASE_Y_P1 = BOARD_SIZE - 118;
const BASE_Y_P2 = 118;
const BASE_X_MIN = 128;
const BASE_X_MAX = BOARD_SIZE - 128;
const MAX_PULL = 145;
const MAX_SPEED = 24;
const STATS_KEY = 'inwhatgrap_carrom_stats_v1';

const POCKETS = [
  { x: PLAY_MIN + 8, y: PLAY_MIN + 8 },
  { x: PLAY_MAX - 8, y: PLAY_MIN + 8 },
  { x: PLAY_MIN + 8, y: PLAY_MAX - 8 },
  { x: PLAY_MAX - 8, y: PLAY_MAX - 8 },
];

function piecePoints(kind: CoinKind): number {
  if (kind === 'red') return 50;
  if (kind === 'white') return 20;
  if (kind === 'black') return 10;
  return 0;
}

function loadStats(): CarromStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { wins: 0, losses: 0, bestScore: 0 };
    const p = JSON.parse(raw) as Partial<CarromStats>;
    return {
      wins: typeof p.wins === 'number' && p.wins >= 0 ? p.wins : 0,
      losses: typeof p.losses === 'number' && p.losses >= 0 ? p.losses : 0,
      bestScore: typeof p.bestScore === 'number' && p.bestScore >= 0 ? p.bestScore : 0,
    };
  } catch {
    return { wins: 0, losses: 0, bestScore: 0 };
  }
}

function saveStats(stats: CarromStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

function createInitialPieces(): Piece[] {
  const cx = BOARD_SIZE / 2;
  const cy = BOARD_SIZE / 2;
  const pieces: Piece[] = [];

  // Center red queen
  pieces.push({
    id: 'queen',
    kind: 'red',
    x: cx,
    y: cy,
    vx: 0,
    vy: 0,
    r: COIN_R,
    mass: 1,
    pocketed: false,
  });

  // Inner ring (6 alternating coins)
  const r1 = COIN_R * 2.1;
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI) / 3;
    pieces.push({
      id: `inner_${i}`,
      kind: i % 2 === 0 ? 'white' : 'black',
      x: cx + Math.cos(angle) * r1,
      y: cy + Math.sin(angle) * r1,
      vx: 0,
      vy: 0,
      r: COIN_R,
      mass: 1,
      pocketed: false,
    });
  }

  // Outer ring (12 alternating coins — 6 white + 6 black => total 9 white, 9 black, 1 red)
  const r2 = COIN_R * 4.15;
  for (let i = 0; i < 12; i += 1) {
    const angle = (i * Math.PI) / 6;
    pieces.push({
      id: `outer_${i}`,
      kind: i % 2 === 0 ? 'white' : 'black',
      x: cx + Math.cos(angle) * r2,
      y: cy + Math.sin(angle) * r2,
      vx: 0,
      vy: 0,
      r: COIN_R,
      mass: 1,
      pocketed: false,
    });
  }

  // Striker
  pieces.push({
    id: 'striker',
    kind: 'striker',
    x: cx,
    y: BASE_Y_P1,
    vx: 0,
    vy: 0,
    r: STRIKER_R,
    mass: 1.9,
    pocketed: false,
  });

  return pieces;
}

function findSafeStrikerX(pieces: Piece[], desiredX: number, baseY: number): number {
  const clamped = Math.max(BASE_X_MIN, Math.min(BASE_X_MAX, desiredX));
  const collides = (testX: number) =>
    pieces.some(
      (p) =>
        p.kind !== 'striker' &&
        !p.pocketed &&
        Math.hypot(p.x - testX, p.y - baseY) < p.r + STRIKER_R + 2
    );
  if (!collides(clamped)) return clamped;

  for (let offset = 6; offset <= 190; offset += 6) {
    const right = clamped + offset;
    if (right <= BASE_X_MAX && !collides(right)) return right;
    const left = clamped - offset;
    if (left >= BASE_X_MIN && !collides(left)) return left;
  }
  return clamped;
}

export const CarromArena: React.FC<CarromArenaProps> = ({ onShareVictory, onNotify }) => {
  const { tr, language } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [mode, setMode] = useState<CarromMode>('bot');
  const [difficulty, setDifficulty] = useState<GameDifficulty>('medium');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stats, setStats] = useState<CarromStats>(() => loadStats());

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [currentPlayer, setCurrentPlayer] = useState<0 | 1>(0);
  const [strikerSliderX, setStrikerSliderX] = useState<number>(BOARD_SIZE / 2);
  const [isMoving, setIsMoving] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [pocketedCounts, setPocketedCounts] = useState<{ white: number; black: number; red: number }>({
    white: 0,
    black: 0,
    red: 0,
  });
  const [sharedWin, setSharedWin] = useState(false);

  // Mutable simulation refs (smooth 60fps loop without React re-render lag)
  const piecesRef = useRef<Piece[]>(createInitialPieces());
  const turnRef = useRef<0 | 1>(0);
  const movingRef = useRef(false);
  const gameOverRef = useRef(false);
  const shotPocketedRef = useRef<CoinKind[]>([]);
  const draggingRef = useRef(false);
  const dragPosRef = useRef<{ x: number; y: number } | null>(null);
  const botTimerRef = useRef<number | null>(null);
  const scoresRef = useRef<[number, number]>([0, 0]);
  const mutedRef = useRef(false);
  const modeRef = useRef<CarromMode>('bot');
  const diffRef = useRef<GameDifficulty>('medium');

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    diffRef.current = difficulty;
  }, [difficulty]);

  const playSound = useCallback((kind: 'hit' | 'wall' | 'pocket' | 'queen' | 'foul' | 'win', speed = 1) => {
    if (mutedRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;

      const beep = (freq: number, offset: number, dur: number, vol: number, type: OscillatorType = 'triangle') => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + offset);
        g.gain.setValueAtTime(0.001, now + offset);
        g.gain.exponentialRampToValueAtTime(Math.min(0.14, Math.max(0.015, vol)), now + offset + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      };

      if (kind === 'hit') {
        const clamped = Math.min(1, Math.max(0.12, speed / 14));
        beep(320 + clamped * 260, 0, 0.045, clamped * 0.08, 'triangle');
      } else if (kind === 'wall') {
        const clamped = Math.min(1, Math.max(0.1, speed / 16));
        beep(180 + clamped * 110, 0, 0.04, clamped * 0.06, 'sine');
      } else if (kind === 'pocket') {
        beep(520, 0, 0.09, 0.1, 'triangle');
        beep(740, 0.06, 0.14, 0.1, 'triangle');
      } else if (kind === 'queen') {
        beep(523.25, 0, 0.11, 0.11, 'triangle');
        beep(659.25, 0.08, 0.11, 0.11, 'triangle');
        beep(783.99, 0.16, 0.22, 0.12, 'triangle');
      } else if (kind === 'foul') {
        beep(220, 0, 0.15, 0.09, 'sawtooth');
        beep(170, 0.12, 0.2, 0.09, 'sawtooth');
      } else if (kind === 'win') {
        beep(523.25, 0, 0.12, 0.1, 'triangle');
        beep(659.25, 0.1, 0.12, 0.1, 'triangle');
        beep(783.99, 0.2, 0.14, 0.11, 'triangle');
        beep(1046.5, 0.32, 0.28, 0.12, 'triangle');
      }
    } catch {
      // ignore audio errors
    }
  }, []);

  const drawBoard = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== BOARD_SIZE * dpr || canvas.height !== BOARD_SIZE * dpr) {
      canvas.width = BOARD_SIZE * dpr;
      canvas.height = BOARD_SIZE * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Outer mahogany frame
    const frameGrad = ctx.createLinearGradient(0, 0, BOARD_SIZE, BOARD_SIZE);
    frameGrad.addColorStop(0, '#5a3319');
    frameGrad.addColorStop(0.5, '#3f2210');
    frameGrad.addColorStop(1, '#583018');
    ctx.fillStyle = frameGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, BOARD_SIZE, BOARD_SIZE, 26);
    ctx.fill();

    // Inner birch playing surface
    const surfaceGrad = ctx.createRadialGradient(
      BOARD_SIZE / 2,
      BOARD_SIZE / 2,
      40,
      BOARD_SIZE / 2,
      BOARD_SIZE / 2,
      360
    );
    surfaceGrad.addColorStop(0, '#f8ebd2');
    surfaceGrad.addColorStop(0.7, '#eed9b5');
    surfaceGrad.addColorStop(1, '#dfc498');
    ctx.fillStyle = surfaceGrad;
    ctx.beginPath();
    ctx.roundRect(PLAY_MIN, PLAY_MIN, PLAY_MAX - PLAY_MIN, PLAY_MAX - PLAY_MIN, 14);
    ctx.fill();

    // Subtle inner rail shadow
    ctx.strokeStyle = 'rgba(63, 34, 16, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(PLAY_MIN, PLAY_MIN, PLAY_MAX - PLAY_MIN, PLAY_MAX - PLAY_MIN, 14);
    ctx.stroke();

    const cx = BOARD_SIZE / 2;
    const cy = BOARD_SIZE / 2;

    // Corner diagonal arrows
    ctx.strokeStyle = '#3b2416';
    ctx.lineWidth = 2;
    const arrows = [
      { sx: 145, sy: 145, ex: 78, ey: 78 },
      { sx: BOARD_SIZE - 145, sy: 145, ex: BOARD_SIZE - 78, ey: 78 },
      { sx: 145, sy: BOARD_SIZE - 145, ex: 78, ey: BOARD_SIZE - 78 },
      { sx: BOARD_SIZE - 145, sy: BOARD_SIZE - 145, ex: BOARD_SIZE - 78, ey: BOARD_SIZE - 78 },
    ];
    for (const a of arrows) {
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(a.ex, a.ey);
      ctx.stroke();
      const ang = Math.atan2(a.ey - a.sy, a.ex - a.sx);
      ctx.beginPath();
      ctx.moveTo(a.ex, a.ey);
      ctx.lineTo(a.ex - Math.cos(ang - 0.5) * 11, a.ey - Math.sin(ang - 0.5) * 11);
      ctx.moveTo(a.ex, a.ey);
      ctx.lineTo(a.ex - Math.cos(ang + 0.5) * 11, a.ey - Math.sin(ang + 0.5) * 11);
      ctx.stroke();
    }

    // Center floral rosette
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 64, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#3b2416';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 69, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 8; i += 1) {
      const ang = (i * Math.PI) / 4;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(185, 28, 28, 0.22)' : 'rgba(59, 36, 22, 0.14)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang - 0.16) * 58, cy + Math.sin(ang - 0.16) * 58);
      ctx.lineTo(cx + Math.cos(ang) * 62, cy + Math.sin(ang) * 62);
      ctx.lineTo(cx + Math.cos(ang + 0.16) * 58, cy + Math.sin(ang + 0.16) * 58);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fill();

    // Baselines (top and bottom active tracks)
    const drawBaseline = (y: number, active: boolean) => {
      const top = y - 16;
      const bottom = y + 16;
      ctx.strokeStyle = active ? '#047857' : '#3b2416';
      ctx.lineWidth = active ? 2.5 : 1.75;
      ctx.beginPath();
      ctx.moveTo(BASE_X_MIN, top);
      ctx.lineTo(BASE_X_MAX, top);
      ctx.moveTo(BASE_X_MIN, bottom);
      ctx.lineTo(BASE_X_MAX, bottom);
      ctx.stroke();

      for (const endX of [BASE_X_MIN, BASE_X_MAX]) {
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(endX, y, 15.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3b2416';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };

    drawBaseline(BASE_Y_P1, !gameOverRef.current && turnRef.current === 0);
    drawBaseline(BASE_Y_P2, !gameOverRef.current && turnRef.current === 1);

    // Side decorative baselines
    for (const sideX of [118, BOARD_SIZE - 118]) {
      ctx.strokeStyle = 'rgba(59, 36, 22, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sideX - 12, BASE_X_MIN + 22);
      ctx.lineTo(sideX - 12, BASE_X_MAX - 22);
      ctx.moveTo(sideX + 12, BASE_X_MIN + 22);
      ctx.lineTo(sideX + 12, BASE_X_MAX - 22);
      ctx.stroke();
    }

    // Corner pockets
    for (const p of POCKETS) {
      ctx.fillStyle = '#18120e';
      ctx.beginPath();
      ctx.arc(p.x, p.y, POCKET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 169, 98, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Aim trajectory when dragging striker
    const striker = piecesRef.current.find((p) => p.kind === 'striker');
    if (striker && !striker.pocketed && draggingRef.current && dragPosRef.current) {
      const dx = striker.x - dragPosRef.current.x;
      const dy = striker.y - dragPosRef.current.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 8) {
        const clampedDist = Math.min(dist, MAX_PULL);
        const ratio = clampedDist / MAX_PULL;
        const nx = dx / dist;
        const ny = dy / dist;
        const lineLen = 50 + ratio * 230;
        const arrowColor = ratio > 0.75 ? '#dc2626' : ratio > 0.4 ? '#d97706' : '#059669';

        // Pull-back cord
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(striker.x, striker.y);
        ctx.lineTo(striker.x - nx * clampedDist * 0.75, striker.y - ny * clampedDist * 0.75);
        ctx.stroke();

        // Forward aim line
        ctx.save();
        ctx.strokeStyle = arrowColor;
        ctx.lineWidth = 3.2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(striker.x + nx * (STRIKER_R + 4), striker.y + ny * (STRIKER_R + 4));
        ctx.lineTo(striker.x + nx * lineLen, striker.y + ny * lineLen);
        ctx.stroke();
        ctx.restore();

        // Power ring around striker
        ctx.strokeStyle = arrowColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(striker.x, striker.y, STRIKER_R + 7, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
        ctx.stroke();
      }
    }

    // Draw all pieces with drop shadows & bevel rings
    for (const p of piecesRef.current) {
      if (p.pocketed) continue;

      // Shadow
      ctx.fillStyle = 'rgba(28, 18, 10, 0.28)';
      ctx.beginPath();
      ctx.arc(p.x + 2.5, p.y + 3.5, p.r, 0, Math.PI * 2);
      ctx.fill();

      if (p.kind === 'white') {
        ctx.fillStyle = '#fdfbf6';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9e8f75';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = '#cbbca0';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.58, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'black') {
        ctx.fillStyle = '#22242a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090a0d';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = '#525866';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.58, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'red') {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.52, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Striker
        const sg = ctx.createRadialGradient(p.x - 5, p.y - 5, 2, p.x, p.y, p.r);
        sg.addColorStop(0, '#ecfdf5');
        sg.addColorStop(0.55, '#10b981');
        sg.addColorStop(1, '#047857');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.52, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }, []);

  const placeStrikerForTurn = useCallback(
    (playerIdx: 0 | 1, preferredX = BOARD_SIZE / 2) => {
      const striker = piecesRef.current.find((p) => p.kind === 'striker');
      if (!striker) return;
      const baseY = playerIdx === 0 ? BASE_Y_P1 : BASE_Y_P2;
      const safeX = findSafeStrikerX(piecesRef.current, preferredX, baseY);
      striker.pocketed = false;
      striker.vx = 0;
      striker.vy = 0;
      striker.x = safeX;
      striker.y = baseY;
      setStrikerSliderX(Math.round(safeX));
      drawBoard();
    },
    [drawBoard]
  );

  const finishTurn = useCallback(() => {
    const pocketed = [...shotPocketedRef.current];
    shotPocketedRef.current = [];
    const actor = turnRef.current;

    const strikerFoul = pocketed.includes('striker');
    const coins = pocketed.filter((k) => k !== 'striker');

    let gained = 0;
    let pocketedQueen = false;
    for (const c of coins) {
      gained += piecePoints(c);
      if (c === 'red') pocketedQueen = true;
    }

    const nextScores: [number, number] = [...scoresRef.current];
    nextScores[actor] = Math.max(0, nextScores[actor] + gained - (strikerFoul ? 10 : 0));
    scoresRef.current = nextScores;
    setScores(nextScores);

    const remainingCoins = piecesRef.current.filter((p) => p.kind !== 'striker' && !p.pocketed);
    setPocketedCounts({
      white: 9 - remainingCoins.filter((p) => p.kind === 'white').length,
      black: 9 - remainingCoins.filter((p) => p.kind === 'black').length,
      red: 1 - remainingCoins.filter((p) => p.kind === 'red').length,
    });

    // Check if board cleared
    if (remainingCoins.length === 0) {
      gameOverRef.current = true;
      setGameOver(true);
      setIsMoving(false);
      movingRef.current = false;

      const [p1, p2] = nextScores;
      const isVsBot = modeRef.current === 'bot';
      if (isVsBot) {
        const won = p1 > p2;
        setStats((prev) => {
          const updated: CarromStats = {
            wins: prev.wins + (won ? 1 : 0),
            losses: prev.losses + (p2 > p1 ? 1 : 0),
            bestScore: Math.max(prev.bestScore, p1),
          };
          saveStats(updated);
          return updated;
        });
      }

      if (p1 > p2) {
        setStatusMsg(
          isVsBot
            ? tr(`فزت! النتيجة ${p1} مقابل ${p2}`, `You win! ${p1} vs ${p2}`)
            : tr(`فاز اللاعب 1 (${p1} - ${p2})`, `Player 1 wins (${p1} - ${p2})`)
        );
      } else if (p2 > p1) {
        setStatusMsg(
          isVsBot
            ? tr(`فاز البوت (${p2} - ${p1})`, `Bot wins (${p2} - ${p1})`)
            : tr(`فاز اللاعب 2 (${p2} - ${p1})`, `Player 2 wins (${p2} - ${p1})`)
        );
      } else {
        setStatusMsg(tr(`تعادل! (${p1} - ${p2})`, `Draw! (${p1} - ${p2})`));
      }
      playSound('win');
      drawBoard();
      return;
    }

    // Determine next turn (pocketing coin without foul grants bonus turn)
    let nextTurn: 0 | 1 = actor;
    if (strikerFoul) {
      nextTurn = actor === 0 ? 1 : 0;
      playSound('foul');
      setStatusMsg(
        tr(
          'خطأ! سقط الضارب (-10 نقاط) وانتقل الدور',
          'Foul! Striker pocketed (-10 pts), turn passed'
        )
      );
    } else if (coins.length > 0) {
      nextTurn = actor;
      if (pocketedQueen) {
        playSound('queen');
        setStatusMsg(
          tr('رائع! أسقطت الملكة الحمراء (+50) — لك ضربة إضافية', 'Red Queen pocketed (+50)! Shoot again')
        );
      } else {
        setStatusMsg(
          tr(`ممتاز (+${gained})! لك ضربة إضافية`, `Nice shot (+${gained})! Shoot again`)
        );
      }
    } else {
      nextTurn = actor === 0 ? 1 : 0;
      setStatusMsg(
        nextTurn === 0
          ? modeRef.current === 'bot'
            ? tr('دورك الآن — اسحب الضارب للخلف للتصويب', 'Your turn — pull back striker to shoot')
            : tr('دور اللاعب 1 (الأسفل)', 'Player 1 turn (bottom)')
          : modeRef.current === 'bot'
            ? tr('دور البوت...', 'Bot is aiming...')
            : tr('دور اللاعب 2 (الأعلى)', 'Player 2 turn (top)')
      );
    }

    turnRef.current = nextTurn;
    setCurrentPlayer(nextTurn);
    placeStrikerForTurn(nextTurn, BOARD_SIZE / 2);
  }, [drawBoard, placeStrikerForTurn, playSound, tr]);

  const stepPhysics = useCallback(() => {
    const pieces = piecesRef.current;
    const subSteps = 4;
    let hitSoundPlayed = false;
    let wallSoundPlayed = false;

    for (let s = 0; s < subSteps; s += 1) {
      for (const p of pieces) {
        if (p.pocketed) continue;
        p.x += p.vx / subSteps;
        p.y += p.vy / subSteps;

        // Cushion bounces
        if (p.x - p.r < PLAY_MIN) {
          p.x = PLAY_MIN + p.r;
          p.vx = Math.abs(p.vx) * 0.78;
          if (!wallSoundPlayed && Math.abs(p.vx) > 2.2) {
            wallSoundPlayed = true;
            playSound('wall', Math.abs(p.vx));
          }
        } else if (p.x + p.r > PLAY_MAX) {
          p.x = PLAY_MAX - p.r;
          p.vx = -Math.abs(p.vx) * 0.78;
          if (!wallSoundPlayed && Math.abs(p.vx) > 2.2) {
            wallSoundPlayed = true;
            playSound('wall', Math.abs(p.vx));
          }
        }

        if (p.y - p.r < PLAY_MIN) {
          p.y = PLAY_MIN + p.r;
          p.vy = Math.abs(p.vy) * 0.78;
          if (!wallSoundPlayed && Math.abs(p.vy) > 2.2) {
            wallSoundPlayed = true;
            playSound('wall', Math.abs(p.vy));
          }
        } else if (p.y + p.r > PLAY_MAX) {
          p.y = PLAY_MAX - p.r;
          p.vy = -Math.abs(p.vy) * 0.78;
          if (!wallSoundPlayed && Math.abs(p.vy) > 2.2) {
            wallSoundPlayed = true;
            playSound('wall', Math.abs(p.vy));
          }
        }
      }

      // Circle-circle elastic collisions
      for (let i = 0; i < pieces.length; i += 1) {
        const a = pieces[i];
        if (a.pocketed) continue;
        for (let j = i + 1; j < pieces.length; j += 1) {
          const b = pieces[j];
          if (b.pocketed) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r;
          if (dist === 0 || dist >= minDist) continue;

          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          const totalMass = a.mass + b.mass;

          // Positional separation
          a.x -= nx * overlap * (b.mass / totalMass);
          a.y -= ny * overlap * (b.mass / totalMass);
          b.x += nx * overlap * (a.mass / totalMass);
          b.y += ny * overlap * (a.mass / totalMass);

          // Relative velocity impulse
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) continue;

          const restitution = 0.86;
          const jImp = (-(1 + restitution) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
          a.vx -= (jImp / a.mass) * nx;
          a.vy -= (jImp / a.mass) * ny;
          b.vx += (jImp / b.mass) * nx;
          b.vy += (jImp / b.mass) * ny;

          if (!hitSoundPlayed && Math.abs(velAlongNormal) > 1.2) {
            hitSoundPlayed = true;
            playSound('hit', Math.abs(velAlongNormal));
          }
        }
      }

      // Pocket checks
      for (const p of pieces) {
        if (p.pocketed) continue;
        for (const pocket of POCKETS) {
          const d = Math.hypot(p.x - pocket.x, p.y - pocket.y);
          if (d < POCKET_R + 1.5) {
            p.pocketed = true;
            p.vx = 0;
            p.vy = 0;
            shotPocketedRef.current.push(p.kind);
            if (p.kind !== 'striker') playSound('pocket');
            break;
          }
        }
      }
    }

    // Apply friction & check motion stop
    let anyMoving = false;
    for (const p of pieces) {
      if (p.pocketed) continue;
      p.vx *= 0.982;
      p.vy *= 0.982;
      const spd = Math.hypot(p.vx, p.vy);
      if (spd < 0.08) {
        p.vx = 0;
        p.vy = 0;
      } else {
        anyMoving = true;
      }
    }

    drawBoard();

    if (anyMoving) {
      rafRef.current = window.requestAnimationFrame(stepPhysics);
    } else {
      movingRef.current = false;
      setIsMoving(false);
      rafRef.current = null;
      finishTurn();
    }
  }, [drawBoard, finishTurn, playSound]);

  const fireStriker = useCallback(
    (vx: number, vy: number) => {
      const striker = piecesRef.current.find((p) => p.kind === 'striker');
      if (!striker || striker.pocketed || movingRef.current || gameOverRef.current) return;
      const mag = Math.hypot(vx, vy);
      if (mag < 1.2) return;
      const scale = mag > MAX_SPEED ? MAX_SPEED / mag : 1;
      striker.vx = vx * scale;
      striker.vy = vy * scale;
      shotPocketedRef.current = [];
      movingRef.current = true;
      setIsMoving(true);
      playSound('hit', mag);
      rafRef.current = window.requestAnimationFrame(stepPhysics);
    },
    [playSound, stepPhysics]
  );

  // Bot aim & shoot AI
  useEffect(() => {
    if (mode !== 'bot' || currentPlayer !== 1 || isMoving || gameOver) return;

    botTimerRef.current = window.setTimeout(() => {
      const striker = piecesRef.current.find((p) => p.kind === 'striker');
      const targets = piecesRef.current.filter((p) => p.kind !== 'striker' && !p.pocketed);
      if (!striker || targets.length === 0) return;

      // Sort target candidates by value & ease of shot toward lower pockets
      const botPockets = POCKETS.slice(2); // prefer bottom pockets from top baseline
      const candidates: Array<{ x: number; vx: number; vy: number; score: number }> = [];

      for (const coin of targets) {
        for (const pocket of botPockets) {
          const toPocketX = pocket.x - coin.x;
          const toPocketY = pocket.y - coin.y;
          const toPocketDist = Math.hypot(toPocketX, toPocketY);
          if (toPocketDist < 1) continue;
          const pnx = toPocketX / toPocketDist;
          const pny = toPocketY / toPocketDist;

          // Ghost ball impact point
          const ghostX = coin.x - pnx * (coin.r + striker.r);
          const ghostY = coin.y - pny * (coin.r + striker.r);
          if (ghostY <= BASE_Y_P2 + 8) continue;

          // Ideal striker x clamped to baseline
          const candidateXs = [
            Math.max(BASE_X_MIN, Math.min(BASE_X_MAX, ghostX - (pnx / pny) * (ghostY - BASE_Y_P2))),
            BOARD_SIZE / 2,
          ];

          for (const rawX of candidateXs) {
            const safeX = findSafeStrikerX(piecesRef.current, rawX, BASE_Y_P2);
            const sx = ghostX - safeX;
            const sy = ghostY - BASE_Y_P2;
            const sDist = Math.hypot(sx, sy);
            if (sDist < 12) continue;
            const snx = sx / sDist;
            const sny = sy / sDist;
            const align = snx * pnx + sny * pny;
            if (align < 0.35) continue;

            const valueScore = piecePoints(coin.kind);
            const totalScore = valueScore * align * 1.4 - toPocketDist * 0.04;
            const power = Math.min(MAX_SPEED, Math.max(11, (sDist + toPocketDist) * 0.044));
            candidates.push({ x: safeX, vx: snx * power, vy: sny * power, score: totalScore });
          }
        }
      }

      candidates.sort((a, b) => b.score - a.score);
      let chosen = candidates[0];

      if (!chosen) {
        const coin = targets[0];
        const safeX = findSafeStrikerX(piecesRef.current, coin.x, BASE_Y_P2);
        const dx = coin.x - safeX;
        const dy = coin.y - BASE_Y_P2;
        const d = Math.hypot(dx, dy) || 1;
        chosen = { x: safeX, vx: (dx / d) * 16, vy: (dy / d) * 16, score: 0 };
      }

      const jitter =
        difficulty === 'easy' ? 0.16 : difficulty === 'medium' ? 0.07 : 0.018;
      const baseAngle = Math.atan2(chosen.vy, chosen.vx);
      const finalAngle = baseAngle + (Math.random() * 2 - 1) * jitter;
      const speed = Math.hypot(chosen.vx, chosen.vy) * (1 + (Math.random() * 2 - 1) * jitter * 0.6);

      placeStrikerForTurn(1, chosen.x);
      window.setTimeout(() => {
        fireStriker(Math.cos(finalAngle) * speed, Math.sin(finalAngle) * speed);
      }, 360);
    }, 650);

    return () => {
      if (botTimerRef.current) window.clearTimeout(botTimerRef.current);
    };
  }, [mode, currentPlayer, isMoving, gameOver, difficulty, placeStrikerForTurn, fireStriker]);

  // Initial draw & cleanup
  useEffect(() => {
    setStatusMsg(tr('اسحب الضارب للخلف للتصويب والرمي', 'Pull back the striker to aim & shoot'));
    drawBoard();
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      if (botTimerRef.current) window.clearTimeout(botTimerRef.current);
    };
  }, [drawBoard, tr]);

  const getBoardCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * BOARD_SIZE,
      y: ((clientY - rect.top) / rect.height) * BOARD_SIZE,
    };
  };

  const canHumanShoot =
    !isMoving && !gameOver && (mode === 'local' || currentPlayer === 0);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canHumanShoot) return;
    const pt = getBoardCoords(e.clientX, e.clientY);
    const striker = piecesRef.current.find((p) => p.kind === 'striker');
    if (!pt || !striker || striker.pocketed) return;

    if (Math.hypot(pt.x - striker.x, pt.y - striker.y) <= STRIKER_R + 58) {
      e.currentTarget.setPointerCapture(e.pointerId);
      draggingRef.current = true;
      dragPosRef.current = pt;
      drawBoard();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    const pt = getBoardCoords(e.clientX, e.clientY);
    if (!pt) return;
    dragPosRef.current = pt;
    drawBoard();
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const dragPt = dragPosRef.current;
    dragPosRef.current = null;

    const striker = piecesRef.current.find((p) => p.kind === 'striker');
    if (!dragPt || !striker) {
      drawBoard();
      return;
    }

    const dx = striker.x - dragPt.x;
    const dy = striker.y - dragPt.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 10) {
      const clamped = Math.min(dist, MAX_PULL);
      const speed = (clamped / MAX_PULL) * MAX_SPEED;
      fireStriker((dx / dist) * speed, (dy / dist) * speed);
    } else {
      drawBoard();
    }
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canHumanShoot) return;
    const val = Number(e.target.value);
    setStrikerSliderX(val);
    placeStrikerForTurn(currentPlayer, val);
  };

  const resetGame = useCallback(
    (nextMode: CarromMode = mode) => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (botTimerRef.current) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
      draggingRef.current = false;
      dragPosRef.current = null;
      movingRef.current = false;
      gameOverRef.current = false;
      shotPocketedRef.current = [];
      turnRef.current = 0;
      scoresRef.current = [0, 0];
      piecesRef.current = createInitialPieces();

      setScores([0, 0]);
      setCurrentPlayer(0);
      setStrikerSliderX(BOARD_SIZE / 2);
      setIsMoving(false);
      setGameOver(false);
      setSharedWin(false);
      setPocketedCounts({ white: 0, black: 0, red: 0 });
      setStatusMsg(
        nextMode === 'bot'
          ? tr('اسحب الضارب للخلف للتصويب والرمي', 'Pull back the striker to aim & shoot')
          : tr('دور اللاعب 1 (الأسفل)', 'Player 1 turn (bottom)')
      );
      drawBoard();
    },
    [drawBoard, mode, tr]
  );

  const handleResetStats = () => {
    const empty: CarromStats = { wins: 0, losses: 0, bestScore: 0 };
    setStats(empty);
    saveStats(empty);
    onNotify?.(tr('تم تصفير سجل نتائج الكيرم', 'Carrom scoreboard reset'));
  };

  const handleShare = () => {
    if (!onShareVictory || !gameOver || sharedWin) return;
    setSharedWin(true);
    const [p1, p2] = scores;
    onShareVictory(
      language === 'en'
        ? `Finished a Carrom match on inwhatgrap! Score: ${p1} - ${p2}.`
        : `أنهيت مباراة كيرم حماسية على inwhatgrap! النتيجة: ${p1} - ${p2}.`
    );
  };

  return (
    <div
      className={
        isFullscreen
          ? 'dark fixed inset-0 z-50 bg-slate-950 text-white overflow-y-auto p-2.5 sm:p-4 flex flex-col gap-3'
          : 'space-y-5'
      }
    >
      {/* Mode & Setup Bar */}
      <div
        className={`rounded-3xl border p-3.5 sm:p-4 space-y-3 ${
          isFullscreen
            ? 'bg-zinc-900/95 border-zinc-800 shrink-0'
            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('bot');
                  resetGame('bot');
                }}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  mode === 'bot'
                    ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Bot className="w-4 h-4" />
                <span>{tr('ضد البوت', 'vs Bot')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('local');
                  resetGame('local');
                }}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  mode === 'local'
                    ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{tr('لاعبان (نفس الجهاز)', '2 Players (Local)')}</span>
              </button>
            </div>

            {mode === 'bot' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
                {(['easy', 'medium', 'hard'] as GameDifficulty[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => {
                      setDifficulty(diff);
                      resetGame('bot');
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition ${
                      difficulty === diff
                        ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-zinc-400'
                    }`}
                  >
                    {diff === 'easy'
                      ? tr('سهل', 'Easy')
                      : diff === 'hard'
                        ? tr('صعب', 'Hard')
                        : tr('متوسط', 'Medium')}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 text-xs font-semibold flex items-center gap-1.5"
              aria-label={muted ? tr('تشغيل الصوت', 'Unmute') : tr('كتم الصوت', 'Mute')}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => resetGame(mode)}
              className="min-h-[36px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('جولة جديدة', 'New Round')}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                isFullscreen
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
              aria-label={isFullscreen ? tr('إنهاء ملء الشاشة', 'Exit fullscreen') : tr('ملء الشاشة', 'Fullscreen')}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span>{isFullscreen ? tr('خروج', 'Exit') : tr('ملء الشاشة', 'Fullscreen')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Board & Scoreboard Layout */}
      <div
        className={
          isFullscreen
            ? 'flex-1 flex flex-col lg:flex-row items-center justify-center gap-4 min-h-0'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
        }
      >
        <div
          className={
            isFullscreen
              ? 'w-full max-w-[min(94vw,680px)] bg-zinc-900 border border-zinc-800 rounded-3xl p-3 sm:p-4 flex flex-col items-center gap-3'
              : 'lg:col-span-8 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 flex flex-col items-center gap-4'
          }
        >
          {/* Active Turn Header */}
          <div className={`w-full flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${isFullscreen ? 'max-w-[min(90vw,68vh,640px)]' : 'max-w-[520px]'}`}>
            <span className={`flex items-center gap-1.5 ${isFullscreen ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
              {gameOver ? (
                <Trophy className="w-4 h-4 text-amber-500" />
              ) : (
                <Crown className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{statusMsg}</span>
            </span>
            <span className="text-slate-500 dark:text-zinc-400 tabular-nums">
              {currentPlayer === 0
                ? mode === 'bot'
                  ? tr('الضارب: أنت', 'Striker: You')
                  : tr('الضارب: لاعب 1', 'Striker: P1')
                : mode === 'bot'
                  ? tr('الضارب: البوت', 'Striker: Bot')
                  : tr('الضارب: لاعب 2', 'Striker: P2')}
            </span>
          </div>

          {/* Interactive Carrom Canvas */}
          <div className={`w-full aspect-square ${isFullscreen ? 'max-w-[min(90vw,68vh,640px)]' : 'max-w-[520px]'}`}>
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-full rounded-[22px] touch-none select-none shadow-md cursor-crosshair"
            />
          </div>

          {/* Striker Position Slider */}
          <div className={`w-full space-y-1.5 ${isFullscreen ? 'max-w-[min(90vw,68vh,640px)]' : 'max-w-[520px]'}`}>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
              <span>{tr('تحريك الضارب يميناً ويساراً:', 'Slide striker left/right:')}</span>
              <span>{tr('اسحب الضارب للخلف للرمي', 'Pull back to shoot')}</span>
            </div>
            <input
              type="range"
              dir="ltr"
              min={BASE_X_MIN}
              max={BASE_X_MAX}
              value={strikerSliderX}
              disabled={!canHumanShoot}
              onChange={handleSliderChange}
              className="w-full accent-emerald-600 cursor-pointer disabled:opacity-45"
              aria-label={tr('موضع الضارب', 'Striker position')}
            />
          </div>

          {gameOver && (
            <div className={`w-full flex flex-wrap items-center gap-2.5 pt-1 ${isFullscreen ? 'max-w-[min(90vw,68vh,640px)]' : 'max-w-[520px]'}`}>
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="flex-1 min-h-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{tr('العب مجدداً', 'Play Again')}</span>
              </button>
              {onShareVictory && (scores[0] > scores[1] || mode === 'local') && !sharedWin && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="min-h-[44px] px-4 rounded-2xl border border-slate-200 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5"
                >
                  <Share2 className="w-4 h-4 text-emerald-600" />
                  <span>{tr('مشاركة النتيجة', 'Share Score')}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Scoreboard & Coin Legend */}
        <aside className={isFullscreen ? 'w-full max-w-[320px] space-y-3' : 'lg:col-span-4 space-y-4'}>
          <div
            className={`rounded-3xl border p-4 sm:p-5 space-y-3.5 ${
              isFullscreen
                ? 'bg-zinc-900 border-zinc-800'
                : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
            }`}
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              <span>{tr('نقاط المباراة الحالية', 'Current Match Score')}</span>
            </h2>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div
                className={`p-4 rounded-2xl border transition ${
                  !gameOver && currentPlayer === 0
                    ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-500'
                    : 'bg-slate-50 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700'
                }`}
              >
                <p className="text-xs font-bold text-slate-600 dark:text-zinc-300">
                  {mode === 'bot' ? tr('أنت', 'You') : tr('اللاعب 1', 'Player 1')}
                </p>
                <p className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {scores[0]}
                </p>
              </div>
              <div
                className={`p-4 rounded-2xl border transition ${
                  !gameOver && currentPlayer === 1
                    ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-500'
                    : 'bg-slate-50 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700'
                }`}
              >
                <p className="text-xs font-bold text-slate-600 dark:text-zinc-300">
                  {mode === 'bot' ? tr('البوت', 'Bot') : tr('اللاعب 2', 'Player 2')}
                </p>
                <p className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {scores[1]}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-2 text-xs">
              <p className="font-bold text-slate-800 dark:text-zinc-200">
                {tr('قيم الأقراص:', 'Coin Values:')}
              </p>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-full bg-red-600 ring-1 ring-red-900 inline-block" />
                  <span>{tr('الحمراء (الملكة)', 'Red Queen')}</span>
                </span>
                <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  50 {tr('نقطة', 'pts')} ({pocketedCounts.red}/1)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-full bg-amber-50 ring-1 ring-stone-400 inline-block" />
                  <span>{tr('الأبيض', 'White')}</span>
                </span>
                <span className="font-bold tabular-nums text-slate-700 dark:text-zinc-300">
                  20 {tr('نقطة', 'pts')} ({pocketedCounts.white}/9)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-full bg-zinc-800 ring-1 ring-black inline-block" />
                  <span>{tr('الأسود', 'Black')}</span>
                </span>
                <span className="font-bold tabular-nums text-slate-700 dark:text-zinc-300">
                  10 {tr('نقطة', 'pts')} ({pocketedCounts.black}/9)
                </span>
              </div>
            </div>
          </div>

          {!isFullscreen && (
            <>
              <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    {tr('سجل الفوز ضد البوت', 'vs Bot Record')}
                  </h3>
                  <button
                    type="button"
                    onClick={handleResetStats}
                    className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{tr('تصفير', 'Reset')}</span>
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs tabular-nums text-slate-600 dark:text-zinc-300">
                  <span>
                    {tr('فوز:', 'Wins:')}{' '}
                    <strong className="text-emerald-600 dark:text-emerald-400">{stats.wins}</strong>
                  </span>
                  <span>
                    {tr('خسارة:', 'Losses:')}{' '}
                    <strong className="text-rose-600 dark:text-rose-400">{stats.losses}</strong>
                  </span>
                  <span>
                    {tr('أعلى نتيجة:', 'Best:')}{' '}
                    <strong className="text-amber-600 dark:text-amber-400">{stats.bestScore}</strong>
                  </span>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  {tr('طريقة اللعب', 'How to Play')}
                </h3>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-zinc-400 leading-relaxed list-disc list-inside">
                  <li>
                    {tr(
                      'استخدم الشريط أسفل اللوحة لتحريك الضارب ثم اسحب الضارب للخلف للتصويب والإطلاق.',
                      'Use the slider to position the striker, then pull it back and release to shoot.'
                    )}
                  </li>
                  <li>
                    {tr(
                      'عند إسقاط أي قرص في الجيب تحصل على نقاطه وتلعب ضربة إضافية.',
                      'Pocketing any coin earns its points and grants an extra turn.'
                    )}
                  </li>
                  <li>
                    {tr(
                      'سقوط الضارب في الجيب يخصم 10 نقاط وينقل الدور للخصم.',
                      'Pocketing the striker incurs a -10 pt foul and passes the turn.'
                    )}
                  </li>
                </ul>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
