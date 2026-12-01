# Production operations

The service is deployed at `https://signal.diegodella.ar`. Cloudflare DNS and ingress route to the loopback-only origin on port `3464`; the pre-SIGNAL tunnel configuration is backed up at `/etc/cloudflared/config.yml.pre-signal-20260812`.

## Release

From `/home/diego/Documents/signal`:

```bash
pnpm verify
pnpm test:e2e
pnpm deploy:release
```

The release builds immutable images, applies forward-only Prisma migrations, idempotently seeds fallback records, creates the private speech bucket, refreshes six hours of music plus the shared 90-minute broadcast timeline, starts web/cron, and runs API/audio/attribution smoke checks.

## Domain and tunnel

Cloudflare Tunnel must contain this rule immediately before its final `http_status:404` rule:

```yaml
  - hostname: signal.diegodella.ar
    service: http://127.0.0.1:3464
```

Then validate and restart:

```bash
cloudflared tunnel ingress validate
sudo systemctl restart cloudflared
curl -I https://signal.diegodella.ar/api/health
```

The DNS hostname must route to tunnel `55ecc138-2b04-4678-b3cf-5460da1aa1ff`. TLS terminates at Cloudflare; the origin listener is bound only to loopback.

## Provider configuration

Edit `.env.production` and redeploy after setting:

- `JAMENDO_CLIENT_ID` for catalog import;
- `OPENAI_API_KEY` for NEWS validation and speech;
- `OPENAI_*` model and voice variables only as first-boot defaults; after migration, model, prompts, voices and delivery style are versioned in `/admin` → Voice & style;
- `NEWS_FEEDS_JSON` only with reviewed RSS/Atom sources. It bootstraps an empty registry; afterward `/admin` → News sources is authoritative.

Never place these values in a `NEXT_PUBLIC_` variable. Never commit either production secret file.

For Jamendo, create one application for `signal.diegodella.ar` in the [Jamendo developer portal](https://devportal.jamendo.com/), copy its Client ID into `.env.production`, and redeploy. Read-only track discovery does not need an OAuth secret. Do not use the public test Client ID in production and do not scrape the BestOf page. SIGNAL queries featured tracks by genre, deduplicates artists, keeps Jamendo-hosted streams remote, and imports every result inactive for manual license review.

After configuration:

```bash
pnpm music:discover
pnpm providers:smoke
```

The visual ingestion job budgets about 58% AIC, 34% Met, and 8% NASA, with photography as the anchor museum query. New images still require manual safety and rights approval in `/admin` → Visuals.

The one-time owner password is stored at `.signal-admin-password` with mode `0600`. After reading it, move it to a password manager and remove the local plaintext copy. To rotate, run `pnpm admin:password`, update `ADMIN_PASSWORD_HASH`, redeploy, and delete existing `admin_sessions`.

## Routine checks

```bash
docker compose ps
docker compose logs --tail=100 app cron
SIGNAL_BASE_URL=https://signal.diegodella.ar pnpm smoke:production
pnpm providers:smoke
```

The admin Operations page exposes recent jobs and manual bounded runs. Failed jobs do not partially publish editorial content.

The red **Full stop** breaker at the top of `/admin` is the station-wide cost stop. Engaging it preserves prompts, sources, voices and every other setting, but prevents all scheduled jobs, manual job runs, provider imports, OpenAI script generation and OpenAI speech generation from starting. A job already inside its provider call may finish; later jobs are skipped before a run or provider client is opened. The public site stays reachable and the already materialized broadcast future winds down normally. Releasing Full stop resumes work on the next scheduler cycle.

Voice/style changes apply only to new generations. The owner console increments separate editorial-prompt and speech-instruction revisions; existing scripts and cached audio remain immutable. The OpenAI API key is never returned to the browser or stored in station settings.

NEWS automation starts disabled after migration. Review `/admin` → Voice & style and News sources, then enable Automatic news in Overview. Safe low/medium-sensitivity items at 85% confidence or higher proceed through cached TTS and publication. High-sensitivity, low-confidence, or otherwise exceptional items remain in Editorial review; profile mismatches are rejected. Disabling a source preserves imported documents and audit history.

### Automation cadence

- RSS/Atom ingestion: every 10 minutes.
- NEWS script building and policy validation: every 15 minutes.
- TTS generation, cache and automatic publication: every 10 minutes.
- Music schedule and global broadcast materialization: every 15 minutes. It keeps six hours of music order and 90 minutes of exact music/editorial/visual timing ahead.

These jobs are independent and idempotent. A brand-new feed item may therefore need several cycles before airtime; in the worst phase alignment, the full ingest → script → TTS/publication → broadcast-plan path can approach 50 minutes. No listener action and no per-news approval is required for items that pass the automatic gates.

### One global signal

`GET /api/station/state` is the timing authority. It returns the current and next persisted segment, server UTC and the current offset. New listeners join the item already on air; simultaneous listeners receive the same segment and visual sequence. The browser corrects drift every 15 seconds and after focus/visibility changes. Pause is local, but Play always returns to live.

The planner never changes the item already on air. Admin cadence or manual-order changes take effect at a safe future boundary after the next schedule rebuild. The old per-session boundary API is intentionally disabled with `409 GLOBAL_SIGNAL_ONLY`.

## Backup and restore

```bash
sudo SIGNAL_BACKUP_DIR=/var/backups/signal pnpm backup
sha256sum -c /var/backups/signal/signal-postgres-*.sha256
```

Restore into a clean, compatible PostgreSQL instance; never destructive-reset the live database:

```bash
gunzip -c signal-postgres-TIMESTAMP.sql.gz | docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres
```

SD-only backup is not disaster recovery. Copy encrypted backups to another device before public launch.

## Incidents

- Dead air: disable NEWS/CULTURE flags, run `refresh-schedule`, test current stream, keep the bundled transmission available.
- Rights complaint: deactivate the track or mark the visual unsafe immediately, record the complaint in audit notes, and remove owned derivatives if required.
- TTS failure/cost spike: stop `generate-tts`; cached audio and music continue.
- Provider outage: leave cached metadata intact and disable that adapter. Never mirror Jamendo audio.
- Bad editorial fact: unpublish/expire the item immediately and create a corrected version; do not overwrite cached audio in place.

## Rollback

Tag the last known-good `signal-radio` image before release. Roll back only the web image, keep schema changes, and use forward database fixes. Run the production smoke test after every rollback.
