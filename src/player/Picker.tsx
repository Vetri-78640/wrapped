
// Chooses how a year's Wrapped plays: the comic issue or the cinematic cut.

import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { FiX } from 'react-icons/fi';

const anton = { className: 'font-anton' };
const serif = { className: 'font-cormorant' };

export type Cut = 'comic' | 'cinematic';

export function Picker({ year, onPick, onClose }: { year: number; onPick: (c: Cut) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <motion.div id="wr-picker" className="fixed inset-0 flex flex-col md:flex-row" style={{ zIndex: 2147483000, background: '#000' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label={`Choose how to watch your ${year} Wrapped`}>
      <button type="button" onClick={() => onPick('comic')}
        className="group relative flex-1 overflow-hidden flex flex-col items-center justify-center gap-3 p-8 text-center focus-visible:outline-4 focus-visible:-outline-offset-8"
        style={{ background: '#6b2bd9', color: '#f4ede1', outlineColor: '#ffe14d' }}>
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(#120a1c 1.4px, transparent 1.6px)', backgroundSize: '14px 14px' }} />
        <div className={`${anton.className} relative text-[clamp(56px,11vw,150px)] leading-none transition-transform duration-300 group-hover:-rotate-2 group-hover:scale-105`}
          style={{ textShadow: '5px 5px 0 #ff3d8b, -3px -3px 0 #2fd3ff' }}>COMIC</div>
        <div className="relative font-sans font-bold text-base md:text-lg max-w-sm" style={{ background: '#ffe14d', color: '#120a1c', padding: '6px 12px', rotate: '-1.5deg' }}>
          Bold, fast and fun. Tap through your {year} as a comic issue.
        </div>
      </button>
      <button type="button" onClick={() => onPick('cinematic')}
        className="group relative flex-1 overflow-hidden flex flex-col items-center justify-center gap-4 p-8 text-center focus-visible:outline-2 focus-visible:-outline-offset-8"
        style={{ background: '#000', color: '#f2ead8', outlineColor: '#e9a23b' }}>
        <div className="absolute inset-x-0 top-0 h-[12%] bg-black z-10" />
        <div className="absolute inset-x-0 bottom-0 h-[12%] bg-black z-10" />
        <div className="absolute inset-0 transition-opacity duration-700 opacity-60 group-hover:opacity-100"
          style={{ background: 'radial-gradient(ellipse at 50% 60%, #3a2a14 0%, #0d0b09 60%, #000 100%)' }} />
        <div className={`${serif.className} italic relative text-[clamp(52px,9vw,128px)] leading-none transition-[letter-spacing] duration-700 group-hover:tracking-wide`}>Cinematic</div>
        <div className="relative font-sans text-base md:text-lg max-w-sm" style={{ color: 'rgba(242,234,216,0.7)' }}>
          A short film of your {year}, with music videos, title cards and rolling credits.
        </div>
      </button>
      <button type="button" aria-label="Close" onClick={onClose}
        className="absolute top-4 right-4 z-20 grid place-items-center w-10 h-10 rounded-full border border-white/40 bg-black/40 text-white hover:border-white">
        <FiX />
      </button>
      <style>{`#wr-picker, #wr-picker * { cursor: auto !important; } #wr-picker button, #wr-picker button * { cursor: pointer !important; }`}</style>
    </motion.div>,
    document.body
  );
}
