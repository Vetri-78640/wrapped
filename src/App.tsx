import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { FiUpload, FiPlay, FiLink, FiTrash2, FiX } from 'react-icons/fi';
import { Wrapped } from './player/Wrapped';
import { Cinematic } from './player/Cinematic';
import { Picker, type Cut } from './player/Picker';
import { darkBars, enterImmersive, exitImmersive } from './player/immersive';
import { Hero, Step, YearCover } from './app/Landing';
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
  const [tab, setTab] = useState(0);
  const [drag, setDrag] = useState(false);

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
      <main>
        <Hero line="Invite only" small>
          <p className="max-w-sm text-[#f4ede1]/80 bg-black/60 px-4 py-3">Open the link you were sent and sign in with the email it was sent to.</p>
        </Hero>
      </main>
    );
  }

  const latest = saved?.find((s) => wrappedUnlocked(s.year))?.year;
  const toUpload = () => document.getElementById('add')?.scrollIntoView({ behavior: 'smooth' });

  return (
    <main>
      <Hero line="Your year in music, as a comic or a film">
        {latest
          ? <button className={`${btn} px-6 py-3 text-base bg-[#ffe14d] text-[#120a1c] shadow-[5px_5px_0_#ff3d8b] hover:bg-white`} onClick={() => { enterImmersive(); setCut(null); setWatching(latest); }}><FiPlay /> Watch {latest}</button>
          : <button className={`${btn} px-6 py-3 text-base bg-[#ffe14d] text-[#120a1c] shadow-[5px_5px_0_#ff3d8b] hover:bg-white`} onClick={toUpload}><FiUpload /> Make my Wrapped</button>}
      </Hero>

      <div className="mx-auto max-w-4xl px-4 py-14 sm:py-20">
        {email && <p className="text-xs text-white/40 truncate">Signed in as {email}</p>}
        {error && <p role="alert" className="mt-6 border-2 border-[#ff3d8b] bg-[#ff3d8b]/10 p-4 text-sm">{error}</p>}
        {note && <p role="status" className="mt-6 border-2 border-[#2fd3ff] bg-[#2fd3ff]/10 p-4 text-sm break-all">{note}</p>}

        {!!saved?.length && (
          <section className="mt-8">
            <h2 className="font-anton text-4xl sm:text-5xl tracking-wide">Your years</h2>
            <div className="mt-6 grid gap-7 sm:grid-cols-2">
              {saved.map(({ year }) => {
                const open = wrappedUnlocked(year);
                const link = shares.find((s) => s.year === year);
                return (
                  <YearCover key={year} year={year} open={open} unlockDay={UNLOCK_DAY}>
                    <button className={`${btn} bg-[#ffe14d] text-[#120a1c] hover:bg-white`} disabled={!open} onClick={() => { enterImmersive(); setCut(null); setWatching(year); }}><FiPlay /> Watch</button>
                    <button className={`${btn} border border-white/25 hover:bg-white/10`} disabled={!open} onClick={() => share(year).catch((e) => setError(e.message))}><FiLink /> {link ? 'New link' : 'Share'}</button>
                    {link && <button className={`${btn} border border-white/25 hover:bg-white/10`} onClick={() => api.unshare(link.token).then(refresh)}><FiX /> Stop sharing</button>}
                    <button className={`${btn} ml-auto text-white/50 hover:text-[#ff3d8b]`} aria-label={`Delete ${year}`}
                      onClick={() => { if (confirm(`Delete ${year}? Its share links stop working too.`)) api.deleteYear(year).then(refresh); }}><FiTrash2 /></button>
                  </YearCover>
                );
              })}
            </div>
          </section>
        )}
        {saved === null && !error && <p className="mt-8 text-white/50">Loading your years…</p>}

        <section id="add" className="mt-16 scroll-mt-6">
          <h2 className="font-anton text-4xl sm:text-5xl tracking-wide">{saved?.length ? 'Add more history' : 'Make your Wrapped'}</h2>
          <ol className="mt-8 space-y-12">
            <Step n={1} title="Get your export">
              <div role="tablist" aria-label="Music service" className="flex flex-wrap gap-2">
                {SERVICES.map((s, i) => (
                  <button key={s.name} role="tab" aria-selected={tab === i} onClick={() => setTab(i)}
                    className={`${btn} border-2 ${tab === i ? 'border-[#ffe14d] bg-[#ffe14d] text-[#120a1c]' : 'border-white/20 hover:border-white/50'}`}>{s.name}</button>
                ))}
              </div>
              <p role="tabpanel" className="mt-4 max-w-2xl text-white/75 leading-relaxed">{SERVICES[tab].how}</p>
            </Step>
            <Step n={2} title="Drop it here">
              <div className={`mt-1 border-[3px] border-dashed border-white/25 p-8 sm:p-12 text-center transition-colors ${drag ? 'drop-on' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); upload([...e.dataTransfer.files]); }}>
                <input ref={input} type="file" multiple accept=".json,.csv,.zip,.html" className="hidden" onChange={(e) => upload([...(e.target.files ?? [])])} />
                {progress ? (
                  <div role="status">
                    <p className="font-semibold">{progress.step}</p>
                    <div className="mx-auto mt-5 h-4 max-w-md overflow-hidden border-2 border-[#ffe14d]">
                      <div className="progress-stripes h-full transition-[width] duration-500" style={{ width: `${progress.total ? Math.max(4, Math.round((progress.done / progress.total) * 100)) : 4}%` }} />
                    </div>
                    <p className="mt-4 text-xs text-white/50">Keep this tab open. The first upload takes a few minutes while songs are looked up.</p>
                  </div>
                ) : (
                  <>
                    <button className={`${btn} px-6 py-3 text-base bg-white text-[#120a1c] hover:bg-[#ffe14d]`} onClick={() => input.current?.click()}><FiUpload /> Choose files</button>
                    <p className="mt-4 text-sm text-white/55">or drop them here. Add other services later and they are merged.</p>
                  </>
                )}
              </div>
              <p className="mt-4 max-w-2xl text-xs text-white/40">Your files are read in this browser. Only song titles, artists, albums and times are kept; IP addresses and device details in the exports are dropped before anything is sent.</p>
            </Step>
            <Step n={3} title="Watch it your way">
              <p className="max-w-2xl text-white/75">Every year with 100 or more plays gets its own Wrapped. Watch it as a <b className="text-[#ffe14d]">comic</b> you tap through or a <b className="font-cormorant italic text-xl text-[#e9a23b]">film</b> with music videos and credits, then share a link with anyone.</p>
            </Step>
          </ol>
        </section>

        {!!saved?.length && (
          <section className="mt-20 flex flex-wrap gap-3 border-t border-white/10 pt-6">
            <button className={`${btn} border border-white/20 hover:bg-white/10`} disabled={!!progress} onClick={() => upload([], true)}>Rebuild my years</button>
            <button className={`${btn} text-[#ff3d8b] border border-[#ff3d8b]/40 hover:bg-[#ff3d8b]/10`}
              onClick={() => { if (confirm('Delete everything: all your years, your plays and every share link? This cannot be undone.')) api.deleteAll().then(() => { setNote('Everything of yours was deleted.'); refresh(); }); }}>
              <FiTrash2 /> Delete all my data
            </button>
          </section>
        )}
      </div>

      {watching !== null && (
        <Player year={watching} source={source} cut={cut} setCut={setCut}
          onYear={(y) => { if (wrappedUnlocked(y)) setWatching(y); }} onClose={() => { exitImmersive(); setWatching(null); setCut(null); }} />
      )}
    </main>
  );
}

const SERVICES = [
  { name: 'Spotify', how: 'Open Spotify Account, then Privacy settings, and request "Extended streaming history". It arrives by email, usually within a few weeks (Spotify says up to 30 days). Upload the zip, or the Streaming_History_Audio files inside it.' },
  { name: 'Apple Music', how: 'Go to privacy.apple.com, choose "Request a copy of your data" and tick Apple Media Services. Upload the zip you receive, or the Apple Music Play Activity.csv inside it.' },
  { name: 'YouTube Music', how: 'Go to takeout.google.com, deselect all, then choose YouTube and YouTube Music with history only. Upload the zip, or watch-history.html inside it.' },
];

function Shared({ token }: { token: string }) {
  const [year, setYear] = useState<number | null>(null);
  const [cut, setCut] = useState<Cut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const data = useMemo(() => api.shared(token), [token]);
  useEffect(() => { data.then((d) => setYear((d.report as WrappedReport).year)).catch((e) => setError(e.message)); }, [data]);
  const source = useMemo(() => (year ? makeSource(() => data, [year]) : null), [data, year]);
  return (
    <main>
      <Hero line={error ? 'This link is not working' : year ? `Someone shared their ${year} in music with you` : 'Loading…'} small>
        {error ? <p className="max-w-sm text-[#f4ede1]/80 bg-black/60 px-4 py-3">{error}</p>
          : year && <button className={`${btn} px-6 py-3 text-base bg-[#ffe14d] text-[#120a1c] shadow-[5px_5px_0_#ff3d8b] hover:bg-white`} onClick={() => { enterImmersive(); setCut(null); setOpen(true); }}><FiPlay /> Watch</button>}
      </Hero>
      {open && year && source && <Player year={year} source={source} cut={cut} setCut={setCut} onYear={() => {}} onClose={() => { exitImmersive(); setOpen(false); }} />}
    </main>
  );
}

export function App() {
  const shared = location.pathname.match(/^\/s\/([0-9a-f]{32})$/);
  return shared ? <Shared token={shared[1]} /> : <Home />;
}
