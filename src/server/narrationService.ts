import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

// Audio TTS requires v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const CACHE_DIR = path.resolve('/tmp', 'ait-campus-tts-cache');
const DEFAULT_VOICE = 'Kore'; // Warm, clear English female narrator voice

export interface SynthesizeSpeechResult {
  wavBuffer: Buffer;
  cached: boolean;
  voice: string;
}

function getCacheFilePath(text: string, voice: string, style: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${voice}|${style}|${text}`)
    .digest('hex')
    .slice(0, 24);
  return path.join(CACHE_DIR, `${hash}.wav`);
}

// Keep in-flight generation deduplicated per clip key so simultaneous requests share one TTS call.
const inFlightMap = new Map<string, Promise<Buffer>>();

export async function synthesizeFemaleEnglishNarration(params: {
  text: string;
  voice?: string;
  style?: string;
}): Promise<SynthesizeSpeechResult> {
  const text = params.text.trim();
  if (!text) {
    throw new Error('Narration text is required.');
  }
  if (text.length > 600) {
    throw new Error('Narration text must be 600 characters or fewer.');
  }

  const voice = params.voice === 'Zephyr' ? 'Zephyr' : DEFAULT_VOICE;
  const style =
    params.style?.trim() ||
    'Warm, cheerful, clear young English female campus tour guide speaking at a relaxed, friendly pace';

  const cachePath = getCacheFilePath(text, voice, style);
  try {
    const existing = await fs.readFile(cachePath);
    if (existing.length > 44) {
      return { wavBuffer: existing, cached: true, voice };
    }
  } catch {
    // Cache miss — generate below
  }

  if (!process.env['GEMINI_API_KEY']) {
    throw new Error('Voice narration is unavailable because the API key is not configured.');
  }

  let promise = inFlightMap.get(cachePath);
  if (!promise) {
    promise = (async () => {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice,
            },
          ],
        },
        store: false,
      });

      const base64Audio = interaction.output_audio?.data;
      if (!base64Audio) {
        throw new Error('TTS service returned no audio data.');
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      await fs.mkdir(CACHE_DIR, { recursive: true });
      await fs.writeFile(cachePath, wavBuffer);
      return wavBuffer;
    })().finally(() => {
      inFlightMap.delete(cachePath);
    });

    inFlightMap.set(cachePath, promise);
  }

  const wavBuffer = await promise;
  return { wavBuffer, cached: false, voice };
}
