// Builds the year's Wrapped from raw plays. Every figure is counted here from
// song_log; outside data (origins, clips, release years) only decorates it.

import type { ArtistMeta, ArtistPop, TrackMeta } from './types';
export type { ArtistMeta, ArtistPop, TrackMeta, YtVideo } from './types';
import { flat, leadArtist, metaKey, type Play } from './normalize';

export type WPlay = Play & { album_art_url?: string | null };

// Scrobbles carry no duration; this matches the dashboard's estimate.
export const MINUTES_PER_PLAY = 3.5;
const SESSION_GAP_MS = 30 * 60_000;
const DAY_MS = 86_400_000;

export interface WSong { title: string; artist: string; plays: number; art: string; preview: string | null }
export interface WArtist {
  name: string; plays: number; share: number; art: string; country: string | null;
  firstPlayed: string; topSong: WSong; monthsAtTop: number;
}
export interface WAlbum { album: string; artist: string; plays: number; art: string; preview: string | null; song: { title: string; artist: string } }
export interface WMonth {
  month: number; plays: number; artist: string | null; artistArt: string; song: WSong | null;
  songs: WSong[]; newArtists: number; nightShare: number; activeDays: number; tags: string[];
  /** Written by the copy step; absent when it is unavailable. */
  era?: string;
}

export interface WSmall { name: string; listeners: number; plays: number; art: string; song: WSong }
export const SMALL_ARTIST = 500_000;
export const GIANT_ARTIST = 3_000_000;
/** A loop counts as hidden only below this many listeners. */
const HIDDEN_ARTIST = 250_000;

export interface WInsights {
  constant: (WSong & { months: number }) | null;
  binge: (WSong & { date: string; dayPlays: number }) | null;
  comeback: (WSong & { gapDays: number; back: string }) | null;
  fastest: { name: string; days: number; reached: string; art: string; song: WSong } | null;
  night: { night: string; nightArt: string; day: string; dayArt: string; nightSong: WSong; daySong: WSong } | null;
  weekend: { weekend: string; weekendArt: string; weekday: string; weekdayArt: string } | null;
  rotation: number;
  topTenShare: number;
  /** Top song in each part of the day. */
  dayparts: { part: 'morning' | 'afternoon' | 'evening' | 'night'; song: WSong }[];
  /** The song most played between 2 and 4 AM. */
  threeAm: (WSong & { nightPlays: number }) | null;
  /** Songs played exactly once, and the share of plays that were a song's first. */
  explorer: { once: number; firstListenShare: number };
  /** Share of plays by language, from artist origin and title script. */
  languages: { name: string; share: number; plays: number; artists: string[]; song: WSong | null }[];
  /** Plays in languages other than English, among plays whose language is known. */
  beyond: { plays: number; share: number; languages: number } | null;
  /** Spanish and Portuguese together, when they add up to a real part of the year. */
  latin: { plays: number; share: number; artists: string[]; art: string; song: WSong } | null;
  /** Distance from the mainstream, from Last.fm listener counts of each lead artist. */
  underground: {
    /** Share of plays (with a known count) going to artists under SMALL_ARTIST listeners. */
    share: number; giants: number; known: number; smallArtists: number;
    champion: WSmall | null; rarest: WSmall | null;
    loop: (WSong & { count: number; date: string; listeners: number }) | null;
  } | null;
  /**
   * The sitting (no gap over 30 minutes) where the most artists were heard
   * for the first time ever, and what became of them. Counting artists, not
   * songs, keeps a first play of a whole album from looking like exploring.
   */
  spree: { date: string; start: string; count: number; songs: WSong[]; keepers: WSong[]; gone: number } | null;
  /** The day the most artists were heard for the first time. */
  discoveryDay: { date: string; count: number; song: WSong } | null;
  /** The hour when the largest share of what was played was new. */
  discoveryHour: { hour: number; share: number; count: number } | null;
  /** Song most often first in a day, and last in a night (days turn at 5 AM). */
  wakeUp: (WSong & { days: number }) | null;
  goodnight: (WSong & { nights: number }) | null;
  sunday: WSong | null;
  /** Across every year on record. */
  longest: { name: string; since: string; years: number; plays: number; art: string; song: WSong } | null;
  backAgain: (WSong & { lovedIn: number; lovedPlays: number; gapDays: number; back: string }) | null;
  driftedApart: { name: string; art: string; lastYear: number; rankLastYear: number; thisYear: number; song: WSong } | null;
  newLoves: { name: string; art: string; plays: number }[];
  longNights: { weekOf: string; plays: number; nightShare: number; song: WSong } | null;
  peakHourSong: WSong | null;
  /** Week by week, the share of plays that were a song's first ever listen. */
  modes: {
    weeks: { weekOf: string; novelty: number; plays: number }[];
    explore: { weekOf: string; novelty: number; song: WSong } | null;
    comfort: { from: string; to: string; weeks: number; song: WSong } | null;
  } | null;
  /** The month leaning most on songs first heard in earlier years. */
  goingBack: { month: number; share: number; song: WSong; since: number } | null;
}

export interface WrappedReport {
  year: number;
  span: { first: string; last: string; days: number };
  totals: { plays: number; minutes: number; songs: number; artists: number; albums: number; activeDays: number };
  firstPlay: WSong & { at: string };
  /** The last song played in the year (so far, for the current year). */
  lastPlay: WSong & { at: string };
  topArtists: WArtist[];
  topSongs: (WSong & { peakDay: { date: string; plays: number } })[];
  topAlbums: WAlbum[];
  months: WMonth[];
  biggestDay: { date: string; plays: number; song: WSong };
  longestSession: { start: string; end: string; minutes: number; plays: number };
  streak: { days: number; from: string; to: string };
  clock: { hours: number[]; weekdays: number[]; peakHour: number; nightShare: number };
  loop: WSong & { count: number; date: string };
  countries: { code: string; plays: number; share: number; artists: string[] }[];
  originKnownShare: number;
  genres: { name: string; share: number }[];
  age: { medianYear: number; oldest: WSong & { year: number }; newestShare: number; known: number } | null;
  discoveries: { name: string; firstPlayed: string; plays: number; art: string; song: WSong }[];
  insights: WInsights;
  personality: { key: string; name: string; line: string };
  /** Each top artist's top songs, so pages about an artist need not all play the same one. */
  pool: WSong[];
}

const NOT_GENRES = new Set([
  'seen live', 'female vocalists', 'male vocalists', 'favorites', 'favourites', 'usa', 'american', 'british',
  'uk', 'english', 'canadian', 'swedish', 'norwegian', 'korean', 'spanish', 'latin american', 'singer-songwriter',
  'singer/songwriter', '2010s', '2020s', '2000s', 'female vocalist', 'male vocalist', 'composer', 'producer',
]);

const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `tzOffset` is the viewer's Date.getTimezoneOffset(), so days and hours are local. */
export function buildWrapped(
  allPlays: WPlay[],
  year: number,
  tzOffset: number,
  artistMeta: Map<string, ArtistMeta | null>,
  trackMeta: Map<string, TrackMeta | null>,
  /** Last.fm listeners by metaKey(artist); missing artists are left out of the underground figures. */
  pop: Map<string, ArtistPop> = new Map(),
  /** Each song's language where it has been asked, by metaKey(title, artist). */
  songLang: Map<string, string> = new Map()
): WrappedReport | null {
  const local = (iso: string) => Date.parse(iso) - tzOffset * 60_000;
  const plays = allPlays
    .map((p) => ({ ...p, t: local(p.played_at) }))
    .filter((p) => new Date(p.t).getUTCFullYear() === year)
    .sort((a, b) => a.t - b.t);
  if (!plays.length) return null;

  const track = (title: string, artist: string) => trackMeta.get(metaKey(title, artist)) ?? null;
  const preview = (title: string, artist: string) => track(title, artist)?.preview ?? null;

  // Songs, artists and albums, with the cover most often seen on each.
  type Agg = { plays: number; arts: Map<string, number> };
  const bump = <K>(m: Map<K, Agg>, k: K, art?: string | null) => {
    const a = m.get(k) ?? { plays: 0, arts: new Map() };
    a.plays++;
    if (art) a.arts.set(art, (a.arts.get(art) ?? 0) + 1);
    m.set(k, a);
  };
  const topArt = (a?: Agg) => (a ? [...a.arts].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '' : '');

  const songs = new Map<string, Agg & { title: string; artist: string }>();
  const songKeyOf = (p: Play) => `${flat(p.title)}\u0000${leadArtist(p.artist)}`;
  const artists = new Map<string, Agg & { name: string; first: number }>();
  const albums = new Map<string, Agg & { name: string; leads: Set<string>; lead: string; songs: Map<string, number> }>();
  const days = new Map<string, number>();
  const dayGap = new Map<string, Map<string, number>>();
  const hours = Array(24).fill(0) as number[];
  const songTimes = new Map<string, number[]>();
  const artistTimes = new Map<string, number[]>();
  const nightA = new Map<string, number>(), dayA = new Map<string, number>();
  const weekendA = new Map<string, number>(), weekdayA = new Map<string, number>();
  const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const parts = { morning: new Map<string, number>(), afternoon: new Map<string, number>(), evening: new Map<string, number>(), night: new Map<string, number>() };
  const threeAmSongs = new Map<string, number>();
  const weekdays = Array(7).fill(0) as number[];

  for (const p of plays) {
    const sk = songKeyOf(p);
    // Exports carry no artwork: the cover found for the song stands in.
    const art = p.album_art_url || track(p.title, p.artist)?.art || null;
    if (!songs.has(sk)) songs.set(sk, { plays: 0, arts: new Map(), title: p.title, artist: p.artist });
    bump(songs, sk, art);

    const lead = p.artist.split(/\s*(?:,|&)\s*/)[0].trim();
    const ak = lead.toLowerCase();
    if (!artists.has(ak)) artists.set(ak, { plays: 0, arts: new Map(), name: lead, first: p.t });
    bump(artists, ak, art);

    if (p.album) {
      // Per artist, so two different albums sharing a title stay apart;
      // soundtracks are merged back below.
      const bk = `${flat(p.album)}\u0000${ak}`;
      if (!albums.has(bk)) albums.set(bk, { plays: 0, arts: new Map(), name: p.album, leads: new Set(), lead, songs: new Map() });
      bump(albums, bk, art);
      const al = albums.get(bk)!;
      al.leads.add(ak);
      al.songs.set(sk, (al.songs.get(sk) ?? 0) + 1);
    }

    const day = dateOf(p.t);
    days.set(day, (days.get(day) ?? 0) + 1);
    const ds = dayGap.get(day) ?? new Map<string, number>();
    ds.set(sk, (ds.get(sk) ?? 0) + 1);
    dayGap.set(day, ds);
    const d = new Date(p.t);
    hours[d.getUTCHours()]++;
    songTimes.set(sk, [...(songTimes.get(sk) ?? []), p.t]);
    artistTimes.set(ak, [...(artistTimes.get(ak) ?? []), p.t]);
    const h = d.getUTCHours(), wd = d.getUTCDay();
    inc(parts[h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 22 ? 'evening' : 'night'], sk);
    if (h >= 2 && h < 4) inc(threeAmSongs, sk);
    if (h < 5) inc(nightA, ak); else if (h >= 9 && h < 18) inc(dayA, ak);
    inc(wd === 0 || wd === 6 ? weekendA : weekdayA, ak);
    weekdays[(d.getUTCDay() + 6) % 7]++;
  }

  const total = plays.length;
  const song = (sk: string): WSong => {
    const s = songs.get(sk)!;
    return { title: s.title, artist: s.artist, plays: s.plays, art: topArt(s) || track(s.title, s.artist)?.art || '', preview: preview(s.title, s.artist) };
  };
  const rankedSongs = [...songs.keys()].sort((a, b) => songs.get(b)!.plays - songs.get(a)!.plays);

  // Months: top artist and song by plays inside the month.
  const monthBuckets = Array.from({ length: 12 }, () => ({
    plays: 0, night: 0, days: new Set<string>(), artists: new Map<string, number>(), songs: new Map<string, number>(),
  }));
  for (const p of plays) {
    const m = monthBuckets[new Date(p.t).getUTCMonth()];
    m.plays++;
    if (new Date(p.t).getUTCHours() < 5) m.night++;
    m.days.add(dateOf(p.t));
    const ak = p.artist.split(/\s*(?:,|&)\s*/)[0].trim().toLowerCase();
    m.artists.set(ak, (m.artists.get(ak) ?? 0) + 1);
    const sk = songKeyOf(p);
    m.songs.set(sk, (m.songs.get(sk) ?? 0) + 1);
  }
  const best = <K>(m: Map<K, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
  const months: WMonth[] = monthBuckets.map((m, month) => {
    const ak = best(m.artists);
    const ranked = [...m.songs].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => ({ ...song(k), plays: n }));
    // Genre tags of the month's top artists, weighted by their plays that month.
    const tagW = new Map<string, number>();
    for (const [a, n] of [...m.artists].sort((x, y) => y[1] - x[1]).slice(0, 8)) {
      artistMeta.get(metaKey(artists.get(a)!.name))?.tags.forEach((t, i) => {
        if (!NOT_GENRES.has(t.toLowerCase())) tagW.set(t.toLowerCase(), (tagW.get(t.toLowerCase()) ?? 0) + n / (i + 1));
      });
    }
    return {
      month, plays: m.plays,
      artist: ak ? artists.get(ak)!.name : null,
      artistArt: ak ? topArt(artists.get(ak)) : '',
      song: ranked[0] ?? null,
      songs: ranked,
      newArtists: [...artists.values()].filter((a) => new Date(a.first).getUTCMonth() === month && new Date(a.first).getUTCFullYear() === year).length,
      nightShare: m.plays ? m.night / m.plays : 0,
      activeDays: m.days.size,
      tags: [...tagW].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t),
    };
  });

  const rankedArtists = [...artists.keys()].sort((a, b) => artists.get(b)!.plays - artists.get(a)!.plays);
  /** An artist's most played song this year. */
  const songOf = (ak: string): WSong => {
    const k = rankedSongs.find((x) => x.split('\u0000')[1] === ak) ?? rankedSongs.find((x) => songs.get(x)!.artist.toLowerCase().startsWith(ak))!;
    return song(k);
  };
  const topArtists: WArtist[] = rankedArtists.slice(0, 5).map((ak) => {
    const a = artists.get(ak)!;
    const own = rankedSongs.find((sk) => sk.split('\u0000')[1] === ak) ?? rankedSongs.find((sk) => songs.get(sk)!.artist.toLowerCase().startsWith(ak))!;
    return {
      name: a.name, plays: a.plays, share: a.plays / total, art: topArt(a),
      country: artistMeta.get(metaKey(a.name))?.country ?? null,
      firstPlayed: dateOf(a.first), topSong: song(own),
      monthsAtTop: months.filter((m) => m.artist?.toLowerCase() === ak).length,
    };
  });

  const peakDayOf = (sk: string) => {
    let date = '', n = 0;
    for (const [day, m] of dayGap) { const c = m.get(sk) ?? 0; if (c > n) { n = c; date = day; } }
    return { date, plays: n };
  };

  // A title shared by three or more artists is one multi-artist album.
  const byTitle = new Map<string, (typeof albums extends Map<string, infer V> ? V : never)[]>();
  for (const [k, al] of albums) byTitle.set(k.split('\u0000')[0], [...(byTitle.get(k.split('\u0000')[0]) ?? []), al]);
  const albumList = [...byTitle.values()].flatMap((group) => {
    if (group.length < 3) return group.map((al) => ({ ...al, various: false }));
    const merged = { ...group[0], plays: 0, arts: new Map<string, number>(), songs: new Map<string, number>(), various: true };
    for (const al of group) {
      merged.plays += al.plays;
      for (const [a, n] of al.arts) merged.arts.set(a, (merged.arts.get(a) ?? 0) + n);
      for (const [k, n] of al.songs) merged.songs.set(k, (merged.songs.get(k) ?? 0) + n);
    }
    return [merged];
  });
  const topAlbums: WAlbum[] = albumList.sort((a, b) => b.plays - a.plays).slice(0, 5).map((al) => {
    const sk = best(al.songs)!;
    const s = songs.get(sk)!;
    return {
      album: al.name,
      artist: al.various ? 'Various Artists' : al.lead,
      plays: al.plays, art: topArt(al), preview: preview(s.title, s.artist),
      song: { title: s.title, artist: s.artist },
    };
  });

  const [bigDay, bigN] = [...days].sort((a, b) => b[1] - a[1])[0];
  const bigSong = best(dayGap.get(bigDay)!)!;

  // Longest run of consecutive days with a play.
  const dayList = [...days.keys()].sort();
  let streak = { days: 1, from: dayList[0], to: dayList[0] }, run = 1, runFrom = dayList[0];
  for (let i = 1; i < dayList.length; i++) {
    const gap = (Date.parse(dayList[i]) - Date.parse(dayList[i - 1])) / DAY_MS;
    run = gap === 1 ? run + 1 : 1;
    if (run === 1) runFrom = dayList[i];
    if (run > streak.days) streak = { days: run, from: runFrom, to: dayList[i] };
  }

  // Sessions split on 30 minutes of silence; loops are back-to-back repeats.
  let session = { start: plays[0].t, end: plays[0].t, plays: 1 }, cur = { ...session };
  let loop = { sk: songKeyOf(plays[0]), count: 1, t: plays[0].t }, rep = { ...loop };
  for (let i = 1; i < plays.length; i++) {
    const p = plays[i];
    if (p.t - plays[i - 1].t > SESSION_GAP_MS) cur = { start: p.t, end: p.t, plays: 1 };
    else { cur.end = p.t; cur.plays++; }
    if (cur.end - cur.start > session.end - session.start) session = { ...cur };
    const sk = songKeyOf(p);
    rep = sk === rep.sk ? { ...rep, count: rep.count + 1 } : { sk, count: 1, t: p.t };
    if (rep.count > loop.count) loop = { ...rep };
  }

  // Origins and genres, weighted by plays of the lead artist.
  const byCountry = new Map<string, { plays: number; artists: Map<string, number> }>();
  const genreW = new Map<string, number>();
  let known = 0;
  for (const ak of rankedArtists) {
    const a = artists.get(ak)!;
    const meta = artistMeta.get(metaKey(a.name));
    if (meta?.country) {
      known += a.plays;
      const c = byCountry.get(meta.country) ?? { plays: 0, artists: new Map() };
      c.plays += a.plays;
      c.artists.set(a.name, a.plays);
      byCountry.set(meta.country, c);
    }
    meta?.tags.forEach((tag, i) => {
      const g = tag.toLowerCase();
      if (!NOT_GENRES.has(g)) genreW.set(g, (genreW.get(g) ?? 0) + a.plays / (i + 1));
    });
  }
  const countries = [...byCountry].sort((a, b) => b[1].plays - a[1].plays).map(([code, c]) => ({
    code, plays: c.plays, share: c.plays / Math.max(known, 1),
    artists: [...c.artists].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n),
  }));
  const gTotal = [...genreW.values()].reduce((s, v) => s + v, 0) || 1;
  const genres = [...genreW].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, w]) => ({ name, share: w / gTotal }));

  // Release years of the songs played, weighted by plays.
  const dated: { sk: string; year: number; plays: number }[] = [];
  for (const sk of rankedSongs) {
    const s = songs.get(sk)!;
    const y = track(s.title, s.artist)?.year;
    if (y && y > 1900 && y <= year) dated.push({ sk, year: y, plays: s.plays });
  }
  let age: WrappedReport['age'] = null;
  if (dated.length >= 20) {
    const w = dated.flatMap((d) => Array(d.plays).fill(d.year) as number[]).sort((a, b) => a - b);
    const oldest = dated.reduce((a, b) => (b.year < a.year ? b : a));
    age = {
      medianYear: w[Math.floor(w.length / 2)],
      oldest: { ...song(oldest.sk), year: oldest.year },
      newestShare: w.filter((y) => y === year).length / w.length,
      known: w.length / total,
    };
  }

  // Artists first heard in the last third of the span who became regulars.
  const first = plays[0].t, last = plays[plays.length - 1].t;
  const lateFrom = first + (last - first) * (2 / 3);
  const discoveries = rankedArtists
    .map((ak) => artists.get(ak)!)
    .filter((a) => a.first >= lateFrom && a.plays >= 15)
    .slice(0, 4)
    .map((a) => ({ name: a.name, firstPlayed: dateOf(a.first), plays: a.plays, art: topArt(a), song: songOf(a.name.toLowerCase()) }));

  // Moments across days and years. Days turn at 5 AM, so 2 AM belongs to the
  // night before.
  const moments = () => {
    const dayOf = (t: number) => dateOf(t - 5 * 3600_000);
    const firsts = new Map<string, string>(), lasts = new Map<string, string>();
    for (const p of plays) {
      const d = dayOf(p.t);
      if (!firsts.has(d)) firsts.set(d, songKeyOf(p));
      lasts.set(d, songKeyOf(p));
    }
    const tally = (m: Map<string, string>) => {
      const c = new Map<string, number>();
      m.forEach((k) => inc(c, k));
      const k = best(c);
      return k && c.get(k)! >= 3 ? { k, n: c.get(k)! } : null;
    };
    const w = tally(firsts), g = tally(lasts);
    const sun = new Map<string, number>();
    for (const p of plays) if (new Date(p.t).getUTCDay() === 0) inc(sun, songKeyOf(p));
    const sunK = best(sun);
    const peakH = hours.indexOf(Math.max(...hours));
    const peakSongs = new Map<string, number>();
    for (const p of plays) if (new Date(p.t).getUTCHours() === peakH) inc(peakSongs, songKeyOf(p));
    const peakK = best(peakSongs);

    // Every year on record, for relationships that outlast this one.
    const all = allPlays.map((p) => ({ ...p, t: local(p.played_at) }));
    const leadOf = (a: string) => a.split(/\s*(?:,|&)\s*/)[0].trim().toLowerCase();
    const firstEver = new Map<string, number>();
    for (const p of all) {
      const ak = leadOf(p.artist);
      if (!firstEver.has(ak) || p.t < firstEver.get(ak)!) firstEver.set(ak, p.t);
    }
    const lifetime = new Map<string, number>();
    for (const p of all) inc(lifetime, leadOf(p.artist));
    const loyal = rankedArtists.slice(0, 15).filter((ak) => artists.get(ak)!.plays >= 50)
      .sort((a, b) => firstEver.get(a)! - firstEver.get(b)!)[0];
    const longest = loyal && new Date(firstEver.get(loyal)!).getUTCFullYear() < year ? {
      name: artists.get(loyal)!.name, since: dateOf(firstEver.get(loyal)!),
      years: year - new Date(firstEver.get(loyal)!).getUTCFullYear() + 1,
      plays: lifetime.get(loyal)!, art: topArt(artists.get(loyal)), song: songOf(loyal),
    } : null;

    // A song loved in an earlier year, silent for months, played again now.
    const yearStart = Date.UTC(year, 0, 1);
    const before = new Map<string, number[]>();
    for (const p of all) if (p.t < yearStart) {
      const k = songKeyOf(p);
      before.set(k, [...(before.get(k) ?? []), p.t]);
    }
    let backAgain: WInsights['backAgain'] = null;
    for (const [k, ts] of songTimes) {
      const past = before.get(k);
      if (!past || past.length < 10) continue;
      const lastPast = Math.max(...past);
      const back = ts.find((t) => t > lastPast)!;
      const gapDays = Math.floor((back - lastPast) / DAY_MS);
      if (gapDays < 120) continue;
      const byYear = new Map<number, number>();
      past.forEach((t) => byYear.set(new Date(t).getUTCFullYear(), (byYear.get(new Date(t).getUTCFullYear()) ?? 0) + 1));
      const [lovedIn, lovedPlays] = [...byYear].sort((a, b) => b[1] - a[1])[0];
      if (!backAgain || lovedPlays > backAgain.lovedPlays) backAgain = { ...song(k), lovedIn, lovedPlays, gapDays, back: dateOf(back) };
    }

    // Last year against this one.
    const lastYear = new Map<string, number>();
    for (const p of all) if (new Date(p.t).getUTCFullYear() === year - 1) inc(lastYear, leadOf(p.artist));
    const lastRank = [...lastYear].sort((a, b) => b[1] - a[1]);
    let driftedApart: WInsights['driftedApart'] = null;
    if (lastRank.length > 20) {
      const gone = lastRank.slice(0, 5).find(([ak, n]) => (artists.get(ak)?.plays ?? 0) < n * 0.3);
      if (gone) {
        const [ak, n] = gone;
        const anyName = all.find((p) => leadOf(p.artist) === ak)!;
        const lastYearSong = new Map<string, number>();
        for (const p of all) if (leadOf(p.artist) === ak && new Date(p.t).getUTCFullYear() === year - 1) inc(lastYearSong, songKeyOf(p));
        const sk = best(lastYearSong)!;
        const sample = all.find((p) => songKeyOf(p) === sk)!;
        driftedApart = {
          name: artists.get(ak)?.name ?? anyName.artist.split(/\s*(?:,|&)\s*/)[0],
          art: artists.get(ak) ? topArt(artists.get(ak)) : (sample.album_art_url ?? ''),
          lastYear: n, rankLastYear: lastRank.findIndex(([x]) => x === ak) + 1,
          thisYear: artists.get(ak)?.plays ?? 0,
          song: { title: sample.title, artist: sample.artist, plays: n, art: sample.album_art_url ?? '', preview: preview(sample.title, sample.artist) },
        };
      }
    }
    const newLoves = lastRank.length > 20
      ? rankedArtists.slice(0, 5).filter((ak) => !lastYear.has(ak)).map((ak) => ({ name: artists.get(ak)!.name, art: topArt(artists.get(ak)), plays: artists.get(ak)!.plays }))
      : [];

    // The week with the most of its listening after midnight.
    const weeks = new Map<string, { plays: number; night: number; songs: Map<string, number> }>();
    for (const p of plays) {
      const d = new Date(p.t);
      const monday = dateOf(p.t - ((d.getUTCDay() + 6) % 7) * DAY_MS);
      const wk = weeks.get(monday) ?? { plays: 0, night: 0, songs: new Map() };
      wk.plays++;
      if (d.getUTCHours() < 5) { wk.night++; inc(wk.songs, songKeyOf(p)); }
      weeks.set(monday, wk);
    }
    const heavy = [...weeks].filter(([, wk]) => wk.plays >= 60).sort((a, b) => b[1].night / b[1].plays - a[1].night / a[1].plays)[0];
    const longNights = heavy && heavy[1].night / heavy[1].plays >= 0.3
      ? { weekOf: heavy[0], plays: heavy[1].plays, nightShare: heavy[1].night / heavy[1].plays, song: { ...song(best(heavy[1].songs)!), plays: heavy[1].songs.get(best(heavy[1].songs)!)! } }
      : null;

    // Exploring versus returning: each play is new if it is the first listen
    // of that song in the whole history.
    const firstSong = new Map<string, number>();
    for (const p of all) {
      const k = songKeyOf(p);
      if (!firstSong.has(k) || p.t < firstSong.get(k)!) firstSong.set(k, p.t);
    }
    const wk = new Map<string, { plays: number; fresh: number; freshSongs: Map<string, number>; songs: Map<string, number> }>();
    for (const p of plays) {
      const d = new Date(p.t);
      const monday = dateOf(p.t - ((d.getUTCDay() + 6) % 7) * DAY_MS);
      const e = wk.get(monday) ?? { plays: 0, fresh: 0, freshSongs: new Map(), songs: new Map() };
      const k = songKeyOf(p);
      e.plays++;
      inc(e.songs, k);
      if (firstSong.get(k) === p.t) { e.fresh++; inc(e.freshSongs, k); }
      wk.set(monday, e);
    }
    // The weeks around the start of scrobbling look like exploring only because
    // other apps began being recorded; they are left out.
    const lfStart = Math.min(...all.filter((p) => p.source === 'lastfm').map((p) => p.t));
    const switching = (monday: string) => Math.abs(Date.parse(monday) - lfStart) < 21 * DAY_MS;
    const weekList = [...wk].filter(([m, e]) => e.plays >= 20 && !switching(m)).sort((a, b) => a[0].localeCompare(b[0]));
    let modes: WInsights['modes'] = null;
    if (weekList.length >= 8) {
      const nov = weekList.map(([, e]) => e.fresh / e.plays);
      const median = [...nov].sort((a, b) => a - b)[Math.floor(nov.length / 2)];
      const ex = weekList.reduce((a, b) => (b[1].fresh / b[1].plays > a[1].fresh / a[1].plays ? b : a));
      let run: [number, number] = [0, -1], cur = -1;
      nov.forEach((n, i) => {
        if (n < median * 0.6) { if (cur < 0) cur = i; if (i - cur > run[1] - run[0]) run = [cur, i]; } else cur = -1;
      });
      const stretch = run[1] - run[0] + 1;
      const comfortSongs = new Map<string, number>();
      for (let i = run[0]; i <= run[1]; i++) weekList[i][1].songs.forEach((n, k) => comfortSongs.set(k, (comfortSongs.get(k) ?? 0) + n));
      const exSong = best(ex[1].freshSongs);
      modes = {
        weeks: weekList.map(([weekOf, e]) => ({ weekOf, novelty: e.fresh / e.plays, plays: e.plays })),
        explore: exSong ? { weekOf: ex[0], novelty: ex[1].fresh / ex[1].plays, song: song(exSong) } : null,
        comfort: stretch >= 2 ? {
          from: weekList[run[0]][0], to: dateOf(Date.parse(weekList[run[1]][0]) + 6 * DAY_MS), weeks: stretch,
          song: { ...song(best(comfortSongs)!), plays: comfortSongs.get(best(comfortSongs)!)! },
        } : null,
      };
    }

    // Personal nostalgia: plays of songs first heard before this year.
    let goingBack: WInsights['goingBack'] = null;
    if (all.some((p) => p.t < yearStart)) {
      for (let m = 0; m < 12; m++) {
        const inMonth = plays.filter((p) => new Date(p.t).getUTCMonth() === m);
        if (inMonth.length < 100) continue;
        const old = new Map<string, number>();
        let n = 0;
        for (const p of inMonth) {
          const k = songKeyOf(p);
          if (firstSong.get(k)! < yearStart) { n++; inc(old, k); }
        }
        const share = n / inMonth.length;
        if (!goingBack || share > goingBack.share) {
          const k = best(old);
          if (k) goingBack = { month: m, share, song: { ...song(k), plays: old.get(k)! }, since: new Date(firstSong.get(k)!).getUTCFullYear() };
        }
      }
    }

    return {
      modes, goingBack,
      wakeUp: w ? { ...song(w.k), days: w.n } : null,
      goodnight: g ? { ...song(g.k), nights: g.n } : null,
      sunday: sunK ? { ...song(sunK), plays: sun.get(sunK)! } : null,
      longest, backAgain, driftedApart, newLoves, longNights,
      peakHourSong: peakK ? { ...song(peakK), plays: peakSongs.get(peakK)! } : null,
    };
  };

  // Things the totals hide.
  const songList = [...songTimes];
  const constantK = songList
    .map(([k, ts]) => [k, new Set(ts.map((t) => new Date(t).getUTCMonth())).size] as const)
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1] || songs.get(b[0])!.plays - songs.get(a[0])!.plays)[0];
  let binge: WInsights['binge'] = null;
  for (const [k, ts] of songList) {
    const perDay = new Map<string, number>();
    ts.forEach((t) => inc(perDay, dateOf(t)));
    const [d, n] = [...perDay].sort((a, b) => b[1] - a[1])[0];
    if (n >= 8 && ts.length - n <= 2 && (!binge || n > binge.dayPlays)) binge = { ...song(k), date: d, dayPlays: n };
  }
  let comeback: WInsights['comeback'] = null;
  for (const [k, ts] of songList) {
    if (ts.length < 5) continue;
    for (let i = 1; i < ts.length; i++) {
      const gap = Math.floor((ts[i] - ts[i - 1]) / DAY_MS);
      if (gap >= 30 && (!comeback || gap > comeback.gapDays)) comeback = { ...song(k), gapDays: gap, back: dateOf(ts[i]) };
    }
  }
  let fastest: WInsights['fastest'] = null;
  for (const [ak, ts] of artistTimes) {
    if (ts.length < 50) continue;
    const days = Math.max(1, Math.ceil((ts[49] - ts[0]) / DAY_MS));
    if (!fastest || days < fastest.days) fastest = { name: artists.get(ak)!.name, days, reached: dateOf(ts[49]), art: topArt(artists.get(ak)), song: songOf(ak) };
  }
  const nameArt = (ak?: string) => (ak ? { n: artists.get(ak)!.name, a: topArt(artists.get(ak)) } : null);
  // The artist a slice of time leans on most compared with the whole year,
  // not just the biggest artist again: their share there over their overall share.
  const leans = (slice: Map<string, number>, min: number) => {
    const sliceTotal = [...slice.values()].reduce((s, n) => s + n, 0) || 1;
    let pick: string | undefined, score = 1.4;
    for (const [ak, n] of slice) {
      if (n < min) continue;
      const lift = n / sliceTotal / (artists.get(ak)!.plays / total);
      if (lift > score) { score = lift; pick = ak; }
    }
    return pick ? { ...nameArt(pick)!, k: pick } : null;
  };
  const nTop = leans(nightA, 25), dTop = leans(dayA, 40);
  const weTop = leans(weekendA, 30), wdTop = leans(weekdayA, 40);
  const deeper = () => {
    const langs = languagesOf(plays, artists, artistMeta, total, pop, songLang);
    const knownLang = langs.reduce((n, l) => n + l.plays, 0);
    const others = langs.filter((l) => l.name !== 'English');
    const otherPlays = others.reduce((n, l) => n + l.plays, 0);
    const beyond = others.length && knownLang ? { plays: otherPlays, share: otherPlays / knownLang, languages: others.length } : null;
    const lat = langs.filter((l) => l.name === 'Spanish & Latin' || l.name === 'Portuguese');
    const latPlays = lat.reduce((n, l) => n + l.plays, 0);
    const latArtists = new Map<string, number>();
    for (const l of lat) for (const [a, n] of l.byArtist) latArtists.set(a, (latArtists.get(a) ?? 0) + n);
    const latTop = [...latArtists].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a]) => a);
    const latin = latPlays >= 60 && latPlays / knownLang >= 0.02 && latTop[0] ? {
      plays: latPlays, share: latPlays / knownLang, artists: latTop,
      art: topArt(artists.get(latTop[0].toLowerCase())), song: songOf(latTop[0].toLowerCase()),
    } : null;

    // Underground: each lead artist's Last.fm listeners, weighted by plays.
    const lis = (ak: string) => pop.get(metaKey(artists.get(ak)!.name))?.l;
    let knownP = 0, smallP = 0, giantP = 0, smallArtists = 0;
    for (const ak of rankedArtists) {
      const n = lis(ak), a = artists.get(ak)!;
      if (n === undefined) continue;
      knownP += a.plays;
      if (n < SMALL_ARTIST) { smallP += a.plays; smallArtists++; }
      if (n >= GIANT_ARTIST) giantP += a.plays;
    }
    const small = (ak: string): WSmall => ({ name: artists.get(ak)!.name, listeners: lis(ak)!, plays: artists.get(ak)!.plays, art: topArt(artists.get(ak)), song: songOf(ak) });
    // A name like "Move (feat. X)" is a song title saved as an artist, not a small artist.
    const real = (ak: string) => !/\b(feat|ft)\.|[()[\]]/i.test(artists.get(ak)!.name);
    const champK = rankedArtists.find((ak) => real(ak) && (lis(ak) ?? Infinity) < SMALL_ARTIST && artists.get(ak)!.plays >= 20);
    const rareK = rankedArtists.filter((ak) => real(ak) && artists.get(ak)!.plays >= 10 && lis(ak) !== undefined && lis(ak)! > 0)
      .sort((a, b) => lis(a)! - lis(b)!)[0];
    // The longest back-to-back repeat of a song by a small artist.
    let hidden: { sk: string; count: number; t: number } | null = null;
    for (let i = 0, run = 1; i < plays.length; i++) {
      const sk = songKeyOf(plays[i]);
      run = i > 0 && songKeyOf(plays[i - 1]) === sk ? run + 1 : 1;
      const ak = sk.split('\u0000')[1];
      const n = artists.has(ak) ? lis(ak) : undefined;
      // The year's own loop already has its page; the hidden loop must be another.
      if (n !== undefined && n < HIDDEN_ARTIST && sk !== loop.sk && run > (hidden?.count ?? 3)) hidden = { sk, count: run, t: plays[i - run + 1].t };
    }
    const underground = knownP >= total * 0.4 ? {
      share: smallP / knownP, giants: giantP / knownP, known: knownP / total, smallArtists,
      champion: champK ? small(champK) : null,
      rarest: rareK && rareK !== champK ? small(rareK) : null,
      loop: hidden ? { ...song(hidden.sk), count: hidden.count, date: dateOf(hidden.t), listeners: lis(hidden.sk.split('\u0000')[1])! } : null,
    } : null;

    // Discovery: a play is new when it is the song's first listen in the
    // whole history. The first month on record and the weeks around the start
    // of scrobbling look new only because recording began, so they are left out.
    const history = allPlays.map((p) => ({ k: songKeyOf(p), t: local(p.played_at), lastfm: p.source === 'lastfm' }));
    const firstEver = new Map<string, number>(), everCount = new Map<string, number>();
    let origin = Infinity, lfStart = Infinity;
    for (const h of history) {
      inc(everCount, h.k);
      if (!firstEver.has(h.k) || h.t < firstEver.get(h.k)!) firstEver.set(h.k, h.t);
      if (h.t < origin) origin = h.t;
      if (h.lastfm && h.t < lfStart) lfStart = h.t;
    }
    const settled = (t: number) => t - origin > 30 * DAY_MS && Math.abs(t - lfStart) > 21 * DAY_MS;
    const fresh = (p: { t: number }, k: string) => firstEver.get(k) === p.t && settled(p.t);
    // Artists the same way: first ever play of the lead artist.
    const artistFirst = new Map<string, number>(), artistEver = new Map<string, number>();
    for (const p of allPlays) {
      const ak = p.artist.split(/\s*(?:,|&)\s*/)[0].trim().toLowerCase(), t = local(p.played_at);
      inc(artistEver, ak);
      if (!artistFirst.has(ak) || t < artistFirst.get(ak)!) artistFirst.set(ak, t);
    }
    const hourAll = Array(24).fill(0) as number[], hourNew = Array(24).fill(0) as number[];
    type Sit = { start: number; met: { ak: string; sk: string }[] };
    const sits: Sit[] = [];
    const dayMet = new Map<string, { ak: string; sk: string }[]>();
    plays.forEach((p, i) => {
      const k = songKeyOf(p), h = new Date(p.t).getUTCHours();
      hourAll[h]++;
      if (fresh(p, k)) hourNew[h]++;
      if (i === 0 || p.t - plays[i - 1].t > SESSION_GAP_MS) sits.push({ start: p.t, met: [] });
      const ak = p.artist.split(/\s*(?:,|&)\s*/)[0].trim().toLowerCase();
      if (artistFirst.get(ak) === p.t && settled(p.t)) {
        sits[sits.length - 1].met.push({ ak, sk: k });
        dayMet.set(dateOf(p.t), [...(dayMet.get(dateOf(p.t)) ?? []), { ak, sk: k }]);
      }
    });
    const top = sits.sort((a, b) => b.met.length - a.met.length)[0];
    const lasting = (m: { ak: string }[]) => [...m].sort((a, b) => artistEver.get(b.ak)! - artistEver.get(a.ak)!);
    const spree = top && top.met.length >= 5 ? {
      date: dateOf(top.start), start: new Date(top.start).toISOString(), count: top.met.length,
      songs: top.met.slice(0, 12).map((m) => song(m.sk)),
      keepers: lasting(top.met).filter((m) => artistEver.get(m.ak)! >= 10).slice(0, 4).map((m) => songOf(m.ak)),
      gone: top.met.filter((m) => artistEver.get(m.ak) === 1).length,
    } : null;
    const bigDay = [...dayMet].sort((a, b) => b[1].length - a[1].length)[0];
    const discoveryDay = bigDay && bigDay[1].length >= 5
      ? { date: bigDay[0], count: bigDay[1].length, song: songOf(lasting(bigDay[1])[0].ak) } : null;
    const enough = Math.max(50, total * 0.02);
    const hr = hourAll.map((n, h) => ({ h, n, share: n >= enough ? hourNew[h] / n : -1 })).sort((a, b) => b.share - a.share)[0];
    const discoveryHour = hr && hr.share > 0 ? { hour: hr.h, share: hr.share, count: hourNew[hr.h] } : null;
    return { beyond, latin, underground, spree, discoveryDay, discoveryHour };
  };

  const insights: WInsights = {
    constant: constantK ? { ...song(constantK[0]), months: constantK[1] } : null,
    binge,
    comeback,
    fastest,
    night: nTop && dTop && nTop.n !== dTop.n ? { night: nTop.n, nightArt: nTop.a, day: dTop.n, dayArt: dTop.a, nightSong: songOf(nTop.k), daySong: songOf(dTop.k) } : null,
    weekend: weTop && wdTop && weTop.n !== wdTop.n ? { weekend: weTop.n, weekendArt: weTop.a, weekday: wdTop.n, weekdayArt: wdTop.a } : null,
    rotation: [...dayGap.values()].reduce((s, m) => s + m.size, 0) / dayGap.size,
    topTenShare: rankedArtists.slice(0, 10).reduce((s, k) => s + artists.get(k)!.plays, 0) / total,
    // Each part of the day gets its own song: the top one not already used.
    dayparts: (() => {
      const used = new Set<string>();
      return (['morning', 'afternoon', 'evening', 'night'] as const).flatMap((part) => {
        const k = [...parts[part]].sort((a, b) => b[1] - a[1]).find(([x]) => !used.has(x))?.[0];
        if (!k) return [];
        used.add(k);
        return [{ part, song: { ...song(k), plays: parts[part].get(k)! } }];
      });
    })(),
    threeAm: (() => {
      const k = best(threeAmSongs);
      return k && threeAmSongs.get(k)! >= 3 ? { ...song(k), nightPlays: threeAmSongs.get(k)! } : null;
    })(),
    explorer: { once: [...songs.values()].filter((x) => x.plays === 1).length, firstListenShare: songs.size / total },
    languages: languagesOf(plays, artists, artistMeta, total, pop, songLang).map((l) => ({ name: l.name, share: l.share, plays: l.plays, artists: l.artists, song: l.artists[0] ? songOf(l.artists[0].toLowerCase()) : null })),
    ...deeper(),
    ...moments(),
  };

  const nightShare = (hours[0] + hours[1] + hours[2] + hours[3] + hours[4]) / total;
  const peakHour = hours.indexOf(Math.max(...hours));
  const topShare = topArtists[0].share;
  // Each archetype is scored against its own bar; the year gets the one it
  // clears by the most, so a single long loop no longer decides every year.
  const ug = insights.underground, bey = insights.beyond, sp = insights.spree;
  const p = (x: number) => `${Math.round(x * 100)}%`;
  const fmt = (n: number) => n.toLocaleString('en-US');
  const loyal = insights.longest;
  const archetypes: { key: string; name: string; score: number; line: string }[] = [
    { key: 'prowler', name: 'The Midnight Prowler', score: nightShare / 0.2,
      line: `${p(nightShare)} of your plays happened between midnight and 5 AM. The city slept; you did not.` },
    { key: 'loop', name: 'The Repeat Offender', score: loop.count / 25,
      line: `You once played one song ${loop.count} times in a row. When something lands, you stay with it.` },
    { key: 'devotee', name: 'The Devotee', score: topShare / 0.12,
      line: `${topArtists[0].name} took ${p(topShare)} of your year. Some people have a favourite; you have a person.` },
    { key: 'explorer', name: 'The Explorer', score: (artists.size / total) / 0.08,
      line: `${fmt(artists.size)} artists in ${fmt(total)} plays. You kept looking.` },
    ...(ug ? [{ key: 'digger', name: 'The Crate Digger', score: ug.share / 0.22,
      line: `${p(ug.share)} of your listening went to artists most people have not found yet. You got there first.` }] : []),
    ...(bey ? [{ key: 'globe', name: 'The Globetrotter', score: bey.share / 0.15,
      line: `${p(bey.share)} of your year came from outside the English-speaking world. Your ears do not need a passport.` }] : []),
    ...(sp ? [{ key: 'scout', name: 'The Scout', score: sp.count / 18,
      line: `On one night you met ${sp.count} artists you had never heard before. You go looking.` }] : []),
    ...(loyal ? [{ key: 'keeper', name: 'The Keeper', score: loyal.years / 4,
      line: `${loyal.name} has been with you for ${loyal.years} years. You do not let go of what matters.` }] : []),
    { key: 'rhythm', name: 'The Daily Ritual', score: (days.size / 365) / 0.95,
      line: `Music on ${days.size} days of the year. It is part of how you live.` },
  ];
  const personality = archetypes.reduce((a, b) => (b.score > a.score ? b : a));

  const firstS = songKeyOf(plays[0]);
  return {
    year,
    span: { first: dateOf(first), last: dateOf(last), days: Math.round((last - first) / DAY_MS) + 1 },
    totals: { plays: total, minutes: Math.round(total * MINUTES_PER_PLAY), songs: songs.size, artists: artists.size, albums: albumList.length, activeDays: days.size },
    firstPlay: { ...song(firstS), at: new Date(plays[0].t).toISOString() },
    lastPlay: { ...song(songKeyOf(plays[plays.length - 1])), at: new Date(plays[plays.length - 1].t).toISOString() },
    topArtists,
    topSongs: rankedSongs.slice(0, 5).map((sk) => ({ ...song(sk), peakDay: peakDayOf(sk) })),
    topAlbums,
    months,
    biggestDay: { date: bigDay, plays: bigN, song: { ...song(bigSong), plays: dayGap.get(bigDay)!.get(bigSong)! } },
    longestSession: {
      start: new Date(session.start).toISOString(), end: new Date(session.end).toISOString(),
      minutes: Math.round((session.end - session.start) / 60_000 + MINUTES_PER_PLAY), plays: session.plays,
    },
    streak,
    clock: { hours, weekdays, peakHour, nightShare },
    loop: { ...song(loop.sk), count: loop.count, date: dateOf(loop.t) },
    countries,
    originKnownShare: known / total,
    genres,
    age,
    discoveries,
    insights,
    personality: { key: personality.key, name: personality.name, line: personality.line },
    pool: rankedArtists.slice(0, 40).flatMap((ak) =>
      rankedSongs.filter((x) => x.split('\u0000')[1] === ak || songs.get(x)!.artist.toLowerCase().startsWith(ak)).slice(0, 4).map((x) => song(x))),
  };
}

/** Songs whose clip or cover the report shows, for fetching before it is built. */
export function featuredTracks(allPlays: WPlay[], year: number, tzOffset: number): { title: string; artist: string }[] {
  const report = buildWrapped(allPlays, year, tzOffset, new Map(), new Map());
  if (!report) return [];
  const out = [
    report.firstPlay, report.loop, report.biggestDay.song,
    ...report.topSongs, ...report.topArtists.map((a) => a.topSong), ...report.topAlbums.map((a) => a.song),
    ...report.months.flatMap((m) => (m.song ? [m.song] : [])),
    ...[report.insights.constant, report.insights.binge, report.insights.comeback, report.insights.threeAm].flatMap((x) => (x ? [x] : [])),
    ...report.insights.dayparts.map((d) => d.song),
    ...[report.insights.wakeUp, report.insights.goodnight, report.insights.sunday, report.insights.backAgain, report.insights.peakHourSong,
      report.insights.longest?.song, report.insights.driftedApart?.song, report.insights.longNights?.song, report.insights.fastest?.song,
      report.insights.night?.nightSong, report.insights.night?.daySong, report.insights.goingBack?.song,
      report.insights.modes?.explore?.song, report.insights.modes?.comfort?.song].flatMap((x) => (x ? [x] : [])),
    ...report.months.flatMap((m) => m.songs),
    ...report.discoveries.map((d) => d.song),
    ...report.insights.languages.flatMap((l) => (l.song ? [l.song] : [])),
    ...report.pool,
  ];
  const seen = new Set<string>();
  return out.filter((s) => {
    const k = metaKey(s.title, s.artist);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map(({ title, artist }) => ({ title, artist }));
}

// Tags and countries that mean an artist may sing in something other than English.
const MAYBE_OTHER = /^(k-?pop|korean|j-?pop|japanese|anime|c-?pop|mandopop|indian|india|hindi|bollywood|tamil|kollywood|telugu|punjabi|malayalam|latin|reggaeton|spanish|brazilian|russian|french|german|italian|arabic|turkish|armenia|soundtrack)/;
const ENGLISH_COUNTRIES = new Set(['US', 'GB', 'CA', 'AU', 'IE', 'NZ', 'NO', 'SE', 'DK', 'NL', 'FI']);

/** A year's songs worth asking the language of, most played first: those by artists who may not sing in English. */
export function languageCandidates(
  allPlays: WPlay[], year: number, tzOffset: number, pop: Map<string, ArtistPop>, artistMeta: Map<string, ArtistMeta | null>, limit = 250
) {
  const songs = new Map<string, { title: string; artist: string; album: string | null; n: number }>();
  for (const p of allPlays) {
    if (new Date(Date.parse(p.played_at) - tzOffset * 60_000).getUTCFullYear() !== year) continue;
    const k = metaKey(p.title, p.artist);
    const e = songs.get(k) ?? { title: p.title, artist: p.artist, album: p.album ?? null, n: 0 };
    e.n++;
    songs.set(k, e);
  }
  const maybe = (artist: string) => {
    const lead = artist.split(/\s*(?:,|&)\s*/)[0].trim();
    const country = artistMeta.get(metaKey(lead))?.country;
    return (pop.get(metaKey(lead))?.tags ?? []).some((t) => MAYBE_OTHER.test(t)) || (!!country && !ENGLISH_COUNTRIES.has(country));
  };
  return [...songs.values()].filter((x) => maybe(x.artist)).sort((a, b) => b.n - a.n).slice(0, limit)
    .map(({ title, artist, album }) => ({ title, artist, album }));
}

/** Lead artists of a year by plays, for fetching listener counts before the report is built. */
export function yearArtists(allPlays: WPlay[], year: number, tzOffset: number): string[] {
  const n = new Map<string, number>();
  for (const p of allPlays) {
    if (new Date(Date.parse(p.played_at) - tzOffset * 60_000).getUTCFullYear() !== year) continue;
    const lead = p.artist.split(/\s*(?:,|&)\s*/)[0].trim();
    n.set(lead, (n.get(lead) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([a]) => a);
}

/**
 * Where a year's era names are kept. Keyed by each month's top artist, not by
 * play counts, so names prepared ahead of time still fit when the year opens.
 */
export function eraKey(r: WrappedReport): string {
  return metaKey('era', String(r.year), r.months.map((m) => m.artist ?? '-').join(','));
}

/** Songs the cinematic cut shows as video, most important first. */
export function cinematicSongs(r: WrappedReport): { title: string; artist: string }[] {
  // Every song the film can play, in the order it plays them, so the songs
  // a scene switches to get a video too; the earliest come first when the
  // YouTube quota runs short.
  const ins = r.insights;
  const out = [
    ...r.topSongs, r.firstPlay, ...r.topArtists.map((a) => a.topSong), r.loop,
    ...r.months.flatMap((m) => (m.song ? [m.song, ...m.songs] : m.songs)),
    ...[ins.threeAm, ins.constant, r.biggestDay.song, r.lastPlay].flatMap((x) => (x ? [x] : [])),
    ...r.topAlbums.map((a) => a.song),
    ...ins.languages.flatMap((l) => (l.song ? [l.song] : [])),
    ...[ins.latin?.song, ins.underground?.champion?.song, ins.underground?.rarest?.song, ins.underground?.loop].flatMap((x) => (x ? [x] : [])),
    ...(ins.spree?.keepers ?? []),
    ...r.pool,
  ];
  const seen = new Set<string>();
  return out.filter((x) => !seen.has(metaKey(x.title, x.artist)) && !!seen.add(metaKey(x.title, x.artist)))
    .map(({ title, artist }) => ({ title, artist }));
}

// Language of a play: the title's script first (Cyrillic, Hangul, kana...),
// then the lead artist's home country. Unknown origins count as unknown.
const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Cyrillic}/u, 'Russian & Cyrillic'], [/\p{Script=Hangul}/u, 'Korean'],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'Japanese'], [/\p{Script=Devanagari}/u, 'Hindi'],
  [/\p{Script=Tamil}/u, 'Tamil'], [/\p{Script=Arabic}/u, 'Arabic'],
];
const COUNTRY_LANG: Record<string, string> = {
  US: 'English', GB: 'English', CA: 'English', AU: 'English', IE: 'English', NZ: 'English', NO: 'English', SE: 'English',
  PR: 'Spanish & Latin', ES: 'Spanish & Latin', MX: 'Spanish & Latin', CO: 'Spanish & Latin', AR: 'Spanish & Latin', CL: 'Spanish & Latin', VE: 'Spanish & Latin', PE: 'Spanish & Latin', DO: 'Spanish & Latin', UY: 'Spanish & Latin',
  BR: 'Portuguese', PT: 'Portuguese', FR: 'French', DE: 'German', IT: 'Italian', IN: 'Indian languages',
  RU: 'Russian & Cyrillic', BY: 'Russian & Cyrillic', UA: 'Russian & Cyrillic', AM: 'Russian & Cyrillic',
};

// Last.fm tags that name a language or a scene sung in one, checked in order.
const TAG_LANG: [RegExp, string][] = [
  // Korean, Japanese and Chinese come only from a title's script or a
  // song's own answer: those artists' tags cover their English songs too.
  [/^(tamil|kollywood)/, 'Tamil'], [/^(telugu|tollywood)/, 'Telugu'], [/^(punjabi|bhangra)/, 'Punjabi'],
  [/^(malayalam)/, 'Malayalam'], [/^(hindi|bollywood|filmi|indian)$/, 'Indian languages'],
  [/^(brazilian|mpb|sertanejo|funk carioca|bossa nova|portuguese|pagode)/, 'Portuguese'],
  [/^(latin|reggaeton|spanish|urbano|bachata|salsa|cumbia|corridos|regional mexican|latin pop|latin trap|musica mexicana|flamenco|dembow)/, 'Spanish & Latin'],
  [/^(russian|russki)/, 'Russian & Cyrillic'], [/^(french( pop| rap| hip-hop)?|chanson( francaise)?|variete francaise|rap francais)$/, 'French'],
  [/^(german( pop| rap| hip-hop)?|deutsch(rap|pop)?|schlager)$/, 'German'], [/^(italian( pop| rap)?|cantautori)$/, 'Italian'], [/^(arabic|khaleeji)/, 'Arabic'], [/^(turkish)/, 'Turkish'],
];

function languagesOf(
  plays: { title: string; artist: string }[],
  artists: Map<string, { name: string }>,
  meta: Map<string, ArtistMeta | null>,
  total: number,
  pop: Map<string, ArtistPop> = new Map(),
  songLang: Map<string, string> = new Map()
) {
  const by = new Map<string, { n: number; artists: Map<string, number> }>();
  let known = 0;
  for (const p of plays) {
    const lead = p.artist.split(/\s*(?:,|&)\s*/)[0].trim();
    const name = artists.get(lead.toLowerCase())?.name ?? lead;
    const tags = pop.get(metaKey(name))?.tags ?? [];
    // The title's script, then the artist's tags (a Spanish-singing artist
    // from the US is tagged latin), then the artist's home country.
    // The song's own answer first; an instrumental piece has no language.
    const own = songLang.get(metaKey(p.title, p.artist));
    if (own === 'Instrumental') continue;
    const lang = own ?? SCRIPTS.find(([re]) => re.test(p.title) || re.test(p.artist))?.[1]
      ?? TAG_LANG.find(([re]) => tags.some((t) => re.test(t)))?.[1]
      ?? COUNTRY_LANG[meta.get(metaKey(name))?.country ?? ''];
    if (!lang) continue;
    known++;
    const e = by.get(lang) ?? { n: 0, artists: new Map() };
    e.n++;
    e.artists.set(lead, (e.artists.get(lead) ?? 0) + 1);
    by.set(lang, e);
  }
  if (known < total * 0.3) return [];
  // Under ten plays is usually a stray character in a title, not a language.
  return [...by].filter(([, e]) => e.n >= 10).sort((a, b) => b[1].n - a[1].n).map(([name, e]) => ({
    name, share: e.n / known, plays: e.n, byArtist: e.artists,
    artists: [...e.artists].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n),
  }));
}
