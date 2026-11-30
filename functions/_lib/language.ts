// The language a song is sung in. An artist's Last.fm tags describe the
// artist, not each song (A.R. Rahman is tagged hindi, yet most of what this
// listener plays by him is Tamil; ROSÉ is tagged k-pop, yet Messy is English),
// so songs by artists who may sing in more than one language are asked about
// one by one and the answers kept in music_meta (kind 'lang').

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'qwen/qwen3.8-27b';
const BATCH = 40;

/** Model answers, mapped to the names Wrapped shows. */
const LABELS: Record<string, string> = {
  english: 'English', tamil: 'Tamil', hindi: 'Hindi', telugu: 'Telugu', malayalam: 'Malayalam', kannada: 'Kannada',
  punjabi: 'Punjabi', bengali: 'Bengali', marathi: 'Marathi', korean: 'Korean', japanese: 'Japanese', chinese: 'Chinese',
  spanish: 'Spanish & Latin', portuguese: 'Portuguese', french: 'French', german: 'German', italian: 'Italian',
  russian: 'Russian & Cyrillic', ukrainian: 'Russian & Cyrillic', arabic: 'Arabic', turkish: 'Turkish',
  armenian: 'Armenian', instrumental: 'Instrumental',
};

const SYSTEM = `For each song, say which language its lyrics are sung in.
Use the title, artist and album (often a film) to decide. Answer with one of:
${Object.keys(LABELS).join(', ')}, unknown.
Songs with no lyrics, such as film score cues, are "instrumental". If you are not sure, answer "unknown".
Reply with JSON only: {"songs": [{"i": <index as given>, "lang": "..."}]}`;

export interface SongRef { title: string; artist: string; album: string | null }

/** Languages for these songs, keyed by their index; unknown answers are left out. */
export async function askLanguages(songs: SongRef[], deadline: number, key: string | undefined): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!key) return out;
  for (let start = 0; start < songs.length; start += BATCH) {
    const left = deadline - Date.now();
    if (left < 4000) break;
    const batch = songs.slice(start, start + BATCH).map((s, j) => ({ i: start + j, title: s.title, artist: s.artist, album: s.album ?? '' }));
    try {
      const res = await fetch(GROQ_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(Math.min(left, 30_000)),
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL, temperature: 0, response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify(batch) }],
        }),
      });
      if (!res.ok) break; // rate limit or outage: the rest wait for the next run
      const body = await res.json<any>();
      const parsed = JSON.parse(body.choices[0].message.content) as { songs?: { i: number; lang: string }[] };
      for (const a of parsed.songs ?? []) {
        const label = LABELS[String(a.lang).toLowerCase().trim()];
        if (label && Number.isInteger(a.i) && a.i >= start && a.i < start + batch.length) out.set(a.i, label);
      }
    } catch {
      break;
    }
  }
  return out;
}
