// iTunes searches from the friend's own browser. iTunes refuses Cloudflare's
// servers, but answers browsers (it allows any origin). Kept gentle: a few at a
// time, and a pause when iTunes asks to slow down.

import { credited, pickItunesTrack, pickItunesVideo } from '../engine/match';
import type { TrackMeta } from '../engine/types';

// About four requests a second. When iTunes says to slow down, every worker
// waits together (it limits bursts), longer each time.
const PARALLEL = 2;
const GAP_MS = 450;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let pausedUntil = 0;
// Apple allows only about 20 searches a minute per person. After repeated refusals,
// stop asking for this visit: the other sources fill in, and nobody waits.
let strikes = 0;
let cooldowns = 0;
let blocked = false;

async function search(title: string, artist: string, entity: 'song' | 'musicVideo') {
  const term = `${credited(artist).lead} ${title}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (blocked) throw new Error('iTunes unavailable');
    const wait = pausedUntil - Date.now();
    if (wait > 0) await sleep(wait);
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=${entity}&limit=${entity === 'song' ? 25 : 15}`);
    if (res.status === 429 || res.status === 403) {
      // Three refusals in a row: let Apple's minute run out once, then stop for good.
      if (++strikes >= 3) { strikes = 0; if (++cooldowns >= 2) blocked = true; pausedUntil = Math.max(pausedUntil, Date.now() + 25_000); }
      else pausedUntil = Math.max(pausedUntil, Date.now() + 3000);
      continue;
    }
    if (!res.ok) throw new Error(`iTunes ${res.status}`);
    strikes = 0;
    return ((await res.json()) as { results?: [] }).results ?? [];
  }
  throw new Error('iTunes busy');
}

/** Runs one search per song, a few at a time. Errors leave that song out (undefined). */
async function each<T>(songs: { title: string; artist: string }[], run: (s: { title: string; artist: string }) => Promise<T>, onDone: (n: number) => void) {
  const out: (T | undefined)[] = new Array(songs.length);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < songs.length) {
      const i = next++;
      try { out[i] = await run(songs[i]); } catch { out[i] = undefined; }
      onDone(++done);
      await sleep(GAP_MS);
    }
  }));
  return out;
}

export const itunesTracks = (songs: { title: string; artist: string }[], onDone: (n: number) => void) =>
  each<TrackMeta | null>(songs, async (s) => pickItunesTrack(await search(s.title, s.artist, 'song'), s.title, s.artist), onDone);

export const itunesVideos = (songs: { title: string; artist: string }[], onDone: (n: number) => void) =>
  each<string | null>(songs, async (s) => pickItunesVideo(await search(s.title, s.artist, 'musicVideo'), s.title, s.artist), onDone);
