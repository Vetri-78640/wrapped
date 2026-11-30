// Where a player gets its year from. On vetri.tech this was the site's own
// API; here the app hands in a year already computed in the browser or read
// back from storage.

import type { WrappedReport, YtVideo } from '../engine/wrapped';

export interface YearData {
  report: WrappedReport;
  /** Years the person can switch to, and those still locked. */
  years: number[];
  locked: number[];
  /** Apple music video previews and YouTube videos, by metaKey(title, artist). */
  videos?: Record<string, string>;
  yt?: Record<string, YtVideo>;
}

export interface Teaser { plays: number; artists: number; days: number; covers: string[] }

export interface Source {
  load(year: number, cut: 'comic' | 'cinematic'): Promise<YearData>;
  teaser?(year: number): Promise<Teaser | null>;
}
