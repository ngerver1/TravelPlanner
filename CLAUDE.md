# Trip Planner: notes for Claude

A trip planner PWA (Vite + React 19 + TypeScript strict), hosted on GitHub Pages, used by one person today.
**It may be opened to the public later.** Nothing is being switched over now, but every change should keep
that path open (see *Future: public version* below).

## How to work here

- Branch `claude/stoic-darwin-7n6b3u`. Deploying = push the branch, then `git push origin claude/stoic-darwin-7n6b3u:main`
  (GitHub Pages builds from `main`; watch the "Deploy to GitHub Pages" run).
- **Before every push run exactly what CI runs:** `npm test` and `npm run build` (the build type-checks test files too;
  `tsc -b` alone is not enough).
- Email worker (`email-worker/`) deploys through the **"Deploy email worker"** GitHub workflow (repo secrets
  `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). This environment has no Cloudflare access; trigger the workflow.
- Unit tests: Vitest, mostly in `src/domain/*.test.ts` and `email-worker/src/index.test.ts`. UI checks: headless Chrome
  (Playwright) against `npx vite preview --port 4173`, with network stand-ins for GitHub, Google, Open-Meteo.
- The user is in Brisbane, Australia. Dates DD/MM/YYYY, 24-hour time, Australian English, AUD home currency.
- UI: keep the existing look; icons come from `src/components/Icons.tsx` (line icons, no emoji).
- Ask before any decision the brief doesn't cover. Explain in plain language; the user is not a developer.

## Security rules (current)

- No secrets in the repo, the build or URLs. The **GitHub token never goes in the trip, the Gist or exports**.
- The Google Maps browser key is saved in the trip (`settings.googleMapsKey`) **by the user's explicit choice**; it must
  stay website-, API- and quota-restricted, and is left out of exports unless ticked.
- No new paid services or keys without asking. Links open only if http(s) (`webHref`).

## Future: public version

### Principles
- **Keep features behind interfaces:** storage/sync (load, save, inbox, files), email ingestion, maps, weather, AI.
  Today's backends (Gist / a private repo, the user's Cloudflare email worker, the user's Google key, Open-Meteo) must be
  swappable for multi-user services (e.g. Supabase/Postgres with row-level security, R2/object storage, queues) without
  rewriting features.
- **Keep `src/domain` pure and tested:** no network or storage calls in it.
- **Data model:** stable ids on everything, a version number and migrations for every change, no assumptions of a single
  user or a single trip. Design so items could later be stored and merged individually (sharing / co-editing).
- **Never tie features to GitHub tokens, Gists or one person's email address** in ways that can't be replaced by real
  accounts and per-user inbound addresses.
- **Cost-aware by default:** anything paid per use (AI, maps, storage, email) gets limits, caching and a clear place to
  add per-user quotas.
- **Privacy:** minimise personal data, keep secrets out of the trip data where possible, support export and delete.
- **Offline-first PWA stays:** on-device copy plus sync.

### Rules
- **Don't do a migration or big rewrite unless the user asks;** just avoid choices that make one harder, and point them
  out when a decision affects this.
- **Ask the user before any decision with real impact on a future public version.**

### Where things stand (update this when it changes)

Seams that already exist:
- `src/domain/*`: pure logic (derive, plan, money, inbox reading, local names, today, printable itinerary, weather parsing, normalize/migrate).
- `src/sync/*`: every network/storage call lives here: `gist.ts` (GitHub Gist API), `useSync.ts` (sync loop),
  `local.ts` (localStorage), `google.ts` (Maps JS + Places), `weather.ts` (Open-Meteo), `rates.ts` (Frankfurter).
- `src/sync/decide.ts`: pure sync decisions (`decide`, `diverged`, `restoreDropped`), tested.
- Email ingestion is a separate worker that writes an `InboxEntry[]` file; the app only reads/edits that list.

Known single-user / single-backend couplings (fine for now, don't spread them):
- **Sync is whole-document:** one `TripDoc` per Gist, one `rev` for the whole trip, conflicts resolved per document.
  Items already have stable ids, so per-item storage/merge is possible later; keep it that way (no index-based refs).
- **One trip per device:** one localStorage key (`tripPlanner.v2.doc`); no trip list or trip id yet.
- **Versioning:** `TripDoc.schema = 2` plus additive fields normalised in `normalize.ts`; the sync layer's
  `DATA_VERSION` (in `useSync.ts`) re-reads data an older app dropped. There is no per-document data-version field yet.
- `useSync` calls `gist.ts` directly rather than through a `StorageBackend` interface: the first thing to extract if a
  second backend is ever added.
- **Email:** one inbound address (trips@aleagueapart.com, also shown in `src/views/Inbox.tsx`), one `ALLOWED_SENDERS`
  list and one Gist (`GIST_ID`) in the worker's Cloudflare secrets. Public version: per-user inbound addresses and a
  queue/DB instead of the Gist file.
- **Google key** lives in the trip settings (user's own key). Public version: a server-side or per-tenant key with quotas.
- **AI** (Workers AI, free allowance) runs only in the email worker, with length caps and PDF filtering.
- **Decided (Nov 2026): storage stays on the secret Gist, and there are no file attachments** (no documents or
  images on bookings). A private-repo store with attachments was built and then reverted at the user's request.
  Don't propose it again unless the user brings it up.
