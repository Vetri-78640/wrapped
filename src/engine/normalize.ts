// Cleans scrobbles so one song is stored one way. Kept free of imports so the
// same rules can run in the app and in a one-off script under plain Node.

export interface Play {
  id?: string;
  title: string;
  artist: string;
  album: string | null;
  album_art_url?: string | null;
  played_at: string;
  source?: 'lastfm' | 'spotify' | 'youtube' | 'apple';
}

/** Corrections learned from the data (see curator.ts), keyed by lowercase name. */
export interface Rules {
  nonArtists: Set<string>;
  albumAliases: Map<string, string>;
  compilations: Set<string>;
  songAlbums: Map<string, string>;
}

export const NO_RULES: Rules = {
  nonArtists: new Set(),
  albumAliases: new Map(),
  compilations: new Set(),
  songAlbums: new Map(),
};

// YouTube uploads scrobble the channel as the artist.
const CHANNEL = /(?:vevo|\s-\s*topic|\srecords|\sofficial)$/i;
const VIDEO_TAG =
  /\s*[([](?:official\s+)?(?:hd\s+|4k\s+)?(?:music\s+|lyric\s+|performance\s+)?(?:video|visualizer|audio|lyrics?)[)\]]/gi;
const DASH = /\s+[-–—]\s+/;
const SPLIT = /\s*,\s*&\s*|\s*,\s*|\s*&\s*/;

const lower = (s: string) => s.trim().toLowerCase();
/** Cache key for outside lookups (music_meta). Not NUL-joined: Postgres text rejects NUL. */
export const metaKey = (...parts: string[]) => parts.map((p) => p.trim().toLowerCase()).join(' \u241f ');
export const leadArtist = (artist: string) => lower(artist.split(SPLIT)[0] ?? artist);
export const flat = (s: string) => lower(s).replace(/[^\p{L}\p{N}]+/gu, '') || lower(s);
const EXPLICIT = /\s*[([](?:explicit|clean)[)\]]/gi;

/** Removes a "(From X)", "[from X]", "- From X" or "(X: The Album)" clause; returns the title and X. */
export function splitFrom(title: string): { title: string; from: string | null } {
  const m = /\s*(?:-\s*)?[([]\s*(?:from\s|(?=[^)\]]*\bthe album[)\]]))/i.exec(title);
  if (m) {
    let depth = 0;
    let end = -1;
    for (let i = m.index + m[0].search(/[([]/); i < title.length; i++) {
      const c = title[i];
      if (c === '(' || c === '[') depth++;
      else if ((c === ')' || c === ']') && --depth === 0) { end = i; break; }
    }
    if (end > 0) {
      const inner = title.slice(m.index, end + 1).replace(/^\s*-?\s*[([]\s*(?:from\s+)?/i, '').slice(0, -1);
      const rest = (title.slice(0, m.index) + title.slice(end + 1)).replace(/\s+/g, ' ').trim();
      return { title: rest.replace(/\s*-\s*$/, ''), from: inner.replace(/["“”]/g, '').trim() };
    }
  }
  const d = /\s+-\s+from\s+(.+)$/i.exec(title);
  if (d) return { title: title.slice(0, d.index).trim(), from: d[1].replace(/["“”]/g, '').trim() };
  return { title, from: null };
}

function joinArtists(parts: string[]): string {
  if (parts.length <= 2) return parts.join(' & ');
  return `${parts.slice(0, -1).join(', ')}, & ${parts[parts.length - 1]}`;
}

/** Row-level rules: everything decidable from a single scrobble. */
export function cleanPlay<T extends Play>(play: T, rules: Rules = NO_RULES): T {
  let { title, artist } = play;
  let album = (play.album ?? '').trim();
  const rawTitle = title;

  // Channel upload: "Atlantic Records" / "Jhayco - X" becomes "Jhayco" / "X".
  if (CHANNEL.test(artist) && DASH.test(title)) {
    const [a, ...t] = title.split(DASH);
    artist = a.trim();
    title = t.join(' - ').trim();
  }

  const parts = artist.split(SPLIT).filter(Boolean);
  const kept = parts.filter((p) => !rules.nonArtists.has(lower(p)));
  if (kept.length && kept.length < parts.length) artist = joinArtists(kept);

  // "XXXTENTACION - SAD!" by XXXTENTACION.
  const dash = DASH.exec(title);
  if (dash && lower(title.slice(0, dash.index)) === lower(artist)) {
    title = title.slice(dash.index + dash[0].length).trim();
  }

  title = title.replace(VIDEO_TAG, '').trim();
  const from = splitFrom(title);
  title = from.title || title;

  // A promo single named after its source counts toward that source album.
  if (!album || flat(album) === flat(rawTitle)) {
    if (from.from && /\b(album|soundtrack|score)\b/i.test(from.from)) album = from.from;
    else if (album) album = splitFrom(album.replace(VIDEO_TAG, '')).title;
  }
  album = album.replace(EXPLICIT, '').trim();
  album = rules.albumAliases.get(lower(album)) ?? album;
  // A compilation gives way to the song's original release when one is known.
  if (rules.compilations.has(lower(album))) album = rules.songAlbums.get(songKey(title, artist)) ?? album;

  return { ...play, title, artist: artist.trim(), album };
}

/** Identity of a song across spellings: lead artist plus the bare title. */
export function songKey(title: string, artist: string): string {
  const lead = leadArtist(artist);
  const bare = lower(title)
    .replace(/\s*[([](?:feat\.?|ft\.?|with)\s[^)\]]*[)\]]/g, '')
    .replace(/\s+(?:feat\.?|ft\.?)\s.*$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return `${lead}\u0000${bare}`;
}

function majority(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const caps = (s: string) => (s.match(/\p{Lu}/gu) ?? []).length;
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || caps(a[0]) - caps(b[0]))[0][0];
}

export interface ReconcilePlan {
  updates: { ids: string[]; title: string; artist: string; album: string; album_art_url?: string }[];
  deletes: string[];
}

/**
 * Song-level pass over the whole log. Every spelling of a song takes its most
 * common clean title and artist. A play keeps the album it was scrobbled with,
 * since that records which release was played; album spellings that differ
 * only in case or punctuation are unified, and a blank album takes the song's
 * most common one. Blank artwork takes the album's cover, matched on album
 * and lead artist, or on album alone when all its covers agree. Plays that
 * collapse onto the same moment are duplicates.
 */
export function planReconcile(rows: (Play & { id: string })[], rules: Rules = NO_RULES): ReconcilePlan {
  const cleaned = rows.map((r) => ({ src: r, c: cleanPlay(r, rules) }));
  const spellings = new Map<string, string[]>();
  for (const { c } of cleaned) {
    if (!c.album) continue;
    const k = flat(c.album as string);
    spellings.set(k, [...(spellings.get(k) ?? []), c.album as string]);
  }
  const albumOf = new Map([...spellings].map(([k, v]) => [k, majority(v)]));
  for (const { c } of cleaned) if (c.album) c.album = albumOf.get(flat(c.album))!;
  const groups = new Map<string, typeof cleaned>();
  for (const x of cleaned) {
    const k = songKey(x.c.title, x.c.artist);
    groups.set(k, [...(groups.get(k) ?? []), x]);
  }

  // One song credited two ways ("kobzx2z" and "Myla & kobzx2z") lands in two
  // groups keyed by lead artist. Same bare title plus a shared artist means
  // the same song, so those groups merge.
  const tokens = (artist: string) => new Set(artist.split(SPLIT).map((t) => lower(t)).filter(Boolean));
  const byTitle = new Map<string, string[]>();
  for (const k of groups.keys()) {
    const t = k.split('\u0000')[1];
    byTitle.set(t, [...(byTitle.get(t) ?? []), k]);
  }
  for (const keys of byTitle.values()) {
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = groups.get(keys[i]), b = groups.get(keys[j]);
        if (!a || !b) continue;
        const ta = new Set(a.flatMap((x) => [...tokens(x.c.artist)]));
        if (b.some((x) => [...tokens(x.c.artist)].some((t) => ta.has(t)))) {
          groups.set(keys[i], [...a, ...b]);
          groups.delete(keys[j]);
          j = i;
        }
      }
    }
  }

  const target = new Map<string, { title: string; artist: string; album: string }>();
  for (const g of groups.values()) {
    const albums = g.map((x) => x.c.album as string).filter(Boolean);
    const title = majority(g.map((x) => x.c.title));
    // The fullest credit wins when it is a real share of the plays, so a
    // song keeps its featured artists instead of the shortest spelling.
    const credits = new Map<string, number>();
    g.forEach((x) => credits.set(x.c.artist, (credits.get(x.c.artist) ?? 0) + 1));
    const artist = [...credits].filter(([, n]) => n >= g.length * 0.2)
      .sort((a, b) => tokens(b[0]).size - tokens(a[0]).size || b[1] - a[1])[0]?.[0] ?? majority(g.map((x) => x.c.artist));
    const fill = albums.length ? majority(albums) : '';
    for (const x of g) target.set(x.src.id, { title, artist, album: (x.c.album as string) || fill });
  }

  // Cover per album: by album and lead artist, else by album when unambiguous.
  const covers = new Map<string, string[]>();
  const byAlbum = new Map<string, Set<string>>();
  for (const r of rows) {
    const t = target.get(r.id)!;
    if (!t.album || !r.album_art_url) continue;
    const k = `${flat(t.album)}\u0000${leadArtist(t.artist)}`;
    covers.set(k, [...(covers.get(k) ?? []), r.album_art_url]);
    byAlbum.set(flat(t.album), (byAlbum.get(flat(t.album)) ?? new Set()).add(r.album_art_url));
  }
  const coverOf = (album: string, artist: string) => {
    const own = covers.get(`${flat(album)}\u0000${leadArtist(artist)}`);
    if (own) return majority(own);
    const all = byAlbum.get(flat(album));
    return all?.size === 1 ? [...all][0] : '';
  };

  const deletes: string[] = [];
  const seen = new Set<string>();
  const byTarget = new Map<string, string[]>();
  for (const r of rows) {
    const t = target.get(r.id)!;
    const slot = `${lower(t.title)}\u0000${lower(t.artist)}\u0000${Date.parse(r.played_at)}`;
    if (seen.has(slot)) { deletes.push(r.id); continue; }
    seen.add(slot);
    const art = r.album_art_url || (t.album ? coverOf(t.album, t.artist) : '');
    const artChanged = art !== (r.album_art_url || '');
    if (t.title === r.title && t.artist === r.artist && t.album === (r.album ?? '') && !artChanged) continue;
    const tk = JSON.stringify([t.title, t.artist, t.album, artChanged ? art : null]);
    byTarget.set(tk, [...(byTarget.get(tk) ?? []), r.id]);
  }

  const updates = [...byTarget.entries()].map(([tk, ids]) => {
    const [title, artist, album, art] = JSON.parse(tk) as (string | null)[];
    return { ids, title: title!, artist: artist!, album: album!, ...(art ? { album_art_url: art } : {}) };
  });
  return { updates, deletes };
}
