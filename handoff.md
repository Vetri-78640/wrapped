# handoff

Single source of truth for continuing the work. Update it at the end of every session and whenever the state changes.

Last updated: 2026-11-30

## goal

An invite-only Wrapped for the owner's friends, who asked for it after seeing the one on vetri.tech. A friend signs in, uploads a Spotify, Apple Music or YouTube export once, and gets their year as a comic or a film that they can rewatch and share later without uploading again. Start at [[context]].

## current state

- Repo created and pushed (`github.com/Vetri-78640/wrapped`, public) with this wiki. No app code yet. [Certain]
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

1. Confirm Cloudflare's current free limits (Access seats, D1 storage and reads, Workers CPU, KV) and write a decision record.
2. Get one real Apple Music export from the owner or a friend and record its columns in `raw/` and `wiki/sources.md`.
3. Create the dedicated service accounts and keys (Google Cloud project for YouTube, Groq, Last.fm), each restricted, stored only as Cloudflare secrets.
4. Decide what to carry over from vetri.tech and how (copy or a shared package), then plan the first build.

## open questions

- Keep the repo public, or make it private like the portfolio?
- Should a friend's raw plays be kept at all, or only the finished Wrapped (less to protect, but every new year needs a full upload)?
- How many friends at first (Cloudflare Access is free for up to 50)?

## decisions in force

- [[0001-record-decisions]]

## files

- `AGENTS.md` - rules for agents (`CLAUDE.md` points to it)
- `wiki/` - verified pages, start at `wiki/index.md`
- `raw/` - sources, never edit
- `docs/` - outputs for people
