// From a friend's plays to finished years, all in the browser: merge the
// exports, clean the spellings, look up clips, videos, origins, listener
// counts and languages through the shared cache, build each year and save it.

import { cleanPlay, metaKey, planReconcile, songKey, type Play } from '../engine/normalize';
import { buildWrapped, cinematicSongs, featuredTracks, languageCandidates, yearArtists, type ArtistMeta, type ArtistPop, type TrackMeta, type WrappedReport, type YtVideo } from '../engine/wrapped';
import { api } from './api';
import { itunesTracks, itunesVideos } from './itunes';
import type { RawPlay } from './parse';

export interface Media { videos: Record<string, string>; yt: Record<string, YtVideo>; deezer: Record<string, number> }
export interface Progress { step: string; done: number; total: number }

/** Years worth a Wrapped: enough plays to say something. */
const MIN_PLAYS = 100;
const SAME_PLAY_MS = 10 * 60_000;

/** One list of plays: duplicates across exports dropped, spellings unified. */
export function prepare(raw: RawPlay[]): Play[] {
  // The same song from two exports within ten minutes is one play; the one
  // with a known duration (Spotify, Apple) is kept over YouTube's.
  const sorted = [...raw].sort((a, b) => Date.parse(a.played_at) - Date.parse(b.played_at));
  const last = new Map<string, RawPlay>();
  const kept: RawPlay[] = [];
  for (const p of sorted) {
    const k = songKey(p.title, p.artist), t = Date.parse(p.played_at);
    const prev = last.get(k);
    // The same play uploaded twice (one export sent again) counts once.
    if (prev && Math.abs(t - Date.parse(prev.played_at)) < 1000) continue;
    if (prev && prev.source !== p.source && t - Date.parse(prev.played_at) < SAME_PLAY_MS) {
      if (prev.source === 'youtube' && p.source !== 'youtube') { kept[kept.indexOf(prev)] = p; last.set(k, p); }
      continue;
    }
    kept.push(p);
    last.set(k, p);
  }
  const rows = kept.map((p, i) => ({ ...cleanPlay(p), id: String(i) }));
  const plan = planReconcile(rows);
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const u of plan.updates) for (const id of u.ids) {
    const r = byId.get(id);
    if (r) Object.assign(r, { title: u.title, artist: u.artist, album: u.album || r.album, ...(u.album_art_url ? { album_art_url: u.album_art_url } : {}) });
  }
  for (const id of plan.deletes) byId.delete(id);
  return [...byId.values()];
}

export function yearsOf(plays: Play[], tz = new Date().getTimezoneOffset()): number[] {
  const n = new Map<number, number>();
  for (const p of plays) { const y = new Date(Date.parse(p.played_at) - tz * 60_000).getUTCFullYear(); n.set(y, (n.get(y) ?? 0) + 1); }
  return [...n].filter(([, c]) => c >= MIN_PLAYS).map(([y]) => y).sort((a, b) => b - a);
}

type Item = { kind: string; title?: string; artist?: string; name?: string; album?: string | null; id?: number };
const keyOf = (it: Item) =>
  it.kind === 'artist' || it.kind === 'pop' ? metaKey(it.name ?? '')
  : it.kind === 'yt' ? metaKey('youtube', it.title ?? '', it.artist ?? '')
  : it.kind === 'fresh' ? String(it.id)
  : metaKey(it.title ?? '', it.artist ?? '');

/** Looks items up through the shared cache, calling again while the server reports some pending. */
async function lookupAll(items: Item[], step: string, onProgress: (p: Progress) => void): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  const seen = new Set<string>();
  let todo = items.filter((it) => { const k = `${it.kind}|${keyOf(it)}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const total = todo.length;
  for (let round = 0, stalled = 0; todo.length && round < 60 && stalled < 3; round++) {
    const batch = todo.slice(0, 300);
    const { results, pending } = await api.lookup(batch);
    const before = out.size;
    for (const [k, v] of Object.entries(results)) out.set(k, v);
    todo = todo.filter((it) => !out.has(`${it.kind}|${keyOf(it)}`));
    stalled = out.size === before ? stalled + 1 : 0;
    onProgress({ step, done: total - todo.length, total });
    if (!pending && out.size === before) break;
  }
  return out;
}

const pick = <T>(m: Map<string, unknown>, kind: string) => {
  const r = new Map<string, T | null>();
  for (const [k, v] of m) if (k.startsWith(`${kind}|`)) r.set(k.slice(kind.length + 1), v as T | null);
  return r;
};

type Song = { title: string; artist: string };

/**
 * Clips (kind 'track') or music videos (kind 'video'): the shared cache first,
 * then iTunes from this browser, and the answers stored for everyone. Songs
 * iTunes has no clip for are then asked of Deezer through the server.
 */
/** How many songs per year may be asked of iTunes (about 20 searches a minute are allowed); the rest go to Deezer. */
const APPLE_TOP = { track: 120, video: 30 };

async function resolveMedia(kind: 'track' | 'video', songs: Song[], step: string, onProgress: (p: Progress) => void): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  const uniq = [...new Map(songs.map((s) => [metaKey(s.title, s.artist), s])).values()];
  for (let i = 0; i < uniq.length; i += 300) {
    const { results } = await api.lookup(uniq.slice(i, i + 300).map((s) => ({ kind, ...s })), { cacheOnly: true });
    for (const [k, v] of Object.entries(results)) out.set(k.slice(kind.length + 1), v);
  }
  const todo = uniq.filter((s) => !out.has(metaKey(s.title, s.artist)));
  const apple = todo.slice(0, APPLE_TOP[kind]);
  const total = apple.length;
  onProgress({ step, done: 0, total });
  const found = kind === 'track'
    ? await itunesTracks(apple, (n) => onProgress({ step, done: n, total }))
    : await itunesVideos(apple, (n) => onProgress({ step, done: n, total }));
  // A music video iTunes lacks is a final answer; a clip it lacks may be on Deezer.
  const store = apple.flatMap((s, i) => (found[i] === undefined || (kind === 'track' && found[i] === null) ? [] : [{ kind, ...s, data: found[i] }]));
  for (let i = 0; i < store.length; i += 300) await api.lookup([], { store: store.slice(i, i + 300) });
  apple.forEach((s, i) => { if (found[i] !== undefined && found[i] !== null) out.set(metaKey(s.title, s.artist), found[i]); });
  if (kind === 'track') {
    // Songs iTunes lacks, failed on or was not asked about come from Deezer.
    const deezer = todo.filter((_, i) => i >= apple.length || found[i] === null || found[i] === undefined);
    const more = await lookupAll(deezer.map((s) => ({ kind: 'track', ...s })), step, onProgress);
    for (const [k, v] of more) out.set(k.slice('track|'.length), v);
  }
  return out;
}

export async function buildYear(all: Play[], year: number, progress: (p: Progress) => void): Promise<{ report: WrappedReport; media: Media }> {
  // Logs how long each step takes, to see where a slow upload spends its time.
  let cur = '', at = Date.now();
  const onProgress = (p: Progress) => {
    if (p.step !== cur) { if (cur) console.info(`[wrapped] ${year} ${cur}: ${Math.round((Date.now() - at) / 1000)}s`); cur = p.step; at = Date.now(); }
    progress(p);
  };
  const tz = new Date().getTimezoneOffset();
  const featured = featuredTracks(all, year, tz);
  const leads = yearArtists(all, year, tz);
  const clips = await resolveMedia('track', featured, 'Finding song clips', onProgress);
  const first = await lookupAll([
    ...leads.slice(0, 300).map((name) => ({ kind: 'pop', name })),
    // MusicBrainz allows one request a second, so origins cover the top artists only.
    ...leads.slice(0, 30).map((name) => ({ kind: 'artist', name })),
  ], 'Finding where your artists are from', onProgress);
  const tracks = clips as Map<string, TrackMeta | null>;
  const artists = pick<ArtistMeta>(first, 'artist');
  const pop = new Map([...pick<ArtistPop>(first, 'pop')].filter((e): e is [string, ArtistPop] => !!e[1]));

  // Deezer clip links expire: fetch them now, and again whenever the year is watched.
  const deezer: Record<string, number> = {};
  for (const [k, m] of tracks) if (m?.deezer && !m.preview) deezer[k] = m.deezer;
  const fresh = await lookupAll(Object.values(deezer).map((id) => ({ kind: 'fresh', id })), 'Finding song clips and artists', onProgress);
  for (const [k, id] of Object.entries(deezer)) { const m = tracks.get(k); const p = fresh.get(`fresh|${id}`); if (m && typeof p === 'string') tracks.set(k, { ...m, preview: p }); }

  const draft = buildWrapped(all, year, tz, artists, tracks, pop);
  if (!draft) throw new Error(`No plays in ${year}.`);
  const songs = cinematicSongs(draft).slice(0, 60);
  const second = await lookupAll(
    languageCandidates(all, year, tz, pop, artists, 150).map((s) => ({ kind: 'lang', ...s })),
    'Working out languages', onProgress);
  const videos: Record<string, string> = {};
  for (const [k, v] of await resolveMedia('video', songs, 'Finding music videos', onProgress)) if (typeof v === 'string') videos[k] = v;
  const third = await lookupAll(songs.filter((s) => !videos[metaKey(s.title, s.artist)]).slice(0, 30).map((s) => ({ kind: 'yt', ...s })), 'Finding music videos', onProgress);
  const yt: Record<string, YtVideo> = {};
  for (const [k, v] of pick<YtVideo>(third, 'yt')) if (v) yt[k.replace(/^youtube ␟ /, '')] = v;
  const songLang = new Map([...pick<string>(second, 'lang')].filter((e): e is [string, string] => !!e[1]));

  const report = buildWrapped(all, year, tz, artists, tracks, pop, songLang)!;
  onProgress({ step: 'Naming your chapters', done: 0, total: 1 });
  const { months } = await api.eras(report).catch(() => ({ months: [] as [number, { era: string }][] }));
  const eras = new Map(months);
  report.months = report.months.map((m) => ({ ...m, ...eras.get(m.month) }));
  onProgress({ step: 'Naming your chapters', done: 1, total: 1 });
  console.info(`[wrapped] ${year} ${cur}: ${Math.round((Date.now() - at) / 1000)}s`);
  return { report, media: { videos, yt, deezer } };
}

// ── Stored plays: one year's plays, compressed, so it can be rebuilt later ───

export async function pack(plays: Play[]): Promise<string> {
  const rows = plays.map((p) => [p.played_at, p.title, p.artist, p.album ?? '', p.source ?? '', p.album_art_url ?? '']);
  const stream = new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function unpack(b64: string): Promise<Play[]> {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return (JSON.parse(text) as string[][]).map(([played_at, title, artist, album, source, art]) =>
    ({ played_at, title, artist, album: album || null, source: (source || undefined) as Play['source'], album_art_url: art || null }));
}

/** Plays that fall in one local year. */
export function playsIn(plays: Play[], year: number, tz = new Date().getTimezoneOffset()) {
  return plays.filter((p) => new Date(Date.parse(p.played_at) - tz * 60_000).getUTCFullYear() === year);
}

/** Deezer clips expire; before watching, put fresh links back into the report. */
export async function refreshClips(report: WrappedReport, media: Media): Promise<WrappedReport> {
  const ids = Object.entries(media.deezer ?? {});
  if (!ids.length) return report;
  const { results } = await api.lookup(ids.map(([, id]) => ({ kind: 'fresh', id }))).catch(() => ({ results: {} as Record<string, unknown> }));
  const fresh = new Map(ids.map(([k, id]) => [k, results[`fresh|${id}`]]).filter((e): e is [string, string] => typeof e[1] === 'string'));
  if (!fresh.size) return report;
  const walk = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(walk);
    if (!o || typeof o !== 'object') return o;
    const r = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)])) as Record<string, unknown>;
    if (typeof r.title === 'string' && typeof r.artist === 'string' && 'preview' in r) {
      const p = fresh.get(metaKey(r.title, r.artist));
      if (p) r.preview = p;
    }
    return r;
  };
  return walk(report) as WrappedReport;
}
