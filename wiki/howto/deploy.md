# deploy to Cloudflare

Goal: the app live on Cloudflare Pages, behind Cloudflare Access, with its D1 database and keys.

## before you start

- A Cloudflare account. Run `npx wrangler login` once in this folder (it opens a browser).
- Dedicated keys made only for this app (see [[context]]): a YouTube Data API v3 key restricted to that API, a Groq key, a Last.fm API key.
- `public/fonts/prowler.ttf` present locally (it is gitignored; copy it from the portfolio repo).

## status

Steps 1, 2, 4 and 5 were done on 2026-11-30 (database, Pages project, Access, Access settings). Step 3 (keys) waits on the owner. The Access app uses one application with public path overrides instead of a separate bypass application.

## steps

1. Create the database and put its id in `wrangler.toml` (`database_id`).
   ```
   npx wrangler d1 create wrapped
   npx wrangler d1 execute wrapped --remote --file=schema.sql
   ```
2. Create the Pages project and deploy.
   ```
   npx wrangler pages project create wrapped --production-branch main
   npm run build && npx wrangler pages deploy dist
   ```
3. Add the keys as secrets (never in a file).
   ```
   npx wrangler pages secret put YOUTUBE_API_KEY
   npx wrangler pages secret put GROQ_API_KEY
   npx wrangler pages secret put LASTFM_API_KEY
   ```
4. In Cloudflare Zero Trust, Access, Applications, add a self-hosted application for the Pages domain:
   - policy "friends": Allow, emails of the invited friends (free for up to 50 users)
   - a second application or path rule for `/s/*` and `/api/share/*` with a Bypass policy, so share links open for anyone holding them
   - copy the application's Audience (AUD) tag
5. Add the Access settings and redeploy.
   ```
   npx wrangler pages secret put ACCESS_TEAM_DOMAIN   # name.cloudflareaccess.com
   npx wrangler pages secret put ACCESS_AUD
   npm run build && npx wrangler pages deploy dist
   ```

## check

- Opening the site asks for the Access sign-in; after it, "Your years" loads.
- `curl https://<site>/api/years` without signing in returns 401 or the Access login page.
- A share link opens without signing in and shows only that year.

## if it fails

- Every API call returns 401 after signing in: `ACCESS_TEAM_DOMAIN` or `ACCESS_AUD` is wrong or missing.
- Lookups never finish: a key is missing or its quota is spent; the app still builds years without that feature.

## related

- [[context]] - constraints and design
