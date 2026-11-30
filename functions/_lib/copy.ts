// Era names for Wrapped's months. The model only names; every sentence with a
// fact in it is written from templates in Wrapped.tsx, since a model asked to
// restate numbers was caught getting them wrong.

import type { WrappedReport } from '../../src/engine/wrapped';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// Its own model: era names run on every Wrapped open and must not use up the
// daily quota the dashboard insights run on.
const MODELS = ['qwen/qwen3.8-27b'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const SYSTEM = `You name the chapters of one person's year in music, speaking to them as "you".
For each month you get facts. Return:
- "era": a 2 to 4 word persona name for that month, in the spirit of Spotify's listening personas
  ("Pink Pilates Princess", "Main Character Melancholy", "Cyrillic Night Drive"). Make each one specific to that
  month's artists, songs, sound tags or hours, and different from the others. Avoid generic words like
  "explosion", "awakening", "shift", "vibes", "era", "journey". Do not just join an artist name and a genre: turn them
  into an image, a place or a mood ("Love Me Not on Loop", "3am Heartbreak Club", "Reggaeton Sunburn").
No numbers in names. Plain words, no emojis. Reply with JSON only:
{"months": [{"month": "<month name as given>", "era": "..."}]}`;

export interface WrappedCopy { months: Map<number, { era: string }> }

function facts(r: WrappedReport) {
  return {
    months: r.months.filter((m) => m.plays).map((m) => ({
      month: MONTHS[m.month],
      topArtist: m.artist,
      topSongs: m.songs.map((s) => `${s.title} by ${s.artist}`),
      lateNight: m.nightShare > 0.18 ? 'mostly late at night' : m.nightShare < 0.08 ? 'mostly in daylight' : 'all hours',
      sound: m.tags,
    })),
  };
}

export async function writeCopy(r: WrappedReport, deadline: number, key: string | undefined): Promise<WrappedCopy | null> {
  if (!key) return null;
  for (const model of MODELS) {
    const left = deadline - Date.now();
    if (left < 3000) return null;
    try {
      const res = await fetch(GROQ_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(left),
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0.8,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify(facts(r)) }],
        }),
      });
      if (!res.ok) continue; // quota or outage: try the next model
      const body = await res.json<any>();
      const out = JSON.parse(body.choices[0].message.content) as { months?: { month: string; era: string }[] };
      const months = new Map<number, { era: string }>();
      for (const m of out.months ?? []) {
        const idx = MONTHS.findIndex((n) => n.toLowerCase() === String(m.month).toLowerCase());
        const era = String(m.era ?? '').trim();
        const words = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|thousand)\b/i;
        if (idx < 0 || !r.months[idx]?.plays || !era || words.test(era) || era.length > 40) continue;
        months.set(idx, { era });
      }
      return { months };
    } catch {
      continue;
    }
  }
  return null;
}
