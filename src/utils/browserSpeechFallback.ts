export type NarratorVoice = 'Kore' | 'Zephyr';

function pickEnglishFemaleVoice(voice: NarratorVoice): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = english.length > 0 ? english : voices;

  const femaleHints =
    voice === 'Zephyr'
      ? ['samantha', 'victoria', 'aria', 'zira', 'google uk english female', 'female', 'serena']
      : ['google us english', 'samantha', 'jenny', 'sonia', 'karen', 'moira', 'female', 'zira'];

  for (const hint of femaleHints) {
    const match = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (match) return match;
  }

  return pool.find((v) => v.lang.toLowerCase().startsWith('en-in')) ??
    pool.find((v) => v.lang.toLowerCase().startsWith('en-us')) ??
    pool[0] ??
    null;
}

export function isBrowserSpeechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function stopBrowserSpeech(): void {
  if (!isBrowserSpeechAvailable()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore browser synthesis cancellation errors
  }
}

export function speakWithBrowserFallback(params: {
  text: string;
  voice: NarratorVoice;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}): boolean {
  if (!isBrowserSpeechAvailable()) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(params.text);
    const chosen = pickEnglishFemaleVoice(params.voice);
    if (chosen) {
      utter.voice = chosen;
      utter.lang = chosen.lang;
    } else {
      utter.lang = 'en-US';
    }
    utter.rate = Math.max(0.85, Math.min(1.25, params.rate ?? 1));
    utter.pitch = params.voice === 'Zephyr' ? 1.06 : 1.0;
    utter.onstart = () => params.onStart?.();
    utter.onend = () => params.onEnd?.();
    utter.onerror = () => params.onError?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
