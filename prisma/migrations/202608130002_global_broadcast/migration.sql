SET search_path TO "signal";

CREATE TYPE "BroadcastSegmentKind" AS ENUM ('MUSIC', 'EDITORIAL');

CREATE TABLE "broadcast_segments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "sequence" bigserial NOT NULL UNIQUE,
  "kind" "BroadcastSegmentKind" NOT NULL,
  "track_id" uuid,
  "editorial_item_id" uuid,
  "station_schedule_id" uuid UNIQUE,
  "starts_at" timestamptz(6) NOT NULL UNIQUE,
  "ends_at" timestamptz(6) NOT NULL,
  "visual_ids" uuid[] NOT NULL DEFAULT '{}',
  "created_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "broadcast_segments_source_check" CHECK (
    ("kind" = 'MUSIC' AND "track_id" IS NOT NULL AND "editorial_item_id" IS NULL) OR
    ("kind" = 'EDITORIAL' AND "editorial_item_id" IS NOT NULL AND "track_id" IS NULL)
  ),
  CONSTRAINT "broadcast_segments_time_check" CHECK ("ends_at" > "starts_at"),
  CONSTRAINT "broadcast_segments_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "tracks"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "broadcast_segments_editorial_item_id_fkey" FOREIGN KEY ("editorial_item_id") REFERENCES "editorial_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "broadcast_segments_station_schedule_id_fkey" FOREIGN KEY ("station_schedule_id") REFERENCES "station_schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "broadcast_segments_starts_at_ends_at_idx" ON "broadcast_segments"("starts_at", "ends_at");
CREATE INDEX "broadcast_segments_kind_ends_at_idx" ON "broadcast_segments"("kind", "ends_at");
