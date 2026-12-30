import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  speakWithBrowserFallback,
  stopBrowserSpeech,
} from '../utils/browserSpeechFallback';
import {
  AlertCircle,
  ArrowUp,
  Box,
  ChevronDown,
  CornerUpLeft,
  CornerUpRight,
  Eye,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ENTRANCE_TO_TWO_WHEELER_SCENE,
  getRouteVideoPlaylist,
  type PathwayNarrationCue,
  type PathwaySegmentMode,
} from '../data/pathwayScenes.ts';
import {
  EntranceAnimated3DPlayer,
  type AnimatedCameraPreset,
} from './EntranceAnimated3DPlayer.tsx';

interface Entrance3DPathwayViewProps {
  initialMode?: PathwaySegmentMode;
  initialProgress?: number;
  startLabel?: string | null;
  autoStartVoice?: boolean;
  showIntroPoster?: boolean;
  onModeChange?: (mode: PathwaySegmentMode) => void;
  onSwitchToVoiceOnly?: (mode: PathwaySegmentMode) => void;
  onExitToMap?: () => void;
}

type NarratorVoice = 'Kore' | 'Zephyr';
type RenderMode = 'video' | 'animated' | 'animated3d';

const CAMERA_PRESET_LABELS: Record<AnimatedCameraPreset, string> = {
  walk: 'Forward',
  chase: 'Elevated',
  orbit: 'Overview',
};

function CueDirectionIcon({ cue }: { cue: PathwayNarrationCue }) {
  const combined = `${cue.title} ${cue.speechText}`.toLowerCase();
  if (combined.includes('turn left') || combined.includes('left turn') || combined.includes('bear left') || combined.includes('keep left')) {
    return <CornerUpLeft className="h-4 w-4 shrink-0 text-amber-300" />;
  }
  if (combined.includes('turn right') || combined.includes('right turn') || combined.includes('bear right') || combined.includes('keep right')) {
    return <CornerUpRight className="h-4 w-4 shrink-0 text-amber-300" />;
  }
  return <ArrowUp className="h-4 w-4 shrink-0 text-amber-300" />;
}

const ROUTE_OPTIONS: Array<{ mode: PathwaySegmentMode; label: string }> = [
  { mode: 'entrance_e_block', label: 'Entrance → Canteen / E-Block' },
  { mode: 'entrance_bgs2', label: 'Entrance → BGS Block II' },
  { mode: 'entrance_d_block', label: 'Entrance → D-Block' },
  { mode: 'entrance_staff_parking', label: 'Entrance → Staff 4W Parking' },
  { mode: 'entrance_aibm', label: 'Entrance → AIBM Block' },
  { mode: 'entrance_polytechnic', label: 'Entrance → Polytechnic' },
  { mode: 'forward', label: 'Entrance → 2-Wheelers' },
  { mode: 'reverse', label: '2-Wheelers → Entrance' },
  { mode: 'path1', label: 'Path 1: Parking Turn' },
  { mode: 'junction1', label: 'Entrance → Junction 1' },
  { mode: 'd_block', label: 'Junction 1 → D-Block' },
  { mode: 'bgs2', label: 'Junction 1 → BGS Block II' },
  { mode: 'e_block', label: 'Junction 1 → Canteen / E-Block' },
  { mode: 'polytechnic', label: 'Junction 1 → Polytechnic' },
  { mode: 'aibm', label: 'Junction 1 → AIBM' },
  { mode: 'staff_parking', label: 'Junction 1 → Staff 4W' },
  { mode: 'd_block_jct2', label: 'D-Block → Junction 2' },
  { mode: 'jct2_bgs1', label: 'Junction 2 → BGS Block I' },
  { mode: 'jct2_admin', label: 'Junction 2 → Admin (Direct)' },
  { mode: 'jct2_a_block', label: 'Junction 2 → A-Block' },
  { mode: 'bgs1_library', label: 'BGS Block I → Library' },
  { mode: 'bgs1_amphitheater', label: 'Roundabout → Amphitheatre' },
  { mode: 'bgs1_jct3_hostel', label: 'Junction 3 → Boys Hostels' },
  { mode: 'jct3_admin', label: 'Junction 3 → Admin Block' },
];

function getActiveCue(cues: PathwayNarrationCue[], progress: number): PathwayNarrationCue {
  let active = cues[0];
  for (const c of cues) {
    if (progress >= c.atProgress - 0.01) active = c;
  }
  return active;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const min = Math.floor(s / 60);
  const rem = s % 60;
  return `${min}:${rem.toString().padStart(2, '0')}`;
}

/**
 * Clean, cinema-first route video player showing only the unobstructed Original video,
 * Animated video, or 3D Walk scene. Voice control lives cleanly inside the slim bottom bar,
 * and extra route switching stays tucked inside a closed-by-default dropdown.
 */
export const Entrance3DPathwayView: React.FC<Entrance3DPathwayViewProps> = ({
  initialMode = 'forward',
  initialProgress = 0,
  startLabel = null,
  autoStartVoice = false,
  onModeChange,
  onExitToMap,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const seek3DRef = useRef<number | null>(null);
  const clipUrlCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightClipsRef = useRef<Map<string, Promise<string>>>(new Map());
  const lastSpokenCueKeyRef = useRef<string>('');
  const noticeTimerRef = useRef<number | null>(null);

  const [renderMode, setRenderMode] = useState<RenderMode>('animated');
  const [cameraPreset, setCameraPreset] = useState<AnimatedCameraPreset>('walk');
  const [mode, setMode] = useState<PathwaySegmentMode>(initialMode);
  const [walkStarted, setWalkStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    ENTRANCE_TO_TWO_WHEELER_SCENE.durationSecByMode[initialMode],
  );
  const [startToast, setStartToast] = useState<string | null>(null);
  const [routesOpen, setRoutesOpen] = useState(false);

  const [voiceEnabled, setVoiceEnabled] = useState(autoStartVoice);
  const [narratorVoice, setNarratorVoice] = useState<NarratorVoice>('Kore');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const ttsKeyMissingRef = useRef(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);
  const [clipIndex, setClipIndex] = useState(0);
  const pendingSeekSecRef = useRef<number | null>(null);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;
  const renderModeRef = useRef(renderMode);
  renderModeRef.current = renderMode;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;

  const playlist = useMemo(
    () =>
      renderMode === 'animated3d'
        ? []
        : getRouteVideoPlaylist(mode, renderMode === 'animated' ? 'animated' : 'video'),
    [mode, renderMode],
  );
  const safeClipIndex = playlist.length > 0 ? Math.min(clipIndex, playlist.length - 1) : 0;
  const activeClip = playlist[safeClipIndex] ?? null;
  const clipStartOffset = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < safeClipIndex; i++) {
      sum += playlist[i]?.durationSec ?? 0;
    }
    return sum;
  }, [playlist, safeClipIndex]);
  const totalPlaylistDuration = useMemo(
    () =>
      playlist.length > 0
        ? playlist.reduce((acc, c) => acc + c.durationSec, 0)
        : ENTRANCE_TO_TWO_WHEELER_SCENE.durationSecByMode[mode],
    [playlist, mode],
  );
  const videoUrl = activeClip?.url ?? ENTRANCE_TO_TWO_WHEELER_SCENE.videoUrlByMode[mode];
  const cues = ENTRANCE_TO_TWO_WHEELER_SCENE.cuesByMode[mode];
  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const activeCue = useMemo(() => getActiveCue(cues, progress), [cues, progress]);
  const activeCueIndex = useMemo(
    () => Math.max(0, cues.findIndex((c) => c.id === activeCue.id)),
    [cues, activeCue.id],
  );
  const currentRouteLabel =
    ROUTE_OPTIONS.find((r) => r.mode === mode)?.label ?? 'Campus Route';

  const resolveSeekTarget = useCallback(
    (globalSec: number) => {
      if (playlist.length === 0) return { idx: 0, localSec: Math.max(0, globalSec) };
      let remaining = Math.max(0, globalSec);
      for (let i = 0; i < playlist.length; i++) {
        const len = playlist[i].durationSec;
        if (remaining < len || i === playlist.length - 1) {
          return { idx: i, localSec: Math.max(0, Math.min(len - 0.1, remaining)) };
        }
        remaining -= len;
      }
      return { idx: 0, localSec: 0 };
    },
    [playlist],
  );

  useEffect(() => {
    const cache = clipUrlCacheRef.current;
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      stopBrowserSpeech();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, []);

  const fetchNarrationClipUrl = useCallback(
    async (text: string, voice: NarratorVoice): Promise<string> => {
      const key = `${voice}:${text}`;
      const cached = clipUrlCacheRef.current.get(key);
      if (cached) return cached;

      let pending = inFlightClipsRef.current.get(key);
      if (!pending) {
        pending = (async () => {
          const resp = await fetch('/api/narration/speak', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text,
              voice,
              style:
                'Calm, clear, natural young English female guide speaking smoothly without exaggeration',
            }),
          });
          if (!resp.ok) {
            let errMsg = `Voice narration failed (${resp.status}).`;
            try {
              const payload = (await resp.json()) as { error?: string };
              if (payload.error) errMsg = payload.error;
            } catch {
              // ignore non-json
            }
            throw new Error(errMsg);
          }
          const wavBlob = await resp.blob();
          const url = URL.createObjectURL(wavBlob);
          clipUrlCacheRef.current.set(key, url);
          return url;
        })().finally(() => {
          inFlightClipsRef.current.delete(key);
        });
        inFlightClipsRef.current.set(key, pending);
      }
      return pending;
    },
    [],
  );

  const stopAudio = useCallback(() => {
    stopBrowserSpeech();
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setIsSpeaking(false);
  }, []);

  const playCueVoice = useCallback(
    async (cue: PathwayNarrationCue, voice: NarratorVoice) => {
      const el = audioRef.current;
      if (!el) return;
      stopBrowserSpeech();
      setVoiceError(null);

      const useFallbackVoice = () => {
        const started = speakWithBrowserFallback({
          text: cue.speechText,
          voice,
          rate: speedRef.current,
          onStart: () => {
            setAutoplayBlocked(false);
            setIsSpeaking(true);
          },
          onEnd: () => setIsSpeaking(false),
          onError: () => setIsSpeaking(false),
        });
        if (started) {
          setIsSpeaking(true);
          setAutoplayBlocked(false);
          return true;
        }
        return false;
      };

      if (ttsKeyMissingRef.current) {
        if (!useFallbackVoice()) {
          setVoiceError('Voice narration is unavailable in this browser.');
          setIsSpeaking(false);
        }
        return;
      }

      setIsLoadingAudio(true);
      try {
        const url = await fetchNarrationClipUrl(cue.speechText, voice);
        if (!voiceEnabledRef.current || !isPlayingRef.current) {
          setIsLoadingAudio(false);
          return;
        }
        if (el.src !== url) el.src = url;
        el.currentTime = 0;
        el.playbackRate = Math.max(0.85, Math.min(1.25, speedRef.current));
        try {
          await el.play();
          setAutoplayBlocked(false);
          setIsSpeaking(true);
        } catch {
          setAutoplayBlocked(true);
          setIsSpeaking(false);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to play voice narration.';
        if (message.toLowerCase().includes('api key')) {
          ttsKeyMissingRef.current = true;
        }
        if (!useFallbackVoice()) {
          setVoiceError(message);
          setIsSpeaking(false);
        }
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [fetchNarrationClipUrl],
  );

  useEffect(() => {
    if (!voiceEnabled || !isPlaying) {
      stopBrowserSpeech();
      audioRef.current?.pause();
      setIsSpeaking(false);
      return;
    }
    const cueKey = `${mode}:${narratorVoice}:${activeCue.id}`;
    if (lastSpokenCueKeyRef.current === cueKey) return;
    lastSpokenCueKeyRef.current = cueKey;

    void playCueVoice(activeCue, narratorVoice);

    if (!ttsKeyMissingRef.current) {
      const nextCue = cues[activeCueIndex + 1];
      if (nextCue) {
        void fetchNarrationClipUrl(nextCue.speechText, narratorVoice).catch(() => {});
      }
    }
  }, [
    activeCue,
    activeCueIndex,
    cues,
    fetchNarrationClipUrl,
    isPlaying,
    mode,
    narratorVoice,
    playCueVoice,
    voiceEnabled,
  ]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
    if (audioRef.current) audioRef.current.playbackRate = Math.max(0.85, Math.min(1.25, speed));
  }, [speed]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const modeDur = totalPlaylistDuration;
    const startFrac =
      mode === initialMode ? Math.max(0, Math.min(0.95, initialProgress)) : 0;
    const targetSec = Math.round(modeDur * startFrac * 10) / 10;

    setVideoError(null);
    setIsBuffering(false);
    setWalkStarted(false);
    setIsPlaying(false);
    isPlayingRef.current = false;
    setCurrentTime(targetSec);
    currentTimeRef.current = targetSec;
    setDuration(modeDur);
    seek3DRef.current = targetSec;
    lastSpokenCueKeyRef.current = '';
    stopAudio();

    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    if (startFrac > 0.02 && startLabel) {
      setStartToast(`From ${startLabel}`);
      noticeTimerRef.current = window.setTimeout(() => setStartToast(null), 2000);
    } else {
      setStartToast(null);
    }

    if (renderModeRef.current !== 'animated3d') {
      const target = resolveSeekTarget(targetSec);
      setClipIndex(target.idx);
      pendingSeekSecRef.current = target.localSec;
      const vid = videoRef.current;
      if (vid && target.idx === safeClipIndex && vid.readyState >= 1) {
        vid.pause();
        vid.currentTime = Math.min(
          target.localSec,
          Math.max(0, (vid.duration || modeDur) - 0.5),
        );
        pendingSeekSecRef.current = null;
        vid.playbackRate = speedRef.current;
        vid.muted = true;
      }
    } else {
      setClipIndex(0);
      pendingSeekSecRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, initialMode, initialProgress, startLabel, stopAudio]);

  useEffect(() => {
    if (renderMode === 'animated3d') {
      setIsBuffering(false);
      return;
    }
    setVideoError(null);
    setIsBuffering(true);
    setDuration(totalPlaylistDuration);
    const target = resolveSeekTarget(currentTimeRef.current);
    setClipIndex(target.idx);
    pendingSeekSecRef.current = target.localSec;

    const vid = videoRef.current;
    if (vid && vid.readyState >= 1 && target.idx === safeClipIndex) {
      vid.playbackRate = speedRef.current;
      vid.muted = true;
      if (target.localSec > 0 && target.localSec < (vid.duration || Infinity)) {
        vid.currentTime = target.localSec;
      }
      pendingSeekSecRef.current = null;
      if (isPlayingRef.current) {
        void vid
          .play()
          .then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
          })
          .catch(() => setIsPlaying(false));
      } else {
        setIsBuffering(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderMode]);

  const handleSelectMode = (next: PathwaySegmentMode) => {
    setMode(next);
    setRoutesOpen(false);
    onModeChange?.(next);
  };

  const handleSwitchRenderMode = (next: RenderMode) => {
    if (next === renderMode) return;
    setVideoError(null);
    seek3DRef.current = next === 'animated3d' ? currentTime : null;
    setRenderMode(next);
    if (next === 'animated3d') {
      videoRef.current?.pause();
    }
  };

  const handleStartWalk = () => {
    setWalkStarted(true);
    setIsPlaying(true);
    isPlayingRef.current = true;
    if (renderMode === 'animated3d') {
      if (voiceEnabledRef.current) {
        lastSpokenCueKeyRef.current = `${mode}:${narratorVoice}:${activeCue.id}`;
        void playCueVoice(activeCue, narratorVoice);
      }
      return;
    }
    const vid = videoRef.current;
    if (vid) {
      vid.muted = true;
      vid.playbackRate = speedRef.current;
      void vid
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsBuffering(false);
          if (voiceEnabledRef.current) {
            lastSpokenCueKeyRef.current = `${mode}:${narratorVoice}:${activeCue.id}`;
            void playCueVoice(activeCue, narratorVoice);
          }
        })
        .catch(() => setIsPlaying(false));
    }
  };

  const handle3DTimeUpdate = useCallback((sec: number) => {
    setCurrentTime(sec);
  }, []);

  const handleTogglePlay = () => {
    if (!walkStarted) {
      handleStartWalk();
      return;
    }
    if (renderMode === 'animated3d') {
      const next = !isPlaying;
      setIsPlaying(next);
      if (!next) {
        audioRef.current?.pause();
        setIsSpeaking(false);
      } else if (voiceEnabledRef.current) {
        const el = audioRef.current;
        if (el && el.src && !el.ended) {
          void el
            .play()
            .then(() => {
              setAutoplayBlocked(false);
              setIsSpeaking(true);
            })
            .catch(() => setAutoplayBlocked(true));
        } else {
          lastSpokenCueKeyRef.current = `${mode}:${narratorVoice}:${activeCue.id}`;
          void playCueVoice(activeCue, narratorVoice);
        }
      }
      return;
    }

    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid
        .play()
        .then(() => {
          setIsPlaying(true);
          if (voiceEnabledRef.current) {
            const el = audioRef.current;
            if (el && el.src && !el.ended) {
              void el
                .play()
                .then(() => {
                  setAutoplayBlocked(false);
                  setIsSpeaking(true);
                })
                .catch(() => setAutoplayBlocked(true));
            } else {
              lastSpokenCueKeyRef.current = `${mode}:${narratorVoice}:${activeCue.id}`;
              void playCueVoice(activeCue, narratorVoice);
            }
          }
        })
        .catch(() => setIsPlaying(false));
    } else {
      vid.pause();
      audioRef.current?.pause();
      setIsPlaying(false);
      setIsSpeaking(false);
    }
  };

  const handleReplay = () => {
    setWalkStarted(true);
    setCurrentTime(0);
    currentTimeRef.current = 0;
    stopAudio();
    lastSpokenCueKeyRef.current = '';

    if (renderMode === 'animated3d') {
      seek3DRef.current = 0;
      setIsPlaying(true);
    } else {
      setClipIndex(0);
      pendingSeekSecRef.current = 0;
      const vid = videoRef.current;
      if (vid && safeClipIndex === 0) {
        vid.currentTime = 0;
        pendingSeekSecRef.current = null;
        void vid.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
    }

    if (voiceEnabledRef.current) {
      const firstCue = cues[0];
      lastSpokenCueKeyRef.current = `${mode}:${narratorVoice}:${firstCue.id}`;
      void playCueVoice(firstCue, narratorVoice);
    }
  };

  const handleToggleVoice = () => {
    const next = !voiceEnabled;
    voiceEnabledRef.current = next;
    setVoiceEnabled(next);
    setVoiceError(null);
    setAutoplayBlocked(false);
    if (!next) {
      stopAudio();
    } else if (isPlaying) {
      lastSpokenCueKeyRef.current = `${mode}:${narratorVoice}:${activeCue.id}`;
      void playCueVoice(activeCue, narratorVoice);
    }
  };

  const cycleSpeed = () => {
    setSpeed((prev) => (prev === 1 ? 1.25 : prev === 1.25 ? 0.75 : 1));
  };

  const handleNextJunction = () => {
    const nextCue = cues[activeCueIndex + 1] ?? cues[0];
    if (!nextCue) return;
    const targetSec = Math.max(0, Math.min(duration, nextCue.atProgress * duration));
    if (renderMode === 'animated3d') {
      seek3DRef.current = targetSec;
    } else {
      const target = resolveSeekTarget(targetSec);
      if (target.idx !== safeClipIndex) {
        setClipIndex(target.idx);
        pendingSeekSecRef.current = target.localSec;
      } else if (videoRef.current) {
        videoRef.current.currentTime = target.localSec;
        pendingSeekSecRef.current = null;
      }
    }
    currentTimeRef.current = targetSec;
    setCurrentTime(targetSec);
    lastSpokenCueKeyRef.current = '';
    setStartToast(nextCue.title);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setStartToast(null), 1800);
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-black text-white shadow-2xl">
      {/* Optional Voice Audio Track (video stays muted; voice plays only when toggled ON inside) */}
      <audio
        ref={audioRef}
        onPlay={() => setIsSpeaking(true)}
        onPause={() => setIsSpeaking(false)}
        onEnded={() => setIsSpeaking(false)}
        onError={() => {
          setIsSpeaking(false);
          setIsLoadingAudio(false);
        }}
      />

      {/* Full Unobstructed Video / 3D Walk Stage */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        {renderMode === 'animated3d' ? (
          <div className="relative h-full w-full">
            <EntranceAnimated3DPlayer
              mode={mode}
              isPlaying={isPlaying}
              speed={speed}
              durationSec={duration}
              seekTimeRef={seek3DRef}
              cameraPreset={cameraPreset}
              lookStyle="golden"
              onTimeUpdate={handle3DTimeUpdate}
            />
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              key={`${renderMode}:${videoUrl}`}
              src={videoUrl}
              muted
              loop={playlist.length <= 1}
              playsInline
              preload="auto"
              style={
                renderMode === 'animated'
                  ? {
                      filter: activeClip?.isColorGradeFallback
                        ? 'saturate(1.28) contrast(1.09) brightness(1.04) sepia(0.08)'
                        : 'saturate(1.18) contrast(1.06) brightness(1.03) sepia(0.04)',
                    }
                  : undefined
              }
              onLoadStart={() => {
                if (isPlayingRef.current) setIsBuffering(true);
              }}
              onWaiting={() => {
                if (isPlayingRef.current) setIsBuffering(true);
              }}
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                vid.muted = true;
                vid.playbackRate = speedRef.current;
                if (playlist.length <= 1 && Number.isFinite(vid.duration) && vid.duration > 0) {
                  setDuration(vid.duration);
                }
                const pending = pendingSeekSecRef.current;
                if (pending !== null && pending > 0 && pending < (vid.duration || Infinity)) {
                  vid.currentTime = pending;
                }
                pendingSeekSecRef.current = null;
              }}
              onCanPlay={(e) => {
                setIsBuffering(false);
                if (isPlayingRef.current) {
                  e.currentTarget.muted = true;
                  e.currentTarget.playbackRate = speedRef.current;
                  void e.currentTarget.play().catch(() => {});
                }
              }}
              onPlaying={() => {
                setIsBuffering(false);
                setIsPlaying(true);
              }}
              onTimeUpdate={(e) => {
                const globalSec = clipStartOffset + e.currentTarget.currentTime;
                currentTimeRef.current = globalSec;
                setCurrentTime(globalSec);
              }}
              onEnded={() => {
                if (playlist.length > 1) {
                  const nextIdx = (safeClipIndex + 1) % playlist.length;
                  setClipIndex(nextIdx);
                  pendingSeekSecRef.current = 0;
                  if (nextIdx === 0) {
                    setCurrentTime(0);
                    currentTimeRef.current = 0;
                    lastSpokenCueKeyRef.current = '';
                  }
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() => {
                setIsBuffering(false);
                setVideoError(
                  renderMode === 'animated'
                    ? 'Animated video unavailable for this route. Switch to Real Footage or 3D Glide.'
                    : 'Real footage unavailable for this route. Switch to Animated or 3D Glide.',
                );
              }}
              onClick={handleTogglePlay}
              className="h-full w-full cursor-pointer object-contain"
            />

            {isBuffering && !videoError && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/35">
                <Loader2 className="h-9 w-9 animate-spin text-amber-400" />
              </div>
            )}
          </>
        )}

        {/* Minimal frosted top-left direction cue synced to active route segment */}
        {!videoError && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 flex max-w-[78%] items-center gap-2 rounded-xl border border-white/15 bg-slate-950/78 px-3 py-1.5 shadow-lg">
            <CueDirectionIcon cue={activeCue} />
            <span className="truncate text-xs font-semibold text-white">
              {activeCue.title}
            </span>
          </div>
        )}

        {/* Clean Start Walk Gate — video & 3D glide only start once user taps Start Walk */}
        {!walkStarted && !videoError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/38 px-4 text-center">
            <button
              type="button"
              onClick={handleStartWalk}
              className="inline-flex min-h-[52px] items-center gap-2.5 rounded-full bg-amber-400 px-7 py-3 text-sm font-bold text-slate-950 shadow-2xl transition hover:bg-amber-300 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              Start Walk
            </button>
            <p className="mt-2.5 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-medium text-slate-100">
              {currentRouteLabel} · Press Start Walk when ready
            </p>
          </div>
        )}

        {/* Brief start-checkpoint pill (only shown for 2s when jumping to a junction) */}
        {startToast && !videoError && walkStarted && (
          <div className="pointer-events-none absolute top-14 left-1/2 z-20 -translate-x-1/2 rounded-full bg-slate-950/82 px-3.5 py-1 text-xs font-semibold text-amber-300 shadow-lg">
            {startToast}
          </div>
        )}

        {/* Subtle Voice Autoplay / Error Toast (only when user enabled Voice) */}
        {(autoplayBlocked || voiceError) && (
          <div className="absolute top-3 right-3 z-30 max-w-xs rounded-xl border border-amber-400/70 bg-slate-950/92 px-3 py-2 shadow-lg">
            {autoplayBlocked ? (
              <button
                type="button"
                onClick={() => {
                  setAutoplayBlocked(false);
                  voiceEnabledRef.current = true;
                  setVoiceEnabled(true);
                  lastSpokenCueKeyRef.current = `${mode}:${narratorVoice}:${activeCue.id}`;
                  void playCueVoice(activeCue, narratorVoice);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Tap to Start Voice
              </button>
            ) : (
              <div className="flex items-start gap-1.5 text-[11px] text-amber-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{voiceError}</span>
              </div>
            )}
          </div>
        )}

        {/* Fallback Error Overlay when a clip file cannot load */}
        {renderMode !== 'animated3d' && videoError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/92 p-6 text-center">
            <div className="max-w-sm space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4 text-xs text-slate-200">
              <p>{videoError}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {renderMode === 'animated' ? (
                  <button
                    type="button"
                    onClick={() => handleSwitchRenderMode('video')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-400"
                  >
                    <Video className="h-3.5 w-3.5" />
                    Real Footage
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSwitchRenderMode('animated')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Animated
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSwitchRenderMode('animated3d')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <Box className="h-3.5 w-3.5" />
                  3D Glide
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Single Slim Bottom Player Bar (Outside video — never covers frames!) */}
      <div className="relative flex flex-col gap-1.5 border-t border-white/10 bg-slate-950 px-3 py-2">
        {/* Timeline Scrubber */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400 text-slate-950 hover:bg-amber-300"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
          </button>
          <button
            type="button"
            onClick={handleReplay}
            aria-label="Replay"
            title="Replay"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {formatClock(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={currentTime}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (renderMode === 'animated3d') {
                seek3DRef.current = val;
              } else {
                const target = resolveSeekTarget(val);
                if (target.idx !== safeClipIndex) {
                  setClipIndex(target.idx);
                  pendingSeekSecRef.current = target.localSec;
                } else if (videoRef.current) {
                  videoRef.current.currentTime = target.localSec;
                  pendingSeekSecRef.current = null;
                }
              }
              currentTimeRef.current = val;
              setCurrentTime(val);
              lastSpokenCueKeyRef.current = '';
            }}
            className="h-1 flex-1 cursor-pointer accent-amber-400"
          />
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {formatClock(duration)}
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            title="Playback speed"
            className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            {speed}×
          </button>
        </div>

        {/* Single Clean Mode + Voice + Optional Route Selector Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Animated / Real Footage / 3D Glide */}
            <div className="inline-flex rounded-md border border-slate-700 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchRenderMode('animated')}
                title="Golden-hour animated route video"
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  renderMode === 'animated'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Animated
              </button>
              <button
                type="button"
                onClick={() => handleSwitchRenderMode('video')}
                title="Original campus video footage"
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  renderMode === 'video'
                    ? 'bg-sky-500 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Video className="h-3 w-3" />
                Real Footage
              </button>
              <button
                type="button"
                onClick={() => handleSwitchRenderMode('animated3d')}
                title="Clean forward 3D street glide"
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  renderMode === 'animated3d'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Box className="h-3 w-3" />
                3D Glide
              </button>
            </div>

            {renderMode === 'animated3d' && (
              <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-700 bg-slate-900 p-0.5">
                <Eye className="mx-1 h-3 w-3 text-emerald-300" />
                {(['walk', 'chase', 'orbit'] as AnimatedCameraPreset[]).map((cp) => (
                  <button
                    key={cp}
                    type="button"
                    onClick={() => setCameraPreset(cp)}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                      cameraPreset === cp
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {CAMERA_PRESET_LABELS[cp]}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleNextJunction}
              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-slate-800"
            >
              Next Junction
            </button>

            {onExitToMap && (
              <button
                type="button"
                onClick={onExitToMap}
                className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
              >
                Exit to 2D Map
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {/* Voice Option Cleanly Inside Player */}
            <button
              type="button"
              onClick={handleToggleVoice}
              title={voiceEnabled ? 'Turn voice off' : 'Turn voice on'}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                voiceEnabled
                  ? 'border-emerald-400 bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {isLoadingAudio ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : voiceEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{voiceEnabled ? 'Voice On' : 'Voice'}</span>
              {isSpeaking && !isLoadingAudio && (
                <span className="inline-flex h-2 items-end gap-0.5">
                  <span className="h-1 w-0.5 rounded-full bg-amber-300" />
                  <span className="h-2 w-0.5 rounded-full bg-white" />
                </span>
              )}
            </button>

            {voiceEnabled && (
              <button
                type="button"
                title="Switch voice"
                onClick={() => {
                  const nextVoice: NarratorVoice = narratorVoice === 'Kore' ? 'Zephyr' : 'Kore';
                  setNarratorVoice(nextVoice);
                  lastSpokenCueKeyRef.current = '';
                }}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-slate-800"
              >
                {narratorVoice}
              </button>
            )}

            {/* Compact Closed-by-Default Route Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setRoutesOpen((v) => !v)}
                className="inline-flex max-w-[160px] items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 sm:max-w-[200px]"
              >
                <span className="truncate">{currentRouteLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </button>

              {routesOpen && (
                <div className="absolute right-0 bottom-full z-40 mb-2 max-h-64 w-64 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 p-1 shadow-2xl">
                  {ROUTE_OPTIONS.map((opt) => (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => handleSelectMode(opt.mode)}
                      className={`flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                        mode === opt.mode
                          ? 'bg-amber-400 font-bold text-slate-950'
                          : 'text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
