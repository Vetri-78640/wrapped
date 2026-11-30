// Outside facts about songs and artists, each matched strictly to the song
// played: iTunes, Deezer, MusicBrainz, Last.fm and YouTube. Carried over from
// vetri.tech; caching lives in cache.ts and keys come from the environment.

import { flat, metaKey } from '../../src/engine/normalize';
import type { ArtistMeta, ArtistPop, TrackMeta, YtVideo } from '../../src/engine/types';

export { metaKey };

const UA = { 'User-Agent': 'WrappedStats/1.0', Accept: 'application/json' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// MusicBrainz allows one request a second and answers 503 when pushed.
let lastMb = 0;
async function mb(path: string): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastMb + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastMb = Date.now();
    const res = await fetch(`https://musicbrainz.org/ws/2/${path}${path.includes('?') ? '&' : '?'}fmt=json`, { headers: UA, signal: AbortSignal.timeout(8000) });
    if (res.status === 503) { await sleep(2000 * (attempt + 1)); continue; }
    if (!res.ok) return null;
    return res.json<any>();
  }
  // Still overloaded: fail, so the caller retries later instead of caching a miss.
  throw new Error('MusicBrainz unavailable');
}

type Area = { id: string; name: string; 'iso-3166-1-codes'?: string[] };

/** Walks "part of" links up from a city until it reaches a country. */
async function countryOfArea(id: string): Promise<string | null> {
  let current = id;
  for (let hop = 0; hop < 4; hop++) {
    const area = (await mb(`area/${current}?inc=area-rels`)) as (Area & { relations?: { direction: string; type: string; area: Area }[] }) | null;
    if (!area) return null;
    if (area['iso-3166-1-codes']?.[0]) return area['iso-3166-1-codes'][0];
    const parent = area.relations?.find((r) => r.type === 'part of' && r.direction === 'backward')?.area;
    if (!parent) return null;
    if (parent['iso-3166-1-codes']?.[0]) return parent['iso-3166-1-codes'][0];
    current = parent.id;
  }
  return null;
}

export async function lookupArtist(name: string): Promise<ArtistMeta | null> {
  const json = await mb(`artist/?query=${encodeURIComponent(`artist:"${name}"`)}&limit=5`);
  const hits = (json?.artists ?? []) as {
    name: string; score: number; country?: string; area?: Area; 'begin-area'?: Area; tags?: { name: string; count: number }[];
  }[];
  const hit = hits.find((h) => h.score >= 90 && flat(h.name) === flat(name));
  if (!hit) return null;
  let country = hit.country ?? hit.area?.['iso-3166-1-codes']?.[0] ?? null;
  const origin = hit['begin-area'] ?? hit.area;
  if (!country && origin?.id) country = await countryOfArea(origin.id);
  const tags = (hit.tags ?? []).sort((a, b) => b.count - a.count).slice(0, 5).map((t) => t.name);
  return { country, city: hit['begin-area']?.name ?? null, tags };
}

const near = (a: string, b: string) => {
  const x = flat(a.replace(/\s*[([].*$/, '')), y = flat(b.replace(/\s*[([].*$/, ''));
  return x === y || x.includes(y) || y.includes(x);
};

// Other recordings of a song: a match only when the play itself was one.
const VERSION = /\b(sped up|speed up|slowed|reverb|remix|instrumental|karaoke|cover|nightcore|acapella|a cappella|8d|live|acoustic|piano version|originally performed)\b/i;
const sameVersion = (ours: string, theirs: string) => VERSION.test(ours) || !VERSION.test(theirs);

function credited(artist: string) {
  const credits = artist.split(/\s*(?:,|&|feat\.|ft\.)\s*/i).filter(Boolean);
  return { lead: credits[0], byArtist: (name: string) => credits.some((c) => near(name, c) || flat(name).includes(flat(c))) };
}

/**
 * Clip and release year for one song. iTunes first; when iTunes has no
 * matching recording, Deezer's track id is kept, since Deezer clip links
 * expire and must be fetched fresh when shown (see freshDeezerPreview).
 */
/** `undefined` means unknown: Deezer gave no answer to judge by, so try again later. */
export async function lookupTrack(title: string, artist: string): Promise<TrackMeta | null | undefined> {
  const { lead, byArtist } = credited(artist);

  const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(`${lead} ${title}`)}&entity=song&limit=25`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  const { results = [] } = await res.json<any>();
  const ok = (results as { trackName: string; artistName: string; previewUrl?: string; releaseDate?: string; artworkUrl100?: string }[])
    .filter((r) => near(r.trackName, title) && byArtist(r.artistName) && sameVersion(title, r.trackName));
  const hit = ok.find((r) => flat(r.trackName) === flat(title)) ?? ok[0];
  if (hit) {
    return {
      preview: hit.previewUrl ?? null,
      year: hit.releaseDate ? new Date(hit.releaseDate).getUTCFullYear() : null,
      art: hit.artworkUrl100?.replace('100x100bb', '1000x1000bb') ?? null,
    };
  }

  const dz = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(`artist:"${lead}" track:"${title.replace(/\s*[([].*$/, '')}"`)}&limit=15`, { signal: AbortSignal.timeout(6000) })
    .then((r) => (r.ok ? r.json<any>() : { data: [] })).catch(() => ({ data: [] }));
  const list = (dz.data ?? []) as { id: number; title: string; artist: { name: string }; album?: { cover_xl?: string } }[];
  const d = list.find((x) => near(x.title, title) && byArtist(x.artist.name) && sameVersion(title, x.title));
  if (d) return { preview: null, year: null, art: d.album?.cover_xl ?? null, deezer: d.id };
  // An empty answer can mean Deezer is unreachable from here (it is from some
  // regions), so only a real list with no match counts as a miss.
  return list.length ? null : undefined;
}

/** Deezer clip links carry an expiry, so they are fetched when Wrapped opens. */
export async function freshDeezerPreview(id: number): Promise<string | null> {
  try {
    const res = await fetch(`https://api.deezer.com/track/${id}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const j = await res.json<any>();
    return typeof j.preview === 'string' && j.preview ? j.preview : null;
  } catch {
    return null;
  }
}

/** The song's official music video preview on iTunes, matched like a song clip. */
export async function lookupVideo(title: string, artist: string): Promise<string | null> {
  const { lead, byArtist } = credited(artist);
  const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(`${lead} ${title}`)}&entity=musicVideo&limit=15`,
    { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  const { results = [] } = await res.json<any>();
  const hit = (results as { trackName: string; artistName: string; previewUrl?: string }[])
    .find((r) => r.previewUrl && near(r.trackName, title) && byArtist(r.artistName) && sameVersion(title, r.trackName));
  return hit?.previewUrl ?? null;
}

export async function lookupListeners(name: string, key: string | undefined): Promise<ArtistPop | null> {
  if (!key) throw new Error('LASTFM_API_KEY missing');
  const res = await fetch(`https://ws.audioscrobbler.com/2.0/?method=artist.getinfo&autocorrect=0&format=json&api_key=${key}&artist=${encodeURIComponent(name)}`,
    { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Last.fm ${res.status}`);
  const j = await res.json<any>();
  if (j.error === 6) return null; // no such artist
  if (j.error) throw new Error(`Last.fm ${j.error}`);
  const n = Number(j.artist?.stats?.listeners);
  const tags = ((j.artist?.tags?.tag ?? []) as { name: string }[]).map((t) => t.name.toLowerCase()).slice(0, 8);
  return Number.isFinite(n) ? { l: n, tags } : null;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>' };
const unescape = (x: string) => x.replace(/&(amp|#39|quot|lt|gt);/g, (m) => ENTITIES[m] ?? m);
// Uploads that are not a music video of the recording: still images,
// lyric cards, fan edits and other versions.
const NOT_VIDEO = /\b(audio|lyrics?|letra|dance (?:video|practice|version|performance)|choreography|slowed|reverb|sped|speed up|nightcore|8d|karaoke|cover|remix|tik ?tok|1 hour|hour loop|loop|reaction|instrumental|status|edit|fan ?made|amv|visuali[sz]er)\b/i;
const OFFICIAL = /\b(official (music )?video|music video|m\/?v|official film|official short film)\b/i;

/**
 * The song's official music video on YouTube: a search, then the candidates'
 * length and whether they may be embedded. Throws when the daily quota is
 * spent, so nothing is cached as a miss.
 */
export async function lookupYouTube(title: string, artist: string, key: string | undefined): Promise<YtVideo | null> {
  if (!key) throw new Error('YOUTUBE_API_KEY missing');
  const { lead, byArtist } = credited(artist);
  const q = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '8', q: `${lead} ${title} official video`, key });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${q}`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`YouTube ${res.status}`);
  const items = ((await res.json<any>()).items ?? []) as { id: { videoId: string }; snippet: { title: string; channelTitle: string } }[];
  const ranked = items.map((i) => {
    const name = unescape(i.snippet.title), channel = i.snippet.channelTitle;
    const ok = near(name.replace(/^[^-–]*[-–]\s*/, ''), title) && (byArtist(channel.replace(/\s*-\s*topic$/i, '')) || byArtist(name))
      && !(NOT_VIDEO.test(name) && !VERSION.test(title)) && sameVersion(title, name) && !/- topic$/i.test(channel);
    const own = byArtist(channel.replace(/vevo$/i, '')) || /vevo$/i.test(channel);
    return { id: i.id.videoId, ok, own, official: OFFICIAL.test(name) };
  }).filter((c) => c.ok);
  if (!ranked.length) return null;
  const v = new URLSearchParams({ part: 'contentDetails,status,statistics', id: ranked.map((c) => c.id).join(','), key });
  const det = await fetch(`https://www.googleapis.com/youtube/v3/videos?${v}`, { signal: AbortSignal.timeout(6000) });
  if (!det.ok) throw new Error(`YouTube ${det.status}`);
  type Info = { secs: number; embeddable: boolean; views: number };
  const info = new Map(((await det.json<any>()).items ?? []).map((i: { id: string; contentDetails: { duration: string }; status: { embeddable: boolean }; statistics?: { viewCount?: string } }) => {
    const [, h, m, sec] = i.contentDetails.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) ?? [];
    return [i.id, { secs: +(h ?? 0) * 3600 + +(m ?? 0) * 60 + +(sec ?? 0), embeddable: i.status.embeddable, views: +(i.statistics?.viewCount ?? 0) }];
  }) as [string, Info][]);
  // The artist's own channel or VEVO; anyone else (a label) only for an
  // upload titled official with the reach a real release has. Reuploads
  // by fan channels fail both.
  const pick = ranked
    .filter((c) => { const d = info.get(c.id); return d?.embeddable && d.secs >= 90 && d.secs <= 720 && (c.own || (c.official && d.views >= 2_000_000)); })
    .sort((a, b) => Number(b.own) - Number(a.own) || info.get(b.id)!.views - info.get(a.id)!.views)[0];
  // Start past the intro, where the song is underway.
  return pick ? { id: pick.id, start: Math.round(Math.min(75, info.get(pick.id)!.secs * 0.28)) } : null;
}
