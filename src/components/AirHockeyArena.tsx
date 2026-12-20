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

type HockeyMode = 'bot' | 'local';

interface AirHockeyArenaProps {
  onShareVictory?: (text: string) => void;
  onNotify?: (msg: string) => void;
}

interface AirHockeyStats {
  wins: number;
  losses: number;
  goals: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  color: string;
}

interface TrailPoint {
  x: number;
  y: number;
  alpha: number;
}

interface MalletState {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  r: number;
}

interface PuckState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

const TABLE_W = 480;
const TABLE_H = 740;
const WALL = 20;
const PLAY_LEFT = WALL;
const PLAY_RIGHT = TABLE_W - WALL;
const PLAY_TOP = WALL;
const PLAY_BOTTOM = TABLE_H - WALL;
const CENTER_X = TABLE_W / 2;
const CENTER_Y = TABLE_H / 2;
const GOAL_W = 166;
const GOAL_LEFT = CENTER_X - GOAL_W / 2;
const GOAL_RIGHT = CENTER_X + GOAL_W / 2;
const POST_R = 7;
const PUCK_R = 17;
const MALLET_R = 29;
const MAX_PUCK_SPEED = 20;
const SUBSTEPS = 6;
const STATS_KEY = 'inwhatgrap_airhockey_stats_v1';

const P1_COLOR = '#0284c7'; // bottom (sky blue)
const P1_LIGHT = '#38bdf8';
const P2_COLOR = '#e11d48'; // top (rose red)
const P2_LIGHT = '#fb7185';

function loadStats(): AirHockeyStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { wins: 0, losses: 0, goals: 0 };
    const parsed = JSON.parse(raw) as Partial<AirHockeyStats>;
    return {
      wins: typeof parsed.wins === 'number' && parsed.wins >= 0 ? parsed.wins : 0,
      losses: typeof parsed.losses === 'number' && parsed.losses >= 0 ? parsed.losses : 0,
      goals: typeof parsed.goals === 'number' && parsed.goals >= 0 ? parsed.goals : 0,
    };
  } catch {
    return { wins: 0, losses: 0, goals: 0 };
  }
}

function saveStats(stats: AirHockeyStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const AirHockeyArena: React.FC<AirHockeyArenaProps> = ({
  onShareVictory,
  onNotify,
}) => {
  const { tr, language } = useLanguage();
  const [mode, setMode] = useState<HockeyMode>('bot');
  const [difficulty, setDifficulty] = useState<GameDifficulty>('medium');
  const [targetScore, setTargetScore] = useState<number>(7);
  const [scores, setScores] = useState<[number, number]>([0, 0]); // [bottom P1, top P2/Bot]
  const [gameOver, setGameOver] = useState(false);
  const [winner, setWinner] = useState<0 | 1 | null>(null);
  const [goalBanner, setGoalBanner] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sharedWin, setSharedWin] = useState(false);
  const [stats, setStats] = useState<AirHockeyStats>(() => loadStats());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const modeRef = useRef<HockeyMode>(mode);
  const diffRef = useRef<GameDifficulty>(difficulty);
  const targetRef = useRef<number>(targetScore);
  const mutedRef = useRef<boolean>(muted);
  const scoresRef = useRef<[number, number]>([0, 0]);
  const gameOverRef = useRef(false);
  const goalPauseUntilRef = useRef(0);
  const lastServeRef = useRef<0 | 1 | null>(null);
  const stuckTimerRef = useRef(0);
  const shakeRef = useRef(0);

  const p1Ref = useRef<MalletState>({
    x: CENTER_X,
    y: TABLE_H - 110,
    prevX: CENTER_X,
    prevY: TABLE_H - 110,
    vx: 0,
    vy: 0,
    r: MALLET_R,
  });
  const p2Ref = useRef<MalletState>({
    x: CENTER_X,
    y: 110,
    prevX: CENTER_X,
    prevY: 110,
    vx: 0,
    vy: 0,
    r: MALLET_R,
  });
  const puckRef = useRef<PuckState>({
    x: CENTER_X,
    y: CENTER_Y,
    vx: 0,
    vy: 0,
    r: PUCK_R,
  });
  const particlesRef = useRef<Particle[]>([]);
  const trailRef = useRef<TrailPoint[]>([]);
  const activePointersRef = useRef<Map<number, 0 | 1>>(new Map());
  const botTargetRef = useRef<{ x: number; y: number }>({ x: CENTER_X, y: 95 });
  const botNoiseTimerRef = useRef(0);
  const botNoiseXRef = useRef(0);
  const lastHitSoundRef = useRef(0);
  const bannerTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    diffRef.current = difficulty;
  }, [difficulty]);
  useEffect(() => {
    targetRef.current = targetScore;
  }, [targetScore]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // Escape key & scroll lock for fullscreen play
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

  const playSound = useCallback((kind: 'hit' | 'wall' | 'goal' | 'win' | 'lose', intensity = 1) => {
    if (mutedRef.current) return;
    const nowMs = performance.now();
    if ((kind === 'hit' || kind === 'wall') && nowMs - lastHitSoundRef.current < 32) return;
    if (kind === 'hit' || kind === 'wall') lastHitSoundRef.current = nowMs;

    try {
      if (!audioCtxRef.current) {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return;
        audioCtxRef.current = new AudioCtor();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const gainVal = clamp(0.14 * intensity, 0.04, 0.24);

      if (kind === 'hit') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240 + intensity * 140, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.075);
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.085);
      } else if (kind === 'wall') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(175 + intensity * 70, now);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.06);
        gain.gain.setValueAtTime(gainVal * 0.72, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.07);
      } else if (kind === 'goal') {
        const freqs = [392, 523.25, 659.25];
        freqs.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, now + i * 0.07);
          gain.gain.setValueAtTime(0.16, now + i * 0.07);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.28);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * 0.07);
          osc.stop(now + i * 0.07 + 0.3);
        });
      } else if (kind === 'win') {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, now + i * 0.09);
          gain.gain.setValueAtTime(0.16, now + i * 0.09);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * 0.09);
          osc.stop(now + i * 0.09 + 0.38);
        });
      } else if (kind === 'lose') {
        const notes = [330, 293.66, 220];
        notes.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f, now + i * 0.12);
          gain.gain.setValueAtTime(0.08, now + i * 0.12);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.28);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * 0.12);
          osc.stop(now + i * 0.12 + 0.3);
        });
      }
    } catch {
      // ignore audio errors
    }
  }, []);

  const spawnBurst = useCallback((x: number, y: number, color: string, count = 12, power = 4.5) => {
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = (0.45 + Math.random() * 0.75) * power;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 1,
        maxLife: 0.32 + Math.random() * 0.28,
        r: 2.5 + Math.random() * 3.5,
        color,
      });
    }
  }, []);

  const resetPositions = useCallback((serveTo: 0 | 1 | 'center') => {
    p1Ref.current = {
      x: CENTER_X,
      y: PLAY_BOTTOM - 90,
      prevX: CENTER_X,
      prevY: PLAY_BOTTOM - 90,
      vx: 0,
      vy: 0,
      r: MALLET_R,
    };
    p2Ref.current = {
      x: CENTER_X,
      y: PLAY_TOP + 90,
      prevX: CENTER_X,
      prevY: PLAY_TOP + 90,
      vx: 0,
      vy: 0,
      r: MALLET_R,
    };
    const puckY =
      serveTo === 0 ? CENTER_Y + 95 : serveTo === 1 ? CENTER_Y - 95 : CENTER_Y;
    puckRef.current = {
      x: CENTER_X,
      y: puckY,
      vx: 0,
      vy: 0,
      r: PUCK_R,
    };
    trailRef.current = [];
    stuckTimerRef.current = 0;
  }, []);

  const startNewMatch = useCallback(
    (nextMode?: HockeyMode, nextDiff?: GameDifficulty, nextTarget?: number) => {
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
      if (nextMode) setMode(nextMode);
      if (nextDiff) setDifficulty(nextDiff);
      if (nextTarget) setTargetScore(nextTarget);
      scoresRef.current = [0, 0];
      setScores([0, 0]);
      gameOverRef.current = false;
      setGameOver(false);
      setWinner(null);
      setGoalBanner(null);
      setSharedWin(false);
      goalPauseUntilRef.current = 0;
      lastServeRef.current = null;
      particlesRef.current = [];
      activePointersRef.current.clear();
      resetPositions('center');
    },
    [resetPositions]
  );

  const registerGoal = useCallback(
    (scorer: 0 | 1) => {
      const nextScores: [number, number] = [scoresRef.current[0], scoresRef.current[1]];
      nextScores[scorer] += 1;
      scoresRef.current = nextScores;
      setScores([nextScores[0], nextScores[1]]);
      shakeRef.current = 9;

      const burstY = scorer === 0 ? PLAY_TOP + 12 : PLAY_BOTTOM - 12;
      spawnBurst(
        clamp(puckRef.current.x, GOAL_LEFT + 12, GOAL_RIGHT - 12),
        burstY,
        scorer === 0 ? P1_LIGHT : P2_LIGHT,
        24,
        7.5
      );

      // Persist player's goal count
      if (scorer === 0) {
        setStats((prev) => {
          const updated: AirHockeyStats = { ...prev, goals: prev.goals + 1 };
          saveStats(updated);
          return updated;
        });
      }

      const conceding: 0 | 1 = scorer === 0 ? 1 : 0;
      const reachedTarget = nextScores[scorer] >= targetRef.current;

      if (reachedTarget) {
        gameOverRef.current = true;
        setGameOver(true);
        setWinner(scorer);
        playSound(scorer === 0 || modeRef.current === 'local' ? 'win' : 'lose');
        if (modeRef.current === 'bot') {
          setStats((prev) => {
            const updated: AirHockeyStats = {
              ...prev,
              wins: scorer === 0 ? prev.wins + 1 : prev.wins,
              losses: scorer === 1 ? prev.losses + 1 : prev.losses,
            };
            saveStats(updated);
            return updated;
          });
        }
        setGoalBanner(null);
        return;
      }

      playSound('goal');
      const label =
        scorer === 0
          ? modeRef.current === 'bot'
            ? language === 'en'
              ? 'GOAL! Point for You'
              : 'هدف! نقطة لك'
            : language === 'en'
              ? 'GOAL! Player 1'
              : 'هدف! اللاعب 1'
          : modeRef.current === 'bot'
            ? language === 'en'
              ? 'GOAL! Bot Scores'
              : 'هدف للبوت!'
            : language === 'en'
              ? 'GOAL! Player 2'
              : 'هدف! اللاعب 2';
      setGoalBanner(label);
      lastServeRef.current = conceding;
      goalPauseUntilRef.current = performance.now() + 950;
      resetPositions(conceding);

      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => {
        setGoalBanner(null);
      }, 950);
    },
    [language, playSound, resetPositions, spawnBurst]
  );

  const clampMallet = (x: number, y: number, player: 0 | 1): { x: number; y: number } => {
    const minX = PLAY_LEFT + MALLET_R;
    const maxX = PLAY_RIGHT - MALLET_R;
    const minY = player === 0 ? CENTER_Y + MALLET_R + 2 : PLAY_TOP + MALLET_R;
    const maxY = player === 0 ? PLAY_BOTTOM - MALLET_R : CENTER_Y - MALLET_R - 2;
    return { x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) };
  };

  const getTableCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * TABLE_W,
      y: ((clientY - rect.top) / rect.height) * TABLE_H,
    };
  };

  const moveMalletTo = (player: 0 | 1, rawX: number, rawY: number) => {
    const clamped = clampMallet(rawX, rawY, player);
    const m = player === 0 ? p1Ref.current : p2Ref.current;
    m.x = clamped.x;
    m.y = clamped.y;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameOverRef.current) return;
    const pt = getTableCoords(e.clientX, e.clientY);
    if (!pt) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (modeRef.current === 'bot') {
      activePointersRef.current.set(e.pointerId, 0);
      moveMalletTo(0, pt.x, pt.y);
    } else {
      const side: 0 | 1 = pt.y >= CENTER_Y ? 0 : 1;
      activePointersRef.current.set(e.pointerId, side);
      moveMalletTo(side, pt.x, pt.y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameOverRef.current) return;
    const pt = getTableCoords(e.clientX, e.clientY);
    if (!pt) return;

    const assigned = activePointersRef.current.get(e.pointerId);
    if (assigned !== undefined) {
      moveMalletTo(assigned, pt.x, pt.y);
      return;
    }

    // Effortless desktop mouse play in vs-Bot mode without requiring holding click
    if (modeRef.current === 'bot' && e.pointerType === 'mouse') {
      moveMalletTo(0, pt.x, pt.y);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
  };

  // Main physics + canvas rendering loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = TABLE_W * dpr;
    canvas.height = TABLE_H * dpr;

    let lastTime = performance.now();

    const collideCircle = (puck: PuckState, cx: number, cy: number, cr: number, isWallPost: boolean) => {
      const dx = puck.x - cx;
      const dy = puck.y - cy;
      const dist = Math.hypot(dx, dy);
      const minDist = puck.r + cr;
      if (dist > 0 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        puck.x += nx * overlap;
        puck.y += ny * overlap;

        const vn = puck.vx * nx + puck.vy * ny;
        if (vn < 0) {
          const e = isWallPost ? 0.88 : 0.86;
          puck.vx -= (1 + e) * vn * nx;
          puck.vy -= (1 + e) * vn * ny;
          if (isWallPost && Math.abs(vn) > 1.2) {
            playSound('wall', Math.min(1, Math.abs(vn) / 10));
            spawnBurst(cx + nx * cr, cy + ny * cr, '#ffffff', 5, 2.2);
          }
        }
      }
    };

    const collideMallet = (puck: PuckState, m: MalletState, color: string) => {
      const dx = puck.x - m.x;
      const dy = puck.y - m.y;
      const dist = Math.hypot(dx, dy);
      const minDist = puck.r + m.r;
      if (dist === 0 || dist >= minDist) return;

      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist + 0.3;
      puck.x += nx * overlap;
      puck.y += ny * overlap;

      const rvx = puck.vx - m.vx;
      const rvy = puck.vy - m.vy;
      const relNormal = rvx * nx + rvy * ny;

      if (relNormal < 0) {
        const restitution = 0.86;
        const impulse = -(1 + restitution) * relNormal;
        puck.vx += impulse * nx + m.vx * 0.42;
        puck.vy += impulse * ny + m.vy * 0.42;

        // Clamp top speed for crisp playable control
        const spd = Math.hypot(puck.vx, puck.vy);
        if (spd > MAX_PUCK_SPEED) {
          puck.vx = (puck.vx / spd) * MAX_PUCK_SPEED;
          puck.vy = (puck.vy / spd) * MAX_PUCK_SPEED;
        } else if (spd < 2.2 && Math.hypot(m.vx, m.vy) > 0.6) {
          puck.vx += nx * 2.2;
          puck.vy += ny * 2.2;
        }

        const power = clamp(Math.abs(relNormal) / 10, 0.2, 1.3);
        playSound('hit', power);
        if (power > 0.55) {
          spawnBurst(m.x + nx * m.r, m.y + ny * m.r, color, 6, 3.2 * power);
          if (power > 0.9) shakeRef.current = Math.max(shakeRef.current, 3.2);
        }
      } else {
        // Gentle separation push so puck never pins dead against mallet
        puck.vx += nx * 0.55;
        puck.vy += ny * 0.55;
      }
    };

    const drawMallet = (m: MalletState, baseColor: string, lightColor: string) => {
      ctx.save();
      // Ground shadow
      ctx.beginPath();
      ctx.arc(m.x, m.y + 4, m.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.fill();

      // Outer body
      const grad = ctx.createRadialGradient(m.x - 8, m.y - 8, 4, m.x, m.y, m.r);
      grad.addColorStop(0, lightColor);
      grad.addColorStop(0.7, baseColor);
      grad.addColorStop(1, '#0f172a');
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.stroke();

      // Recessed inner ring
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.stroke();

      // Raised center knob
      const knobGrad = ctx.createRadialGradient(m.x - 4, m.y - 4, 1, m.x, m.y, m.r * 0.36);
      knobGrad.addColorStop(0, '#ffffff');
      knobGrad.addColorStop(0.45, lightColor);
      knobGrad.addColorStop(1, baseColor);
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = knobGrad;
      ctx.fill();
      ctx.restore();
    };

    const drawTable = () => {
      // Dark metallic outer housing
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, TABLE_W, TABLE_H);

      // Subtle team LED accent rails along left & right edges
      const railGrad = ctx.createLinearGradient(0, 0, 0, TABLE_H);
      railGrad.addColorStop(0, '#f43f5e');
      railGrad.addColorStop(0.48, '#334155');
      railGrad.addColorStop(0.52, '#334155');
      railGrad.addColorStop(1, '#0ea5e9');
      ctx.fillStyle = railGrad;
      ctx.fillRect(4, 4, TABLE_W - 8, TABLE_H - 8);

      // Inner dark bezel
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(10, 10, TABLE_W - 20, TABLE_H - 20);

      // Ice-white brushed playing surface
      const iceGrad = ctx.createLinearGradient(0, PLAY_TOP, 0, PLAY_BOTTOM);
      iceGrad.addColorStop(0, '#fff1f2');
      iceGrad.addColorStop(0.16, '#f8fafc');
      iceGrad.addColorStop(0.5, '#f0f9ff');
      iceGrad.addColorStop(0.84, '#f8fafc');
      iceGrad.addColorStop(1, '#e0f2fe');
      ctx.fillStyle = iceGrad;
      ctx.fillRect(PLAY_LEFT, PLAY_TOP, PLAY_RIGHT - PLAY_LEFT, PLAY_BOTTOM - PLAY_TOP);

      // Air-table pinhole grid
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      for (let gx = PLAY_LEFT + 22; gx < PLAY_RIGHT - 10; gx += 26) {
        for (let gy = PLAY_TOP + 22; gy < PLAY_BOTTOM - 10; gy += 26) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Rink boundary markings
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(PLAY_LEFT, PLAY_TOP + 135);
      ctx.lineTo(PLAY_RIGHT, PLAY_TOP + 135);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(2, 132, 199, 0.25)';
      ctx.beginPath();
      ctx.moveTo(PLAY_LEFT, PLAY_BOTTOM - 135);
      ctx.lineTo(PLAY_RIGHT, PLAY_BOTTOM - 135);
      ctx.stroke();

      // Center line
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(PLAY_LEFT, CENTER_Y);
      ctx.lineTo(PLAY_RIGHT, CENTER_Y);
      ctx.stroke();

      // Center face-off circle
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, 64, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();

      // Goal creases (semicircles)
      ctx.beginPath();
      ctx.arc(CENTER_X, PLAY_TOP, GOAL_W / 2 + 12, 0, Math.PI);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.6)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(CENTER_X, PLAY_BOTTOM, GOAL_W / 2 + 12, Math.PI, Math.PI * 2);
      ctx.fillStyle = 'rgba(14, 165, 233, 0.08)';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.6)';
      ctx.stroke();

      // Recessed dark goal slots
      ctx.fillStyle = '#09090b';
      ctx.fillRect(GOAL_LEFT, 0, GOAL_W, PLAY_TOP + 3);
      ctx.fillRect(GOAL_LEFT, PLAY_BOTTOM - 3, GOAL_W, TABLE_H - PLAY_BOTTOM + 3);

      // Goal mouth neon strips
      ctx.fillStyle = P2_LIGHT;
      ctx.fillRect(GOAL_LEFT, 4, GOAL_W, 5);
      ctx.fillStyle = P1_LIGHT;
      ctx.fillRect(GOAL_LEFT, TABLE_H - 9, GOAL_W, 5);

      // Rounded metallic goalposts
      const posts = [
        { x: GOAL_LEFT, y: PLAY_TOP, c: P2_COLOR },
        { x: GOAL_RIGHT, y: PLAY_TOP, c: P2_COLOR },
        { x: GOAL_LEFT, y: PLAY_BOTTOM, c: P1_COLOR },
        { x: GOAL_RIGHT, y: PLAY_BOTTOM, c: P1_COLOR },
      ];
      for (const p of posts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, POST_R, 0, Math.PI * 2);
        ctx.fillStyle = p.c;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    };

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 16.6667;
      lastTime = now;
      const dt = Math.min(rawDt, 2.2);

      const p1 = p1Ref.current;
      const p2 = p2Ref.current;
      const puck = puckRef.current;

      // Update mallet velocities from player/bot motion
      p1.vx = (p1.x - p1.prevX) / Math.max(dt, 0.25);
      p1.vy = (p1.y - p1.prevY) / Math.max(dt, 0.25);
      p1.prevX = p1.x;
      p1.prevY = p1.y;

      const pausedForGoal = now < goalPauseUntilRef.current;

      if (!gameOverRef.current && !pausedForGoal) {
        // AI Bot movement for top mallet in 'bot' mode
        if (modeRef.current === 'bot') {
          const diff = diffRef.current;
          const maxBotSpeed = diff === 'easy' ? 4.9 : diff === 'medium' ? 8.1 : 11.4;
          const errorMag = diff === 'easy' ? 38 : diff === 'medium' ? 14 : 3;

          botNoiseTimerRef.current -= dt;
          if (botNoiseTimerRef.current <= 0) {
            botNoiseTimerRef.current = diff === 'easy' ? 32 : diff === 'medium' ? 20 : 12;
            botNoiseXRef.current = (Math.random() - 0.5) * 2 * errorMag;
          }

          let tx = CENTER_X + botNoiseXRef.current;
          let ty = PLAY_TOP + 68;

          const puckSpd = Math.hypot(puck.vx, puck.vy);
          const puckInBotHalf = puck.y < CENTER_Y - 4;
          const puckHeadingUp = puck.vy < -0.5;

          if (puckInBotHalf) {
            if (puck.y < p2.y - 4) {
              // Puck slipped behind the bot — retreat carefully around it to avoid own-goal
              const sideOffset = puck.x < CENTER_X ? 54 : -54;
              tx = clamp(puck.x + sideOffset, PLAY_LEFT + MALLET_R, PLAY_RIGHT - MALLET_R);
              ty = PLAY_TOP + MALLET_R + 6;
            } else if (puckSpd < 1.2 && puck.y < PLAY_TOP + 85) {
              // Unstick slow corner puck
              tx = puck.x;
              ty = Math.max(PLAY_TOP + MALLET_R, puck.y - 12);
            } else {
              // Attack toward bottom goal with slight aim offset
              const aimBias = (CENTER_X - puck.x) * (diff === 'hard' ? 0.14 : 0.05);
              tx = puck.x + aimBias + botNoiseXRef.current * 0.45;
              ty = puck.y - (diff === 'hard' ? 2 : 8);
            }
          } else if (puckHeadingUp && diff !== 'easy') {
            // Predict X intercept near defensive line
            const defY = PLAY_TOP + (diff === 'hard' ? 76 : 62);
            const tHit = (defY - puck.y) / puck.vy;
            if (tHit > 0 && tHit < 90) {
              let predX = puck.x + puck.vx * tHit;
              const minW = PLAY_LEFT + PUCK_R;
              const maxW = PLAY_RIGHT - PUCK_R;
              const span = maxW - minW;
              // Reflect predicted X cleanly off side walls
              while (predX < minW || predX > maxW) {
                if (predX < minW) predX = minW + (minW - predX);
                if (predX > maxW) predX = maxW - (predX - maxW);
                if (span <= 0) break;
              }
              tx = predX + botNoiseXRef.current * 0.5;
              ty = defY;
            }
          } else {
            tx = clamp(puck.x * 0.6 + CENTER_X * 0.4 + botNoiseXRef.current, GOAL_LEFT + 18, GOAL_RIGHT - 18);
            ty = PLAY_TOP + (diff === 'hard' ? 74 : 62);
          }

          const clampedTarget = clampMallet(tx, ty, 1);
          botTargetRef.current = clampedTarget;

          const bdx = botTargetRef.current.x - p2.x;
          const bdy = botTargetRef.current.y - p2.y;
          const bdist = Math.hypot(bdx, bdy);
          const step = maxBotSpeed * dt;
          if (bdist > step && bdist > 0) {
            p2.x += (bdx / bdist) * step;
            p2.y += (bdy / bdist) * step;
          } else {
            p2.x = botTargetRef.current.x;
            p2.y = botTargetRef.current.y;
          }
          const finalBot = clampMallet(p2.x, p2.y, 1);
          p2.x = finalBot.x;
          p2.y = finalBot.y;
        }

        p2.vx = (p2.x - p2.prevX) / Math.max(dt, 0.25);
        p2.vy = (p2.y - p2.prevY) / Math.max(dt, 0.25);
        p2.prevX = p2.x;
        p2.prevY = p2.y;

        // Sub-stepped physics so fast shots never tunnel through paddles or walls
        const subDt = dt / SUBSTEPS;
        const frictionPerSub = Math.pow(0.9962, subDt);

        let scored: 0 | 1 | null = null;
        for (let s = 0; s < SUBSTEPS; s += 1) {
          puck.x += puck.vx * subDt;
          puck.y += puck.vy * subDt;
          puck.vx *= frictionPerSub;
          puck.vy *= frictionPerSub;

          // Side walls
          if (puck.x - puck.r < PLAY_LEFT) {
            puck.x = PLAY_LEFT + puck.r;
            puck.vx = Math.abs(puck.vx) * 0.9;
            playSound('wall', clamp(Math.abs(puck.vx) / 10, 0.2, 1));
          } else if (puck.x + puck.r > PLAY_RIGHT) {
            puck.x = PLAY_RIGHT - puck.r;
            puck.vx = -Math.abs(puck.vx) * 0.9;
            playSound('wall', clamp(Math.abs(puck.vx) / 10, 0.2, 1));
          }

          // Top wall & goal mouth
          const inGoalMouth = puck.x > GOAL_LEFT + 4 && puck.x < GOAL_RIGHT - 4;
          if (!inGoalMouth) {
            if (puck.y - puck.r < PLAY_TOP) {
              puck.y = PLAY_TOP + puck.r;
              puck.vy = Math.abs(puck.vy) * 0.9;
              playSound('wall', clamp(Math.abs(puck.vy) / 10, 0.2, 1));
            } else if (puck.y + puck.r > PLAY_BOTTOM) {
              puck.y = PLAY_BOTTOM - puck.r;
              puck.vy = -Math.abs(puck.vy) * 0.9;
              playSound('wall', clamp(Math.abs(puck.vy) / 10, 0.2, 1));
            }
          } else {
            if (puck.y < -puck.r * 0.45) {
              scored = 0;
              break;
            }
            if (puck.y > TABLE_H + puck.r * 0.45) {
              scored = 1;
              break;
            }
          }

          // Rounded goalpost collisions
          collideCircle(puck, GOAL_LEFT, PLAY_TOP, POST_R, true);
          collideCircle(puck, GOAL_RIGHT, PLAY_TOP, POST_R, true);
          collideCircle(puck, GOAL_LEFT, PLAY_BOTTOM, POST_R, true);
          collideCircle(puck, GOAL_RIGHT, PLAY_BOTTOM, POST_R, true);

          // Mallet collisions
          collideMallet(puck, p1, P1_LIGHT);
          collideMallet(puck, p2, P2_LIGHT);
        }

        if (scored !== null) {
          registerGoal(scored);
        } else {
          // Track puck speed trail for kinetic juice on fast shots
          const speed = Math.hypot(puck.vx, puck.vy);
          if (speed > 6.5) {
            trailRef.current.push({ x: puck.x, y: puck.y, alpha: clamp(speed / 20, 0.25, 0.65) });
            if (trailRef.current.length > 10) trailRef.current.shift();
          }
          // Gentle corner anti-stuck nudge
          if (
            speed < 0.2 &&
            (puck.x < PLAY_LEFT + 32 || puck.x > PLAY_RIGHT - 32) &&
            (puck.y < PLAY_TOP + 32 || puck.y > PLAY_BOTTOM - 32)
          ) {
            stuckTimerRef.current += dt;
            if (stuckTimerRef.current > 40) {
              puck.vx = (CENTER_X - puck.x) * 0.015;
              puck.vy = (CENTER_Y - puck.y) * 0.015;
              stuckTimerRef.current = 0;
            }
          } else {
            stuckTimerRef.current = 0;
          }
        }
      } else {
        p2.prevX = p2.x;
        p2.prevY = p2.y;
        p2.vx = 0;
        p2.vy = 0;
      }

      // Fade trail points & particles
      for (let i = trailRef.current.length - 1; i >= 0; i -= 1) {
        trailRef.current[i].alpha -= 0.06 * dt;
        if (trailRef.current[i].alpha <= 0) trailRef.current.splice(i, 1);
      }
      for (let i = particlesRef.current.length - 1; i >= 0; i -= 1) {
        const pt = particlesRef.current[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.life -= (0.04 / pt.maxLife) * dt;
        if (pt.life <= 0) particlesRef.current.splice(i, 1);
      }

      // Screen shake decay
      let sx = 0;
      let sy = 0;
      if (shakeRef.current > 0.2) {
        sx = (Math.random() - 0.5) * shakeRef.current;
        sy = (Math.random() - 0.5) * shakeRef.current;
        shakeRef.current *= 0.82;
      } else {
        shakeRef.current = 0;
      }

      // Render frame
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.translate(sx, sy);

      drawTable();

      // Speed trail behind fast puck
      for (const tp of trailRef.current) {
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, puck.r * 0.78, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(14, 165, 233, ${tp.alpha * 0.45})`;
        ctx.fill();
      }

      // Draw mallets
      drawMallet(p2, P2_COLOR, P2_LIGHT);
      drawMallet(p1, P1_COLOR, P1_LIGHT);

      // Draw puck
      ctx.save();
      ctx.beginPath();
      ctx.arc(puck.x, puck.y + 3, puck.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fill();

      const puckGrad = ctx.createRadialGradient(
        puck.x - 5,
        puck.y - 5,
        2,
        puck.x,
        puck.y,
        puck.r
      );
      puckGrad.addColorStop(0, '#334155');
      puckGrad.addColorStop(0.7, '#0f172a');
      puckGrad.addColorStop(1, '#020617');
      ctx.beginPath();
      ctx.arc(puck.x, puck.y, puck.r, 0, Math.PI * 2);
      ctx.fillStyle = puckGrad;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#fbbf24';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(puck.x, puck.y, puck.r * 0.52, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // Particles
      for (const pt of particlesRef.current) {
        ctx.save();
        ctx.globalAlpha = clamp(pt.life, 0, 1);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, [playSound, registerGoal, spawnBurst]);

  const handleResetStats = () => {
    const empty: AirHockeyStats = { wins: 0, losses: 0, goals: 0 };
    setStats(empty);
    saveStats(empty);
    onNotify?.(tr('تم تصفير سجل نتائج هوكي الطاولة', 'Air Hockey scoreboard reset'));
  };

  const handleShare = () => {
    if (!onShareVictory || !gameOver || sharedWin) return;
    setSharedWin(true);
    const [p1Score, p2Score] = scores;
    const msg =
      language === 'en'
        ? `Played Table Air Hockey on inwhatgrap! Final Score: ${p1Score} - ${p2Score}.`
        : `لعبت مباراة هوكي طاولة حماسية على inwhatgrap! النتيجة النهائية: ${p1Score} - ${p2Score}.`;
    onShareVictory(msg);
  };

  const winnerLabel =
    winner === 0
      ? mode === 'bot'
        ? tr('فزت على البوت!', 'You beat the Bot!')
        : tr('فاز اللاعب 1 (الأزرق)!', 'Player 1 (Blue) Wins!')
      : mode === 'bot'
        ? tr('فاز البوت في هذه الجولة', 'Bot Wins this Match')
        : tr('فاز اللاعب 2 (الأحمر)!', 'Player 2 (Red) Wins!');

  return (
    <div
      className={
        isFullscreen
          ? 'dark fixed inset-0 z-50 bg-slate-950 text-white overflow-y-auto p-2.5 sm:p-4 flex flex-col gap-2.5'
          : 'space-y-5'
      }
    >
      {/* Top Controls Bar */}
      <div
        className={`rounded-3xl border p-3.5 sm:p-4 space-y-3 ${
          isFullscreen
            ? 'bg-zinc-900/95 border-zinc-800 shrink-0'
            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switch */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
              <button
                type="button"
                onClick={() => startNewMatch('bot', difficulty, targetScore)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  mode === 'bot'
                    ? 'bg-white dark:bg-zinc-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Bot className="w-4 h-4" />
                <span>{tr('ضد البوت', 'vs Bot')}</span>
              </button>
              <button
                type="button"
                onClick={() => startNewMatch('local', difficulty, targetScore)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  mode === 'local'
                    ? 'bg-white dark:bg-zinc-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{tr('لاعبان (نفس الجهاز)', '2 Players (Local)')}</span>
              </button>
            </div>

            {/* Bot Difficulty */}
            {mode === 'bot' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
                {(['easy', 'medium', 'hard'] as GameDifficulty[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => startNewMatch('bot', diff, targetScore)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition ${
                      difficulty === diff
                        ? 'bg-white dark:bg-zinc-900 text-sky-600 dark:text-sky-400 shadow-xs'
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

            {/* Target Goals */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
              {[5, 7, 10].map((goalCap) => (
                <button
                  key={goalCap}
                  type="button"
                  onClick={() => startNewMatch(mode, difficulty, goalCap)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold tabular-nums transition ${
                    targetScore === goalCap
                      ? 'bg-white dark:bg-zinc-900 text-amber-600 dark:text-amber-400 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {tr(`أول ${goalCap}`, `To ${goalCap}`)}
                </button>
              ))}
            </div>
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
              onClick={() => startNewMatch(mode, difficulty, targetScore)}
              className="min-h-[36px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('مباراة جديدة', 'New Match')}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                isFullscreen
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-sky-600 hover:bg-sky-700 text-white'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4" />
                  <span>{tr('خروج', 'Exit')}</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4" />
                  <span>{tr('ملء الشاشة', 'Fullscreen')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Arena Layout */}
      <div
        className={
          isFullscreen
            ? 'flex-1 min-h-0 flex flex-col items-center justify-center gap-2'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
        }
      >
        {/* Table Column */}
        <div
          className={
            isFullscreen
              ? 'flex flex-col items-center gap-2 w-full'
              : 'lg:col-span-7 flex flex-col items-center gap-3'
          }
        >
          {/* Compact Live Scoreboard */}
          <div className="w-full max-w-[420px] grid grid-cols-3 items-center gap-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl px-4 py-2.5 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 rounded-full bg-rose-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate font-semibold">
                  {mode === 'bot' ? tr('البوت', 'Bot') : tr('اللاعب 2', 'Player 2')}
                </p>
                <p className="text-xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums leading-none">
                  {scores[1]}
                </p>
              </div>
            </div>

            <div className="text-center">
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 dark:text-zinc-500 block">
                {tr('الهدف', 'First to')}
              </span>
              <span className="text-xs font-extrabold text-slate-700 dark:text-zinc-200 tabular-nums">
                {targetScore}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 min-w-0 text-end">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate font-semibold">
                  {mode === 'bot' ? tr('أنت', 'You') : tr('اللاعب 1', 'Player 1')}
                </p>
                <p className="text-xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums leading-none">
                  {scores[0]}
                </p>
              </div>
              <span className="w-3.5 h-3.5 rounded-full bg-sky-500 shrink-0" />
            </div>
          </div>

          {/* Interactive Air Hockey Table */}
          <div className="relative flex items-center justify-center w-full">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`rounded-3xl shadow-2xl border border-slate-300 dark:border-zinc-700 touch-none select-none cursor-crosshair ${
                isFullscreen
                  ? 'h-[calc(100dvh-225px)] max-h-[760px] w-auto max-w-full aspect-[480/740]'
                  : 'w-full max-w-[420px] aspect-[480/740]'
              }`}
            />

            {/* Goal Flash Overlay */}
            {goalBanner && !gameOver && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="px-6 py-3 rounded-2xl bg-slate-900/90 border border-amber-400/70 text-amber-300 text-xl sm:text-2xl font-extrabold shadow-2xl animate-pulse">
                  {goalBanner}
                </div>
              </div>
            )}

            {/* Match Finished Overlay */}
            {gameOver && (
              <div className="absolute inset-0 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm rounded-3xl">
                <div className="w-full max-w-[290px] bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-3xl p-5 text-center shadow-2xl space-y-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                    <Crown className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-extrabold text-slate-900 dark:text-white">
                      {winnerLabel}
                    </p>
                    <p className="text-lg font-extrabold tabular-nums text-slate-700 dark:text-zinc-200">
                      <span className="text-sky-600 dark:text-sky-400">{scores[0]}</span>
                      {' — '}
                      <span className="text-rose-600 dark:text-rose-400">{scores[1]}</span>
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => startNewMatch(mode, difficulty, targetScore)}
                      className="w-full min-h-[42px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>{tr('العب مرة أخرى', 'Play Again')}</span>
                    </button>
                    {onShareVictory && (
                      <button
                        type="button"
                        disabled={sharedWin}
                        onClick={handleShare}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>
                          {sharedWin
                            ? tr('تمت المشاركة', 'Shared')
                            : tr('مشاركة النتيجة', 'Share Score')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-zinc-400 text-center">
            {mode === 'bot'
              ? tr(
                  'حرّك المضرب الأزرق في النصف السفلي لإدخال القرص في مرمى البوت بالأعلى.',
                  'Move your blue mallet on the bottom half to shoot the puck into the top goal.'
                )
              : tr(
                  'اللاعب 1 (أزرق بالأسفل) واللاعب 2 (أحمر بالأعلى) — تحكم باللمس المتعدد على نفس الشاشة.',
                  'Player 1 (blue bottom) vs Player 2 (red top) — multi-touch supported on the same screen.'
                )}
          </p>
        </div>

        {/* Side Info & Personal Stats (hidden in fullscreen for max table space) */}
        {!isFullscreen && (
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <span>{tr('إحصائياتك في هوكي الطاولة', 'Your Air Hockey Stats')}</span>
                </h3>
                <button
                  type="button"
                  onClick={handleResetStats}
                  className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{tr('تصفير', 'Reset')}</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-900/50 rounded-2xl p-3 text-center">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                    {tr('انتصارات', 'Wins')}
                  </p>
                  <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                    {stats.wins}
                  </p>
                </div>
                <div className="bg-rose-50 dark:bg-rose-950/35 border border-rose-200/70 dark:border-rose-900/50 rounded-2xl p-3 text-center">
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                    {tr('خسائر', 'Losses')}
                  </p>
                  <p className="text-xl font-extrabold text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
                    {stats.losses}
                  </p>
                </div>
                <div className="bg-sky-50 dark:bg-sky-950/35 border border-sky-200/70 dark:border-sky-900/50 rounded-2xl p-3 text-center">
                  <p className="text-[11px] text-sky-700 dark:text-sky-300 font-semibold">
                    {tr('أهدافك', 'Goals')}
                  </p>
                  <p className="text-xl font-extrabold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5">
                    {stats.goals}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {tr('طريقة اللعب', 'How to Play')}
              </h3>
              <p>
                {tr(
                  'اسحب مضربك نحو القرص واضربه بقوة لتوجيهه نحو مرمى الخصم. كلما كانت حركة يدك أسرع كانت التسديدة أقوى.',
                  'Strike the puck with your mallet to send it into the opponent goal. Faster strikes launch harder shots.'
                )}
              </p>
              <p>
                {tr(
                  'استخدم الجدران الجانبية لتسديدات مرتدة ذكية، أو اضغط «ملء الشاشة» للاستمتاع بكامل مساحة الطاولة.',
                  'Use the side walls for bank shots, or tap Fullscreen to play across the entire screen.'
                )}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
