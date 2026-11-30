# Wrapped

Your year in music, from your own listening history, as a comic or a film.

Upload a Spotify, Apple Music or YouTube export once. Every year with enough plays becomes its own Wrapped that you can rewatch any time and share with a link.

- Live: [wrapped-c11.pages.dev](https://wrapped-c11.pages.dev) (invite only)
- Issues: [report a bug or suggest an idea](https://github.com/Vetri-78640/wrapped/issues/new/choose)
- Releases: [version history](https://github.com/Vetri-78640/wrapped/releases)

## What you get

- Two ways to watch: a comic you tap through, or a short film with music videos, title cards and rolling credits
- Top songs, artists and albums, your listening by month with a name for each era, and when in the day you listen
- Deeper finds: languages you listen in, underground vs mainstream artists, discovery sprees and a listening personality
- Song clips and music videos from Apple Music, Deezer and YouTube
- Share links that are view only and can be turned off at any time
- Full screen on phones, and an app icon when added to the home screen

## Supported exports

| Service | Where to get it | What to upload |
|---|---|---|
| Spotify | Account, Privacy settings, "Extended streaming history" | the zip, or its `Streaming_History_Audio` files |
| Apple Music | privacy.apple.com, "Request a copy of your data", Apple Media Services | the zip, or `Apple Music Play Activity.csv` |
| YouTube and YouTube Music | takeout.google.com, YouTube, history only | the zip, or `watch-history.html` |

Exports from different services can be added one after another; plays are merged and duplicates are dropped.

## Privacy

- Files are read in the browser. Only song titles, artists, albums and play times are kept; IP addresses and device details in the exports never leave the page.
- Every saved year belongs to the signed-in email and is checked on every request.
- Deletion is on request: the owner removes a friend's years, saved plays and share links when asked.

## How it works

```
browser                              Cloudflare
-------                              ----------
read exports -> clean plays          Access      invite-only sign-in
look up clips and videos   <------>  Functions   lookups, years, sharing
build each year's Wrapped  ------->  D1          saved years and a shared lookup cache
```

- Frontend: React 19, Vite, Framer Motion, Tailwind CSS 4
- Backend: Cloudflare Pages Functions, D1, Access
- Lookups: iTunes (from the browser), Deezer, MusicBrainz, Last.fm, YouTube Data API, Groq

## Run locally

```
npm install
echo "DEV_EMAIL=dev@example.test" > .dev.vars
npm run db:local
npm run build && npx wrangler pages dev dist --port 8788
```

Open http://localhost:8788. `DEV_EMAIL` signs you in on localhost only. Add `YOUTUBE_API_KEY`, `GROQ_API_KEY` and `LASTFM_API_KEY` to `.dev.vars` to test those lookups; without them the app still builds years and skips those features.

## Deploy

1. Create the database, put its id in `wrangler.toml`, and create the tables:
   ```
   npx wrangler d1 create wrapped
   npx wrangler d1 execute wrapped --remote --file=schema.sql
   ```
2. Create the Pages project and deploy:
   ```
   npx wrangler pages project create wrapped --production-branch main
   npm run build && npx wrangler pages deploy dist
   ```
3. Protect it with Cloudflare Access: a self-hosted application for the Pages domain that allows only invited emails, with `/s/*`, `/api/share/*`, `/assets/*` and `/fonts/*` left public so share links work.
4. Add the secrets, then deploy again:
   ```
   npx wrangler pages secret put ACCESS_TEAM_DOMAIN
   npx wrangler pages secret put ACCESS_AUD
   npx wrangler pages secret put YOUTUBE_API_KEY
   npx wrangler pages secret put GROQ_API_KEY
   npx wrangler pages secret put LASTFM_API_KEY
   ```

Keys are only ever stored as Cloudflare secrets, never in this repository.
