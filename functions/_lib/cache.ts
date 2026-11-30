// The shared lookup cache in D1. Undefined means never looked up; null means
// looked up and not found (so it is not asked again).

export type Kind = 'track' | 'artist' | 'video' | 'yt' | 'pop' | 'lang' | 'copy';

export async function readCache(db: D1Database, kind: Kind, keys: string[]): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  // D1 binds at most 100 values per statement.
  for (let i = 0; i < keys.length; i += 90) {
    const chunk = keys.slice(i, i + 90);
    const { results } = await db.prepare(`select key, data from cache where kind = ? and key in (${chunk.map(() => '?').join(',')})`)
      .bind(kind, ...chunk).all<{ key: string; data: string | null }>();
    for (const r of results) out.set(r.key, r.data === null ? null : JSON.parse(r.data));
  }
  return out;
}

/** replace: server lookups overwrite; keep: results sent by a browser never overwrite what is there. */
export async function writeCache(db: D1Database, rows: { kind: Kind; key: string; data: unknown }[], mode: 'replace' | 'keep' = 'replace') {
  if (!rows.length) return;
  const now = Date.now();
  const stmt = db.prepare(`insert or ${mode === 'replace' ? 'replace' : 'ignore'} into cache (kind, key, data, updated_at) values (?, ?, ?, ?)`);
  for (let i = 0; i < rows.length; i += 50) {
    await db.batch(rows.slice(i, i + 50).map((r) => stmt.bind(r.kind, r.key, r.data === null ? null : JSON.stringify(r.data), now)));
  }
}
