// Whether a search result is the song that was played: the same title, an
// artist from its credits, and the same version (a sped-up or live upload is
// a match only when the play itself was one). Shared by the browser, which
// asks iTunes, and the server, which asks Deezer and YouTube.

import { flat } from './normalize';
import type { TrackMeta } from './types';

export const near = (a: string, b: string) => {
  const x = flat(a.replace(/\s*[([].*$/, '')), y = flat(b.replace(/\s*[([].*$/, ''));
  return x === y || x.includes(y) || y.includes(x);
};

export const VERSION = /\b(sped up|speed up|slowed|reverb|remix|instrumental|karaoke|cover|nightcore|acapella|a cappella|8d|live|acoustic|piano version|originally performed)\b/i;
export const sameVersion = (ours: string, theirs: string) => VERSION.test(ours) || !VERSION.test(theirs);

export function credited(artist: string) {
  const credits = artist.split(/\s*(?:,|&|feat\.|ft\.)\s*/i).filter(Boolean);
  return { lead: credits[0], byArtist: (name: string) => credits.some((c) => near(name, c) || flat(name).includes(flat(c))) };
}

type ItunesResult = { trackName: string; artistName: string; previewUrl?: string; releaseDate?: string; artworkUrl100?: string };

/** The iTunes song that matches the play, as a clip, release year and cover; null when none matches. */
export function pickItunesTrack(results: ItunesResult[], title: string, artist: string): TrackMeta | null {
  const { byArtist } = credited(artist);
  const ok = results.filter((r) => near(r.trackName, title) && byArtist(r.artistName) && sameVersion(title, r.trackName));
  const hit = ok.find((r) => flat(r.trackName) === flat(title)) ?? ok[0];
  if (!hit) return null;
  return {
    preview: hit.previewUrl ?? null,
    year: hit.releaseDate ? new Date(hit.releaseDate).getUTCFullYear() : null,
    art: hit.artworkUrl100?.replace('100x100bb', '1000x1000bb') ?? null,
  };
}

/** The iTunes music video preview that matches the play, or null. */
export function pickItunesVideo(results: ItunesResult[], title: string, artist: string): string | null {
  const { byArtist } = credited(artist);
  return results.find((r) => r.previewUrl && near(r.trackName, title) && byArtist(r.artistName) && sameVersion(title, r.trackName))?.previewUrl ?? null;
}

/** Only Apple's own media hosts are accepted into the shared cache. */
export const appleMedia = (u: unknown, kind: 'audio' | 'video' | 'art') => {
  if (u === null) return true;
  if (typeof u !== 'string') return false;
  try {
    const h = new URL(u);
    if (h.protocol !== 'https:') return false;
    return kind === 'audio' ? /^audio-ssl\.itunes\.apple\.com$/.test(h.hostname)
      : kind === 'video' ? /^video-ssl\.itunes\.apple\.com$/.test(h.hostname)
      : /^is\d+-ssl\.mzstatic\.com$/.test(h.hostname);
  } catch { return false; }
};
