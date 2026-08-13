# Implementation decisions

## 2026-08-12 — Raspberry Pi deployment

The PRD proposed Vercel. The requested deployment is instead Raspberry Pi 5 (8 GB), Docker Compose/Coolify, local Supabase, and Cloudflare Tunnel at `signal.diegodella.ar`.

Consequences:

- a small Node scheduler calls the same authenticated cron endpoints at the PRD cadence;
- web and database remain independently restartable;
- PostgreSQL is durable job state, so no new queue system was introduced;
- the runtime image includes ffmpeg/ffprobe for speech normalization;
- the app pool is capped at five PostgreSQL connections;
- backups on the same SD card are operationally useful but not disaster recovery.

## 2026-08-12 — Explicit fixture fallback

The repository can boot without third-party credentials. Synthetic tones, original vectors, and sample editorial records are visibly described as fixtures. Production seed records remain in `REVIEW`; real content must pass provider and human rights gates.

## 2026-08-12 — TTS model is configurable

The PRD default remains configurable, with a second configured model attempted if the primary is unavailable. A provider smoke check is a launch gate. No voice is hard-coded in application logic and no person is cloned or imitated.

## 2026-08-12 — One-owner admin

MVP has one Argon2id password, opaque server-side sessions, strict cookies, double-submit CSRF validation, login throttling, and an immutable audit trail. Roles and listener accounts remain out of scope.

## 2026-08-13 — Profile-controlled NEWS automation

The owner defines a versioned editorial profile and advanced prompts once. New profile-fit NEWS at 85% confidence or higher and below HIGH sensitivity advances automatically through approval, cached TTS and publication. Profile mismatches are rejected; sensitive or low-confidence items remain available for manual review. Automation starts disabled and never changes existing reviewed scripts or cached audio.

RSS/Atom sources moved from runtime-only configuration to an Admin-managed registry with active state and health history. `NEWS_FEEDS_JSON` now bootstraps an empty registry only. Source records and audit history are retained when a feed is disabled.

## 2026-08-13 — One persisted global signal

Music, editorial breaks and visual IDs are materialized into one contiguous PostgreSQL timeline. All listeners resolve the same segment from server time and join at its current offset; resume, focus and a 15-second sync return to live. Anonymous sessions remain only for analytics, and the per-session boundary endpoint is disabled.

The schedule job preserves the segment currently on air and replans only the next 90 minutes under one advisory lock. This lets admin prompt, profile, cadence and track-order changes reach the shared future without interrupting playback.
