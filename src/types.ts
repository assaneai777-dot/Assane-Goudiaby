export type SpaceId =
  | "accueil"
  | "professeur"
  | "lecons"
  | "exercices"
  | "francais"
  | "dictee"
  | "lecture"
  | "revisions"
  | "cahier"
  | "audio"
  | "bibliotheque"
  | "creations"
  | "studio"
  | "progression"
  | "parametres";

export interface UserProfile {
  id: number;
  nom: string;
  prenom: string;
  username: string;
  telephone: string;
  classe: string;
  serie: string;
  theme_pref: "light" | "dark";
  lang_pref: "fr" | "wolof";
}

export interface CurriculumExercise {
  question: string;
  indice: string;
  corrige: string;
}

export interface CurriculumItem {
  id: number;
  classe: string;
  serie: string;
  matiere: string;
  chapitre: string;
  lecon: string;
  objectifs: string;
  contenu_officiel: string;
  exercices: CurriculumExercise[];
  source_officielle: string;
  type_source: "officiel" | "complementaire";
  date_verification: string;
  user_status: "non_commence" | "en_cours" | "termine";
}

export interface ConversationSummary {
  id: number;
  title: string;
  matiere: string;
  created_at: string;
  updated_at: string;
}

export interface WebSourceLink {
  title: string;
  uri: string;
}

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  wolof_text?: string;
  attachment_name?: string;
  attachment_type?: string;
  generated_image_url?: string;
  generatingImage?: boolean;
  generated_video_url?: string;
  generated_video_clips?: string[];
  generated_audio_url?: string;
  generatingVideo?: boolean;
  generatingVoice?: boolean;
  media_creation_id?: number;
  video_status?: "rendering" | "done" | "error";
  web_sources?: WebSourceLink[];
  created_at: string;
}

export interface WhatsAppBotConfig {
  sessionToken: string;
  qrPayload: string;
  connected: boolean;
  manualActivation: boolean;
  voiceNotesEnabled: boolean;
  devModeEnabled: boolean;
}

declare global {
  interface Window {
    puter?: {
      ai?: {
        txt2img: (
          prompt: string,
          options?: Record<string, unknown> | boolean
        ) => Promise<HTMLImageElement>;
        txt2vid?: (
          prompt: string,
          options?: Record<string, unknown> | boolean
        ) => Promise<HTMLVideoElement>;
        txt2speech?: (
          text: string,
          options?: Record<string, unknown>
        ) => Promise<HTMLAudioElement>;
      };
    };
  }
}

export interface ExerciseQuestion {
  id: string;
  prompt: string;
  hint?: string;
}

export interface ExerciseCorrectionItem {
  id: string;
  isCorrect: boolean;
  commentaire: string;
  reponseAttendue: string;
}

export interface ExerciseWork {
  id: number;
  title: string;
  matiere: string;
  classe: string;
  mode: "essayer" | "comprendre";
  prompt_text: string;
  questions: ExerciseQuestion[];
  answers: Record<string, string>;
  explanation_text: string;
  correction: {
    score?: number | null;
    maxScore?: number;
    bareme?: string;
    feedbackGeneral?: string;
    items?: ExerciseCorrectionItem[];
    pointsForts?: string;
    aRevoir?: string;
  };
  score: number | null;
  max_score: number;
  status: string;
  updated_at: string;
}

export interface DictationDiffItem {
  type: "correct" | "erreur" | "oubli" | "ajout";
  expected?: string;
  actual?: string;
  category?: string;
  explanation?: string;
}

export interface DictationSummary {
  id: number;
  classe: string;
  difficulty: string;
  dictation_type: string;
  language: string;
  title: string;
  word_count: number;
  correct_words: number;
  score: number | null;
  max_score: number;
  status: string;
  created_at: string;
}

export interface NotebookEntry {
  id: number;
  matiere: string;
  chapitre: string;
  title: string;
  content: string;
  examples_text: string;
  exercises_text: string;
  is_fiche: number;
  created_at: string;
  updated_at: string;
}

export interface GeneratedDoc {
  id: number;
  title: string;
  format: "pdf" | "docx" | "xlsx" | "pptx" | "zip";
  content_summary: string;
  payload_json: string;
  created_at: string;
}

export interface UploadedDoc {
  id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  page_count: number;
  extracted_text: string;
  created_at: string;
}

export interface LearningGoal {
  id: number;
  matiere: string;
  objectif: string;
  completed: number;
  created_at: string;
}

export interface ServiceStatus {
  pedagogy: {
    configured: boolean;
    available: boolean;
    channelsTotal: number;
    channelsReady: number;
    tier: string;
    callsToday: number;
    rateLimitsToday: number;
  };
  voice: {
    configured: boolean;
    available: boolean;
    channelsTotal: number;
    channelsReady: number;
    tier: string;
    callsToday: number;
    rateLimitsToday: number;
  };
  wolofVoiceReliable: boolean;
  wolofTextSupported: boolean;
  media?: {
    puterEnabled: boolean;
    json2videoConfigured: boolean;
    imageUnlimitedReady: boolean;
  };
}

export interface MediaCreation {
  id: number;
  kind: "image" | "video";
  provider: string;
  prompt: string;
  translated_prompt: string;
  source_image_used: number;
  project_id: string;
  status: "pending" | "rendering" | "done" | "error";
  result_url: string;
  result_clips?: string[];
  audio_url?: string;
  error_message: string;
  created_at: string;
}
