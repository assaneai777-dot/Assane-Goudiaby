CREATE TABLE "api_usage_logs" (
	"id" serial PRIMARY KEY,
	"service_type" text NOT NULL,
	"slot_index" integer NOT NULL,
	"status" text NOT NULL,
	"latency_ms" integer DEFAULT 0,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_usage_logs_service_type_check" CHECK ("service_type" IN ('pedagogy', 'vision', 'voice_tts', 'voice_stt')),
	CONSTRAINT "api_usage_logs_status_check" CHECK ("status" IN ('ok', 'rate_limited', 'error', 'unavailable'))
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"matiere" text DEFAULT 'Général',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curriculum_items" (
	"id" serial PRIMARY KEY,
	"classe" text NOT NULL,
	"serie" text DEFAULT 'Toutes' NOT NULL,
	"matiere" text NOT NULL,
	"chapitre" text NOT NULL,
	"lecon" text NOT NULL,
	"objectifs" text NOT NULL,
	"contenu_officiel" text NOT NULL,
	"exercices_json" text NOT NULL,
	"source_officielle" text NOT NULL,
	"type_source" text NOT NULL,
	"date_verification" text NOT NULL,
	CONSTRAINT "curriculum_items_classe_serie_matiere_chapitre_lecon_unique" UNIQUE("classe","serie","matiere","chapitre","lecon"),
	CONSTRAINT "curriculum_items_type_source_check" CHECK ("type_source" IN ('officiel', 'complementaire'))
);
--> statement-breakpoint
CREATE TABLE "dictations" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"classe" text NOT NULL,
	"difficulty" text NOT NULL,
	"dictation_type" text NOT NULL,
	"language" text DEFAULT 'fr' NOT NULL,
	"title" text NOT NULL,
	"original_text" text NOT NULL,
	"student_text" text DEFAULT '',
	"word_count" integer DEFAULT 0,
	"correct_words" integer DEFAULT 0,
	"errors_json" text DEFAULT '[]',
	"score" double precision,
	"max_score" double precision DEFAULT 20,
	"bareme_text" text DEFAULT '',
	"strengths" text DEFAULT '',
	"weaknesses" text DEFAULT '',
	"status" text DEFAULT 'en_cours' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "exercises_work" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"matiere" text NOT NULL,
	"classe" text NOT NULL,
	"mode" text NOT NULL,
	"prompt_text" text NOT NULL,
	"questions_json" text DEFAULT '[]' NOT NULL,
	"answers_json" text DEFAULT '{}' NOT NULL,
	"explanation_text" text DEFAULT '',
	"correction_json" text DEFAULT '{}',
	"score" double precision,
	"max_score" double precision DEFAULT 20,
	"status" text DEFAULT 'brouillon' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exercises_work_mode_check" CHECK ("mode" IN ('essayer', 'comprendre'))
);
--> statement-breakpoint
CREATE TABLE "generated_documents" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"format" text NOT NULL,
	"content_summary" text NOT NULL,
	"payload_json" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "generated_documents_format_check" CHECK ("format" IN ('pdf', 'docx', 'xlsx', 'pptx', 'zip'))
);
--> statement-breakpoint
CREATE TABLE "learning_goals" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"matiere" text NOT NULL,
	"objectif" text NOT NULL,
	"completed" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lesson_progress" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"curriculum_id" integer NOT NULL,
	"status" text DEFAULT 'en_cours' NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "lesson_progress_user_id_curriculum_id_unique" UNIQUE("user_id","curriculum_id")
);
--> statement-breakpoint
CREATE TABLE "media_creations" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"prompt" text NOT NULL,
	"translated_prompt" text DEFAULT '',
	"source_image_used" integer DEFAULT 0 NOT NULL,
	"project_id" text DEFAULT '',
	"status" text DEFAULT 'done' NOT NULL,
	"result_url" text DEFAULT '',
	"audio_url" text DEFAULT '',
	"error_message" text DEFAULT '',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_creations_kind_check" CHECK ("kind" IN ('image', 'video'))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" serial PRIMARY KEY,
	"conversation_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"wolof_text" text DEFAULT '',
	"attachment_name" text DEFAULT '',
	"attachment_type" text DEFAULT '',
	"generated_image_url" text DEFAULT '',
	"generated_video_url" text DEFAULT '',
	"generated_audio_url" text DEFAULT '',
	"media_creation_id" integer DEFAULT 0,
	"web_sources_json" text DEFAULT '[]',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_role_check" CHECK ("role" IN ('user', 'assistant'))
);
--> statement-breakpoint
CREATE TABLE "notebook_entries" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"matiere" text NOT NULL,
	"chapitre" text NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"examples_text" text DEFAULT '',
	"exercises_text" text DEFAULT '',
	"is_fiche" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reading_sessions" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"stage" integer NOT NULL,
	"stage_label" text NOT NULL,
	"target_text" text NOT NULL,
	"recognized_text" text DEFAULT '',
	"analysis_json" text DEFAULT '{}',
	"completed" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_limits" (
	"user_id" integer NOT NULL,
	"day" text NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "request_limits_user_id_day_unique" UNIQUE("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "uploaded_documents" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"extracted_text" text DEFAULT '',
	"page_count" integer DEFAULT 1,
	"preview_data_url" text DEFAULT '',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"identity_id" uuid NOT NULL UNIQUE,
	"id" serial PRIMARY KEY,
	"nom" text NOT NULL,
	"prenom" text NOT NULL,
	"username" text NOT NULL,
	"telephone" text DEFAULT '' NOT NULL,
	"classe" text NOT NULL,
	"serie" text DEFAULT '',
	"theme_pref" text DEFAULT 'light',
	"lang_pref" text DEFAULT 'fr',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_bot_configs" (
	"user_id" integer PRIMARY KEY,
	"session_token" text NOT NULL,
	"connected" integer DEFAULT 0 NOT NULL,
	"manual_activation" integer DEFAULT 1 NOT NULL,
	"voice_notes_enabled" integer DEFAULT 1 NOT NULL,
	"dev_mode_enabled" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "dictations" ADD CONSTRAINT "dictations_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "exercises_work" ADD CONSTRAINT "exercises_work_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "generated_documents" ADD CONSTRAINT "generated_documents_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "learning_goals" ADD CONSTRAINT "learning_goals_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_curriculum_id_curriculum_items_id_fkey" FOREIGN KEY ("curriculum_id") REFERENCES "curriculum_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "media_creations" ADD CONSTRAINT "media_creations_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notebook_entries" ADD CONSTRAINT "notebook_entries_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reading_sessions" ADD CONSTRAINT "reading_sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "request_limits" ADD CONSTRAINT "request_limits_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "uploaded_documents" ADD CONSTRAINT "uploaded_documents_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "whatsapp_bot_configs" ADD CONSTRAINT "whatsapp_bot_configs_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;