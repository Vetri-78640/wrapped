export interface Env {
  DB: D1Database;
  /** Cloudflare Access: the team domain (name.cloudflareaccess.com) and the application's AUD tag. */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Local development only: honoured on localhost when Access is not in front. */
  DEV_EMAIL?: string;
  YOUTUBE_API_KEY?: string;
  LASTFM_API_KEY?: string;
  GROQ_API_KEY?: string;
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', ...headers } });
