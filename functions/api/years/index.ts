// GET /api/years: the signed-in friend's saved years.
// DELETE /api/years: delete everything of theirs (years, plays, share links).

import { requireUser } from '../../_lib/auth';
import { json, type Env } from '../../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const { results } = await env.DB.prepare('select year, updated_at from years where email = ? order by year desc').bind(who).all<{ year: number; updated_at: number }>();
  const shares = await env.DB.prepare('select token, year from shares where email = ?').bind(who).all<{ token: string; year: number }>();
  return json({ email: who, years: results.map((r) => ({ year: r.year, updatedAt: r.updated_at })), shares: shares.results });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  await env.DB.batch([
    env.DB.prepare('delete from years where email = ?').bind(who),
    env.DB.prepare('delete from shares where email = ?').bind(who),
    env.DB.prepare("delete from cache where kind = 'copy' and key like ?").bind(`${who}|%`),
  ]);
  return json({ deleted: true });
};
