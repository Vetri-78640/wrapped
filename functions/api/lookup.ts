// POST /api/lookup: outside facts for songs and artists, from the shared cache
// first. Missing ones are looked up within this call's budget (Cloudflare's
// free plan allows 50 outside requests per call); the reply says how many are
// still pending, and the browser calls again for those.
//
// iTunes refuses requests from Cloudflare's servers (429), so song clips and
// music videos are looked up by the browser and sent back in `store`; only
// Apple media links are accepted, and they never overwrite a cached answer.

import { requireUser } from '../_lib/auth';
import { readCache, writeCache, type Kind } from '../_lib/cache';
import { json, type Env } from '../_lib/env';
import { freshDeezerPreview, lookupArtist, lookupDeezerTrack, lookupListeners, lookupYouTube, metaKey } from '../_lib/lookups';
import { askLanguages } from '../_lib/language';
import { appleMedia } from '../../src/engine/match';

interface Item { kind: Kind | 'fresh'; title?: string; artist?: string; name?: string; album?: string | null; id?: number }
interface Stored { kind: 'track' | 'video'; title: string; artist: string; data: unknown }

const keyOf = (it: { kind: string; title?: string; artist?: string; name?: string }) =>
  it.kind === 'artist' || it.kind === 'pop' ? metaKey(it.name ?? '')
  : it.kind === 'yt' ? metaKey('youtube', it.title ?? '', it.artist ?? '')
  : metaKey(it.title ?? '', it.artist ?? '');

// Outside requests each kind may make in the worst case.
const COST: Record<string, number> = { track: 1, artist: 3, yt: 2, pop: 1, fresh: 1 };
const BUDGET = 44;

const validStore = (s: Stored) => {
  if (typeof s?.title !== 'string' || typeof s?.artist !== 'string' || s.title.length > 300 || s.artist.length > 300) return false;
  if (s.kind === 'video') return appleMedia(s.data, 'video');
  if (s.kind !== 'track') return false;
  if (s.data === null) return true;
  const d = s.data as { preview?: unknown; art?: unknown; year?: unknown };
  return typeof d === 'object' && appleMedia(d.preview ?? null, 'audio') && appleMedia(d.art ?? null, 'art')
    && (d.year === null || d.year === undefined || (Number.isInteger(d.year) && (d.year as number) > 1900 && (d.year as number) < 2100))
    && Object.keys(d).every((k) => ['preview', 'art', 'year'].includes(k));
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const who = await requireUser(request, env);
  if (who instanceof Response) return who;
  const { items = [], store = [], cacheOnly = false } = (await request.json()) as { items?: Item[]; store?: Stored[]; cacheOnly?: boolean };
  if (!Array.isArray(items) || items.length > 400 || !Array.isArray(store) || store.length > 400) return json({ error: 'Send at most 400 items at a time.' }, 400);

  // Results the browser found on iTunes.
  const good = store.filter(validStore);
  await writeCache(env.DB, good.map((s) => ({ kind: s.kind, key: keyOf(s), data: s.data })), 'keep');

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
  if (cacheOnly) return json({ results, pending: 0, stored: good.length });

  // Deezer clip links expire, so they are fetched fresh and never cached.
  let spent = 0;
  for (const it of items.filter((i) => i.kind === 'fresh' && i.id)) {
    if (spent + 1 > BUDGET) break;
    spent++;
    results[`fresh|${it.id}`] = await freshDeezerPreview(it.id!);
  }

  const writes: { kind: Kind; key: string; data: unknown }[] = [];
  const langs = missing.filter((i) => i.kind === 'lang');
  let pending = 0;
  if (langs.length && env.GROQ_API_KEY && spent < BUDGET) {
    spent++;
    const ask = langs.slice(0, 40);
    const got = await askLanguages(ask.map((i) => ({ title: i.title ?? '', artist: i.artist ?? '', album: i.album ?? null })), Date.now() + 25_000, env.GROQ_API_KEY);
    ask.forEach((it, i) => {
      const lang = got.get(i);
      if (lang) { results[`lang|${keyOf(it)}`] = lang; writes.push({ kind: 'lang', key: keyOf(it), data: lang }); }
    });
    pending += Math.max(0, langs.length - 40);
  }

  // A lookup whose key is not set is skipped, not retried: it would only use
  // up the budget other lookups need.
  const runnable = missing.filter((i) =>
    (i.kind === 'track' || i.kind === 'artist') || (i.kind === 'pop' && env.LASTFM_API_KEY) || (i.kind === 'yt' && env.YOUTUBE_API_KEY));
  const plan: typeof runnable = [];
  for (const it of runnable) {
    const cost = COST[it.kind] ?? 2;
    if (spent + cost > BUDGET) { pending++; continue; }
    spent += cost;
    plan.push(it);
  }
  const one = async (it: (typeof runnable)[number]) => {
    const k = keyOf(it);
    try {
      const v = it.kind === 'track' ? await lookupDeezerTrack(it.title ?? '', it.artist ?? '')
        : it.kind === 'artist' ? await lookupArtist(it.name ?? '')
        : it.kind === 'yt' ? await lookupYouTube(it.title ?? '', it.artist ?? '', env.YOUTUBE_API_KEY)
        : await lookupListeners(it.name ?? '', env.LASTFM_API_KEY);
      // undefined: the source gave no answer to judge by; ask again later.
      if (v === undefined) { pending++; return; }
      results[`${it.kind}|${k}`] = v;
      writes.push({ kind: it.kind as Kind, key: k, data: v });
    } catch {
      pending++;
    }
  };
  // Deezer, Last.fm and YouTube three at a time; MusicBrainz allows one a second, in order.
  const quick = plan.filter((i) => i.kind !== 'artist');
  let next = 0;
  await Promise.all([
    (async () => { for (const it of plan.filter((i) => i.kind === 'artist')) await one(it); })(),
    ...Array.from({ length: 3 }, async () => { while (next < quick.length) await one(quick[next++]); }),
  ]);
  await writeCache(env.DB, writes);
  return json({ results, pending });
};
