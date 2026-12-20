import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Circle,
  Maximize2,
  Minimize2,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X as XIcon,
} from 'lucide-react';
import type { GameDifficulty } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

type Mark = 'X' | 'O';
type CellValue = Mark | null;
type XoMode = 'bot' | 'local';

interface XoStats {
  xWins: number;
  oWins: number;
  draws: number;
}

interface XoArenaProps {
  onShareVictory?: (text: string) => void;
  onNotify?: (msg: string) => void;
}

const STATS_STORAGE_KEY = 'inwhatgrap_xo_stats_v1';

const WIN_LINES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board: CellValue[]): { winner: Mark | null; line: number[] | null } {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  return { winner: null, line: null };
}

function getEmptyIndices(board: CellValue[]): number[] {
  const empty: number[] = [];
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] === null) empty.push(i);
  }
  return empty;
}

function minimax(
  board: CellValue[],
  isMaximizing: boolean,
  botMark: Mark,
  playerMark: Mark,
  depth: number
): number {
  const { winner } = checkWinner(board);
  if (winner === botMark) return 10 - depth;
  if (winner === playerMark) return depth - 10;

  const empty = getEmptyIndices(board);
  if (empty.length === 0) return 0;

  if (isMaximizing) {
    let best = -Infinity;
    for (const idx of empty) {
      board[idx] = botMark;
      const score = minimax(board, false, botMark, playerMark, depth + 1);
      board[idx] = null;
      if (score > best) best = score;
    }
    return best;
  } else {
    let best = Infinity;
    for (const idx of empty) {
      board[idx] = playerMark;
      const score = minimax(board, true, botMark, playerMark, depth + 1);
      board[idx] = null;
      if (score < best) best = score;
    }
    return best;
  }
}

function pickBotMove(board: CellValue[], difficulty: GameDifficulty, botMark: Mark): number | null {
  const empty = getEmptyIndices(board);
  if (empty.length === 0) return null;
  const playerMark: Mark = botMark === 'X' ? 'O' : 'X';

  // Easy: mostly random, occasionally takes immediate win
  if (difficulty === 'easy') {
    if (Math.random() < 0.35) {
      for (const idx of empty) {
        board[idx] = botMark;
        if (checkWinner(board).winner === botMark) {
          board[idx] = null;
          return idx;
        }
        board[idx] = null;
      }
    }
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Medium: takes win or blocks immediate threat, otherwise prefers center/corners with slight randomness
  if (difficulty === 'medium') {
    for (const idx of empty) {
      board[idx] = botMark;
      if (checkWinner(board).winner === botMark) {
        board[idx] = null;
        return idx;
      }
      board[idx] = null;
    }
    for (const idx of empty) {
      board[idx] = playerMark;
      if (checkWinner(board).winner === playerMark) {
        board[idx] = null;
        return idx;
      }
      board[idx] = null;
    }
    if (Math.random() < 0.65) {
      if (board[4] === null) return 4;
      const corners = [0, 2, 6, 8].filter((i) => board[i] === null);
      if (corners.length > 0) {
        return corners[Math.floor(Math.random() * corners.length)];
      }
    }
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Hard: unbeatable minimax
  if (empty.length === 9) {
    const openings = [0, 2, 4, 6, 8];
    return openings[Math.floor(Math.random() * openings.length)];
  }

  let bestScore = -Infinity;
  let bestMoves: number[] = [];
  for (const idx of empty) {
    board[idx] = botMark;
    const score = minimax(board, false, botMark, playerMark, 0);
    board[idx] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? empty[0];
}

function loadStats(): XoStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return { xWins: 0, oWins: 0, draws: 0 };
    const parsed = JSON.parse(raw) as Partial<XoStats>;
    return {
      xWins: typeof parsed.xWins === 'number' && parsed.xWins >= 0 ? parsed.xWins : 0,
      oWins: typeof parsed.oWins === 'number' && parsed.oWins >= 0 ? parsed.oWins : 0,
      draws: typeof parsed.draws === 'number' && parsed.draws >= 0 ? parsed.draws : 0,
    };
  } catch {
    return { xWins: 0, oWins: 0, draws: 0 };
  }
}

function saveStats(stats: XoStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}

export const XoArena: React.FC<XoArenaProps> = ({ onShareVictory, onNotify }) => {
  const { tr, language } = useLanguage();
  const [mode, setMode] = useState<XoMode>('bot');
  const [difficulty, setDifficulty] = useState<GameDifficulty>('medium');
  const [playerMark, setPlayerMark] = useState<Mark>('X');
  const [board, setBoard] = useState<CellValue[]>(() => Array(9).fill(null));
  const [turn, setTurn] = useState<Mark>('X');
  const [stats, setStats] = useState<XoStats>(() => loadStats());
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sharedThisRound, setSharedThisRound] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recordedResultRef = useRef(false);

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

  const botMark: Mark = playerMark === 'X' ? 'O' : 'X';
  const { winner, line: winningLine } = useMemo(() => checkWinner(board), [board]);
  const isDraw = !winner && board.every((cell) => cell !== null);
  const isGameOver = Boolean(winner) || isDraw;
  const isBotThinking = mode === 'bot' && !isGameOver && turn === botMark;
  const roundNumber = stats.xWins + stats.oWins + stats.draws + (isGameOver ? 0 : 1);

  const playTone = useCallback(
    (type: 'moveX' | 'moveO' | 'win' | 'lose' | 'draw') => {
      if (muted) return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;

        const beep = (freq: number, offset: number, dur: number, gainVal: number, wave: OscillatorType = 'sine') => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = wave;
          osc.frequency.setValueAtTime(freq, now + offset);
          gain.gain.setValueAtTime(0.001, now + offset);
          gain.gain.exponentialRampToValueAtTime(gainVal, now + offset + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + dur + 0.02);
        };

        if (type === 'moveX') beep(520, 0, 0.09, 0.08, 'triangle');
        else if (type === 'moveO') beep(390, 0, 0.09, 0.08, 'triangle');
        else if (type === 'win') {
          beep(523.25, 0, 0.14, 0.1, 'triangle');
          beep(659.25, 0.11, 0.14, 0.1, 'triangle');
          beep(783.99, 0.22, 0.24, 0.11, 'triangle');
        } else if (type === 'lose') {
          beep(330, 0, 0.16, 0.08, 'sine');
          beep(260, 0.14, 0.22, 0.08, 'sine');
        } else if (type === 'draw') {
          beep(440, 0, 0.12, 0.07, 'sine');
          beep(440, 0.14, 0.14, 0.06, 'sine');
        }
      } catch {
        // ignore audio errors
      }
    },
    [muted]
  );

  // Record finished match outcome once per round
  useEffect(() => {
    if (!isGameOver || recordedResultRef.current) return;
    recordedResultRef.current = true;
    setStats((prev) => {
      const next: XoStats = {
        xWins: prev.xWins + (winner === 'X' ? 1 : 0),
        oWins: prev.oWins + (winner === 'O' ? 1 : 0),
        draws: prev.draws + (isDraw ? 1 : 0),
      };
      saveStats(next);
      return next;
    });

    if (winner) {
      if (mode === 'bot' && winner === botMark) playTone('lose');
      else playTone('win');
    } else if (isDraw) {
      playTone('draw');
    }
  }, [isGameOver, winner, isDraw, mode, botMark, playTone]);

  // Bot turn execution
  useEffect(() => {
    if (!isBotThinking) return;
    const timer = window.setTimeout(() => {
      setBoard((prev) => {
        const draft = [...prev];
        const move = pickBotMove(draft, difficulty, botMark);
        if (move === null || prev[move] !== null) return prev;
        draft[move] = botMark;
        playTone(botMark === 'X' ? 'moveX' : 'moveO');
        setTurn(playerMark);
        return draft;
      });
    }, 420);
    return () => window.clearTimeout(timer);
  }, [isBotThinking, difficulty, botMark, playerMark, playTone]);

  const resetRound = useCallback(() => {
    recordedResultRef.current = false;
    setSharedThisRound(false);
    setBoard(Array(9).fill(null));
    setTurn('X');
  }, []);

  const handleModeChange = (nextMode: XoMode) => {
    setMode(nextMode);
    resetRound();
  };

  const handleDifficultyChange = (nextDiff: GameDifficulty) => {
    setDifficulty(nextDiff);
    resetRound();
  };

  const handleSymbolChange = (nextMark: Mark) => {
    setPlayerMark(nextMark);
    resetRound();
  };

  const handleCellClick = (index: number) => {
    if (isGameOver || isBotThinking || board[index] !== null) return;
    const next = [...board];
    next[index] = turn;
    setBoard(next);
    playTone(turn === 'X' ? 'moveX' : 'moveO');
    setTurn(turn === 'X' ? 'O' : 'X');
  };

  const handleResetStats = () => {
    const empty: XoStats = { xWins: 0, oWins: 0, draws: 0 };
    setStats(empty);
    saveStats(empty);
    resetRound();
    onNotify?.(tr('تم تصفير سجل نتائج لعبة XO', 'XO scoreboard reset'));
  };

  const diffLabel =
    difficulty === 'easy'
      ? tr('سهل', 'Easy')
      : difficulty === 'hard'
        ? tr('صعب', 'Hard')
        : tr('متوسط', 'Medium');

  const statusText = winner
    ? mode === 'bot'
      ? winner === playerMark
        ? tr(`فزت! أحسنت (${winner})`, `You win! Well played (${winner})`)
        : tr(`فاز البوت (${winner}) — جرّب مجدداً`, `Bot wins (${winner}) — try again`)
      : tr(`الفائز هو اللاعب ${winner}`, `Player ${winner} wins`)
    : isDraw
      ? tr('تعادل! جولة متكافئة', 'Draw! Evenly matched round')
      : isBotThinking
        ? tr(`دور البوت (${botMark})...`, `Bot's turn (${botMark})...`)
        : mode === 'bot'
          ? tr(`دورك الآن (${turn})`, `Your turn (${turn})`)
          : tr(`دور اللاعب ${turn}`, `Player ${turn}'s turn`);

  const handleShare = () => {
    if (!onShareVictory || !winner || sharedThisRound) return;
    setSharedThisRound(true);
    const msg =
      mode === 'bot'
        ? language === 'en'
          ? `Won a round of XO (Tic-Tac-Toe) against the ${diffLabel} Bot on inwhatgrap! Current score: X ${stats.xWins} - ${stats.oWins} O.`
          : `حققت فوزاً في لعبة XO (إكس أو) ضد البوت بمستوى ${diffLabel} على inwhatgrap! النتيجة: X ${stats.xWins} - ${stats.oWins} O.`
        : language === 'en'
          ? `Finished a thrilling 2-player XO match on inwhatgrap! Player ${winner} won. Score: X ${stats.xWins} - ${stats.oWins} O.`
          : `انتهت جولة حماسية في لعبة XO على inwhatgrap بفوز اللاعب ${winner}! النتيجة: X ${stats.xWins} - ${stats.oWins} O.`;
    onShareVictory(msg);
  };

  const canShareWin = Boolean(
    onShareVictory && winner && (mode === 'local' || winner === playerMark) && !sharedThisRound
  );

  return (
    <div
      className={
        isFullscreen
          ? 'dark fixed inset-0 z-50 bg-slate-950 text-white overflow-y-auto p-3 sm:p-5 flex flex-col gap-4'
          : 'space-y-5'
      }
    >
      {/* Mode & Setup Controls */}
      <div
        className={`rounded-3xl border p-3.5 sm:p-5 space-y-3.5 ${
          isFullscreen
            ? 'bg-zinc-900/95 border-zinc-800 shrink-0'
            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
            <button
              type="button"
              onClick={() => handleModeChange('bot')}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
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
              onClick={() => handleModeChange('local')}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                mode === 'local'
                  ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>{tr('لاعبان (نفس الجهاز)', '2 Players (Local)')}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold flex items-center gap-1.5 transition"
              aria-label={muted ? tr('تشغيل الصوت', 'Unmute sound') : tr('كتم الصوت', 'Mute sound')}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{muted ? tr('مكتوم', 'Muted') : tr('الصوت', 'Sound')}</span>
            </button>
            <button
              type="button"
              onClick={resetRound}
              className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('جولة جديدة', 'New Round')}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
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

        {mode === 'bot' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-zinc-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                {tr('مستوى الصعوبة:', 'Difficulty:')}
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
                {(['easy', 'medium', 'hard'] as GameDifficulty[]).map((diff) => {
                  const active = difficulty === diff;
                  const label =
                    diff === 'easy'
                      ? tr('سهل', 'Easy')
                      : diff === 'hard'
                        ? tr('صعب', 'Hard')
                        : tr('متوسط', 'Medium');
                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => handleDifficultyChange(diff)}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition ${
                        active
                          ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                {tr('اختر رمزك:', 'Play as:')}
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
                {(['X', 'O'] as Mark[]).map((sym) => {
                  const active = playerMark === sym;
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => handleSymbolChange(sym)}
                      className={`min-h-[34px] min-w-[44px] px-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1 transition ${
                        active
                          ? sym === 'X'
                            ? 'bg-white dark:bg-zinc-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                            : 'bg-white dark:bg-zinc-900 text-rose-600 dark:text-rose-400 shadow-xs'
                          : 'text-slate-500 dark:text-zinc-400'
                      }`}
                    >
                      <span>{sym}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Arena Grid: Board + Scoreboard */}
      <div
        className={
          isFullscreen
            ? 'flex-1 flex flex-col lg:flex-row items-center justify-center gap-6 min-h-0'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
        }
      >
        {/* Main Game Board */}
        <div
          className={
            isFullscreen
              ? 'w-full max-w-[min(90vw,500px)] bg-zinc-900 border border-zinc-800 rounded-3xl p-5 sm:p-6 flex flex-col items-center gap-4'
              : 'lg:col-span-7 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-7 flex flex-col items-center gap-5'
          }
        >
          {/* Status Indicator */}
          <div className={`w-full flex items-center justify-between gap-2 ${isFullscreen ? '' : 'max-w-[360px]'}`}>
            <div className="flex items-center gap-2 min-w-0">
              {winner ? (
                <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
              ) : isDraw ? (
                <Sparkles className="w-5 h-5 text-slate-400 shrink-0" />
              ) : turn === 'X' ? (
                <XIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 stroke-[2.8]" />
              ) : (
                <Circle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 stroke-[3]" />
              )}
              <p className={`text-sm font-bold truncate ${isFullscreen ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
                {statusText}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
              {tr(`الجولة ${roundNumber}`, `Round ${roundNumber}`)}
            </span>
          </div>

          {/* 3x3 Interactive Board */}
          <div
            className={`w-full grid grid-cols-3 gap-2.5 sm:gap-3 ${isFullscreen ? 'max-w-[440px]' : 'max-w-[360px]'}`}
            role="grid"
            aria-label={tr('لوحة لعبة XO', 'XO Game Board')}
          >
            {board.map((cell, idx) => {
              const isWinningCell = winningLine?.includes(idx) ?? false;
              const disabled = isGameOver || isBotThinking || cell !== null;
              const winnerBg =
                winner === 'X'
                  ? 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-500 ring-2 ring-emerald-500/25'
                  : 'bg-rose-50 dark:bg-rose-950/45 border-rose-500 ring-2 ring-rose-500/25';

              return (
                <button
                  key={idx}
                  type="button"
                  role="gridcell"
                  disabled={disabled}
                  onClick={() => handleCellClick(idx)}
                  aria-label={
                    cell
                      ? tr(`خانة ${idx + 1}: ${cell}`, `Cell ${idx + 1}: ${cell}`)
                      : tr(`خانة ${idx + 1} فارغة`, `Cell ${idx + 1} empty`)
                  }
                  className={`aspect-square min-h-[92px] sm:min-h-[108px] rounded-2xl border-2 flex items-center justify-center transition-all duration-150 ${
                    isWinningCell
                      ? winnerBg
                      : cell !== null
                        ? 'bg-slate-50 dark:bg-zinc-800/75 border-slate-200 dark:border-zinc-700'
                        : disabled
                          ? 'bg-slate-50/70 dark:bg-zinc-950/40 border-slate-200 dark:border-zinc-800 cursor-default'
                          : 'bg-slate-50 dark:bg-zinc-800/40 border-slate-200 dark:border-zinc-700/80 hover:border-emerald-400 dark:hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 active:scale-[0.96] cursor-pointer'
                  }`}
                >
                  {cell === 'X' && (
                    <XIcon
                      className={`w-12 h-12 sm:w-14 sm:h-14 stroke-[3] text-emerald-600 dark:text-emerald-400 transition-transform duration-150 ${
                        isWinningCell ? 'scale-110' : 'scale-100'
                      }`}
                    />
                  )}
                  {cell === 'O' && (
                    <Circle
                      className={`w-11 h-11 sm:w-12 sm:h-12 stroke-[3.2] text-rose-600 dark:text-rose-400 transition-transform duration-150 ${
                        isWinningCell ? 'scale-110' : 'scale-100'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Round Over Actions */}
          {isGameOver && (
            <div className="w-full max-w-[360px] flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={resetRound}
                className="flex-1 min-h-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{tr('العب مجدداً', 'Play Again')}</span>
              </button>
              {canShareWin && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="min-h-[44px] px-4 rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{tr('مشاركة الفوز', 'Share Win')}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Scoreboard & Rules Panel */}
        <aside className={isFullscreen ? 'w-full max-w-[360px] space-y-3' : 'lg:col-span-5 space-y-4'}>
          <div
            className={`rounded-3xl border p-5 space-y-4 ${
              isFullscreen
                ? 'bg-zinc-900 border-zinc-800'
                : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>{tr('سجل النتائج المحفوظ', 'Saved Scoreboard')}</span>
              </h2>
              <button
                type="button"
                onClick={handleResetStats}
                className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 flex items-center gap-1 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tr('تصفير', 'Reset')}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60">
                <div className="flex items-center justify-center gap-1 text-emerald-700 dark:text-emerald-400 text-xs font-bold">
                  <XIcon className="w-3.5 h-3.5 stroke-[3]" />
                  <span>
                    {mode === 'bot' && playerMark === 'X'
                      ? tr('أنت', 'You')
                      : mode === 'bot'
                        ? tr('البوت', 'Bot')
                        : 'X'}
                  </span>
                </div>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.xWins}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  {tr('فوز', 'Wins')}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700/80">
                <p className="text-xs font-bold text-slate-600 dark:text-zinc-300">
                  {tr('تعادل', 'Draws')}
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.draws}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  {tr('جولة', 'Rounds')}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/60">
                <div className="flex items-center justify-center gap-1 text-rose-700 dark:text-rose-400 text-xs font-bold">
                  <Circle className="w-3 h-3 stroke-[3]" />
                  <span>
                    {mode === 'bot' && playerMark === 'O'
                      ? tr('أنت', 'You')
                      : mode === 'bot'
                        ? tr('البوت', 'Bot')
                        : 'O'}
                  </span>
                </div>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.oWins}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  {tr('فوز', 'Wins')}
                </p>
              </div>
            </div>
          </div>

          {!isFullscreen && (
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 space-y-2.5">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                {tr('طريقة اللعب', 'How to Play')}
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-zinc-400 leading-relaxed list-disc list-inside">
                <li>
                  {tr('اللاعب X يبدأ دائماً بالتحرك الأول في كل جولة.', 'Player X always makes the first move in each round.')}
                </li>
                <li>
                  {tr('اجمع ثلاثة رموز متتالية أفقياً أو عمودياً أو قطرياً للفوز.', 'Align three identical marks horizontally, vertically, or diagonally to win.')}
                </li>
                <li>
                  {tr('تُحفظ نتائجك تلقائياً على جهازك للعودة إليها في أي وقت.', 'Your scoreboard is saved automatically on your device.')}
                </li>
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
