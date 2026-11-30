import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { FiUpload, FiPlay, FiLink, FiTrash2, FiX, FiLock } from 'react-icons/fi';
import { Wrapped } from './player/Wrapped';
import { Cinematic } from './player/Cinematic';
import { Picker, type Cut } from './player/Picker';
import { darkBars, enterImmersive, exitImmersive } from './player/immersive';
import type { Source, YearData } from './player/source';
import type { WrappedReport } from './engine/wrapped';
import { UNLOCK_DAY, wrappedUnlocked } from './engine/unlock';
import { api, SignInNeeded } from './app/api';
import { readFiles, type RawPlay } from './app/parse';
import { buildYear, pack, playsIn, prepare, refreshClips, unpack, yearsOf, type Media, type Progress } from './app/build';

type Saved = { year: number; updatedAt: number };

/** A player source over years saved for the signed-in friend, or over one shared year. */
function makeSource(get: (year: number) => Promise<{ report: unknown; media: unknown }>, years: number[]): Source {
  const memo = new Map<number, Promise<YearData>>();
  const load = (year: number) => {
    if (!memo.has(year)) memo.set(year, get(year).then(async ({ report, media }) => {
      const m = (media ?? {}) as Media;
      return { report: await refreshClips(report as WrappedReport, m), videos: m.videos, yt: m.yt, years, locked: years.filter((y) => !wrappedUnlocked(y)) };
    }));
    return memo.get(year)!;
  };
  return {
    load: (year) => load(year),
    teaser: async (year) => {
      const { report: r } = await load(year);
      const covers = [...new Set([...r.topAlbums.map((a) => a.art), ...r.topSongs.map((s) => s.art), ...r.topArtists.map((a) => a.art)].filter(Boolean))];
      return { plays: r.totals.plays, artists: r.totals.artists, days: r.totals.activeDays, covers };
    },
  };
}

function Player({ year, source, cut, setCut, onYear, onClose }: { year: number; source: Source; cut: Cut | null; setCut: (c: Cut) => void; onYear: (y: number) => void; onClose: () => void }) {
  useEffect(() => { darkBars(true); return () => darkBars(false); }, []);
  return (
    <AnimatePresence>
      {cut === null && <Picker key="picker" year={year} onPick={setCut} onClose={onClose} />}
      {cut === 'comic' && <Wrapped key={`comic-${year}`} year={year} source={source} onYear={onYear} onClose={onClose} />}
      {cut === 'cinematic' && <Cinematic key={`film-${year}`} year={year} source={source} onYear={onYear} onClose={onClose} onCut={() => setCut('comic')} />}
    </AnimatePresence>
  );
}

const card = 'rounded-2xl border border-white/10 bg-white/[0.04] p-5';
const btn = 'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe14d] disabled:opacity-40';

function Home() {
  const [saved, setSaved] = useState<Saved[] | null>(null);
  const [shares, setShares] = useState<{ token: string; year: number }[]>([]);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [signIn, setSignIn] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [watching, setWatching] = useState<number | null>(null);
  const [cut, setCut] = useState<Cut | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => {
    api.years().then((d) => { setSaved(d.years); setShares(d.shares); setEmail(d.email); setError(null); })
      .catch((e) => { if (e instanceof SignInNeeded) setSignIn(true); else setError(e.message); });
  }, []);
  useEffect(refresh, [refresh]);

  const years = useMemo(() => (saved ?? []).map((s) => s.year), [saved]);
  const source = useMemo(() => makeSource((y) => api.year(y), years), [years]);

  // With no files, the saved plays are rebuilt (new lookups, same history).
  const upload = async (files: File[], rebuild = false) => {
    if (!files.length && !rebuild) return;
    setError(null); setNote(null);
    try {
      setProgress({ step: rebuild ? 'Reading your saved plays' : 'Reading your files', done: 0, total: 1 });
      const fresh: RawPlay[] = rebuild ? [] : await readFiles(files, (s) => setProgress({ step: s, done: 0, total: 1 }));
      if (!rebuild && !fresh.length) throw new Error('No plays found in those files. Check the export steps below.');
      // Earlier uploads are merged in, so a later export only adds to the years.
      const earlier: RawPlay[] = [];
      for (const y of years) {
        const { plays } = await api.year(y, true);
        if (plays) earlier.push(...await unpack(plays));
      }
      const all = prepare([...earlier, ...fresh]);
      const todo = yearsOf(all);
      if (!todo.length) throw new Error('Each year needs at least 100 plays for a Wrapped.');
      for (const [i, year] of todo.entries()) {
        const { report, media } = await buildYear(all, year, (p) => setProgress({ ...p, step: `${year} (${i + 1} of ${todo.length}): ${p.step}` }));
        setProgress({ step: `${year}: saving`, done: 0, total: 1 });
        await api.save(year, { report, media, plays: await pack(playsIn(all, year)) });
      }
      setNote(`Done: ${todo.length === 1 ? `${todo[0]} is` : `${todo.length} years are`} ready.`);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setProgress(null);
    }
  };

  const share = async (year: number) => {
    const { token } = await api.share(year);
    const url = `${location.origin}/s/${token}`;
    await navigator.clipboard?.writeText(url).catch(() => {});
    setNote(`Share link copied: ${url}`);
    refresh();
  };

  if (signIn) {
    return (
      <main className="min-h-dvh grid place-items-center p-6 text-center">
        <div className="max-w-md">
          <h1 className="font-prowler text-5xl text-[#ffe14d]">Wrapped</h1>
          <p className="mt-4 text-white/70">This is invite only. Open the link you were sent and sign in with the email it was sent to.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-prowler text-5xl sm:text-6xl text-[#ffe14d] leading-none">Wrapped</h1>
          <p className="mt-3 text-white/60">Your year in music, from your own listening history.</p>
        </div>
        {email && <p className="text-xs text-white/40 truncate max-w-[40%]">{email}</p>}
      </header>

      {error && <p role="alert" className="mt-6 rounded-xl border border-[#ff3d8b]/40 bg-[#ff3d8b]/10 p-4 text-sm">{error}</p>}
      {note && <p role="status" className="mt-6 rounded-xl border border-[#2fd3ff]/30 bg-[#2fd3ff]/10 p-4 text-sm break-all">{note}</p>}

      <section className="mt-10">
        <h2 className="text-lg font-bold">Your years</h2>
        {saved === null && !error && <p className="mt-3 text-white/50">Loading…</p>}
        {saved?.length === 0 && <p className="mt-3 text-white/50">Nothing yet. Upload your history below and your years appear here.</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {saved?.map(({ year }) => {
            const open = wrappedUnlocked(year);
            const link = shares.find((s) => s.year === year);
            return (
              <div key={year} className={card}>
                <div className="flex items-baseline justify-between">
                  <span className="font-anton text-4xl">{year}</span>
                  {!open && <span className="inline-flex items-center gap-1 text-xs text-white/50"><FiLock /> Opens Dec {UNLOCK_DAY}</span>}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button className={`${btn} bg-[#ffe14d] text-[#120a1c] hover:bg-white`} disabled={!open} onClick={() => { enterImmersive(); setCut(null); setWatching(year); }}><FiPlay /> Watch</button>
                  <button className={`${btn} border border-white/20 hover:bg-white/10`} disabled={!open} onClick={() => share(year).catch((e) => setError(e.message))}><FiLink /> {link ? 'New link' : 'Share'}</button>
                  {link && <button className={`${btn} border border-white/20 hover:bg-white/10`} onClick={() => api.unshare(link.token).then(refresh)}><FiX /> Stop sharing</button>}
                  <button className={`${btn} text-white/60 hover:text-[#ff3d8b]`} aria-label={`Delete ${year}`}
                    onClick={() => { if (confirm(`Delete ${year}? Its share links stop working too.`)) api.deleteYear(year).then(refresh); }}><FiTrash2 /></button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-lg font-bold">Add your listening history</h2>
        <div className={`${card} mt-4 border-dashed text-center`}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload([...e.dataTransfer.files]); }}>
          <input ref={input} type="file" multiple accept=".json,.csv,.zip,.html" className="hidden" onChange={(e) => upload([...(e.target.files ?? [])])} />
          {progress ? (
            <div role="status">
              <p className="font-semibold">{progress.step}</p>
              <div className="mx-auto mt-4 h-2 max-w-sm overflow-hidden rounded-full bg-white/10">
                <div className="h-full bg-[#ffe14d] transition-[width]" style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }} />
              </div>
              <p className="mt-3 text-xs text-white/50">Keep this tab open. The first upload takes a few minutes while songs are looked up.</p>
            </div>
          ) : (
            <>
              <button className={`${btn} bg-white text-[#120a1c] hover:bg-[#ffe14d]`} onClick={() => input.current?.click()}><FiUpload /> Choose files</button>
              <p className="mt-3 text-sm text-white/50">or drop them here. You can add more exports later; they are merged.</p>
            </>
          )}
        </div>
        <details className="mt-4 text-sm text-white/70">
          <summary className="cursor-pointer font-semibold text-white">How to get your history</summary>
          <ul className="mt-3 space-y-3 pl-4 list-disc">
            <li><b>Spotify:</b> Account, Privacy settings, request "Extended streaming history". It arrives by email within about 30 days. Upload the zip or its <code>Streaming_History_Audio</code> files.</li>
            <li><b>Apple Music:</b> privacy.apple.com, "Request a copy of your data", tick Apple Media Services. Upload the zip you receive, or its <code>Apple Music Play Activity.csv</code>.</li>
            <li><b>YouTube and YouTube Music:</b> takeout.google.com, choose YouTube, history only. Upload the zip or <code>watch-history.html</code>.</li>
          </ul>
        </details>
        <p className="mt-4 text-xs text-white/40">Your files are read in this browser. Only song titles, artists, albums and times are kept; IP addresses and device details in the exports are dropped before anything is sent.</p>
      </section>

      {!!saved?.length && (
        <section className="mt-12 border-t border-white/10 pt-6">
          <button className={`${btn} mr-3 border border-white/20 hover:bg-white/10`} disabled={!!progress}
            onClick={() => upload([], true)}>
            Rebuild my years
          </button>
          <button className={`${btn} text-[#ff3d8b] border border-[#ff3d8b]/40 hover:bg-[#ff3d8b]/10`}
            onClick={() => { if (confirm('Delete everything: all your years, your plays and every share link? This cannot be undone.')) api.deleteAll().then(() => { setNote('Everything of yours was deleted.'); refresh(); }); }}>
            <FiTrash2 /> Delete all my data
          </button>
        </section>
      )}

      {watching !== null && (
        <Player year={watching} source={source} cut={cut} setCut={setCut}
          onYear={(y) => { if (wrappedUnlocked(y)) setWatching(y); }} onClose={() => { exitImmersive(); setWatching(null); setCut(null); }} />
      )}
    </main>
  );
}

function Shared({ token }: { token: string }) {
  const [year, setYear] = useState<number | null>(null);
  const [cut, setCut] = useState<Cut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const data = useMemo(() => api.shared(token), [token]);
  useEffect(() => { data.then((d) => setYear((d.report as WrappedReport).year)).catch((e) => setError(e.message)); }, [data]);
  const source = useMemo(() => (year ? makeSource(() => data, [year]) : null), [data, year]);
  return (
    <main className="min-h-dvh grid place-items-center p-6 text-center">
      <div className="max-w-md">
        <h1 className="font-prowler text-5xl text-[#ffe14d]">Wrapped</h1>
        {error ? <p className="mt-4 text-white/70">{error}</p> : (
          <>
            <p className="mt-4 text-white/70">{year ? `Someone shared their ${year} in music with you.` : 'Loading…'}</p>
            {year && <button className={`${btn} mt-6 bg-[#ffe14d] text-[#120a1c]`} onClick={() => { enterImmersive(); setCut(null); setOpen(true); }}><FiPlay /> Watch</button>}
          </>
        )}
      </div>
      {open && year && source && <Player year={year} source={source} cut={cut} setCut={setCut} onYear={() => {}} onClose={() => { exitImmersive(); setOpen(false); }} />}
    </main>
  );
}

export function App() {
  const shared = location.pathname.match(/^\/s\/([0-9a-f]{32})$/);
  return shared ? <Shared token={shared[1]} /> : <Home />;
}
