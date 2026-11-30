// POST /api/eras: names for each month of a year, written once and kept, so
// they stay the same every time the year is watched.

import { requireUser } from '../_lib/auth';
import { readCache, writeCache } from '../_lib/cache';
import { writeCopy } from '../_lib/copy';
import { json, type Env } from '../_lib/env';
import { eraKey, type WrappedReport } from '../../src/engine/wrapped';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const report = (await request.json()) as WrappedReport;
  if (!report?.months || !report.year) return json({ error: 'Send a Wrapped report.' }, 400);
  const key = `${who}|${eraKey(report)}`;
  const saved = (await readCache(env.DB, 'copy', [key])).get(key) as [number, { era: string }][] | undefined;
  if (saved) return json({ months: saved });
  const copy = await writeCopy(report, Date.now() + 25_000, env.GROQ_API_KEY);
  if (!copy) return json({ months: [] });
  const months = [...copy.months];
  await writeCache(env.DB, [{ kind: 'copy', key, data: months }]);
  return json({ months });
};
