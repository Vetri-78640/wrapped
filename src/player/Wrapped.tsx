
// Prowler's Year: the Wrapped story, styled as an issue of a comic. Each page
// is a full-bleed print panel; figures come from /api/music-analytics/wrapped/v2.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, Suspense, lazy } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { toPng } from 'html-to-image';
import { FiX, FiVolume2, FiVolumeX, FiDownload, FiRotateCcw, FiPause, FiPlay, FiShare2 } from 'react-icons/fi';
import type { WrappedReport, WSong } from '../engine/wrapped';
import type { Source } from './source';
import { UNLOCK_DAY } from '../engine/unlock';
import { jukebox } from './jukebox';

// Prowler's digits are stylised past reading (its 3 is a mirrored E), so
// numbers are set in Anton, a condensed poster face.
const NUM = 'font-anton';

const PassportMap = lazy(() => import('./PassportMap'));

// ── Print palette ────────────────────────────────────────────────────────────
const INK = '#120a1c';
const PAPER = '#f4ede1';
const VIOLET = '#6b2bd9';
const MAGENTA = '#ff3d8b';
const YELLOW = '#ffe14d';
const CYAN = '#2fd3ff';

type Theme = { bg: string; fg: string; dot: string; accent: string; muted: string };
const THEME: Record<'ink' | 'paper' | 'violet' | 'magenta' | 'yellow' | 'cyan', Theme> = {
  ink: { bg: INK, fg: PAPER, dot: 'rgba(244,237,225,0.09)', accent: MAGENTA, muted: 'rgba(244,237,225,0.6)' },
  paper: { bg: PAPER, fg: INK, dot: 'rgba(18,10,28,0.09)', accent: VIOLET, muted: 'rgba(18,10,28,0.6)' },
  violet: { bg: VIOLET, fg: PAPER, dot: 'rgba(255,255,255,0.13)', accent: YELLOW, muted: 'rgba(244,237,225,0.72)' },
  magenta: { bg: MAGENTA, fg: INK, dot: 'rgba(18,10,28,0.14)', accent: PAPER, muted: 'rgba(18,10,28,0.7)' },
  yellow: { bg: YELLOW, fg: INK, dot: 'rgba(18,10,28,0.12)', accent: MAGENTA, muted: 'rgba(18,10,28,0.66)' },
  cyan: { bg: CYAN, fg: INK, dot: 'rgba(18,10,28,0.12)', accent: VIOLET, muted: 'rgba(18,10,28,0.66)' },
};

// Signature curve: fast start, long settle. Used for nearly every entrance.
const EASE = [0.05, 0.7, 0.1, 1] as const;
const PAGE_MS = 7000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DELHI_NYC_HOURS = 14.5;

/** n% of the screen's short side, a little less on very wide screens. */
const S = (n: number) => `min(${n}cqmin,${+(n * 0.55).toFixed(2)}cqmax)`;

const day = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmt = (n: number) => n.toLocaleString('en-US');
const duration = (min: number) => `${Math.floor(min / 60)}h ${min % 60}m`;
const hoursOf = (plays: number) => Math.round((plays * 3.5) / 60);
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const clockOf = (iso: string) => { const h = +iso.slice(11, 13); return `${h % 12 || 12}:${iso.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`; };
const flag = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
const countryName = (() => {
  const names = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
  return (code: string) => names?.of(code) ?? code;
})();

// ── Building blocks ──────────────────────────────────────────────────────────

export function useCountUp(to: number, active: boolean, ms = 1600, delay = 0) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? to : 0);
  useEffect(() => {
    if (!active || reduce) return;
    const controls = animate(0, to, { duration: ms / 1000, delay: delay / 1000, ease: EASE, onUpdate: (x) => setV(Math.round(x)) });
    return () => controls.stop();
  }, [to, active, ms, delay, reduce]);
  return reduce ? to : v;
}

/** Halftone dots that fade out from one corner, like a screen print. */
function Halftone({ color, from = '20% 20%' }: { color: string; from?: string }) {
  return (
    <motion.div
      aria-hidden
      className="absolute inset-0 pointer-events-none"
      style={{
        backgroundImage: `radial-gradient(${color} 1.3px, transparent 1.7px)`,
        backgroundSize: '9px 9px',
        maskImage: `radial-gradient(circle at ${from}, black 0%, transparent 72%)`,
        WebkitMaskImage: `radial-gradient(circle at ${from}, black 0%, transparent 72%)`,
      }}
      animate={{ backgroundPosition: ['0px 0px', '9px 9px'] }}
      transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
    />
  );
}

/** Display type with a misregistered cyan/magenta print offset that settles on entry. */
function Print({ children, size, color, className = '', delay = 0, off = [CYAN, MAGENTA], num = false }: {
  children: ReactNode; size: string; color: string; className?: string; delay?: number; off?: [string, string]; num?: boolean;
}) {
  // Headlines shrink until they fit their column, so a long name never clips.
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.parentElement) return;
    const fit = () => {
      el.style.fontSize = size;
      for (let i = 0; i < 14 && el.scrollWidth > el.clientWidth + 1; i++) {
        el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * 0.92}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [size, children]);
  return (
    <motion.div
      ref={ref}
      className={`max-w-full ${num ? `${NUM} leading-[0.95]` : 'font-prowler leading-[0.86] tracking-tight'} ${className}`}
      style={{ fontSize: size, color }}
      initial={{ opacity: 0, y: '0.25em', textShadow: `14px 8px 0 ${off[0]}, -12px -6px 0 ${off[1]}` }}
      animate={{ opacity: 1, y: 0, textShadow: `3px 2px 0 ${off[0]}, -2px -2px 0 ${off[1]}` }}
      transition={{ duration: 0.9, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/** Comic narration box. */
function Caption({ children, delay = 0, tilt = -1.5, bg = YELLOW }: { children: ReactNode; delay?: number; tilt?: number; bg?: string }) {
  return (
    <motion.div
      className="self-start inline-block px-3 py-1.5 border-2 font-sans font-extrabold uppercase tracking-wide"
      style={{ background: bg, color: INK, borderColor: INK, fontSize: 'min(3.3cqmin,1.81cqmax)', boxShadow: `4px 4px 0 ${INK}` }}
      initial={{ opacity: 0, rotate: tilt * 3, scale: 0.8 }}
      animate={{ opacity: 1, rotate: tilt, scale: 1 }}
      transition={{ duration: 0.45, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

function Line({ children, delay = 0, className = '', style }: { children: ReactNode; delay?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <motion.p
      className={`font-sans ${className}`}
      style={style}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: EASE }}
    >
      {children}
    </motion.p>
  );
}

/** The largest version a cover host offers; the original stays as fallback. */
function hiRes(src: string): string {
  return src
    .replace(/(lastfm[^/]*\/i\/u\/)\d+x\d+\//, '$1770x0/')
    .replace(/\/\d+x\d+bb\./, '/1000x1000bb.');
}

/**
 * Every version of the given covers worth trying, best first: the large size,
 * the original, and the same file on Last.fm's other image host, which loads
 * when one host is slow or blocked.
 */
export function coverCandidates(...srcs: (string | null | undefined)[]): string[] {
  const swap = (u: string) => u.includes('lastfm-img.freetls') ? u.replace('lastfm-img.freetls', 'lastfm.freetls') : u.replace('lastfm.freetls', 'lastfm-img.freetls');
  return [...new Set(srcs.filter((u): u is string => !!u).flatMap((u) => [hiRes(u), u, swap(u)]))];
}

function CoverImg({ srcs, alt, onFail }: { srcs: string[]; alt: string; onFail: () => void }) {
  const [i, setI] = useState(0);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={srcs[i]} alt={alt} crossOrigin="anonymous" className="w-full h-full object-cover"
      onError={() => (i + 1 < srcs.length ? setI(i + 1) : onFail())} />
  );
}

/** An image that walks its candidates on error and renders nothing when all fail. */
export function Art({ srcs, alt, className }: { srcs: string[]; alt: string; className: string }) {
  const [i, setI] = useState(0);
  if (i >= srcs.length) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={srcs[i]} alt={alt} crossOrigin="anonymous" className={className} onError={() => setI((n) => n + 1)} />
  );
}

function Cover({ src, alt, size, delay = 0, tilt = 0, ring = INK }: { src: string; alt: string; size: string; delay?: number; tilt?: number; ring?: string }) {
  const [broken, setBroken] = useState(!src);
  return (
    <motion.div
      className="relative shrink-0 overflow-hidden"
      style={{ width: size, height: size, border: `3px solid ${ring}`, boxShadow: `6px 6px 0 ${ring}`, background: VIOLET }}
      initial={{ opacity: 0, scale: 0.6, rotate: tilt - 8 }}
      animate={{ opacity: 1, scale: 1, rotate: tilt }}
      transition={{ type: 'spring', stiffness: 220, damping: 18, delay }}
    >
      {!broken && (
        <CoverImg srcs={coverCandidates(src)} alt={alt} onFail={() => setBroken(true)} />
      )}
      {broken && <div className="absolute inset-0 grid place-items-center font-prowler text-[min(30cqmin,16.5cqmax)]" style={{ color: YELLOW }}>{alt.slice(0, 1)}</div>}
    </motion.div>
  );
}

// ── Pages ────────────────────────────────────────────────────────────────────

interface Page {
  id: string;
  theme: Theme;
  audio?: string | null;
  /** Interactive pages wait for the reader instead of timing out. */
  hold?: boolean;
  /** How long the page stays up, for pages with more to read. */
  ms?: number;
  render: (ctx: { next: () => void; replay: () => void; years: number[]; locked: number[]; onYear: (y: number) => void }) => ReactNode;
}

function Frame({ theme, children, dots = '18% 14%' }: { theme: Theme; children: ReactNode; dots?: string }) {
  // Safety net for any screen shape: if a page's content is taller than the
  // screen, scale the whole page down until it fits instead of clipping.
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const b = box.current, c = content.current;
    if (!b || !c) return;
    // Layout extent from offsets, which ignore transforms: an entrance that
    // starts scaled up must not count as overflow.
    const extent = () => {
      let max = 0;
      c.querySelectorAll<HTMLElement>('*').forEach((el) => {
        if (!(el instanceof HTMLElement)) return;
        let y = el.offsetHeight;
        let n: HTMLElement | null = el;
        while (n && n !== c) { y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }
        if (n === c) max = Math.max(max, y);
      });
      return max;
    };
    const fit = () => {
      c.style.transform = '';
      c.style.width = c.style.height = '100%';
      const over = extent() / Math.max(1, c.clientHeight);
      if (over > 1.01) {
        const k = 1 / over;
        c.style.transform = `scale(${k})`;
        c.style.width = c.style.height = `${100 / k}%`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: theme.bg, color: theme.fg }}>
      <Halftone color={theme.dot} from={dots} />
      <div ref={box} className="wr-inner relative h-full">
        <div ref={content} className="relative flex flex-col origin-top-left" style={{ width: '100%', height: '100%' }}>{children}</div>
      </div>
    </div>
  );
}

function SongRow({ s, rank, theme, delay }: { s: WSong; rank: number; theme: Theme; delay: number }) {
  return (
    <motion.div className="flex items-center gap-[min(3cqmin,1.65cqmax)]" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay, duration: 0.5, ease: EASE }}>
      <span className={`${NUM} w-[min(7cqmin,3.85cqmax)] text-right`} style={{ fontSize: 'min(7cqmin,3.85cqmax)', color: theme.accent }}>{rank}</span>
      <Cover src={s.art} alt={s.title} size="min(13cqmin,7.15cqmax)" delay={delay} />
      <div className="min-w-0 flex-1">
        <div className="font-sans font-extrabold truncate" style={{ fontSize: 'min(4.2cqmin,2.31cqmax)' }}>{s.title}</div>
        <div className="font-sans truncate" style={{ fontSize: 'min(3.3cqmin,1.81cqmax)', color: theme.muted }}>{s.artist} · {fmt(s.plays)} plays</div>
      </div>
    </motion.div>
  );
}

function TimePage({ r, theme }: { r: WrappedReport; theme: Theme }) {
  const minutes = useCountUp(r.totals.minutes, true, 1800, 300);
  const days = Math.floor(r.totals.minutes / 1440);
  const hrs = Math.floor((r.totals.minutes % 1440) / 60);
  const mins = r.totals.minutes % 60;
  const flights = Math.floor(r.totals.minutes / 60 / DELHI_NYC_HOURS);
  return (
    <Frame theme={theme} dots="85% 10%">
      <Caption>This year you pressed play {fmt(r.totals.plays)} times</Caption>
      <div className="wr-body flex-1 flex flex-col justify-center">
        <div className="wr-visual">
          <Print num size="min(26cqmin,14.3cqmax)" color={theme.fg} delay={0.2}>{fmt(minutes)}</Print>
          <Line delay={0.6} className="font-bold" style={{ fontSize: 'min(6cqmin,3.3cqmax)' }}>minutes of music</Line>
        </div>
        <motion.div
          className="mt-[min(8cqmin,4.4cqmax)] p-[min(4cqmin,2.2cqmax)] border-[3px]"
          style={{ background: PAPER, color: INK, borderColor: INK, boxShadow: `6px 6px 0 ${INK}` }}
          initial={{ opacity: 0, y: 40, rotate: 2 }} animate={{ opacity: 1, y: 0, rotate: -1 }}
          transition={{ delay: 2.4, duration: 0.6, ease: EASE }}
        >
          <div className="font-sans font-bold" style={{ fontSize: S(3.6) }}>That&apos;s</div>
          <div className="flex flex-wrap items-end gap-x-[min(4cqmin,2.2cqmax)] gap-y-[min(1cqmin,0.55cqmax)] mt-[min(1cqmin,0.55cqmax)]">
            {([[days, 'day'], [hrs, 'hour'], [mins, 'minute']] as const).map(([n, unit]) => (
              <div key={unit} className="flex items-baseline gap-[min(1.2cqmin,0.66cqmax)]">
                <span className={NUM} style={{ fontSize: S(13), lineHeight: 0.9 }}>{n}</span>
                <span className="font-sans font-bold" style={{ fontSize: S(3.8) }}>{n === 1 ? unit : `${unit}s`}</span>
              </div>
            ))}
          </div>
          <div className="font-sans font-bold mt-[min(1.6cqmin,0.88cqmax)]" style={{ fontSize: S(3.8) }}>of music without stopping.</div>
          <div className="font-sans mt-[min(1cqmin,0.55cqmax)]" style={{ fontSize: S(3.6) }}>Enough to fly Delhi to New York {flights} times, headphones on the whole way.</div>
        </motion.div>
      </div>
    </Frame>
  );
}

function GuessPage({ r, theme, next }: { r: WrappedReport; theme: Theme; next: () => void }) {
  const options = useMemo(() => r.topArtists.slice(0, 3).slice().sort((a, b) => a.name.length - b.name.length), [r]);
  const [pick, setPick] = useState<string | null>(null);
  const right = r.topArtists[0].name;
  return (
    <Frame theme={theme}>
      <Caption>Pop quiz</Caption>
      <Print size="min(13cqmin,7.15cqmax)" color={theme.fg} delay={0.15} className="mt-[min(5cqmin,2.75cqmax)]">Who ran your year?</Print>
      <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
        {options.map((a, i) => {
          const chosen = pick === a.name, isRight = a.name === right;
          const state = !pick ? 'idle' : isRight ? 'right' : chosen ? 'wrong' : 'dim';
          return (
            <motion.button
              key={a.name}
              type="button"
              disabled={!!pick}
              onClick={(e) => { e.stopPropagation(); setPick(a.name); }}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              className="flex items-center gap-[min(4cqmin,2.2cqmax)] p-[min(2.5cqmin,1.38cqmax)] border-[3px] text-left focus-visible:outline-4 focus-visible:outline-offset-2"
              style={{
                borderColor: INK,
                background: state === 'right' ? CYAN : state === 'wrong' ? MAGENTA : PAPER,
                color: INK,
                boxShadow: `5px 5px 0 ${INK}`,
                opacity: state === 'dim' ? 0.45 : 1,
              }}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: state === 'dim' ? 0.45 : 1, x: 0, scale: state === 'right' ? 1.04 : 1 }}
              transition={{ delay: pick ? 0 : 0.4 + i * 0.12, duration: 0.45, ease: EASE }}
            >
              <Cover src={a.art} alt={a.name} size="min(14cqmin,7.7cqmax)" />
              <span className="font-prowler" style={{ fontSize: 'min(7.5cqmin,4.12cqmax)' }}>{a.name}</span>
            </motion.button>
          );
        })}
      </div>
      <AnimatePresence>
        {pick && (
          <motion.div className="flex items-end justify-between gap-4" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE }}>
            <div className="font-sans font-bold" style={{ fontSize: 'min(4.4cqmin,2.42cqmax)' }}>
              {pick === right ? 'Correct. You know exactly who you are.' : `Not quite. ${right} was there through it all.`}
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); next(); }}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              className="shrink-0 px-4 py-2 border-[3px] font-sans font-extrabold"
              style={{ background: INK, color: YELLOW, borderColor: INK, fontSize: 'min(3.8cqmin,2.09cqmax)' }}
            >See the numbers</button>
          </motion.div>
        )}
      </AnimatePresence>
    </Frame>
  );
}

function ClockPage({ r, theme }: { r: WrappedReport; theme: Theme }) {
  const max = Math.max(...r.clock.hours);
  const R0 = 70, R1 = 150;
  return (
    <Frame theme={theme} dots="80% 80%">
      <Caption>Your clock</Caption>
      <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4cqmin,2.2cqmax)]">
      <div className="wr-visual grid place-items-center">
        <svg viewBox="-170 -170 340 340" className="w-[min(66cqmin,36.3cqmax)]" role="img" aria-label={`Plays by hour; peak at ${hourLabel(r.clock.peakHour)}`}>
          {r.clock.hours.map((n, h) => {
            const a = (h / 24) * Math.PI * 2 - Math.PI / 2 + Math.PI / 24;
            const len = R0 + (R1 - R0) * (n / max);
            const peak = h === r.clock.peakHour;
            return (
              <motion.line key={h} x1={Math.cos(a) * R0} y1={Math.sin(a) * R0}
                stroke={peak ? YELLOW : h < 5 ? CYAN : MAGENTA} strokeWidth={peak ? 13 : 10} strokeLinecap="round"
                initial={{ x2: Math.cos(a) * R0, y2: Math.sin(a) * R0 }}
                animate={{ x2: Math.cos(a) * len, y2: Math.sin(a) * len }}
                transition={{ delay: 0.3 + h * 0.03, duration: 0.7, ease: EASE }} />
            );
          })}
          {[0, 6, 12, 18].map((h) => {
            const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
            return <text key={h} x={Math.cos(a) * 45} y={Math.sin(a) * 45 + 5} textAnchor="middle" fill={theme.muted} fontSize="13" fontFamily="var(--font-inter)">{hourLabel(h)}</text>;
          })}
        </svg>
      </div>
      <Print size="min(11cqmin,6.05cqmax)" color={theme.fg} delay={1}>You peak at {hourLabel(r.clock.peakHour)}.</Print>
      <Line delay={1.3} style={{ fontSize: 'min(4.2cqmin,2.31cqmax)', color: theme.muted }}>
        {pct(r.clock.nightShare)} of your plays happened between midnight and 5 AM. {WEEKDAYS[(r.clock.weekdays.indexOf(Math.max(...r.clock.weekdays)) + 1) % 7]} was your loudest day of the week.
      </Line>
      </div>
    </Frame>
  );
}

function StreakPage({ r, theme }: { r: WrappedReport; theme: Theme }) {
  const n = useCountUp(r.streak.days, true, 1500, 200);
  const dots = Math.min(r.streak.days, 210);
  return (
    <Frame theme={theme}>
      <Caption bg={PAPER}>{day(r.streak.from)} to {day(r.streak.to)}</Caption>
      <div className="wr-body flex-1 flex flex-col justify-center">
        <div className="wr-visual"><Print num size="min(40cqmin,22cqmax)" color={theme.fg}>{n}</Print></div>
        <Line delay={0.5} className="font-bold" style={{ fontSize: 'min(6.5cqmin,3.58cqmax)' }}>days in a row with music. Not one day off.</Line>
        <div className="mt-[min(6cqmin,3.3cqmax)] grid gap-[min(1cqmin,0.55cqmax)]" style={{ gridTemplateColumns: 'repeat(21, 1fr)' }}>
          {Array.from({ length: dots }, (_, i) => (
            <motion.span key={i} className="aspect-square rounded-full" style={{ background: INK }}
              initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.6 + i * (1.2 / dots), type: 'spring', stiffness: 400, damping: 20 }} />
          ))}
        </div>
      </div>
    </Frame>
  );
}

function buildPages(r: WrappedReport): Page[] {
  const [a1] = r.topArtists;
  const [s1] = r.topSongs;
  const pages: Page[] = [];
  const add = (p: Page) => pages.push(p);
  const J = jukebox(r, (x) => !!x.preview);
  const firstAt = new Date(r.firstPlay.at);
  const busiestMonth = r.months.reduce((a, b) => (b.plays > a.plays ? b : a));

  add({
    id: 'cover', theme: THEME.ink, audio: J.any()?.preview, hold: true,
    render: ({ next, years, locked, onYear }) => (
      <Frame theme={THEME.ink} dots="50% 40%">
        <div className="flex justify-between items-start font-sans font-bold" style={{ fontSize: 'min(3.4cqmin,1.87cqmax)', color: THEME.ink.muted }}>
          <span>Issue <span className={NUM}>#{r.year}</span></span><span>{day(r.span.first)} to {day(r.span.last)}</span>
        </div>
        <div className="relative flex-1 grid place-items-center">
          {r.topArtists.slice(0, 5).map((a, i) => (
            <motion.div key={a.name} className="absolute" style={{ left: `${[6, 52, 30, 0, 58][i]}%`, top: `${[8, 4, 30, 50, 46][i]}%`, mixBlendMode: 'screen', filter: 'grayscale(1) contrast(1.4)' }}
              initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 0.55, scale: 1 }} transition={{ delay: 0.2 + i * 0.1, duration: 0.8, ease: EASE }}>
              <Cover src={a.art} alt={a.name} size={S([34, 30, 40, 28, 32][i])} tilt={[-6, 5, -2, 8, -5][i]} ring={MAGENTA} />
            </motion.div>
          ))}
          <div className="relative text-center">
            <Print size="min(21cqmin,11.55cqmax)" color={PAPER} delay={0.6}>Prowler&apos;s</Print>
            <Print size="min(21cqmin,11.55cqmax)" color={YELLOW} delay={0.8}>Year</Print>
          </div>
        </div>
        <motion.button
          type="button"
          onClick={(e) => { e.stopPropagation(); next(); }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="self-center px-6 py-3 border-[3px] font-sans font-extrabold focus-visible:outline-4"
          style={{ background: YELLOW, color: INK, borderColor: PAPER, boxShadow: `5px 5px 0 ${MAGENTA}`, fontSize: 'min(4.4cqmin,2.42cqmax)' }}
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2, ease: EASE }}
          whileTap={{ scale: 0.95 }}
        >Open your {r.year}</motion.button>
        {years.length > 1 && (
          <motion.div className="self-center flex flex-wrap justify-center items-center gap-[min(2cqmin,1.1cqmax)] mt-[min(4cqmin,2.2cqmax)]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }}>
            <span className="font-sans font-bold" style={{ fontSize: S(3.2), color: THEME.ink.muted }}>Other years:</span>
            {years.map((y) => locked.includes(y) ? (
              <span key={y} className={`${NUM} px-[min(2.4cqmin,1.32cqmax)] py-[min(0.8cqmin,0.44cqmax)] border-2 border-dashed`}
                title={`Opens December ${UNLOCK_DAY}`}
                style={{ fontSize: S(4.4), borderColor: 'rgba(244,237,225,0.3)', color: 'rgba(244,237,225,0.45)' }}>
                🔒 {y} <span className="font-sans font-bold" style={{ fontSize: S(2.8) }}>Dec {UNLOCK_DAY}</span>
              </span>
            ) : (
              <button key={y} type="button" aria-pressed={y === r.year} disabled={y === r.year}
                onClick={(e) => { e.stopPropagation(); onYear(y); }}
                onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
                className={`${NUM} px-[min(2.4cqmin,1.32cqmax)] py-[min(0.8cqmin,0.44cqmax)] border-2 focus-visible:outline-2`}
                style={{ fontSize: S(4.4), borderColor: y === r.year ? YELLOW : 'rgba(244,237,225,0.4)', background: y === r.year ? YELLOW : 'transparent', color: y === r.year ? INK : PAPER }}>
                {y}
              </button>
            ))}
          </motion.div>
        )}
      </Frame>
    ),
  });

  add({ id: 'time', theme: THEME.violet, audio: J.any()?.preview, render: () => <TimePage r={r} theme={THEME.violet} /> });

  add({
    id: 'first', theme: THEME.paper, audio: J.exact(r.firstPlay).preview,
    render: () => (
      <Frame theme={THEME.paper}>
        <Caption>Where it started</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(6cqmin,3.3cqmax)]">
          <Line delay={0.2} className="font-bold" style={{ fontSize: 'min(6.4cqmin,3.52cqmax)', lineHeight: 1.15 }}>
            {WEEKDAYS[firstAt.getUTCDay()]}, {day(r.firstPlay.at)}, {hourLabel(firstAt.getUTCHours()).replace(' ', `:${String(firstAt.getUTCMinutes()).padStart(2, '0')} `)}. The first song of your year:
          </Line>
          <div className="wr-visual flex items-center gap-[min(5cqmin,2.75cqmax)]">
            <Cover src={r.firstPlay.art} alt={r.firstPlay.title} size="min(38cqmin,20.9cqmax)" delay={0.6} tilt={-3} />
            <div className="min-w-0">
              <Print size="min(10cqmin,5.5cqmax)" color={INK} delay={0.9}>{r.firstPlay.title}</Print>
              <Line delay={1.1} style={{ fontSize: 'min(4.4cqmin,2.42cqmax)', color: THEME.paper.muted }}>{r.firstPlay.artist}</Line>
            </div>
          </div>
          <Line delay={1.6} style={{ fontSize: 'min(4.2cqmin,2.31cqmax)' }}>{fmt(r.totals.plays - 1)} plays followed.</Line>
        </div>
      </Frame>
    ),
  });

  if (r.topArtists.length >= 3) add({ id: 'guess', theme: THEME.yellow, hold: true, render: ({ next }) => <GuessPage r={r} theme={THEME.yellow} next={next} /> });

  add({
    id: 'artist', theme: THEME.magenta, audio: J.exact(a1.topSong).preview,
    render: () => (
      <Frame theme={THEME.magenta} dots="80% 20%">
        <Caption bg={PAPER}>Your #1 artist</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center items-center text-center gap-[min(3.5cqmin,1.93cqmax)]">
          <div className="wr-visual"><Cover src={a1.art} alt={a1.name} size="min(48cqmin,26.4cqmax)" delay={0.2} tilt={-2} /></div>
          <Print size="min(15cqmin,8.25cqmax)" color={INK} delay={0.5} off={[CYAN, YELLOW]}>{a1.name}</Print>
          <div className="grid grid-cols-3 gap-[min(3cqmin,1.65cqmax)] w-full">
            {[
              [fmt(a1.plays), 'plays'],
              [pct(a1.share), 'of your year'],
              [`${a1.monthsAtTop}`, a1.monthsAtTop === 1 ? 'month at #1' : 'months at #1'],
            ].map(([v, l], i) => (
              <motion.div key={l} className="border-[3px] py-[min(2cqmin,1.1cqmax)]" style={{ borderColor: INK, background: PAPER }}
                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 + i * 0.1, ease: EASE }}>
                <div className={NUM} style={{ fontSize: 'min(8cqmin,4.4cqmax)' }}>{v}</div>
                <div className="font-sans font-bold" style={{ fontSize: 'min(3cqmin,1.65cqmax)' }}>{l}</div>
              </motion.div>
            ))}
          </div>
          <Line delay={1.4} style={{ fontSize: 'min(4cqmin,2.2cqmax)' }}>
            You met on {day(a1.firstPlayed)}. Most played: {a1.topSong.title}, {fmt(a1.topSong.plays)} times.
          </Line>
        </div>
      </Frame>
    ),
  });

  add({
    id: 'artists', theme: THEME.ink, audio: J.artist(r.topArtists[1]?.topSong)?.preview,
    render: () => (
      <Frame theme={THEME.ink}>
        <Caption>The headliners</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4cqmin,2.2cqmax)]">
          {r.topArtists.map((a, i) => (
            <motion.div key={a.name} className="flex items-center gap-[min(3.5cqmin,1.93cqmax)]" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.1, ease: EASE }}>
              <span className={`${NUM} w-[min(8cqmin,4.4cqmax)] text-right`} style={{ fontSize: 'min(9cqmin,4.95cqmax)', color: i ? THEME.ink.muted : YELLOW }}>{i + 1}</span>
              <Cover src={a.art} alt={a.name} size="min(15cqmin,8.25cqmax)" ring={MAGENTA} />
              <div className="min-w-0 flex-1">
                <div className="font-prowler truncate" style={{ fontSize: 'min(7cqmin,3.85cqmax)' }}>{a.name}</div>
                <div className="h-[min(1.6cqmin,0.88cqmax)] mt-[min(1cqmin,0.55cqmax)]" style={{ background: 'rgba(244,237,225,0.12)' }}>
                  <motion.div className="h-full" style={{ background: i ? MAGENTA : YELLOW }} initial={{ width: 0 }} animate={{ width: `${(a.plays / a1.plays) * 100}%` }} transition={{ delay: 0.5 + i * 0.1, duration: 0.8, ease: EASE }} />
                </div>
              </div>
              <span className="font-sans font-bold" style={{ fontSize: 'min(3.6cqmin,1.98cqmax)', color: THEME.ink.muted }}>{fmt(a.plays)}</span>
            </motion.div>
          ))}
        </div>
      </Frame>
    ),
  });

  add({
    id: 'song', theme: THEME.cyan, audio: J.exact(s1)?.preview,
    render: () => (
      <Frame theme={THEME.cyan} dots="20% 80%">
        <Caption bg={PAPER}>Song of the year</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(5cqmin,2.75cqmax)]">
          <div className="wr-visual"><Cover src={s1.art} alt={s1.title} size="min(64cqmin,35.2cqmax)" delay={0.2} tilt={2} /></div>
          <div>
            <Print size="min(14cqmin,7.7cqmax)" color={INK} delay={0.5} off={[MAGENTA, YELLOW]}>{s1.title}</Print>
            <Line delay={0.7} className="font-bold" style={{ fontSize: 'min(5cqmin,2.75cqmax)' }}>{s1.artist}</Line>
          </div>
          <Line delay={1.2} style={{ fontSize: 'min(4.4cqmin,2.42cqmax)' }}>
            {fmt(s1.plays)} plays. On {day(s1.peakDay.date)} alone you played it {s1.peakDay.plays} times.
          </Line>
        </div>
      </Frame>
    ),
  });

  if (r.loop.count >= 5) add({
    id: 'loop', theme: THEME.magenta, audio: J.exact(r.loop).preview,
    render: () => (
      <Frame theme={THEME.magenta} dots="50% 50%">
        <Caption bg={YELLOW}>We need to talk about {day(r.loop.date)}</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center">
          <motion.div className="wr-visual" initial={{ scale: 2.4, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: -3, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 12, delay: 0.3 }}>
            <Print num size="min(58cqmin,31.9cqmax)" color={INK} off={[YELLOW, CYAN]}>{r.loop.count}</Print>
          </motion.div>
          <Line delay={0.9} className="font-bold" style={{ fontSize: 'min(7cqmin,3.85cqmax)', lineHeight: 1.05 }}>times in a row.</Line>
          <Line delay={1.4} style={{ fontSize: 'min(4.6cqmin,2.53cqmax)' }}>{r.loop.title} by {r.loop.artist}, back to back to back. No skips. We counted.</Line>
        </div>
      </Frame>
    ),
  });

  add({
    id: 'songs', theme: THEME.paper, audio: J.oneOf(r.topSongs)?.preview,
    render: () => (
      <Frame theme={THEME.paper}>
        <Caption>On repeat</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4.5cqmin,2.48cqmax)]">
          {r.topSongs.map((s, i) => <SongRow key={s.title + s.artist} s={s} rank={i + 1} theme={THEME.paper} delay={0.25 + i * 0.1} />)}
        </div>
      </Frame>
    ),
  });

  if (r.topAlbums.length) add({
    id: 'albums', theme: THEME.violet, audio: r.topAlbums[0].preview,
    render: () => (
      <Frame theme={THEME.violet} dots="85% 85%">
        <Caption>Your top {Math.min(5, r.topAlbums.length)} albums</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center">
          <div className="wr-visual relative h-[min(70cqmin,38.5cqmax)] w-[min(90cqmin,49.5cqmax)]">
            {r.topAlbums.slice(0, 5).map((a, i) => (
              <motion.div key={a.album} className="absolute" style={{ left: S(i * 10), top: S(i * 4), zIndex: 5 - i }}
                initial={{ opacity: 0, x: 60, rotate: 10 }} animate={{ opacity: 1, x: 0, rotate: [-6, -2, 3, 6, 9][i] }} transition={{ delay: 0.2 + (4 - i) * 0.1, duration: 0.6, ease: EASE }}>
                <Cover src={a.art} alt={a.album} size={S(48 - i * 3)} />
              </motion.div>
            ))}
          </div>
          <Print size="min(11cqmin,6.05cqmax)" color={PAPER} delay={0.9}>{r.topAlbums[0].album}</Print>
          <Line delay={1.1} style={{ fontSize: 'min(4.2cqmin,2.31cqmax)', color: THEME.violet.muted }}>{r.topAlbums[0].artist}. {fmt(r.topAlbums[0].plays)} plays. Played most: {r.topAlbums[0].song.title}.</Line>
          <div className="mt-[min(3cqmin,1.65cqmax)] space-y-[min(1cqmin,0.55cqmax)]">
            {r.topAlbums.slice(1).map((a, i) => (
              <Line key={a.album} delay={1.3 + i * 0.08} style={{ fontSize: 'min(3.6cqmin,1.98cqmax)' }}>
                <span style={{ color: YELLOW }} className="font-bold">{i + 2}</span>&nbsp; {a.album}, {a.artist} <span style={{ color: THEME.violet.muted }}>{fmt(a.plays)} plays. Played most: {a.song.title}</span>
              </Line>
            ))}
          </div>
        </div>
      </Frame>
    ),
  });

  if (r.countries.length >= 2 && r.originKnownShare >= 0.3) add({
    id: 'passport', theme: THEME.ink, audio: J.any()?.preview,
    render: () => (
      <Frame theme={THEME.ink} dots="50% 90%">
        <Caption>Sound passport</Caption>
        <Print size="min(12cqmin,6.6cqmax)" color={PAPER} delay={0.2} className="mt-[min(5cqmin,2.75cqmax)]">{r.countries.length} countries, one pair of headphones.</Print>
        <div className="wr-body flex-1 flex flex-col justify-center">
        <div className="wr-visual wr-map my-[min(4cqmin,2.2cqmax)]"><Suspense fallback={null}><PassportMap shares={r.countries} ink="#2a1d3a" lit={VIOLET} glow={YELLOW} /></Suspense></div>
        <div className="space-y-[min(2.2cqmin,1.21cqmax)]">
          {r.countries.slice(0, 5).map((c, i) => (
            <motion.div key={c.code} className="flex items-center gap-[min(3cqmin,1.65cqmax)]" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1 + i * 0.1, ease: EASE }}>
              <span style={{ fontSize: 'min(6cqmin,3.3cqmax)' }}>{flag(c.code)}</span>
              <div className="flex-1 min-w-0">
                <div className="font-sans font-bold" style={{ fontSize: 'min(4cqmin,2.2cqmax)' }}>{countryName(c.code)}</div>
                <div className="font-sans truncate" style={{ fontSize: 'min(3.2cqmin,1.76cqmax)', color: THEME.ink.muted }}>{c.artists.join(', ')}</div>
              </div>
              <span className={NUM} style={{ fontSize: 'min(6cqmin,3.3cqmax)', color: YELLOW }}>{pct(c.share)}</span>
            </motion.div>
          ))}
        </div>
        </div>
      </Frame>
    ),
  });

  const otherLangs = r.insights.languages.filter((l) => l.name !== 'English' && l.share >= 0.005);
  const english = r.insights.languages.find((l) => l.name === 'English');
  if (otherLangs.length >= 2) add({
    id: 'languages', theme: THEME.magenta, audio: J.artist(otherLangs[0].song)?.preview,
    render: () => (
      <Frame theme={THEME.magenta} dots="85% 85%">
        <Caption bg={YELLOW}>Beyond English</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3cqmin,1.65cqmax)]">
          <div className="wr-visual">
            <Print num size={S(34)} color={INK} off={[YELLOW, CYAN]}>{otherLangs.length + 1}</Print>
            <Line delay={0.4} className="font-bold" style={{ fontSize: S(6) }}>musical worlds in your ears</Line>
          </div>
          <div className="flex flex-col gap-[min(2.4cqmin,1.32cqmax)] min-w-0">
          {english && r.insights.beyond ? (
            <Line delay={0.6} className="font-bold" style={{ fontSize: S(4.2) }}>
              {pct(english.share)} English. The other {fmt(r.insights.beyond.plays)} plays, about {fmt(hoursOf(r.insights.beyond.plays))} hours, took you somewhere else:
            </Line>
          ) : english && <Line delay={0.6} style={{ fontSize: S(4.4) }}>{pct(english.share)} of it was English. The rest took you somewhere else:</Line>}
          {otherLangs.slice(0, 4).map((l, i) => (
            <motion.div key={l.name} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.9 + i * 0.12, ease: EASE }}>
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-prowler" style={{ fontSize: S(7) }}>{l.name}</span>
                <span className={NUM} style={{ fontSize: S(6) }}>{pct(l.share)}</span>
              </div>
              <div className="font-sans truncate" style={{ fontSize: S(3.4), color: THEME.magenta.muted }}>{l.artists.join(', ')}</div>
            </motion.div>
          ))}
          </div>
        </div>
      </Frame>
    ),
  });

  const lat = r.insights.latin;
  if (lat) add({
    id: 'latin', theme: THEME.yellow, audio: J.exact(lat.song).preview,
    render: () => (
      <Frame theme={THEME.yellow} dots="15% 80%">
        <Caption bg={PAPER}>Your Latin year</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3cqmin,1.65cqmax)]">
          <div className="wr-visual"><Cover src={lat.art || lat.song.art} alt={lat.artists[0]} size="min(40cqmin,22cqmax)" tilt={-3} /></div>
          <div className="flex flex-col gap-[min(2.4cqmin,1.32cqmax)] min-w-0">
            <Print num size={S(26)} color={INK} off={[MAGENTA, CYAN]}>{fmt(lat.plays)}</Print>
            <Line delay={0.4} className="font-bold" style={{ fontSize: S(5.4) }}>
              plays of Spanish, Portuguese and Latin music. About {fmt(hoursOf(lat.plays))} hours, {pct(lat.share)} of everything you played.
            </Line>
            <Line delay={0.8} style={{ fontSize: S(4.2) }}>Led by {andList(lat.artists)}.</Line>
            <Line delay={1.1} style={{ fontSize: S(4.2) }}>Your song: {lat.song.title} by {lat.song.artist}, {plural(lat.song.plays, 'play')}.</Line>
          </div>
        </div>
      </Frame>
    ),
  });

  const ug = r.insights.underground;
  if (ug && ug.smallArtists >= 3) add({
    id: 'underground', theme: THEME.ink, audio: J.artist(ug.champion?.song)?.preview, ms: 9000,
    render: () => (
      <Frame theme={THEME.ink} dots="80% 20%">
        <Caption bg={CYAN}>Off the radar</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3cqmin,1.65cqmax)]">
          <div className="wr-visual">
            <Print num size={S(34)} color={CYAN} off={[MAGENTA, YELLOW]}>{pct(ug.share)}</Print>
            <Line delay={0.4} className="font-bold" style={{ fontSize: S(5) }}>of your listening went to artists with fewer than 500,000 listeners on Last.fm.</Line>
          </div>
          <div className="flex flex-col gap-[min(2.6cqmin,1.43cqmax)] min-w-0">
            <motion.div className="flex h-[min(5cqmin,2.75cqmax)] border-[3px] overflow-hidden" style={{ borderColor: PAPER }}
              initial={{ opacity: 0, scaleX: 0.2 }} animate={{ opacity: 1, scaleX: 1 }} transition={{ delay: 0.7, duration: 0.8, ease: EASE }}>
              <div style={{ flex: `${ug.share} 1 0`, background: CYAN }} />
              <div style={{ flex: `${Math.max(0, 1 - ug.share - ug.giants)} 1 0`, background: 'rgba(244,237,225,0.25)' }} />
              <div style={{ flex: `${ug.giants} 1 0`, background: MAGENTA }} />
            </motion.div>
            <Line delay={0.9} style={{ fontSize: S(3.6), color: THEME.ink.muted }}>
              Small artists {pct(ug.share)}. In between {pct(Math.max(0, 1 - ug.share - ug.giants))}. Giants with 3 million or more listeners {pct(ug.giants)}.
            </Line>
            <Line delay={1.1} style={{ fontSize: S(4.4) }}>{fmt(ug.smallArtists)} small artists made it into your year.</Line>
            {ug.champion && (
              <div className="flex items-center gap-[min(3cqmin,1.65cqmax)]">
                <Cover src={ug.champion.art || ug.champion.song.art} alt={ug.champion.name} size="min(20cqmin,11cqmax)" delay={1.3} tilt={3} ring={CYAN} />
                <Line delay={1.4} style={{ fontSize: S(4.2) }}>
                  <b>{ug.champion.name}</b> has {fmt(ug.champion.listeners)} listeners. You played them {fmt(ug.champion.plays)} times.
                </Line>
              </div>
            )}
          </div>
        </div>
      </Frame>
    ),
  });

  if (ug && (ug.rarest || ug.loop)) add({
    id: 'rare', theme: THEME.cyan, audio: (ug.rarest ? J.artist(ug.rarest.song) : J.exact(ug.loop!))?.preview,
    render: () => (
      <Frame theme={THEME.cyan} dots="20% 80%">
        <Caption bg={YELLOW}>You found them anyway</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.4cqmin,1.87cqmax)]">
          {ug.rarest && (ug.rarest.art || ug.rarest.song.art) && (
            <div className="wr-visual">
              <Cover src={ug.rarest.art || ug.rarest.song.art} alt={ug.rarest.name} size="min(38cqmin,21cqmax)" tilt={-4} />
            </div>
          )}
          <div className="flex flex-col gap-[min(2.6cqmin,1.43cqmax)] min-w-0">
            {ug.rarest && (
              <>
                <Print size={S(11)} color={INK} off={[MAGENTA, YELLOW]}>{ug.rarest.name}</Print>
                <Line delay={0.4} className="font-bold" style={{ fontSize: S(5) }}>
                  {fmt(ug.rarest.listeners)} listeners on Last.fm. The rarest artist you kept coming back to: {fmt(ug.rarest.plays)} plays.
                </Line>
              </>
            )}
            {ug.loop && (
              <Line delay={0.9} style={{ fontSize: S(4.4) }}>
                Your hidden loop: {ug.loop.title} by {ug.loop.artist}, {ug.loop.count} times in a row on {day(ug.loop.date)}. They have {fmt(ug.loop.listeners)} listeners.
              </Line>
            )}
          </div>
        </div>
      </Frame>
    ),
  });

  const spree = r.insights.spree;
  if (spree) add({
    id: 'spree', theme: THEME.violet, audio: J.artist(spree.keepers[0] ?? spree.songs[0])?.preview, ms: 9500,
    render: () => (
      <Frame theme={THEME.violet} dots="50% 15%">
        <Caption bg={YELLOW}>The discovery spree</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3cqmin,1.65cqmax)]">
          <div className="wr-visual">
            <Print num size={S(30)} color={YELLOW} off={[MAGENTA, CYAN]}>{spree.count}</Print>
            <Line delay={0.3} className="font-bold" style={{ fontSize: S(5.2) }}>
              artists you had never heard before, met in one sitting. {day(spree.date)}, from {clockOf(spree.start)}.
            </Line>
          </div>
          <div className="flex flex-col gap-[min(2.6cqmin,1.43cqmax)] min-w-0">
            {spree.songs.filter((x) => x.art).length >= 3 && (
              <div className="flex flex-wrap gap-[min(1.4cqmin,0.77cqmax)]">
                {spree.songs.filter((x) => x.art).slice(0, 8).map((x, i) => (
                  <Cover key={`${x.title}-${i}`} src={x.art} alt={x.title} size="min(12cqmin,6.6cqmax)" delay={0.5 + i * 0.12} tilt={i % 2 ? 3 : -3} />
                ))}
              </div>
            )}
            <Line delay={1.3} style={{ fontSize: S(4.2) }}>Among them: {andList(spree.songs.slice(0, 4).map((x) => x.artist))}.</Line>
            {spree.keepers.length > 0 && (
              <Line delay={1.6} style={{ fontSize: S(4.4) }}>
                {spree.keepers.length === 1 ? 'One stayed' : `${spree.keepers.length} stayed`}: {andList(spree.keepers.map((k) => k.artist))}.
              </Line>
            )}
            {spree.gone > 0 && (
              <Line delay={1.9} style={{ fontSize: S(4.2), color: THEME.violet.muted }}>
                {spree.gone === 1 ? 'One of them you never played again.' : `${spree.gone} of them you never played again.`} That is what looking sounds like.
              </Line>
            )}
          </div>
        </div>
      </Frame>
    ),
  });

  // The biggest day of new artists is often the spree's own day; say it once.
  const dh = r.insights.discoveryHour, dd = r.insights.discoveryDay?.date === spree?.date ? null : r.insights.discoveryDay;
  if (dh || dd) add({
    id: 'discovery-time', theme: THEME.paper, audio: J.exact(dd?.song)?.preview,
    render: () => (
      <Frame theme={THEME.paper} dots="85% 80%">
        <Caption bg={CYAN}>When you go looking</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3cqmin,1.65cqmax)]">
          {dh && (
            <div className="wr-visual">
              <Print num size={S(28)} color={VIOLET} off={[MAGENTA, CYAN]}>{hourLabel(dh.hour)}</Print>
              <Line delay={0.4} className="font-bold" style={{ fontSize: S(5) }}>
                Your discovery hour. {pct(dh.share)} of what you played at this hour was new to you.
              </Line>
            </div>
          )}
          {dd && (
            <div className="flex items-center gap-[min(3cqmin,1.65cqmax)] min-w-0">
              <Cover src={dd.song.art} alt={dd.song.title} size="min(22cqmin,12cqmax)" delay={0.8} tilt={-3} />
              <Line delay={0.9} style={{ fontSize: S(4.4) }}>
                Your biggest day of finding things: {day(dd.date)}, {dd.count} new artists. The find that lasted: {dd.song.artist}, whose {dd.song.title} you played {plural(dd.song.plays, 'time')} this year.
              </Line>
            </div>
          )}
        </div>
      </Frame>
    ),
  });

  if (r.genres.length >= 3) add({
    id: 'genres', theme: THEME.yellow,
    render: () => (
      <Frame theme={THEME.yellow} dots="50% 50%">
        <Caption bg={PAPER}>What it sounded like</Caption>
        <div className="flex-1 flex flex-wrap content-center justify-center items-center gap-x-[min(5cqmin,2.75cqmax)] gap-y-[min(1.5cqmin,0.83cqmax)] text-center">
          {r.genres.map((g, i) => (
            <motion.div key={g.name} className="flex flex-col items-center gap-[min(1.2cqmin,0.66cqmax)]"
              initial={{ opacity: 0, scale: 0.4, rotate: i % 2 ? 8 : -8 }} animate={{ opacity: 1, scale: 1, rotate: [-3, 2, -1, 3, -2, 1][i] }}
              transition={{ delay: 0.2 + i * 0.14, type: 'spring', stiffness: 200, damping: 14 }}>
              <span className="font-prowler leading-[0.9]" style={{ fontSize: S(Math.max(8, 30 * Math.sqrt(g.share / r.genres[0].share))), color: i % 2 ? VIOLET : INK }}>{g.name}</span>
              <span className={`${NUM} px-[min(1.6cqmin,0.88cqmax)] py-[min(0.4cqmin,0.22cqmax)]`} style={{ fontSize: S(3.6), background: INK, color: YELLOW }}>{pct(g.share)}</span>
            </motion.div>
          ))}
        </div>
        <Line delay={1.2} className="font-bold text-center" style={{ fontSize: S(4.4) }}>
          Mostly {r.genres[0].name}, with {r.genres[1].name} and {r.genres[2].name} running underneath it all.
        </Line>
      </Frame>
    ),
  });

  if (r.age) {
    const age = r.age;
    add({
      id: 'age', theme: THEME.cyan, audio: J.exact(age.oldest).preview,
      render: () => (
        <Frame theme={THEME.cyan}>
          <Caption bg={PAPER}>Your taste has a birthday</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center">
            <div className="wr-visual"><Print num size="min(40cqmin,22cqmax)" color={INK} off={[MAGENTA, YELLOW]}>{age.medianYear}</Print></div>
            <Line delay={0.5} className="font-bold" style={{ fontSize: 'min(6cqmin,3.3cqmax)' }}>Half your plays were released before this year, half after.</Line>
            <div className="mt-[min(6cqmin,3.3cqmax)] flex items-center gap-[min(4cqmin,2.2cqmax)]">
              <Cover src={age.oldest.art} alt={age.oldest.title} size="min(24cqmin,13.2cqmax)" delay={0.9} tilt={-4} />
              <Line delay={1.1} style={{ fontSize: 'min(4.2cqmin,2.31cqmax)' }}>
                Oldest thing you played: {age.oldest.title} by {age.oldest.artist}, from {age.oldest.year}.
              </Line>
            </div>
          </div>
        </Frame>
      ),
    });
  }

  add({
    id: 'chapters', theme: THEME.paper, audio: J.oneOf(busiestMonth.songs)?.preview,
    render: () => {
      const active = r.months.filter((m) => m.plays > 0);
      // A tile shows its artist's picture the first time that artist leads a
      // month, then the month's song cover, so a repeat artist does not fill
      // the grid with one image.
      const seenArtist = new Set<string>();
      const tileArt = active.map((m) => {
        const first = m.artist ? !seenArtist.has(m.artist) : false;
        if (m.artist) seenArtist.add(m.artist);
        return first ? coverCandidates(m.artistArt, m.song?.art) : coverCandidates(m.song?.art, m.artistArt);
      });
      return (
        <Frame theme={THEME.paper}>
          <Caption>Your year, in {r.months.filter((m) => m.plays > 0).length} chapters</Caption>
          <div className="wr-months flex-1 grid content-center gap-[min(2.5cqmin,1.38cqmax)]" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {active.map((m, i) => (
              <motion.div key={m.month} className="relative border-[3px] overflow-hidden aspect-[3/4]" style={{ borderColor: INK, background: VIOLET }}
                initial={{ opacity: 0, y: 30, rotate: i % 2 ? 3 : -3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ delay: 0.15 + i * 0.07, ease: EASE }}>
                <Art srcs={tileArt[i]} alt="" className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 p-[min(1.6cqmin,0.88cqmax)]" style={{ background: 'linear-gradient(transparent, rgba(18,10,28,0.92) 45%)' }}>
                  <div className="font-prowler" style={{ fontSize: 'min(5cqmin,2.75cqmax)', color: m.month === busiestMonth.month ? YELLOW : PAPER }}>{MONTHS[m.month]}</div>
                  <div className="font-sans font-bold truncate" style={{ fontSize: 'min(2.6cqmin,1.43cqmax)', color: PAPER }}>{m.artist}</div>
                  <div className="font-sans truncate" style={{ fontSize: 'min(2.3cqmin,1.26cqmax)', color: 'rgba(244,237,225,0.7)' }}>{m.song?.title}</div>
                </div>
              </motion.div>
            ))}
          </div>
          <Line delay={1.2} style={{ fontSize: 'min(4cqmin,2.2cqmax)' }}>
            Each one sounded different. Let&apos;s go through them.
          </Line>
        </Frame>
      );
    },
  });


  const monthThemes = [THEME.violet, THEME.magenta, THEME.cyan, THEME.yellow, THEME.ink, THEME.paper];
  const avgNew = r.months.filter((m) => m.plays).reduce((s2, m) => s2 + m.newArtists, 0) / Math.max(1, r.months.filter((m) => m.plays).length);
  r.months.filter((m) => m.plays > 0 && m.song).forEach((m, i) => {
    const theme = monthThemes[i % monthThemes.length];
    const top = m.song!;
    // A top song that already had its moment gives way to the month's next
    // most played, and that song is the one shown, so what plays is what is named.
    // The shown song must also be one that can play, or the page would name one song and sound another.
    const others = m.songs.filter((x) => x !== top && x.preview && !J.heard(x));
    const hero = top.preview && !J.heard(top) ? J.exact(top)! : J.fresh(others, m.artist) ?? J.exact(top)!;
    const swapped = hero !== top;
    // Lines come from the month's own numbers, picked by what stood out.
    const lines = [
      swapped
        ? `${top.title} ruled ${MONTH_NAMES[m.month]} with ${fmt(top.plays)} plays. Now playing: ${hero.title}, ${plural(hero.plays, 'play')}.`
        : top.plays >= 25
        ? `${top.title} played ${fmt(top.plays)} times. It was the sound of ${MONTH_NAMES[m.month]}.`
        : `${m.artist} kept you company through most of it.`,
      m.newArtists >= avgNew * 1.4
        ? `You met ${m.newArtists} new artists. You were looking for something.`
        : m.nightShare >= 0.2
          ? `${pct(m.nightShare)} of it happened between midnight and 5 AM.`
          : m.month === busiestMonth.month
            ? `Your loudest month of the year: ${fmt(m.plays)} plays.`
            : `${fmt(m.plays)} plays across ${m.activeDays} days.`,
    ];
    add({
      id: `month-${m.month}`, theme, audio: hero.preview, ms: 10000,
      render: () => (
        <Frame theme={theme} dots={i % 2 ? '85% 15%' : '15% 85%'}>
          <Caption bg={theme === THEME.yellow ? PAPER : YELLOW}>Chapter {i + 1}</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual">
              <Print size={S(24)} color={theme.fg} off={[CYAN, MAGENTA]}>{MONTH_NAMES[m.month]}</Print>
              {m.era && (
                <motion.div className="mt-[min(2cqmin,1.1cqmax)] self-start inline-block px-[min(3cqmin,1.65cqmax)] py-[min(1.2cqmin,0.66cqmax)] border-[3px] font-prowler"
                  style={{ fontSize: S(7), background: INK, color: YELLOW, borderColor: INK, boxShadow: `5px 5px 0 ${MAGENTA}` }}
                  initial={{ opacity: 0, x: -30, rotate: -4 }} animate={{ opacity: 1, x: 0, rotate: -2 }} transition={{ delay: 0.5, ease: EASE }}>
                  {m.era}
                </motion.div>
              )}
            </div>
            <div className="flex flex-col gap-[min(3.5cqmin,1.93cqmax)] min-w-0">
            <div className="flex items-center gap-[min(4cqmin,2.2cqmax)]">
              <Cover src={hero.art} alt={hero.title} size={S(22)} delay={0.4} tilt={i % 2 ? 3 : -3} />
              <div className="min-w-0">
                <Print size={S(9)} color={theme.fg} delay={0.6}>{hero.title}</Print>
                <Line delay={0.7} style={{ fontSize: S(4), color: theme.muted }}>{hero.artist}</Line>
              </div>
            </div>
            {lines.map((l, k) => (
              <Line key={k} delay={1 + k * 0.25} className={k ? '' : 'font-bold'} style={{ fontSize: S(k ? 4 : 4.8) }}>{l}</Line>
            ))}
            <div className="flex flex-wrap gap-[min(2cqmin,1.1cqmax)]">
              {[[fmt(m.plays), 'plays'], [`${m.newArtists}`, 'new artists'], [`${m.activeDays}`, 'days with music'], [pct(m.nightShare), 'after midnight']].map(([v, l], k) => (
                <motion.div key={l} className="border-[3px] px-[min(2.5cqmin,1.38cqmax)] py-[min(1.2cqmin,0.66cqmax)]" style={{ borderColor: INK, background: PAPER, color: INK }}
                  initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5 + k * 0.08, ease: EASE }}>
                  <span className={NUM} style={{ fontSize: S(5.5) }}>{v}</span>
                  <span className="font-sans font-bold ml-2" style={{ fontSize: S(3) }}>{l}</span>
                </motion.div>
              ))}
            </div>
            {m.songs.filter((x) => x !== hero && x !== top).length > 0 && (
              <Line delay={1.9} style={{ fontSize: S(3.5), color: theme.muted }}>
                Also on repeat: {m.songs.filter((x) => x !== hero && x !== top).map((x) => `${x.title} (${x.plays})`).join(', ')}
              </Line>
            )}
            </div>
          </div>
        </Frame>
      ),
    });
  });

  add({
    id: 'day', theme: THEME.violet, audio: J.exact(r.biggestDay.song).preview,
    render: () => (
      <Frame theme={THEME.violet}>
        <Caption>Your loudest day</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(5cqmin,2.75cqmax)]">
          <div className="wr-visual"><Print num size="min(24cqmin,13.2cqmax)" color={YELLOW} delay={0.2}>{day(r.biggestDay.date)}</Print></div>
          <Line delay={0.5} className="font-bold" style={{ fontSize: 'min(7cqmin,3.85cqmax)', lineHeight: 1.05 }}>{r.biggestDay.plays} songs in one day.</Line>
          <motion.div className="p-[min(4cqmin,2.2cqmax)] border-[3px]" style={{ background: PAPER, color: INK, borderColor: INK, boxShadow: `6px 6px 0 ${INK}` }}
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0, rotate: 1 }} transition={{ delay: 1.3, ease: EASE }}>
            <div className="font-sans font-extrabold" style={{ fontSize: 'min(3.4cqmin,1.87cqmax)' }}>Longest session</div>
            <div className={NUM} style={{ fontSize: 'min(12cqmin,6.6cqmax)' }}>{duration(r.longestSession.minutes)}</div>
            <div className="font-sans" style={{ fontSize: 'min(3.8cqmin,2.09cqmax)' }}>
              {r.longestSession.plays} songs without a 30-minute break, starting {day(r.longestSession.start)} at {hourLabel(new Date(r.longestSession.start).getUTCHours())}.
            </div>
          </motion.div>
        </div>
      </Frame>
    ),
  });

  add({ id: 'clock', theme: THEME.ink, audio: J.exact(r.insights.peakHourSong)?.preview, render: () => <ClockPage r={r} theme={THEME.ink} /> });

  const parts = r.insights.dayparts;
  if (parts.length === 4) add({
    id: 'dayparts', theme: THEME.ink, audio: J.oneOf(parts.map((x) => x.song))?.preview,
    render: () => (
      <div className="wr-quad absolute inset-0 grid grid-cols-2 grid-rows-2">
        {parts.map((d, i) => {
          const t = [THEME.yellow, THEME.cyan, THEME.magenta, THEME.violet][i];
          const label = { morning: 'Mornings sound like', afternoon: 'Afternoons sound like', evening: 'Evenings sound like', night: 'Late nights sound like' }[d.part];
          return (
            <motion.div key={d.part} className="relative overflow-hidden flex flex-col justify-center gap-[min(2cqmin,1.1cqmax)] p-[min(5cqmin,2.75cqmax)]" style={{ background: t.bg, color: t.fg }}
              initial={{ clipPath: 'inset(0 0 100% 0)' }} animate={{ clipPath: 'inset(0 0 0% 0)' }} transition={{ delay: 0.15 + i * 0.35, duration: 0.6, ease: EASE }}>
              <Halftone color={t.dot} from="80% 20%" />
              <span className="relative font-sans font-extrabold" style={{ fontSize: S(3.6) }}>{label}</span>
              <div className="relative flex items-center gap-[min(3cqmin,1.65cqmax)] min-w-0">
                <Cover src={d.song.art} alt={d.song.title} size={S(17)} delay={0.4 + i * 0.35} tilt={i % 2 ? 3 : -3} />
                <div className="min-w-0 flex-1">
                  <Print size={S(7.5)} color={t.fg} delay={0.5 + i * 0.35}>{d.song.title}</Print>
                  <div className="font-sans truncate" style={{ fontSize: S(3.2), color: t.muted }}>{d.song.artist} · {d.song.plays} plays</div>
                </div>
              </div>
            </motion.div>
          );
        })}
        <motion.div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-[min(4cqmin,2.2cqmax)] py-[min(2cqmin,1.1cqmax)] border-[3px] font-prowler text-center"
          style={{ background: PAPER, color: INK, borderColor: INK, fontSize: S(5.5), boxShadow: `6px 6px 0 ${INK}` }}
          initial={{ scale: 0, rotate: -10 }} animate={{ scale: 1, rotate: -3 }} transition={{ delay: 1.8, type: 'spring', stiffness: 240, damping: 14 }}>
          Your day, in four songs
        </motion.div>
      </div>
    ),
  });

  const ins2 = r.insights;
  if (ins2.wakeUp || ins2.goodnight) {
    // One song that both opened the days and closed the nights is said once.
    const same = ins2.wakeUp && ins2.goodnight && ins2.wakeUp.title === ins2.goodnight.title && ins2.wakeUp.artist === ins2.goodnight.artist;
    const halves = (same
      ? [{ s: ins2.wakeUp!, label: 'Your days began and your nights ended with', count: `${ins2.wakeUp!.days} mornings and ${ins2.goodnight!.nights} nights`, t: THEME.yellow }]
      : [
        ins2.wakeUp && { s: ins2.wakeUp, label: 'Your days kept beginning with', count: `${ins2.wakeUp.days} mornings`, t: THEME.yellow },
        ins2.goodnight && { s: ins2.goodnight, label: 'and your nights kept ending with', count: `${ins2.goodnight.nights} nights`, t: THEME.ink },
      ].filter(Boolean)) as { s: WSong; label: string; count: string; t: Theme }[];
    add({
      id: 'bookends', theme: halves[0].t, audio: J.exact(halves[0].s).preview,
      render: () => (
        <div className={`absolute inset-0 grid ${halves.length === 2 ? 'wr-split grid-rows-2' : ''}`}>
          {halves.map((h, i) => (
            <div key={i} className="relative overflow-hidden flex flex-col items-center justify-center text-center gap-[min(2.5cqmin,1.38cqmax)] p-[min(6cqmin,3.3cqmax)]" style={{ background: h.t.bg, color: h.t.fg }}>
              <Halftone color={h.t.dot} from={i ? '80% 80%' : '20% 20%'} />
              <Line delay={0.2 + i * 0.9} className="relative font-bold" style={{ fontSize: S(4.4) }}>{h.label}</Line>
              <div className="relative"><Cover src={h.s.art} alt={h.s.title} size={S(24)} delay={0.4 + i * 0.9} tilt={i ? 3 : -3} ring={i ? MAGENTA : INK} /></div>
              <div className="relative w-full"><Print size={S(9)} color={h.t.fg} delay={0.6 + i * 0.9}>{h.s.title}</Print></div>
              <Line delay={0.8 + i * 0.9} className="relative" style={{ fontSize: S(3.8), color: h.t.muted }}>{h.s.artist} · {h.count}</Line>
            </div>
          ))}
          {ins2.sunday && (
            <motion.div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-[min(4cqmin,2.2cqmax)] py-[min(2cqmin,1.1cqmax)] border-[3px] font-sans font-extrabold text-center"
              style={{ background: CYAN, color: INK, borderColor: INK, fontSize: S(3.4), boxShadow: `5px 5px 0 ${INK}` }}
              initial={{ scale: 0 }} animate={{ scale: 1, rotate: -2 }} transition={{ delay: 2.2, type: 'spring', stiffness: 260, damping: 14 }}>
              Sundays belonged to {ins2.sunday.title}
            </motion.div>
          )}
        </div>
      ),
    });
  }

  if (ins2.longNights) {
    const ln = ins2.longNights;
    add({
      id: 'longnights', theme: THEME.ink, audio: J.exact(ln.song).preview,
      render: () => (
        <Frame theme={THEME.ink} dots="80% 20%">
          <Caption bg={PAPER}>The week the nights got long</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual">
              <Print num size={S(32)} color={VIOLET} off={[CYAN, MAGENTA]}>{pct(ln.nightShare)}</Print>
              <Line delay={0.4} className="font-bold" style={{ fontSize: S(5) }}>after midnight</Line>
            </div>
            <Line delay={0.7} style={{ fontSize: S(5) }}>The week of {day(ln.weekOf)}, more of your listening happened after midnight than any other week.</Line>
            <div className="flex items-center gap-[min(4cqmin,2.2cqmax)]">
              <Cover src={ln.song.art} alt={ln.song.title} size={S(20)} delay={1} tilt={-3} ring={VIOLET} />
              <div className="min-w-0">
                <Line delay={1.1} style={{ fontSize: S(3.6), color: THEME.ink.muted }}>What kept you company</Line>
                <Print size={S(9)} color={PAPER} delay={1.2}>{ln.song.title}</Print>
              </div>
            </div>
            <Line delay={1.6} className="font-bold" style={{ fontSize: S(4.4) }}>Whatever that week was, the music stayed up with you.</Line>
          </div>
        </Frame>
      ),
    });
  }

  if (r.insights.threeAm) {
    const t3 = r.insights.threeAm;
    add({
      id: 'threeam', theme: THEME.ink, audio: J.exact(t3).preview,
      render: () => (
        <Frame theme={THEME.ink} dots="50% 50%">
          <Caption>While everyone slept</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual"><Print num size={S(40)} color={CYAN} off={[VIOLET, MAGENTA]}>3 AM</Print></div>
            <Line delay={0.5} className="font-bold" style={{ fontSize: S(5.5) }}>When the house went quiet, you played</Line>
            <div className="flex items-center gap-[min(4cqmin,2.2cqmax)]">
              <Cover src={t3.art} alt={t3.title} size={S(24)} delay={0.8} tilt={-3} ring={CYAN} />
              <div className="min-w-0">
                <Print size={S(10)} color={PAPER} delay={1}>{t3.title}</Print>
                <Line delay={1.1} style={{ fontSize: S(4.2), color: THEME.ink.muted }}>{t3.artist}</Line>
              </div>
            </div>
            <Line delay={1.4} style={{ fontSize: S(4.4) }}>{t3.nightPlays} times between 2 and 4 AM. Some songs only make sense in the dark.</Line>
          </div>
        </Frame>
      ),
    });
  }
  if (r.streak.days >= 7) add({ id: 'streak', theme: THEME.yellow, audio: J.any()?.preview, render: () => <StreakPage r={r} theme={THEME.yellow} /> });

  {
    const ex = r.insights.explorer;
    const every = Math.max(2, Math.round(1 / ex.firstListenShare));
    add({
      id: 'explorer', theme: THEME.cyan,
      render: () => (
        <Frame theme={THEME.cyan} dots="15% 85%">
          <Caption bg={PAPER}>Always looking</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual">
              <Print num size={S(30)} color={INK} off={[MAGENTA, YELLOW]}>{fmt(ex.once)}</Print>
              <Line delay={0.4} className="font-bold" style={{ fontSize: S(5.5) }}>songs you played exactly once</Line>
            </div>
            <Line delay={0.8} style={{ fontSize: S(5) }}>Heard once, then let go. You never stopped searching.</Line>
            <motion.div className="p-[min(3.5cqmin,1.93cqmax)] border-[3px]" style={{ background: PAPER, color: INK, borderColor: INK, boxShadow: `6px 6px 0 ${INK}` }}
              initial={{ opacity: 0, y: 30, rotate: 2 }} animate={{ opacity: 1, y: 0, rotate: -1 }} transition={{ delay: 1.3, ease: EASE }}>
              <div className={NUM} style={{ fontSize: S(9) }}>1 in {every}</div>
              <div className="font-sans" style={{ fontSize: S(4) }}>plays was a song you were hearing for the first time. {fmt(r.totals.songs)} different songs in all.</div>
            </motion.div>
          </div>
        </Frame>
      ),
    });
  }

  if (r.insights.modes?.explore) {
    const md = r.insights.modes;
    const ex = md.explore!;
    const peak = Math.max(...md.weeks.map((w) => w.novelty));
    add({
      id: 'modes', theme: THEME.paper, audio: J.exact(ex.song).preview, ms: 11000,
      render: () => (
        <Frame theme={THEME.paper} dots="85% 15%">
          <Caption>Your two modes</Caption>
          <Line delay={0.2} className="font-bold mt-[min(3cqmin,1.65cqmax)]" style={{ fontSize: S(5.2), lineHeight: 1.2 }}>
            Some weeks you went looking. Some weeks you went home.
          </Line>
          <div className="flex-1 flex flex-col justify-center gap-[min(3cqmin,1.65cqmax)]">
            <div className="flex items-end gap-[2px] h-[min(26cqmin,14.3cqmax)]" role="img" aria-label="New songs share, week by week">
              {md.weeks.map((w, i) => {
                const isEx = w.weekOf === ex.weekOf;
                const inComfort = md.comfort && w.weekOf >= md.comfort.from && w.weekOf <= md.comfort.to;
                return (
                  <motion.div key={w.weekOf} className="flex-1 origin-bottom"
                    style={{ height: `${Math.max(4, (w.novelty / peak) * 100)}%`, background: isEx ? MAGENTA : inComfort ? VIOLET : 'rgba(18,10,28,0.28)' }}
                    initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.4 + i * 0.025, duration: 0.5, ease: EASE }} />
                );
              })}
            </div>
            <div className="flex justify-between font-sans" style={{ fontSize: S(3), color: THEME.paper.muted }}>
              <span>{day(md.weeks[0].weekOf)}</span><span>Height: share of plays that were brand new to you</span><span>{day(md.weeks[md.weeks.length - 1].weekOf)}</span>
            </div>
            <div className="grid gap-[min(3cqmin,1.65cqmax)] wr-pair">
              <motion.div className="p-[min(3cqmin,1.65cqmax)] border-[3px]" style={{ borderColor: INK, background: MAGENTA, color: INK }}
                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.6, ease: EASE }}>
                <div className="font-sans font-extrabold" style={{ fontSize: S(3.4) }}>Exploring: week of {day(ex.weekOf)}</div>
                <div className={NUM} style={{ fontSize: S(9) }}>{pct(ex.novelty)} new</div>
                <div className="font-sans" style={{ fontSize: S(3.4) }}>Found that week: {ex.song.title}</div>
              </motion.div>
              {md.comfort && (
                <motion.div className="p-[min(3cqmin,1.65cqmax)] border-[3px]" style={{ borderColor: INK, background: VIOLET, color: PAPER }}
                  initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.9, ease: EASE }}>
                  <div className="font-sans font-extrabold" style={{ fontSize: S(3.4) }}>Coming home: {day(md.comfort.from)} to {day(md.comfort.to)}</div>
                  <div className={NUM} style={{ fontSize: S(9) }}>{md.comfort.weeks} weeks</div>
                  <div className="font-sans" style={{ fontSize: S(3.4) }}>Mostly songs you knew. On repeat: {md.comfort.song.title}</div>
                </motion.div>
              )}
            </div>
            <Line delay={2.3} style={{ fontSize: S(3.2), color: THEME.paper.muted }}>
              Researchers who studied years of streaming histories found listeners swing between exploring and returning to favourites. You do it too.
            </Line>
          </div>
        </Frame>
      ),
    });
  }

  if (r.discoveries.length) add({
    id: 'new', theme: THEME.cyan, audio: J.artist(r.discoveries[0].song)?.preview,
    render: () => (
      <Frame theme={THEME.cyan}>
        <Caption bg={PAPER}>Late arrivals</Caption>
        <Line delay={0.2} className="font-bold mt-[min(5cqmin,2.75cqmax)]" style={{ fontSize: 'min(6cqmin,3.3cqmax)', lineHeight: 1.1 }}>You only met them in the last stretch of the year. They moved in anyway.</Line>
        <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4cqmin,2.2cqmax)]">
          {r.discoveries.map((d, i) => (
            <motion.div key={d.name} className="flex items-center gap-[min(4cqmin,2.2cqmax)]" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.12, ease: EASE }}>
              <Cover src={d.art} alt={d.name} size="min(18cqmin,9.9cqmax)" />
              <div>
                <div className="font-prowler" style={{ fontSize: 'min(8cqmin,4.4cqmax)' }}>{d.name}</div>
                <div className="font-sans" style={{ fontSize: 'min(3.6cqmin,1.98cqmax)' }}>First play {day(d.firstPlayed)} · {fmt(d.plays)} plays since</div>
              </div>
            </motion.div>
          ))}
        </div>
      </Frame>
    ),
  });

  const ins = r.insights;
  const activeMonths = r.months.filter((m) => m.plays > 0).length;

  if (ins.night) {
    const n = ins.night;
    add({
      id: 'night', theme: THEME.ink, audio: J.artist(n.nightSong)?.preview,
      render: () => (
        <div className="wr-split absolute inset-0 grid grid-rows-2">
          {[[n.night, n.nightArt, 'After midnight, you become', THEME.ink], [n.day, n.dayArt, 'In daylight, you are', THEME.yellow]].map(([name, art, label, t], k) => (
            <div key={k} className="relative overflow-hidden flex flex-col items-center justify-center text-center gap-[min(3cqmin,1.65cqmax)] p-[min(6cqmin,3.3cqmax)]" style={{ background: (t as Theme).bg, color: (t as Theme).fg }}>
              <Halftone color={(t as Theme).dot} from={k ? '80% 20%' : '20% 80%'} />
              <Line delay={0.2 + k * 0.6} className="relative font-bold" style={{ fontSize: S(4.4) }}>{label as string}</Line>
              <div className="relative"><Cover src={art as string} alt={name as string} size={S(26)} delay={0.4 + k * 0.6} tilt={k ? 3 : -3} ring={k ? INK : MAGENTA} /></div>
              <div className="relative w-full"><Print size={S(11)} color={(t as Theme).fg} delay={0.6 + k * 0.6}>{name as string}</Print></div>
            </div>
          ))}
          <motion.div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-[min(4cqmin,2.2cqmax)] py-[min(2cqmin,1.1cqmax)] border-[3px] font-sans font-extrabold text-center"
            style={{ background: MAGENTA, color: INK, borderColor: INK, fontSize: S(3.6), boxShadow: `5px 5px 0 ${INK}` }}
            initial={{ scale: 0 }} animate={{ scale: 1, rotate: -3 }} transition={{ delay: 1.8, type: 'spring', stiffness: 260, damping: 14 }}>
            Same you. Two soundtracks.
          </motion.div>
        </div>
      ),
    });
  }

  if (ins.constant) {
    const c = ins.constant;
    add({
      id: 'constant', theme: THEME.paper, audio: J.exact(c).preview,
      render: () => (
        <Frame theme={THEME.paper} dots="80% 80%">
          <Caption>Your constant</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4cqmin,2.2cqmax)]">
            <div className="wr-visual"><Cover src={c.art} alt={c.title} size={S(48)} delay={0.2} tilt={-2} /></div>
            <Print size={S(13)} color={INK} delay={0.5}>{c.title}</Print>
            <Line delay={0.7} className="font-bold" style={{ fontSize: S(4.6) }}>{c.artist}</Line>
            <Line delay={1.1} style={{ fontSize: S(5) }}>
              {c.months >= activeMonths ? `It was there in every single month you listened.` : `It was there in ${c.months} of your ${activeMonths} months.`} Artists came and went. This one stayed.
            </Line>
          </div>
        </Frame>
      ),
    });
  }

  if (ins.longest) {
    const L = ins.longest;
    const since = new Date(`${L.since}T00:00:00Z`);
    add({
      id: 'longest', theme: THEME.magenta, audio: J.artist(L.song)?.preview,
      render: () => (
        <Frame theme={THEME.magenta} dots="20% 80%">
          <Caption bg={YELLOW}>The long relationship</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual"><Cover src={L.art} alt={L.name} size={S(46)} delay={0.2} tilt={-2} /></div>
            <Line delay={0.5} className="font-bold" style={{ fontSize: S(5) }}>You&apos;ve had {L.name} since</Line>
            <Print num size={S(16)} color={INK} delay={0.7} off={[YELLOW, CYAN]}>{MONTHS[since.getUTCMonth()]} {since.getUTCFullYear()}</Print>
            <Line delay={1.1} style={{ fontSize: S(5) }}>{L.years} years. {fmt(L.plays)} plays together, and counting.</Line>
            <Line delay={1.5} className="font-bold" style={{ fontSize: S(4.4) }}>Some artists are a phase. This one is part of you.</Line>
          </div>
        </Frame>
      ),
    });
  }

  if (ins.backAgain) {
    const B = ins.backAgain;
    add({
      id: 'backagain', theme: THEME.violet, audio: J.exact(B).preview,
      render: () => (
        <Frame theme={THEME.violet} dots="80% 30%">
          <Caption>Found your way back</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual"><Cover src={B.art} alt={B.title} size={S(44)} delay={0.2} tilt={3} ring={YELLOW} /></div>
            <Line delay={0.5} style={{ fontSize: S(5) }}>In {B.lovedIn} you played</Line>
            <Print size={S(12)} color={YELLOW} delay={0.7}>{B.title}</Print>
            <Line delay={0.9} style={{ fontSize: S(5) }}>{B.lovedPlays} times. Then {fmt(B.gapDays)} days without it.</Line>
            <Line delay={1.4} className="font-bold" style={{ fontSize: S(5) }}>On {day(B.back)}, you came back. It was still there.</Line>
          </div>
        </Frame>
      ),
    });
  }

  if (ins.goingBack && ins.goingBack.share >= 0.3) {
    const G = ins.goingBack;
    add({
      id: 'goingback', theme: THEME.cyan, audio: J.exact(G.song).preview,
      render: () => (
        <Frame theme={THEME.cyan} dots="15% 15%">
          <Caption bg={PAPER}>Going back</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual">
              <Print num size={S(34)} color={INK} off={[MAGENTA, YELLOW]}>{pct(G.share)}</Print>
              <Line delay={0.4} className="font-bold" style={{ fontSize: S(5) }}>of {MONTH_NAMES[G.month]} was songs from your past</Line>
            </div>
            <Line delay={0.7} style={{ fontSize: S(5) }}>More than any other month, you went back to songs you already loved before this year began.</Line>
            <div className="flex items-center gap-[min(4cqmin,2.2cqmax)]">
              <Cover src={G.song.art} alt={G.song.title} size={S(20)} delay={1} tilt={-3} />
              <div className="min-w-0">
                <Print size={S(9)} color={INK} delay={1.1}>{G.song.title}</Print>
                <Line delay={1.2} style={{ fontSize: S(3.8) }}>with you since {G.since} · {G.song.plays} plays that month</Line>
              </div>
            </div>
            <Line delay={1.6} className="font-bold" style={{ fontSize: S(4.4) }}>People reach for what they know when life gets full. Old songs hold more than music.</Line>
          </div>
        </Frame>
      ),
    });
  }

  if (ins.driftedApart) {
    const D = ins.driftedApart;
    add({
      id: 'drifted', theme: THEME.paper, audio: J.artist(D.song)?.preview,
      render: () => (
        <Frame theme={THEME.paper} dots="80% 80%">
          <Caption>Drifted apart</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(3.5cqmin,1.93cqmax)]">
            <div className="wr-visual"><Cover src={D.art} alt={D.name} size={S(40)} delay={0.2} tilt={-4} /></div>
            <Print size={S(12)} color={INK} delay={0.5}>{D.name}</Print>
            <Line delay={0.8} style={{ fontSize: S(5) }}>Your #{D.rankLastYear} artist last year, with {fmt(D.lastYear)} plays.</Line>
            <Line delay={1.2} style={{ fontSize: S(5) }}>This year: {fmt(D.thisYear)}.</Line>
            <Line delay={1.6} className="font-bold" style={{ fontSize: S(4.4) }}>No falling out. People just change what they need to hear.</Line>
          </div>
        </Frame>
      ),
    });
  }

  if (ins.newLoves.length) {
    add({
      id: 'newloves', theme: THEME.yellow,
      render: () => (
        <Frame theme={THEME.yellow}>
          <Caption bg={PAPER}>New this year</Caption>
          <Line delay={0.2} className="font-bold mt-[min(4cqmin,2.2cqmax)]" style={{ fontSize: S(6) }}>
            {ins.newLoves.length === 1 ? 'One of your top five' : `${ins.newLoves.length} of your top five`} wasn&apos;t even in your life last year.
          </Line>
          <div className="flex-1 flex flex-wrap items-center justify-center gap-[min(5cqmin,2.75cqmax)]">
            {ins.newLoves.map((n, i) => (
              <motion.div key={n.name} className="flex flex-col items-center gap-2" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * 0.15, ease: EASE }}>
                <Cover src={n.art} alt={n.name} size={S(24)} tilt={i % 2 ? 3 : -3} />
                <span className="font-prowler" style={{ fontSize: S(6) }}>{n.name}</span>
                <span className="font-sans" style={{ fontSize: S(3.4) }}>{fmt(n.plays)} plays</span>
              </motion.div>
            ))}
          </div>
        </Frame>
      ),
    });
  }

  if (ins.fastest) {
    const f = ins.fastest;
    add({
      id: 'fastest', theme: THEME.cyan, audio: J.artist(f.song)?.preview,
      render: () => (
        <Frame theme={THEME.cyan}>
          <Caption bg={PAPER}>Fastest obsession</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4cqmin,2.2cqmax)]">
            <div className="wr-visual"><Print num size={S(44)} color={INK} off={[MAGENTA, YELLOW]}>{f.days} {f.days === 1 ? 'day' : 'days'}</Print></div>
            <Line delay={0.5} className="font-bold" style={{ fontSize: S(6) }}>From first listen to 50 plays.</Line>
            <div className="flex items-center gap-[min(4cqmin,2.2cqmax)]">
              <Cover src={f.art} alt={f.name} size={S(22)} delay={0.8} />
              <Print size={S(11)} color={INK} delay={1}>{f.name}</Print>
            </div>
            <Line delay={1.3} style={{ fontSize: S(4.2) }}>You hit play number 50 on {day(f.reached)}. Nobody else moved that fast.</Line>
          </div>
        </Frame>
      ),
    });
  }

  if (ins.binge) {
    const b2 = ins.binge;
    add({
      id: 'binge', theme: THEME.violet, audio: J.exact(b2).preview,
      render: () => (
        <Frame theme={THEME.violet} dots="50% 20%">
          <Caption>The one-day wonder</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4cqmin,2.2cqmax)]">
            <div className="wr-visual"><Cover src={b2.art} alt={b2.title} size={S(46)} delay={0.2} tilt={3} /></div>
            <Line delay={0.5} className="font-bold" style={{ fontSize: S(5) }}>On {day(b2.date)} you played</Line>
            <Print size={S(13)} color={YELLOW} delay={0.7}>{b2.title}</Print>
            <Print num size={S(20)} color={PAPER} delay={1}>{b2.dayPlays} times</Print>
            <Line delay={1.5} style={{ fontSize: S(4.6) }}>
              {b2.plays === b2.dayPlays ? 'Then you never played it again. One day. That was all it needed.' : 'And barely touched it again. Some songs are just for one day.'}
            </Line>
          </div>
        </Frame>
      ),
    });
  }

  if (ins.comeback) {
    const c2 = ins.comeback;
    add({
      id: 'comeback', theme: THEME.yellow, audio: J.exact(c2).preview,
      render: () => (
        <Frame theme={THEME.yellow}>
          <Caption bg={PAPER}>The comeback</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(4cqmin,2.2cqmax)]">
            <div className="wr-visual"><Print num size={S(40)} color={INK} off={[MAGENTA, CYAN]}>{c2.gapDays} days</Print></div>
            <Line delay={0.5} className="font-bold" style={{ fontSize: S(5.6) }}>That&apos;s how long you stayed away from</Line>
            <div className="flex items-center gap-[min(4cqmin,2.2cqmax)]">
              <Cover src={c2.art} alt={c2.title} size={S(22)} delay={0.8} tilt={-3} />
              <div className="min-w-0">
                <Print size={S(9)} color={INK} delay={1}>{c2.title}</Print>
                <Line delay={1.1} style={{ fontSize: S(4) }}>{c2.artist}</Line>
              </div>
            </div>
            <Line delay={1.4} style={{ fontSize: S(4.4) }}>On {day(c2.back)} you came back to it, like nothing had changed.</Line>
          </div>
        </Frame>
      ),
    });
  }

  {
    const first = r.firstPlay, a = r.topArtists[0], minutesAll = r.totals.minutes;
    const sentences = [
      `${r.year} began on ${day(first.at)} with ${first.title}.`,
      `${a.name} became home: ${fmt(a.plays)} plays.`,
      ins.longest && ins.longest.name === a.name
        ? `You've had them since ${new Date(`${ins.longest.since}T00:00:00Z`).getUTCFullYear()}. Some things stay.`
        : ins.longest && `And ${ins.longest.name}, with you since ${new Date(`${ins.longest.since}T00:00:00Z`).getUTCFullYear()}, never left.`,
      ins.constant && `${ins.constant.title} never left. It was there in ${ins.constant.months} months.`,
      ins.fastest && `You found ${ins.fastest.name} and played them 50 times in ${plural(ins.fastest.days, 'day')}.`,
      ins.binge && `On ${day(ins.binge.date)} you played ${ins.binge.title} ${ins.binge.dayPlays} times, then let it go.`,
      `All of it adds up to ${plural(Math.floor(minutesAll / 1440), 'day')}, ${plural(Math.floor((minutesAll % 1440) / 60), 'hour')} and ${plural(minutesAll % 60, 'minute')} of music.`,
      `Whatever ${r.year + 1} sounds like, meet it with the volume up.`,
    ].filter(Boolean) as string[];
    add({
      id: 'letter', theme: THEME.paper, audio: J.any()?.preview, ms: 18000,
      render: () => (
        <Frame theme={THEME.paper} dots="10% 10%">
          <Caption>Before you go</Caption>
          <div className="wr-body flex-1 flex flex-col justify-center gap-[min(1.8cqmin,1cqmax)]">
            <Line delay={0.2} className="font-prowler" style={{ fontSize: S(8), color: VIOLET }}>Dear you,</Line>
            {sentences.map((t, k) => (
              <Line key={k} delay={0.6 + k * 0.55} className={k === sentences.length - 1 ? 'font-bold' : ''} style={{ fontSize: S(4.2), lineHeight: 1.3 }}>{t}</Line>
            ))}
            <Line delay={0.8 + sentences.length * 0.55} className="font-prowler" style={{ fontSize: S(7), color: MAGENTA }}>Prowler</Line>
          </div>
        </Frame>
      ),
    });
  }

  add({
    id: 'persona', theme: THEME.magenta, audio: J.any()?.preview,
    render: () => (
      <Frame theme={THEME.magenta} dots="50% 30%">
        <Caption bg={YELLOW}>Your listening personality</Caption>
        <div className="wr-body flex-1 flex flex-col justify-center items-center text-center">
          <div className="wr-visual"><motion.div className="w-[min(62cqmin,34.1cqmax)] aspect-square rounded-full border-[4px] grid place-items-center" style={{ borderColor: INK, background: YELLOW, boxShadow: `8px 8px 0 ${INK}` }}
            initial={{ scale: 3, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: -8, opacity: 1 }} transition={{ type: 'spring', stiffness: 180, damping: 13, delay: 0.3 }}>
            <div className="font-prowler px-[min(6cqmin,3.3cqmax)]" style={{ fontSize: 'min(11cqmin,6.05cqmax)', color: INK, lineHeight: 0.9 }}>{r.personality.name}</div>
          </motion.div></div>
          <Line delay={1.1} className="font-bold mt-[min(8cqmin,4.4cqmax)]" style={{ fontSize: 'min(5.4cqmin,2.97cqmax)' }}>{r.personality.line}</Line>
        </div>
      </Frame>
    ),
  });

  add({
    id: 'poster', theme: THEME.ink, audio: s1.preview, hold: true,
    render: ({ replay }) => (
      <Frame theme={THEME.ink} dots="50% 50%">
        <ShareStudio r={r} replay={replay} />
      </Frame>
    ),
  });

  // Every page plays something, so the music moves with the story.
  const pool = [...new Set([...r.topSongs, ...r.topArtists.map((x) => x.topSong), ...r.months.flatMap((m) => m.songs)]
    .map((x) => x.preview).filter(Boolean))] as string[];
  let k = 3;
  // Pages about one artist or song keep the previous clip rather than play
  // someone else's: a mismatched song breaks the moment.
  const ambient = new Set(['time', 'genres', 'explorer', 'persona', 'age', 'passport']);
  for (const pg of pages) if (!pg.audio && ambient.has(pg.id) && pool.length) pg.audio = pool[k++ % pool.length];
  return pages;
}

// ── Share cards ──────────────────────────────────────────────────────────────
// Each card is 9:16 with its own unit space (cqw = card width), sized for a
// story post. Save writes a PNG; Share hands the image to the device's share
// sheet where the browser supports sharing files.

function CardShell({ bg, fg, year, children, dots = 'rgba(18,10,28,0.1)' }: { bg: string; fg: string; year: number; children: ReactNode; dots?: string }) {
  return (
    <div className="absolute inset-0 flex flex-col p-[7cqw] gap-[4cqw]" style={{ background: bg, color: fg }}>
      <Halftone color={dots} from="85% 15%" />
      <div className="relative flex-1 min-h-0 flex flex-col gap-[4cqw]">{children}</div>
      <div className="relative flex justify-between items-end font-sans font-extrabold" style={{ fontSize: '3.4cqw' }}>
        <span>Prowler&apos;s Year</span><span className={NUM} style={{ fontSize: '5cqw' }}>{year}</span>
      </div>
    </div>
  );
}

function shareCards(r: WrappedReport): { id: string; label: string; swatch: string; render: () => ReactNode }[] {
  const a1 = r.topArtists[0], s1 = r.topSongs[0];
  const label = (t: string, color: string) => <div className="font-sans font-extrabold uppercase" style={{ fontSize: '3.6cqw', color }}>{t}</div>;
  const cards = [
    { id: 'summary', label: 'Summary', swatch: PAPER, render: () => (
      <CardShell bg={PAPER} fg={INK} year={r.year}>
        <div className="font-prowler leading-[0.9]" style={{ fontSize: '13cqw' }}><span className={NUM}>{r.year}</span> wrapped</div>
        <div className="flex gap-[4cqw] items-center">
          <Cover src={a1.art} alt={a1.name} size="34cqw" tilt={-3} />
          <div>
            {label('Minutes listened', THEME.paper.muted)}
            <div className={NUM} style={{ fontSize: '12cqw', color: VIOLET }}>{fmt(r.totals.minutes)}</div>
            {label('Personality', THEME.paper.muted)}
            <div className="font-prowler" style={{ fontSize: '6.5cqw' }}>{r.personality.name}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-[4cqw]">
          {[['Top artists', r.topArtists.map((a) => a.name)], ['Top songs', r.topSongs.map((x) => x.title)]].map(([l, items]) => (
            <div key={l as string} className="min-w-0">
              {label(l as string, MAGENTA)}
              {(items as string[]).map((t, i) => <div key={t} className="font-sans font-bold truncate" style={{ fontSize: '3.8cqw' }}>{i + 1}&nbsp; {t}</div>)}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-[3cqw] mt-auto">
          {[[fmt(r.totals.plays), 'plays'], [fmt(r.totals.artists), 'artists'], [`${r.streak.days} days`, 'best streak']].map(([v, l]) => (
            <div key={l} className="border-[3px] p-[2cqw]" style={{ borderColor: INK, background: YELLOW }}>
              <div className={NUM} style={{ fontSize: '6.5cqw' }}>{v}</div>
              <div className="font-sans font-bold" style={{ fontSize: '3cqw' }}>{l}</div>
            </div>
          ))}
        </div>
      </CardShell>
    ) },
    { id: 'artist', label: 'Top artist', swatch: MAGENTA, render: () => (
      <CardShell bg={MAGENTA} fg={INK} year={r.year}>
        {label(`My #1 artist of ${r.year}`, INK)}
        <div className="flex-1 grid place-items-center"><Cover src={a1.art} alt={a1.name} size="70cqw" tilt={-2} /></div>
        <div className="font-prowler leading-[0.9]" style={{ fontSize: '15cqw' }}>{a1.name}</div>
        <div className="font-sans font-bold" style={{ fontSize: '4.6cqw' }}>{fmt(a1.plays)} plays · {pct(a1.share)} of my year</div>
      </CardShell>
    ) },
    { id: 'song', label: 'Song of the year', swatch: CYAN, render: () => (
      <CardShell bg={CYAN} fg={INK} year={r.year}>
        {label(`My song of ${r.year}`, INK)}
        <div className="flex-1 grid place-items-center"><Cover src={s1.art} alt={s1.title} size="72cqw" tilt={2} /></div>
        <div className="font-prowler leading-[0.9]" style={{ fontSize: '14cqw' }}>{s1.title}</div>
        <div className="font-sans font-bold" style={{ fontSize: '4.6cqw' }}>{s1.artist} · {fmt(s1.plays)} plays</div>
      </CardShell>
    ) },
    { id: 'minutes', label: 'Minutes', swatch: VIOLET, render: () => (
      <CardShell bg={VIOLET} fg={PAPER} year={r.year} dots="rgba(255,255,255,0.12)">
        {label(`I listened in ${r.year} for`, YELLOW)}
        <div className="flex-1 flex flex-col justify-center">
          <div className={NUM} style={{ fontSize: '24cqw', lineHeight: 0.95 }}>{fmt(r.totals.minutes)}</div>
          <div className="font-sans font-extrabold" style={{ fontSize: '6cqw' }}>minutes</div>
          <div className="mt-[6cqw] font-prowler" style={{ fontSize: '9cqw', color: YELLOW, lineHeight: 1 }}>
            That&apos;s {plural(Math.floor(r.totals.minutes / 1440), 'day')} without stopping.
          </div>
        </div>
      </CardShell>
    ) },
    { id: 'artists', label: 'Top 5 artists', swatch: INK, render: () => (
      <CardShell bg={INK} fg={PAPER} year={r.year} dots="rgba(244,237,225,0.08)">
        {label(`My top artists of ${r.year}`, YELLOW)}
        <div className="flex-1 flex flex-col justify-center gap-[4cqw]">
          {r.topArtists.map((a, i) => (
            <div key={a.name} className="flex items-center gap-[4cqw]">
              <span className={NUM} style={{ fontSize: '9cqw', color: i ? 'rgba(244,237,225,0.6)' : YELLOW, width: '7cqw' }}>{i + 1}</span>
              <Cover src={a.art} alt={a.name} size="17cqw" ring={MAGENTA} />
              <div className="min-w-0"><div className="font-prowler truncate" style={{ fontSize: '7.5cqw' }}>{a.name}</div>
                <div className="font-sans" style={{ fontSize: '3.4cqw', color: 'rgba(244,237,225,0.6)' }}>{fmt(a.plays)} plays</div></div>
            </div>
          ))}
        </div>
      </CardShell>
    ) },
    { id: 'songs', label: 'Top 5 songs', swatch: YELLOW, render: () => (
      <CardShell bg={YELLOW} fg={INK} year={r.year}>
        {label(`My top songs of ${r.year}`, INK)}
        <div className="flex-1 flex flex-col justify-center gap-[4cqw]">
          {r.topSongs.map((x, i) => (
            <div key={x.title + x.artist} className="flex items-center gap-[4cqw]">
              <span className={NUM} style={{ fontSize: '9cqw', color: i ? INK : MAGENTA, width: '7cqw' }}>{i + 1}</span>
              <Cover src={x.art} alt={x.title} size="17cqw" />
              <div className="min-w-0"><div className="font-prowler truncate" style={{ fontSize: '7cqw' }}>{x.title}</div>
                <div className="font-sans truncate" style={{ fontSize: '3.4cqw' }}>{x.artist} · {fmt(x.plays)} plays</div></div>
            </div>
          ))}
        </div>
      </CardShell>
    ) },
    { id: 'persona', label: 'Personality', swatch: MAGENTA, render: () => (
      <CardShell bg={MAGENTA} fg={INK} year={r.year}>
        {label(`My listening personality, ${r.year}`, INK)}
        <div className="flex-1 grid place-items-center">
          <div className="w-[72cqw] aspect-square rounded-full border-[1.2cqw] grid place-items-center text-center" style={{ borderColor: INK, background: YELLOW, boxShadow: `2cqw 2cqw 0 ${INK}`, transform: 'rotate(-8deg)' }}>
            <div className="font-prowler px-[7cqw]" style={{ fontSize: '12cqw', lineHeight: 0.9 }}>{r.personality.name}</div>
          </div>
        </div>
        <div className="font-sans font-bold" style={{ fontSize: '5cqw' }}>{r.personality.line}</div>
      </CardShell>
    ) },
  ];
  if (r.loop.count >= 5) cards.push({ id: 'loop', label: 'The loop', swatch: INK, render: () => (
    <CardShell bg={INK} fg={PAPER} year={r.year} dots="rgba(244,237,225,0.08)">
      {label(`${day(r.loop.date)}, ${r.year}`, MAGENTA)}
      <div className="flex-1 flex flex-col justify-center">
        <div className={NUM} style={{ fontSize: '50cqw', lineHeight: 0.9, color: MAGENTA }}>{r.loop.count}</div>
        <div className="font-sans font-extrabold" style={{ fontSize: '7cqw' }}>times in a row.</div>
        <div className="mt-[5cqw] flex items-center gap-[4cqw]">
          <Cover src={r.loop.art} alt={r.loop.title} size="22cqw" ring={MAGENTA} />
          <div className="min-w-0"><div className="font-prowler" style={{ fontSize: '8cqw' }}>{r.loop.title}</div>
            <div className="font-sans" style={{ fontSize: '4cqw', color: 'rgba(244,237,225,0.6)' }}>{r.loop.artist}</div></div>
        </div>
      </div>
    </CardShell>
  ) });
  if (r.countries.length >= 2 && r.originKnownShare >= 0.3) cards.push({ id: 'passport', label: 'Sound passport', swatch: VIOLET, render: () => (
    <CardShell bg={VIOLET} fg={PAPER} year={r.year} dots="rgba(255,255,255,0.12)">
      {label('My sound passport', YELLOW)}
      <div className="font-prowler leading-[0.9]" style={{ fontSize: '13cqw' }}>{r.countries.length} countries</div>
      <div className="flex-1 flex flex-col justify-center gap-[4cqw]">
        {r.countries.slice(0, 6).map((c) => (
          <div key={c.code} className="flex items-center gap-[4cqw]">
            <span style={{ fontSize: '9cqw' }}>{flag(c.code)}</span>
            <div className="flex-1 min-w-0"><div className="font-sans font-extrabold truncate" style={{ fontSize: '5cqw' }}>{countryName(c.code)}</div>
              <div className="font-sans truncate" style={{ fontSize: '3.4cqw', color: 'rgba(244,237,225,0.7)' }}>{c.artists.join(', ')}</div></div>
            <span className={NUM} style={{ fontSize: '8cqw', color: YELLOW }}>{pct(c.share)}</span>
          </div>
        ))}
      </div>
    </CardShell>
  ) });
  return cards;
}

export function ShareStudio({ r, replay }: { r: WrappedReport; replay: () => void }) {
  const cards = useMemo(() => shareCards(r), [r]);
  const [pick, setPick] = useState(cards[0].id);
  const [note, setNote] = useState<string | null>(null);
  const card = cards.find((c) => c.id === pick) ?? cards[0];
  const canShare = typeof navigator !== 'undefined' && 'canShare' in navigator;

  const render = async () => {
    const node = document.querySelector<HTMLElement>('[data-poster-card]');
    if (!node) throw new Error('No card');
    // Straight, and exactly story size (1080 x 1920) whatever the screen.
    return toPng(node, { pixelRatio: 1080 / node.offsetWidth, cacheBust: true, style: { transform: 'none', margin: '0' } });
  };
  const fileName = `wrapped-${r.year}-${card.id}.png`;
  const save = async () => {
    try {
      const a = document.createElement('a');
      a.href = await render();
      a.download = fileName;
      a.click();
      setNote('Saved.');
    } catch {
      setNote('A cover blocked the download. Take a screenshot of the card instead.');
    }
  };
  const share = async () => {
    try {
      const blob = await (await fetch(await render())).blob();
      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `My ${r.year} Wrapped` });
        setNote(null);
      } else {
        setNote('This browser cannot share images directly. Use Save image, then post it.');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote('Sharing failed. Use Save image, then post it.');
    }
  };
  const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onPointerUp: (e: React.PointerEvent) => e.stopPropagation() };

  return (
    <div className="wr-poster flex-1 min-h-0 flex flex-col items-center justify-center gap-[min(4cqmin,2.2cqmax)]">
      <motion.div key={card.id} data-poster-card className="relative overflow-hidden border-[3px] shrink-0"
        style={{ width: 'min(86cqw, 46cqh)', aspectRatio: '9 / 16', containerType: 'inline-size', borderColor: INK, boxShadow: `10px 10px 0 ${MAGENTA}` }}
        initial={{ opacity: 0, y: 30, rotate: 3 }} animate={{ opacity: 1, y: 0, rotate: -1.5 }} transition={{ duration: 0.5, ease: EASE }}>
        {card.render()}
      </motion.div>
      <div className="wr-poster-actions flex flex-col gap-[min(2.4cqmin,1.32cqmax)] w-[min(86cqw,46cqh)]" data-skip-capture>
        <div className="font-sans font-extrabold" style={{ fontSize: S(3.4), color: YELLOW }}>Pick a card to share</div>
        <div className="flex flex-wrap gap-[min(1.4cqmin,0.77cqmax)]" role="radiogroup" aria-label="Share card">
          {cards.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={c.id === card.id} {...stop}
              onClick={(e) => { e.stopPropagation(); setPick(c.id); setNote(null); }}
              className="flex items-center gap-2 px-[min(2cqmin,1.1cqmax)] py-[min(1cqmin,0.55cqmax)] border-2 font-sans font-bold focus-visible:outline-2"
              style={{ fontSize: S(3.2), borderColor: c.id === card.id ? YELLOW : 'rgba(244,237,225,0.35)', background: c.id === card.id ? 'rgba(255,225,77,0.12)' : 'transparent', color: PAPER }}>
              <span className="inline-block w-[0.9em] h-[0.9em] border" style={{ background: c.swatch, borderColor: PAPER }} />{c.label}
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          <button type="button" {...stop} onClick={(e) => { e.stopPropagation(); save(); }}
            className="flex-1 flex items-center justify-center gap-2 py-[min(2.4cqmin,1.32cqmax)] border-[3px] font-sans font-extrabold focus-visible:outline-4"
            style={{ borderColor: PAPER, background: YELLOW, color: INK, fontSize: S(3.6) }}><FiDownload />Save image</button>
          {canShare && (
            <button type="button" {...stop} onClick={(e) => { e.stopPropagation(); share(); }}
              className="flex-1 flex items-center justify-center gap-2 py-[min(2.4cqmin,1.32cqmax)] border-[3px] font-sans font-extrabold focus-visible:outline-4"
              style={{ borderColor: PAPER, background: MAGENTA, color: INK, fontSize: S(3.6) }}><FiShare2 />Share</button>
          )}
        </div>
        <button type="button" {...stop} onClick={(e) => { e.stopPropagation(); replay(); }}
          className="flex items-center justify-center gap-2 py-[min(2cqmin,1.1cqmax)] border-[3px] font-sans font-extrabold focus-visible:outline-4"
          style={{ borderColor: 'rgba(244,237,225,0.5)', color: PAPER, fontSize: S(3.4) }}><FiRotateCcw />Watch again</button>
        {note && <div className="font-sans" role="status" style={{ fontSize: S(3.2), color: PAPER }}>{note}</div>}
      </div>
    </div>
  );
}

// ── Fetching the year ────────────────────────────────────────────────────────

/**
 * Reads a Wrapped response and turns failures into a sentence that says what
 * happened: a slow first build, a refusal from the server, or no connection.
 */
export async function readWrapped(res: Response) {
  const j = await res.json().catch(() => null);
  if (j?.success) return j;
  if (j?.error) throw new Error(j.error);
  if (res.status === 504) throw new Error('Your year took too long to put together. What was found is saved, so the next try is faster.');
  throw new Error(`The server could not build your Wrapped (error ${res.status}). Try again.`);
}
export const OFFLINE = 'Could not reach the server. Check your connection and try again.';

// ── Loading ──────────────────────────────────────────────────────────────────

// Sourced quotes only; several popular music quotes are misattributed.
const QUOTES: [string, string][] = [
  ['Without music, life would be a mistake.', 'Friedrich Nietzsche, Twilight of the Idols'],
  ['After silence, that which comes nearest to expressing the inexpressible is music.', 'Aldous Huxley, Music at Night'],
  ['Music expresses that which cannot be said and on which it is impossible to be silent.', 'Victor Hugo'],
  ['One good thing about music, when it hits you, you feel no pain.', 'Bob Marley, Trenchtown Rock'],
  ['If music be the food of love, play on.', 'William Shakespeare, Twelfth Night'],
];

/**
 * The report arrives in one response, so true progress is unknown: the bar
 * moves fast at first and slows as it nears the end, and the screen goes
 * away the moment the year is ready.
 */
function Loading({ year }: { year: number }) {
  const [q, setQ] = useState(() => year % QUOTES.length);
  useEffect(() => {
    const id = setInterval(() => setQ((i) => (i + 1) % QUOTES.length), 4200);
    return () => clearInterval(id);
  }, []);
  const [quote, by] = QUOTES[q];
  return (
    <div className="absolute inset-0 overflow-hidden flex flex-col items-center justify-center gap-[min(6cqmin,3.3cqmax)] px-[8cqw]" style={{ background: INK, color: PAPER }}>
      <Halftone color="rgba(244,237,225,0.07)" from="50% 50%" />
      <div className="relative font-prowler text-center" style={{ fontSize: S(9), color: YELLOW }}>Putting your <span className={NUM}>{year}</span> together</div>
      <div className="relative w-[min(70cqw,560px)] h-[min(2.2cqmin,14px)] border-2" style={{ borderColor: PAPER }}
        role="progressbar" aria-label={`Loading your ${year} Wrapped`}>
        <motion.div className="h-full" style={{ background: MAGENTA }}
          initial={{ width: '0%' }} animate={{ width: ['0%', '55%', '80%', '92%'] }}
          transition={{ duration: 22, times: [0, 0.18, 0.5, 1], ease: 'easeOut' }} />
      </div>
      <div className="relative min-h-[min(22cqmin,12cqmax)] max-w-[min(80cqw,720px)] text-center">
        <AnimatePresence mode="wait">
          <motion.figure key={q} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.5, ease: EASE }}>
            <blockquote className="font-sans font-bold" style={{ fontSize: S(4.6), lineHeight: 1.35 }}>&ldquo;{quote}&rdquo;</blockquote>
            <figcaption className="font-sans mt-[min(2cqmin,1.1cqmax)]" style={{ fontSize: S(3.2), color: 'rgba(244,237,225,0.6)' }}>{by}</figcaption>
          </motion.figure>
        </AnimatePresence>
      </div>
    </div>
  );
}

// ── Audio: one clip per page, crossfaded; silent until the reader taps in ─────

function useClip(src: string | null | undefined, enabled: boolean, muted: boolean, upcoming?: string | null) {
  const current = useRef<HTMLAudioElement | null>(null);
  // The next page's clip is downloaded ahead, so it starts the moment the page turns.
  const ready = useRef(new Map<string, HTMLAudioElement>());
  useEffect(() => {
    if (!upcoming || ready.current.has(upcoming) || current.current?.dataset.src === upcoming) return;
    const a = new Audio();
    a.preload = 'auto';
    a.src = upcoming;
    a.load();
    ready.current.set(upcoming, a);
    for (const k of [...ready.current.keys()]) if (ready.current.size > 2 && k !== upcoming) ready.current.delete(k);
  }, [upcoming]);
  const playing = useRef(new Set<HTMLAudioElement>());
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
    playing.current.forEach((a) => { a.muted = muted; });
  }, [muted]);
  useEffect(() => {
    if (!enabled || src === undefined || (src && current.current?.dataset.src === src)) return;
    if (src === null) {
      // This page's song has no clip: fall silent rather than carry the last
      // page's song into a different moment.
      const set = playing.current;
      for (const old of set) {
        animate(old.volume, 0, { duration: 0.5, onUpdate: (v) => { old.volume = v; } });
        setTimeout(() => { old.pause(); set.delete(old); }, 520);
      }
      current.current = null;
      return;
    }
    const next = ready.current.get(src) ?? new Audio(src);
    ready.current.delete(src);
    next.dataset.src = src;
    next.loop = true;
    next.volume = 0.2;
    next.muted = mutedRef.current;
    // Every older clip fades and is then always stopped, even if the fade is
    // cut short by another page change. A cancelled fade used to leave the old
    // clip playing under everything after it.
    const set = playing.current;
    for (const old of set) {
      animate(old.volume, 0, { duration: 0.45, onUpdate: (v) => { old.volume = v; } });
      setTimeout(() => { old.pause(); old.removeAttribute('src'); old.load(); set.delete(old); }, 480);
    }
    set.add(next);
    current.current = next;
    next.play().catch(() => {});
    animate(0.2, 0.6, { duration: 0.35, onUpdate: (v) => { if (current.current === next) next.volume = v; } });
  }, [src, enabled]);
  useEffect(() => {
    const set = playing.current;
    return () => { set.forEach((a) => a.pause()); set.clear(); };
  }, []);
}

// ── Player ───────────────────────────────────────────────────────────────────

export function Wrapped({ year, source, onClose, onYear }: { year: number; source: Source; onClose: () => void; onYear: (y: number) => void }) {
  const [report, setReport] = useState<WrappedReport | null>(null);
  const [years, setYears] = useState<number[]>([]);
  const [locked, setLocked] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  // Holding the screen pauses until release; the pause button stays paused.
  // Either way only the page timer stops; the music keeps playing.
  const [holding, setHolding] = useState(false);
  const [stopped, setStopped] = useState(false);
  const paused = holding || stopped;
  const [muted, setMuted] = useState(false);
  const [started, setStarted] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);

  useEffect(() => {
    let live = true;
    source.load(year, 'comic')
      .then((j) => { if (live) { setReport(j.report); setYears(j.years); setLocked(j.locked); } })
      .catch((e) => { if (live) setError(e instanceof TypeError ? OFFLINE : e.message); });
    return () => { live = false; };
  }, [year, attempt, source]);

  const pages = useMemo(() => (report ? buildPages(report) : []), [report]);
  const page = pages[index];

  const go = useCallback((to: number) => {
    if (!pages.length) return;
    const clamped = Math.max(0, Math.min(pages.length - 1, to));
    if (clamped === index) return;
    setDir(clamped > index ? 1 : -1);
    setIndex(clamped);
    setStarted(true);
  }, [pages.length, index]);
  const next = useCallback(() => go(index + 1), [go, index]);
  const prev = useCallback(() => go(index - 1), [go, index]);

  // A page whose song has no clip keeps the music of the page before rather than going silent.
  useClip(page?.audio ?? undefined, started, muted, pages[index + 1]?.audio);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === ' ') { e.preventDefault(); setStopped((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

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

  return createPortal(
    <motion.div id="wrapped-root" className="fixed inset-0" style={{ background: INK, zIndex: 2147483000 }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label={`${year} Wrapped`}>
      <div
        data-wrapped-frame
        className="relative w-full h-full overflow-hidden select-none touch-none"
        style={{ containerType: 'size', containerName: 'wr' }}
        onPointerDown={page && !page.hold ? onDown : undefined}
        onPointerUp={page && !page.hold ? onUp : undefined}
        onPointerLeave={() => { if (held.current) setHolding(false); }}
      >
        {!report && !error && (
          <Loading year={year} />
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-[min(4cqmin,2.2cqmax)] p-8 text-center font-sans font-bold" style={{ background: INK, color: PAPER, fontSize: 'min(4.4cqmin,2.42cqmax)' }}>
            <div className="max-w-[min(80cqw,900px)]" role="alert">{error}</div>
            <button type="button" onClick={() => { setError(null); setAttempt((n) => n + 1); }}
              onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
              className="wr-ctl flex items-center gap-2 px-6 py-3 border-[3px] font-extrabold" style={{ background: YELLOW, color: INK, borderColor: INK }}>
              <FiRotateCcw /> Try again
            </button>
          </div>
        )}

        <AnimatePresence initial={false} custom={dir}>
          {page && (
            <motion.div
              key={page.id}
              className="absolute inset-0"
              custom={dir}
              variants={{
                enter: (d: number) => ({ clipPath: d > 0 ? 'polygon(110% 0, 110% 0, 100% 100%, 100% 100%)' : 'polygon(0 0, 0 0, -10% 100%, -10% 100%)' }),
                center: { clipPath: 'polygon(-10% 0, 110% 0, 100% 100%, 0% 100%)' },
                exit: { opacity: 0.6 },
              }}
              initial="enter" animate="center" exit="exit"
              transition={{ duration: 0.55, ease: EASE }}
            >
              {page.render({ next, replay: () => { setDir(-1); setIndex(1); }, years, locked, onYear })}
            </motion.div>
          )}
        </AnimatePresence>

        {pages.length > 0 && (
          <div className="absolute top-0 inset-x-0 z-10 px-[min(3cqmin,1.65cqmax)] pt-[min(3cqmin,1.65cqmax)] flex flex-col gap-[min(2.5cqmin,1.38cqmax)]" data-skip-capture>
            <div data-progress className="flex gap-[min(1cqmin,0.55cqmax)]">
              {pages.map((p, i) => (
                <div key={p.id} className="h-[min(0.9cqmin,0.5cqmax)] min-h-[3px] flex-1 overflow-hidden" style={{ background: 'rgba(128,128,128,0.35)' }}>
                  {i < index && <div className="h-full w-full" style={{ background: page.theme.fg }} />}
                  {i === index && (
                    <div
                      key={`${p.id}-${index}`}
                      className="h-full"
                      style={{
                        background: page.theme.fg,
                        width: page.hold ? '100%' : undefined,
                        animation: page.hold ? undefined : `wrapped-progress ${page.ms ?? PAGE_MS}ms linear forwards`,
                        animationPlayState: paused ? 'paused' : 'running',
                      }}
                      onAnimationEnd={next}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-[min(2cqmin,1.1cqmax)]">
              {[
                [stopped ? <FiPlay key="p" className="w-[46%] h-[46%]" /> : <FiPause key="p" className="w-[46%] h-[46%]" />, stopped ? 'Resume' : 'Pause', () => setStopped((v) => !v)],
                [muted ? <FiVolumeX key="m" className="w-[46%] h-[46%]" /> : <FiVolume2 key="m" className="w-[46%] h-[46%]" />, muted ? 'Unmute' : 'Mute', () => setMuted((m) => !m)],
                [<FiX key="x" className="w-[46%] h-[46%]" />, 'Close Wrapped', onClose],
              ].map(([icon, label, fn]) => (
                <button key={label as string} type="button" aria-label={label as string}
                  onClick={(e) => { e.stopPropagation(); (fn as () => void)(); }}
                  onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
                  className="wr-ctl grid place-items-center border-[2.5px] transition-[transform,box-shadow] duration-100 hover:-translate-x-px hover:-translate-y-px active:translate-x-[2px] active:translate-y-[2px] focus-visible:outline-[3px] focus-visible:outline-offset-2"
                  style={{ width: 'clamp(38px, 6cqmin, 48px)', height: 'clamp(38px, 6cqmin, 48px)', background: PAPER, color: INK, borderColor: INK, outlineColor: MAGENTA }}>
                  {icon as ReactNode}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <style>{`@keyframes wrapped-progress { from { width: 0% } to { width: 100% } }
/* The site's custom cursor hides the native one everywhere; Wrapped draws over
   that custom cursor, so bring the native cursor back here. Kept with the
   component rather than in globals.css, where a stale production stylesheet
   once dropped it. ID + !important outranks html.magic-cursor-active *. */
#wrapped-root, #wrapped-root * { cursor: auto !important; }
#wrapped-root button, #wrapped-root button * { cursor: pointer !important; }
/* The controls get their own row: content starts below the progress bar
   (3cqmin + bar), the gap (2.5cqmin), the button and some air. */
#wrapped-root { --wr-top: calc(6.5cqmin + clamp(38px, 6cqmin, 48px) + 28px); }
#wrapped-root .wr-inner { padding: max(15cqmin, var(--wr-top)) 7cqmin 9cqmin; }
#wrapped-root .wr-ctl { box-shadow: 3px 3px 0 ${INK}; }
#wrapped-root .wr-ctl:hover { box-shadow: 4px 4px 0 ${MAGENTA}; }
#wrapped-root .wr-ctl:active { box-shadow: 1px 1px 0 ${INK}; }
#wrapped-root .wr-poster-actions { max-width: 86cqw; }
#wrapped-root .wr-quad { grid-template-columns: 1fr; grid-template-rows: repeat(4, 1fr); }
#wrapped-root .wr-pair { grid-template-columns: 1fr; }
@container wr (orientation: landscape) {
  #wrapped-root .wr-inner { padding: var(--wr-top) 8cqw 6cqmin; }
  #wrapped-root .wr-body { width: 100%; max-width: 110cqmin; margin-inline: auto; }
  /* Visual fills the first column; the rest wraps into a second, both centred. */
  #wrapped-root .wr-body:has(> .wr-visual) {
    flex-wrap: wrap; align-content: center; column-gap: 7cqw; max-width: none; min-height: 0;
  }
  #wrapped-root .wr-body:has(> .wr-visual) > * { max-width: 44cqw; }
  #wrapped-root .wr-body:has(> .wr-visual) > .wr-visual {
    order: -1; flex-basis: 100%; max-width: 46cqw;
    display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;
  }
  #wrapped-root .wr-body:has(> .wr-visual) > .wr-visual > * { max-width: 100%; }
  #wrapped-root .wr-map { width: 44cqw; }
  #wrapped-root .wr-months { grid-template-columns: repeat(6, 1fr) !important; max-width: 150cqmin; margin-inline: auto; width: 100%; }
  #wrapped-root .wr-poster { flex-direction: row; }
  #wrapped-root .wr-split { grid-template-rows: none; grid-template-columns: 1fr 1fr; }
  #wrapped-root .wr-quad { grid-template-rows: 1fr 1fr; grid-template-columns: 1fr 1fr; }
  #wrapped-root .wr-pair { grid-template-columns: 1fr 1fr; }
  #wrapped-root .wr-poster-actions { flex-direction: column; width: auto; min-width: 26cqmin; }
}
@media (prefers-reduced-motion: reduce) { [data-poster] * { transition: none !important; } }`}</style>
    </motion.div>,
    document.body
  );
}
