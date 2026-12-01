// Reads a friend's exports in the browser. Only title, artist, album and time
// are kept: IP addresses, device ids and the rest never leave this file.
//   Spotify: Streaming_History_Audio_*.json (extended) or StreamingHistory_music_*.json
//   Apple Music: the privacy export zip, or its "Apple Music Play Activity.csv"
//   YouTube: Google Takeout watch-history.html or watch-history.json

import Papa from 'papaparse';
import { unzipSync, strFromU8 } from 'fflate';
import type { Play } from '../engine/normalize';
import { flat } from '../engine/normalize';

export type RawPlay = Play & { ms?: number };

// A play counts from 30 seconds, as Spotify's own counting does.
const MIN_MS = 30_000;

export async function readFiles(files: File[], onNote: (s: string) => void): Promise<RawPlay[]> {
  const plays: RawPlay[] = [];
  const youtube: { text: string; json: boolean }[] = [];
  for (const f of files) {
    const name = f.name.toLowerCase();
    if (name.endsWith('.zip')) {
      onNote(`Opening ${f.name}`);
      plays.push(...await readZip(new Uint8Array(await f.arrayBuffer()), youtube, onNote));
    } else if (name.endsWith('.json') && /watch-history/.test(name)) youtube.push({ text: await f.text(), json: true });
    else if (name.endsWith('.json')) plays.push(...spotify(JSON.parse(await f.text())));
    else if (name.endsWith('.csv')) plays.push(...apple(await f.text()));
    else if (name.endsWith('.html') && /watch-history/.test(name)) youtube.push({ text: await f.text(), json: false });
  }
  // YouTube last: its titles are matched against artists the other files name.
  const known = new Map<string, string>();
  for (const p of plays) for (const a of p.artist.split(/\s*(?:,\s*&|,|&)\s*/)) if (flat(a).length >= 3 && !known.has(flat(a))) known.set(flat(a), a.trim());
  for (const y of youtube) plays.push(...youtubeHistory(y.text, y.json, known));
  return plays;
}

async function readZip(bytes: Uint8Array, youtube: { text: string; json: boolean }[], onNote: (s: string) => void): Promise<RawPlay[]> {
  const out: RawPlay[] = [];
  const wanted = (n: string) => /Streaming_?History.*\.json$|Apple Music Play Activity\.csv$|Apple_Media_Services\.zip$|watch-history\.(html|json)$/i.test(n);
  const files = unzipSync(bytes, { filter: (f) => wanted(f.name) });
  for (const [name, data] of Object.entries(files)) {
    if (/\.zip$/i.test(name)) out.push(...await readZip(data, youtube, onNote));
    else if (/\.csv$/i.test(name)) { onNote('Reading Apple Music play activity'); out.push(...apple(strFromU8(data))); }
    else if (/watch-history/i.test(name)) youtube.push({ text: strFromU8(data), json: /\.json$/i.test(name) });
    else out.push(...spotify(JSON.parse(strFromU8(data))));
  }
  return out;
}

// ── Spotify ──────────────────────────────────────────────────────────────────

type SpotifyRow = {
  ts?: string; ms_played?: number; master_metadata_track_name?: string | null;
  master_metadata_album_artist_name?: string | null; master_metadata_album_album_name?: string | null;
  endTime?: string; msPlayed?: number; trackName?: string; artistName?: string;
};

function spotify(rows: SpotifyRow[]): RawPlay[] {
  if (!Array.isArray(rows)) return [];
  const out: RawPlay[] = [];
  for (const r of rows) {
    const extended = r.ts !== undefined;
    const title = extended ? r.master_metadata_track_name : r.trackName;
    const artist = extended ? r.master_metadata_album_artist_name : r.artistName;
    const ms = (extended ? r.ms_played : r.msPlayed) ?? 0;
    if (!title || !artist || ms < MIN_MS) continue; // podcasts have no track name
    // Spotify stamps the end of a stream; a play starts ms earlier.
    const end = extended ? Date.parse(r.ts!) : Date.parse(`${r.endTime!.replace(' ', 'T')}:00Z`);
    if (!Number.isFinite(end)) continue;
    out.push({ title, artist, album: extended ? r.master_metadata_album_album_name ?? null : null, played_at: new Date(end - ms).toISOString(), source: 'spotify', ms });
  }
  return out;
}

// ── Apple Music ──────────────────────────────────────────────────────────────

// Not songs: radio and video placeholders in the play activity.
const APPLE_SKIP = new Set(['Tune-In Video', 'Apple Music 1', 'Apple Music Hits', 'Apple Music Country']);

function apple(text: string): RawPlay[] {
  const { data } = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
  const out: RawPlay[] = [];
  for (const r of data) {
    const title = (r['Song Name'] ?? '').trim();
    let artist = (r['Artist Name'] ?? '').trim();
    // Some exports put "Artist - Title" in one description column instead.
    if (!artist) {
      const d = (r['Item Description'] ?? r['Track Description'] ?? '').match(/^(.+?)\s+-\s+(.+)$/);
      if (d) artist = d[1].trim();
    }
    if (!title || !artist || APPLE_SKIP.has(title)) continue;
    const start = Date.parse(r['Event Start Timestamp'] ?? '');
    if (!Number.isFinite(start) || new Date(start).getUTCFullYear() < 2015) continue;
    const played = Number(r['Play Duration Milliseconds'] ?? 0);
    const natural = r['End Reason Type'] === 'NATURAL_END_OF_TRACK';
    if (!natural && played < MIN_MS) continue;
    out.push({ title, artist, album: (r['Album Name'] ?? r['Container Description'] ?? '').trim() || null, played_at: new Date(start).toISOString(), source: 'apple', ms: played || undefined });
  }
  return out;
}

// ── YouTube ──────────────────────────────────────────────────────────────────

const NOT_MUSIC = /\b(reaction|reacts?|review|interview|podcast|trailer|tutorial|explained|vlog|behind the scenes|bts|livestream|#shorts|shorts|meme|full album|compilation|hours?|mix 20\d\d|playlist|teaser|unboxing|concert film|amv|edit|minecraft|speedrun\w*|vs\.?|finale|gameplay|challenge|highlights|stream|episode|station|taking notes|prank|try not|ranking|tier list|full film|live experience)\b|^live (at|from)\b/i;
const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
const CHANNEL_SUFFIX = /\s*(?:-\s*topic|vevo|official|music|records)$/i;
const TAIL = /\s*[([]?\s*(?:official\s+)?(?:exclusive\s+)?(?:music\s+|lyric\s+|performance\s+|hd\s+|4k\s+)?(?:video|audio|visuali[sz]er|lyrics?|m\/v|mv)\s*[)\]]?\s*$/i;
const LIVE = /\s*[([](?:[^)\]]*\b(?:live|session|snl|unplugged)\b[^)\]]*)[)\]]\s*$/i;
// Takeout writes local times with a zone label.
const ZONES: Record<string, number> = { UTC: 0, GMT: 0, IST: 330, PST: -480, PDT: -420, MST: -420, MDT: -360, CST: -360, CDT: -300, EST: -300, EDT: -240, BST: 60, CET: 60, CEST: 120, EET: 120, EEST: 180, MSK: 180, GST: 240, PKT: 300, SGT: 480, HKT: 480, JST: 540, KST: 540, AEST: 600, AEDT: 660, NZST: 720, NZDT: 780 };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Takeout writes the time in the account's language: "Dec 1, 2026, 10:53:40 PM"
// (US) or "1 Dec 2026, 22:53:40 IST" (UK, India), with a zone label. Returns the
// wall-clock time read as UTC, and the label.
function takeoutTime(cell: string): { local: number; zone: string } | null {
  const hms = String.raw`(\d{1,2}):(\d{2}):(\d{2})(?:[\s  ]*([AaPp])\.?[Mm]\.?)?[\s  ]*([A-Z]{2,5})?`;
  const dayFirst = cell.match(new RegExp(String.raw`(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?,?\s+(\d{4}),?\s+` + hms));
  const monthFirst = dayFirst ? null : cell.match(new RegExp(String.raw`([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4}),?\s+` + hms));
  const m = dayFirst ?? monthFirst;
  if (!m) return null;
  const [day, mon, year] = dayFirst ? [m[1], m[2], m[3]] : [m[2], m[1], m[3]];
  const month = MONTHS.indexOf(mon.toLowerCase());
  if (month < 0) return null;
  let h = Number(m[4]);
  if (m[7]) h = (h % 12) + (m[7].toLowerCase() === 'p' ? 12 : 0);
  return { local: Date.UTC(Number(year), month, Number(day), h, Number(m[5]), Number(m[6])), zone: m[8] ?? '' };
}

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const shouting = (t: string) => {
  const letters = t.replace(/[^\p{L}]/gu, '');
  return t.trim().split(/\s+/).length >= 4 && letters.length > 0 && letters.replace(/\P{Lu}/gu, '').length / letters.length > 0.85;
};

function songTitle(raw: string): string {
  let t = raw.split(/\s+\|\s+/)[0].trim();
  for (let i = 0; i < 3; i++) t = t.replace(TAIL, '').trim();
  t = t.replace(/\s*[([][^)\]]*$/, '').replace(/\s+[-–/]\s*$/, '').trim();
  for (let i = 0; i < 2; i++) t = t.replace(LIVE, '').trim();
  const quoted = t.match(/^['‘"“](.+)['’"”](?=\s|$)\s*(.*)$/);
  if (quoted) t = `${quoted[1]} ${quoted[2]}`.trim();
  return t;
}

export function youtubeHistory(text: string, isJson: boolean, known: Map<string, string>, stats?: Record<string, number>): RawPlay[] {
  const why = (k: string) => { if (stats) stats[k] = (stats[k] ?? 0) + 1; };
  const entries: { t: number; title: string; channel: string; app: boolean }[] = [];
  if (isJson) {
    for (const e of JSON.parse(text) as { title?: string; subtitles?: { name: string }[]; time?: string; products?: string[]; header?: string }[]) {
      if (!e.title || !e.subtitles?.[0] || !e.time) continue;
      entries.push({ t: Date.parse(e.time), title: e.title.replace(/^Watched\s+/, ''), channel: e.subtitles[0].name, app: (e.header ?? '').includes('YouTube Music') || !!e.products?.includes('YouTube Music') });
    }
  } else {
    for (const cell of text.split('<div class="outer-cell').slice(1)) {
      const links = [...cell.matchAll(/<a href="[^"]+">([^<]*)<\/a>/g)].map((m) => decode(m[1]));
      const when = takeoutTime(cell);
      why('cells');
      if (links.length < 2) { why('dropped: no channel link (removed or private video)'); continue; }
      if (!when) { why('dropped: time not readable'); continue; }
      const offset = ZONES[when.zone] ?? -new Date().getTimezoneOffset();
      entries.push({ t: when.local - offset * 60_000, title: links[0], channel: links[1], app: /YouTube Music<\/p>|>\s*YouTube Music\s*</.test(cell.split('Products:')[0]) });
    }
  }
  entries.sort((a, b) => a.t - b.t);
  const out: RawPlay[] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!Number.isFinite(e.t)) { why('dropped: bad time'); continue; }
    if (NOT_MUSIC.test(e.title)) { why(`dropped: title looks like not music (${e.app ? 'music app' : 'youtube'})`); continue; }
    if (EMOJI.test(e.title)) { why(`dropped: emoji in title (${e.app ? 'music app' : 'youtube'})`); continue; }
    if (shouting(e.title)) { why(`dropped: ALL-CAPS title (${e.app ? 'music app' : 'youtube'})`); continue; }
    // A video followed by another within 30 seconds was skipped.
    if (entries[i + 1] && entries[i + 1].t - e.t < MIN_MS) { why(`dropped: skipped, next video within 30 s (${e.app ? 'music app' : 'youtube'})`); continue; }
    const channel = e.channel.replace(CHANNEL_SUFFIX, '').trim();
    const dash = e.title.match(/^(.+?)\s+(?:[-–—]|\/\/)\s+(.+)$/);
    let artist: string | null = null, title: string | null = null;
    if (/-\s*topic$/i.test(e.channel)) { artist = channel; title = e.title; }
    else if (dash && known.has(flat(dash[1]))) { artist = dash[1]; title = dash[2]; }
    else if (known.has(flat(channel)) && !dash) { artist = channel; title = e.title; }
    else if (/vevo$/i.test(e.channel) && dash) { artist = dash[1]; title = dash[2]; }
    else if (e.app) { artist = dash ? dash[1] : channel; title = dash ? dash[2] : e.title; }
    if (!artist || !title) { why(e.app ? 'dropped: no artist found (YouTube Music)' : 'dropped: regular YouTube video, artist not recognised'); if (!e.app) why(`ch:${e.channel}`); continue; }
    artist = known.get(flat(artist)) ?? artist;
    title = songTitle(title);
    const lead = artist.split(/\s*(?:,|&|x)\s+/i)[0];
    if (title.toLowerCase().startsWith(lead.toLowerCase() + ' ')) title = songTitle(title.slice(lead.length));
    if (title) { why('kept'); why(e.app ? 'kept (music app)' : 'kept (youtube)'); out.push({ title, artist, album: null, played_at: new Date(e.t).toISOString(), source: 'youtube' }); }
  }
  return out;
}
