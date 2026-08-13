SET search_path TO "signal";

ALTER TABLE "station_config"
  ADD COLUMN "news_automation_enabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN "editorial_profile" text NOT NULL DEFAULT 'Serve globally curious listeners who want calm orientation without breaking-news theater. Prioritize consequential world affairs, science, technology, climate, economics and culture. Prefer verified developments with clear public relevance. Exclude celebrity gossip, outrage bait, rumors, graphic detail, promotional copy and trivial novelty. Keep geographic and institutional framing proportional.';

CREATE TABLE "news_feeds" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "publisher" text NOT NULL,
  "url" text NOT NULL UNIQUE,
  "quality" numeric(3,2) NOT NULL DEFAULT 0.70,
  "active" boolean NOT NULL DEFAULT true,
  "last_attempt_at" timestamptz(6),
  "last_success_at" timestamptz(6),
  "last_error" text,
  "last_imported_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "news_feeds_active_publisher_idx" ON "news_feeds"("active", "publisher");

ALTER TABLE "source_documents"
  ADD COLUMN "news_feed_id" uuid;

CREATE INDEX "source_documents_news_feed_id_idx" ON "source_documents"("news_feed_id");

ALTER TABLE "source_documents"
  ADD CONSTRAINT "source_documents_news_feed_id_fkey"
  FOREIGN KEY ("news_feed_id") REFERENCES "news_feeds"("id") ON DELETE SET NULL ON UPDATE CASCADE;
