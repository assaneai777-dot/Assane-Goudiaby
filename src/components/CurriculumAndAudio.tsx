import React, { useEffect, useRef, useState } from "react";
import {
  BookmarkPlus,
  CheckCircle2,
  Headphones,
  HelpCircle,
  Languages,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Search,
  Volume2,
} from "lucide-react";
import { apiFetch, createAudioFromBase64 } from "../lib/api";
import type { CurriculumItem, UserProfile } from "../types";
import { MathText } from "./MathText";

const CLASSES = [
  "Toutes",
  "CI",
  "CP",
  "CE1",
  "CE2",
  "CM1",
  "CM2",
  "6e",
  "5e",
  "4e",
  "3e",
  "Seconde",
  "Première",
  "Terminale",
];

const SUBJECTS = [
  "Toutes",
  "Mathématiques",
  "Français",
  "Philosophie",
  "Histoire",
  "Géographie",
  "Physique",
  "Chimie",
  "Sciences de la vie et de la Terre",
  "Anglais",
  "Économie",
  "Informatique",
  "Éducation civique et morale",
];

// ==========================================
// 1. MES LEÇONS (PROGRAMME SÉNÉGALAIS)
// ==========================================

export const LessonsSpace: React.FC<{
  user: UserProfile;
  onOpenInAudio: (title: string, text: string) => void;
}> = ({ user, onOpenInAudio }) => {
  const [items, setItems] = useState<CurriculumItem[]>([]);
  const [classeFilter, setClasseFilter] = useState<string>(user.classe || "Toutes");
  const [matiereFilter, setMatiereFilter] = useState<string>("Toutes");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<CurriculumItem | null>(null);
  const [aiNote, setAiNote] = useState("");
  const [loadingAi, setLoadingAi] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  useEffect(() => {
    fetchLessons();
  }, [classeFilter, matiereFilter]);

  async function fetchLessons() {
    const params = new URLSearchParams();
    if (classeFilter) params.set("classe", classeFilter);
    if (matiereFilter) params.set("matiere", matiereFilter);
    if (search.trim()) params.set("search", search.trim());
    try {
      const res = await apiFetch<{ items: CurriculumItem[] }>(
        `/api/curriculum?${params.toString()}`
      );
      setItems(res.items);
      if (res.items.length > 0 && !selected) {
        setSelected(res.items[0]);
      }
    } catch {
      // ignore
    }
  }

  async function markCompleted(item: CurriculumItem) {
    const nextStatus = item.user_status === "termine" ? "en_cours" : "termine";
    await apiFetch(`/api/curriculum/${item.id}/progress`, {
      method: "POST",
      body: JSON.stringify({ status: nextStatus }),
    });
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, user_status: nextStatus } : it))
    );
    if (selected?.id === item.id) {
      setSelected({ ...selected, user_status: nextStatus });
    }
  }

  async function saveToNotebook(item: CurriculumItem) {
    await apiFetch("/api/notebook", {
      method: "POST",
      body: JSON.stringify({
        matiere: item.matiere,
        chapitre: item.chapitre,
        title: item.lecon,
        content: `${item.objectifs}\n\n${item.contenu_officiel}`,
        examples_text: item.exercices.map((e) => `${e.question}\nCorrigé : ${e.corrige}`).join("\n\n"),
        is_fiche: 1,
      }),
    });
    setSavedNotice("Enregistré dans Mon cahier !");
    setTimeout(() => setSavedNotice(""), 2500);
  }

  async function askAiOnLesson(item: CurriculumItem, mode: "fr" | "wolof" | "simple") {
    setLoadingAi(true);
    setAiNote("");
    try {
      const prompt =
        mode === "wolof"
          ? `Explique cette leçon en Wolof simplement pour un élève de ${item.classe} : « ${item.lecon} ». Contenu : ${item.contenu_officiel}`
          : mode === "simple"
          ? `Explique cette leçon encore plus simplement avec un exemple du Sénégal : « ${item.lecon} ». Contenu : ${item.contenu_officiel}`
          : `Donne une fiche pédagogique complémentaire (expliquée par l'IA) pour bien maîtriser : « ${item.lecon} ».`;

      const res = await apiFetch<{ reply: string }>("/api/tutor/chat", {
        method: "POST",
        body: JSON.stringify({
          message: prompt,
          matiere: item.matiere,
          language: mode === "wolof" ? "wolof" : "fr",
        }),
      });
      setAiNote(res.reply);
    } catch (err: unknown) {
      setAiNote(err instanceof Error ? err.message : "Service pédagogique indisponible.");
    } finally {
      setLoadingAi(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
        <select
          value={classeFilter}
          onChange={(e) => setClasseFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
        >
          {CLASSES.map((c) => (
            <option key={c} value={c}>
              Classe : {c}
            </option>
          ))}
        </select>

        <select
          value={matiereFilter}
          onChange={(e) => setMatiereFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
        >
          {SUBJECTS.map((s) => (
            <option key={s} value={s}>
              Matière : {s}
            </option>
          ))}
        </select>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchLessons();
          }}
          className="flex-1 min-w-[220px] flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un chapitre ou une leçon..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium"
          >
            Filtrer
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Curriculum list */}
        <div className="lg:col-span-5 space-y-2.5 max-h-[650px] overflow-y-auto pr-1">
          {items.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
              Aucune leçon trouvée pour ce filtre. Essayez « Toutes » pour explorer l'ensemble du programme sénégalais.
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelected(item);
                  setAiNote("");
                }}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  selected?.id === item.id
                    ? "border-sky-600 bg-sky-50/70 dark:bg-sky-950/40"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                  <span className="font-medium text-sky-700 dark:text-sky-400">{item.classe}</span>
                  <span>·</span>
                  <span>{item.matiere}</span>
                  <span>·</span>
                  <span>
                    {item.type_source === "officiel" ? "Programme officiel" : "Ressource complémentaire"}
                  </span>
                </div>
                <div className="font-display font-semibold text-sm mt-1">{item.lecon}</div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 flex items-center justify-between">
                  <span className="truncate">{item.chapitre}</span>
                  {item.user_status === "termine" && (
                    <span className="inline-flex items-center gap-1 text-emerald-600 shrink-0 ml-2">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Terminée
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Selected lesson detail */}
        <div className="lg:col-span-7">
          {selected ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="space-y-1.5 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                  <span>{selected.classe}</span>
                  <span>·</span>
                  <span>Série {selected.serie}</span>
                  <span>·</span>
                  <span>{selected.matiere}</span>
                  <span>·</span>
                  <span className="font-medium">
                    {selected.type_source === "officiel"
                      ? "Contenu officiel"
                      : "Ressource pédagogique complémentaire"}
                  </span>
                </div>
                <h2 className="font-display text-2xl font-bold">{selected.lecon}</h2>
                <p className="text-xs text-slate-500">
                  Source : {selected.source_officielle} · Vérifié le {selected.date_verification}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-sky-700 dark:text-sky-400">
                  Objectifs pédagogiques
                </h3>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {selected.objectifs}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Notions du programme</h3>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm leading-relaxed">
                  <MathText text={selected.contenu_officiel} />
                </div>
              </div>

              {/* Action bar */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenInAudio(
                      selected.lecon,
                      `${selected.lecon}. ${selected.objectifs} ${selected.contenu_officiel}`
                    )
                  }
                  className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  Écouter la leçon
                </button>
                <button
                  type="button"
                  onClick={() => askAiOnLesson(selected, "simple")}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-sky-600" />
                  Expliquer plus simplement (IA)
                </button>
                <button
                  type="button"
                  onClick={() => askAiOnLesson(selected, "wolof")}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Languages className="w-3.5 h-3.5 text-sky-600" />
                  Expliquer en Wolof
                </button>
                <button
                  type="button"
                  onClick={() => saveToNotebook(selected)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-sky-600" />
                  Ajouter au cahier
                </button>
                <button
                  type="button"
                  onClick={() => markCompleted(selected)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
                    selected.user_status === "termine"
                      ? "bg-emerald-600 text-white"
                      : "border border-emerald-600 text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {selected.user_status === "termine" ? "Leçon terminée" : "Marquer comme terminée"}
                </button>
              </div>

              {savedNotice && (
                <p className="text-xs text-emerald-600 font-medium">{savedNotice}</p>
              )}

              {loadingAi && (
                <p className="text-xs text-slate-500">Préparation de l'explication personnalisée...</p>
              )}

              {aiNote && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/30 p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                    Explication générée par Jäng AI (complément pédagogique)
                  </div>
                  <MathText text={aiNote} className="text-sm" />
                </div>
              )}

              {/* Exercises in lesson */}
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold">Exercices d'application et corrigés</h3>
                {selected.exercices.map((ex, i) => (
                  <details
                    key={i}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 text-sm"
                  >
                    <summary className="font-medium cursor-pointer">
                      <span className="inline-block align-top">
                        <MathText text={`Exercice ${i + 1} : ${ex.question}`} />
                      </span>
                    </summary>
                    <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                      <MathText
                        text={`Indice : ${ex.indice}`}
                        className="text-amber-700 dark:text-amber-300"
                      />
                      <MathText
                        text={`Corrigé : ${ex.corrige}`}
                        className="text-emerald-700 dark:text-emerald-400 font-medium"
                      />
                    </div>
                  </details>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              Sélectionnez une leçon dans la liste pour afficher son contenu complet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ==========================================
// 2. AUDIO & LEÇONS VOCALES
// ==========================================

export const AudioSpace: React.FC<{
  user: UserProfile;
  initialTitle?: string;
  initialText?: string;
}> = ({ user, initialTitle, initialText }) => {
  const [title, setTitle] = useState(
    initialTitle || `Séance audio — Programme de ${user.classe}`
  );
  const [text, setText] = useState(
    initialText ||
      "Bienvenue dans votre espace audio Jäng AI. Collez ici une leçon ou choisissez un cours depuis Mes leçons pour l'écouter paragraphe par paragraphe avec une voix naturelle."
  );
  const [paragraphIndex, setParagraphIndex] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState("");
  const [aiSupport, setAiSupport] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (initialTitle) setTitle(initialTitle);
    if (initialText) {
      setText(initialText);
      setParagraphIndex(0);
    }
  }, [initialTitle, initialText]);

  const paragraphs = text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  async function playParagraph(idx: number) {
    const target = paragraphs[idx] ?? text;
    if (!target) return;
    setParagraphIndex(idx);
    setVoiceBanner("");
    setLoadingAudio(true);
    audioRef.current?.pause();

    try {
      const res = await apiFetch<{
        audioBase64?: string;
        mimeType?: string;
        voiceUnavailable?: boolean;
        fallbackMessage?: string;
      }>("/api/voice/tts", {
        method: "POST",
        body: JSON.stringify({
          text: target,
          style: `Professeur clair et posé expliquant une leçon à un élève de ${user.classe}`,
        }),
      });
      if (res.voiceUnavailable) {
        setVoiceBanner(
          res.fallbackMessage ||
            "Attendez quelques minutes, je vous reviens pour la voix — continuons par écrit en attendant."
        );
        setIsPlaying(false);
        return;
      }
      if (res.audioBase64) {
        const audio = createAudioFromBase64(res.audioBase64, res.mimeType);
        audio.playbackRate = playbackRate;
        audio.onended = () => setIsPlaying(false);
        audioRef.current = audio;
        await audio.play();
        setIsPlaying(true);
      }
    } catch {
      setVoiceBanner(
        "Attendez quelques minutes, je vous reviens pour la voix — continuons par écrit en attendant."
      );
      setIsPlaying(false);
    } finally {
      setLoadingAudio(false);
    }
  }

  function togglePauseResume() {
    const a = audioRef.current;
    if (!a) {
      playParagraph(paragraphIndex);
      return;
    }
    if (a.paused) {
      a.playbackRate = playbackRate;
      a.play();
      setIsPlaying(true);
    } else {
      a.pause();
      setIsPlaying(false);
    }
  }

  function changeSpeed(rate: number) {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }

  async function askQuickFollowup(kind: "encore" | "exemple" | "simple" | "wolof") {
    setAiSupport("Préparation de la réponse...");
    const promptMap = {
      encore: `Explique encore autrement ce passage : "${paragraphs[paragraphIndex] || text}"`,
      exemple: `Donne-moi un exemple concret pour illustrer ce passage : "${paragraphs[paragraphIndex] || text}"`,
      simple: `Explique plus simplement pour un élève de ${user.classe} : "${paragraphs[paragraphIndex] || text}"`,
      wolof: `Explique en Wolof ce passage : "${paragraphs[paragraphIndex] || text}"`,
    };
    try {
      const res = await apiFetch<{ reply: string }>("/api/tutor/chat", {
        method: "POST",
        body: JSON.stringify({
          message: promptMap[kind],
          language: kind === "wolof" ? "wolof" : "fr",
        }),
      });
      setAiSupport(res.reply);
    } catch (err: unknown) {
      setAiSupport(err instanceof Error ? err.message : "Service indisponible.");
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <p className="text-xs text-slate-500">
            Navigation par paragraphe · Vitesse réglable · Explications interactives
          </p>
        </div>

        {/* Audio transport controls */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadingAudio}
              onClick={togglePauseResume}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-2"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {loadingAudio ? "Préparation..." : isPlaying ? "Pause" : "Écouter"}
            </button>
            <button
              type="button"
              onClick={() => playParagraph(paragraphIndex)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Répéter
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 mr-1">Vitesse :</span>
            {[0.75, 1, 1.25].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => changeSpeed(r)}
                className={`px-2.5 py-1 text-xs rounded-md font-mono-tabular ${
                  playbackRate === r
                    ? "bg-sky-600 text-white"
                    : "bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                }`}
              >
                {r}x
              </button>
            ))}
          </div>
        </div>

        {voiceBanner && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            {voiceBanner}
          </div>
        )}

        {/* Paragraphs navigation */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500">
            Paragraphes ({paragraphs.length}) — cliquez pour écouter un passage précis :
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {paragraphs.map((p, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => playParagraph(idx)}
                className={`w-full text-left p-3 rounded-lg border text-sm transition-colors flex items-start gap-2.5 ${
                  paragraphIndex === idx
                    ? "border-sky-600 bg-sky-50/70 dark:bg-sky-950/40"
                    : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <Volume2 className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>{p}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Quick pedagogy prompts */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => askQuickFollowup("encore")}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5 text-sky-600" />
            Explique encore
          </button>
          <button
            type="button"
            onClick={() => askQuickFollowup("exemple")}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
          >
            <Lightbulb className="w-3.5 h-3.5 text-sky-600" />
            Donne-moi un exemple
          </button>
          <button
            type="button"
            onClick={() => askQuickFollowup("simple")}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
          >
            <HelpCircle className="w-3.5 h-3.5 text-sky-600" />
            Explique plus simplement
          </button>
          <button
            type="button"
            onClick={() => askQuickFollowup("wolof")}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
          >
            <Languages className="w-3.5 h-3.5 text-sky-600" />
            Explique en Wolof
          </button>
        </div>

        {aiSupport && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm leading-relaxed">
            <MathText text={aiSupport} />
          </div>
        )}
      </div>

      {/* Text editor to load custom text */}
      <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <h3 className="font-display text-base font-semibold">Texte à écouter</h3>
        <p className="text-xs text-slate-500">
          Vous pouvez modifier ou coller n'importe quelle leçon ci-dessous pour l'écouter immédiatement.
        </p>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
        />
        <textarea
          rows={12}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setParagraphIndex(0);
          }}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed"
        />
      </div>
    </div>
  );
};
