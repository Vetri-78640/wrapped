
// Prowler's Year, the cinematic cut: the same report as the comic, shown as a
// short film. Each scene plays the song's music video preview when iTunes has
// one, otherwise its cover, under letterbox bars, grain and a colour grade.
// A song's backdrop persists across scenes that share it, so the music and
// picture carry over title cards instead of restarting.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion, type AnimationPlaybackControls } from 'framer-motion';
import { createPortal } from 'react-dom';
import { FiX, FiVolume2, FiVolumeX, FiPause, FiPlay, FiArrowLeft, FiRotateCcw } from 'react-icons/fi';
import type { WrappedReport, WSong, YtVideo } from '../engine/wrapped';
import { metaKey } from '../engine/normalize';
import { UNLOCK_DAY } from '../engine/unlock';
import type { Source } from './source';
import { Art, OFFLINE, ShareStudio, coverCandidates, useCountUp } from './Wrapped';
import { jukebox } from './jukebox';

const serif = { className: 'font-cormorant' };

const BLACK = '#000';
const CREAM = '#f2ead8';
const AMBER = '#e9a23b';
const DIM = 'rgba(242,234,216,0.62)';
const EASE = [0.4, 0, 0.2, 1] as const;

// Subtitles: at most 17 characters a second, between 4 and 9 seconds a scene.
const readMs = (text: string, extra = 1800) => Math.min(9000, Math.max(4000, (text.length / 17) * 1000 + extra));
const T = (n: number) => `min(${n}cqmin,${+(n * 0.55).toFixed(2)}cqmax)`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const fmt = (n: number) => n.toLocaleString('en-US');
const date = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
const clock = (iso: string) => {
  const h = +iso.slice(11, 13), m = iso.slice(14, 16);
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
};
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const hoursOf = (plays: number) => fmt(Math.round((plays * 3.5) / 60));
const pct = (x: number) => `${Math.round(x * 100)}%`;
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${fmt(n)} times`);
const countryName = (() => {
  const names = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
  return (code: string) => names?.of(code) ?? code;
})();

// ── Text ─────────────────────────────────────────────────────────────────────

/** Text that comes into focus, the way a title fades up out of black. */
function Reveal({ children, delay = 0, className = '', style }: { children: ReactNode; delay?: number; className?: string; style?: React.CSSProperties }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} style={style}
      initial={reduce ? { opacity: 0 } : { opacity: 0, filter: 'blur(14px)', y: 10 }}
      animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
      transition={{ duration: 1.2, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/** Centred title card. */
function Card({ children }: { children: ReactNode }) {
  return <div className="absolute inset-x-0 cine-frame flex flex-col items-center justify-center text-center px-[8cqw] gap-[min(2.4cqmin,1.4cqmax)]">{children}</div>;
}

/** Lower third, bottom left of the frame, like a name card in a documentary. */
function Lower({ children }: { children: ReactNode }) {
  return <div className="absolute cine-lower flex flex-col gap-[min(1.4cqmin,0.8cqmax)] max-w-[min(86cqw,120cqmin)]">{children}</div>;
}

const Small = ({ children, delay = 0, color = AMBER }: { children: ReactNode; delay?: number; color?: string }) => (
  <Reveal delay={delay} className="font-sans font-semibold" style={{ fontSize: T(2.8), color, letterSpacing: '0.24em', textTransform: 'uppercase' }}>{children}</Reveal>
);
const Big = ({ children, delay = 0.3, size = 11, italic = false }: { children: ReactNode; delay?: number; size?: number; italic?: boolean }) => (
  <Reveal delay={delay} className={`${serif.className} ${italic ? 'italic' : ''}`} style={{ fontSize: T(size), lineHeight: 0.98, color: CREAM, fontWeight: 500, textWrap: 'balance', textShadow: '0 4px 30px rgba(0,0,0,0.6)' }}>{children}</Reveal>
);
const Body = ({ children, delay = 0.9 }: { children: ReactNode; delay?: number }) => (
  <Reveal delay={delay} className="font-sans" style={{ fontSize: T(3.4), color: DIM, lineHeight: 1.45, textWrap: 'balance' }}>{children}</Reveal>
);

// ── Backdrop: video, or a cover with a slow push in ──────────────────────────

/**
 * An official music video from YouTube, cropped past its edges and graded
 * like the rest. It starts muted (browsers allow that) and is unmuted and
 * faded in through the player API; if the browser keeps it muted, the song's
 * own clip plays instead so the scene is never silent.
 */
function YouTubeLayer({ v, muted, leaving, standby, onRolling, onSilent }: {
  v: YtVideo; muted: boolean; leaving: boolean; standby: boolean; onRolling: () => void; onSilent: () => void;
}) {
  const standbyRef = useRef(standby);
  const ref = useRef<HTMLIFrameElement>(null);
  const vol = useRef<AnimationPlaybackControls | null>(null);
  const started = useRef(false);
  const heardMuted = useRef<boolean | null>(null);
  const cmd = useCallback((func: string, args: unknown[] = []) => {
    ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }, []);
  const mutedRef = useRef(muted);
  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    cmd('setVolume', [0]);
    if (!mutedRef.current) cmd('unMute');
    vol.current = animate(0, 70, { duration: 1.6, onUpdate: (x) => cmd('setVolume', [Math.round(x)]) });
  }, [cmd]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== 'string') return;
      let d: { event?: string; info?: { playerState?: number; muted?: boolean } | number };
      try { d = JSON.parse(e.data); } catch { return; }
      if (d.event === 'onReady' && !standbyRef.current) start();
      const info = typeof d.info === 'object' ? d.info : undefined;
      const state = d.event === 'onStateChange' ? d.info : info?.playerState;
      if (state === 1) onRolling();
      if (typeof info?.muted === 'boolean') heardMuted.current = info.muted;
    };
    window.addEventListener('message', onMsg);
    return () => { window.removeEventListener('message', onMsg); vol.current?.stop(); };
  }, [start, onRolling]);
  // Waiting in the wings (the next scene's video), it plays muted and hidden;
  // on its scene it is unmuted and faded in, already past YouTube's buttons.
  useEffect(() => {
    standbyRef.current = standby;
    if (standby) return;
    const t0 = setTimeout(start, 50);
    const t1 = setTimeout(() => { if (!mutedRef.current) cmd('unMute'); }, 1500);
    // Still muted after we asked for sound: the browser refused it.
    const t2 = setTimeout(() => { if (!mutedRef.current && heardMuted.current === true) onSilent(); }, 5000);
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); };
  }, [standby, start, cmd, onSilent]);
  useEffect(() => {
    mutedRef.current = muted;
    if (started.current) cmd(muted ? 'mute' : 'unMute');
  }, [muted, cmd]);
  useEffect(() => {
    if (!leaving) return;
    vol.current?.stop();
    vol.current = animate(70, 0, { duration: 0.8, onUpdate: (x) => cmd('setVolume', [Math.round(x)]) });
    const t = setTimeout(() => cmd('pauseVideo'), 850);
    return () => clearTimeout(t);
  }, [leaving, cmd]);

  const origin = typeof window === 'undefined' ? '' : encodeURIComponent(window.location.origin);
  const src = `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&rel=0&start=${v.start}&loop=1&playlist=${v.id}&enablejsapi=1&origin=${origin}`;
  return (
    <iframe ref={ref} src={src} title="Music video" allow="autoplay; encrypted-media" tabIndex={-1} aria-hidden
      className="cine-yt cine-grade"
      onLoad={() => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: v.id, channel: 'widget' }), '*')} />
  );
}

/**
 * One song's picture and sound. Fades in; when leaving, fades out and always
 * stops. The player removes it after the fade, so at most two ever exist.
 */
function Backdrop({ song, art, video, yt, muted, dim, cover, leaving, standby }: {
  song: WSong | null; art: string; video: string | null; yt: YtVideo | null; muted: boolean; dim: number; cover: boolean; leaving: boolean;
  /** Loaded ahead for the next scene: playing silently, not shown. */
  standby: boolean;
}) {
  const mutedRef = useRef(muted);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  const reduce = useReducedMotion();
  const media = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const fade = useRef<AnimationPlaybackControls | null>(null);
  const [rolling, setRolling] = useState(false);
  const [ytShown, setYtShown] = useState(false);
  const [ytSilent, setYtSilent] = useState(false);
  // YouTube shows its own play buttons for the first seconds of playback;
  // the cover stays up until they have gone.
  const ytTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onYtRolling = useCallback(() => {
    if (!ytTimer.current) ytTimer.current = setTimeout(() => setYtShown(true), 3500);
  }, []);
  useEffect(() => () => { if (ytTimer.current) clearTimeout(ytTimer.current); }, []);
  const onYtSilent = useCallback(() => setYtSilent(true), []);
  const tube = !video && yt ? yt : null;
  // A YouTube video is picture only: browsers may keep a frame from another
  // site muted, so the song's own clip carries the sound. Only a song with no
  // clip at all takes its sound from YouTube.
  const tubeSound = !!tube && !song?.preview && !ytSilent;
  const src = video ?? (tubeSound ? null : song?.preview ?? null);

  useEffect(() => {
    const m = media.current;
    if (!m || !src) return;
    if (standby) {
      // A video warms up silently so it is already rolling on its scene.
      if (m instanceof HTMLVideoElement) { m.muted = true; m.volume = 0; m.play().catch(() => {}); }
      return () => m.pause();
    }
    m.muted = mutedRef.current;
    m.volume = 0;
    m.play().catch((e: DOMException) => {
      // Sound refused (some phones): play the picture silently instead. An
      // interrupted play (the scene changed) is not a refusal.
      if (e.name !== 'NotAllowedError') return;
      m.muted = true;
      m.play().catch(() => {});
    });
    fade.current = animate(0, 0.75, { duration: 1.4, onUpdate: (v) => { m.volume = v; } });
    return () => { fade.current?.stop(); m.pause(); };
  }, [src, standby]);
  // A layer waiting in the wings is never heard, whatever the mute button says.
  useEffect(() => {
    if (media.current) media.current.muted = muted || standby;
  }, [muted, standby]);
  useEffect(() => {
    const m = media.current;
    if (!leaving || !m) return;
    fade.current?.stop();
    fade.current = animate(m.volume, 0, { duration: 0.8, onUpdate: (v) => { m.volume = v; } });
    const t = setTimeout(() => m.pause(), 850);
    return () => clearTimeout(t);
  }, [leaving]);

  const srcs = coverCandidates(art, song?.art);
  return (
    <motion.div className="absolute inset-0 overflow-hidden cine-weave" initial={{ opacity: 0 }} animate={{ opacity: leaving || standby ? 0 : 1 }} transition={{ duration: leaving ? 0.9 : 1.2, ease: EASE }}>
      {srcs.length > 0 && (
        <>
          <Art srcs={srcs} alt="" className="absolute inset-0 w-full h-full object-cover cine-grade-blur" />
          <motion.div className="absolute cine-cover"
            initial={{ scale: 1, opacity: 0 }} animate={{ scale: reduce ? 1 : 1.08, opacity: rolling || ytShown || !cover ? 0 : 1 }}
            transition={{ scale: { duration: 14, ease: 'linear' }, opacity: { duration: 1.2 } }}>
            <Art srcs={srcs} alt={song ? `${song.title} cover` : ''} className="w-full h-full object-cover" />
          </motion.div>
        </>
      )}
      {tube && (
        <motion.div className="absolute inset-0 overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: ytShown ? 1 : 0 }} transition={{ duration: 1.4 }}>
          <YouTubeLayer v={tube} muted={muted || !tubeSound} leaving={leaving} standby={standby} onRolling={onYtRolling} onSilent={onYtSilent} />
        </motion.div>
      )}
      {video ? (
        <motion.video ref={media as React.Ref<HTMLVideoElement>} src={video} className="absolute inset-0 w-full h-full object-cover cine-grade cine-push"
          playsInline loop preload="auto" muted={muted} onPlaying={() => setRolling(true)}
          initial={{ opacity: 0 }} animate={{ opacity: rolling ? 1 : 0 }} transition={{ duration: 1.4 }} />
      ) : src ? (
        <audio ref={media as React.Ref<HTMLAudioElement>} src={src} loop preload="auto" />
      ) : null}
      {srcs.length > 0 && (video || tube) && <Art srcs={srcs} alt="" className="absolute inset-0 w-full h-full object-cover cine-wash" />}
      <motion.div className="absolute inset-0" style={{ background: BLACK }} animate={{ opacity: dim }} transition={{ duration: 1.2, ease: EASE }} />
    </motion.div>
  );
}

// ── Scenes ───────────────────────────────────────────────────────────────────

interface Scene {
  id: string;
  /** The song whose picture and sound play; 'keep' carries the previous one. */
  song: WSong | null | 'keep';
  art?: string;
  /** How dark the picture is behind the text, 0 to 1. */
  dim: number;
  ms: number;
  hold?: boolean;
  /** Text sits in a lower third, leaving room to show the cover. */
  lower?: boolean;
  /** The big moments open to the full frame, the way IMAX shots do. */
  imax?: boolean;
  /** A watch ticks under the scene. */
  tick?: boolean;
  /** Keep the cover on screen instead of a video: an album is its cover. */
  still?: boolean;
  view: (ctx: Ctx) => ReactNode;
}
interface Ctx { paused: boolean; start: () => void; replay: () => void; share: () => void; years: number[]; locked: number[]; year: number; onYear: (y: number) => void; onCut: () => void }

function RunningTime({ minutes }: { minutes: number }) {
  const n = useCountUp(minutes, true, 2600, 500);
  return <Big size={20}>{fmt(n)}</Big>;
}

const SIGN = '';

/** Types a line out, the way a timestamp comes up on a black screen. */
function Typed({ text }: { text: string }) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(reduce ? text.length : 0);
  useEffect(() => {
    if (reduce || n >= text.length) return;
    const t = setTimeout(() => setN((x) => x + 1), n === 0 ? 700 : 55);
    return () => clearTimeout(t);
  }, [n, text, reduce]);
  return (
    <div className="font-mono" style={{ fontSize: T(3.6), color: CREAM, letterSpacing: '0.04em' }}>
      {text.slice(0, n)}<span style={{ opacity: n < text.length ? 1 : 0.5, color: AMBER }}>|</span>
    </div>
  );
}

/** Every month's cover, cut fast, before the credits. */
function Montage({ months, year, paused }: { months: { name: string; art: string; era: string | null }[]; year: number; paused: boolean }) {
  const [i, setI] = useState(-1);
  useEffect(() => {
    if (paused || i >= months.length) return;
    const t = setTimeout(() => setI((x) => x + 1), i < 0 ? 900 : 640);
    return () => clearTimeout(t);
  }, [i, paused, months.length]);
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: BLACK }}>
      {months.map((m, k) => (
        <div key={m.name} className="absolute inset-0" style={{ opacity: k === i ? 1 : 0 }}>
          <Art srcs={coverCandidates(m.art)} alt="" className={`absolute inset-0 w-full h-full object-cover cine-grade ${k === i ? 'cine-snap' : ''}`} />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent 55%)' }} />
          <div className="absolute inset-x-0 cine-frame flex flex-col justify-end items-center pb-[6cqh] text-center">
            <div className="font-sans font-semibold" style={{ fontSize: T(2.6), color: AMBER, letterSpacing: '0.24em', textTransform: 'uppercase' }}>{m.name}</div>
            {m.era && <div className={`${serif.className} italic`} style={{ fontSize: T(7), color: CREAM }}>{m.era}</div>}
          </div>
        </div>
      ))}
      {i < 0 && <Card><Small>Previously</Small></Card>}
      {i >= months.length && <Card><Big size={16} italic>One year.</Big><Body delay={0.4}>{months.length} chapters of {year}.</Body></Card>}
    </div>
  );
}

/** A slow letter over the song that stayed. */
function Letter({ lines, sign }: { lines: string[]; sign: string }) {
  return (
    <div className="absolute inset-x-0 cine-frame flex flex-col justify-center px-[10cqw] gap-[min(2.2cqmin,1.3cqmax)]">
      <Reveal delay={0.6} className={`${serif.className} italic`} style={{ fontSize: T(8), color: CREAM }}>Dear you,</Reveal>
      {lines.map((l, k) => (
        <Reveal key={k} delay={2 + k * 2.6} className={serif.className} style={{ fontSize: T(4.6), color: k === lines.length - 1 ? AMBER : CREAM, lineHeight: 1.35 }}>{l}</Reveal>
      ))}
      {sign && <Reveal delay={2.4 + lines.length * 2.6} className={`${serif.className} italic`} style={{ fontSize: T(5.4), color: CREAM }}>{sign}</Reveal>}
    </div>
  );
}

function buildScenes(r: WrappedReport, playable: (s: WSong) => boolean): Scene[] {
  const J = jukebox(r, playable);
  const s: Scene[] = [];
  const top = r.topSongs[0];

  s.push({
    id: 'open', song: null, dim: 1, ms: 0, hold: true,
    view: ({ start }) => (
      <Card>
        <Small>Now showing</Small>
        <Big size={26} delay={0.5}>{r.year}</Big>
        <Body delay={1.1}>A year in music, in {fmt(r.totals.plays)} plays.</Body>
        <Reveal delay={1.8}>
          <button type="button" onClick={(e) => { e.stopPropagation(); start(); }}
            onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
            className="cine-btn mt-[min(3cqmin,1.6cqmax)] flex items-center gap-3 font-sans font-semibold"
            style={{ fontSize: T(3.4) }}>
            <FiPlay /> Play the film
          </button>
          <div className="font-sans mt-3" style={{ fontSize: T(2.6), color: DIM }}>Best with sound on.</div>
        </Reveal>
      </Card>
    ),
  });

  // Out of order: open on the loudest day, cut to black, then go back to
  // where the year began. The film returns to this day later.
  const big = r.biggestDay;
  const gapDays = Math.round((Date.parse(big.date.slice(0, 10)) - Date.parse(r.firstPlay.at.slice(0, 10))) / 86_400_000);
  const monthsBack = Math.round(gapDays / 30.4);
  const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
  const earlier = gapDays < 1 ? 'Earlier that day' : gapDays < 45 ? `${gapDays} days earlier` : `${WORDS[monthsBack] ?? monthsBack} month${monthsBack === 1 ? '' : 's'} earlier`;
  s.push({
    id: 'flash', song: J.exact(big.song), dim: 0.5, ms: 6500, tick: true,
    view: () => (
      <Lower>
        <Small>{date(big.date)}</Small>
        <Big size={12} delay={0.5}>{big.plays} songs in one day</Big>
        <Body delay={1.2}>Your loudest day of the year. But this is not where it starts.</Body>
      </Lower>
    ),
  });
  s.push({
    id: 'earlier', song: null, dim: 1, ms: 3200,
    view: () => <Card><Big size={10} italic delay={0.6}>{earlier}</Big></Card>,
  });

  const fp = r.firstPlay;
  s.push({
    id: 'stamp', song: fp, dim: 1, ms: 5200,
    view: () => <Card><Typed text={`${date(fp.at)}, ${r.year}. ${clock(fp.at)}.`} /></Card>,
  });
  s.push({
    id: 'cold', song: 'keep', lower: true, dim: 0.55, ms: 8000,
    view: () => (
      <Lower>
        <Small>{date(fp.at)}, {r.year}. {clock(fp.at)}</Small>
        <Big size={10} delay={0.6}>{fp.title}</Big>
        <Body delay={1.3}>{fp.artist}. The first song of your year.</Body>
      </Lower>
    ),
  });

  s.push({
    id: 'title', imax: true, song: 'keep', dim: 0.72, ms: 5500,
    view: () => (
      <Card>
        <Small>Your year</Small>
        <Big size={30} delay={0.4}>{r.year}</Big>
      </Card>
    ),
  });

  const days = Math.floor(r.totals.minutes / 1440), hrs = Math.floor((r.totals.minutes % 1440) / 60);
  const lead = r.topArtists[0];
  s.push({
    id: 'runtime', imax: true, song: J.artist(lead?.topSong) ?? null, art: lead?.art, dim: 0.65, ms: 7500,
    view: () => (
      <Card>
        <Small>Running time</Small>
        <RunningTime minutes={r.totals.minutes} />
        <Body delay={1}>minutes. {days} days and {hrs} hours of music, across {r.totals.activeDays} days of the year.</Body>
      </Card>
    ),
  });

  s.push({
    id: 'starring', song: 'keep', dim: 0.8, ms: 3800,
    view: () => <Card><Big size={12} italic>Starring</Big></Card>,
  });
  r.topArtists.slice(0, 5).forEach((a, i) => {
    const line = `${fmt(a.plays)} plays. ${Math.round(a.share * 100)}% of your year.${i === 0 && a.monthsAtTop > 1 ? ` Top of ${a.monthsAtTop} months.` : ''}`;
    s.push({
      id: `star-${i}`, song: J.artist(a.topSong)!, lower: true, art: a.art, dim: 0.4, ms: readMs(line, 3000),
      view: () => (
        <Lower>
          <Small>{i === 0 ? 'In the leading role' : `Billed ${['', 'second', 'third', 'fourth', 'fifth'][i]}`}</Small>
          <Big size={12} delay={0.4}>{a.name}</Big>
          <Body delay={1}>{line}</Body>
        </Lower>
      ),
    });
  });

  // Act: the records. The top five albums counted down, each on its own cover.
  const albums = r.topAlbums.slice(0, 5);
  if (albums.length) {
    s.push({
      id: 'records', song: 'keep', dim: 0.85, ms: 4200,
      view: () => <Card><Small>Front to back</Small><Big size={12} italic delay={0.5}>Your top {albums.length} albums</Big></Card>,
    });
    [...albums].reverse().forEach((al) => {
      const n = albums.indexOf(al) + 1;
      const tune = J.exact({ title: al.song.title, artist: al.song.artist, plays: al.plays, art: al.art, preview: al.preview })!;
      const line = `${al.artist}. ${fmt(al.plays)} plays. Played most: ${al.song.title}.`;
      s.push({
        id: `album-${n}`, song: tune, art: al.art, still: true, lower: true, dim: 0.35, ms: readMs(line, n === 1 ? 4200 : 3400),
        view: () => (
          <Lower>
            <Small>No. {n} album</Small>
            <Big size={n === 1 ? 11 : 9} italic delay={0.5}>{al.album}</Big>
            <Body delay={1.1}>{line}</Body>
          </Lower>
        ),
      });
    });
  }

  const months = r.months.filter((m) => m.plays > 0 && m.song);
  if (months.length) {
    s.push({
      id: 'chapters', song: 'keep', dim: 0.82, ms: 4200,
      view: () => <Card><Small>In {months.length} chapters</Small><Big size={12} italic delay={0.5}>The year, month by month</Big></Card>,
    });
  }
  for (const m of months) {
    const top = m.song!;
    // A month's top song that already had its moment gives way to the
    // month's next most played, and the card says which is playing.
    const song = J.heard(top) ? J.fresh(m.songs.filter((x) => x.title !== top.title || x.artist !== top.artist), m.artist) ?? J.exact(top)! : J.exact(top)!;
    const swapped = song !== top;
    const line = swapped ? `${top.title} ruled the month. Playing: ${song.title}, ${song.artist}.` : `Song of the month: ${top.title}, ${top.artist}.`;
    s.push({
      id: `month-${m.month}`, song, lower: true, art: song.art || m.artistArt, dim: 0.45, ms: readMs(line, 4200),
      view: () => (
        <>
          <Lower>
            <Small>Chapter {ROMAN[m.month]}. {MONTHS[m.month]}</Small>
            <Big size={11} italic delay={0.5}>{m.era ?? MONTHS[m.month]}</Big>
            <Body delay={1.1}>{fmt(m.plays)} plays{m.artist ? `, mostly ${m.artist}` : ''}.</Body>
            <Reveal delay={1.7} className={`${serif.className} italic`} style={{ fontSize: T(4.4), color: CREAM, marginTop: T(1) }}>
              {swapped
                ? <>{top.title} ruled the month. Playing: {song.title}, {song.artist}, {times(song.plays)}.</>
                : <>Song of the month: {top.title}, {top.artist}. {times(top.plays)[0].toUpperCase() + times(top.plays).slice(1)}.</>}
            </Reveal>
          </Lower>
        </>
      ),
    });
  }

  const loop = r.loop;
  if (loop.count > 1) {
    s.push({
      id: 'loop', song: J.exact(loop), dim: 0.5, ms: 7000,
      view: () => (
        <Card>
          <Small>{date(loop.date)}</Small>
          <Big size={13} delay={0.5}>{loop.count} times in a row</Big>
          <Body delay={1.2}>{loop.title}, {loop.artist}. Nothing else would do.</Body>
        </Card>
      ),
    });
  }

  const am = r.insights.threeAm;
  if (am) {
    s.push({
      id: 'three-am', song: am, lower: true, dim: 0.55, ms: 7000,
      view: () => (
        <Lower>
          <Small>3:00 AM</Small>
          <Big size={10} delay={0.5}>{am.title}</Big>
          <Body delay={1.1}>When the city slept, this was playing. {am.nightPlays} plays between 2 and 4 in the morning.</Body>
        </Lower>
      ),
    });
  }

  s.push({
    id: 'return', song: big.song, dim: 0.55, ms: 7000,
    view: () => (
      <Card>
        <Small>Back to {date(big.date)}</Small>
        <Big size={13} delay={0.5}>{big.plays} songs in one day</Big>
        <Body delay={1.1}>Now you know how you got here. It kept coming back to {big.song.title}.</Body>
      </Card>
    ),
  });

  if (r.streak.days > 1) {
    s.push({
      id: 'streak', song: 'keep', dim: 0.85, ms: 5500,
      view: () => (
        <Card>
          <Big size={13}>{r.streak.days} days in a row</Big>
          <Body delay={0.9}>without a day of silence, {date(r.streak.from)} to {date(r.streak.to)}.</Body>
        </Card>
      ),
    });
  }

  const c = r.insights.constant;
  if (c && c.months >= 3) {
    s.push({
      id: 'constant', song: c, lower: true, dim: 0.5, ms: 7000,
      view: () => (
        <Lower>
          <Small>The one that never left</Small>
          <Big size={10} delay={0.5}>{c.title}</Big>
          <Body delay={1.1}>{c.artist}. Played in {c.months} of 12 months.</Body>
        </Lower>
      ),
    });
  }

  // Act: the world tour. Languages other than English, Latin first.
  const lat = r.insights.latin;
  const beyond = r.insights.beyond;
  const tongues = r.insights.languages.filter((l) => l.name !== 'English' && l.song && l.plays >= 10 && !(lat && (l.name === 'Spanish & Latin' || l.name === 'Portuguese')));
  if (beyond && (lat || tongues.length)) {
    s.push({
      id: 'tour', song: J.artist(lat?.song ?? tongues[0].song) ?? null, dim: 0.78, ms: 6500,
      view: () => (
        <Card>
          <Small>A world tour</Small>
          <Big size={13} delay={0.5}>{beyond.languages + 1} worlds of music</Big>
          <Body delay={1.1}>{fmt(beyond.plays)} plays, about {hoursOf(beyond.plays)} hours, of music from outside the English-speaking world.</Body>
        </Card>
      ),
    });
    if (lat) {
      s.push({
        id: 'latin', song: J.artist(lat.song)!, art: lat.art, dim: 0.45, ms: 8000, lower: true,
        view: () => (
          <Lower>
            <Small>Your Latin year</Small>
            <Big size={12} delay={0.5}>{fmt(lat.plays)} plays</Big>
            <Body delay={1.1}>Spanish, Portuguese and Latin music, {pct(lat.share)} of your year. Led by {andList(lat.artists)}.</Body>
          </Lower>
        ),
      });
    }
    tongues.slice(0, 3).forEach((l) => {
      const tune = J.artist(l.song)!;
      const line = `${fmt(l.plays)} plays of ${l.name} music. Led by ${andList(l.artists)}.`;
      s.push({
        id: `lang-${l.name}`, song: tune, dim: 0.45, ms: readMs(line, 3600), lower: true,
        view: () => (
          <Lower>
            <Small>{l.name}</Small>
            <Big size={10} delay={0.5}>{tune.title}</Big>
            <Body delay={1.1}>{line}</Body>
          </Lower>
        ),
      });
    });
  }

  // Act: off the radar. How far from the mainstream the year went.
  const ug = r.insights.underground;
  if (ug && ug.smallArtists >= 3) {
    s.push({
      id: 'radar', song: J.artist(ug.champion?.song) ?? 'keep', art: ug.champion?.art, dim: 0.8, ms: 7500,
      view: () => (
        <Card>
          <Small>Off the radar</Small>
          <Big size={22} delay={0.5}>{pct(ug.share)}</Big>
          <Body delay={1.1}>of your listening went to artists with fewer than 500,000 listeners. {fmt(ug.smallArtists)} of them made your year. The giants got {pct(ug.giants)}.</Body>
        </Card>
      ),
    });
    const champ = ug.champion;
    if (champ) {
      s.push({
        id: 'champion', song: 'keep', art: champ.art, dim: 0.42, ms: 7500, lower: true,
        view: () => (
          <Lower>
            <Small>The one you championed</Small>
            <Big size={12} delay={0.5}>{champ.name}</Big>
            <Body delay={1.1}>{fmt(champ.listeners)} listeners on Last.fm. You played them {fmt(champ.plays)} times.</Body>
          </Lower>
        ),
      });
    }
    const rare = ug.rarest;
    if (rare) {
      s.push({
        id: 'rarest', song: J.artist(rare.song)!, art: rare.art, dim: 0.42, ms: 7000, lower: true,
        view: () => (
          <Lower>
            <Small>The rarest find</Small>
            <Big size={12} delay={0.5}>{rare.name}</Big>
            <Body delay={1.1}>Only {fmt(rare.listeners)} listeners on Last.fm. You played them {fmt(rare.plays)} times.</Body>
          </Lower>
        ),
      });
    }
    const hl = ug.loop;
    if (hl) {
      s.push({
        id: 'hidden-loop', song: hl, dim: 0.55, ms: 7000,
        view: () => (
          <Card>
            <Small>Your hidden loop. {date(hl.date)}</Small>
            <Big size={13} delay={0.5}>{hl.count} times in a row</Big>
            <Body delay={1.1}>{hl.title}, by {hl.artist}: an artist with {fmt(hl.listeners)} listeners.</Body>
          </Card>
        ),
      });
    }
  }

  // Act: the discovery reel. The longest run of songs never heard before.
  const spree = r.insights.spree;
  if (spree) {
    s.push({
      id: 'reel', tick: true, song: J.artist(spree.keepers[0] ?? spree.songs[0])!, dim: 0.82, ms: 9500,
      view: () => (
        <Card>
          <Small>The discovery reel. {date(spree.date)}, {clock(spree.start)}</Small>
          <Reel songs={spree.songs} />
          <Big size={11} delay={0.4}>{spree.count} new artists, one sitting</Big>
          <Body delay={1}>Never heard before, one after another.</Body>
        </Card>
      ),
    });
    const keep = spree.keepers[0];
    if (keep) {
      const line = `Met that day, still with you: ${fmt(keep.plays)} plays of ${keep.title} this year.${spree.gone ? ` ${spree.gone} others from that sitting you never played again.` : ''}`;
      s.push({
        id: 'kept', song: J.exact(keep), dim: 0.45, ms: readMs(line, 3400), lower: true,
        view: () => (
          <Lower>
            <Small>What you kept</Small>
            <Big size={11} delay={0.5}>{keep.artist}</Big>
            <Body delay={1.1}>{line}</Body>
          </Lower>
        ),
      });
    }
  }
  const dh = r.insights.discoveryHour, dd = r.insights.discoveryDay?.date === spree?.date ? null : r.insights.discoveryDay;
  if (dh || dd) {
    s.push({
      id: 'discovery-hour', song: J.artist(dd?.song) ?? 'keep', dim: 0.8, ms: 7500,
      view: () => (
        <Card>
          <Small>Your discovery hour</Small>
          {dh && <Big size={20} delay={0.5}>{hourLabel(dh.hour)}</Big>}
          {dh && <Body delay={1}>{pct(dh.share)} of what you played at this hour was new to you.</Body>}
          {dd && <Body delay={1.5}>Your biggest day of finding things: {date(dd.date)}, {dd.count} new artists. The one that lasted: {dd.song.artist}.</Body>}
        </Card>
      ),
    });
  }

  const five = r.topSongs.slice(0, 5);
  if (five.length) {
    s.push({
      id: 'countdown', tick: true, song: 'keep', dim: 0.85, ms: 4200,
      view: () => <Card><Small>The countdown</Small><Big size={12} italic delay={0.5}>Your {five.length} biggest songs</Big></Card>,
    });
    [...five].reverse().forEach((t) => {
      const n = five.indexOf(t) + 1;
      s.push({
        id: `top-${n}`, imax: n === 1, song: t, lower: true, dim: 0.4, ms: n === 1 ? 8000 : 6000,
        view: () => (
          <Lower>
            <Reveal className={serif.className} style={{ fontSize: T(n === 1 ? 22 : 16), color: AMBER, lineHeight: 0.9 }}>No. {n}</Reveal>
            <Big size={n === 1 ? 11 : 9} delay={0.6}>{t.title}</Big>
            <Body delay={1.2}>{t.artist}. {fmt(t.plays)} plays. At its peak, {t.peakDay.plays} in one day, {date(t.peakDay.date)}.</Body>
          </Lower>
        ),
      });
    });
  }

  s.push({
    id: 'protagonist', imax: true, song: top ?? 'keep', dim: 0.75, ms: readMs(r.personality.line, 4000),
    view: () => (
      <Card>
        <Small>And the protagonist</Small>
        <Big size={14} italic delay={0.6}>{r.personality.name}</Big>
        <Body delay={1.3}>{r.personality.line}</Body>
      </Card>
    ),
  });

  if (r.countries.length > 1) {
    const where = r.countries.slice(0, 4).map((x) => countryName(x.code));
    s.push({
      id: 'locations', song: 'keep', dim: 0.85, ms: 6000,
      view: () => (
        <Card>
          <Small>Filmed on location</Small>
          <Big size={12} delay={0.5}>In {r.countries.length} countries</Big>
          <Body delay={1.1}>Artists from {where.join(', ')}{r.countries.length > 4 ? ' and more' : ''}.</Body>
        </Card>
      ),
    });
  }

  const reel = r.months.filter((m) => m.plays > 0 && (m.song?.art || m.artistArt))
    .map((m) => ({ name: MONTHS[m.month], art: m.song?.art || m.artistArt || '', era: m.era ?? null }));
  if (reel.length >= 6) {
    s.push({
      id: 'montage', song: J.exact(top) ?? 'keep', dim: 0.2, ms: 900 + reel.length * 640 + 1800,
      view: (ctx) => <Montage months={reel} year={r.year} paused={ctx.paused} />,
    });
  }

  {
    const a = r.topArtists[0], c = r.insights.constant;
    const lines = [
      `${r.year} began on ${date(fp.at)} with ${fp.title}.`,
      a && `${a.name} became home: ${fmt(a.plays)} plays.`,
      c && c.months >= 3 && `${c.title} never left. It was there in ${c.months} of 12 months.`,
      `All of it adds up to ${days} days and ${hrs} hours of music.`,
      `Whatever ${r.year + 1} sounds like, meet it with the volume up.`,
    ].filter(Boolean) as string[];
    const stay = c && c.months >= 3 && playable(c) ? c : top;
    s.push({
      id: 'letter', song: stay ? J.exact(stay) : 'keep', dim: 0.86, ms: 3200 + lines.length * 2600 + 4200,
      view: () => <Letter lines={lines} sign={SIGN} />,
    });
  }

  s.push({
    // A song not heard yet carries the credits; the first song already opened the film.
    id: 'credits', song: J.fresh([...r.topSongs, ...r.pool]) ?? 'keep', dim: 0.85, ms: 34000,
    view: (ctx) => <Credits r={r} paused={ctx.paused} />,
  });

  const lp = r.lastPlay;
  if (lp) {
    const sofar = new Date().getFullYear() === r.year;
    s.push({
      id: 'post', song: playable(lp) ? J.exact(lp) : 'keep', lower: true, dim: 0.55, ms: 9500,
      view: () => (
        <Lower>
          <Small>After the credits</Small>
          <Big size={10} italic delay={0.6}>{lp.title}</Big>
          <Body delay={1.3}>{lp.artist}. The last song of {r.year}{sofar ? ' so far' : ''}, {date(lp.at)} at {clock(lp.at)}.</Body>
          <Body delay={2.6}>The next one is already waiting.</Body>
        </Lower>
      ),
    });
  }

  s.push({
    id: 'end', song: 'keep', dim: 0.9, ms: 0, hold: true,
    view: (ctx) => <End r={r} ctx={ctx} />,
  });
  return s;
}

function Credits({ r, paused }: { r: WrappedReport; paused: boolean }) {
  const block = (title: string, lines: string[]) => lines.length > 0 && (
    <div className="flex flex-col gap-[min(1cqmin,0.6cqmax)]">
      <div className="font-sans font-semibold" style={{ fontSize: T(2.4), color: AMBER, letterSpacing: '0.24em', textTransform: 'uppercase' }}>{title}</div>
      {lines.map((l) => <div key={l} className={serif.className} style={{ fontSize: T(4.4), color: CREAM }}>{l}</div>)}
    </div>
  );
  const eras = r.months.filter((m) => m.era).map((m) => `${MONTHS[m.month]}. ${m.era}`);
  return (
    <div className="absolute inset-x-0 cine-frame overflow-hidden">
      <div style={{ animationPlayState: paused ? 'paused' : 'running' }} className="cine-roll absolute inset-x-0 flex flex-col items-center text-center gap-[min(7cqmin,4cqmax)] px-[8cqw]">
        <div className={`${serif.className} italic`} style={{ fontSize: T(9), color: CREAM }}>Your Year {r.year}</div>
        {block('Starring', r.topArtists.map((a) => a.name))}
        {block('Featuring', r.topSongs.map((t) => `${t.title}, ${t.artist}`))}
        {block('Albums', r.topAlbums.map((a) => `${a.album}, ${a.artist}`))}
        {block('Chapters', eras)}
        {block('Filmed in', r.countries.slice(0, 8).map((x) => countryName(x.code)))}
        {block('Running time', [`${fmt(r.totals.minutes)} minutes`, `${fmt(r.totals.plays)} plays`, `${fmt(r.totals.songs)} songs by ${fmt(r.totals.artists)} artists`])}
        <div className="font-sans" style={{ fontSize: T(2.8), color: DIM }}>Every figure in this film was counted from your listening.</div>
      </div>
    </div>
  );
}

function End({ r, ctx }: { r: WrappedReport; ctx: Ctx }) {
  const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onPointerUp: (e: React.PointerEvent) => e.stopPropagation() };
  const others = ctx.years.filter((y) => y !== r.year);
  return (
    <Card>
      <Big size={16} italic>The end</Big>
      <Body delay={0.6}>See you next year.</Body>
      <Reveal delay={1.2} className="flex flex-wrap justify-center gap-3 mt-[min(3cqmin,1.6cqmax)]">
        <button type="button" {...stop} onClick={(e) => { e.stopPropagation(); ctx.replay(); }} className="cine-btn font-sans font-semibold" style={{ fontSize: T(3) }}>Watch again</button>
        <button type="button" {...stop} onClick={(e) => { e.stopPropagation(); ctx.share(); }} className="cine-btn font-sans font-semibold" style={{ fontSize: T(3) }}>Make a share card</button>
        <button type="button" {...stop} onClick={(e) => { e.stopPropagation(); ctx.onCut(); }} className="cine-btn font-sans font-semibold" style={{ fontSize: T(3) }}>Watch the comic version</button>
      </Reveal>
      {others.length > 0 && (
        <Reveal delay={1.6} className="flex flex-wrap justify-center items-center gap-2 mt-2">
          <span className="font-sans" style={{ fontSize: T(2.6), color: DIM }}>Other years</span>
          {others.map((y) => {
            const shut = ctx.locked.includes(y);
            return (
              <button key={y} type="button" {...stop} disabled={shut} title={shut ? `Opens December ${UNLOCK_DAY}` : undefined}
                onClick={(e) => { e.stopPropagation(); ctx.onYear(y); }}
                className={`cine-chip ${serif.className}`} style={{ fontSize: T(3.4) }}>
                {y}{shut ? ` (Dec ${UNLOCK_DAY})` : ''}
              </button>
            );
          })}
        </Reveal>
      )}
    </Card>
  );
}

// ── A watch ticking, made in the browser so there is no sound file ─────────

function useTick(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const ctx = new AudioContext();
    let n = 0;
    const tick = () => {
      // A short burst of noise through a narrow band: the click of a watch.
      const len = Math.floor(ctx.sampleRate * 0.025);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / len) ** 6;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = n++ % 2 ? 3400 : 2700;
      band.Q.value = 5;
      const gain = ctx.createGain();
      gain.gain.value = 0.5;
      src.connect(band).connect(gain).connect(ctx.destination);
      src.start();
    };
    const id = setInterval(tick, 500);
    return () => { clearInterval(id); ctx.close(); };
  }, [on]);
}

// ── Discovery reel: covers cutting fast, like a montage ───────────────────

function Reel({ songs: all }: { songs: WSong[] }) {
  const songs = all.filter((x) => x.art);
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % songs.length), 650);
    return () => clearInterval(id);
  }, [songs.length]);
  if (songs.length < 2) return null;
  const x = songs[i % songs.length];
  return (
    <div className="relative" style={{ width: T(30), height: T(30) }}>
      <AnimatePresence initial={false}>
        <motion.div key={i} className="absolute inset-0 overflow-hidden" style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.7)' }}
          initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <Art srcs={coverCandidates(x.art)} alt={x.title} className="w-full h-full object-cover" />
        </motion.div>
      </AnimatePresence>
      <div className="absolute -bottom-[1.6em] inset-x-0 font-sans truncate" style={{ fontSize: T(2.6), color: DIM }}>{x.title}</div>
    </div>
  );
}

// ── Loading: coming attractions, then a leader counting down once ─────────────

interface Teaser { plays: number; artists: number; days: number; covers: string[] }

/** While the film is prepared: the year's covers running past on a film strip. */
function Preshow({ year, teaser }: { year: number; teaser: Teaser | null }) {
  const lines = useMemo(() => {
    const steps = ['Cutting the chapters', 'Looking for music videos', 'Finding the artists nobody else knows', 'Tracing the songs you discovered', 'Scoring the soundtrack'];
    const facts = teaser ? [`${fmt(teaser.plays)} plays to develop`, `${fmt(teaser.artists)} artists cast`, `Shot over ${teaser.days} days`] : [];
    return steps.flatMap((st, i) => (facts[i] ? [facts[i], st] : [st]));
  }, [teaser]);
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((x) => x + 1), 3000);
    return () => clearInterval(id);
  }, []);
  const covers = teaser?.covers ?? [];
  const strip = covers.length ? [...covers, ...covers] : [];
  return (
    <div className="absolute inset-0 overflow-hidden flex flex-col items-center justify-center gap-[min(6cqmin,3.3cqmax)]"
      style={{ background: 'radial-gradient(ellipse at center, #1f1a12 0%, #0a0907 70%)', color: CREAM }}
      role="progressbar" aria-label={`Preparing your ${year} film`}>
      <div className="flex flex-col items-center gap-[min(1.4cqmin,0.8cqmax)]">
        <Small>Now developing</Small>
        <Big size={16} delay={0.3}>{year}</Big>
      </div>
      <div className="relative w-full overflow-hidden" style={{ height: T(30), background: '#050505' }}>
        <div className="absolute inset-x-0 top-0 h-[12%] cine-sprockets" />
        <div className="absolute inset-x-0 bottom-0 h-[12%] cine-sprockets" />
        {strip.length > 0 && (
          <div className="absolute top-[16%] bottom-[16%] flex gap-[min(1.6cqmin,0.9cqmax)] cine-strip" style={{ ['--n' as string]: covers.length }}>
            {strip.map((u, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={u} alt="" className="h-full aspect-square object-cover" style={{ filter: 'sepia(0.35) brightness(0.8) contrast(1.05)' }} />
            ))}
          </div>
        )}
      </div>
      <div className="relative h-[min(8cqmin,4.4cqmax)] w-full text-center">
        <AnimatePresence mode="wait">
          <motion.div key={n} className="absolute inset-x-0 font-sans" style={{ fontSize: T(3.4), color: DIM }}
            initial={{ opacity: 0, filter: 'blur(8px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            {lines[n % lines.length]}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** A film leader, 3 2 1, played once when the film is ready. */
function Leader({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(3);
  useEffect(() => {
    if (n === 0) { onDone(); return; }
    const id = setTimeout(() => setN((x) => x - 1), 800);
    return () => clearTimeout(id);
  }, [n, onDone]);
  if (n === 0) return null;
  return (
    <div className="absolute inset-0 grid place-items-center" style={{ background: '#1a1712', color: CREAM }}>
      <div className="relative grid place-items-center" style={{ width: T(46), height: T(46) }}>
        <div key={n} className="absolute inset-0 rounded-full cine-sweep" />
        <div className="absolute inset-[6%] rounded-full border-2" style={{ borderColor: CREAM }} />
        <div className="absolute inset-y-0 left-1/2 w-px" style={{ background: 'rgba(242,234,216,0.5)' }} />
        <div className="absolute inset-x-0 top-1/2 h-px" style={{ background: 'rgba(242,234,216,0.5)' }} />
        <div className={serif.className} style={{ fontSize: T(26), lineHeight: 1, position: 'relative' }}>{n}</div>
      </div>
    </div>
  );
}

// ── Player ───────────────────────────────────────────────────────────────────

export function Cinematic({ year, source, onClose, onYear, onCut }: { source: Source; year: number; onClose: () => void; onYear: (y: number) => void; onCut: () => void }) {
  const [report, setReport] = useState<WrappedReport | null>(null);
  const [videos, setVideos] = useState<Record<string, string>>({});
  const [yts, setYts] = useState<Record<string, YtVideo>>({});
  const [years, setYears] = useState<number[]>([]);
  const [locked, setLocked] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [holding, setHolding] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [teaser, setTeaser] = useState<Teaser | null>(null);
  const [rolled, setRolled] = useState(false);
  const onRolled = useCallback(() => setRolled(true), []);
  const paused = holding || stopped;
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);

  useEffect(() => {
    let live = true;
    source.teaser?.(year).then((t) => { if (live && t) setTeaser(t); }).catch(() => {});
    source.load(year, 'cinematic')
      .then((j) => { if (live) { setReport(j.report); setVideos(j.videos ?? {}); setYts(j.yt ?? {}); setYears(j.years); setLocked(j.locked); } })
      .catch((e) => { if (live) setError(e instanceof TypeError ? OFFLINE : e.message); });
    return () => { live = false; };
  }, [year, attempt, source]);

  const scenes = useMemo(() => {
    if (!report) return [];
    const playable = (x: WSong) => { const k = metaKey(x.title, x.artist); return !!(x.preview || videos[k] || yts[k]); };
    return buildScenes(report, playable);
  }, [report, videos, yts]);
  // Resolve 'keep': each scene shows the song of the last scene that named one.
  const shots = useMemo(() => {
    const out: { song: WSong | null; art: string; video: string | null; yt: YtVideo | null; key: string }[] = [];
    for (const sc of scenes) {
      const last = out[out.length - 1];
      const song = sc.song === 'keep' ? last?.song ?? null : sc.song;
      const art = sc.song === 'keep' ? last?.art ?? '' : sc.art ?? sc.song?.art ?? '';
      const key = song ? metaKey(song.title, song.artist) : 'none';
      // A song with no clip and no video anywhere would leave the scene
      // silent; the music of the scene before carries on under it instead.
      if (song && !song.preview && !videos[key] && !yts[key] && last?.song) { out.push(last); continue; }
      // A still scene shows the cover; its key differs so it is its own layer.
      if (song && sc.song !== 'keep' && sc.still) { out.push({ song, art, video: null, yt: null, key: `still ${key}` }); continue; }
      out.push({ song, art, video: song ? videos[key] ?? null : null, yt: song ? yts[key] ?? null : null, key });
    }
    return out;
  }, [scenes, videos, yts]);
  const scene = scenes[index];
  const shot = shots[index];

  // Picture layers, at most three: the current song, the one fading out, and
  // the next song loading in the wings so its video is ready on its scene.
  type Layer = { key: string; shot: NonNullable<typeof shot>; leaving: boolean; standby: boolean };
  const [layers, setLayers] = useState<Layer[]>([]);
  const live = index > 0 && !sharing && shot?.song ? shot.key : null;
  const ahead = live ? shots.slice(index + 1).find((x) => x.song && x.key !== live) : undefined;
  const plan = `${live}|${ahead?.key}`;
  const [shown, setShown] = useState<string | null>(null);
  if (plan !== shown) {
    setShown(plan);
    setLayers((p) => {
      const out: Layer[] = [];
      // Only the latest layer to leave keeps fading; older ones go at once.
      const handover = p.some((l) => !l.leaving && !l.standby && l.key !== live);
      for (const l of p) {
        if (l.leaving) { if (!handover && l.key !== live && l.key !== ahead?.key) out.push(l); }
        else if (l.key === live) out.push({ ...l, standby: false });
        else if (l.key === ahead?.key) out.push({ ...l, standby: true });
        else if (!l.standby) out.push({ ...l, leaving: true });
      }
      if (live && shot && !out.some((l) => l.key === live)) out.push({ key: live, shot, leaving: false, standby: false });
      if (ahead && !out.some((l) => l.key === ahead.key)) out.push({ key: ahead.key, shot: ahead, leaving: false, standby: true });
      return out;
    });
  }
  useEffect(() => {
    if (!layers.some((l) => l.leaving)) return;
    const t = setTimeout(() => setLayers((p) => p.filter((l) => !l.leaving)), 1000);
    return () => clearTimeout(t);
  }, [layers]);

  const go = useCallback((to: number) => {
    if (!scenes.length) return;
    // The opening card is passed only by its play button.
    setIndex(Math.max(1, Math.min(scenes.length - 1, to)));
  }, [scenes.length]);
  const next = useCallback(() => { if (index > 0) go(index + 1); }, [go, index]);
  const prev = useCallback(() => { if (index > 1) go(index - 1); }, [go, index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (sharing) setSharing(false); else onClose(); }
      else if (sharing) return;
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === ' ') { e.preventDefault(); setStopped((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose, sharing]);

  const onDown = () => {
    held.current = false;
    holdTimer.current = setTimeout(() => { held.current = true; setHolding(true); }, 220);
  };
  const onUp = (e: React.PointerEvent) => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (held.current) { setHolding(false); return; }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.clientX - rect.left < rect.width * 0.3) prev(); else next();
  };

  const playing = index > 0 && !sharing;
  useTick(playing && rolled && !!scene?.tick && !paused && !muted);
  const ctx: Ctx = { paused, start: () => go(1), replay: () => setIndex(1), share: () => setSharing(true), years, locked, year, onYear, onCut };

  return createPortal(
    <motion.div id="cine-root" className="fixed inset-0" style={{ background: BLACK, zIndex: 2147483000 }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label={`${year} Wrapped, cinematic`}>
      <div className="cine-box relative w-full h-full overflow-hidden select-none touch-none" style={{ containerType: 'size', containerName: 'cine' }}
        onPointerDown={scene && !scene.hold && !sharing ? onDown : undefined}
        onPointerUp={scene && !scene.hold && !sharing ? onUp : undefined}
        onPointerLeave={() => { if (held.current) setHolding(false); }}>

        {!report && !error && <Preshow year={year} teaser={teaser} />}
        {report && !rolled && <Leader onDone={onRolled} />}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-[min(4cqmin,2.2cqmax)] p-8 text-center font-sans" style={{ color: CREAM, fontSize: T(3.6) }}>
            <div className="max-w-[min(80cqw,900px)]" role="alert">{error}</div>
            <button type="button" className="cine-btn flex items-center gap-2 font-semibold" style={{ fontSize: T(3) }}
              onClick={() => { setError(null); setTeaser(null); setAttempt((n) => n + 1); }}
              onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
              <FiRotateCcw /> Try again
            </button>
          </div>
        )}

        {/* Picture and sound, kept across scenes that share a song. */}
        {layers.map((l) => (
          <Backdrop key={l.key} song={l.shot.song} art={l.shot.art} video={l.shot.video} yt={l.shot.yt} muted={muted}
            dim={scene?.dim ?? 1} cover={!!scene?.lower} leaving={l.leaving} standby={l.standby} />
        ))}

        {scene && rolled && !sharing && (
          <AnimatePresence mode="wait">
            <motion.div key={scene.id} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: EASE }}>
              {scene.view(ctx)}
            </motion.div>
          </AnimatePresence>
        )}

        {/* Grade, vignette and grain over everything in the picture. */}
        <div className="absolute inset-0 pointer-events-none cine-vignette" />
        <div className="absolute -inset-[10%] pointer-events-none cine-grain" />
        {playing && rolled && <div className="absolute -inset-[20%] pointer-events-none cine-leak" />}
        {playing && rolled && <div className="absolute inset-0 pointer-events-none cine-flicker" />}

        {/* Letterbox: the bars close in when the film starts. */}
        <motion.div className="absolute inset-x-0 top-0 pointer-events-none" style={{ background: BLACK }}
          initial={{ height: 0 }} animate={{ height: playing && rolled && !scene?.imax ? 'var(--bar)' : 0 }} transition={{ duration: 1.6, ease: EASE }} />
        <motion.div className="absolute inset-x-0 bottom-0 pointer-events-none" style={{ background: BLACK }}
          initial={{ height: 0 }} animate={{ height: playing && rolled && !scene?.imax ? 'var(--bar)' : 0 }} transition={{ duration: 1.6, ease: EASE }} />

        {sharing && report && (
          <div className="absolute inset-0 z-20 flex flex-col cine-share px-[6cqw] pb-[5cqh]" style={{ background: '#120a1c', paddingTop: 'max(var(--bar), 64px)' }}>
            <ShareStudio r={report} replay={() => { setSharing(false); setIndex(1); }} />
          </div>
        )}

        {/* Controls sit in the top bar; the timeline runs along the bottom one. */}
        <div className="absolute top-0 inset-x-0 z-30 flex justify-between items-center px-[3cqw] cine-controls">
          <div>
            {sharing && (
              <button type="button" aria-label="Back to the film" className="cine-ctl" onClick={() => setSharing(false)}
                onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}><FiArrowLeft /></button>
            )}
          </div>
          <div className="flex gap-2">
            {([
              ...(playing ? [[stopped ? <FiPlay key="p" /> : <FiPause key="p" />, stopped ? 'Resume' : 'Pause', () => setStopped((v) => !v)] as const] : []),
              [muted ? <FiVolumeX key="m" /> : <FiVolume2 key="m" />, muted ? 'Unmute' : 'Mute', () => setMuted((m) => !m)] as const,
              [<FiX key="x" />, 'Close Wrapped', onClose] as const,
            ]).map(([icon, label, fn]) => (
              <button key={label} type="button" aria-label={label} className="cine-ctl"
                onClick={(e) => { e.stopPropagation(); fn(); }}
                onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>{icon}</button>
            ))}
          </div>
        </div>
        {playing && (
          <div className="absolute bottom-0 inset-x-0 z-30 flex gap-[2px] px-[3cqw] cine-timeline" data-progress>
            {scenes.slice(1).map((sc, j) => {
              const i = j + 1;
              return (
                <div key={sc.id} className="h-[2px] overflow-hidden" style={{ flex: sc.hold ? 0.4 : sc.ms / 1000, background: 'rgba(242,234,216,0.18)' }}>
                  {i < index && <div className="h-full w-full" style={{ background: AMBER }} />}
                  {i === index && (
                    <div key={`${sc.id}-${index}`} className="h-full" style={{
                      background: AMBER,
                      width: sc.hold ? '100%' : undefined,
                      animation: sc.hold ? undefined : `cine-progress ${sc.ms}ms linear forwards`,
                      animationPlayState: paused ? 'paused' : 'running',
                    }} onAnimationEnd={next} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <style>{`@keyframes cine-progress { from { width: 0% } to { width: 100% } }
@keyframes cine-roll { from { transform: translateY(100cqh) } to { transform: translateY(-100%) } }
@keyframes cine-grain { 0% { transform: translate(0,0) } 25% { transform: translate(-3%,2%) } 50% { transform: translate(2%,-3%) } 75% { transform: translate(-2%,-1%) } 100% { transform: translate(0,0) } }
@keyframes cine-sweep { from { --cine-a: 0deg } to { --cine-a: 360deg } }
@keyframes cine-strip { from { transform: translateX(0) } to { transform: translateX(-50%) } }
@property --cine-a { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
#cine-root, #cine-root * { cursor: auto !important; }
#cine-root button, #cine-root button * { cursor: pointer !important; }
#cine-root .cine-frame { top: var(--bar); bottom: var(--bar); }
#cine-root .cine-yt { position: absolute; top: 50%; left: 50%; border: 0; pointer-events: none;
  width: max(100cqw, 177.78cqh); height: max(100cqh, 56.25cqw); transform: translate(-50%, -50%) scale(1.22); }
#cine-root .cine-lower { left: 7cqw; right: 7cqw; bottom: calc(var(--bar) + 7cqh); }
#cine-root .cine-cover { left: 50%; top: calc(var(--bar) + 6cqh); translate: -50% 0; width: min(64cqw, 40cqh); aspect-ratio: 1; box-shadow: 0 30px 80px rgba(0,0,0,0.7); }
#cine-root .cine-grade { filter: saturate(0.82) contrast(1.08) brightness(0.8) sepia(0.12); }
#cine-root .cine-grade-blur { filter: blur(48px) saturate(1.1) brightness(0.45); transform: scale(1.2); }
#cine-root .cine-vignette { background: radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.7) 100%), linear-gradient(to top, rgba(0,0,0,0.55), transparent 40%); }
#cine-root .cine-grain { opacity: 0.09; mix-blend-mode: overlay; animation: cine-grain 0.9s steps(4) infinite;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
#cine-root .cine-roll { top: 0; animation: cine-roll var(--cine-roll-ms, 34s) linear forwards; }
#cine-root .cine-sweep { background: conic-gradient(rgba(242,234,216,0.28) var(--cine-a), transparent 0); animation: cine-sweep 0.8s linear forwards; }
#cine-root .cine-strip { width: max-content; animation: cine-strip calc(var(--n) * 2.2s) linear infinite; }
#cine-root .cine-sprockets { background: repeating-linear-gradient(90deg, transparent 0 14px, rgba(242,234,216,0.75) 14px 26px, transparent 26px 40px);
  mask: linear-gradient(to bottom, transparent 25%, #000 25% 75%, transparent 75%); }
#cine-root .cine-controls { height: max(var(--bar), 52px); }
#cine-root .cine-timeline { height: calc(var(--bar) / 2); align-items: center; }
#cine-root .cine-ctl { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 999px; color: ${CREAM};
  border: 1px solid rgba(242,234,216,0.35); background: rgba(0,0,0,0.35); backdrop-filter: blur(6px); transition: border-color 150ms, background 150ms; }
#cine-root .cine-ctl:hover { border-color: ${AMBER}; background: rgba(233,162,59,0.15); }
#cine-root .cine-ctl:focus-visible, #cine-root .cine-btn:focus-visible, #cine-root .cine-chip:focus-visible { outline: 2px solid ${AMBER}; outline-offset: 3px; }
#cine-root .cine-btn { padding: 0.7em 1.5em; border: 1px solid ${CREAM}; color: ${CREAM}; background: rgba(0,0,0,0.35); border-radius: 999px; transition: background 150ms, color 150ms; }
#cine-root .cine-btn:hover { background: ${CREAM}; color: ${BLACK}; }
#cine-root .cine-chip { padding: 0.15em 0.7em; color: ${CREAM}; border-bottom: 1px solid rgba(242,234,216,0.35); }
#cine-root .cine-chip:hover:not(:disabled) { color: ${AMBER}; border-color: ${AMBER}; }
#cine-root .cine-chip:disabled { opacity: 0.4; }
#cine-root .cine-box > * { --bar: 7cqh; }
@container cine (orientation: landscape) {
  #cine-root .cine-box > * { --bar: max(6cqh, calc((100cqh - 100cqw / 2.39) / 2)); }
  #cine-root .cine-lower { right: auto; max-width: 50cqw; }
  #cine-root .cine-cover { right: 9cqw; left: auto; top: 50%; translate: 0 -50%; width: min(38cqw, 58cqh); }
  #cine-root .cine-share .wr-poster { flex-direction: row; }
  #cine-root .cine-share .wr-poster-actions { flex-direction: column; width: auto; min-width: 26cqmin; }
}
@keyframes cine-weave { 0% { transform: translate(0, 0) } 33% { transform: translate(0.08%, -0.1%) } 66% { transform: translate(-0.06%, 0.08%) } 100% { transform: translate(0, 0) } }
@keyframes cine-push { from { transform: scale(1) } to { transform: scale(1.07) } }
@keyframes cine-leak { 0% { transform: translate(-6%, -4%) rotate(0deg); opacity: 0.35 } 50% { opacity: 0.7 } 100% { transform: translate(6%, 5%) rotate(8deg); opacity: 0.4 } }
@keyframes cine-flicker { 0%, 100% { opacity: 0 } 12% { opacity: 0.035 } 20% { opacity: 0.01 } 47% { opacity: 0.045 } 60% { opacity: 0 } 83% { opacity: 0.03 } }
@keyframes cine-snap { from { transform: scale(1.12) } to { transform: scale(1.02) } }
#cine-root .cine-weave { animation: cine-weave 0.42s steps(3) infinite; }
#cine-root .cine-push { animation: cine-push 18s ease-out forwards; }
#cine-root .cine-wash { filter: blur(70px) saturate(1.7); mix-blend-mode: soft-light; opacity: 0.55; transform: scale(1.3); }
#cine-root .cine-leak { mix-blend-mode: screen; animation: cine-leak 16s ease-in-out infinite alternate;
  background: radial-gradient(ellipse 40% 35% at 12% 20%, rgba(255,150,70,0.28), transparent 70%), radial-gradient(ellipse 35% 30% at 90% 85%, rgba(255,80,90,0.16), transparent 70%); }
#cine-root .cine-flicker { background: #000; animation: cine-flicker 2.7s steps(1) infinite; }
#cine-root .cine-snap { animation: cine-snap 0.7s cubic-bezier(0.2, 0, 0, 1) forwards; }
@media (prefers-reduced-motion: reduce) { #cine-root .cine-grain, #cine-root .cine-weave, #cine-root .cine-push, #cine-root .cine-leak, #cine-root .cine-flicker, #cine-root .cine-snap { animation: none; } }`}</style>
    </motion.div>,
    document.body
  );
}
