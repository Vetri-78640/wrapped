-- D1 schema. Run once per database: npm run db:local (local) or
-- npx wrangler d1 execute wrapped --remote --file=schema.sql (production).

-- Lookups shared by everyone: a song's clip, video or language is the same
-- for every friend, so each is fetched once. kind: track, artist, video, yt,
-- pop, lang, copy. data is JSON; null means looked up and not found.
create table if not exists cache (
  kind text not null,
  key text not null,
  data text,
  updated_at integer not null,
  primary key (kind, key)
);

-- One friend's finished year: the report to replay, its videos, and the
-- year's plays (gzip, base64) so it can be rebuilt without a new upload.
create table if not exists years (
  email text not null,
  year integer not null,
  report text not null,
  media text,
  plays text,
  updated_at integer not null,
  primary key (email, year)
);

-- View-only links to one year. Deleting the row turns the link off.
create table if not exists shares (
  token text primary key,
  email text not null,
  year integer not null,
  created_at integer not null
);
create index if not exists shares_owner on shares (email);
