// POST /api/lookup: outside facts for songs and artists, from the shared cache
// first. Missing ones are looked up within this call's budget (Cloudflare's
// free plan allows 50 outside requests per call); the reply says how many are
// still pending, and the browser calls again for those.

import { requireUser } from '../_lib/auth';
import { readCache, writeCache, type Kind } from '../_lib/cache';
import { json, type Env } from '../_lib/env';
import { freshDeezerPreview, lookupArtist, lookupListeners, lookupTrack, lookupVideo, lookupYouTube, metaKey } from '../_lib/lookups';
import { askLanguages } from '../_lib/language';

interface Item { kind: Exclude<Kind, 'copy' | 'lang'> | 'lang' | 'fresh'; title?: string; artist?: string; name?: string; album?: string | null; id?: number }

const keyOf = (it: Item) =>
  it.kind === 'artist' || it.kind === 'pop' ? metaKey(it.name ?? '')
  : it.kind === 'yt' ? metaKey('youtube', it.title ?? '', it.artist ?? '')
  : metaKey(it.title ?? '', it.artist ?? '');

// Outside requests each kind may make in the worst case.
const COST: Record<string, number> = { track: 2, artist: 3, video: 1, yt: 2, pop: 1, fresh: 1 };
const BUDGET = 44;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const { items = [] } = (await request.json()) as { items?: Item[] };
  if (!Array.isArray(items) || items.length > 400) return json({ error: 'Send at most 400 items at a time.' }, 400);

  const results: Record<string, unknown> = {};
  const missing: Item[] = [];
  const kinds = [...new Set(items.filter((i) => i.kind !== 'fresh').map((i) => i.kind))] as Kind[];
  for (const kind of kinds) {
    const these = items.filter((i) => i.kind === kind);
    const known = await readCache(env.DB, kind, [...new Set(these.map(keyOf))]);
    for (const it of these) {
      const k = keyOf(it);
      if (known.has(k)) results[`${kind}|${k}`] = known.get(k);
      else missing.push(it);
    }
  }

  // Deezer clip links expire, so they are fetched fresh and never cached.
  let spent = 0;
  for (const it of items.filter((i) => i.kind === 'fresh' && i.id)) {
    if (spent + 1 > BUDGET) break;
    spent++;
    results[`fresh|${it.id}`] = await freshDeezerPreview(it.id!);
  }

  const writes: { kind: Kind; key: string; data: unknown }[] = [];
  const langs = missing.filter((i) => i.kind === 'lang');
  if (langs.length && spent < BUDGET) {
    spent++;
    const ask = langs.slice(0, 40);
    const got = await askLanguages(ask.map((i) => ({ title: i.title ?? '', artist: i.artist ?? '', album: i.album ?? null })), Date.now() + 25_000, env.GROQ_API_KEY);
    ask.forEach((it, i) => {
      const lang = got.get(i);
      // Unanswered songs stay uncached so a later call can try again.
      if (lang) { results[`lang|${keyOf(it)}`] = lang; writes.push({ kind: 'lang', key: keyOf(it), data: lang }); }
    });
  }

  let pending = 0;
  for (const it of missing.filter((i) => i.kind !== 'lang' && i.kind !== 'fresh')) {
    const cost = COST[it.kind] ?? 2;
    if (spent + cost > BUDGET) { pending++; continue; }
    spent += cost;
    const k = keyOf(it);
    try {
      const v = it.kind === 'track' ? await lookupTrack(it.title ?? '', it.artist ?? '')
        : it.kind === 'artist' ? await lookupArtist(it.name ?? '')
        : it.kind === 'video' ? await lookupVideo(it.title ?? '', it.artist ?? '')
        : it.kind === 'yt' ? await lookupYouTube(it.title ?? '', it.artist ?? '', env.YOUTUBE_API_KEY)
        : await lookupListeners(it.name ?? '', env.LASTFM_API_KEY);
      // undefined: the source gave no answer to judge by; ask again later.
      if (v === undefined) { pending++; continue; }
      results[`${it.kind}|${k}`] = v;
      writes.push({ kind: it.kind as Kind, key: k, data: v });
    } catch {
      // Rate limit, missing key or an outage: left for a later call.
      pending++;
    }
  }
  await writeCache(env.DB, writes);
  return json({ results, pending: pending + Math.max(0, langs.length - 40) });
};
