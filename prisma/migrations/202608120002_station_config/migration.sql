SET search_path TO "signal";

CREATE TABLE "station_config" (
  "id" text PRIMARY KEY,
  "news_mode" "NewsMode" NOT NULL DEFAULT 'BALANCED',
  "updated_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO "station_config" ("id", "news_mode") VALUES ('global', 'BALANCED');
