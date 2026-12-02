import { sql } from "drizzle-orm";
import { check, doublePrecision, integer, pgTable, serial, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  identity_id: uuid().notNull().unique(),
  id: serial().primaryKey(),
  nom: text().notNull(),
  prenom: text().notNull(),
  username: text().notNull(),
  telephone: text().notNull().default(""),
  classe: text().notNull(),
  serie: text().default(""),
  theme_pref: text().default("light"),
  lang_pref: text().default("fr"),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

export const curriculum_items = pgTable("curriculum_items", {
  id: serial().primaryKey(),
  classe: text().notNull(),
  serie: text().notNull().default("Toutes"),
  matiere: text().notNull(),
  chapitre: text().notNull(),
  lecon: text().notNull(),
  objectifs: text().notNull(),
  contenu_officiel: text().notNull(),
  exercices_json: text().notNull(),
  source_officielle: text().notNull(),
  type_source: text().notNull(),
  date_verification: text().notNull(),
}, (table) => [
  check("curriculum_items_type_source_check", sql`${table.type_source} IN ('officiel', 'complementaire')`),
  unique().on(table.classe, table.serie, table.matiere, table.chapitre, table.lecon),
]);

export const lesson_progress = pgTable("lesson_progress", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  curriculum_id: integer().notNull().references(() => curriculum_items.id, { onDelete: "cascade" }),
  status: text().notNull().default("en_cours"),
  completed_at: timestamp({ withTimezone: true, mode: "string" }),
}, (table) => [
  unique().on(table.user_id, table.curriculum_id),
]);

export const conversations = pgTable("conversations", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text().notNull(),
  matiere: text().default("Général"),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

export const messages = pgTable("messages", {
  id: serial().primaryKey(),
  conversation_id: integer().notNull().references(() => conversations.id, { onDelete: "cascade" }),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text().notNull(),
  content: text().notNull(),
  wolof_text: text().default(""),
  attachment_name: text().default(""),
  attachment_type: text().default(""),
  generated_image_url: text().default(""),
  generated_video_url: text().default(""),
  generated_audio_url: text().default(""),
  media_creation_id: integer().default(0),
  web_sources_json: text().default("[]"),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
}, (table) => [
  check("messages_role_check", sql`${table.role} IN ('user', 'assistant')`),
]);

export const exercises_work = pgTable("exercises_work", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text().notNull(),
  matiere: text().notNull(),
  classe: text().notNull(),
  mode: text().notNull(),
  prompt_text: text().notNull(),
  questions_json: text().notNull().default("[]"),
  answers_json: text().notNull().default("{}"),
  explanation_text: text().default(""),
  correction_json: text().default("{}"),
  score: doublePrecision(),
  max_score: doublePrecision().default(20),
  status: text().notNull().default("brouillon"),
  updated_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
}, (table) => [
  check("exercises_work_mode_check", sql`${table.mode} IN ('essayer', 'comprendre')`),
]);

export const dictations = pgTable("dictations", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  classe: text().notNull(),
  difficulty: text().notNull(),
  dictation_type: text().notNull(),
  language: text().notNull().default("fr"),
  title: text().notNull(),
  original_text: text().notNull(),
  student_text: text().default(""),
  word_count: integer().default(0),
  correct_words: integer().default(0),
  errors_json: text().default("[]"),
  score: doublePrecision(),
  max_score: doublePrecision().default(20),
  bareme_text: text().default(""),
  strengths: text().default(""),
  weaknesses: text().default(""),
  status: text().notNull().default("en_cours"),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
  completed_at: timestamp({ withTimezone: true, mode: "string" }),
});

export const reading_sessions = pgTable("reading_sessions", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  stage: integer().notNull(),
  stage_label: text().notNull(),
  target_text: text().notNull(),
  recognized_text: text().default(""),
  analysis_json: text().default("{}"),
  completed: integer().notNull().default(0),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

export const notebook_entries = pgTable("notebook_entries", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  matiere: text().notNull(),
  chapitre: text().notNull(),
  title: text().notNull(),
  content: text().notNull(),
  examples_text: text().default(""),
  exercises_text: text().default(""),
  is_fiche: integer().notNull().default(0),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

export const uploaded_documents = pgTable("uploaded_documents", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  filename: text().notNull(),
  mime_type: text().notNull(),
  size_bytes: integer().notNull(),
  extracted_text: text().default(""),
  page_count: integer().default(1),
  preview_data_url: text().default(""),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

export const generated_documents = pgTable("generated_documents", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text().notNull(),
  format: text().notNull(),
  content_summary: text().notNull(),
  payload_json: text().notNull(),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
}, (table) => [
  check("generated_documents_format_check", sql`${table.format} IN ('pdf', 'docx', 'xlsx', 'pptx', 'zip')`),
]);

export const learning_goals = pgTable("learning_goals", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  matiere: text().notNull(),
  objectif: text().notNull(),
  completed: integer().notNull().default(0),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

export const api_usage_logs = pgTable("api_usage_logs", {
  id: serial().primaryKey(),
  service_type: text().notNull(),
  slot_index: integer().notNull(),
  status: text().notNull(),
  latency_ms: integer().default(0),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
}, (table) => [
  check("api_usage_logs_service_type_check", sql`${table.service_type} IN ('pedagogy', 'vision', 'voice_tts', 'voice_stt')`),
  check("api_usage_logs_status_check", sql`${table.status} IN ('ok', 'rate_limited', 'error', 'unavailable')`),
]);

export const media_creations = pgTable("media_creations", {
  id: serial().primaryKey(),
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text().notNull(),
  provider: text().notNull(),
  prompt: text().notNull(),
  translated_prompt: text().default(""),
  source_image_used: integer().notNull().default(0),
  project_id: text().default(""),
  status: text().notNull().default("done"),
  result_url: text().default(""),
  audio_url: text().default(""),
  error_message: text().default(""),
  created_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
}, (table) => [
  check("media_creations_kind_check", sql`${table.kind} IN ('image', 'video')`),
]);

export const whatsapp_bot_configs = pgTable("whatsapp_bot_configs", {
  user_id: integer().primaryKey().references(() => users.id, { onDelete: "cascade" }),
  session_token: text().notNull(),
  connected: integer().notNull().default(0),
  manual_activation: integer().notNull().default(1),
  voice_notes_enabled: integer().notNull().default(1),
  dev_mode_enabled: integer().notNull().default(1),
  updated_at: timestamp({ withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

export const request_limits = pgTable("request_limits", {
  user_id: integer().notNull().references(() => users.id, { onDelete: "cascade" }),
  day: text().notNull(),
  requests: integer().notNull().default(0),
}, (table) => [
  unique().on(table.user_id, table.day),
]);
