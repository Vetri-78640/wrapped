// The look of the home, sign-in and shared pages: a hero split between the two
// cuts (comic page and film), comic-cover year cards and the upload steps.

import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

const WORD = 'WRAPPED';

export function Hero({ line, children, corner }: { line: string; children?: ReactNode; corner?: string }) {
  const still = useReducedMotion();
  return (
    <section className="hero relative overflow-hidden min-h-dvh grid place-items-center px-4">
      <div className="hero-comic absolute inset-0" aria-hidden />
      <div className="hero-film absolute inset-0" aria-hidden>
        <div className="sprockets absolute right-3 top-0 bottom-0 w-5 sm:right-6" />
      </div>
      <div className="hero-fade absolute inset-x-0 bottom-0 h-40" aria-hidden />
      {corner && <p className="absolute right-4 top-4 z-10 max-w-[70%] truncate rounded-full bg-black/55 px-3 py-1.5 text-xs text-white/70">{corner}</p>}
      <div className="relative z-10 flex flex-col items-center text-center">
        <h1 aria-label="Wrapped" className="font-prowler leading-[0.85] text-[clamp(84px,25vw,260px)] sm:text-[clamp(84px,19vw,260px)] text-[#ffe14d] flex">
          {[...WORD].map((c, i) => (
            <motion.span key={i} aria-hidden className="inline-block masthead"
              initial={still ? false : { y: -160, rotate: i % 2 ? 14 : -12, opacity: 0 }}
              animate={{ y: 0, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 520, damping: 22, delay: 0.15 + i * 0.06 }}>{c}</motion.span>
          ))}
        </h1>
        <motion.p className="mt-5 font-bold text-[clamp(16px,2.4vw,22px)] bg-[#ffe14d] text-[#120a1c] px-4 py-2 -rotate-2 shadow-[5px_5px_0_#120a1c]"
          initial={still ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75, duration: 0.45, ease: [0.2, 0, 0, 1] }}>
          {line}
        </motion.p>
        {children && (
          <motion.div className="mt-9" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1, duration: 0.5 }}>
            {children}
          </motion.div>
        )}
      </div>
    </section>
  );
}

export function YearCover({ year, open, unlockDay, children }: { year: number; open: boolean; unlockDay: number; children: ReactNode }) {
  return (
    <article className="cover group relative overflow-hidden rounded-[6px] border-[3px] border-[#f4ede1] bg-[#6b2bd9] shadow-[8px_8px_0_#ff3d8b] transition-transform duration-200 hover:-translate-y-1 hover:-rotate-1">
      <div className="halftone absolute inset-0 opacity-30" aria-hidden />
      <div className="relative p-5 pb-4">
        <p className="text-xs font-bold text-[#ffe14d]">Your year in music</p>
        <p className="font-anton text-[clamp(64px,14vw,104px)] leading-none mt-1 text-[#f4ede1] [text-shadow:5px_5px_0_#ff3d8b,-3px_-3px_0_#2fd3ff]">{year}</p>
        {!open && (
          <span className="absolute right-4 top-5 rotate-6 border-2 border-[#ffe14d] px-2 py-1 font-anton text-sm text-[#ffe14d]">Opens Dec {unlockDay}</span>
        )}
      </div>
      <div className="relative flex flex-wrap items-center gap-2 border-t-[3px] border-[#f4ede1] bg-[#120a1c] p-3">{children}</div>
    </article>
  );
}

export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[auto_1fr] gap-x-4 sm:gap-x-6">
      <span className="w-10 sm:w-14 font-anton text-5xl sm:text-6xl leading-none text-transparent [-webkit-text-stroke:2px_#ffe14d]">{n}</span>
      <div className="min-w-0">
        <h3 className="font-anton text-2xl sm:text-3xl tracking-wide">{title}</h3>
        <div className="mt-3">{children}</div>
      </div>
    </li>
  );
}
