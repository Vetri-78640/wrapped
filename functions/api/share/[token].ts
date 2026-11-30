// GET /api/share/:token: a shared year, for anyone holding the link. Only the
// finished Wrapped is returned: never the owner's email, plays or other years.
// Cloudflare Access must let /s/* and /api/share/* through (see the how-to).

import { json, type Env } from '../../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ env, params }) => {
  const token = String(params.token ?? '');
  if (!/^[0-9a-f]{32}$/.test(token)) return json({ error: 'This link is not valid.' }, 404);
  const row = await env.DB.prepare('select y.report, y.media from shares s join years y on y.email = s.email and y.year = s.year where s.token = ?')
    .bind(token).first<{ report: string; media: string | null }>();
  if (!row) return json({ error: 'This link was turned off or never existed.' }, 404);
  return json({ report: JSON.parse(row.report), media: row.media ? JSON.parse(row.media) : {} });
};
