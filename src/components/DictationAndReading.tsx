import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eraser,
  FastForward,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Rewind,
  Volume2,
  XCircle,
} from "lucide-react";
import { apiFetch, blobToBase64, createAudioFromBase64 } from "../lib/api";
import { hasBrowserFrenchVoice, playReadAloud, type PlaybackHandle } from "../lib/speech";
import type { DictationDiffItem, DictationSummary, UserProfile } from "../types";

// ==========================================
// 1. ESPACE DICTÉE (LE PROFESSEUR DICTE, L'ÉLÈVE ÉCRIT)
// ==========================================

export const DictationSpace: React.FC<{ user: UserProfile }> = ({ user }) => {
  const [history, setHistory] = useState<DictationSummary[]>([]);
  const [difficulty, setDifficulty] = useState("Standard");
  const [dictationType, setDictationType] = useState("Programme");
  const [language, setLanguage] = useState<"fr" | "wolof">("fr");
  const [customPrompt, setCustomPrompt] = useState("");
  const [customText, setCustomText] = useState("");

  // Active dictation session (originalText stays STRICTLY on server until finish!)
  const [activeId, setActiveId] = useState<number | null>(null);
  const [activeTitle, setActiveTitle] = useState("");
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const [totalSentences, setTotalSentences] = useState(1);
  const [wordIndex, setWordIndex] = useState(0);
  const [studentText, setStudentText] = useState("");
  const [speed, setSpeed] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState("");
  const [error, setError] = useState("");

  // Correction result
  const [correction, setCorrection] = useState<{
    originalText: string;
    studentText: string;
    diffs: DictationDiffItem[];
    wordCount: number;
    correctWords: number;
    errorCount: number;
    successRate: number;
    score: number;
    maxScore: number;
    baremeText: string;
    strengths: string;
    weaknesses: string;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speechHandleRef = useRef<PlaybackHandle | null>(null);

  useEffect(() => {
    loadHistory();
  }, []);

  // Auto-save draft locally while typing (no live spellcheck / correction!)
  useEffect(() => {
    if (!activeId) return;
    const key = `jang_dictation_draft_${activeId}`;
    try {
      sessionStorage.setItem(key, studentText);
    } catch {
      // ignore
    }
  }, [activeId, studentText]);

  async function loadHistory() {
    try {
      const data = await apiFetch<{ dictations: DictationSummary[] }>("/api/dictations");
      setHistory(data.dictations);
    } catch {
      // ignore
    }
  }

  async function startDictation() {
    setLoading(true);
    setError("");
    setVoiceBanner("");
    setCorrection(null);
    setStudentText("");
    setSentenceIndex(0);
    setWordIndex(0);

    try {
      const res = await apiFetch<{
        dictationId: number;
        title: string;
        sentenceCount: number;
      }>("/api/dictations/start", {
        method: "POST",
        body: JSON.stringify({
          difficulty,
          dictationType,
          language,
          customPrompt,
          customText,
        }),
      });
      setActiveId(res.dictationId);
      setActiveTitle(res.title);
      setTotalSentences(res.sentenceCount || 1);
      // Automatically pronounce first sentence
      await speakPart(res.dictationId, 0, "sentence");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible de démarrer la dictée.");
    } finally {
      setLoading(false);
    }
  }

  async function speakPart(
    dictationId: number,
    sIdx: number,
    mode: "sentence" | "word" | "all",
    wIdx = wordIndex
  ) {
    setSpeaking(true);
    setVoiceBanner("");
    setIsPaused(false);
    audioRef.current?.pause();
    speechHandleRef.current?.stop();
    speechHandleRef.current = null;

    try {
      const preferClient = await hasBrowserFrenchVoice();
      const res = await apiFetch<{
        ok?: boolean;
        audioBase64?: string;
        mimeType?: string;
        speakText?: string;
        voiceUnavailable?: boolean;
        fallbackMessage?: string;
        totalSentences?: number;
      }>(`/api/dictations/${dictationId}/speak`, {
        method: "POST",
        body: JSON.stringify({
          sentenceIndex: sIdx,
          wordIndex: wIdx,
          mode,
          preferClientVoice: preferClient,
        }),
      });
      if (res.totalSentences) setTotalSentences(res.totalSentences);
      if (res.voiceUnavailable) {
        setVoiceBanner(
          res.fallbackMessage ||
            "Attendez quelques minutes, je vous reviens pour la voix — continuons par écrit en attendant."
        );
        return;
      }

      if (res.audioBase64 && !preferClient) {
        const audio = createAudioFromBase64(res.audioBase64, res.mimeType);
        audio.playbackRate = speed;
        audioRef.current = audio;
        await audio.play();
        return;
      }

      if (res.speakText) {
        speechHandleRef.current = await playReadAloud(res.speakText, {
          rate: speed,
          onError: (msg) => setVoiceBanner(msg),
        });
      }
    } catch {
      setVoiceBanner("Lecture vocale momentanément indisponible. Réessayez.");
    } finally {
      setSpeaking(false);
    }
  }

  function handlePause() {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setIsPaused(true);
      return;
    }
    if (speechHandleRef.current) {
      speechHandleRef.current.pause();
      setIsPaused(true);
    }
  }

  function handleResume() {
    if (audioRef.current && audioRef.current.paused) {
      audioRef.current.playbackRate = speed;
      audioRef.current.play();
      setIsPaused(false);
    } else if (speechHandleRef.current && isPaused) {
      speechHandleRef.current.resume();
      setIsPaused(false);
    } else if (activeId) {
      speakPart(activeId, sentenceIndex, "sentence");
    }
  }

  function adjustSpeed(delta: number) {
    const next = Math.max(0.6, Math.min(1.4, Math.round((speed + delta) * 10) / 10));
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  async function finishDictation() {
    if (!activeId) return;
    setLoading(true);
    setError("");
    audioRef.current?.pause();
    speechHandleRef.current?.stop();
    try {
      const res = await apiFetch<NonNullable<typeof correction>>(
        `/api/dictations/${activeId}/finish`,
        {
          method: "POST",
          body: JSON.stringify({ studentText }),
        }
      );
      setCorrection(res);
      setActiveId(null);
      loadHistory();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur lors de la correction.");
    } finally {
      setLoading(false);
    }
  }

  const typedWords = studentText.trim() ? studentText.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-6">
      {/* Start Screen */}
      {!activeId && !correction && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-5 min-h-[180px]">
                <img
                  src="/src/assets/images/dictation_audio_studio_1796203051809.jpg"
                  alt="Cahier et casque pour la dictée vocale"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="md:col-span-7 p-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold">Nouvelle dictée vocale</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Classe : <span className="font-semibold text-slate-800 dark:text-slate-200">{user.classe}</span> · Le texte original reste caché jusqu'à la fin.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium mb-1">Difficulté</label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                    >
                      <option value="Facile">Facile</option>
                      <option value="Standard">Standard</option>
                      <option value="Exigeant">Exigeant</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Type de dictée</label>
                    <select
                      value={dictationType}
                      onChange={(e) => setDictationType(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                    >
                      <option value="Programme">Programme officiel</option>
                      <option value="Grammaire">Accords & grammaire</option>
                      <option value="Conjugaison">Conjugaison</option>
                      <option value="Vocabulaire">Vocabulaire</option>
                      <option value="Littéraire">Texte littéraire</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Langue</label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as "fr" | "wolof")}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                    >
                      <option value="fr">Français (voix active)</option>
                      <option value="wolof">Wolof (voix expérimentale)</option>
                    </select>
                  </div>
                </div>

                {language === "wolof" && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
                    Information honnête : le moteur vocal actuel ne garantit pas encore une prononciation wolof fidèle. Préférez le français pour l'écoute vocale.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-medium mb-1">
                    Dictée personnalisée sur un thème ou chapitre (optionnel)
                  </label>
                  <input
                    type="text"
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder="Ex. Accord du participe passé, homophones a/à..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">
                    Ou importer votre propre texte à faire dicter (optionnel)
                  </label>
                  <textarea
                    rows={2}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder="Collez un texte que le professeur vous dictera sans vous le montrer..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>

                {error && <p className="text-xs text-red-600">{error}</p>}

                <button
                  type="button"
                  disabled={loading}
                  onClick={startDictation}
                  className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors"
                >
                  {loading ? "Préparation de la dictée..." : "Commencer la dictée"}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="font-display text-base font-semibold">Dictées réalisées</h3>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">Aucune dictée terminée pour le moment.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {history.map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                  >
                    <div className="font-medium truncate">{d.title}</div>
                    <div className="text-slate-500 flex items-center gap-2 tabular-nums">
                      <span>{d.classe}</span>
                      <span>·</span>
                      <span>{d.dictation_type}</span>
                      {d.score !== null && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-sky-600">
                            {d.score}/{d.max_score}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Active Dictation Mode — Original text strictly hidden! */}
      {activeId && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="font-display text-xl font-bold">{activeTitle}</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                Phrase {sentenceIndex + 1} sur {totalSentences} · Vitesse : {speed}x · Texte original masqué
              </p>
            </div>
            <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
              {typedWords} mot(s) écrit(s)
            </div>
          </div>

          {/* Voice command toolbar (only visible during active dictation) */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={speaking}
              onClick={() => speakPart(activeId, sentenceIndex, "sentence")}
              className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Écouter la phrase
            </button>
            <button
              type="button"
              onClick={isPaused ? handleResume : handlePause}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {isPaused ? "Reprendre" : "Pause"}
            </button>
            <button
              type="button"
              onClick={() => speakPart(activeId, sentenceIndex, "word", wordIndex)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Répéter le mot
            </button>
            <button
              type="button"
              onClick={() => {
                const nextW = wordIndex + 1;
                setWordIndex(nextW);
                speakPart(activeId, sentenceIndex, "word", nextW);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Mot suivant
            </button>
            <button
              type="button"
              onClick={() => {
                const nextS = Math.min(totalSentences - 1, sentenceIndex + 1);
                setSentenceIndex(nextS);
                setWordIndex(0);
                speakPart(activeId, nextS, "sentence", 0);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Phrase suivante
            </button>
            <button
              type="button"
              onClick={() => adjustSpeed(-0.2)}
              className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs inline-flex items-center gap-1"
              title="Ralentir"
            >
              <Rewind className="w-3.5 h-3.5" />
              Ralentir
            </button>
            <button
              type="button"
              onClick={() => adjustSpeed(0.2)}
              className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs inline-flex items-center gap-1"
              title="Accélérer"
            >
              <FastForward className="w-3.5 h-3.5" />
              Accélérer
            </button>
            <button
              type="button"
              onClick={() => {
                setSentenceIndex(0);
                setWordIndex(0);
                speakPart(activeId, 0, "sentence", 0);
              }}
              className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Recommencer
            </button>
          </div>

          {voiceBanner && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              {voiceBanner}
            </div>
          )}

          {/* Distraction-free writing area — spellCheck disabled! */}
          <textarea
            rows={9}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            value={studentText}
            onChange={(e) => setStudentText(e.target.value)}
            placeholder="Écrivez exactement ce que le professeur dicte..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-base leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStudentText("")}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Eraser className="w-3.5 h-3.5" />
              Effacer ma saisie
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={finishDictation}
              className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
            >
              {loading ? "Correction en cours..." : "Terminer ma dictée"}
            </button>
          </div>
        </div>
      )}

      {/* Correction screen after validation */}
      {correction && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="font-display text-xl font-bold">Bilan de la dictée</h2>
              <p className="text-xs text-slate-500">{correction.baremeText}</p>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-2xl font-mono-tabular font-bold text-sky-600">
                {correction.score} / {correction.maxScore}
              </div>
              <div className="text-xs text-slate-500">
                {correction.correctWords}/{correction.wordCount} mots justes ({correction.successRate}%)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">Texte original</div>
              <p className="text-sm leading-relaxed">{correction.originalText}</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">Votre texte</div>
              <p className="text-sm leading-relaxed">
                {correction.studentText || "(Aucun mot saisi)"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5">
              <span className="font-semibold block text-emerald-700 dark:text-emerald-400 mb-1">
                Points forts
              </span>
              {correction.strengths}
            </div>
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/30 p-3.5">
              <span className="font-semibold block text-amber-700 dark:text-amber-300 mb-1">
                Notions à réviser
              </span>
              {correction.weaknesses}
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold">
              Explication des erreurs ({correction.errorCount})
            </h3>
            {correction.diffs.filter((d) => d.type !== "correct").length === 0 ? (
              <p className="text-sm text-emerald-600 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Aucune erreur ! Excellent travail.
              </p>
            ) : (
              <div className="space-y-2">
                {correction.diffs
                  .filter((d) => d.type !== "correct")
                  .map((d, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2 font-medium">
                        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        <span className="uppercase text-[11px] text-slate-500">
                          {d.category || d.type}
                        </span>
                        {d.actual && <span className="line-through text-red-600">{d.actual}</span>}
                        {d.expected && (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            → {d.expected}
                          </span>
                        )}
                      </div>
                      {d.explanation && (
                        <p className="text-slate-600 dark:text-slate-300">{d.explanation}</p>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCorrection(null)}
            className="px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium"
          >
            Faire une autre dictée
          </button>
        </div>
      )}
    </div>
  );
};

// ==========================================
// 2. ESPACE LECTURE (PROGRESSION 8 ÉTAPES)
// ==========================================

const READING_STAGES = [
  { stage: 1, label: "Lettres", sample: "a  e  i  o  u  m  p  l  t  s" },
  { stage: 2, label: "Sons", sample: "ou  oi  on  an  in  ch  gn  ph" },
  { stage: 3, label: "Syllabes", sample: "ma  mi  mo  pa  pi  po  la  li  lo  ta  ti" },
  { stage: 4, label: "Mots", sample: "maman  école  cahier  baobab  soleil  village" },
  {
    stage: 5,
    label: "Phrases",
    sample: "Fatou ouvre son cahier et lit la première phrase à voix haute.",
  },
  {
    stage: 6,
    label: "Paragraphes",
    sample:
      "Le matin à Dakar, les élèves rejoignent la cour de l'école. Ils saluent leurs camarades puis sortent leurs livres de lecture.",
  },
  {
    stage: 7,
    label: "Textes complets",
    sample:
      "Au pied du grand baobab, les enfants écoutaient attentivement le conteur. Chaque histoire rappelait le courage, l'entraide et le respect des anciens.",
  },
  {
    stage: 8,
    label: "Compréhension",
    sample:
      "La lecture attentive ne consiste pas seulement à prononcer les mots, mais aussi à comprendre les idées essentielles du texte.",
  },
];

export const ReadingSpace: React.FC<{ user: UserProfile }> = () => {
  const [stageIdx, setStageIdx] = useState(4); // Default Phrases
  const [targetText, setTargetText] = useState(READING_STAGES[4].sample);
  const [recording, setRecording] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState("");
  const [recognizedText, setRecognizedText] = useState("");
  const [analysis, setAnalysis] = useState<{
    expectedCount: number;
    recognizedCount: number;
    possibleOmissions: string[];
    uncertainties: Array<{ expected: string; heard: string; note: string }>;
    fluencyLabel: string;
    ratioPercent: number;
  } | null>(null);

  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  function selectStage(idx: number) {
    setStageIdx(idx);
    setTargetText(READING_STAGES[idx].sample);
    setAnalysis(null);
    setRecognizedText("");
  }

  const readHandleRef = useRef<PlaybackHandle | null>(null);

  async function professorReadAloud() {
    setVoiceBanner("");
    readHandleRef.current?.stop();
    readHandleRef.current = await playReadAloud(targetText, {
      rate: 0.94,
      onError: (msg) => setVoiceBanner(msg),
    });
  }

  async function toggleRecord() {
    if (recording) {
      mediaRecRef.current?.stop();
      setRecording(false);
      return;
    }
    setVoiceBanner("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceBanner(
        "Microphone non pris en charge. Vous pouvez saisir ce que vous avez lu ci-dessous."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const canCheck = typeof MediaRecorder.isTypeSupported === "function";
      const preferredMime =
        canCheck && MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : canCheck && MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : canCheck && MediaRecorder.isTypeSupported("audio/ogg")
          ? "audio/ogg"
          : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const stripped = (recorder.mimeType || preferredMime || "audio/webm").split(";")[0].trim();
        const cleanMime = stripped.startsWith("audio/") ? stripped : "audio/webm";
        const blob = new Blob(chunksRef.current, { type: cleanMime });
        if (blob.size < 150) {
          setVoiceBanner("Enregistrement trop court. Lisez un peu plus longtemps puis cliquez sur Arrêter.");
          return;
        }
        const base64 = await blobToBase64(blob);
        await submitReading(base64, cleanMime);
      };
      mediaRecRef.current = recorder;
      recorder.start(250);
      setRecording(true);
    } catch {
      setVoiceBanner(
        "Microphone inaccessible. Vous pouvez saisir ou corriger ce que vous avez lu ci-dessous."
      );
    }
  }

  async function submitReading(audioBase64?: string, mimeType?: string, manual?: string) {
    setAnalyzing(true);
    try {
      const res = await apiFetch<{
        recognizedText: string;
        analysis: typeof analysis;
        voiceUnavailable?: boolean;
        fallbackMessage?: string;
      }>("/api/reading/analyze", {
        method: "POST",
        body: JSON.stringify({
          stage: READING_STAGES[stageIdx].stage,
          stageLabel: READING_STAGES[stageIdx].label,
          targetText,
          audioBase64,
          mimeType,
          manualTranscript: manual,
        }),
      });
      if (res.voiceUnavailable) {
        setVoiceBanner(res.fallbackMessage || "Reconnaissance vocale en pause.");
      }
      setRecognizedText(res.recognizedText);
      setAnalysis(res.analysis);
    } catch {
      setVoiceBanner("Impossible d'analyser l'audio pour le moment.");
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-4 min-h-[170px]">
          <img
            src="/src/assets/images/reading_library_corner_1796203052362.jpg"
            alt="Coin lecture"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-8 p-6 space-y-3">
          <h2 className="font-display text-xl font-bold">
            Apprendre à lire — Progression en 8 étapes
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Écoutez d'abord le professeur lire le modèle, puis lisez à voix haute. Les incertitudes de transcription automatique sont toujours signalées à part.
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {READING_STAGES.map((st, idx) => (
              <button
                key={st.stage}
                type="button"
                onClick={() => selectStage(idx)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  stageIdx === idx
                    ? "bg-sky-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                {st.stage}. {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold">
              Étape {READING_STAGES[stageIdx].stage} : {READING_STAGES[stageIdx].label}
            </h3>
            <button
              type="button"
              onClick={professorReadAloud}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5 text-sky-600" />
              Écouter le professeur
            </button>
          </div>

          <textarea
            rows={4}
            value={targetText}
            onChange={(e) => setTargetText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 text-base leading-relaxed"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={analyzing}
              onClick={toggleRecord}
              className={`px-4 py-2.5 rounded-lg text-white text-sm font-medium inline-flex items-center gap-2 ${
                recording ? "bg-red-600 hover:bg-red-700" : "bg-sky-600 hover:bg-sky-700"
              }`}
            >
              {recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {recording ? "Arrêter et analyser" : analyzing ? "Analyse..." : "Lire au microphone"}
            </button>
          </div>

          {voiceBanner && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              {voiceBanner}
            </div>
          )}

          {/* Editable transcription so student never suffers from STT error */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-500">
              Transcription captée (modifiable si le micro a mal entendu un mot) :
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={recognizedText}
                onChange={(e) => setRecognizedText(e.target.value)}
                placeholder="Votre lecture transcrite apparaîtra ici..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => submitReading(undefined, undefined, recognizedText)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Recalculer
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="font-display text-base font-semibold">Analyse de lecture</h3>
          {analysis ? (
            <div className="space-y-4 text-sm">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-semibold text-sky-700 dark:text-sky-400">
                  {analysis.fluencyLabel}
                </div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                  Mots reconnus : {analysis.recognizedCount} / {analysis.expectedCount} (
                  {analysis.ratioPercent}%)
                </div>
              </div>

              {analysis.possibleOmissions.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1">
                    Omissions possibles :
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {analysis.possibleOmissions.join(", ")}
                  </p>
                </div>
              )}

              {analysis.uncertainties.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    Incertitudes de reconnaissance vocale :
                  </div>
                  {analysis.uncertainties.map((u, i) => (
                    <div
                      key={i}
                      className="text-xs rounded-lg border border-slate-200 dark:border-slate-800 p-2.5"
                    >
                      Attendu « {u.expected} » · Entendu « {u.heard} » — {u.note}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Enregistrez votre lecture pour obtenir un retour détaillé sur votre rythme et les mots reconnus.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
