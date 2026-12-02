import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, "jang_ai.db");
export const db = new DatabaseSync(DB_PATH);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      telephone TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      secret_question TEXT NOT NULL,
      secret_answer_hash TEXT NOT NULL,
      classe TEXT NOT NULL,
      serie TEXT DEFAULT '',
      theme_pref TEXT DEFAULT 'light',
      lang_pref TEXT DEFAULT 'fr',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS curriculum_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      classe TEXT NOT NULL,
      serie TEXT NOT NULL DEFAULT 'Toutes',
      matiere TEXT NOT NULL,
      chapitre TEXT NOT NULL,
      lecon TEXT NOT NULL,
      objectifs TEXT NOT NULL,
      contenu_officiel TEXT NOT NULL,
      exercices_json TEXT NOT NULL,
      source_officielle TEXT NOT NULL,
      type_source TEXT NOT NULL CHECK (type_source IN ('officiel', 'complementaire')),
      date_verification TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      curriculum_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'en_cours',
      completed_at TEXT,
      UNIQUE(user_id, curriculum_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (curriculum_id) REFERENCES curriculum_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      matiere TEXT DEFAULT 'Général',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      wolof_text TEXT DEFAULT '',
      attachment_name TEXT DEFAULT '',
      attachment_type TEXT DEFAULT '',
      generated_image_url TEXT DEFAULT '',
      generated_video_url TEXT DEFAULT '',
      generated_audio_url TEXT DEFAULT '',
      media_creation_id INTEGER DEFAULT 0,
      web_sources_json TEXT DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS exercises_work (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      matiere TEXT NOT NULL,
      classe TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('essayer', 'comprendre')),
      prompt_text TEXT NOT NULL,
      questions_json TEXT NOT NULL DEFAULT '[]',
      answers_json TEXT NOT NULL DEFAULT '{}',
      explanation_text TEXT DEFAULT '',
      correction_json TEXT DEFAULT '{}',
      score REAL,
      max_score REAL DEFAULT 20,
      status TEXT NOT NULL DEFAULT 'brouillon',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dictations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      classe TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      dictation_type TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'fr',
      title TEXT NOT NULL,
      original_text TEXT NOT NULL,
      student_text TEXT DEFAULT '',
      word_count INTEGER DEFAULT 0,
      correct_words INTEGER DEFAULT 0,
      errors_json TEXT DEFAULT '[]',
      score REAL,
      max_score REAL DEFAULT 20,
      bareme_text TEXT DEFAULT '',
      strengths TEXT DEFAULT '',
      weaknesses TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'en_cours',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reading_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      stage INTEGER NOT NULL,
      stage_label TEXT NOT NULL,
      target_text TEXT NOT NULL,
      recognized_text TEXT DEFAULT '',
      analysis_json TEXT DEFAULT '{}',
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notebook_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      matiere TEXT NOT NULL,
      chapitre TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      examples_text TEXT DEFAULT '',
      exercises_text TEXT DEFAULT '',
      is_fiche INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS uploaded_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      extracted_text TEXT DEFAULT '',
      page_count INTEGER DEFAULT 1,
      preview_data_url TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS generated_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      format TEXT NOT NULL CHECK (format IN ('pdf', 'docx', 'xlsx', 'pptx', 'zip')),
      content_summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS learning_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      matiere TEXT NOT NULL,
      objectif TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS api_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_type TEXT NOT NULL CHECK (service_type IN ('pedagogy', 'vision', 'voice_tts', 'voice_stt')),
      slot_index INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ok', 'rate_limited', 'error', 'unavailable')),
      latency_ms INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS media_creations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
      provider TEXT NOT NULL,
      prompt TEXT NOT NULL,
      translated_prompt TEXT DEFAULT '',
      source_image_used INTEGER NOT NULL DEFAULT 0,
      project_id TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'done',
      result_url TEXT DEFAULT '',
      audio_url TEXT DEFAULT '',
      error_message TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS whatsapp_bot_configs (
      user_id INTEGER PRIMARY KEY,
      session_token TEXT NOT NULL,
      connected INTEGER NOT NULL DEFAULT 0,
      manual_activation INTEGER NOT NULL DEFAULT 1,
      voice_notes_enabled INTEGER NOT NULL DEFAULT 1,
      dev_mode_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const alterMigrations = [
    "ALTER TABLE messages ADD COLUMN generated_image_url TEXT DEFAULT ''",
    "ALTER TABLE messages ADD COLUMN generated_video_url TEXT DEFAULT ''",
    "ALTER TABLE messages ADD COLUMN generated_audio_url TEXT DEFAULT ''",
    "ALTER TABLE messages ADD COLUMN media_creation_id INTEGER DEFAULT 0",
    "ALTER TABLE messages ADD COLUMN web_sources_json TEXT DEFAULT '[]'",
    "ALTER TABLE media_creations ADD COLUMN audio_url TEXT DEFAULT ''",
  ];
  for (const sql of alterMigrations) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  }
}
