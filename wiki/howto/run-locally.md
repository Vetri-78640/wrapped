# run the app locally

Goal: the full app (pages, API and database) on this machine, signed in as a test friend.

## before you start

- `npm install` done; `public/fonts/prowler.ttf` copied in (optional).
- `.dev.vars` with `DEV_EMAIL=dev@example.test` (gitignored). Add `YOUTUBE_API_KEY`, `GROQ_API_KEY`, `LASTFM_API_KEY` there to test those features.

## steps

1. Create the local database once: `npm run db:local`.
2. Build and serve: `npx vite build && npx wrangler pages dev dist --port 8788`.
3. Open http://localhost:8788 and upload an export.

## check

`curl http://localhost:8788/api/years` returns the test email. `DEV_EMAIL` is honoured only for localhost; any other host gets 401.

## if it fails

- "no such table": run step 1.

## related

- [[deploy]] - the production setup
