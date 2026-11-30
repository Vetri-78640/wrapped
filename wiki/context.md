# context

Stable facts about the project. Read this page first. Keep it short: link to detail pages instead of repeating them. If a fact here changes, fix it, log it and record the old statement in [[errors]].

## project

- Name: wrapped
- Goal: an invite-only year-in-music Wrapped for Vetri's friends, built from their own streaming exports, that they can rewatch and share without uploading again.
- Owner: Vetri
- Started: 2026-11-30
- Status: planning

## where things live

| what | where |
|---|---|
| code | `github.com/Vetri-78640/wrapped` (public), branch `main`; local `~/Downloads/Personal_Project/wrapped` |
| data | friends' plays and finished Wrappeds in Cloudflare (D1), planned; never in this repo or wiki |
| results | not yet: the app is not built |
| this wiki | `wiki/`, rules in `AGENTS.md`, state in `handoff.md` |

## key facts

- It grows out of the Wrapped built into vetri.tech (the private portfolio repo, files `src/core/music/` and `src/app/creative/admin/music-analytics/wrapped/`): the engine, the comic and cinematic players, the jukebox and the lookups can be carried over. [Certain]
- Planned host is Cloudflare: Access for the invite-only login (free for up to 50 users), Pages for the player, D1 for stored data. Free Workers get about 10 ms of CPU per request, so each Wrapped is computed in the visitor's browser. [Likely] limits to confirm before building.
- Clips, covers, Apple's video previews and artist origins need no keys (iTunes, Deezer, MusicBrainz); YouTube videos, era names and song languages (Groq) and listener counts (Last.fm) do. [Certain]
- Apple Music exports come from privacy.apple.com; reported file names differ ("Play History Daily Tracks.csv", "Play Activity.csv") and some reportedly lack artist names, so the format must be checked on a real export. [Likely]

## constraints

- The repo is public: no keys, tokens, exports or anyone's listening data ever go in it.
- Each friend can see only their own data; sharing is by a revocable, view-only link; a friend can delete all of their data.
- Keys belong to accounts made only for this project, each restricted to the one API it uses, never the owner's personal keys.
- Free tiers only, with no card on file, so nothing can bill.
- Commits carry no AI attribution lines.

## naming

- **Wrapped** - one person's year-in-music story for one calendar year.
- **cut** - a way to watch it: the comic or the cinematic film.
- **export** - the history file a streaming service gives a user (Spotify JSON, Apple CSV, YouTube Takeout HTML).
