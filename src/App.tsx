import React, { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Clapperboard,
  ClipboardCheck,
  FilePlus2,
  GraduationCap,
  Headphones,
  Home,
  Library,
  LogOut,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  NotebookPen,
  PencilLine,
  RefreshCw,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { apiFetch, setAuthToken } from "./lib/api";
import type { SpaceId, UserProfile } from "./types";
import { AuthScreen } from "./components/AuthScreen";
import { ExercisesSpace, TutorSpace } from "./components/TutorAndExercises";
import { AudioSpace, LessonsSpace } from "./components/CurriculumAndAudio";
import { FrenchStudio } from "./components/FrenchStudio";
import { DictationSpace, ReadingSpace } from "./components/DictationAndReading";
import {
  CreationsSpace,
  LibrarySpace,
  NotebookSpace,
  ProgressSpace,
  RevisionsSpace,
  SettingsSpace,
} from "./components/WorkspaceTools";
import { StudioMediaSpace } from "./components/StudioMediaSpace";
import { BrandLogoJ } from "./components/BrandLogo";
import { SettingsModal } from "./components/SettingsModal";

const NAV_ITEMS: Array<{
  id: SpaceId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "accueil", label: "Accueil", icon: Home },
  { id: "professeur", label: "Mon professeur IA", icon: MessageCircle },
  { id: "lecons", label: "Mes leçons", icon: GraduationCap },
  { id: "exercices", label: "Exercices et devoirs", icon: ClipboardCheck },
  { id: "francais", label: "Français", icon: BookOpen },
  { id: "dictee", label: "Dictée", icon: PencilLine },
  { id: "lecture", label: "Lecture", icon: Mic },
  { id: "revisions", label: "Révisions", icon: RefreshCw },
  { id: "cahier", label: "Mon cahier", icon: NotebookPen },
  { id: "audio", label: "Audio", icon: Headphones },
  { id: "bibliotheque", label: "Bibliothèque", icon: Library },
  { id: "creations", label: "Créations", icon: FilePlus2 },
  { id: "studio", label: "Studio Vidéo & Image", icon: Clapperboard },
  { id: "progression", label: "Ma progression", icon: BarChart3 },
  { id: "parametres", label: "Paramètres", icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeSpace, setActiveSpace] = useState<SpaceId>("accueil");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [audioCarry, setAudioCarry] = useState<{ title?: string; text?: string }>({});

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  function handleAuthenticated(u: UserProfile) {
    setUser(u);
    setTheme(u.theme_pref === "dark" ? "dark" : "light");
    setActiveSpace("accueil");
  }

  async function toggleTheme() {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    setTheme(next);
    if (user) {
      try {
        const res = await apiFetch<{ user: UserProfile }>("/api/profile", {
          method: "PATCH",
          body: JSON.stringify({ theme_pref: next }),
        });
        setUser(res.user);
      } catch {
        // local toggle still works
      }
    }
  }

  async function handleLogout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSpace) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      {/* Top Bar — clean 3-zone structure */}
      <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 lg:px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Ouvrir le menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveSpace("accueil")}
            className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-sky-700 dark:text-sky-400 whitespace-nowrap shrink-0"
          >
            <BrandLogoJ size={32} />
            <span>Jäng AI</span>
          </button>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => setActiveSpace("professeur")}
            className="hover:text-sky-600 transition-colors whitespace-nowrap shrink-0"
          >
            Professeur IA
          </button>
          <button
            type="button"
            onClick={() => setActiveSpace("lecons")}
            className="hover:text-sky-600 transition-colors whitespace-nowrap shrink-0"
          >
            Programme
          </button>
          <button
            type="button"
            onClick={() => setActiveSpace("francais")}
            className="hover:text-sky-600 transition-colors whitespace-nowrap shrink-0"
          >
            Français
          </button>
          <button
            type="button"
            onClick={() => setActiveSpace("dictee")}
            className="hover:text-sky-600 transition-colors whitespace-nowrap shrink-0"
          >
            Dictée
          </button>
          <button
            type="button"
            onClick={() => setActiveSpace("exercices")}
            className="hover:text-sky-600 transition-colors whitespace-nowrap shrink-0"
          >
            Devoirs
          </button>
          <button
            type="button"
            onClick={() => setActiveSpace("studio")}
            className="hover:text-sky-600 transition-colors whitespace-nowrap shrink-0"
          >
            Studio Vidéo
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            title="Ouvrir les paramètres et le mode Bot WhatsApp"
          >
            <Settings className="w-4 h-4 text-sky-600" />
            <span className="hidden sm:inline">Paramètres</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Changer le thème clair ou sombre"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
          >
            {user.prenom} · {user.classe}
          </button>
        </div>
      </header>

      <div className="flex-1 flex max-w-[1440px] w-full mx-auto">
        {/* Left Navigation Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? "fixed inset-y-16 left-0 z-40 block w-64" : "hidden"
          } lg:block lg:w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1 overflow-y-auto`}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSpace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSpace(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? "bg-sky-600 text-white"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Déconnexion</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
          {activeSpace !== "accueil" && (
            <div className="mb-6">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Jäng AI · {user.classe}
                {user.serie ? ` (${user.serie})` : ""}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold mt-0.5">
                {activeNav.label}
              </h1>
            </div>
          )}

          {activeSpace === "accueil" && (
            <HomeDashboard
              user={user}
              onNavigate={(space) => setActiveSpace(space)}
            />
          )}
          {activeSpace === "professeur" && <TutorSpace user={user} />}
          {activeSpace === "lecons" && (
            <LessonsSpace
              user={user}
              onOpenInAudio={(title, text) => {
                setAudioCarry({ title, text });
                setActiveSpace("audio");
              }}
            />
          )}
          {activeSpace === "exercices" && <ExercisesSpace user={user} />}
          {activeSpace === "francais" && (
            <FrenchStudio
              user={user}
              onGoToDictation={() => setActiveSpace("dictee")}
            />
          )}
          {activeSpace === "dictee" && <DictationSpace user={user} />}
          {activeSpace === "lecture" && <ReadingSpace user={user} />}
          {activeSpace === "revisions" && <RevisionsSpace user={user} />}
          {activeSpace === "cahier" && <NotebookSpace user={user} />}
          {activeSpace === "audio" && (
            <AudioSpace
              user={user}
              initialTitle={audioCarry.title}
              initialText={audioCarry.text}
            />
          )}
          {activeSpace === "bibliotheque" && <LibrarySpace />}
          {activeSpace === "creations" && <CreationsSpace user={user} />}
          {activeSpace === "studio" && <StudioMediaSpace user={user} />}
          {activeSpace === "progression" && <ProgressSpace />}
          {activeSpace === "parametres" && (
            <SettingsSpace
              user={user}
              onUserUpdated={(updated) => {
                setUser(updated);
                setTheme(updated.theme_pref === "dark" ? "dark" : "light");
              }}
            />
          )}

          <footer className="mt-12 pt-5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-3">
            <span>Jäng AI — « Apprendre, comprendre et réussir. »</span>
            <span>Créé par Assane Moussa Goudiaby · Sénégal</span>
          </footer>
        </main>
      </div>

      <SettingsModal
        open={settingsModalOpen}
        user={user}
        onClose={() => setSettingsModalOpen(false)}
        onUserUpdated={(updated) => {
          setUser(updated);
          setTheme(updated.theme_pref === "dark" ? "dark" : "light");
        }}
      />
    </div>
  );
}

// ==========================================
// HOME DASHBOARD (ACCUEIL)
// ==========================================

const HomeDashboard: React.FC<{
  user: UserProfile;
  onNavigate: (space: SpaceId) => void;
}> = ({ user, onNavigate }) => {
  const [stats, setStats] = useState<{
    lessonsCompleted: number;
    exercisesCount: number;
    dictationsCount: number;
    notebookCount: number;
  } | null>(null);

  useEffect(() => {
    apiFetch<{
      lessonsCompleted: number;
      exercises: unknown[];
      dictations: unknown[];
      notebookCount: number;
    }>("/api/progress")
      .then((res) =>
        setStats({
          lessonsCompleted: res.lessonsCompleted,
          exercisesCount: res.exercises.length,
          dictationsCount: res.dictations.length,
          notebookCount: res.notebookCount,
        })
      )
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-8">
      {/* Hero section */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center space-y-4">
          <div className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Bonjour {user.prenom} · Classe de {user.classe}
            {user.serie ? ` (${user.serie})` : ""}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-balance">
            Apprendre, comprendre et réussir chaque jour.
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
            Posez vos questions à votre professeur particulier, envoyez une photo de devoir, écoutez vos leçons, entraînez-vous en dictée vocale ou préparez vos épreuves de français et mathématiques.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("professeur")}
              className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors"
            >
              Parler à mon professeur
            </button>
            <button
              type="button"
              onClick={() => onNavigate("exercices")}
              className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              Faire un exercice ou devoir
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 min-h-[220px] relative">
          <img
            src="/src/assets/images/hero_senegal_study_1796203051511.jpg"
            alt="Espace d'étude Jäng AI au Sénégal"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Real activity strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate("lecons")}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-500 transition-colors"
        >
          <div className="text-xs text-slate-500">Leçons terminées</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">
            {stats ? stats.lessonsCompleted : "0"}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("exercices")}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-500 transition-colors"
        >
          <div className="text-xs text-slate-500">Exercices enregistrés</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">
            {stats ? stats.exercisesCount : "0"}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("dictee")}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-500 transition-colors"
        >
          <div className="text-xs text-slate-500">Dictées terminées</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">
            {stats ? stats.dictationsCount : "0"}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("cahier")}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-500 transition-colors"
        >
          <div className="text-xs text-slate-500">Fiches dans mon cahier</div>
          <div className="text-2xl font-mono-tabular font-bold mt-1">
            {stats ? stats.notebookCount : "0"}
          </div>
        </button>
      </section>

      {/* Essential modules */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {[
          {
            id: "francais" as SpaceId,
            title: "Cours complet de Français",
            desc: "Grammaire, conjugaison, orthographe, littérature sénégalaise et française, poésie & versification, dissertation et commentaire.",
            cta: "Ouvrir l'espace Français",
          },
          {
            id: "dictee" as SpaceId,
            title: "Dictée vocale guidée",
            desc: "Le professeur dicte à votre rythme pendant que le texte reste caché, puis corrige chaque faute avec la règle exacte.",
            cta: "Commencer une dictée",
          },
          {
            id: "lecture" as SpaceId,
            title: "Lecture progressive",
            desc: "Progressez des lettres et syllabes jusqu'à la lecture fluide de textes complets avec retour vocal bienveillant.",
            cta: "Pratiquer la lecture",
          },
          {
            id: "lecons" as SpaceId,
            title: "Programme scolaire sénégalais",
            desc: "Chapitres organisés par classe, série et matière avec distinction claire des sources officielles et complémentaires.",
            cta: "Explorer les leçons",
          },
          {
            id: "creations" as SpaceId,
            title: "Fiches & documents réels",
            desc: "Créez et téléchargez de véritables fiches PDF, Word, Excel, PowerPoint ou archives ZIP pour étudier hors connexion.",
            cta: "Générer un document",
          },
          {
            id: "studio" as SpaceId,
            title: "Studio Vidéo & Image IA",
            desc: "Créez des capsules vidéo éducatives, générez des illustrations scolaires ou transformez une image envoyée.",
            cta: "Ouvrir le Studio",
          },
          {
            id: "progression" as SpaceId,
            title: "Suivi personnel",
            desc: "Suivez vos progrès réels, vos points forts, les notions à revoir et vos objectifs d'apprentissage.",
            cta: "Voir ma progression",
          },
        ].map((card) => (
          <div
            key={card.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold">{card.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {card.desc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(card.id)}
              className="text-sm font-medium text-sky-600 hover:text-sky-700 text-left"
            >
              {card.cta} →
            </button>
          </div>
        ))}
      </section>
    </div>
  );
};
