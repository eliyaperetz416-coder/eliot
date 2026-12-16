// Rank fairness check (improvements doc item 6, 16.12). CHECK ONLY: it changes nothing.
// One imaginary lifter (a man, 80 kg, who bench presses 100 kg for one rep and is "typical intermediate" everywhere else) is run through
// the app's own rank code on every exercise family. Each family has a typical 1RM as a share of the bench 1RM. THESE SHARES ARE OUR
// APPROXIMATION from general strength-standards knowledge (not copied from one source): the report says where the rank curve and
// the typical share disagree, so Elia can look at those, not that the curve is wrong. Run: node scripts/rank-fairness-check.mjs
import { readFileSync } from 'node:fs';
import { ratingForSet, tierFor, TIERS } from '../src/core/ranks.mjs';

const ex = JSON.parse(readFileSync(new URL('../src/data/exercises.json', import.meta.url), 'utf8')).exercises;
const BENCH = 100, BW = 80;
// share of the bench 1RM (for per-hand dumbbells: per hand; for body-weight moves: the total load including body weight)
const SHARE = {
  'bench-flat': 1, 'bench-incline': .8, 'db-bench': .38, 'db-incline': .33, 'chest-machine': 1.0, 'chest-cable-press': .55, 'fly-db': .17, 'fly-cable': .2, 'pec-deck': .75,
  dip: .96, pullup: .9, chinup: .95, 'pullover-db': .25, deadlift: 1.45, 'rack-pull': 1.6, clean: .75, hyperextension: .5, pulldown: .85, 'straight-arm': .38,
  'row-barbell': .85, 'row-machine': .9, 'row-db': .4, 'row-cable': .85, 'shrug-bb': 1.3, 'shrug-db': .6, ohp: .62, 'push-press': .78, 'db-press-shoulder': .27,
  'machine-shoulder': .8, 'cable-press-shoulder': .38, 'lateral-raise': .1, 'front-raise': .13, 'rear-delt-db': .09, 'rear-delt-machine': .45, 'rear-delt-cable': .22,
  'face-pull': .5, 'upright-row': .55, 'curl-bb': .52, 'curl-db': .22, hammer: .25, 'curl-cable': .45, 'curl-machine': .5, pushdown: .6, overhead: .4, skull: .45,
  'tri-kickback': .1, 'close-grip': .85, 'tri-machine': .65, squat: 1.2, 'front-squat': .95, 'lunge-db': .25, 'hack-machine': 1.5, 'leg-press': 2.1, 'leg-extension': .75,
  'lunge-bb': .7, 'stepup-db': .28, 'hip-thrust': 1.4, 'cable-glute': .3, 'pull-through': .6, 'good-morning': .65, rdl: 1.1, 'leg-curl': .6, 'reverse-hyper': .7,
  'calf-standing': 1.5, 'calf-seated': .9, 'calf-press': 2.0, 'cable-crunch': .6, 'ab-machine': .65, 'cable-rotation': .3, pallof: .25, 'side-bend-bb': .45, 'side-bend-db': .25,
  'wrist-barbell': .3, 'wrist-db': .12, 'wrist-cable': .3, 'hip-machine': .7,
};
const fams = new Map();
for (const e of ex) if (e.ranked && e.family && SHARE[e.family] != null && !fams.has(e.family)) fams.set(e.family, e);
const rows = [];
for (const [family, e] of fams) {
  const oneRM = BENCH * SHARE[family];
  // body-weight moves: the share is the TOTAL load, so the added kilograms are total minus body weight share
  const added = e.bwFactor ? oneRM - e.bwFactor * BW : oneRM;
  const rating = ratingForSet(e, { weight: added, reps: 1 }, BW, 'm');
  rows.push({ family, id: e.id, name: e.nameEn, group: e.muscleGroup, R: e.R, share: SHARE[family], rating });
}
const sorted = rows.map((r) => r.rating).sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)];
const mean = Math.round(rows.reduce((n, r) => n + r.rating, 0) / rows.length);
const tierName = (rt) => { const t = tierFor(rt); return `${t.tier}${t.division ? ' ' + t.division : ''}`; };
// one "rank" (division) is 20 rating points: a tier is 100 points and has 5 divisions
const DIV = 20;
const out = [];
out.push(`# Rank fairness check, one imaginary lifter`);
out.push(`\nLifter: man, ${BW} kg, bench press 1RM ${BENCH} kg, typical intermediate everywhere else (shares in scripts/rank-fairness-check.mjs).`);
out.push(`Families checked: ${rows.length} of ${new Set(ex.filter((e) => e.ranked).map((e) => e.family)).size} ranked families (the rest are cardio, holds and body-weight reps).`);
out.push(`His average rating: mean ${mean} (${tierName(mean)}), median ${median} (${tierName(median)}). One division = ${DIV} rating points.\n`);
const hi = rows.filter((r) => r.rating - median >= 2 * DIV).sort((a, b) => b.rating - a.rating);
const lo = rows.filter((r) => median - r.rating >= 2 * DIV).sort((a, b) => a.rating - b.rating);
const line = (r) => `| ${r.name} | ${r.group} | ${r.rating} | ${tierName(r.rating)} | ${r.rating - median >= 0 ? '+' : ''}${Math.round((r.rating - median) / DIV * 10) / 10} |`;
out.push(`## 2 divisions or more ABOVE his average (${hi.length})\n\n| Exercise | Group | Rating | Rank | Divisions vs median |\n|---|---|---|---|---|`);
out.push(...hi.map(line));
out.push(`\n## 2 divisions or more BELOW his average (${lo.length})\n\n| Exercise | Group | Rating | Rank | Divisions vs median |\n|---|---|---|---|---|`);
out.push(...lo.map(line));
out.push(`\n## All families\n\n| Exercise | Group | Rating | Rank | Divisions vs median |\n|---|---|---|---|---|`);
out.push(...[...rows].sort((a, b) => b.rating - a.rating).map(line));
console.log(out.join('\n'));
