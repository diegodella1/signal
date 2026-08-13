CREATE SCHEMA IF NOT EXISTS "signal";
SET search_path TO "signal";

CREATE TYPE "NewsMode" AS ENUM ('LESS', 'BALANCED', 'MORE');
CREATE TYPE "EditorialKind" AS ENUM ('NEWS', 'CULTURE');
CREATE TYPE "EditorialStatus" AS ENUM ('DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED', 'REJECTED', 'EXPIRED', 'TTS_FAILED');
CREATE TYPE "Sensitivity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "VisualProvider" AS ENUM ('MET', 'AIC', 'NASA');
CREATE TYPE "VisualRightsStatus" AS ENUM ('PUBLIC_DOMAIN', 'US_GOV_WORK', 'LICENSED', 'UNKNOWN');
CREATE TYPE "JobStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED');

CREATE TABLE "tracks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "provider" text NOT NULL DEFAULT 'JAMENDO',
  "provider_id" text NOT NULL UNIQUE, "title" text NOT NULL, "artist_id" text NOT NULL,
  "artist_name" text NOT NULL, "album_id" text, "album_name" text, "duration_sec" integer NOT NULL,
  "stream_url" text NOT NULL, "artwork_url" text, "source_url" text NOT NULL,
  "license_url" text NOT NULL, "license_code" text, "credit_line" text NOT NULL,
  "tags" text[] NOT NULL DEFAULT '{}', "curator_rating" numeric(3,2) NOT NULL DEFAULT .5,
  "bpm" numeric, "energy" numeric, "brightness" numeric, "danceability" numeric,
  "popularity" numeric, "visual_match_coverage" numeric, "active" boolean NOT NULL DEFAULT false,
  "rights_checked_at" timestamptz, "metadata" jsonb NOT NULL DEFAULT '{}',
  "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "visual_assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "provider" "VisualProvider" NOT NULL,
  "provider_id" text NOT NULL, "source_url" text NOT NULL, "image_url" text NOT NULL,
  "thumbnail_url" text, "title" text NOT NULL, "creator" text, "date_label" text,
  "medium" text, "department" text, "description" text, "rights_status" "VisualRightsStatus" NOT NULL,
  "license_url" text, "credit_line" text NOT NULL, "rights_notes" text, "width" integer, "height" integer,
  "dominant_colors" text[] NOT NULL DEFAULT '{}', "brightness" numeric, "visual_energy" numeric,
  "density" numeric, "tags" text[] NOT NULL DEFAULT '{}', "mood_tags" text[] NOT NULL DEFAULT '{}',
  "safe_for_display" boolean NOT NULL DEFAULT false, "reviewed_at" timestamptz,
  "metadata" jsonb NOT NULL DEFAULT '{}', "created_at" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("provider", "provider_id")
);

CREATE TABLE "source_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "canonical_url" text NOT NULL UNIQUE,
  "publisher" text NOT NULL, "title" text NOT NULL, "published_at" timestamptz,
  "retrieved_at" timestamptz NOT NULL, "source_type" text NOT NULL, "excerpt" text,
  "content_hash" text NOT NULL, "metadata" jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE "news_clusters" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "fingerprint" text NOT NULL UNIQUE,
  "title" text NOT NULL, "entities" text[] NOT NULL DEFAULT '{}', "event_date" timestamptz,
  "score" numeric NOT NULL DEFAULT 0, "confidence" numeric NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'CANDIDATE', "fact_packet" jsonb NOT NULL DEFAULT '{}',
  "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "editorial_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "kind" "EditorialKind" NOT NULL, "franchise" text,
  "cluster_id" uuid REFERENCES "news_clusters"("id"), "slug" text UNIQUE,
  "status" "EditorialStatus" NOT NULL, "title" text NOT NULL, "dek" text, "hook" text,
  "radio_script" text NOT NULL, "web_body_md" text, "social_script" text, "social_caption" text,
  "shot_list" jsonb NOT NULL DEFAULT '[]', "fallback_visual_query" text[] NOT NULL DEFAULT '{}',
  "topics" text[] NOT NULL DEFAULT '{}', "entities" text[] NOT NULL DEFAULT '{}', "places" text[] NOT NULL DEFAULT '{}',
  "score" numeric NOT NULL, "score_components" jsonb NOT NULL DEFAULT '{}', "confidence" numeric NOT NULL,
  "sensitivity" "Sensitivity" NOT NULL, "evergreen" boolean NOT NULL DEFAULT false,
  "valid_from" timestamptz NOT NULL, "expires_at" timestamptz,
  "primary_visual_id" uuid REFERENCES "visual_assets"("id"), "source_claims" jsonb NOT NULL,
  "version" integer NOT NULL DEFAULT 1, "reviewed_by" text, "reviewed_at" timestamptz,
  "published_at" timestamptz, "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "editorial_sources" (
  "editorial_item_id" uuid REFERENCES "editorial_items"("id") ON DELETE CASCADE,
  "source_document_id" uuid REFERENCES "source_documents"("id"),
  PRIMARY KEY ("editorial_item_id", "source_document_id")
);

CREATE TABLE "audio_assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "editorial_item_id" uuid NOT NULL REFERENCES "editorial_items"("id") ON DELETE CASCADE,
  "storage_path" text NOT NULL UNIQUE, "mime_type" text NOT NULL, "duration_ms" integer NOT NULL,
  "checksum" text NOT NULL UNIQUE, "model" text NOT NULL, "voice" text NOT NULL,
  "instructions_version" text NOT NULL, "script_version" integer NOT NULL, "loudness_lufs" numeric,
  "cost_microusd" bigint, "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "news_mode" "NewsMode" NOT NULL DEFAULT 'BALANCED',
  "started_at" timestamptz NOT NULL DEFAULT now(), "last_seen_at" timestamptz NOT NULL DEFAULT now(),
  "last_news_at" timestamptz, "last_culture_at" timestamptz, "last_editorial_kind" "EditorialKind",
  "speech_seconds_rolling" integer NOT NULL DEFAULT 0, "queue_revision" bigint NOT NULL DEFAULT 0,
  "state" jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE "session_history" (
  "session_id" uuid REFERENCES "sessions"("id") ON DELETE CASCADE, "event_id" uuid NOT NULL,
  "event_type" text NOT NULL, "object_id" uuid, "provider_object_id" text,
  "topic_keys" text[] NOT NULL DEFAULT '{}', "occurred_at" timestamptz NOT NULL DEFAULT now(),
  "duration_sec" integer, "metadata" jsonb NOT NULL DEFAULT '{}', PRIMARY KEY ("session_id", "event_id")
);

CREATE TABLE "boundary_decisions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "session_id" uuid NOT NULL REFERENCES "sessions"("id") ON DELETE CASCADE,
  "boundary_event_id" uuid NOT NULL, "response" jsonb NOT NULL, "created_at" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("session_id", "boundary_event_id")
);

CREATE TABLE "station_schedule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "track_id" uuid NOT NULL REFERENCES "tracks"("id"),
  "starts_at" timestamptz NOT NULL UNIQUE, "ends_at" timestamptz NOT NULL, "revision" bigint NOT NULL,
  "locked" boolean NOT NULL DEFAULT false, "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "news_cluster_documents" (
  "cluster_id" uuid REFERENCES "news_clusters"("id") ON DELETE CASCADE,
  "document_id" uuid REFERENCES "source_documents"("id") ON DELETE CASCADE,
  "similarity" numeric NOT NULL DEFAULT 0, PRIMARY KEY ("cluster_id", "document_id")
);

CREATE TABLE "editorial_generation_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "editorial_item_id" uuid REFERENCES "editorial_items"("id") ON DELETE SET NULL,
  "stage" text NOT NULL, "model" text NOT NULL, "prompt_version" text NOT NULL, "input_hash" text NOT NULL,
  "output" jsonb, "validation_issues" jsonb NOT NULL DEFAULT '[]', "status" text NOT NULL,
  "error" text, "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "job_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "job_name" text NOT NULL,
  "idempotency_key" text NOT NULL UNIQUE, "status" "JobStatus" NOT NULL,
  "started_at" timestamptz NOT NULL, "finished_at" timestamptz, "stats" jsonb NOT NULL DEFAULT '{}', "error" text
);

CREATE TABLE "analytics_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "session_id" uuid, "name" text NOT NULL,
  "object_id" text, "metadata" jsonb NOT NULL DEFAULT '{}', "occurred_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "feature_flags" (
  "key" text PRIMARY KEY, "enabled" boolean NOT NULL DEFAULT false, "metadata" jsonb NOT NULL DEFAULT '{}',
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "admin_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "token_hash" text NOT NULL UNIQUE, "csrf_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL, "created_at" timestamptz NOT NULL DEFAULT now(),
  "last_seen_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "admin_audit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "admin_label" text NOT NULL DEFAULT 'owner',
  "action" text NOT NULL, "entity_type" text NOT NULL, "entity_id" text, "summary" jsonb NOT NULL DEFAULT '{}',
  "request_id" text NOT NULL, "occurred_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX "editorial_status_kind_time_idx" ON "editorial_items"("status", "kind", "valid_from", "expires_at");
CREATE INDEX "history_session_time_idx" ON "session_history"("session_id", "occurred_at" DESC);
CREATE INDEX "schedule_time_idx" ON "station_schedule"("starts_at", "ends_at");
CREATE INDEX "tracks_active_artist_idx" ON "tracks"("active", "artist_id");
CREATE INDEX "visual_safe_provider_idx" ON "visual_assets"("safe_for_display", "provider");
CREATE INDEX "analytics_name_time_idx" ON "analytics_events"("name", "occurred_at");
CREATE INDEX "audit_time_idx" ON "admin_audit"("occurred_at" DESC);

INSERT INTO "feature_flags" ("key", "enabled") VALUES
  ('news', true), ('culture', true), ('tts', true), ('met', true), ('aic', true), ('nasa', true), ('analytics', false)
ON CONFLICT DO NOTHING;
