// POST /api/share {year}: a view-only link to one of your saved years.
// DELETE /api/share?token=...: turn one of your links off.

import { requireUser } from '../../_lib/auth';
import { json, type Env } from '../../_lib/env';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const { year } = (await request.json()) as { year?: number };
  const owned = year && await env.DB.prepare('select 1 from years where email = ? and year = ?').bind(who, year).first();
  if (!owned) return json({ error: 'Save that year first.' }, 404);
  // 128 random bits: not guessable, and unrelated to the owner.
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('insert into shares (token, email, year, created_at) values (?, ?, ?, ?)').bind(token, who, year, Date.now()).run();
  return json({ token });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const token = new URL(request.url).searchParams.get('token') ?? '';
  await env.DB.prepare('delete from shares where token = ? and email = ?').bind(token, who).run();
  return json({ revoked: true });
};
