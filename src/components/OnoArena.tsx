import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Bot,
  Layers,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GameDifficulty } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

type CardColor = 'red' | 'yellow' | 'green' | 'blue';
type WildColor = 'wild';
type CardValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

interface OnoCard {
  id: string;
  color: CardColor | WildColor;
  value: CardValue;
}

interface OnoPlayer {
  id: string;
  nameAr: string;
  nameEn: string;
  isHuman: boolean;
  hand: OnoCard[];
  calledOno: boolean;
}

interface OnoStats {
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
}

interface OnoArenaProps {
  onShareVictory?: (text: string) => void;
  onNotify?: (msg: string) => void;
}

type TableSize = 2 | 4;

const COLORS: CardColor[] = ['red', 'yellow', 'green', 'blue'];
const STATS_KEY = 'inwhatgrap_ono_stats_v1';

const COLOR_STYLES: Record<
  CardColor | WildColor,
  { bg: string; border: string; text: string; badge: string; nameAr: string; nameEn: string }
> = {
  red: {
    bg: 'bg-rose-600',
    border: 'border-rose-300 dark:border-rose-400',
    text: 'text-rose-600',
    badge: 'bg-rose-600 text-white',
    nameAr: 'أحمر',
    nameEn: 'Red',
  },
  yellow: {
    bg: 'bg-amber-400',
    border: 'border-amber-200 dark:border-amber-300',
    text: 'text-amber-600',
    badge: 'bg-amber-400 text-zinc-900',
    nameAr: 'أصفر',
    nameEn: 'Yellow',
  },
  green: {
    bg: 'bg-emerald-600',
    border: 'border-emerald-300 dark:border-emerald-400',
    text: 'text-emerald-600',
    badge: 'bg-emerald-600 text-white',
    nameAr: 'أخضر',
    nameEn: 'Green',
  },
  blue: {
    bg: 'bg-blue-600',
    border: 'border-blue-300 dark:border-blue-400',
    text: 'text-blue-600',
    badge: 'bg-blue-600 text-white',
    nameAr: 'أزرق',
    nameEn: 'Blue',
  },
  wild: {
    bg: 'bg-zinc-900',
    border: 'border-zinc-500',
    text: 'text-zinc-900',
    badge: 'bg-zinc-900 text-white',
    nameAr: 'ملون',
    nameEn: 'Wild',
  },
};

let uidCounter = 1;
function makeCard(color: CardColor | WildColor, value: CardValue): OnoCard {
  uidCounter += 1;
  return { id: `ono_${uidCounter}_${Math.random().toString(36).slice(2, 6)}`, color, value };
}

function shuffleDeck<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildDeck(): OnoCard[] {
  const deck: OnoCard[] = [];
  for (const color of COLORS) {
    deck.push(makeCard(color, '0'));
    for (const num of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as CardValue[]) {
      deck.push(makeCard(color, num));
      deck.push(makeCard(color, num));
    }
    for (const act of ['skip', 'reverse', 'draw2'] as CardValue[]) {
      deck.push(makeCard(color, act));
      deck.push(makeCard(color, act));
    }
  }
  for (let i = 0; i < 4; i += 1) {
    deck.push(makeCard('wild', 'wild'));
    deck.push(makeCard('wild', 'wild4'));
  }
  return shuffleDeck(deck);
}

function canPlayCard(card: OnoCard, topCard: OnoCard, activeColor: CardColor): boolean {
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value && topCard.color !== 'wild') return true;
  if (
    (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') &&
    card.value === topCard.value
  ) {
    return true;
  }
  return false;
}

function chooseBestColor(hand: OnoCard[]): CardColor {
  const counts: Record<CardColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') counts[c.color] += 1;
  }
  return COLORS.reduce((best, c) => (counts[c] > counts[best] ? c : best), 'red' as CardColor);
}

function loadStats(): OnoStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { wins: 0, losses: 0, streak: 0, bestStreak: 0 };
    const p = JSON.parse(raw) as Partial<OnoStats>;
    return {
      wins: typeof p.wins === 'number' && p.wins >= 0 ? p.wins : 0,
      losses: typeof p.losses === 'number' && p.losses >= 0 ? p.losses : 0,
      streak: typeof p.streak === 'number' && p.streak >= 0 ? p.streak : 0,
      bestStreak: typeof p.bestStreak === 'number' && p.bestStreak >= 0 ? p.bestStreak : 0,
    };
  } catch {
    return { wins: 0, losses: 0, streak: 0, bestStreak: 0 };
  }
}

function saveStats(stats: OnoStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

interface InitialGameState {
  players: OnoPlayer[];
  drawPile: OnoCard[];
  discardPile: OnoCard[];
  activeColor: CardColor;
  turnIndex: number;
  direction: 1 | -1;
}

function createInitialGame(tableSize: TableSize): InitialGameState {
  const deck = buildDeck();
  const botProfiles = [
    { id: 'bot1', nameAr: 'بوت سالم', nameEn: 'Salem Bot' },
    { id: 'bot2', nameAr: 'بوت ريم', nameEn: 'Reem Bot' },
    { id: 'bot3', nameAr: 'بوت خالد', nameEn: 'Khalid Bot' },
  ];
  const players: OnoPlayer[] = [
    { id: 'human', nameAr: 'أنت', nameEn: 'You', isHuman: true, hand: [], calledOno: false },
    ...botProfiles.slice(0, tableSize - 1).map((b) => ({
      id: b.id,
      nameAr: b.nameAr,
      nameEn: b.nameEn,
      isHuman: false,
      hand: [],
      calledOno: false,
    })),
  ];

  for (let r = 0; r < 7; r += 1) {
    for (const p of players) {
      const card = deck.pop();
      if (card) p.hand.push(card);
    }
  }

  // Pick a non-wild starting card
  let starterIndex = deck.findIndex((c) => c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value));
  if (starterIndex === -1) starterIndex = deck.length - 1;
  const [starter] = deck.splice(starterIndex, 1);

  return {
    players,
    drawPile: deck,
    discardPile: [starter],
    activeColor: starter.color === 'wild' ? 'red' : starter.color,
    turnIndex: 0,
    direction: 1,
  };
}

function renderCardSymbol(value: CardValue, size: 'sm' | 'lg' = 'lg') {
  const iconCls = size === 'lg' ? 'w-7 h-7 sm:w-8 sm:h-8' : 'w-4 h-4';
  if (value === 'skip') return <Ban className={iconCls} strokeWidth={2.6} />;
  if (value === 'reverse') return <RefreshCw className={iconCls} strokeWidth={2.6} />;
  if (value === 'draw2') return <span className={size === 'lg' ? 'text-2xl sm:text-3xl font-black' : 'text-xs font-black'}>+2</span>;
  if (value === 'wild4') return <span className={size === 'lg' ? 'text-2xl sm:text-3xl font-black' : 'text-xs font-black'}>+4</span>;
  if (value === 'wild') return <Sparkles className={iconCls} strokeWidth={2.5} />;
  return <span className={size === 'lg' ? 'text-3xl sm:text-4xl font-black leading-none' : 'text-sm font-black'}>{value}</span>;
}

const OnoCardFace: React.FC<{
  card: OnoCard;
  playable?: boolean;
  disabled?: boolean;
  large?: boolean;
  onClick?: () => void;
}> = ({ card, playable = false, disabled = false, large = false, onClick }) => {
  const style = COLOR_STYLES[card.color];
  const isWild = card.color === 'wild';
  const cornerLabel =
    card.value === 'skip'
      ? '⊘'
      : card.value === 'reverse'
        ? '⇄'
        : card.value === 'draw2'
          ? '+2'
          : card.value === 'wild4'
            ? '+4'
            : card.value === 'wild'
              ? '★'
              : card.value;

  const sizeCls = large
    ? 'w-24 h-36 sm:w-28 sm:h-40 rounded-2xl'
    : 'w-16 h-24 sm:w-[74px] sm:h-[108px] rounded-xl';

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      className={`relative ${sizeCls} ${style.bg} border-2 ${
        playable
          ? 'border-white ring-2 ring-emerald-400 shadow-lg -translate-y-2 hover:-translate-y-3.5 cursor-pointer'
          : large
            ? 'border-white/90 shadow-lg cursor-default'
            : `${style.border} opacity-55 cursor-not-allowed`
      } flex items-center justify-center overflow-hidden transition-all duration-150 shrink-0 select-none`}
      aria-label={`${style.nameEn} ${card.value}`}
    >
      {isWild && (
        <div className="absolute inset-1.5 rounded-lg overflow-hidden grid grid-cols-2 grid-rows-2 opacity-85" aria-hidden="true">
          <div className="bg-rose-600" />
          <div className="bg-blue-600" />
          <div className="bg-amber-400" />
          <div className="bg-emerald-600" />
        </div>
      )}

      {/* White inner oval */}
      <div
        className={`relative z-10 ${
          large ? 'w-[78%] h-[78%]' : 'w-[80%] h-[78%]'
        } rounded-full bg-white flex items-center justify-center -rotate-12 shadow-inner`}
      >
        <div className={`rotate-12 ${isWild ? 'text-zinc-900' : style.text}`}>
          {renderCardSymbol(card.value, large ? 'lg' : 'sm')}
        </div>
      </div>

      {/* Corner indices */}
      <span
        className={`absolute top-1 start-1.5 z-20 font-black leading-none ${
          large ? 'text-xs' : 'text-[10px]'
        } ${card.color === 'yellow' ? 'text-zinc-900' : 'text-white'} drop-shadow-xs`}
      >
        {cornerLabel}
      </span>
      <span
        className={`absolute bottom-1 end-1.5 z-20 font-black leading-none rotate-180 ${
          large ? 'text-xs' : 'text-[10px]'
        } ${card.color === 'yellow' ? 'text-zinc-900' : 'text-white'} drop-shadow-xs`}
      >
        {cornerLabel}
      </span>
    </button>
  );
};

export const OnoArena: React.FC<OnoArenaProps> = ({ onShareVictory, onNotify }) => {
  const { tr, language } = useLanguage();
  const [tableSize, setTableSize] = useState<TableSize>(2);
  const [difficulty, setDifficulty] = useState<GameDifficulty>('medium');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stats, setStats] = useState<OnoStats>(() => loadStats());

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

  const [game, setGame] = useState<InitialGameState>(() => createInitialGame(2));
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [pendingWildCard, setPendingWildCard] = useState<OnoCard | null>(null);
  const [drawnCardId, setDrawnCardId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>('');
  const [onoFlash, setOnoFlash] = useState<string | null>(null);
  const [sharedWin, setSharedWin] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const recordedRef = useRef(false);

  const topCard = game.discardPile[game.discardPile.length - 1];
  const human = game.players[0];
  const currentPlayer = game.players[game.turnIndex];
  const isHumanTurn = !winnerId && currentPlayer?.isHuman;
  const activeColorMeta = COLOR_STYLES[game.activeColor];

  const playSound = useCallback(
    (kind: 'card' | 'draw' | 'action' | 'ono' | 'win' | 'lose') => {
      if (muted) return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const now = ctx.currentTime;

        const tone = (freq: number, offset: number, dur: number, vol = 0.08, type: OscillatorType = 'triangle') => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now + offset);
          g.gain.setValueAtTime(0.001, now + offset);
          g.gain.exponentialRampToValueAtTime(vol, now + offset + 0.012);
          g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + dur + 0.02);
        };

        if (kind === 'card') tone(480, 0, 0.07, 0.07, 'triangle');
        else if (kind === 'draw') tone(310, 0, 0.08, 0.05, 'sine');
        else if (kind === 'action') {
          tone(540, 0, 0.09, 0.08, 'triangle');
          tone(700, 0.07, 0.11, 0.08, 'triangle');
        } else if (kind === 'ono') {
          tone(660, 0, 0.1, 0.1, 'triangle');
          tone(880, 0.09, 0.18, 0.11, 'triangle');
        } else if (kind === 'win') {
          tone(523.25, 0, 0.12, 0.1);
          tone(659.25, 0.1, 0.12, 0.1);
          tone(783.99, 0.2, 0.22, 0.12);
        } else {
          tone(340, 0, 0.14, 0.08, 'sine');
          tone(250, 0.12, 0.2, 0.08, 'sine');
        }
      } catch {
        // ignore audio errors
      }
    },
    [muted]
  );

  const drawCardsFromPile = useCallback(
    (state: InitialGameState, count: number): { drawn: OnoCard[]; drawPile: OnoCard[]; discardPile: OnoCard[] } => {
      let drawPile = [...state.drawPile];
      let discardPile = [...state.discardPile];
      const drawn: OnoCard[] = [];

      for (let i = 0; i < count; i += 1) {
        if (drawPile.length === 0 && discardPile.length > 1) {
          const keepTop = discardPile[discardPile.length - 1];
          drawPile = shuffleDeck(discardPile.slice(0, -1));
          discardPile = [keepTop];
        }
        const nextCard = drawPile.pop();
        if (nextCard) drawn.push(nextCard);
      }
      return { drawn, drawPile, discardPile };
    },
    []
  );

  const flashOno = useCallback((label: string) => {
    setOnoFlash(label);
    window.setTimeout(() => {
      setOnoFlash((curr) => (curr === label ? null : curr));
    }, 1500);
  }, []);

  const applyPlayCard = useCallback(
    (playerIdx: number, card: OnoCard, chosenColor?: CardColor) => {
      setGame((prev) => {
        const players = prev.players.map((p, idx) =>
          idx === playerIdx
            ? { ...p, hand: p.hand.filter((c) => c.id !== card.id) }
            : { ...p }
        );
        const actor = players[playerIdx];
        const nextColor: CardColor =
          card.color === 'wild' ? chosenColor || 'red' : card.color;
        let nextState: InitialGameState = {
          ...prev,
          players,
          discardPile: [...prev.discardPile, card],
          activeColor: nextColor,
        };

        // Check win
        if (actor.hand.length === 0) {
          setWinnerId(actor.id);
          setStatusNote(
            actor.isHuman
              ? tr('مبروك! فزت بجولة ONO 🎉', 'Congratulations! You won ONO!')
              : tr(`فاز ${actor.nameAr} بهذه الجولة!`, `${actor.nameEn} won this round!`)
          );
          return nextState;
        }

        // Bot shouts ONO automatically
        if (!actor.isHuman && actor.hand.length === 1) {
          actor.calledOno = true;
          flashOno(`${language === 'en' ? actor.nameEn : actor.nameAr}: ONO!`);
          playSound('ono');
        } else if (actor.isHuman && actor.hand.length > 1) {
          actor.calledOno = false;
        }

        // Turn & action effects
        const n = players.length;
        let direction = prev.direction;
        let step = 1;
        let actionMsg = '';

        if (card.value === 'reverse') {
          direction = (direction * -1) as 1 | -1;
          if (n === 2) {
            step = 2; // In 2-player game Reverse acts like Skip
            actionMsg = tr('عكس الاتجاه — يتكرر الدور!', 'Reverse — plays again!');
          } else {
            actionMsg = tr('تم عكس اتجاه اللعب!', 'Direction reversed!');
          }
          playSound('action');
        } else if (card.value === 'skip') {
          step = 2;
          const skippedIdx = (playerIdx + direction + n) % n;
          actionMsg = tr(
            `تخطي دور ${players[skippedIdx].nameAr}!`,
            `Skipped ${players[skippedIdx].nameEn}!`
          );
          playSound('action');
        } else if (card.value === 'draw2') {
          const targetIdx = (playerIdx + direction + n) % n;
          const pulled = drawCardsFromPile(nextState, 2);
          nextState.drawPile = pulled.drawPile;
          nextState.discardPile = pulled.discardPile;
          players[targetIdx].hand = [...players[targetIdx].hand, ...pulled.drawn];
          players[targetIdx].calledOno = false;
          step = 2;
          actionMsg = tr(
            `${players[targetIdx].nameAr} سحب ورقتين وتُخطِّي دوره!`,
            `${players[targetIdx].nameEn} drew 2 cards and was skipped!`
          );
          playSound('action');
        } else if (card.value === 'wild4') {
          const targetIdx = (playerIdx + direction + n) % n;
          const pulled = drawCardsFromPile(nextState, 4);
          nextState.drawPile = pulled.drawPile;
          nextState.discardPile = pulled.discardPile;
          players[targetIdx].hand = [...players[targetIdx].hand, ...pulled.drawn];
          players[targetIdx].calledOno = false;
          step = 2;
          actionMsg = tr(
            `تغيير اللون إلى ${COLOR_STYLES[nextColor].nameAr} + 4 أوراق على ${players[targetIdx].nameAr}!`,
            `Color changed to ${COLOR_STYLES[nextColor].nameEn} +4 to ${players[targetIdx].nameEn}!`
          );
          playSound('action');
        } else if (card.value === 'wild') {
          actionMsg = tr(
            `تم تغيير اللون إلى ${COLOR_STYLES[nextColor].nameAr}`,
            `Color changed to ${COLOR_STYLES[nextColor].nameEn}`
          );
          playSound('action');
        } else {
          playSound('card');
        }

        const nextTurn = (playerIdx + direction * step + n * 4) % n;
        if (actionMsg) setStatusNote(actionMsg);
        else {
          const nxt = players[nextTurn];
          setStatusNote(
            nxt.isHuman
              ? tr('دورك الآن — اختر ورقة مطابقة أو اسحب', 'Your turn — play a matching card or draw')
              : tr(`دور ${nxt.nameAr}...`, `${nxt.nameEn}'s turn...`)
          );
        }

        return {
          ...nextState,
          direction,
          turnIndex: nextTurn,
        };
      });
      setDrawnCardId(null);
      setPendingWildCard(null);
    },
    [drawCardsFromPile, flashOno, language, playSound, tr]
  );

  // Record game result once
  useEffect(() => {
    if (!winnerId || recordedRef.current) return;
    recordedRef.current = true;
    const won = winnerId === 'human';
    setStats((prev) => {
      const nextStreak = won ? prev.streak + 1 : 0;
      const next: OnoStats = {
        wins: prev.wins + (won ? 1 : 0),
        losses: prev.losses + (won ? 0 : 1),
        streak: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
      };
      saveStats(next);
      return next;
    });
    playSound(won ? 'win' : 'lose');
  }, [winnerId, playSound]);

  // Bot turn logic
  useEffect(() => {
    if (winnerId || !currentPlayer || currentPlayer.isHuman) return;

    const timer = window.setTimeout(() => {
      // Gently penalize human if they forgot to call ONO with 1 card left
      if (human.hand.length === 1 && !human.calledOno) {
        setGame((prev) => {
          const h = prev.players[0];
          if (h.hand.length !== 1 || h.calledOno) return prev;
          const pulled = drawCardsFromPile(prev, 2);
          const updatedPlayers = prev.players.map((p, idx) =>
            idx === 0 ? { ...p, hand: [...p.hand, ...pulled.drawn], calledOno: false } : p
          );
          setStatusNote(
            tr('نسيت الضغط على ONO! سحبت ورقتين عقوبة', 'Forgot to call ONO! Penalty: +2 cards')
          );
          return {
            ...prev,
            players: updatedPlayers,
            drawPile: pulled.drawPile,
            discardPile: pulled.discardPile,
          };
        });
      }

      const botIdx = game.turnIndex;
      const bot = game.players[botIdx];
      const top = game.discardPile[game.discardPile.length - 1];
      if (!bot || bot.isHuman || !top) return;

      const playable = bot.hand.filter((c) => canPlayCard(c, top, game.activeColor));
      if (playable.length === 0) {
        // Draw 1 card; play immediately if valid
        setGame((prev) => {
          const pulled = drawCardsFromPile(prev, 1);
          const drawn = pulled.drawn[0];
          const players = prev.players.map((p, i) =>
            i === botIdx ? { ...p, hand: [...p.hand, ...pulled.drawn], calledOno: false } : p
          );
          const n = players.length;
          const nextTurn = (botIdx + prev.direction + n) % n;
          playSound('draw');

          if (drawn && canPlayCard(drawn, top, prev.activeColor) && Math.random() < 0.75) {
            // Schedule immediate play on next tick
            window.setTimeout(() => {
              const colorChoice =
                drawn.color === 'wild' ? chooseBestColor(players[botIdx].hand) : undefined;
              applyPlayCard(botIdx, drawn, colorChoice);
            }, 320);
            setStatusNote(tr(`${bot.nameAr} سحب ورقة...`, `${bot.nameEn} drew a card...`));
            return { ...prev, players, drawPile: pulled.drawPile, discardPile: pulled.discardPile };
          }

          const nxt = players[nextTurn];
          setStatusNote(
            tr(
              `${bot.nameAr} سحب ورقة · دور ${nxt.nameAr}`,
              `${bot.nameEn} drew a card · ${nxt.nameEn}'s turn`
            )
          );
          return {
            ...prev,
            players,
            drawPile: pulled.drawPile,
            discardPile: pulled.discardPile,
            turnIndex: nextTurn,
          };
        });
        return;
      }

      // Pick best card based on difficulty
      let picked: OnoCard;
      if (difficulty === 'easy') {
        picked = playable[Math.floor(Math.random() * playable.length)];
      } else {
        const nextPlayerIdx = (botIdx + game.direction + game.players.length) % game.players.length;
        const nextPlayerCards = game.players[nextPlayerIdx]?.hand.length ?? 7;

        const scoreCard = (c: OnoCard): number => {
          let s = 0;
          if (c.color !== 'wild') s += 10;
          if (c.value === 'draw2' || c.value === 'skip' || c.value === 'reverse') {
            s += difficulty === 'hard' && nextPlayerCards <= 2 ? 25 : 8;
          }
          if (c.value === 'wild4') {
            s += difficulty === 'hard' && nextPlayerCards <= 2 ? 28 : playable.length === 1 ? 5 : -4;
          }
          if (c.value === 'wild') s += playable.length === 1 ? 4 : -2;
          return s;
        };
        picked = [...playable].sort((a, b) => scoreCard(b) - scoreCard(a))[0];
      }

      const chosenColor = picked.color === 'wild' ? chooseBestColor(bot.hand) : undefined;
      applyPlayCard(botIdx, picked, chosenColor);
    }, human.hand.length === 1 && !human.calledOno ? 1700 : 850);

    return () => window.clearTimeout(timer);
  }, [
    winnerId,
    currentPlayer,
    game.turnIndex,
    game.players,
    game.discardPile,
    game.activeColor,
    game.direction,
    human.hand.length,
    human.calledOno,
    difficulty,
    drawCardsFromPile,
    applyPlayCard,
    playSound,
    tr,
  ]);

  const startNewGame = useCallback(
    (size: TableSize = tableSize) => {
      recordedRef.current = false;
      setWinnerId(null);
      setPendingWildCard(null);
      setDrawnCardId(null);
      setSharedWin(false);
      setGame(createInitialGame(size));
      setStatusNote(tr('دورك الآن — اختر ورقة مطابقة أو اسحب من الكومة', 'Your turn — play a matching card or draw'));
    },
    [tableSize, tr]
  );

  const handlePlayHumanCard = (card: OnoCard) => {
    if (!isHumanTurn || pendingWildCard) return;
    if (!canPlayCard(card, topCard, game.activeColor)) return;
    if (drawnCardId && card.id !== drawnCardId) return;

    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }
    applyPlayCard(0, card);
  };

  const handleHumanDraw = () => {
    if (!isHumanTurn || pendingWildCard || drawnCardId) return;
    const pulled = drawCardsFromPile(game, 1);
    const drawn = pulled.drawn[0];
    if (!drawn) return;
    playSound('draw');

    const playableNow = canPlayCard(drawn, topCard, game.activeColor);
    setGame((prev) => {
      const players = prev.players.map((p, idx) =>
        idx === 0 ? { ...p, hand: [...p.hand, drawn], calledOno: false } : p
      );
      if (playableNow) {
        return { ...prev, players, drawPile: pulled.drawPile, discardPile: pulled.discardPile };
      }
      const nextTurn = (0 + prev.direction + players.length) % players.length;
      return {
        ...prev,
        players,
        drawPile: pulled.drawPile,
        discardPile: pulled.discardPile,
        turnIndex: nextTurn,
      };
    });

    if (playableNow) {
      setDrawnCardId(drawn.id);
      setStatusNote(
        tr('سحبت ورقة صالحة! العبها الآن أو اضغط تمرير الدور', 'Drew a playable card! Play it or pass turn')
      );
    } else {
      setStatusNote(tr('الورقة المسحوبة غير مطابقة — انتقل الدور', 'No match — turn passed'));
    }
  };

  const handleHumanPass = () => {
    if (!isHumanTurn || !drawnCardId) return;
    setDrawnCardId(null);
    setGame((prev) => {
      const nextTurn = (0 + prev.direction + prev.players.length) % prev.players.length;
      return { ...prev, turnIndex: nextTurn };
    });
    setStatusNote(tr('تم تمرير الدور', 'Turn passed'));
  };

  const handleCallOno = () => {
    if (human.hand.length > 2 || human.calledOno || winnerId) return;
    setGame((prev) => ({
      ...prev,
      players: prev.players.map((p, idx) => (idx === 0 ? { ...p, calledOno: true } : p)),
    }));
    flashOno('ONO!');
    playSound('ono');
    onNotify?.(tr('ONO! ممتاز، أعلنت قبل آخر ورقة', 'ONO! Called safely'));
  };

  const handleResetStats = () => {
    const empty: OnoStats = { wins: 0, losses: 0, streak: 0, bestStreak: 0 };
    setStats(empty);
    saveStats(empty);
    onNotify?.(tr('تم تصفير سجل نتائج ONO', 'ONO scoreboard reset'));
  };

  const handleShare = () => {
    if (!onShareVictory || winnerId !== 'human' || sharedWin) return;
    setSharedWin(true);
    onShareVictory(
      language === 'en'
        ? `Won a match of ONO card game on inwhatgrap! Wins: ${stats.wins} · Best streak: ${stats.bestStreak}.`
        : `حققت فوزاً في لعبة أوراق ONO على inwhatgrap! عدد الانتصارات: ${stats.wins} · أفضل سلسلة: ${stats.bestStreak}.`
    );
  };

  const sortedHand = useMemo(() => {
    const order: Record<string, number> = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
    return [...human.hand].sort((a, b) => {
      if (order[a.color] !== order[b.color]) return order[a.color] - order[b.color];
      return a.value.localeCompare(b.value);
    });
  }, [human.hand]);

  const bots = game.players.slice(1);
  const showOnoButton = !winnerId && human.hand.length <= 2 && !human.calledOno;

  return (
    <div
      className={
        isFullscreen
          ? 'dark fixed inset-0 z-50 bg-slate-950 text-white overflow-y-auto p-2.5 sm:p-4 flex flex-col gap-3'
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
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setTableSize(2);
                  startNewGame(2);
                }}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  tableSize === 2
                    ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Bot className="w-4 h-4" />
                <span>{tr('1 ضد 1', '1 vs Bot')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTableSize(4);
                  startNewGame(4);
                }}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  tableSize === 4
                    ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{tr('4 لاعبين', '4 Players')}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl">
              {(['easy', 'medium', 'hard'] as GameDifficulty[]).map((diff) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => {
                    setDifficulty(diff);
                    startNewGame(tableSize);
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
              onClick={() => startNewGame(tableSize)}
              className="min-h-[36px] px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('توزيع جديد', 'New Deal')}</span>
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

        {/* Compact Scoreboard */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800 text-xs tabular-nums">
          <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-zinc-300">
            <span>
              {tr('الفوز:', 'Wins:')}{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">{stats.wins}</strong>
            </span>
            <span>·</span>
            <span>
              {tr('الخسارة:', 'Losses:')}{' '}
              <strong className="text-rose-600 dark:text-rose-400">{stats.losses}</strong>
            </span>
            <span>·</span>
            <span>
              {tr('أفضل سلسلة:', 'Best streak:')}{' '}
              <strong className="text-amber-600 dark:text-amber-400">{stats.bestStreak}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetStats}
            className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>{tr('تصفير', 'Reset')}</span>
          </button>
        </div>
      </div>

      {/* Main Card Table */}
      <div
        className={`relative bg-emerald-900 dark:bg-zinc-900 border border-emerald-800 dark:border-zinc-800 rounded-3xl p-4 sm:p-6 overflow-hidden text-white shadow-sm ${
          isFullscreen ? 'flex-1 flex flex-col justify-between gap-4 min-h-[420px]' : 'space-y-5'
        }`}
      >
        {/* ONO Call Flash */}
        {onoFlash && (
          <div className="pointer-events-none fixed sm:absolute inset-x-0 top-1/3 z-30 flex justify-center">
            <div className="px-6 py-2.5 rounded-2xl bg-amber-400 text-zinc-950 text-xl sm:text-2xl font-black shadow-xl animate-bounce">
              {onoFlash}
            </div>
          </div>
        )}

        {/* Opponents Row */}
        <div className={`grid gap-2.5 ${bots.length === 1 ? 'grid-cols-1 max-w-xs mx-auto' : 'grid-cols-3'}`}>
          {bots.map((b) => {
            const isActive = !winnerId && currentPlayer?.id === b.id;
            return (
              <div
                key={b.id}
                className={`rounded-2xl p-2.5 sm:p-3 border transition flex flex-col items-center gap-1.5 ${
                  isActive
                    ? 'bg-amber-400/20 border-amber-300 shadow-sm'
                    : 'bg-black/20 border-white/10'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold truncate max-w-full">
                  <Bot className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                  <span className="truncate">{language === 'en' ? b.nameEn : b.nameAr}</span>
                </div>
                <div className="flex items-center gap-1 text-[11px] tabular-nums text-emerald-100">
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    {b.hand.length} {tr('أوراق', 'cards')}
                  </span>
                  {b.hand.length === 1 && (
                    <span className="ms-1 px-1.5 py-0.5 rounded bg-amber-400 text-zinc-950 text-[10px] font-black">
                      ONO
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Center Deck & Active Discard Pile */}
        <div className="flex flex-col items-center gap-3.5 py-2">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-emerald-100 bg-black/25 px-3.5 py-1.5 rounded-full">
            <span>{statusNote || tr('دورك الآن', 'Your turn')}</span>
            {tableSize === 4 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-200">
                  <RefreshCw className={`w-3 h-3 ${game.direction === -1 ? '-scale-x-100' : ''}`} />
                  {game.direction === 1 ? tr('مع العقارب', 'CW') : tr('عكس العقارب', 'CCW')}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center justify-center gap-5 sm:gap-8">
            {/* Draw Pile */}
            <button
              type="button"
              disabled={!isHumanTurn || Boolean(drawnCardId) || Boolean(pendingWildCard)}
              onClick={handleHumanDraw}
              className={`w-24 h-36 sm:w-28 sm:h-40 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 transition shadow-lg ${
                isHumanTurn && !drawnCardId && !pendingWildCard
                  ? 'bg-zinc-900 border-amber-300 hover:scale-105 active:scale-95 cursor-pointer'
                  : 'bg-zinc-900/75 border-white/25 opacity-65 cursor-not-allowed'
              }`}
              aria-label={tr('سحب ورقة', 'Draw card')}
            >
              <span className="text-xl font-black tracking-wider text-rose-500">ONO</span>
              <span className="text-[11px] font-bold text-zinc-200">{tr('اسحب ورقة', 'Draw')}</span>
              <span className="text-[10px] text-zinc-400 tabular-nums">({game.drawPile.length})</span>
            </button>

            {/* Discard Top Card */}
            <div className="flex flex-col items-center gap-2">
              {topCard && <OnoCardFace card={topCard} large />}
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold shadow-xs ${activeColorMeta.badge}`}
              >
                {tr('اللون النشط:', 'Active:')}{' '}
                {language === 'en' ? activeColorMeta.nameEn : activeColorMeta.nameAr}
              </span>
            </div>
          </div>

          {/* Wild Color Picker */}
          {pendingWildCard && (
            <div className="bg-zinc-950/90 border border-white/20 rounded-2xl p-3.5 space-y-2.5 text-center shadow-xl">
              <p className="text-xs font-bold text-white">
                {tr('اختر اللون الجديد:', 'Choose the new color:')}
              </p>
              <div className="grid grid-cols-4 gap-2">
                {COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => applyPlayCard(0, pendingWildCard, col)}
                    className={`min-h-[42px] px-3 rounded-xl font-bold text-xs border-2 border-white/80 transition hover:scale-105 ${COLOR_STYLES[col].badge}`}
                  >
                    {language === 'en' ? COLOR_STYLES[col].nameEn : COLOR_STYLES[col].nameAr}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Round Over Banner */}
          {winnerId && (
            <div className="bg-white dark:bg-zinc-950 text-slate-900 dark:text-white border border-slate-200 dark:border-zinc-700 rounded-2xl p-4 flex flex-col items-center gap-3 shadow-xl max-w-sm w-full text-center">
              <Trophy className={`w-8 h-8 ${winnerId === 'human' ? 'text-amber-500' : 'text-slate-400'}`} />
              <p className="text-sm font-extrabold">
                {winnerId === 'human'
                  ? tr('فزت بالجولة! أحسنت 🎉', 'You won the round!')
                  : tr('فاز الخصم — جرّب جولة جديدة', 'Opponent won — try another round')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => startNewGame(tableSize)}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{tr('العب مجدداً', 'Play Again')}</span>
                </button>
                {onShareVictory && winnerId === 'human' && !sharedWin && (
                  <button
                    type="button"
                    onClick={handleShare}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Share2 className="w-4 h-4 text-emerald-600" />
                    <span>{tr('مشاركة', 'Share')}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Human Controls Row (ONO Button & Pass Turn) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span>
              {tr('أوراقك', 'Your hand')}{' '}
              <span className="tabular-nums text-amber-300">({human.hand.length})</span>
            </span>
            {human.calledOno && human.hand.length === 1 && (
              <span className="px-2 py-0.5 rounded bg-amber-400 text-zinc-950 text-[10px] font-black">
                ONO ✓
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {drawnCardId && isHumanTurn && (
              <button
                type="button"
                onClick={handleHumanPass}
                className="min-h-[38px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition"
              >
                {tr('تمرير الدور', 'Pass Turn')}
              </button>
            )}
            {showOnoButton && (
              <button
                type="button"
                onClick={handleCallOno}
                className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black tracking-wide shadow-md animate-pulse transition"
              >
                {tr('اضغط ONO!', 'Call ONO!')}
              </button>
            )}
          </div>
        </div>

        {/* Human Hand Cards */}
        <div className="flex items-end gap-2 sm:gap-2.5 overflow-x-auto pb-2 pt-3 px-1 min-h-[126px]">
          {sortedHand.map((card) => {
            const playable =
              isHumanTurn &&
              !pendingWildCard &&
              canPlayCard(card, topCard, game.activeColor) &&
              (!drawnCardId || card.id === drawnCardId);
            return (
              <OnoCardFace
                key={card.id}
                card={card}
                playable={playable}
                disabled={!playable}
                onClick={() => handlePlayHumanCard(card)}
              />
            );
          })}
        </div>
      </div>

      {/* Quick Rules */}
      {!isFullscreen && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 space-y-2">
          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
            {tr('قواعد لعبة ONO', 'ONO Rules')}
          </h3>
          <ul className="space-y-1 text-xs text-slate-600 dark:text-zinc-400 leading-relaxed list-disc list-inside">
            <li>
              {tr(
                'اطبق ورقة بنفس اللون أو نفس الرقم/الرمز الموجود أعلى الكومة، أو استخدم بطاقة ملونة.',
                'Match the top card by color or value/symbol, or play a Wild card.'
              )}
            </li>
            <li>
              {tr(
                'الأوراق المميزة: تخطي (⊘)، عكس الاتجاه (⇄)، +2، تغيير اللون، و+4.',
                'Action cards: Skip (⊘), Reverse (⇄), +2, Wild, and Wild +4.'
              )}
            </li>
            <li>
              {tr(
                'عندما يتبقى معك ورقتان أو ورقة واحدة اضغط زر ONO! قبل أن يلعب خصمك لتفادي عقوبة سحب ورقتين.',
                'Press ONO! when down to 1–2 cards before your opponent plays to avoid drawing 2 penalty cards.'
              )}
            </li>
          </ul>
        </div>
      )}
    </div>
  );
};
