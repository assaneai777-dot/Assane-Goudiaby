import { apiFetch, createAudioFromBase64 } from "./api";

function latexToSpokenFrench(text: string): string {
  let out = text
    .replace(/\$\$/g, " ")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, " ")
    .replace(/(?<!\\)\$/g, " ");

  for (let i = 0; i < 3; i++) {
    out = out.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, " $1 sur $2 ");
  }

  return out
    .replace(/\\sqrt\{([^{}]+)\}/g, " racine carrée de $1 ")
    .replace(/\\overrightarrow\{([^{}]+)\}/g, " vecteur $1 ")
    .replace(/\\vec\{([^{}]+)\}/g, " vecteur $1 ")
    .replace(/\\begin\{cases\}|\\end\{cases\}/g, " ")
    .replace(/\\mathbb\{([A-Z])\}/g, " $1 ")
    .replace(/\\Delta/g, " delta ")
    .replace(/\\delta/g, " delta ")
    .replace(/\\pi/g, " pi ")
    .replace(/\\phi/g, " phi ")
    .replace(/\\alpha/g, " alpha ")
    .replace(/\\beta/g, " bêta ")
    .replace(/\\theta/g, " thêta ")
    .replace(/\\forall/g, " pour tout ")
    .replace(/\\exists/g, " il existe ")
    .replace(/\\in\b/g, " appartient à ")
    .replace(/\\notin\b/g, " n'appartient pas à ")
    .replace(/\\leq|\\le\b/g, " inférieur ou égal à ")
    .replace(/\\geq|\\ge\b/g, " supérieur ou égal à ")
    .replace(/\\neq/g, " différent de ")
    .replace(/\\approx/g, " environ égal à ")
    .replace(/\\equiv/g, " équivalent à ")
    .replace(/\\times|\\cdot/g, " fois ")
    .replace(/\\div/g, " divisé par ")
    .replace(/\\pm/g, " plus ou moins ")
    .replace(/\\infty/g, " l'infini ")
    .replace(/\\rightarrow|\\to\b/g, " tend vers ")
    .replace(/\\Rightarrow/g, " implique ")
    .replace(/\\Leftrightarrow/g, " équivaut à ")
    .replace(/\^2\b/g, " au carré ")
    .replace(/\^3\b/g, " au cube ")
    .replace(/\^\{([^{}]+)\}/g, " puissance $1 ")
    .replace(/\^([a-zA-Z0-9*+-]+)/g, " puissance $1 ")
    .replace(/_\{([^{}]+)\}/g, " indice $1 ")
    .replace(/_([a-zA-Z0-9]+)/g, " indice $1 ")
    .replace(/\\\\/g, ", ")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}]/g, " ");
}

export function cleanTextForTts(text: string): string {
  return latexToSpokenFrench(text)
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, " ")
    .replace(/[*#`]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export async function getAvailableVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return [];
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return existing;

  return new Promise((resolve) => {
    let resolved = false;
    const finish = () => {
      if (resolved) return;
      resolved = true;
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", finish, { once: true });
    setTimeout(finish, 350);
  });
}

export function pickBestFrenchVoice(
  voices: SpeechSynthesisVoice[],
  langPrefix = "fr"
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const isFrFR = (v: SpeechSynthesisVoice) =>
    v.lang.toLowerCase().replace("_", "-").startsWith("fr-fr");
  const isPreferred = (v: SpeechSynthesisVoice) =>
    v.lang.toLowerCase().replace("_", "-").startsWith(langPrefix);
  const hasNaturalKeyword = (v: SpeechSynthesisVoice) =>
    /natural|google|neural/i.test(v.name);

  return (
    voices.find((v) => isFrFR(v) && hasNaturalKeyword(v)) ||
    voices.find((v) => isPreferred(v) && hasNaturalKeyword(v)) ||
    voices.find((v) => isFrFR(v)) ||
    voices.find((v) => isPreferred(v)) ||
    null
  );
}

export async function hasBrowserFrenchVoice(): Promise<boolean> {
  const voices = await getAvailableVoices();
  return Boolean(pickBestFrenchVoice(voices, "fr"));
}

function splitSpeechChunks(text: string, maxLen = 220): string[] {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const s of sentences) {
    if (s.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = "";
      }
      const subParts = s.split(/(?<=[,;:])\s+/);
      for (const p of subParts) {
        if ((current + " " + p).trim().length > maxLen && current) {
          chunks.push(current.trim());
          current = p;
        } else {
          current = (current + " " + p).trim();
        }
      }
    } else if ((current + " " + s).trim().length > maxLen && current) {
      chunks.push(current.trim());
      current = s;
    } else {
      current = (current + " " + s).trim();
    }
  }
  if (current) chunks.push(current.trim());
  return chunks.length ? chunks : [text];
}

export interface PlaybackHandle {
  stop: () => void;
  pause: () => void;
  resume: () => void;
}

/**
 * Lecture vocale instantanée et fluide (bouton Écouter + Dictée + Lecture) :
 * Sélectionne prioritairement une voix française (fr-FR) contenant "Natural", "Google"
 * ou "Neural" via window.speechSynthesis, avec secours audio serveur si nécessaire.
 */
export async function playReadAloud(
  rawText: string,
  callbacks?: {
    rate?: number;
    pitch?: number;
    onEnd?: () => void;
    onError?: (msg: string) => void;
  }
): Promise<PlaybackHandle> {
  const cleaned = cleanTextForTts(rawText);
  if (!cleaned) {
    callbacks?.onEnd?.();
    return { stop: () => {}, pause: () => {}, resume: () => {} };
  }

  let stopped = false;
  let activeAudio: HTMLAudioElement | null = null;

  const stop = () => {
    stopped = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
  };

  const pause = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.pause();
    }
    activeAudio?.pause();
  };

  const resume = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.resume();
    }
    activeAudio?.play().catch(() => {});
  };

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const voices = await getAvailableVoices();
    if (stopped) return { stop, pause, resume };
    const bestVoice = pickBestFrenchVoice(voices, "fr");

    if (bestVoice) {
      const chunks = splitSpeechChunks(cleaned);
      let idx = 0;

      const speakNext = () => {
        if (stopped) return;
        if (idx >= chunks.length) {
          callbacks?.onEnd?.();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        utterance.voice = bestVoice;
        utterance.lang = bestVoice.lang || "fr-FR";
        utterance.rate = callbacks?.rate ?? 1.0;
        utterance.pitch = callbacks?.pitch ?? 1.0;

        utterance.onend = () => {
          idx += 1;
          speakNext();
        };
        utterance.onerror = () => {
          if (!stopped) callbacks?.onEnd?.();
        };
        window.speechSynthesis.speak(utterance);
      };

      speakNext();
      return { stop, pause, resume };
    }
  }

  // Fallback serveur si le navigateur n'a aucune voix locale française
  try {
    const res = await apiFetch<{
      audioBase64?: string;
      mimeType?: string;
      voiceUnavailable?: boolean;
      fallbackMessage?: string;
    }>("/api/voice/tts", {
      method: "POST",
      body: JSON.stringify({ text: cleaned }),
    });
    if (stopped) return { stop, pause, resume };
    if (res.voiceUnavailable || !res.audioBase64) {
      callbacks?.onError?.(
        res.fallbackMessage ||
          "Attendez quelques minutes, je vous reviens pour la lecture vocale — continuons par écrit en attendant."
      );
      return { stop, pause, resume };
    }
    const audio = createAudioFromBase64(res.audioBase64, res.mimeType);
    audio.playbackRate = callbacks?.rate ?? 1.0;
    activeAudio = audio;
    audio.onended = () => {
      if (!stopped) callbacks?.onEnd?.();
    };
    audio.onerror = () => {
      if (!stopped) callbacks?.onEnd?.();
    };
    await audio.play();
  } catch {
    if (!stopped) {
      callbacks?.onError?.(
        "Lecture vocale momentanément indisponible — continuons par écrit."
      );
    }
  }

  return { stop, pause, resume };
}

/**
 * File de synthèse vocale en streaming pour le Mode Vocal (< 3s de temps de réaction).
 * Dès qu'une phrase complète arrive en streaming, elle est prononcée immédiatement
 * avec une voix française naturelle, avec secours serveur si le navigateur n'a pas de voix.
 */
export async function createStreamingVoiceSpeaker(callbacks: {
  onFirstAudioStart?: () => void;
  onAllFinished?: () => void;
  onError?: (msg: string) => void;
}) {
  const voices = await getAvailableVoices();
  const bestVoice = pickBestFrenchVoice(voices, "fr");

  let stopped = false;
  let started = false;
  let streamEnded = false;
  let buffer = "";
  let fullText = "";
  const queue: string[] = [];
  let speakingNow = false;
  let fallbackHandle: PlaybackHandle | null = null;

  const maybeFinish = () => {
    if (stopped) return;
    if (streamEnded && !speakingNow && queue.length === 0) {
      callbacks.onAllFinished?.();
    }
  };

  const pumpBrowserSpeech = () => {
    if (stopped || speakingNow || !bestVoice) return;
    const nextSentence = queue.shift();
    if (!nextSentence) {
      maybeFinish();
      return;
    }

    speakingNow = true;
    if (!started) {
      started = true;
      callbacks.onFirstAudioStart?.();
    }

    const utt = new SpeechSynthesisUtterance(nextSentence);
    utt.voice = bestVoice;
    utt.lang = bestVoice.lang || "fr-FR";
    utt.rate = 1.03;
    utt.pitch = 1.04;
    utt.onend = () => {
      speakingNow = false;
      pumpBrowserSpeech();
    };
    utt.onerror = () => {
      speakingNow = false;
      pumpBrowserSpeech();
    };
    window.speechSynthesis.speak(utt);
  };

  if (bestVoice && typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  return {
    pushDelta(delta: string) {
      if (stopped) return;
      fullText += delta;
      if (!bestVoice) return;

      buffer += delta;
      // Enqueue complete sentences right away so voice starts in ~1s
      const match = buffer.match(/^([\s\S]*?[.!?])(\s+[\s\S]*)$/);
      if (match) {
        const sentence = cleanTextForTts(match[1]);
        buffer = match[2];
        if (sentence) {
          queue.push(sentence);
          pumpBrowserSpeech();
        }
      }
    },

    async finish(finalFullText?: string) {
      if (stopped) return;
      streamEnded = true;
      if (finalFullText) fullText = finalFullText;

      if (bestVoice) {
        const leftover = cleanTextForTts(buffer);
        buffer = "";
        if (leftover) {
          queue.push(leftover);
          pumpBrowserSpeech();
        } else if (!speakingNow && queue.length === 0) {
          maybeFinish();
        }
        return;
      }

      // Fallback serveur si navigateur sans voix locale
      const cleaned = cleanTextForTts(fullText);
      if (!cleaned) {
        callbacks.onAllFinished?.();
        return;
      }
      callbacks.onFirstAudioStart?.();
      fallbackHandle = await playReadAloud(cleaned, {
        rate: 1.02,
        onEnd: callbacks.onAllFinished,
        onError: callbacks.onError,
      });
    },

    stop() {
      stopped = true;
      queue.length = 0;
      buffer = "";
      fallbackHandle?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    },
  };
}
