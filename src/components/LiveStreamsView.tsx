import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  Gamepad2,
  Heart,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  RefreshCw,
  Send,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { LiveStreamChatMessage, LiveStreamSnapshot, User } from '../types';
import { Avatar } from './Avatar';

export interface LiveWsIncomingEvent {
  type:
    | 'live:list'
    | 'live:started'
    | 'live:updated'
    | 'live:ended'
    | 'live:viewer_joined'
    | 'live:viewer_left'
    | 'live:signal'
    | 'live:chat'
    | 'live:like';
  stream?: LiveStreamSnapshot;
  streams?: LiveStreamSnapshot[];
  streamId?: string;
  viewerId?: string;
  fromUserId?: string;
  signal?: {
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  };
  message?: LiveStreamChatMessage;
  likeCount?: number;
}

interface LiveStreamsViewProps {
  me: User;
  users: User[];
  streams: LiveStreamSnapshot[];
  onSendLiveWs: (payload: Record<string, unknown>) => void;
  onRegisterLiveEventHandler: (fn: ((ev: LiveWsIncomingEvent) => void) | null) => void;
  onOpenProfile?: (userId: string) => void;
  onNotify?: (msg: string) => void;
  initialGamePreset?: string | null;
  onClearGamePreset?: () => void;
}

interface FloatingHeart {
  id: number;
  leftPct: number;
  color: string;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

const CATEGORIES = [
  { id: 'general', ar: 'عام', en: 'General' },
  { id: 'gaming', ar: 'ألعاب', en: 'Gaming' },
  { id: 'sports', ar: 'رياضة', en: 'Sports' },
  { id: 'culture', ar: 'ثقافة', en: 'Culture' },
  { id: 'news', ar: 'أخبار', en: 'News' },
] as const;

const GAME_PRESETS = [
  { id: 'chess', ar: 'الشطرنج', en: 'Chess' },
  { id: 'hockey', ar: 'هوكي الطاولة', en: 'Air Hockey' },
  { id: 'carrom', ar: 'كيرم', en: 'Carrom' },
  { id: 'ono', ar: 'ONO', en: 'ONO' },
  { id: 'xo', ar: 'XO', en: 'XO' },
  { id: 'other', ar: 'لعبة أخرى', en: 'Other Game' },
] as const;

const HEART_COLORS = ['#f43f5e', '#fb7185', '#f59e0b', '#ec4899', '#38bdf8'];

function formatElapsed(startedAt: number, nowMs: number): string {
  const sec = Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LiveStreamsView: React.FC<LiveStreamsViewProps> = ({
  me,
  users,
  streams,
  onSendLiveWs,
  onRegisterLiveEventHandler,
  onOpenProfile,
  onNotify,
  initialGamePreset,
  onClearGamePreset,
}) => {
  const { tr } = useLanguage();

  // Setup modal state
  const [showSetup, setShowSetup] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<string>('general');
  const [streamKindInput, setStreamKindInput] = useState<'camera' | 'game'>('camera');
  const [gameNameInput, setGameNameInput] = useState<string>('الشطرنج');
  const [activeStreamKind, setActiveStreamKind] = useState<'camera' | 'game'>('camera');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [startingStream, setStartingStream] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [screenReady, setScreenReady] = useState(false);

  // Active stream room state (either hosting or watching)
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [role, setRole] = useState<'host' | 'viewer' | null>(null);
  const [liveChat, setLiveChat] = useState<LiveStreamChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [viewerCount, setViewerCount] = useState(0);
  const [likeCount, setLikeCount] = useState(0);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);
  const [remoteMuted, setRemoteMuted] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const setupVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const extraStreamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const activeStreamIdRef = useRef<string | null>(null);
  const roleRef = useRef<'host' | 'viewer' | null>(null);
  const heartIdRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const sendWsRef = useRef(onSendLiveWs);
  useEffect(() => {
    sendWsRef.current = onSendLiveWs;
  }, [onSendLiveWs]);

  useEffect(() => {
    activeStreamIdRef.current = activeStreamId;
  }, [activeStreamId]);
  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  const activeStream = useMemo(
    () => streams.find((s) => s.id === activeStreamId) || null,
    [streams, activeStreamId]
  );

  // Sync counts from list updates
  useEffect(() => {
    if (!activeStream) return;
    setViewerCount(activeStream.viewerCount);
    setLikeCount((prev) => Math.max(prev, activeStream.likeCount));
  }, [activeStream]);

  // Live duration clock
  useEffect(() => {
    if (!activeStreamId) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [activeStreamId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [liveChat.length]);

  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) map.set(u.id, u);
    map.set(me.id, me);
    return map;
  }, [users, me]);

  const pushFloatingHeart = useCallback(() => {
    const id = ++heartIdRef.current;
    const color = HEART_COLORS[id % HEART_COLORS.length];
    const leftPct = 65 + Math.random() * 24;
    setFloatingHearts((prev) => [...prev.slice(-14), { id, leftPct, color }]);
    window.setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((h) => h.id !== id));
    }, 1900);
  }, []);

  const stopLocalMedia = useCallback(() => {
    extraStreamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    extraStreamsRef.current = [];
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (setupVideoRef.current) setupVideoRef.current.srcObject = null;
    setScreenReady(false);
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const pc of hostPeersRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    hostPeersRef.current.clear();
    if (viewerPeerRef.current) {
      try {
        viewerPeerRef.current.close();
      } catch {
        // ignore
      }
      viewerPeerRef.current = null;
    }
    pendingIceRef.current.clear();
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setRemoteConnected(false);
  }, []);

  // Attach local camera stream whenever setup modal or host room mounts
  useEffect(() => {
    if (showSetup && setupVideoRef.current && localStreamRef.current) {
      setupVideoRef.current.srcObject = localStreamRef.current;
      void setupVideoRef.current.play().catch(() => {});
    }
    if (role === 'host' && localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      void localVideoRef.current.play().catch(() => {});
    }
  }, [showSetup, role, activeStreamId]);

  const acquireCamera = useCallback(
    async (targetFacing: 'user' | 'environment'): Promise<MediaStream | null> => {
      setSetupError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setSetupError(
          tr(
            'المتصفح لا يدعم تشغيل الكاميرا والميكروفون للبث المباشر.',
            'Your browser does not support live camera/mic broadcasting.'
          )
        );
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: targetFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: true,
        });
        return stream;
      } catch {
        // Fallback to audio-only or simpler video constraints
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: targetFacing },
            audio: true,
          });
          return stream;
        } catch {
          setSetupError(
            tr(
              'تعذر الوصول إلى الكاميرا أو الميكروفون. يرجى منح الإذن ثم المحاولة مرة أخرى.',
              'Could not access camera or microphone. Please allow permission and try again.'
            )
          );
          return null;
        }
      }
    },
    [tr]
  );

  const acquireScreenCapture = useCallback(async (): Promise<MediaStream | null> => {
    setSetupError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setSetupError(
        tr(
          'متصفحك الحالي لا يدعم مشاركة الشاشة أو الألعاب مباشرة. جرّب فتح التطبيق من متصفح Chrome أو Edge على الكمبيوتر أو الأجهزة الداعمة.',
          'Your current browser does not support screen/game broadcasting. Please try Chrome or Edge on a supported device.'
        )
      );
      return null;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      });

      const outTracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];
      const screenAudioTracks = displayStream.getAudioTracks();
      let micStream: MediaStream | null = null;

      if (micEnabled && navigator.mediaDevices.getUserMedia) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          extraStreamsRef.current.push(micStream);
        } catch {
          micStream = null;
        }
      }

      if (screenAudioTracks.length > 0 && micStream && micStream.getAudioTracks().length > 0) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const dest = ctx.createMediaStreamDestination();
          ctx.createMediaStreamSource(new MediaStream(screenAudioTracks)).connect(dest);
          ctx.createMediaStreamSource(micStream).connect(dest);
          dest.stream.getAudioTracks().forEach((t) => {
            t.enabled = micEnabled;
            outTracks.push(t);
          });
        } catch {
          outTracks.push(...screenAudioTracks);
        }
      } else if (screenAudioTracks.length > 0) {
        outTracks.push(...screenAudioTracks);
      } else if (micStream) {
        micStream.getAudioTracks().forEach((t) => {
          t.enabled = micEnabled;
          outTracks.push(t);
        });
      }

      extraStreamsRef.current.push(displayStream);
      const combined = new MediaStream(outTracks);

      const primaryVideo = displayStream.getVideoTracks()[0];
      if (primaryVideo) {
        primaryVideo.addEventListener('ended', () => {
          if (roleRef.current === 'host' && activeStreamIdRef.current) {
            sendWsRef.current({ type: 'live:stop', streamId: activeStreamIdRef.current });
            closeAllPeers();
            stopLocalMedia();
            setActiveStreamId(null);
            setRole(null);
            setLiveChat([]);
            setViewerCount(0);
            setLikeCount(0);
            onNotify?.(tr('توقفت مشاركة الشاشة وانتهى البث.', 'Screen sharing stopped and broadcast ended.'));
          } else {
            stopLocalMedia();
          }
        });
      }

      setScreenReady(true);
      return combined;
    } catch {
      setSetupError(
        tr(
          'تم إلغاء اختيار الشاشة أو نافذة اللعبة. اضغط "اختيار شاشة اللعبة" للمحاولة مجدداً.',
          'Screen/game capture was cancelled. Click "Choose Game Screen" to try again.'
        )
      );
      return null;
    }
  }, [closeAllPeers, micEnabled, onNotify, stopLocalMedia, tr]);

  const handleChooseGameScreen = async () => {
    stopLocalMedia();
    const stream = await acquireScreenCapture();
    if (!stream) return;
    localStreamRef.current = stream;
    if (setupVideoRef.current) {
      setupVideoRef.current.srcObject = stream;
      void setupVideoRef.current.play().catch(() => {});
    }
  };

  const openSetupModal = useCallback(
    async (mode: 'camera' | 'game' = 'camera', presetGame?: string) => {
      setSetupError(null);
      setStreamKindInput(mode);
      if (mode === 'game') {
        const chosen = presetGame || gameNameInput || tr('الشطرنج', 'Chess');
        setGameNameInput(chosen);
        setCategoryInput('gaming');
        if (presetGame || !titleInput.trim()) {
          setTitleInput(tr(`بث مباشر: ${chosen}`, `Live Game: ${chosen}`));
        }
        setShowSetup(true);
        stopLocalMedia();
        return;
      }
      setShowSetup(true);
      stopLocalMedia();
      const stream = await acquireCamera(facingMode);
      if (stream) {
        localStreamRef.current = stream;
        if (setupVideoRef.current) {
          setupVideoRef.current.srcObject = stream;
          void setupVideoRef.current.play().catch(() => {});
        }
        stream.getAudioTracks().forEach((t) => {
          t.enabled = micEnabled;
        });
        stream.getVideoTracks().forEach((t) => {
          t.enabled = camEnabled;
        });
      }
    },
    [acquireCamera, camEnabled, facingMode, gameNameInput, micEnabled, stopLocalMedia, titleInput, tr]
  );

  // Open game broadcast setup directly when launched from GamesView
  useEffect(() => {
    if (!initialGamePreset) return;
    void openSetupModal('game', initialGamePreset);
    onClearGamePreset?.();
  }, [initialGamePreset, onClearGamePreset, openSetupModal]);

  const handleSwitchSetupKind = async (nextKind: 'camera' | 'game') => {
    if (nextKind === streamKindInput) return;
    setSetupError(null);
    setStreamKindInput(nextKind);
    stopLocalMedia();
    if (nextKind === 'game') {
      setCategoryInput('gaming');
      if (!titleInput.trim()) {
        setTitleInput(tr(`بث مباشر: ${gameNameInput}`, `Live Game: ${gameNameInput}`));
      }
      return;
    }
    const stream = await acquireCamera(facingMode);
    if (stream) {
      localStreamRef.current = stream;
      if (setupVideoRef.current) {
        setupVideoRef.current.srcObject = stream;
        void setupVideoRef.current.play().catch(() => {});
      }
      stream.getAudioTracks().forEach((t) => {
        t.enabled = micEnabled;
      });
      stream.getVideoTracks().forEach((t) => {
        t.enabled = camEnabled;
      });
    }
  };

  const closeSetupModal = () => {
    setShowSetup(false);
    setSetupError(null);
    if (roleRef.current !== 'host') {
      stopLocalMedia();
    }
  };

  const handleToggleMic = () => {
    setMicEnabled((prev) => {
      const next = !prev;
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
      return next;
    });
  };

  const handleToggleCam = () => {
    setCamEnabled((prev) => {
      const next = !prev;
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
      return next;
    });
  };

  const handleFlipCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    const oldStream = localStreamRef.current;
    const newStream = await acquireCamera(nextFacing);
    if (!newStream) return;

    newStream.getAudioTracks().forEach((t) => {
      t.enabled = micEnabled;
    });
    newStream.getVideoTracks().forEach((t) => {
      t.enabled = camEnabled;
    });

    const newVideoTrack = newStream.getVideoTracks()[0];
    const newAudioTrack = newStream.getAudioTracks()[0];

    // Live hot-swap video track across all connected viewer peer connections
    for (const pc of hostPeersRef.current.values()) {
      const senders = pc.getSenders();
      const vs = senders.find((s) => s.track?.kind === 'video');
      if (vs && newVideoTrack) {
        void vs.replaceTrack(newVideoTrack).catch(() => {});
      }
      const as = senders.find((s) => s.track?.kind === 'audio');
      if (as && newAudioTrack) {
        void as.replaceTrack(newAudioTrack).catch(() => {});
      }
    }

    oldStream?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = newStream;
    if (setupVideoRef.current) {
      setupVideoRef.current.srcObject = newStream;
      void setupVideoRef.current.play().catch(() => {});
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = newStream;
      void localVideoRef.current.play().catch(() => {});
    }
  };

  const handleStartBroadcast = async () => {
    if (startingStream) return;
    setSetupError(null);
    setStartingStream(true);
    if (!localStreamRef.current) {
      const stream =
        streamKindInput === 'game' ? await acquireScreenCapture() : await acquireCamera(facingMode);
      if (!stream) {
        setStartingStream(false);
        return;
      }
      localStreamRef.current = stream;
    }
    setActiveStreamKind(streamKindInput);
    sendWsRef.current({
      type: 'live:start',
      title:
        titleInput.trim() ||
        (streamKindInput === 'game'
          ? tr(`بث مباشر: ${gameNameInput}`, `Live Game: ${gameNameInput}`)
          : tr('بث مباشر الآن', 'Live Now')),
      category: streamKindInput === 'game' ? 'gaming' : categoryInput,
      streamKind: streamKindInput,
      gameName: streamKindInput === 'game' ? gameNameInput : undefined,
    });
  };

  const handleJoinStream = (stream: LiveStreamSnapshot) => {
    closeAllPeers();
    stopLocalMedia();
    setActiveStreamId(stream.id);
    setActiveStreamKind(stream.streamKind === 'game' ? 'game' : 'camera');
    setRole(stream.hostUserId === me.id ? 'host' : 'viewer');
    setLiveChat(stream.chat || []);
    setViewerCount(stream.viewerCount);
    setLikeCount(stream.likeCount);
    setRemoteConnected(false);
    sendWsRef.current({ type: 'live:join', streamId: stream.id });
  };

  const handleLeaveOrEnd = useCallback(() => {
    const sid = activeStreamIdRef.current;
    const currentRole = roleRef.current;
    if (sid) {
      if (currentRole === 'host') {
        sendWsRef.current({ type: 'live:stop', streamId: sid });
      } else {
        sendWsRef.current({ type: 'live:leave', streamId: sid });
      }
    }
    closeAllPeers();
    stopLocalMedia();
    setActiveStreamId(null);
    setRole(null);
    setLiveChat([]);
    setViewerCount(0);
    setLikeCount(0);
    setChatText('');
  }, [closeAllPeers, stopLocalMedia]);

  // Flush queued ICE candidates once remote description is ready
  const flushIce = useCallback(async (peerKey: string, pc: RTCPeerConnection) => {
    const queue = pendingIceRef.current.get(peerKey);
    if (!queue || queue.length === 0) return;
    pendingIceRef.current.delete(peerKey);
    for (const cand of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale candidate
      }
    }
  }, []);

  // Register WebSocket event handler for live broadcast signaling & updates
  useEffect(() => {
    const handler = async (ev: LiveWsIncomingEvent) => {
      if (ev.type === 'live:started' && ev.stream) {
        setStartingStream(false);
        setShowSetup(false);
        setActiveStreamId(ev.stream.id);
        setActiveStreamKind(ev.stream.streamKind === 'game' ? 'game' : 'camera');
        setRole('host');
        setLiveChat(ev.stream.chat || []);
        setViewerCount(0);
        setLikeCount(0);
        onNotify?.(tr('أنت الآن على الهواء مباشرة!', 'You are now LIVE!'));
        return;
      }

      if (ev.type === 'live:updated' && ev.stream && ev.stream.id === activeStreamIdRef.current) {
        setLiveChat(ev.stream.chat || []);
        setViewerCount(ev.stream.viewerCount);
        setLikeCount(ev.stream.likeCount);
        return;
      }

      if (ev.type === 'live:ended' && ev.streamId && ev.streamId === activeStreamIdRef.current) {
        closeAllPeers();
        stopLocalMedia();
        setActiveStreamId(null);
        setRole(null);
        setLiveChat([]);
        onNotify?.(tr('انتهى البث المباشر.', 'The live stream has ended.'));
        return;
      }

      if (ev.type === 'live:chat' && ev.streamId === activeStreamIdRef.current && ev.message) {
        const incomingMsg = ev.message;
        setLiveChat((prev) =>
          prev.some((m) => m.id === incomingMsg.id) ? prev : [...prev.slice(-79), incomingMsg]
        );
        return;
      }

      if (ev.type === 'live:like' && ev.streamId === activeStreamIdRef.current) {
        if (typeof ev.likeCount === 'number') setLikeCount(ev.likeCount);
        pushFloatingHeart();
        return;
      }

      // Host receives new viewer -> create peer connection & send WebRTC offer
      if (
        ev.type === 'live:viewer_joined' &&
        roleRef.current === 'host' &&
        ev.streamId === activeStreamIdRef.current &&
        ev.viewerId &&
        localStreamRef.current
      ) {
        const viewerId = ev.viewerId;
        const oldPc = hostPeersRef.current.get(viewerId);
        if (oldPc) {
          try {
            oldPc.close();
          } catch {
            // ignore
          }
        }
        const pc = new RTCPeerConnection(RTC_CONFIG);
        hostPeersRef.current.set(viewerId, pc);

        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });

        pc.onicecandidate = (iceEvent) => {
          if (iceEvent.candidate && activeStreamIdRef.current) {
            sendWsRef.current({
              type: 'live:signal',
              streamId: activeStreamIdRef.current,
              targetUserId: viewerId,
              signal: { candidate: iceEvent.candidate.toJSON() },
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            hostPeersRef.current.delete(viewerId);
          }
        };

        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (activeStreamIdRef.current) {
            sendWsRef.current({
              type: 'live:signal',
              streamId: activeStreamIdRef.current,
              targetUserId: viewerId,
              signal: { sdp: pc.localDescription?.toJSON() },
            });
          }
        } catch {
          hostPeersRef.current.delete(viewerId);
        }
        return;
      }

      // Host cleans up departing viewer's peer connection
      if (
        ev.type === 'live:viewer_left' &&
        roleRef.current === 'host' &&
        ev.streamId === activeStreamIdRef.current &&
        ev.viewerId
      ) {
        const pc = hostPeersRef.current.get(ev.viewerId);
        if (pc) {
          try {
            pc.close();
          } catch {
            // ignore
          }
          hostPeersRef.current.delete(ev.viewerId);
        }
        pendingIceRef.current.delete(ev.viewerId);
        return;
      }

      // WebRTC offer / answer / ICE relay
      if (
        ev.type === 'live:signal' &&
        ev.streamId === activeStreamIdRef.current &&
        ev.fromUserId &&
        ev.signal
      ) {
        const fromId = ev.fromUserId;
        const { sdp, candidate } = ev.signal;

        if (roleRef.current === 'host') {
          const pc = hostPeersRef.current.get(fromId);
          if (!pc) return;
          if (sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp)).catch(() => {});
            await flushIce(fromId, pc);
          } else if (candidate) {
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            } else {
              const q = pendingIceRef.current.get(fromId) || [];
              q.push(candidate);
              pendingIceRef.current.set(fromId, q);
            }
          }
        } else if (roleRef.current === 'viewer') {
          let pc = viewerPeerRef.current;
          if (sdp?.type === 'offer') {
            if (pc) {
              try {
                pc.close();
              } catch {
                // ignore
              }
            }
            pc = new RTCPeerConnection(RTC_CONFIG);
            viewerPeerRef.current = pc;

            pc.ontrack = (trackEv) => {
              const stream = trackEv.streams[0];
              if (remoteVideoRef.current && stream) {
                remoteVideoRef.current.srcObject = stream;
                remoteVideoRef.current
                  .play()
                  .then(() => setRemoteConnected(true))
                  .catch(() => {
                    // Autoplay policy fallback: start muted so video renders immediately
                    if (remoteVideoRef.current) {
                      remoteVideoRef.current.muted = true;
                      setRemoteMuted(true);
                      void remoteVideoRef.current.play().catch(() => {});
                      setRemoteConnected(true);
                    }
                  });
              }
            };

            pc.onicecandidate = (iceEvent) => {
              if (iceEvent.candidate && activeStreamIdRef.current) {
                sendWsRef.current({
                  type: 'live:signal',
                  streamId: activeStreamIdRef.current,
                  targetUserId: fromId,
                  signal: { candidate: iceEvent.candidate.toJSON() },
                });
              }
            };

            try {
              await pc.setRemoteDescription(new RTCSessionDescription(sdp));
              await flushIce('host', pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (activeStreamIdRef.current) {
                sendWsRef.current({
                  type: 'live:signal',
                  streamId: activeStreamIdRef.current,
                  targetUserId: fromId,
                  signal: { sdp: pc.localDescription?.toJSON() },
                });
              }
            } catch {
              // ignore signaling error
            }
          } else if (candidate && pc) {
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            } else {
              const q = pendingIceRef.current.get('host') || [];
              q.push(candidate);
              pendingIceRef.current.set('host', q);
            }
          }
        }
      }
    };

    onRegisterLiveEventHandler(handler);
    return () => {
      onRegisterLiveEventHandler(null);
    };
  }, [closeAllPeers, flushIce, onNotify, onRegisterLiveEventHandler, pushFloatingHeart, stopLocalMedia, tr]);

  // Cleanup camera & stream membership strictly on unmount
  useEffect(() => {
    return () => {
      const sid = activeStreamIdRef.current;
      const currentRole = roleRef.current;
      if (sid) {
        if (currentRole === 'host') {
          sendWsRef.current({ type: 'live:stop', streamId: sid });
        } else {
          sendWsRef.current({ type: 'live:leave', streamId: sid });
        }
      }
      closeAllPeers();
      stopLocalMedia();
    };
  }, [closeAllPeers, stopLocalMedia]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean || !activeStreamId) return;
    sendWsRef.current({ type: 'live:chat', streamId: activeStreamId, text: clean });
    setChatText('');
  };

  const handleSendLike = () => {
    if (!activeStreamId) return;
    sendWsRef.current({ type: 'live:like', streamId: activeStreamId });
  };

  const toggleRemoteMute = () => {
    const next = !remoteMuted;
    setRemoteMuted(next);
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = next;
      if (!next) void remoteVideoRef.current.play().catch(() => {});
    }
  };

  const catLabel = (catId: string) => {
    const found = CATEGORIES.find((c) => c.id === catId);
    return found ? tr(found.ar, found.en) : tr('عام', 'General');
  };

  // ACTIVE BROADCAST OR WATCH ROOM
  if (activeStreamId && role) {
    const hostUser = activeStream ? userMap.get(activeStream.hostUserId) : me;
    const isHost = role === 'host';

    return (
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Video Stage */}
          <div className="lg:col-span-8 relative rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800 aspect-[9/14] sm:aspect-[16/10] max-h-[78dvh] w-full mx-auto shadow-2xl">
            {isHost ? (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full ${
                  activeStreamKind === 'game' ? 'object-contain bg-black' : 'object-cover'
                } ${facingMode === 'user' && activeStreamKind === 'camera' ? 'scale-x-[-1]' : ''} ${
                  activeStreamKind === 'game' || camEnabled ? 'opacity-100' : 'opacity-0'
                }`}
              />
            ) : (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                muted={remoteMuted}
                className={`w-full h-full bg-black ${
                  activeStream?.streamKind === 'game' ? 'object-contain' : 'object-cover'
                }`}
              />
            )}

            {isHost && activeStreamKind === 'camera' && !camEnabled && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900 text-zinc-300 gap-2">
                <VideoOff className="w-10 h-10 text-zinc-500" />
                <p className="text-xs font-bold">{tr('الكاميرا متوقفة مؤقتاً', 'Camera paused')}</p>
              </div>
            )}

            {!isHost && !remoteConnected && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/90 text-white gap-3">
                <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
                <p className="text-sm font-bold">{tr('جاري الاتصال بالبث المباشر...', 'Connecting to live broadcast...')}</p>
              </div>
            )}

            {/* Floating Heart Reactions */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {floatingHearts.map((h) => (
                <Heart
                  key={h.id}
                  className="absolute bottom-16 w-7 h-7 fill-current animate-bounce drop-shadow-lg"
                  style={{ left: `${h.leftPct}%`, color: h.color }}
                />
              ))}
            </div>

            {/* Top Overlay Bar */}
            <div className="absolute top-3 inset-x-3 flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 bg-black/60 backdrop-blur-md border border-white/15 rounded-2xl px-2.5 py-1.5 min-w-0">
                <Avatar src={hostUser?.avatarUrl} name={hostUser?.fullName || tr('مذيع', 'Host')} size="xs" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {hostUser?.fullName || me.fullName}
                  </p>
                  <p className="text-[10px] text-zinc-300 truncate max-w-[160px] sm:max-w-[260px]">
                    {activeStream?.title || titleInput || tr('بث مباشر الآن', 'Live Now')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                {(activeStream?.streamKind === 'game' || (isHost && activeStreamKind === 'game')) && (
                  <span className="px-2.5 py-1 rounded-xl bg-indigo-600 text-white text-[11px] font-extrabold flex items-center gap-1 shadow">
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{activeStream?.gameName || gameNameInput || tr('ألعاب', 'Game')}</span>
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-xl bg-rose-600 text-white text-[11px] font-extrabold flex items-center gap-1 shadow">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span>{tr('مباشر', 'LIVE')}</span>
                  {activeStream?.startedAt && (
                    <span className="tabular-nums opacity-90 ms-0.5">
                      {formatElapsed(activeStream.startedAt, nowTick)}
                    </span>
                  )}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-black/60 backdrop-blur-md border border-white/15 text-white text-[11px] font-bold flex items-center gap-1 tabular-nums">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{viewerCount}</span>
                </span>
              </div>
            </div>

            {/* Bottom Stage Controls */}
            <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isHost ? (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleMic}
                      className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-md border transition ${
                        micEnabled
                          ? 'bg-black/60 border-white/20 text-white'
                          : 'bg-rose-600 border-rose-400 text-white'
                      }`}
                      title={micEnabled ? tr('كتم الميكروفون', 'Mute mic') : tr('تشغيل الميكروفون', 'Unmute mic')}
                    >
                      {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                    </button>
                    {activeStreamKind === 'camera' && (
                      <>
                        <button
                          type="button"
                          onClick={handleToggleCam}
                          className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-md border transition ${
                            camEnabled
                              ? 'bg-black/60 border-white/20 text-white'
                              : 'bg-rose-600 border-rose-400 text-white'
                          }`}
                          title={camEnabled ? tr('إيقاف الكاميرا', 'Hide camera') : tr('تشغيل الكاميرا', 'Show camera')}
                        >
                          {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={handleFlipCamera}
                          className="w-10 h-10 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center backdrop-blur-md"
                          title={tr('تبديل الكاميرا', 'Flip camera')}
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={toggleRemoteMute}
                    className={`min-h-[40px] px-3 rounded-full flex items-center gap-1.5 backdrop-blur-md border text-xs font-bold transition ${
                      remoteMuted
                        ? 'bg-amber-500 border-amber-300 text-zinc-950'
                        : 'bg-black/60 border-white/20 text-white'
                    }`}
                  >
                    {remoteMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    <span>{remoteMuted ? tr('تشغيل الصوت', 'Unmute') : tr('الصوت يعمل', 'Sound On')}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSendLike}
                  className="min-h-[40px] px-3 rounded-full bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg active:scale-95 transition"
                >
                  <Heart className="w-4 h-4 fill-white" />
                  <span className="tabular-nums">{likeCount}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLeaveOrEnd}
                  className="min-h-[40px] px-3.5 rounded-full bg-black/75 hover:bg-rose-700 border border-white/20 text-white text-xs font-extrabold flex items-center gap-1.5 transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{isHost ? tr('إنهاء البث', 'End Live') : tr('مغادرة', 'Leave')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Real-time Live Chat Panel */}
          <div className="lg:col-span-4 rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex flex-col max-h-[55dvh] lg:max-h-[78dvh] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <p className="text-sm font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-rose-500" />
                <span>{tr('دردشة البث المباشر', 'Live Chat')}</span>
              </p>
              <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400 tabular-nums">
                {viewerCount} {tr('مشاهد', 'watching')}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
              {liveChat.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-zinc-500 text-center py-8">
                  {tr('كن أول من يكتب تعليقاً في البث!', 'Be the first to comment in this live stream!')}
                </p>
              ) : (
                liveChat.map((m) => {
                  const sender = userMap.get(m.userId);
                  return (
                    <div key={m.id} className="flex items-start gap-2">
                      <Avatar
                        src={sender?.avatarUrl}
                        name={sender?.fullName || tr('عضو', 'Member')}
                        size="xs"
                        onClick={() => sender && onOpenProfile?.(sender.id)}
                      />
                      <div className="min-w-0 bg-slate-100 dark:bg-zinc-800 rounded-2xl px-3 py-1.5">
                        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 truncate">
                          {sender?.fullName || tr('عضو', 'Member')}
                        </p>
                        <p className="text-xs text-slate-800 dark:text-zinc-100 break-words">
                          {m.text}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-2.5 border-t border-slate-200 dark:border-zinc-800 flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={200}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={tr('اكتب تعليقاً مباشراً...', 'Write a live comment...')}
                className="flex-1 h-10 px-3 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <button
                type="submit"
                disabled={!chatText.trim()}
                className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-40 flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // LIVE LOBBY
  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      {/* Header Banner */}
      <section className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-rose-600/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Radio className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
              <span>{tr('البثوث المباشرة', 'Live Broadcasts')}</span>
              {streams.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold tabular-nums">
                  {streams.length}
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {tr(
                'ابدأ بثاً مباشراً بالكاميرا والصوت وتفاعل مع المشاهدين بالدردشة والقلوب الحية.',
                'Go live with video & audio and interact with viewers through real-time chat and likes.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void openSetupModal('game')}
            className="min-h-[44px] px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition"
          >
            <Gamepad2 className="w-4 h-4" />
            <span>{tr('بث لعبة', 'Stream Game')}</span>
          </button>
          <button
            type="button"
            onClick={() => void openSetupModal('camera')}
            className="min-h-[44px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
            <span>{tr('ابدأ بث مباشر', 'Go Live')}</span>
          </button>
        </div>
      </section>

      {/* Active Streams Grid */}
      {streams.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-10 text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-950/30 text-rose-500 flex items-center justify-center mx-auto">
            <Camera className="w-8 h-8" />
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <p className="text-base font-bold">
              {tr('لا يوجد بث مباشر حالياً', 'No one is live right now')}
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
              {tr(
                'كن أول من يطلق بثاً مباشراً بالكاميرا أو يشارك بثاً لألعاب التطبيق مع الأصدقاء!',
                'Be the first to go live with your camera or broadcast in-app games to friends!'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void openSetupModal('camera')}
              className="min-h-[44px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-2"
            >
              <Radio className="w-4 h-4" />
              <span>{tr('ابدأ أول بث مباشر', 'Start the First Live')}</span>
            </button>
            <button
              type="button"
              onClick={() => void openSetupModal('game')}
              className="min-h-[44px] px-5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-2"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>{tr('بث الألعاب والشاشة', 'Stream Game / Screen')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {streams.map((st) => {
            const host = userMap.get(st.hostUserId);
            const isGame = st.streamKind === 'game';
            return (
              <div
                key={st.id}
                className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden flex flex-col justify-between shadow-sm hover:border-rose-400/60 transition"
              >
                <div
                  className={`relative h-44 p-4 flex flex-col justify-between ${
                    isGame
                      ? 'bg-gradient-to-br from-indigo-950 via-zinc-900 to-slate-950'
                      : 'bg-gradient-to-br from-rose-950 via-zinc-900 to-slate-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-xl bg-rose-600 text-white text-[11px] font-extrabold flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                        <span>{tr('مباشر', 'LIVE')}</span>
                      </span>
                      {isGame && (
                        <span className="px-2 py-1 rounded-xl bg-indigo-600 text-white text-[11px] font-extrabold flex items-center gap-1">
                          <Gamepad2 className="w-3.5 h-3.5" />
                          <span>{st.gameName || tr('ألعاب', 'Game')}</span>
                        </span>
                      )}
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-black/50 text-white text-[11px] font-bold">
                      {catLabel(st.category)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <Avatar
                      src={host?.avatarUrl}
                      name={host?.fullName || tr('مذيع', 'Host')}
                      size="md"
                    />
                    <div className="min-w-0 text-white">
                      <p className="text-sm font-extrabold truncate">{st.title}</p>
                      <p className="text-xs text-zinc-300 truncate">
                        {host?.fullName || tr('عضو', 'Member')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-zinc-400 font-semibold tabular-nums">
                    <span className="flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      {st.viewerCount}
                    </span>
                    <span className="flex items-center gap-1">
                      <Heart className="w-3.5 h-3.5 text-rose-500" />
                      {st.likeCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleJoinStream(st)}
                    className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold"
                  >
                    {tr('مشاهدة', 'Watch')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Go Live Setup Modal */}
      {showSetup && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold flex items-center gap-2">
                <Radio className="w-4 h-4 text-rose-600" />
                <span>{tr('إعداد البث المباشر', 'Setup Live Broadcast')}</span>
              </h3>
              <button
                type="button"
                onClick={closeSetupModal}
                className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 max-h-[82dvh] overflow-y-auto">
              {/* Broadcast Mode Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-zinc-800 rounded-2xl">
                <button
                  type="button"
                  onClick={() => void handleSwitchSetupKind('camera')}
                  className={`min-h-[38px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                    streamKindInput === 'camera'
                      ? 'bg-white dark:bg-zinc-900 text-rose-600 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Camera className="w-4 h-4" />
                  <span>{tr('كاميرا وصوت', 'Camera')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchSetupKind('game')}
                  className={`min-h-[38px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                    streamKindInput === 'game'
                      ? 'bg-white dark:bg-zinc-900 text-indigo-600 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>{tr('بث الألعاب والشاشة', 'Game / Screen')}</span>
                </button>
              </div>

              {/* Preview Stage */}
              <div className="relative rounded-2xl overflow-hidden bg-zinc-950 aspect-[16/10] border border-zinc-800">
                <video
                  ref={setupVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full ${
                    streamKindInput === 'game' ? 'object-contain bg-black' : 'object-cover'
                  } ${facingMode === 'user' && streamKindInput === 'camera' ? 'scale-x-[-1]' : ''} ${
                    (streamKindInput === 'camera' && camEnabled) || (streamKindInput === 'game' && screenReady)
                      ? 'opacity-100'
                      : 'opacity-0'
                  }`}
                />

                {streamKindInput === 'camera' && !camEnabled && (
                  <div className="absolute inset-0 flex items-center justify-center text-zinc-400 text-xs font-bold gap-2">
                    <VideoOff className="w-5 h-5" />
                    <span>{tr('الكاميرا متوقفة', 'Camera off')}</span>
                  </div>
                )}

                {streamKindInput === 'game' && !screenReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center gap-2.5">
                    <MonitorUp className="w-9 h-9 text-indigo-400" />
                    <p className="text-xs font-bold text-zinc-200 max-w-[260px]">
                      {tr(
                        'اختر تبويب أو نافذة اللعبة لبدء مشاركتها مباشرة مع الصوت والتعليق.',
                        'Choose your game tab or screen to stream it live with audio and mic commentary.'
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleChooseGameScreen()}
                      className="min-h-[38px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                    >
                      <MonitorUp className="w-4 h-4" />
                      <span>{tr('اختيار شاشة اللعبة', 'Choose Game Screen')}</span>
                    </button>
                  </div>
                )}

                <div className="absolute bottom-2.5 inset-x-0 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                      micEnabled ? 'bg-black/65 border-white/20 text-white' : 'bg-rose-600 border-rose-400 text-white'
                    }`}
                    title={micEnabled ? tr('كتم الميكروفون', 'Mute mic') : tr('تشغيل الميكروفون', 'Unmute mic')}
                  >
                    {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  </button>
                  {streamKindInput === 'camera' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleToggleCam}
                        className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                          camEnabled ? 'bg-black/65 border-white/20 text-white' : 'bg-rose-600 border-rose-400 text-white'
                        }`}
                      >
                        {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={handleFlipCamera}
                        className="w-9 h-9 rounded-full bg-black/65 border border-white/20 text-white flex items-center justify-center"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    screenReady && (
                      <button
                        type="button"
                        onClick={() => void handleChooseGameScreen()}
                        className="h-9 px-3 rounded-full bg-black/65 border border-white/20 text-white text-[11px] font-bold flex items-center gap-1.5"
                      >
                        <MonitorUp className="w-3.5 h-3.5" />
                        <span>{tr('تغيير الشاشة', 'Change Screen')}</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {setupError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold leading-relaxed">
                  {setupError}
                </p>
              )}

              {streamKindInput === 'game' && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                    {tr('اختر اللعبة التي تريد بثها:', 'Select game to stream:')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {GAME_PRESETS.map((g) => {
                      const label = tr(g.ar, g.en);
                      const active = gameNameInput === g.ar || gameNameInput === g.en;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setGameNameInput(label);
                            setTitleInput(tr(`بث مباشر: ${label}`, `Live Game: ${label}`));
                          }}
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition ${
                            active
                              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300'
                              : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <input
                type="text"
                maxLength={80}
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder={tr('عنوان البث المباشر...', 'Live broadcast title...')}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />

              {streamKindInput === 'camera' && (
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryInput(cat.id)}
                      className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition ${
                        categoryInput === cat.id
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300'
                          : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      {tr(cat.ar, cat.en)}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={startingStream}
                onClick={handleStartBroadcast}
                className={`w-full min-h-[46px] rounded-2xl text-white text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50 ${
                  streamKindInput === 'game'
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {startingStream ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{tr('جاري بدء البث...', 'Starting live...')}</span>
                  </>
                ) : (
                  <>
                    {streamKindInput === 'game' ? <Gamepad2 className="w-4 h-4" /> : <Radio className="w-4 h-4" />}
                    <span>
                      {streamKindInput === 'game'
                        ? tr('ابدأ بث اللعبة الآن', 'Start Game Broadcast')
                        : tr('انطلق للبث المباشر', 'Start Broadcast')}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
