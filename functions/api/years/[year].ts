// GET, PUT and DELETE /api/years/:year for the signed-in friend only. Every
// query is scoped to their verified email, so no one can read or change
// another friend's year by changing the URL.

import { requireUser } from '../../_lib/auth';
import { json, type Env } from '../../_lib/env';

const MAX_BYTES = 1_800_000; // under D1's 2 MB row limit

const yearOf = (p: string | string[]) => {
  const y = Number(Array.isArray(p) ? p[0] : p);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null;
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const year = yearOf(params.year);
  if (!year) return json({ error: 'Not a year.' }, 400);
  const row = await env.DB.prepare('select report, media, plays from years where email = ? and year = ?').bind(who, year).first<{ report: string; media: string | null; plays: string | null }>();
  if (!row) return json({ error: `No ${year} saved yet.` }, 404);
  const withPlays = new URL(request.url).searchParams.get('plays') === '1';
  return json({ report: JSON.parse(row.report), media: row.media ? JSON.parse(row.media) : {}, ...(withPlays ? { plays: row.plays } : {}) });
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env, params }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const year = yearOf(params.year);
  if (!year) return json({ error: 'Not a year.' }, 400);
  const body = await request.text();
  if (body.length > MAX_BYTES * 1.5) return json({ error: 'This year is too large to save.' }, 413);
  const { report, media, plays } = JSON.parse(body) as { report: { year: number }; media?: unknown; plays?: string };
  if (!report || report.year !== year) return json({ error: 'The report does not match the year.' }, 400);
  const r = JSON.stringify(report), m = JSON.stringify(media ?? {});
  if (r.length + m.length + (plays?.length ?? 0) > MAX_BYTES) return json({ error: 'This year is too large to save.' }, 413);
  await env.DB.prepare('insert or replace into years (email, year, report, media, plays, updated_at) values (?, ?, ?, ?, ?, ?)')
    .bind(who, year, r, m, plays ?? null, Date.now()).run();
  return json({ saved: true });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env, params }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const year = yearOf(params.year);
  if (!year) return json({ error: 'Not a year.' }, 400);
  await env.DB.batch([
    env.DB.prepare('delete from years where email = ? and year = ?').bind(who, year),
    env.DB.prepare('delete from shares where email = ? and year = ?').bind(who, year),
  ]);
  return json({ deleted: true });
};
