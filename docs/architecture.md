# Architecture

SIGNAL remains one deployable application. There is no Redis, queue service, or secondary API.

```text
Browser
  ├─ global station state + live resync ─┐
  ├─ anonymous analytics session ────────┤
  └─ owner console + CSRF APIs ─────┤
                                    v
                           Next.js modular monolith
                            ├─ global broadcast planner
                            ├─ rights gates
                            ├─ provider adapters
                            ├─ editorial/TTS jobs
                            └─ audit + analytics
                              │             │
                              v             v
                     PostgreSQL/Prisma   Supabase Storage

Jamendo ───────────── metadata + remote stream URL (audio is never copied)
Met / AIC / NASA ──── reviewed image metadata
RSS / OpenAI ──────── sourced draft → policy gates → cached speech → publish
```

## Reliability boundaries

- PostgreSQL stores one contiguous timeline of music and editorial segments, including exact start/end times and visual IDs.
- Every listener resolves the same current segment from server UTC and seeks to its live offset. A late join, resume, focus return, or 15-second health sync rejoins that timeline.
- Music is selected only at track boundaries. Speech never interrupts, ducks, or fades music.
- Global planning is serialized by the `signal_schedule` PostgreSQL advisory lock. The current segment is immutable; only future segments are rebuilt.
- Listener sessions are analytics-only. The legacy per-session boundary endpoint returns `409 GLOBAL_SIGNAL_ONLY` and cannot create a private queue.
- Cron runs are serialized by PostgreSQL advisory locks and idempotency keys.
- Provider payloads are validated with Zod and fetched from explicit HTTPS hosts.
- Failed database/provider paths preserve a playable declared fallback transmission.
- Imported tracks default inactive. Imported images default unsafe. Editorial requires review and audio before publish.

## Deployment networks

- `signal-internal`: app-to-cron only; no host exposure.
- `supabase_default`: app/migration access to local PostgreSQL, Kong, and Storage.
- `coolify`: Traefik discovery for `signal.diegodella.ar`.
- Host port `127.0.0.1:3464`: Cloudflare Tunnel origin; never exposed on the LAN/WAN interface.
