// Who is asking. Cloudflare Access signs every request it lets through with a
// JWT (Cf-Access-Jwt-Assertion); it is verified here against the team's
// public keys, audience, issuer and expiry, so a forged header or a request
// that went around Access gets nobody.

import { json, type Env } from './env';

type Jwk = JsonWebKey & { kid: string };
let certs: { keys: Jwk[]; at: number } | null = null;

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const part = <T>(s: string): T => JSON.parse(new TextDecoder().decode(b64url(s)));

async function keys(team: string): Promise<Jwk[]> {
  if (certs && Date.now() - certs.at < 3600_000) return certs.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  certs = { keys: ((await res.json()) as { keys: Jwk[] }).keys, at: Date.now() };
  return certs.keys;
}

export async function userEmail(request: Request, env: Env): Promise<string | null> {
  const host = new URL(request.url).hostname;
  if (env.DEV_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return env.DEV_EMAIL.toLowerCase();
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) return null;
  try {
    const header = part<{ kid: string; alg: string }>(h);
    if (header.alg !== 'RS256') return null;
    const jwk = (await keys(env.ACCESS_TEAM_DOMAIN)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const claims = part<{ aud: string | string[]; exp: number; iss: string; email?: string }>(p);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(env.ACCESS_AUD) || claims.exp * 1000 < Date.now() || claims.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
    return claims.email?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

/** The signed-in friend's email, or a 401 to return as is. */
export async function requireUser(request: Request, env: Env): Promise<string | Response> {
  return (await userEmail(request, env)) ?? json({ error: 'Sign in through the invite link to continue.' }, 401);
}
