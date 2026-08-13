# Architecture

SIGNAL remains one deployable application. There is no Redis, queue service, or secondary API.

```text
Browser
  ├─ station/session/boundary APIs ─┐
  └─ owner console + CSRF APIs ─────┤
                                    v
                           Next.js modular monolith
                            ├─ boundary scheduler
                            ├─ rights gates
                            ├─ provider adapters
                            ├─ editorial/TTS jobs
                            └─ audit + analytics
                              │             │
                              v             v
                     PostgreSQL/Prisma   Supabase Storage

Jamendo ───────────── metadata + remote stream URL (audio is never copied)
Met / AIC / NASA ──── reviewed image metadata
RSS / OpenAI ──────── sourced draft → review → cached speech → publish
```

## Reliability boundaries

- Music is selected only at track boundaries. Speech never interrupts, ducks, or fades music.
- Boundary decisions are serialized per session and idempotent by session/event UUID.
- Cron runs are serialized by PostgreSQL advisory locks and idempotency keys.
- Provider payloads are validated with Zod and fetched from explicit HTTPS hosts.
- Failed database/provider paths preserve a playable declared fallback transmission.
- Imported tracks default inactive. Imported images default unsafe. Editorial requires review and audio before publish.

## Deployment networks

- `signal-internal`: app-to-cron only; no host exposure.
- `supabase_default`: app/migration access to local PostgreSQL, Kong, and Storage.
- `coolify`: Traefik discovery for `signal.diegodella.ar`.
- Host port `127.0.0.1:3464`: Cloudflare Tunnel origin; never exposed on the LAN/WAN interface.
