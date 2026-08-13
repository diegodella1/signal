# Launch gate

Current technical-preview state:

- [x] `signal.diegodella.ar` serves through Cloudflare Tunnel with healthy app and cron containers;
- [x] PostgreSQL migration, private Supabase Storage bucket, seed, and six-hour schedule completed;
- [x] UN News, BBC World, France 24, and Al Jazeera feeds ingest successfully;
- [x] Met, AIC, and NASA visual adapters ingest into the manual-review queue;
- [x] public player remains visibly `DEMO` while real catalog/TTS gates below are incomplete.

Code-complete checks:

- [x] music starts only after user gesture and plays full tracks;
- [x] NEWS Less/Balanced/More changes future boundary scheduling;
- [x] sessions and boundary decisions are durable and idempotent;
- [x] complete listener attribution and AI-voice disclosure;
- [x] rights-default-deny imports for music and visual catalogs;
- [x] owner console for activation, review, ordering, jobs, flags, and audit;
- [x] authenticated, locked, idempotent cron endpoints;
- [x] declared offline fallback for DB/provider failure;
- [x] unit, integration, E2E, accessibility-oriented interaction, build, and smoke scripts;
- [x] Docker/Coolify/Supabase/Cloudflare deployment assets.

External/content launch gates (cannot be manufactured by code):

- [ ] add a Jamendo client ID and hand-review 150–250 active tracks;
- [ ] ingest and hand-review at least 300 safe visual assets with complete attribution;
- [ ] add an OpenAI key, confirm a currently supported voice/model, generate clips, and review delivery;
- [ ] review the NEWS source allowlist and validate at least six publishable items;
- [ ] approve 12 RABBIT HOLE and six RIGHT NOW records with real claims/sources;
- [ ] inspect attribution for 30 random tracks and 30 random visuals;
- [ ] complete three uninterrupted two-hour listening sessions;
- [ ] test Safari/iOS, Chrome/Android, Firefox, and desktop Chromium;
- [ ] copy encrypted database backups off the SD card;
- [ ] configure external error monitoring if required before promotion.

Do not call the provider catalog “launched” until every unchecked gate is complete. The site may remain online as a clearly disclosed technical preview meanwhile.
