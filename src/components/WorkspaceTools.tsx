import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Plus,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Target,
  Trash2,
} from "lucide-react";
import { apiFetch, downloadGeneratedFile } from "../lib/api";
import type {
  GeneratedDoc,
  LearningGoal,
  NotebookEntry,
  ServiceStatus,
  UploadedDoc,
  UserProfile,
} from "../types";
import { MathText } from "./MathText";
import { WhatsAppBotPanel } from "./WhatsAppBotPanel";

const SUBJECTS = [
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
// 1. MON CAHIER NUMÉRIQUE
// ==========================================

export const NotebookSpace: React.FC<{ user: UserProfile }> = () => {
  const [entries, setEntries] = useState<NotebookEntry[]>([]);
  const [matiere, setMatiere] = useState("Mathématiques");
  const [chapitre, setChapitre] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [examplesText, setExamplesText] = useState("");
  const [isFiche, setIsFiche] = useState(false);
  const [filterMatiere, setFilterMatiere] = useState("Toutes");

  useEffect(() => {
    loadEntries();
  }, []);

  async function loadEntries() {
    try {
      const data = await apiFetch<{ entries: NotebookEntry[] }>("/api/notebook");
      setEntries(data.entries);
    } catch {
      // ignore
    }
  }

  async function addEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await apiFetch("/api/notebook", {
      method: "POST",
      body: JSON.stringify({
        matiere,
        chapitre: chapitre.trim() || "Cours général",
        title: title.trim(),
        content: content.trim(),
        examples_text: examplesText.trim(),
        is_fiche: isFiche,
      }),
    });
    setTitle("");
    setContent("");
    setExamplesText("");
    loadEntries();
  }

  async function removeEntry(id: number) {
    await apiFetch(`/api/notebook/${id}`, { method: "DELETE" });
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }

  const visibleEntries =
    filterMatiere === "Toutes"
      ? entries
      : entries.filter((e) => e.matiere === filterMatiere);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={addEntry}
        className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5"
      >
        <h2 className="font-display text-lg font-bold">Ajouter une note ou fiche de révision</h2>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium mb-1">Matière</label>
            <select
              value={matiere}
              onChange={(e) => setMatiere(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Chapitre</label>
            <input
              type="text"
              value={chapitre}
              onChange={(e) => setChapitre(e.target.value)}
              placeholder="ex. Chapitre 2"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Titre de la leçon / fiche</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ex. Théorème de Pythagore"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Notes et définitions</label>
          <textarea
            rows={5}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Rédigez vos notes de cours..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Exemples ou exercices associés</label>
          <textarea
            rows={2}
            value={examplesText}
            onChange={(e) => setExamplesText(e.target.value)}
            placeholder="Un exemple concret pour bien mémoriser..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={isFiche}
            onChange={(e) => setIsFiche(e.target.checked)}
          />
          Enregistrer comme fiche de révision synthétique
        </label>

        <button
          type="submit"
          className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Enregistrer dans mon cahier
        </button>
      </form>

      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold">
            Mes pages de cahier ({visibleEntries.length})
          </h3>
          <select
            value={filterMatiere}
            onChange={(e) => setFilterMatiere(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          >
            <option value="Toutes">Toutes les matières</option>
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {visibleEntries.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
            Votre cahier numérique est encore vide. Ajoutez une première leçon ou fiche à gauche.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleEntries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 flex items-center gap-2">
                      <span className="font-medium text-sky-600">{entry.matiere}</span>
                      <span>·</span>
                      <span>{entry.chapitre}</span>
                      {entry.is_fiche === 1 && (
                        <>
                          <span>·</span>
                          <span className="font-medium">Fiche de révision</span>
                        </>
                      )}
                    </div>
                    <h4 className="font-display text-base font-bold mt-0.5">{entry.title}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeEntry(entry.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                    aria-label="Supprimer cette page"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <MathText
                  text={entry.content}
                  className="text-sm text-slate-700 dark:text-slate-300"
                />
                {entry.examples_text && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                    <MathText text={`Exemples : ${entry.examples_text}`} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ==========================================
// 2. RÉVISIONS CIBLÉES
// ==========================================

export const RevisionsSpace: React.FC<{ user: UserProfile }> = () => {
  const [matiere, setMatiere] = useState("Mathématiques");
  const [chapitre, setChapitre] = useState("");
  const [focusWeaknesses, setFocusWeaknesses] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [quiz, setQuiz] = useState<{
    title: string;
    questions: Array<{ question: string; hint?: string; answer?: string }>;
  } | null>(null);
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  async function generateQuiz() {
    setLoading(true);
    setError("");
    setRevealed({});
    try {
      const res = await apiFetch<{ revision: typeof quiz }>("/api/revisions/generate", {
        method: "POST",
        body: JSON.stringify({ matiere, chapitre, focusWeaknesses }),
      });
      setQuiz(res.revision);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Service indisponible.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="font-display text-xl font-bold">Séance de révision rapide</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <select
            value={matiere}
            onChange={(e) => setMatiere(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={chapitre}
            onChange={(e) => setChapitre(e.target.value)}
            placeholder="Chapitre précis (optionnel)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={loading}
            onClick={generateQuiz}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Création..." : "Lancer 4 questions de révision"}
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs cursor-pointer text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={focusWeaknesses}
            onChange={(e) => setFocusWeaknesses(e.target.checked)}
          />
          Prendre en compte mes difficultés précédentes (dictées et exercices corrigés)
        </label>

        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>

      {quiz && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="font-display text-lg font-bold">{quiz.title}</h3>
          <div className="space-y-3">
            {quiz.questions.map((q, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2"
              >
                <div className="text-xs font-medium text-slate-500 tabular-nums">
                  Question {idx + 1}
                </div>
                <MathText text={q.question} className="text-sm font-medium" />
                {q.hint && (
                  <MathText
                    text={`Indice : ${q.hint}`}
                    className="text-xs text-amber-700 dark:text-amber-300"
                  />
                )}
                {q.answer && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setRevealed((r) => ({ ...r, [idx]: !r[idx] }))}
                      className="text-xs text-sky-600 hover:underline font-medium"
                    >
                      {revealed[idx] ? "Masquer la réponse" : "Voir la réponse"}
                    </button>
                    {revealed[idx] && (
                      <div className="mt-2 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-lg">
                        <MathText text={q.answer} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ==========================================
// 3. BIBLIOTHÈQUE PERSONNELLE
// ==========================================

export const LibrarySpace: React.FC = () => {
  const [uploads, setUploads] = useState<UploadedDoc[]>([]);
  const [generated, setGenerated] = useState<GeneratedDoc[]>([]);
  const [notes, setNotes] = useState<NotebookEntry[]>([]);

  useEffect(() => {
    apiFetch<{ uploads: UploadedDoc[] }>("/api/documents/uploads")
      .then((d) => setUploads(d.uploads))
      .catch(() => {});
    apiFetch<{ documents: GeneratedDoc[] }>("/api/generated")
      .then((d) => setGenerated(d.documents))
      .catch(() => {});
    apiFetch<{ entries: NotebookEntry[] }>("/api/notebook")
      .then((d) => setNotes(d.entries))
      .catch(() => {});
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h3 className="font-display text-base font-semibold">
          Documents créés ({generated.length})
        </h3>
        {generated.length === 0 ? (
          <p className="text-xs text-slate-500">Aucun document généré.</p>
        ) : (
          generated.map((doc) => (
            <div
              key={doc.id}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium truncate">{doc.title}</div>
                <div className="text-slate-500 uppercase">{doc.format}</div>
              </div>
              <button
                type="button"
                onClick={() => downloadGeneratedFile(doc.id, `${doc.title}.${doc.format}`)}
                className="p-1.5 rounded-md bg-sky-50 dark:bg-sky-950 text-sky-600 shrink-0"
                title="Télécharger"
              >
                <Download className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h3 className="font-display text-base font-semibold">
          Fiches et leçons ({notes.length})
        </h3>
        {notes.length === 0 ? (
          <p className="text-xs text-slate-500">Aucune fiche dans votre cahier.</p>
        ) : (
          notes.map((n) => (
            <div
              key={n.id}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-0.5"
            >
              <div className="font-medium truncate">{n.title}</div>
              <div className="text-slate-500">
                {n.matiere} · {n.chapitre}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h3 className="font-display text-base font-semibold">
          Fichiers importés ({uploads.length})
        </h3>
        {uploads.length === 0 ? (
          <p className="text-xs text-slate-500">Aucun document importé.</p>
        ) : (
          uploads.map((u) => (
            <div
              key={u.id}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-0.5"
            >
              <div className="font-medium truncate">{u.filename}</div>
              <div className="text-slate-500 tabular-nums">
                {u.page_count} page(s) · {Math.round(u.size_bytes / 1024)} Ko
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// ==========================================
// 4. CRÉATIONS (GÉNÉRATION RÉELLE PDF, DOCX, XLSX, PPTX, ZIP)
// ==========================================

export const CreationsSpace: React.FC<{ user: UserProfile }> = () => {
  const [title, setTitle] = useState("");
  const [matiere, setMatiere] = useState("Français");
  const [format, setFormat] = useState<"pdf" | "docx" | "xlsx" | "pptx" | "zip">("pdf");
  const [topic, setTopic] = useState("");
  const [useAi, setUseAi] = useState(true);
  const [loading, setLoading] = useState(false);
  const [docs, setDocs] = useState<GeneratedDoc[]>([]);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    sections: Array<{ heading: string; body: string; bullets?: string[] }>;
  } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    loadDocs();
  }, []);

  async function loadDocs() {
    try {
      const data = await apiFetch<{ documents: GeneratedDoc[] }>("/api/generated");
      setDocs(data.documents);
    } catch {
      // ignore
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !topic.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{
        document: GeneratedDoc;
        payload: {
          title: string;
          sections: Array<{ heading: string; body: string; bullets?: string[] }>;
        };
      }>("/api/generated", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          matiere,
          format,
          topic: topic.trim(),
          useAiEnrichment: useAi,
        }),
      });
      setPreviewDoc(res.payload);
      loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur lors de la création.");
    } finally {
      setLoading(false);
    }
  }

  const formatOptions: Array<{
    id: "pdf" | "docx" | "xlsx" | "pptx" | "zip";
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: "pdf", label: "PDF", icon: <FileText className="w-4 h-4" /> },
    { id: "docx", label: "Word (.docx)", icon: <FileText className="w-4 h-4" /> },
    { id: "xlsx", label: "Excel (.xlsx)", icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: "pptx", label: "PowerPoint (.pptx)", icon: <Presentation className="w-4 h-4" /> },
    { id: "zip", label: "Pack ZIP", icon: <FolderArchive className="w-4 h-4" /> },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleCreate}
        className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <div>
          <h2 className="font-display text-xl font-bold">Créer un document téléchargeable</h2>
          <p className="text-xs text-slate-500 mt-1">
            Générez de vrais fichiers PDF, Word, Excel, PowerPoint ou ZIP pour vos révisions hors ligne.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Titre du document</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="ex. Fiche Révision Bac SVT"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Matière</label>
            <select
              value={matiere}
              onChange={(e) => setMatiere(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5">Format du fichier</label>
          <div className="flex flex-wrap gap-2">
            {formatOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id)}
                className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors ${
                  format === opt.id
                    ? "bg-sky-600 text-white border-sky-600"
                    : "border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {opt.icon}
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Sujet ou contenu souhaité</label>
          <textarea
            rows={4}
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Décrivez la leçon, les exercices ou la présentation à générer..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={useAi}
            onChange={(e) => setUseAi(e.target.checked)}
          />
          Structurer et enrichir le contenu avec Jäng AI
        </label>

        {error && <p className="text-xs text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
        >
          {loading ? "Génération du fichier..." : "Générer le document"}
        </button>
      </form>

      <div className="lg:col-span-6 space-y-4">
        {previewDoc && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="text-xs font-semibold text-sky-600">Aperçu du contenu généré</div>
            <h3 className="font-display text-lg font-bold">{previewDoc.title}</h3>
            {previewDoc.sections.map((s, idx) => (
              <div key={idx} className="space-y-1 text-xs">
                <div className="font-semibold">{s.heading}</div>
                <p className="text-slate-600 dark:text-slate-400">{s.body}</p>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="font-display text-base font-semibold">
            Mes fichiers prêts au téléchargement ({docs.length})
          </h3>
          {docs.length === 0 ? (
            <p className="text-xs text-slate-500">Aucun fichier généré pour le moment.</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {docs.map((d) => (
                <div
                  key={d.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{d.title}</div>
                    <div className="text-xs text-slate-500 uppercase">
                      {d.format} · {d.content_summary}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadGeneratedFile(d.id, `${d.title}.${d.format}`)}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Télécharger
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ==========================================
// 5. MA PROGRESSION (DONNÉES RÉELLES UNIQUEMENT)
// ==========================================

export const ProgressSpace: React.FC = () => {
  const [data, setData] = useState<{
    lessonsCompleted: number;
    lessonsInProgress: number;
    subjectsStudied: string[];
    exercises: Array<{
      id: number;
      title: string;
      matiere: string;
      score: number | null;
      max_score: number;
    }>;
    dictations: Array<{
      id: number;
      title: string;
      score: number | null;
      max_score: number;
      strengths: string;
      weaknesses: string;
    }>;
    reading: Array<{ stage: number; stage_label: string; completed: number }>;
    goals: LearningGoal[];
    notebookCount: number;
  } | null>(null);
  const [goalMatiere, setGoalMatiere] = useState("Mathématiques");
  const [goalText, setGoalText] = useState("");

  useEffect(() => {
    loadProgress();
  }, []);

  async function loadProgress() {
    try {
      const res = await apiFetch<NonNullable<typeof data>>("/api/progress");
      setData(res);
    } catch {
      // ignore
    }
  }

  async function addGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!goalText.trim()) return;
    await apiFetch("/api/goals", {
      method: "POST",
      body: JSON.stringify({ matiere: goalMatiere, objectif: goalText.trim() }),
    });
    setGoalText("");
    loadProgress();
  }

  async function toggleGoal(goal: LearningGoal) {
    await apiFetch(`/api/goals/${goal.id}`, {
      method: "PATCH",
      body: JSON.stringify({ completed: goal.completed === 0 }),
    });
    loadProgress();
  }

  if (!data) {
    return <div className="text-sm text-slate-500">Chargement de vos résultats réels...</div>;
  }

  const scoredDicts = data.dictations.filter((d) => d.score !== null);
  const scoredEx = data.exercises.filter((e) => e.score !== null);

  return (
    <div className="space-y-6">
      {/* Real metric strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Leçons terminées</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">
            {data.lessonsCompleted}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Exercices corrigés</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">{scoredEx.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Dictées terminées</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">{scoredDicts.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Fiches dans le cahier</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">{data.notebookCount}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Real bar chart of dictation & exercise scores */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="font-display text-lg font-bold">Notes obtenues (données réelles)</h3>
          {scoredDicts.length === 0 && scoredEx.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">
              Aucune note enregistrée pour le moment. Terminez un exercice ou une dictée pour voir apparaître vos résultats réels ici.
            </p>
          ) : (
            <div className="space-y-3">
              {scoredDicts.slice(0, 6).map((d) => {
                const pct = Math.round(((d.score || 0) / (d.max_score || 20)) * 100);
                return (
                  <div key={`d-${d.id}`} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium truncate">Dictée · {d.title}</span>
                      <span className="font-mono-tabular font-semibold text-sky-600">
                        {d.score}/{d.max_score}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-600 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {scoredEx.slice(0, 6).map((e) => {
                const pct = Math.round(((e.score || 0) / (e.max_score || 20)) * 100);
                return (
                  <div key={`e-${e.id}`} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium truncate">
                        {e.matiere} · {e.title}
                      </span>
                      <span className="font-mono-tabular font-semibold text-emerald-600">
                        {e.score}/{e.max_score}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Learning goals */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-sky-600" />
            <h3 className="font-display text-lg font-bold">Mes objectifs d'apprentissage</h3>
          </div>
          <form onSubmit={addGoal} className="space-y-2">
            <div className="flex gap-2">
              <select
                value={goalMatiere}
                onChange={(e) => setGoalMatiere(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={goalText}
                onChange={(e) => setGoalText(e.target.value)}
                placeholder="Ex. Maîtriser le théorème de Thalès"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-sky-600 text-white text-xs font-medium"
            >
              Ajouter un objectif
            </button>
          </form>

          <div className="space-y-2">
            {data.goals.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => toggleGoal(g)}
                className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-2.5 text-xs"
              >
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${
                    g.completed ? "text-emerald-600" : "text-slate-300"
                  }`}
                />
                <div className={g.completed ? "line-through text-slate-400" : ""}>
                  <span className="font-semibold">{g.matiere} : </span>
                  {g.objectif}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// 6. PARAMÈTRES (PROFIL, THÈME, DISPONIBILITÉ ANONYME)
// ==========================================

export const SettingsSpace: React.FC<{
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}> = ({ user, onUserUpdated }) => {
  const [classe, setClasse] = useState(user.classe);
  const [serie, setSerie] = useState(user.serie);
  const [themePref, setThemePref] = useState<"light" | "dark">(user.theme_pref);
  const [langPref, setLangPref] = useState<"fr" | "wolof">(user.lang_pref);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState<ServiceStatus | null>(null);

  useEffect(() => {
    apiFetch<ServiceStatus>("/api/services/status")
      .then(setStatus)
      .catch(() => {});
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      const res = await apiFetch<{ user: UserProfile }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          classe,
          serie,
          theme_pref: themePref,
          lang_pref: langPref,
        }),
      });
      onUserUpdated(res.user);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={saveProfile}
        className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <h2 className="font-display text-xl font-bold">Profil scolaire et préférences</h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-xs text-slate-500 block">Élève</span>
            <span className="font-medium">
              {user.prenom} {user.nom}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Identifiant</span>
            <span className="font-medium">@{user.username}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Classe actuelle</label>
            <select
              value={classe}
              onChange={(e) => setClasse(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {[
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
              ].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Série (Lycée)</label>
            <select
              value={serie}
              onChange={(e) => setSerie(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {["", "L1", "L2", "L'", "S1", "S2", "S3", "G / STEG", "T"].map((s) => (
                <option key={s || "none"} value={s}>
                  {s || "Non applicable"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Apparence</label>
            <select
              value={themePref}
              onChange={(e) => setThemePref(e.target.value as "light" | "dark")}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="light">Mode clair</option>
              <option value="dark">Mode sombre</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Langue par défaut</label>
            <select
              value={langPref}
              onChange={(e) => setLangPref(e.target.value as "fr" | "wolof")}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="fr">Français</option>
              <option value="wolof">Français + Explications Wolof</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
        >
          {saving ? "Enregistrement..." : "Enregistrer mes paramètres"}
        </button>
        {saved && (
          <span className="ml-3 text-xs text-emerald-600 font-medium">Paramètres enregistrés !</span>
        )}
      </form>

      {/* Availability monitor — strictly ZERO API key names or model names */}
      <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-sky-600" />
          <h3 className="font-display text-lg font-bold">Disponibilité des services (0 F CFA)</h3>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          Jäng AI fonctionne exclusivement avec des accès gratuits et bascule automatiquement entre canaux disponibles en cas de forte affluence. Aucune facturation payante n'est déclenchée.
        </p>

        {status ? (
          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-sm">Professeur pédagogique et analyse</div>
                <div className="text-slate-500 tabular-nums">
                  {status.pedagogy.tier} · {status.pedagogy.callsToday} appel(s) aujourd'hui
                </div>
              </div>
              <span
                className={`font-semibold ${
                  status.pedagogy.available
                    ? "text-emerald-600"
                    : status.pedagogy.configured
                    ? "text-amber-600"
                    : "text-red-600"
                }`}
              >
                {status.pedagogy.available
                  ? "Disponible"
                  : status.pedagogy.configured
                  ? "Pause temporaire"
                  : "Non configuré"}
              </span>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-sm">Synthèse et reconnaissance vocales</div>
                <div className="text-slate-500 tabular-nums">
                  {status.voice.tier} · {status.voice.callsToday} appel(s) aujourd'hui
                </div>
              </div>
              <span
                className={`font-semibold ${
                  status.voice.available
                    ? "text-emerald-600"
                    : status.voice.configured
                    ? "text-amber-600"
                    : "text-red-600"
                }`}
              >
                {status.voice.available
                  ? "Disponible"
                  : status.voice.configured
                  ? "Mode écrit actif"
                  : "Non configuré"}
              </span>
            </div>

            {status.media && (
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-sm">Studio Vidéo & Images</div>
                  <div className="text-slate-500">
                    Images : {status.media.imageReady ? "Prêt" : "Indisponible"} · Génération vidéo : {status.media.json2videoConfigured ? "Prête" : "Non activée"}
                  </div>
                </div>
                <span className="font-semibold text-emerald-600">
                  Disponible
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Chargement de l'état des services...</p>
        )}
      </div>

      <div className="lg:col-span-12">
        <WhatsAppBotPanel />
      </div>
    </div>
  );
};
