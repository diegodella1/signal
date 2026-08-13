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
