import React, { useState } from "react";
import { BookOpen, Feather, PenTool, Sparkles } from "lucide-react";
import { apiFetch } from "../lib/api";
import type { UserProfile } from "../types";

type FrenchTab =
  | "grammaire"
  | "conjugaison"
  | "orthographe"
  | "vocabulaire"
  | "comprehension"
  | "litterature"
  | "methodologie"
  | "poesie"
  | "redaction"
  | "dissertation"
  | "commentaire";

interface VersificationResult {
  technical: {
    lineCount: number;
    rhymeDisposition: string;
    lines: Array<{
      lineNumber: number;
      text: string;
      totalSyllables: number;
      meterName: string;
      rhymeEnding: string;
      wordSyllables: Array<{
        word: string;
        syllables: string[];
        count: number;
        note?: string;
      }>;
    }>;
  };
  literaryComment?: string;
}

const FRENCH_RUBRICS: Array<{
  id: FrenchTab;
  label: string;
  topics: string[];
  summary: string;
}> = [
  {
    id: "grammaire",
    label: "A. Grammaire",
    topics: [
      "Classes grammaticales",
      "Nature et fonction",
      "Types et formes de phrases",
      "Phrase simple et complexe",
      "Propositions indépendantes, principales et subordonnées",
      "Accords et compléments",
      "Voix active et passive",
    ],
    summary:
      "Maîtriser la structure de la phrase française, distinguer la nature d'un mot de sa fonction et analyser les propositions.",
  },
  {
    id: "conjugaison",
    label: "B. Conjugaison",
    topics: [
      "Présent, imparfait, passé simple, passé composé",
      "Plus-que-parfait et futur simple",
      "Conditionnel et subjonctif",
      "Impératif et verbes irréguliers",
      "Valeurs des temps dans le récit",
    ],
    summary:
      "Conjuguer avec précision à tous les modes et comprendre les valeurs d'emploi des temps (action de premier plan, arrière-plan, hypothèse).",
  },
  {
    id: "orthographe",
    label: "C. Orthographe",
    topics: [
      "Accords dans le groupe nominal et sujet-verbe",
      "Homophones (a/à, et/est, son/sont, ces/ses, on/ont)",
      "Accord des participes passés (être, avoir, pronominaux)",
      "Orthographe lexicale et ponctuation",
    ],
    summary:
      "Éviter les fautes d'accord les plus fréquentes grâce à des règles claires et des astuces de substitution.",
  },
  {
    id: "vocabulaire",
    label: "D. Vocabulaire & expression",
    topics: [
      "Synonymes et antonymes",
      "Familles de mots (préfixes, radicaux, suffixes)",
      "Champs lexicaux",
      "Figures de style (métaphore, comparaison, anaphore, hyperbole...)",
      "Enrichissement et construction des phrases",
    ],
    summary:
      "Enrichir son expression écrite et orale en identifiant les nuances de sens et les images littéraires.",
  },
  {
    id: "comprehension",
    label: "E. Compréhension & analyse",
    topics: [
      "Idée principale et idées secondaires",
      "Genres littéraires et registres (lyrique, tragique, comique, épique, pathétique)",
      "Procédés d'écriture",
      "Repérage de la thèse et des arguments",
    ],
    summary:
      "Lire un texte en profondeur pour dégager son sens explicite et implicite ainsi que l'intention de l'auteur.",
  },
  {
    id: "litterature",
    label: "F. Littérature",
    topics: [
      "Littérature sénégalaise (Senghor, Birago Diop, Mariama Bâ, Sembène Ousmane, Cheikh Hamidou Kane)",
      "Littérature africaine (Camara Laye, Ahmadou Kourouma, Aimé Césaire)",
      "Littérature française et mouvements littéraires",
      "Genres : roman, théâtre, poésie, nouvelle, conte",
    ],
    summary:
      "Explorer les grandes œuvres et auteurs étudiés au Sénégal du collège au Baccalauréat.",
  },
  {
    id: "methodologie",
    label: "G. Méthodologie générale",
    topics: [
      "Résumé et contraction de texte",
      "Introduction, développement et conclusion",
      "Argumentation et transitions",
      "Rédaction structurée",
    ],
    summary:
      "Acquérir des méthodes fiables pour organiser sa pensée, contracter un texte sans le trahir et rédiger efficacement.",
  },
];

function getLevelDissertationGuide(classe: string): {
  title: string;
  steps: string[];
} {
  if (["CI", "CP", "CE1", "CE2", "CM1", "CM2"].includes(classe)) {
    return {
      title: `Expression écrite et paragraphe argumenté (${classe})`,
      steps: [
        "1. Lire le texte ou le sujet et dire de quoi il parle.",
        "2. Trouver les 2 ou 3 idées principales.",
        "3. Construire des phrases claires (sujet + verbe + complément).",
        "4. Donner son avis personnel et le justifier avec un exemple.",
      ],
    };
  }
  if (["6e", "5e"].includes(classe)) {
    return {
      title: `Initiation au paragraphe organisé (${classe})`,
      steps: [
        "1. Présenter le thème et le sujet posé.",
        "2. Formuler une idée claire par paragraphe.",
        "3. Justifier chaque idée par un exemple concret.",
        "4. Conclure en répondant simplement à la question.",
      ],
    };
  }
  if (["4e", "3e"].includes(classe)) {
    return {
      title: `Initiation à la dissertation et argumentation (${classe} — BFEM)`,
      steps: [
        "1. Lire et analyser la consigne (mots-clés).",
        "2. Dégager la question principale à traiter.",
        "3. Organiser 2 paragraphes argumentés (exemples précis).",
        "4. Rédiger une courte introduction et une conclusion bilan.",
      ],
    };
  }
  if (classe === "Seconde") {
    return {
      title: "Méthodologie structurée de la Dissertation (Seconde)",
      steps: [
        "1. Comprendre le sujet, définir les mots-clés et délimiter le problème.",
        "2. Formuler une problématique claire.",
        "3. Construire un plan en 2 ou 3 axes équilibrés.",
        "4. Rédiger introduction (amorce, sujet, problématique, annonce du plan), développement et conclusion.",
      ],
    };
  }
  return {
    title: `Dissertation littéraire approfondie (${classe})`,
    steps: [
      "1. Analyse rigoureuse du sujet et définition des termes.",
      "2. Identification du problème littéraire et formulation de la problématique.",
      "3. Élaboration du plan dialectique ou thématique et recherche d'exemples littéraires précis (auteurs sénégalais, africains, français).",
      "4. Rédaction complète avec transitions logiques entre les parties et conclusion ouverte.",
    ],
  };
}

function getLevelCommentaireGuide(classe: string): {
  title: string;
  steps: string[];
} {
  if (["CI", "CP", "CE1", "CE2", "CM1", "CM2"].includes(classe)) {
    return {
      title: `Compréhension de texte (${classe})`,
      steps: [
        "1. Lire le texte calmement et repérer les mots difficiles.",
        "2. Identifier qui parle, où et quand se passe l'histoire.",
        "3. Répondre aux questions en réutilisant les mots du texte.",
      ],
    };
  }
  if (["6e", "5e"].includes(classe)) {
    return {
      title: `Lecture et explication de passages (${classe})`,
      steps: [
        "1. Présenter le texte (auteur, titre, thème).",
        "2. Repérer les personnages et les idées importantes.",
        "3. Expliquer un passage choisi en justifiant sa réponse.",
      ],
    };
  }
  if (["4e", "3e"].includes(classe)) {
    return {
      title: `Commentaire guidé et analyse littéraire (${classe})`,
      steps: [
        "1. Identifier le genre, le thème et les registres littéraires.",
        "2. Repérer les figures de style et la structure du texte.",
        "3. Expliquer l'effet produit sur le lecteur.",
      ],
    };
  }
  return {
    title: `Commentaire composé (${classe} — Distinction claire avec linéaire et explication de texte)`,
    steps: [
      "1. Lecture analytique : mouvements du texte, genre, tonalités et registres.",
      "2. Repérage des procédés (vocabulaire, syntaxe, figures de style, rythme/sonorités).",
      "3. Construction de 2 ou 3 axes d'interprétation (ne pas paraphraser, interpréter chaque procédé).",
      "4. Rédaction complète (introduction avec projet de lecture, axes organisés en paragraphes, conclusion).",
    ],
  };
}

export const FrenchStudio: React.FC<{
  user: UserProfile;
  onGoToDictation: () => void;
}> = ({ user, onGoToDictation }) => {
  const [tab, setTab] = useState<FrenchTab>("grammaire");
  const [topicInput, setTopicInput] = useState("");
  const [coachMode, setCoachMode] = useState<"apprendre" | "entrainer" | "corriger">("apprendre");
  const [studentDraft, setStudentDraft] = useState("");
  const [aiResponse, setAiResponse] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Versification state
  const [poemText, setPoemText] = useState(
    "Je vous salue, ma mère, femme d'Afrique aux mains douces,\nQuand la nuit tombe doucement sur les sables du fleuve."
  );
  const [versResult, setVersResult] = useState<VersificationResult | null>(null);

  async function runCoach(moduleType: string, rubricName: string, customTopic?: string) {
    setLoading(true);
    setError("");
    setAiResponse("");
    try {
      const res = await apiFetch<{ content: string }>("/api/french/coach", {
        method: "POST",
        body: JSON.stringify({
          moduleType,
          mode: coachMode,
          topic: customTopic || topicInput,
          studentDraft,
          rubricName,
        }),
      });
      setAiResponse(res.content);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Service indisponible.");
    } finally {
      setLoading(false);
    }
  }

  async function analyzePoem(withAi: boolean) {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<VersificationResult>("/api/french/versification", {
        method: "POST",
        body: JSON.stringify({ poemText, withAiInterpretation: withAi }),
      });
      setVersResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible d'analyser ce poème.");
    } finally {
      setLoading(false);
    }
  }

  const activeRubric = FRENCH_RUBRICS.find((r) => r.id === tab);
  const dissGuide = getLevelDissertationGuide(user.classe);
  const commGuide = getLevelCommentaireGuide(user.classe);

  return (
    <div className="space-y-6">
      {/* Editorial header */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 flex flex-col justify-center space-y-2">
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-sky-600" />
            <span>Cours complet de Français · Adapté au niveau {user.classe}</span>
          </div>
          <h2 className="font-display text-2xl font-bold">
            Grammaire, Littérature, Méthodologie et Poésie
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Un environnement complet pour maîtriser la langue française, réussir la dissertation et le commentaire selon votre classe, analyser la versification et pratiquer la rédaction.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToDictation}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors"
            >
              Ouvrir l'atelier Dictée vocale
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 min-h-[160px] relative">
          <img
            src="/src/assets/images/french_literature_banner_1796203051689.jpg"
            alt="Livres de littérature française et africaine"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Sub-navigation across A-I + Dissertation + Commentaire */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        {FRENCH_RUBRICS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => {
              setTab(r.id);
              setAiResponse("");
            }}
            className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              tab === r.id
                ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {r.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setTab("poesie");
            setAiResponse("");
          }}
          className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            tab === "poesie"
              ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          H. Poésie & versification
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("redaction");
            setAiResponse("");
          }}
          className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            tab === "redaction"
              ? "bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          I. Atelier de rédaction
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("dissertation");
            setAiResponse("");
          }}
          className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === "dissertation"
              ? "bg-sky-600 text-white shadow-sm"
              : "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300"
          }`}
        >
          Dissertation ({user.classe})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("commentaire");
            setAiResponse("");
          }}
          className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === "commentaire"
              ? "bg-sky-600 text-white shadow-sm"
              : "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300"
          }`}
        >
          Commentaire de texte ({user.classe})
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* A–G Standard Rubrics */}
      {activeRubric && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-lg font-bold">{activeRubric.label}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">{activeRubric.summary}</p>
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500">
                Cliquez sur un thème pour obtenir un cours adapté à la classe de {user.classe} :
              </div>
              {activeRubric.topics.map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => {
                    setTopicInput(tp);
                    setCoachMode("apprendre");
                    runCoach("rubrique", activeRubric.label, tp);
                  }}
                  className="w-full text-left px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm transition-colors"
                >
                  {tp}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h4 className="font-display text-base font-semibold">
              Demander un cours ou un exercice sur mesure
            </h4>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="Ex. Accord du participe passé avec avoir..."
                className="flex-1 min-w-[220px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => runCoach("rubrique", activeRubric.label)}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
              >
                {loading ? "Préparation..." : "Étudier"}
              </button>
            </div>

            {aiResponse ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm leading-relaxed whitespace-pre-wrap max-h-[480px] overflow-y-auto">
                {aiResponse}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-8 text-center">
                Sélectionnez un thème à gauche ou saisissez un point précis ci-dessus.
              </p>
            )}
          </div>
        </div>
      )}

      {/* H. Poésie & Versification */}
      {tab === "poesie" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Feather className="w-5 h-5 text-sky-600" />
              <h3 className="font-display text-lg font-bold">Laboratoire de versification</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Collez des vers pour voir le découpage syllabique mot par mot, le traitement du « e » muet, la mesure (alexandrin, décasyllabe, octosyllabe) et le schéma des rimes.
            </p>
            <textarea
              rows={6}
              value={poemText}
              onChange={(e) => setPoemText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => analyzePoem(false)}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
              >
                Découper les syllabes
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => analyzePoem(true)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                Analyse complète (diérèse, sonorités, sens)
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            {versResult ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <span className="text-sm font-semibold">
                    Résultat du découpage ({versResult.technical.lineCount} vers)
                  </span>
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {versResult.technical.rhymeDisposition}
                  </span>
                </div>

                <div className="space-y-3">
                  {versResult.technical.lines.map((line) => (
                    <div
                      key={line.lineNumber}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono-tabular font-semibold text-sky-600">
                          Vers {line.lineNumber} · {line.meterName}
                        </span>
                        <span className="text-slate-500">Terminaison : -{line.rhymeEnding}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-sm">
                        {line.wordSyllables.map((ws, idx) => (
                          <span
                            key={idx}
                            title={ws.note || ""}
                            className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                          >
                            {ws.syllables.join("·")}{" "}
                            <span className="text-[11px] font-mono-tabular text-sky-600">
                              ({ws.count})
                            </span>
                          </span>
                        ))}
                      </div>
                      {line.wordSyllables.some((w) => w.note) && (
                        <div className="text-[11px] text-slate-500 space-y-0.5">
                          {line.wordSyllables
                            .filter((w) => w.note)
                            .map((w, i) => (
                              <div key={i}>
                                {w.word} : {w.note}
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {versResult.literaryComment && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm leading-relaxed whitespace-pre-wrap">
                    {versResult.literaryComment}
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm text-slate-500 py-10 text-center">
                Cliquez sur « Découper les syllabes » pour observer le décompte exact et le comportement du e muet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* I. Atelier de rédaction */}
      {tab === "redaction" && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <PenTool className="w-5 h-5 text-sky-600" />
            <h3 className="font-display text-lg font-bold">
              Atelier de rédaction libre et guidée
            </h3>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Rédigez un paragraphe, un récit, une description, une lettre ou un texte argumentatif. Le professeur corrige vos erreurs et enrichit votre expression sans effacer votre style personnel.
          </p>
          <input
            type="text"
            value={topicInput}
            onChange={(e) => setTopicInput(e.target.value)}
            placeholder="Consigne ou type d'écrit (ex. Lettre à un ami, Récit d'enfance, Paragraphe argumentatif...)"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
          />
          <textarea
            rows={7}
            value={studentDraft}
            onChange={(e) => setStudentDraft(e.target.value)}
            placeholder="Rédigez votre texte ici..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setCoachMode("corriger");
              runCoach("redaction", "Atelier de rédaction");
            }}
            className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
          >
            {loading ? "Analyse..." : "Corriger et améliorer mon texte"}
          </button>
          {aiResponse && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm leading-relaxed whitespace-pre-wrap">
              {aiResponse}
            </div>
          )}
        </div>
      )}

      {/* Permanent Modules: Dissertation & Commentaire (3 modes, level-adapted) */}
      {(tab === "dissertation" || tab === "commentaire") && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-lg font-bold">
              {tab === "dissertation" ? dissGuide.title : commGuide.title}
            </h3>
            <div className="space-y-2">
              {(tab === "dissertation" ? dissGuide.steps : commGuide.steps).map((st) => (
                <div
                  key={st}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs leading-relaxed"
                >
                  {st}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            {/* 3 Modes selector */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: "apprendre", label: "1. Apprendre la méthode" },
                  { id: "entrainer", label: "2. S'entraîner" },
                  { id: "corriger", label: "3. Corriger mon travail" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCoachMode(m.id)}
                  className={`flex-1 py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                    coachMode === m.id
                      ? "bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 shadow-sm"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                {tab === "dissertation"
                  ? "Sujet de dissertation (ou laissez vide pour obtenir un sujet adapté)"
                  : "Texte à commenter ou titre de l'œuvre"}
              </label>
              <textarea
                rows={3}
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder={
                  tab === "dissertation"
                    ? "Ex. La littérature doit-elle d'abord divertir ou engager le lecteur ?"
                    : "Collez ici l'extrait littéraire à étudier..."
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
              />
            </div>

            {coachMode !== "apprendre" && (
              <div>
                <label className="block text-xs font-medium mb-1">
                  {coachMode === "entrainer"
                    ? "Votre ébauche (problématique, plan ou paragraphe)"
                    : "Votre copie complète à corriger (avec barème explicite)"}
                </label>
                <textarea
                  rows={6}
                  value={studentDraft}
                  onChange={(e) => setStudentDraft(e.target.value)}
                  placeholder="Rédigez votre travail ici..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() =>
                runCoach(
                  tab,
                  tab === "dissertation" ? "Dissertation" : "Commentaire de texte"
                )
              }
              className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium"
            >
              {loading
                ? "Traitement..."
                : coachMode === "apprendre"
                ? "Expliquer la méthode pas à pas"
                : coachMode === "entrainer"
                ? "Recevoir un sujet et des indices"
                : "Corriger ma copie avec barème"}
            </button>

            {aiResponse && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm leading-relaxed whitespace-pre-wrap max-h-[440px] overflow-y-auto">
                {aiResponse}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
