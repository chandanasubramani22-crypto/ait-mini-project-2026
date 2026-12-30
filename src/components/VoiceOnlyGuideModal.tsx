import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  speakWithBrowserFallback,
  stopBrowserSpeech,
} from '../utils/browserSpeechFallback';
import {
  AlertCircle,
  ArrowLeftRight,
  CornerUpLeft,
  CornerUpRight,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import {
  ENTRANCE_TO_TWO_WHEELER_SCENE,
  type PathwaySegmentMode,
} from '../data/pathwayScenes.ts';

interface VoiceOnlyGuideModalProps {
  initialMode?: PathwaySegmentMode;
  onClose: () => void;
  onOpenVideo?: (mode: PathwaySegmentMode) => void;
}

type NarratorVoice = 'Kore' | 'Zephyr';

export const VoiceOnlyGuideModal: React.FC<VoiceOnlyGuideModalProps> = ({
  initialMode = 'forward',
  onClose,
  onOpenVideo,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clipCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightRef = useRef<Map<string, Promise<string>>>(new Map());
  const ttsKeyMissingRef = useRef(false);
  const fallbackSessionRef = useRef(0);

  const [mode, setMode] = useState<PathwaySegmentMode>(initialMode);
  const [stepIndex, setStepIndex] = useState(0);
  const [voice, setVoice] = useState<NarratorVoice>('Kore');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const autoPlayNextRef = useRef(autoPlayNext);
  autoPlayNextRef.current = autoPlayNext;

  const cues = ENTRANCE_TO_TWO_WHEELER_SCENE.cuesByMode[mode];
  const currentCue = cues[Math.min(stepIndex, cues.length - 1)];

  useEffect(() => {
    const cache = clipCacheRef.current;
    return () => {
      fallbackSessionRef.current += 1;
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

  const fetchClip = useCallback(async (text: string, selectedVoice: NarratorVoice): Promise<string> => {
    const key = `${selectedVoice}:${text}`;
    const existing = clipCacheRef.current.get(key);
    if (existing) return existing;

    let pending = inFlightRef.current.get(key);
    if (!pending) {
      pending = (async () => {
        const res = await fetch('/api/narration/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voice: selectedVoice,
            style:
              'Warm, cheerful, clear young English female guide speaking at a relaxed, friendly pace',
          }),
        });
        if (!res.ok) {
          let msg = `Voice narration failed (${res.status}).`;
          try {
            const payload = (await res.json()) as { error?: string };
            if (payload.error) msg = payload.error;
          } catch {
            // ignore non-json
          }
          throw new Error(msg);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        clipCacheRef.current.set(key, url);
        return url;
      })().finally(() => {
        inFlightRef.current.delete(key);
      });
      inFlightRef.current.set(key, pending);
    }
    return pending;
  }, []);

  const playStep = useCallback(
    async (targetIdx: number, targetMode: PathwaySegmentMode, targetVoice: NarratorVoice) => {
      const list = ENTRANCE_TO_TWO_WHEELER_SCENE.cuesByMode[targetMode];
      const cue = list[targetIdx];
      if (!cue || !audioRef.current) return;

      const sessionId = ++fallbackSessionRef.current;
      stopBrowserSpeech();
      audioRef.current.pause();

      setStepIndex(targetIdx);
      setError(null);

      const useFallbackVoice = () => {
        const started = speakWithBrowserFallback({
          text: cue.speechText,
          voice: targetVoice,
          onStart: () => {
            if (fallbackSessionRef.current === sessionId) setIsPlaying(true);
          },
          onEnd: () => {
            if (fallbackSessionRef.current !== sessionId) return;
            if (autoPlayNextRef.current && targetIdx < list.length - 1) {
              void playStep(targetIdx + 1, targetMode, targetVoice);
            } else {
              setIsPlaying(false);
            }
          },
          onError: () => {
            if (fallbackSessionRef.current === sessionId) setIsPlaying(false);
          },
        });
        if (started) setIsPlaying(true);
        return started;
      };

      if (ttsKeyMissingRef.current) {
        if (!useFallbackVoice()) {
          setError('Voice narration is unavailable in this browser.');
          setIsPlaying(false);
        }
        return;
      }

      setIsLoading(true);
      try {
        const url = await fetchClip(cue.speechText, targetVoice);
        if (fallbackSessionRef.current !== sessionId) return;
        const el = audioRef.current;
        if (!el) return;
        el.src = url;
        el.currentTime = 0;
        await el.play();
        setIsPlaying(true);

        // Pre-fetch next step silently so playback transitions seamlessly
        const nextCue = list[targetIdx + 1];
        if (nextCue) {
          void fetchClip(nextCue.speechText, targetVoice).catch(() => {});
        }
      } catch (err) {
        if (fallbackSessionRef.current !== sessionId) return;
        const message = err instanceof Error ? err.message : 'Unable to play voice guide.';
        if (message.toLowerCase().includes('api key')) {
          ttsKeyMissingRef.current = true;
        }
        if (!useFallbackVoice()) {
          setError(message);
          setIsPlaying(false);
        }
      } finally {
        if (fallbackSessionRef.current === sessionId) setIsLoading(false);
      }
    },
    [fetchClip],
  );

  // Do NOT auto-play voice on open — wait for the user to press Play or tap a step
  const handleSelectMode = (nextMode: PathwaySegmentMode) => {
    fallbackSessionRef.current += 1;
    stopBrowserSpeech();
    setMode(nextMode);
    setStepIndex(0);
    setError(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setIsPlaying(false);
  };

  const handleTogglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      fallbackSessionRef.current += 1;
      stopBrowserSpeech();
      el.pause();
      setIsPlaying(false);
    } else if (!ttsKeyMissingRef.current && el.src && !el.ended) {
      void el.play().then(() => setIsPlaying(true)).catch(() => {
        void playStep(stepIndex, mode, voice);
      });
    } else {
      void playStep(stepIndex, mode, voice);
    }
  };

  const handleEnded = () => {
    if (autoPlayNext && stepIndex < cues.length - 1) {
      void playStep(stepIndex + 1, mode, voice);
    } else {
      setIsPlaying(false);
    }
  };

  const modeLabel =
    mode === 'reverse'
      ? 'Two-Wheeler Parking → Main Entrance Gate'
      : mode === 'path1'
        ? 'Path 1: Turn Left to Two-Wheeler Parking'
        : mode === 'junction1'
          ? 'Route 1: Main Entrance → Junction 1'
          : mode === 'polytechnic'
            ? 'Turn Right: Junction 1 → Polytechnic'
            : mode === 'entrance_polytechnic'
              ? 'Full Route: Entrance → Junction 1 → Polytechnic'
              : mode === 'aibm'
                ? 'Turn Right: Junction 1 → AIBM Block'
                : mode === 'entrance_aibm'
                  ? 'Full Route: Entrance → Junction 1 → AIBM Block'
                  : mode === 'staff_parking'
                    ? 'Turn Right: Junction 1 → Staff 4W Parking'
                    : mode === 'entrance_staff_parking'
                      ? 'Full Route: Entrance → Junction 1 → Staff 4W Parking'
                      : mode === 'd_block'
                        ? 'Turn Left: Junction 1 → D-Block'
                        : mode === 'entrance_d_block'
                          ? 'Full Route: Entrance → Junction 1 → D-Block'
                          : mode === 'bgs2'
                            ? 'Turn Left: Junction 1 → BGS Block II'
                            : mode === 'entrance_bgs2'
                              ? 'Full Route: Entrance → Junction 1 → BGS Block II'
                              : mode === 'e_block'
                                ? 'Junction 1 → Canteen → E-Block (B & C Inside)'
                                : mode === 'entrance_e_block'
                                  ? 'Full: Entrance → Canteen → E-Block (B & C Inside)'
                                  : mode === 'd_block_jct2'
                                    ? 'D-Block → Junction 2 (Opposite Canteen / E-Block)'
                                    : mode === 'jct2_a_block'
                                      ? 'Junction 2 (E-Block) → BGS Block I → A-Block'
                                      : mode === 'jct2_bgs1'
                                        ? 'Junction 2 → BGS Block I (AIML · HRD)'
                                        : mode === 'bgs1_library'
                                          ? 'BGS Block I → Central Library & Information Centre'
                                          : mode === 'bgs1_amphitheater'
                                            ? 'Roundabout (RA) → S.T.N Amphi Theatre'
                                            : mode === 'jct2_admin'
                                              ? 'Junction 2 → Administrative Block (Direct)'
                                              : mode === 'jct3_admin'
                                              ? 'Junction 3 (Boys Hostels) → Administrative Block'
                                              : mode === 'bgs1_jct3_hostel'
                                                ? 'BGS Block I → Library → Junction 3 (Boys Hostels)'
                                                : 'Main Entrance Gate → Two-Wheeler Parking';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Voice Only Route Guide"
      onClick={onClose}
    >
      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={handleEnded}
      />

      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-2 border-amber-400/70 bg-gradient-to-br from-[#0B1E3B] via-[#13294B] to-[#0E3F42] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/15 bg-slate-950/50 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 shadow-md">
              <Headphones className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Voice Only Guide · English Female Voice
              </div>
              <h3 className="text-sm font-bold text-white sm:text-base">{modeLabel}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice guide"
            className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Route Track Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/30 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectMode('forward')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'forward'
                  ? 'bg-[#1A73E8] text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              Entrance → 2-Wheelers
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('reverse')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'reverse'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <ArrowLeftRight className="h-3 w-3" />
              2-Wheelers → Entrance
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('path1')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'path1'
                  ? 'bg-amber-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              Path 1
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('junction1')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'junction1'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              Entrance → Junction 1
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('entrance_polytechnic')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'entrance_polytechnic'
                  ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                  : 'bg-white/10 text-amber-200 hover:bg-white/20'
              }`}
            >
              Entrance → Polytechnic (Full)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('polytechnic')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'polytechnic'
                  ? 'bg-purple-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <CornerUpRight className="h-3 w-3" />
              Junction 1 → Polytechnic
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('entrance_aibm')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'entrance_aibm'
                  ? 'bg-gradient-to-r from-teal-600 to-cyan-600 text-white'
                  : 'bg-white/10 text-teal-200 hover:bg-white/20'
              }`}
            >
              Entrance → AIBM (Full)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('aibm')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'aibm'
                  ? 'bg-teal-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <CornerUpRight className="h-3 w-3" />
              Junction 1 → AIBM
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('entrance_staff_parking')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'entrance_staff_parking'
                  ? 'bg-gradient-to-r from-sky-600 to-blue-600 text-white'
                  : 'bg-white/10 text-sky-200 hover:bg-white/20'
              }`}
            >
              Entrance → Staff 4W (Full)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('staff_parking')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'staff_parking'
                  ? 'bg-sky-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <CornerUpRight className="h-3 w-3" />
              Junction 1 → Staff 4W
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('entrance_d_block')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'entrance_d_block'
                  ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white'
                  : 'bg-white/10 text-rose-200 hover:bg-white/20'
              }`}
            >
              Entrance → D-Block (Full)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('d_block')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'd_block'
                  ? 'bg-pink-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              Junction 1 → D-Block
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('entrance_bgs2')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'entrance_bgs2'
                  ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950'
                  : 'bg-white/10 text-orange-200 hover:bg-white/20'
              }`}
            >
              Entrance → BGS Block II (Full)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('bgs2')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'bgs2'
                  ? 'bg-orange-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              Junction 1 → BGS Block II
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('entrance_e_block')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'entrance_e_block'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white'
                  : 'bg-white/10 text-emerald-200 hover:bg-white/20'
              }`}
            >
              Entrance → Canteen / E-Block (B/C)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('e_block')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                mode === 'e_block'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              Junction 1 → Canteen / E-Block (B/C)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('d_block_jct2')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'd_block_jct2'
                  ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950'
                  : 'bg-white/10 text-amber-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              D-Block → Junction 2
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('jct2_bgs1')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'jct2_bgs1'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white'
                  : 'bg-white/10 text-blue-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              Junction 2 → BGS Block I
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('bgs1_library')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'bgs1_library'
                  ? 'bg-gradient-to-r from-indigo-600 to-emerald-600 text-white'
                  : 'bg-white/10 text-indigo-200 hover:bg-white/20'
              }`}
            >
              <CornerUpRight className="h-3 w-3" />
              BGS Block I → Library
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('bgs1_amphitheater')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'bgs1_amphitheater'
                  ? 'bg-gradient-to-r from-rose-700 to-orange-600 text-white'
                  : 'bg-white/10 text-orange-200 hover:bg-white/20'
              }`}
            >
              <CornerUpRight className="h-3 w-3" />
              Roundabout (RA) → Amphitheatre
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('bgs1_jct3_hostel')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'bgs1_jct3_hostel'
                  ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white'
                  : 'bg-white/10 text-amber-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              Junction 3 → Boys Hostels
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('jct2_admin')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'jct2_admin'
                  ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white'
                  : 'bg-white/10 text-sky-200 hover:bg-white/20'
              }`}
            >
              <CornerUpRight className="h-3 w-3" />
              Junction 2 → Admin Block (Direct)
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('jct3_admin')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'jct3_admin'
                  ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white'
                  : 'bg-white/10 text-sky-200 hover:bg-white/20'
              }`}
            >
              <CornerUpRight className="h-3 w-3" />
              Junction 3 → Admin Block
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('jct2_a_block')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                mode === 'jct2_a_block'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
                  : 'bg-white/10 text-sky-200 hover:bg-white/20'
              }`}
            >
              <CornerUpLeft className="h-3 w-3" />
              Junction 2 (E-Block) → A-Block
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const nextVoice: NarratorVoice = voice === 'Kore' ? 'Zephyr' : 'Kore';
              setVoice(nextVoice);
              if (isPlaying) {
                void playStep(stepIndex, mode, nextVoice);
              } else if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current.src = '';
              }
            }}
            className="rounded-lg border border-amber-300/50 bg-slate-950/60 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-slate-900"
          >
            Voice: {voice}
          </button>
        </div>

        {/* Now Speaking Card */}
        <div className="p-5">
          <div className="rounded-2xl border border-amber-400/40 bg-slate-950/65 p-5 text-center shadow-inner">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Volume2 className="h-4 w-4" />
              {currentCue.chapter} of {cues.length} · {currentCue.title}
            </div>
            <p className="mt-2.5 text-base font-medium leading-relaxed text-white">
              &ldquo;{currentCue.speechText}&rdquo;
            </p>

            {/* Transport Controls */}
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={stepIndex === 0}
                onClick={() => void playStep(Math.max(0, stepIndex - 1), mode, voice)}
                aria-label="Previous step"
                className="rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20 disabled:opacity-35"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-amber-400 text-slate-950 shadow-lg transition hover:scale-105"
                aria-label={isPlaying ? 'Pause voice' : 'Play voice'}
              >
                {isLoading ? (
                  <Loader2 className="h-6 w-6 animate-spin text-white" />
                ) : isPlaying ? (
                  <Pause className="h-6 w-6 fill-current text-white" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6 fill-current text-white" />
                )}
              </button>
              <button
                type="button"
                disabled={stepIndex >= cues.length - 1}
                onClick={() => void playStep(Math.min(cues.length - 1, stepIndex + 1), mode, voice)}
                aria-label="Next step"
                className="rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20 disabled:opacity-35"
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void playStep(0, mode, voice)}
                aria-label="Replay from start"
                className="rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-[11px] text-amber-200/90">
              {isPlaying ? 'Speaking now' : 'Tap Play or any step below when you want to listen'}
            </p>
            <div className="mt-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-300">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={autoPlayNext}
                  onChange={(e) => setAutoPlayNext(e.target.checked)}
                  className="rounded border-slate-500 accent-amber-400"
                />
                Auto-play all steps
              </label>
            </div>

            {error && (
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-950/80 px-3 py-1.5 text-xs text-rose-200">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Clickable Step List */}
          <div className="mt-4 max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {cues.map((c, idx) => {
              const active = idx === stepIndex;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void playStep(idx, mode, voice)}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-white'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <div>
                    <div className="text-[11px] font-bold text-amber-300">
                      {c.chapter} · {c.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-200">{c.subtitle}</div>
                  </div>
                  <span className="mt-0.5 shrink-0">
                    {active && isPlaying ? (
                      <Volume2 className="h-4 w-4 text-amber-300" />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-slate-400" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {onOpenVideo && (
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.pause();
                  setIsPlaying(false);
                  onOpenVideo(mode);
                }}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Switch to Route Video
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
