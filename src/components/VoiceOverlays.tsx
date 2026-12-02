import React, { useEffect, useRef, useState } from "react";
import { Camera, Check, Mic, MicOff, RefreshCw, Send, Square, VideoOff, Volume2, X } from "lucide-react";
import { apiFetch, blobToBase64, getAuthToken } from "../lib/api";
import { createStreamingVoiceSpeaker } from "../lib/speech";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getCleanRecorderMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
  if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
  if (MediaRecorder.isTypeSupported("audio/ogg")) return "audio/ogg";
  return "";
}

// ==========================================
// 1. FENÊTRE DE DICTÉE VOCALE EN DIRECT (IMAGE 4)
// ==========================================

export const LiveDictationWindow: React.FC<{
  onCancel: () => void;
  onComplete: (transcribedText: string) => void;
}> = ({ onCancel, onComplete }) => {
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [bars, setBars] = useState<number[]>(Array(28).fill(14));
  const [seconds, setSeconds] = useState(0);
  const [finalizing, setFinalizing] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [hasSpeechApi, setHasSpeechApi] = useState(true);

  const committedBaseRef = useRef("");
  const finalTextRef = useRef("");
  const interimTextRef = useRef("");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);

    let mounted = true;

    async function startCapture() {
      const Ctor = getSpeechRecognitionCtor();
      setHasSpeechApi(Boolean(Ctor));

      // 1. Live browser transcription (instant word-by-word)
      if (Ctor) {
        try {
          const rec = new Ctor();
          rec.lang = "fr-FR";
          rec.continuous = true;
          rec.interimResults = true;

          rec.onresult = (event) => {
            let sessionFinal = "";
            let live = "";
            for (let i = 0; i < event.results.length; i++) {
              const res = event.results[i];
              const chunk = res[0]?.transcript ?? "";
              if (res.isFinal) {
                sessionFinal += chunk + " ";
              } else {
                live += chunk;
              }
            }
            const mergedFinal = [committedBaseRef.current, sessionFinal.trim()]
              .filter(Boolean)
              .join(" ")
              .trim();
            const cleanInterim = live.trim();
            finalTextRef.current = mergedFinal;
            interimTextRef.current = cleanInterim;
            if (mounted) {
              setFinalText(mergedFinal);
              setInterimText(cleanInterim);
            }
          };

          rec.onend = () => {
            // Auto-restart if still open so there is no duration limit
            if (mounted && !cancelledRef.current && recognitionRef.current === rec) {
              try {
                const merged = [finalTextRef.current, interimTextRef.current]
                  .filter(Boolean)
                  .join(" ")
                  .trim();
                committedBaseRef.current = merged;
                finalTextRef.current = merged;
                interimTextRef.current = "";
                setFinalText(merged);
                setInterimText("");
                rec.start();
              } catch {
                // ignore restart race
              }
            }
          };

          rec.onerror = () => {
            // Keep MediaRecorder running silently as fallback
          };

          recognitionRef.current = rec;
          rec.start();
        } catch {
          setHasSpeechApi(false);
        }
      }

      // 2. Parallel audio capture for waveform + guaranteed server STT fallback
      if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!mounted || cancelledRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;

          // Live waveform analyser
          try {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);

            const tick = () => {
              if (!mounted) return;
              analyser.getByteFrequencyData(data);
              const nextBars: number[] = [];
              for (let i = 0; i < 28; i++) {
                const v = data[i % data.length] ?? 0;
                const pct = Math.max(12, Math.min(100, Math.round((v / 255) * 100) + 12));
                nextBars.push(pct);
              }
              setBars(nextBars);
              rafRef.current = requestAnimationFrame(tick);
            };
            rafRef.current = requestAnimationFrame(tick);
          } catch {
            // ignore audio context failure
          }

          // MediaRecorder fallback
          if (typeof MediaRecorder !== "undefined") {
            const mime = getCleanRecorderMime();
            const rec = mime
              ? new MediaRecorder(stream, { mimeType: mime })
              : new MediaRecorder(stream);
            chunksRef.current = [];
            rec.ondataavailable = (e) => {
              if (e.data.size > 0) chunksRef.current.push(e.data);
            };
            mediaRecRef.current = rec;
            rec.start(250);
          }
        } catch {
          setStatusNote("Microphone inaccessible. Vérifiez les permissions du navigateur.");
        }
      }
    }

    startCapture();

    return () => {
      mounted = false;
      cancelledRef.current = true;
      window.clearInterval(timer);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (recognitionRef.current) {
        const rec = recognitionRef.current;
        recognitionRef.current = null;
        try {
          rec.abort();
        } catch {
          // ignore
        }
      }
      if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
        try {
          mediaRecRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  function stopAllHardware() {
    cancelledRef.current = true;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
  }

  async function handleFinish() {
    if (finalizing) return;
    setFinalizing(true);
    stopAllHardware();

    const liveMerged = [finalTextRef.current, interimTextRef.current]
      .filter(Boolean)
      .join(" ")
      .trim();

    const recorder = mediaRecRef.current;
    if (!liveMerged && recorder && recorder.state !== "inactive") {
      // Fallback via server STT when browser live SpeechRecognition produced no text
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const stripped = (recorder.mimeType || getCleanRecorderMime() || "audio/webm")
        .split(";")[0]
        .trim();
      const cleanMime = stripped.startsWith("audio/") ? stripped : "audio/webm";
      const blob = new Blob(chunksRef.current, { type: cleanMime });
      if (blob.size >= 150) {
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await apiFetch<{
            ok?: boolean;
            transcript?: string;
            voiceUnavailable?: boolean;
            fallbackMessage?: string;
          }>("/api/voice/stt", {
            method: "POST",
            body: JSON.stringify({
              audioBase64,
              mimeType: cleanMime,
              languageHint: "fr",
            }),
          });
          if (res.transcript?.trim()) {
            onComplete(res.transcript.trim());
            return;
          }
          if (res.voiceUnavailable) {
            setStatusNote(
              res.fallbackMessage ||
                "Attendez quelques minutes, je vous reviens pour la reconnaissance vocale."
            );
            setFinalizing(false);
            return;
          }
        } catch {
          setStatusNote("Impossible de transcrire l'audio pour le moment.");
          setFinalizing(false);
          return;
        }
      }
    } else {
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    }

    onComplete(liveMerged);
  }

  function handleCancel() {
    stopAllHardware();
    if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
      try {
        mediaRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onCancel();
  }

  const mm = Math.floor(seconds / 60);
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-slate-50 dark:bg-slate-950 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-2 font-medium text-sky-700 dark:text-sky-300">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          Dictée vocale en direct
        </span>
        <span className="font-mono-tabular">
          {mm}:{ss}
        </span>
      </div>

      {/* Zone de transcription en direct (comme dans l'image 4) */}
      <div className="min-h-[84px] max-h-40 overflow-y-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm leading-relaxed">
        {finalText || interimText ? (
          <p>
            <span className="text-slate-900 dark:text-slate-100">{finalText}</span>
            {interimText && (
              <span className="text-sky-600 dark:text-sky-400">
                {finalText ? " " : ""}
                {interimText}
              </span>
            )}
            <span className="inline-block w-0.5 h-4 bg-sky-600 ml-0.5 align-middle animate-pulse" />
          </p>
        ) : (
          <p className="text-slate-400 dark:text-slate-500">
            {hasSpeechApi
              ? "Parlez maintenant... vos mots s'affichent ici en temps réel au fur et à mesure."
              : "Parlez maintenant... votre phrase s'affichera dans la zone de saisie dès que vous cliquez sur Terminer."}
          </p>
        )}
      </div>

      {statusNote && <p className="text-xs text-amber-700 dark:text-amber-300">{statusNote}</p>}

      {/* Barre inférieure avec Annuler, Spectre audio en direct et Terminer */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={handleCancel}
          className="w-9 h-9 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
          title="Annuler la dictée"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex-1 h-8 flex items-center justify-center gap-1 overflow-hidden px-2">
          {bars.map((h, idx) => (
            <span
              key={idx}
              style={{ height: `${h}%` }}
              className="w-1 rounded-full bg-sky-600 dark:bg-sky-400 transition-all duration-75"
            />
          ))}
        </div>

        <button
          type="button"
          disabled={finalizing}
          onClick={handleFinish}
          className="px-4 py-2 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
          title="Terminer et copier dans la zone de texte"
        >
          <Check className="w-4 h-4" />
          {finalizing ? "Transcription..." : "Terminer"}
        </button>
      </div>
    </div>
  );
};

// ==========================================
// 2. MODE VOCAL INTERACTIF / SPHÈRE VOCALE + CAMÉRA EN DIRECT
// ==========================================

type VoiceOrbPhase = "listening" | "processing" | "speaking" | "muted" | "error";

function captureVideoFrame(video: HTMLVideoElement | null): string | undefined {
  if (!video || video.videoWidth === 0 || video.videoHeight === 0) return undefined;
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

export const VoiceConversationModal: React.FC<{
  conversationId: number | null;
  matiere: string;
  studentName: string;
  classe: string;
  onConversationSync: (convId: number) => void;
  onClose: (finalConvId: number | null) => void;
}> = ({ conversationId, matiere, studentName, classe, onConversationSync, onClose }) => {
  const [phase, setPhase] = useState<VoiceOrbPhase>("listening");
  const [orbScale, setOrbScale] = useState(1);
  const [waveBars, setWaveBars] = useState<number[]>(Array(20).fill(18));
  const [isMuted, setIsMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [notice, setNotice] = useState("");

  const activeConvIdRef = useRef<number | null>(conversationId);
  const phaseRef = useRef<VoiceOrbPhase>("listening");
  const mutedRef = useRef(false);
  const closedRef = useRef(false);
  const cameraOnRef = useRef(false);

  const streamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoElemRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const backupTranscriptRef = useRef("");
  const speakerRef = useRef<{ stop: () => void } | null>(null);
  const abortCtrlRef = useRef<AbortController | null>(null);

  const speechDetectedRef = useRef(false);
  const speechStartTsRef = useRef(0);
  const lastVoiceTsRef = useRef(0);

  function updatePhase(next: VoiceOrbPhase) {
    phaseRef.current = next;
    setPhase(next);
  }

  useEffect(() => {
    closedRef.current = false;
    initVoiceSession();

    return () => {
      closedRef.current = true;
      cleanupEverything();
    };
  }, []);

  function stopCameraStream() {
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    videoStreamRef.current = null;
    cameraOnRef.current = false;
    setCameraOn(false);
  }

  async function startCameraStream(mode: "environment" | "user" = facingMode) {
    setNotice("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice("Caméra non prise en charge par ce navigateur.");
      return;
    }
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    try {
      const vStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode },
      });
      if (closedRef.current) {
        vStream.getTracks().forEach((t) => t.stop());
        return;
      }
      videoStreamRef.current = vStream;
      cameraOnRef.current = true;
      setCameraOn(true);
      setTimeout(() => {
        if (videoElemRef.current) {
          videoElemRef.current.srcObject = vStream;
        }
      }, 40);
    } catch {
      setNotice("Caméra inaccessible. Vérifiez les permissions de votre navigateur.");
      stopCameraStream();
    }
  }

  function cleanupEverything() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    speakerRef.current?.stop();
    abortCtrlRef.current?.abort();
    if (speechRecRef.current) {
      try {
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
      try {
        mediaRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
  }

  async function initVoiceSession() {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      updatePhase("error");
      setNotice("Microphone non pris en charge par ce navigateur.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (closedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);

      const loop = () => {
        if (closedRef.current) return;
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / timeData.length);

        if (phaseRef.current === "listening" && !mutedRef.current) {
          const targetScale = 1 + Math.min(0.28, rms * 2.4);
          setOrbScale(targetScale);
          const bars: number[] = [];
          for (let i = 0; i < 20; i++) {
            const val = freqData[i % freqData.length] ?? 0;
            bars.push(Math.max(14, Math.min(100, Math.round((val / 255) * 100) + 14)));
          }
          setWaveBars(bars);

          const now = Date.now();
          if (rms > 0.026) {
            if (!speechDetectedRef.current) {
              speechDetectedRef.current = true;
              speechStartTsRef.current = now;
            }
            lastVoiceTsRef.current = now;
          } else if (
            speechDetectedRef.current &&
            now - speechStartTsRef.current > 450 &&
            now - lastVoiceTsRef.current > 850
          ) {
            // Fin naturelle rapide de phrase (850ms) -> envoi immédiat
            submitCurrentTurn();
          }
        } else if (phaseRef.current === "speaking") {
          const pulse = 1 + Math.abs(Math.sin(Date.now() / 220)) * 0.14;
          setOrbScale(pulse);
          setWaveBars(
            Array.from({ length: 20 }, (_, i) =>
              Math.round(35 + Math.abs(Math.sin(Date.now() / 160 + i * 0.5)) * 55)
            )
          );
        } else {
          setOrbScale(1);
          setWaveBars(Array(20).fill(14));
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
      startListeningTurn();
    } catch {
      updatePhase("error");
      setNotice("Microphone inaccessible. Vérifiez les permissions pour parler avec votre professeur.");
    }
  }

  function startListeningTurn() {
    if (closedRef.current || !streamRef.current) return;
    setNotice("");
    speechDetectedRef.current = false;
    speechStartTsRef.current = 0;
    lastVoiceTsRef.current = 0;
    backupTranscriptRef.current = "";

    if (mutedRef.current) {
      updatePhase("muted");
      return;
    }

    updatePhase("listening");

    const Ctor = getSpeechRecognitionCtor();
    if (Ctor) {
      try {
        const rec = new Ctor();
        rec.lang = "fr-FR";
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (ev) => {
          let all = "";
          for (let i = 0; i < ev.results.length; i++) {
            all += (ev.results[i][0]?.transcript ?? "") + " ";
          }
          backupTranscriptRef.current = all.trim();
        };
        rec.onerror = () => {};
        speechRecRef.current = rec;
        rec.start();
      } catch {
        // ignore
      }
    }

    const mime = getCleanRecorderMime();
    const recorder = mime
      ? new MediaRecorder(streamRef.current, { mimeType: mime })
      : new MediaRecorder(streamRef.current);
    chunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    mediaRecRef.current = recorder;
    recorder.start(200);
  }

  async function submitCurrentTurn(forcedPrompt?: string) {
    if ((phaseRef.current !== "listening" && !forcedPrompt) || closedRef.current) return;
    updatePhase("processing");
    speechDetectedRef.current = false;

    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }

    const recorder = mediaRecRef.current;
    let blob: Blob | null = null;
    let cleanMime = "audio/webm";

    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
      const stripped = (recorder.mimeType || getCleanRecorderMime() || "audio/webm")
        .split(";")[0]
        .trim();
      cleanMime = stripped.startsWith("audio/") ? stripped : "audio/webm";
      blob = new Blob(chunksRef.current, { type: cleanMime });
    }

    if (closedRef.current) return;

    // 1. Fast-path: use instant browser transcript if captured (>= 2 chars), otherwise server STT
    let spokenText = (forcedPrompt || backupTranscriptRef.current || "").trim();
    if (!spokenText && blob && blob.size >= 250) {
      try {
        const audioBase64 = await blobToBase64(blob);
        const sttRes = await apiFetch<{
          ok?: boolean;
          transcript?: string;
        }>("/api/voice/stt", {
          method: "POST",
          body: JSON.stringify({
            audioBase64,
            mimeType: cleanMime,
            languageHint: "fr",
          }),
        });
        if (sttRes.transcript?.trim()) {
          spokenText = sttRes.transcript.trim();
        }
      } catch {
        // ignore
      }
    }

    if (closedRef.current) return;

    // Capture live camera frame if camera is open
    const cameraFrame = cameraOnRef.current ? captureVideoFrame(videoElemRef.current) : undefined;

    if (!spokenText && !cameraFrame) {
      startListeningTurn();
      return;
    }

    const finalMessage =
      spokenText || "Regarde ce que je te montre devant la caméra et explique-le-moi clairement.";

    // 2. Stream AI response + stream speech sentence-by-sentence for < 3s response!
    const ctrl = new AbortController();
    abortCtrlRef.current = ctrl;
    let replyText = "";

    const streamingSpeaker = await createStreamingVoiceSpeaker({
      onFirstAudioStart: () => {
        if (!closedRef.current) updatePhase("speaking");
      },
      onAllFinished: () => {
        if (!closedRef.current && phaseRef.current === "speaking") {
          startListeningTurn();
        }
      },
      onError: (msg) => {
        if (!closedRef.current) {
          setNotice(msg);
          startListeningTurn();
        }
      },
    });
    speakerRef.current = streamingSpeaker;

    try {
      const token = getAuthToken();
      const resp = await fetch("/api/tutor/chat/stream", {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          conversationId: activeConvIdRef.current,
          message: finalMessage,
          matiere,
          language: "fr",
          voiceMode: true,
          imageDataUrl: cameraFrame,
          attachmentName: cameraFrame ? "capture_camera_direct.jpg" : undefined,
          attachmentType: cameraFrame ? "image/jpeg" : undefined,
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error("Professeur momentanément indisponible.");
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done || closedRef.current) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split("\n\n");
        sseBuffer = events.pop() ?? "";

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const parsed = JSON.parse(line.slice(5).trim()) as {
              conversationId?: number;
              chunk?: string;
              done?: boolean;
              reply?: string;
            };
            if (parsed.conversationId) {
              activeConvIdRef.current = parsed.conversationId;
              onConversationSync(parsed.conversationId);
            }
            if (parsed.chunk) {
              replyText += parsed.chunk;
              streamingSpeaker.pushDelta(parsed.chunk);
            }
            if (parsed.done && parsed.reply) {
              replyText = parsed.reply;
            }
          } catch {
            // ignore partial chunk
          }
        }
      }

      if (activeConvIdRef.current) {
        onConversationSync(activeConvIdRef.current);
      }

      if (closedRef.current || ctrl.signal.aborted) {
        streamingSpeaker.stop();
        return;
      }

      if (!replyText.trim()) {
        streamingSpeaker.stop();
        startListeningTurn();
        return;
      }

      await streamingSpeaker.finish(replyText);
    } catch {
      streamingSpeaker.stop();
      if (!closedRef.current && !ctrl.signal.aborted) {
        setNotice("Connexion interrompue un instant. Vous pouvez reparler.");
        startListeningTurn();
      }
    }
  }

  function interruptAndSpeak() {
    speakerRef.current?.stop();
    speakerRef.current = null;
    abortCtrlRef.current?.abort();
    if (mutedRef.current) {
      mutedRef.current = false;
      setIsMuted(false);
    }
    startListeningTurn();
  }

  function toggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    mutedRef.current = next;
    if (next) {
      if (phaseRef.current === "listening") {
        if (speechRecRef.current) {
          try {
            speechRecRef.current.stop();
          } catch {
            // ignore
          }
        }
        if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
          try {
            mediaRecRef.current.stop();
          } catch {
            // ignore
          }
        }
        updatePhase("muted");
      }
    } else if (phaseRef.current === "muted") {
      startListeningTurn();
    }
  }

  const phaseLabel =
    phase === "listening"
      ? cameraOn
        ? "Je vous écoute et je regarde..."
        : "Je vous écoute..."
      : phase === "processing"
      ? "J'arrive..."
      : phase === "speaking"
      ? "Jäng AI vous répond..."
      : phase === "muted"
      ? "Microphone en pause"
      : "Mode vocal interrompu";

  return (
    <div className="fixed inset-0 z-50 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md flex flex-col justify-between p-5">
      {/* Header minimaliste */}
      <div className="max-w-xl w-full mx-auto flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Conversation vocale · {matiere}
          </span>
          <span className="ml-2">
            ({studentName} · {classe})
          </span>
        </div>
        <span>Sauvegardé dans l'historique</span>
      </div>

      {/* Centre : Caméra en direct (si activée) + Sphère vocale animée */}
      <div className="flex-1 flex flex-col items-center justify-center gap-6 max-w-md w-full mx-auto text-center">
        {cameraOn && (
          <div className="w-full rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-black shadow-lg relative">
            <video
              ref={videoElemRef}
              autoPlay
              playsInline
              muted
              className="w-full max-h-56 object-cover"
            />
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const nextFacing = facingMode === "environment" ? "user" : "environment";
                  setFacingMode(nextFacing);
                  startCameraStream(nextFacing);
                }}
                className="p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
                title="Changer de caméra"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={stopCameraStream}
                className="p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
                title="Fermer la caméra"
              >
                <VideoOff className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="bg-slate-900/90 px-3 py-2 flex items-center justify-between gap-2 text-xs text-white">
              <span>L'IA voit votre caméra en direct</span>
              <button
                type="button"
                disabled={phase === "processing"}
                onClick={() =>
                  submitCurrentTurn(
                    "Regarde attentivement ce qui est devant la caméra et explique-le-moi."
                  )
                }
                className="px-3 py-1 rounded-full bg-sky-600 hover:bg-sky-500 text-white font-medium"
              >
                Analyser maintenant
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            if (phase === "speaking") {
              interruptAndSpeak();
            } else if (phase === "listening") {
              submitCurrentTurn();
            }
          }}
          className="relative flex items-center justify-center focus:outline-none group"
          title={
            phase === "speaking"
              ? "Appuyer pour interrompre et parler"
              : "Appuyer pour envoyer votre question"
          }
        >
          <div
            style={{ transform: `scale(${orbScale * 1.18})` }}
            className={`absolute rounded-full transition-transform duration-150 blur-xl ${
              cameraOn ? "w-32 h-32" : "w-52 h-52"
            } ${
              phase === "speaking"
                ? "bg-sky-400/40 dark:bg-sky-500/30"
                : phase === "processing"
                ? "bg-amber-400/30 animate-pulse"
                : phase === "muted"
                ? "bg-slate-300/30"
                : "bg-sky-500/35"
            }`}
          />

          <div
            style={{ transform: `scale(${orbScale})` }}
            className={`relative rounded-full shadow-2xl transition-transform duration-100 flex items-center justify-center overflow-hidden ${
              cameraOn ? "w-28 h-28" : "w-40 h-40"
            } ${
              phase === "muted"
                ? "bg-gradient-to-br from-slate-300 via-slate-200 to-slate-400 dark:from-slate-700 dark:to-slate-800"
                : phase === "processing"
                ? "bg-gradient-to-br from-sky-500 via-indigo-400 to-white animate-pulse"
                : "bg-gradient-to-br from-sky-600 via-sky-300 to-white"
            }`}
          >
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.85),transparent_60%)]" />
            {phase === "speaking" && (
              <Volume2 className="relative z-10 w-8 h-8 text-sky-900/80 animate-pulse" />
            )}
          </div>
        </button>

        {/* Spectre d'onde sonore */}
        <div className="h-9 flex items-center justify-center gap-1.5">
          {waveBars.map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={`w-1 rounded-full transition-all duration-100 ${
                phase === "muted"
                  ? "bg-slate-300 dark:bg-slate-700"
                  : "bg-sky-600 dark:bg-sky-400"
              }`}
            />
          ))}
        </div>

        <div className="space-y-1">
          <p className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            {phaseLabel}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {phase === "speaking"
              ? "Appuyez sur la sphère ou Interrompre pour couper la parole à tout moment."
              : cameraOn
              ? "Montrez votre cahier ou exercice et posez votre question à voix haute."
              : "Parlez naturellement : réponse rapide dès que vous faites une pause."}
          </p>
          {notice && (
            <p className="text-xs text-amber-700 dark:text-amber-300 pt-1">{notice}</p>
          )}
        </div>
      </div>

      {/* Contrôles bas d'écran : Caméra / Micro / Action / Fermer X */}
      <div className="max-w-md w-full mx-auto flex items-center justify-center gap-3 pb-2">
        <button
          type="button"
          onClick={() => (cameraOn ? stopCameraStream() : startCameraStream(facingMode))}
          className={`w-12 h-12 rounded-full border inline-flex items-center justify-center transition-colors ${
            cameraOn
              ? "bg-sky-600 text-white border-sky-600"
              : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
          title={cameraOn ? "Fermer la caméra" : "Ouvrir la caméra pour montrer à l'IA"}
        >
          {cameraOn ? <VideoOff className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={toggleMute}
          className={`w-12 h-12 rounded-full border inline-flex items-center justify-center transition-colors ${
            isMuted
              ? "bg-amber-600 text-white border-amber-600"
              : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
          title={isMuted ? "Réactiver le micro" : "Couper le micro"}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {phase === "speaking" ? (
          <button
            type="button"
            onClick={interruptAndSpeak}
            className="px-4 py-3 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Square className="w-4 h-4" />
            Interrompre
          </button>
        ) : phase === "listening" ? (
          <button
            type="button"
            onClick={() => submitCurrentTurn()}
            className="px-4 py-3 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Send className="w-4 h-4" />
            Envoyer
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => {
            cleanupEverything();
            onClose(activeConvIdRef.current);
          }}
          className="w-12 h-12 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 inline-flex items-center justify-center transition-opacity"
          title="Quitter le mode vocal et voir l'historique écrit"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

// ==========================================
// 3. CAMÉRA EN DIRECT POUR LE TUTEUR ("L'IA VOIT TOUT ET RÉPOND")
// ==========================================

export const LiveCameraQuickModal: React.FC<{
  onClose: () => void;
  onCaptureAndAsk: (imageDataUrl: string, question: string) => void;
}> = ({ onClose, onCaptureAndAsk }) => {
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [question, setQuestion] = useState(
    "Regarde cette image et explique-moi ce que tu vois ou aide-moi à résoudre cet exercice."
  );
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let active = true;
    async function startCam(mode: "environment" | "user") {
      setError("");
      streamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode } });
        if (!active) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      } catch {
        setError("Caméra inaccessible. Vérifiez les permissions de votre appareil.");
      }
    }
    startCam(facingMode);

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facingMode]);

  function sendFrameNow() {
    const frame = captureVideoFrame(videoRef.current);
    if (!frame) return;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onCaptureAndAsk(frame, question.trim() || "Explique ce que tu vois sur cette image.");
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-semibold text-sm">
            <Camera className="w-4 h-4 text-sky-600" />
            Caméra en direct — Montrer à Jäng AI
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setFacingMode((m) => (m === "environment" ? "user" : "environment"))
              }
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Changer de caméra"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                streamRef.current?.getTracks().forEach((t) => t.stop());
                onClose();
              }}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full max-h-72 object-contain"
          />
        </div>

        <div className="p-4 space-y-3">
          {error && <p className="text-xs text-red-600">{error}</p>}
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Que voulez-vous demander sur ce que montre la caméra ?"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                streamRef.current?.getTracks().forEach((t) => t.stop());
                onClose();
              }}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={Boolean(error)}
              onClick={sendFrameNow}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Envoyer à l'IA pour répondre
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
