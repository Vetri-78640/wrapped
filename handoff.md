# handoff

Single source of truth for continuing the work. Update it at the end of every session and whenever the state changes.

Last updated: 2026-11-30

## goal

An invite-only Wrapped for the owner's friends, who asked for it after seeing the one on vetri.tech. A friend signs in, uploads a Spotify, Apple Music or YouTube export once, and gets their year as a comic or a film that they can rewatch and share later without uploading again. Start at [[context]].

## current state

- The app is built and works locally end to end (2026-11-30): uploading the owner's Spotify 2024 file built the year in 3 minutes (222 songs, 189 with clips, 8 Apple music videos; top song and personality match the portfolio's 2024), and both cuts play with sound. [Certain]
- Deployed 2026-11-30 to https://wrapped-c11.pages.dev (Pages project `wrapped`, D1 `wrapped` in APAC, tables created). Checked from outside: every data route refuses an unsigned request, a forged email header and a forged Access token; an unknown share link reads the database and answers not found; security headers live. [Certain]
- Cloudflare Access is live (2026-11-30, set through the Cloudflare MCP): team `vetri-r.cloudflareaccess.com`, application "Wrapped" (id df1967e6-7ba4-4083-ac72-5ef6438b8d2f) covering `wrapped-c11.pages.dev` and `*.wrapped-c11.pages.dev`; policy "Invited friends" allows only the owner's email so far; sign-in by One-time PIN (added); sessions last 168 h; public path overrides `/s/*`, `/api/share/*`, `/assets/*`, `/fonts/*` so share links open for anyone. `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` set as Pages secrets. Checked from outside: `/` and `/api/years` redirect to the Access login, preview deployments too, share routes stay public. [Certain]
- Waiting on the owner: the dedicated keys (YouTube, Groq, Last.fm) as Pages secrets; without them those features are skipped. [Certain]
- Code: `src/engine/` (the Wrapped math, carried over unchanged), `src/player/` (both cuts), `src/app/` (file readers, build pipeline, API client), `functions/` (Cloudflare Pages Functions: login check, lookups, years, sharing), `schema.sql` (D1). [Certain]
- Security checked locally: a request not signed in, or one that fakes the email header, gets 401; share tokens are 128 random bits and return only the finished year; every query is scoped to the verified email. [Certain]
- The design below was agreed in conversation on 2026-11-29 and 2026-11-30 while working on vetri.tech. [User-reported]

### design

- Login: Cloudflare Access, invite by email; every stored row is tied to the verified Access email and checked on every request.
- Upload: the friend's browser reads the export and computes the Wrapped (no server CPU limits, nothing raw sent unless kept for later years).
- Storage: the finished Wrapped per year and the friend's plays in Cloudflare D1, so a new year needs only new exports.
- Sharing: a long random, view-only, revocable link to one year.
- Deletion: one action removes all of a friend's data.
- Lookups: one shared cache for clips, covers, videos, languages and era names, since a song's answer is the same for everyone; YouTube searches (about 100 a day on the free quota) only after Apple's video previews.
- Keys: dedicated accounts made only for this project, each key restricted to its API; friends do not bring their own (a YouTube key means a Google Cloud project, which most would not do, and stored user keys would need encrypting).

## next steps

1. Owner: add the keys as secrets (`npx wrangler pages secret put NAME --project-name wrapped` for YOUTUBE_API_KEY, GROQ_API_KEY, LASTFM_API_KEY), then redeploy (`npm run build && npx wrangler pages deploy dist --project-name wrapped --branch main`) and test those features on a real upload.
2. Invite friends: add their emails to the "Invited friends" policy (Zero Trust, Access, Applications, Wrapped), or ask an agent to do it through the Cloudflare MCP.
3. Owner: consider narrowing or revoking the full-access Cloudflare MCP authorization given on 2026-11-30 (profile, API tokens or authorized apps).
2. Owner: create the dedicated keys (Google Cloud project with YouTube Data API v3, Groq, Last.fm).
3. Test an Apple Music export on the deployed app: the reader follows the columns used by github.com/mariolopjr/apple-csv-to-lastfm (Song Name, Artist Name, Event Start Timestamp, Play Duration Milliseconds, End Reason Type) but has not seen a real file. [Likely]
4. Confirm the Prowler font's license before adding it to the public repo; until then it is gitignored and deployed from a local copy.

## open questions

- Cloudflare free limits checked 2026-11-30: Workers 100,000 requests a day and 10 ms CPU per request, 50 outside requests per call; D1 5 million rows read a day, enforced from 2026-09-01. The 50-seat free Access tier was not confirmed from Cloudflare's pages. [Likely]

- Keep the repo public, or make it private like the portfolio?
- Should a friend's raw plays be kept at all, or only the finished Wrapped (less to protect, but every new year needs a full upload)?

## decisions in force

- [[0001-record-decisions]]

## files

- `AGENTS.md` - rules for agents (`CLAUDE.md` points to it)
- `wiki/` - verified pages, start at `wiki/index.md`
- `raw/` - sources, never edit
- `docs/` - outputs for people
