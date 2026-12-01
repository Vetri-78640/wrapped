// Chooses which song plays on each page of a Wrapped, so the same few songs
// do not come back again and again. A page about one song plays that song; a
// page about an artist plays that artist's least used top song; any other page
// plays the least used song of the year that can be heard.

import type { WrappedReport, WSong } from '../engine/wrapped';
import { metaKey } from '../engine/normalize';

const key = (s: WSong) => metaKey(s.title, s.artist);
const lead = (a: string) => a.split(/\s*(?:,|&|feat\.|ft\.)\s*/i)[0].trim().toLowerCase();

export function jukebox(r: WrappedReport, playable: (s: WSong) => boolean) {
  const used = new Map<string, number>();
  const count = (s: WSong) => used.get(key(s)) ?? 0;
  const take = <T extends WSong | null | undefined>(s: T): T => {
    if (s) used.set(key(s), count(s) + 1);
    return s;
  };
  // Songs that have pages of their own are spoken for before anything else picks.
  for (const s of [...r.topSongs, r.loop, r.firstPlay, r.biggestDay.song, r.insights.constant, r.insights.threeAm]) {
    if (s) used.set(key(s), 1);
  }
  const least = (list: WSong[]) => list.filter(playable).reduce<WSong | null>((a, b) => (!a || count(b) < count(a) ? b : a), null);
  return {
    /** This page is about this song. */
    exact: take,
    /** Any of the artist's top songs will do. */
    artist: (s: WSong | null | undefined) => {
      if (!s) return s;
      const same = r.pool.filter((p) => lead(p.artist) === lead(s.artist) && key(p) !== key(s));
      return take(least([s, ...same]) ?? s);
    },
    /** One of these songs (a month's top three, say), the least used first. */
    oneOf: (list: WSong[]) => take(least(list) ?? list[0] ?? null),
    /** Any song from the year. */
    any: () => take(least([...r.topSongs, ...r.pool])),
    /** The first of these not heard yet, else one of the artist's unheard songs, else any unheard song. */
    fresh: (list: WSong[], artist?: string | null) => {
      const unheard = (l: WSong[]) => l.find((x) => playable(x) && count(x) === 0) ?? null;
      const byArtist = artist ? r.pool.filter((p) => lead(p.artist) === lead(artist)) : [];
      const pick = unheard(list) ?? unheard(byArtist) ?? unheard([...r.topSongs, ...r.pool]);
      return pick ? take(pick) : null;
    },
    /** Whether this song has already had its moment. */
    heard: (s: WSong) => count(s) > 0,
  };
}
