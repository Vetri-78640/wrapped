// Counts what the Wrapped reader keeps from a Google Takeout watch history and
// why it drops the rest. Nothing is uploaded; run it on your own machine:
//   npx tsx scripts/check-youtube.mts ~/Downloads/watch-history.html
import fs from 'fs';
import { youtubeHistory } from '../src/app/parse';

const file = process.argv[2];
if (!file) { console.log('Usage: npx tsx scripts/check-youtube.mts <watch-history.html|json>'); process.exit(1); }
const text = fs.readFileSync(file, 'utf8');
const json = /\.json$/i.test(file);
const stats: Record<string, number> = {};
const t0 = Date.now();
const plays = youtubeHistory(text, json, new Map(), stats);
const secs = ((Date.now() - t0) / 1000).toFixed(1);

const cells = json ? (JSON.parse(text) as unknown[]).length : text.split('<div class="outer-cell').length - 1;
const music = json ? 0 : (text.match(/mdl-typography--title">YouTube Music</g) ?? []).length;
console.log(`\nFile: ${file}`);
console.log(`Entries in the file: ${cells.toLocaleString()}${json ? '' : ` (${music.toLocaleString()} from the YouTube Music app, ${(cells - music).toLocaleString()} from YouTube)`}`);
console.log(`Kept as plays: ${plays.length.toLocaleString()} (${(stats['kept (music app)'] ?? 0).toLocaleString()} from the music app, ${(stats['kept (youtube)'] ?? 0).toLocaleString()} from regular YouTube)`);
console.log(`Time to read the file: ${secs} s (this machine)\n`);
console.log('Dropped, and why:');
for (const [k, n] of Object.entries(stats).filter(([k]) => k.startsWith('dropped')).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(7)}  ${k.replace('dropped: ', '')}`);
const ch = Object.entries(stats).filter(([k]) => k.startsWith('ch:')).sort((a, b) => b[1] - a[1]).slice(0, 15);
if (ch.length) { console.log('\nRegular YouTube channels left out most (not recognised as artists):'); for (const [k, n] of ch) console.log(`  ${String(n).padStart(7)}  ${k.slice(3)}`); }
const years = new Map<string, number>(); for (const p of plays) years.set(p.played_at.slice(0, 4), (years.get(p.played_at.slice(0, 4)) ?? 0) + 1);
console.log('\nKept per year:', [...years].sort().map(([y, n]) => `${y}: ${n.toLocaleString()}`).join(', '));
console.log('\nA play is only counted if you watched 30 seconds or more, so a YouTube history always has fewer plays than entries.\n');
