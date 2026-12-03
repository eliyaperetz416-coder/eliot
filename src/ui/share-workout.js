// Share a workout (OUR DESIGN, Elia 03.12: "a way to copy all the exercises, maybe a picture like the player card").
// One button: a picture in the player-card style (name, length, every exercise with sets x reps and weight, your rank colour)
// plus the same list as plain text. The phone's share sheet gets both; without one, the text is copied and the picture saved.
import { h } from './dom.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { tierFor, TIER_COLORS } from '../core/ranks.mjs';
import { workoutText } from '../core/estimate.mjs';
import { cardFileName } from '../core/card.mjs';
import { button, showToast } from './components.js';
import { store, shownOverall } from './store.js';
import { data } from './data.js';
import { workoutMinutes } from './estimate.js';

const W = 1080, MAX_ROWS = 14, ROW = 96;
const nameOf = (ex) => (ex ? (getLanguage() === 'he' ? ex.nameHe : ex.nameEn) : t('exercise.unknown'));

/** The text version (also what the picture shows, line by line). */
export function shareText(title, entries) {
  return workoutText(title, entries, { byId: data().byId, name: nameOf, kg: t('unit.kg'), minutes: workoutMinutes(entries), minutesWord: t('share.min'), setsWord: t('share.sets') });
}

function accentColour() {
  const o = shownOverall();
  const tier = o && !o.pending ? tierFor(o.rating)?.tier : null;
  return tier ? TIER_COLORS[tier] : '#ffc43d';
}

export async function renderWorkoutCard(title, entries) {
  try { await Promise.all([document.fonts.load('700 54px Cinzel'), document.fonts.load('700 48px Heebo'), document.fonts.load('400 32px Heebo')]); } catch { /* fonts optional */ }
  const rtl = getLanguage() === 'he';
  const lines = shareText(title, entries).split('\n').slice(1); // the rows, without the title line
  const rows = lines.slice(0, MAX_ROWS);
  const more = lines.length - rows.length;
  const H = 380 + rows.length * ROW + (more > 0 ? 70 : 0) + 150;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const accent = accentColour();
  g.fillStyle = '#0a0b12'; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 160, 30, W / 2, 160, 700);
  glow.addColorStop(0, `${accent}44`); glow.addColorStop(1, '#0a0b1200');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.strokeStyle = `${accent}88`; g.lineWidth = 6; g.beginPath(); g.roundRect(30, 30, W - 60, H - 60, 56); g.stroke();
  g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = 'center';
  g.fillStyle = accent; g.font = '700 50px Cinzel, serif'; g.fillText('DEMIGOD', W / 2, 125);
  g.fillStyle = '#f4f5fa'; g.font = '700 70px Heebo, system-ui, sans-serif'; g.fillText(title, W / 2, 225, W - 160);
  const mins = workoutMinutes(entries);
  g.fillStyle = '#b0b5cc'; g.font = '400 34px Heebo, system-ui, sans-serif';
  g.fillText([t('share.count', { n: lines.length }), mins ? t('today.minutes', { n: mins }) : null].filter(Boolean).join(' · '), W / 2, 285);
  // rows: number badge, exercise name, scheme
  g.textAlign = rtl ? 'right' : 'left';
  const badgeX = rtl ? W - 120 : 120, textX = rtl ? W - 175 : 175;
  rows.forEach((line, i) => {
    const y = 360 + i * ROW;
    g.fillStyle = i % 2 ? '#11131f' : '#151827'; g.beginPath(); g.roundRect(70, y - 8, W - 140, ROW - 12, 22); g.fill();
    g.fillStyle = accent; g.beginPath(); g.arc(badgeX, y + 38, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0a0b12'; g.font = '700 28px Heebo, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(String(i + 1), badgeX, y + 48);
    g.textAlign = rtl ? 'right' : 'left';
    const body = line.replace(/^\d+\.\s*/, '');
    const [name, scheme] = body.split(' — ');
    g.fillStyle = '#f4f5fa'; g.font = '600 34px Heebo, system-ui, sans-serif'; g.fillText(name, textX, y + 34, W - 300);
    g.fillStyle = '#8a90ab'; g.font = '400 28px Heebo, system-ui, sans-serif'; g.direction = 'ltr'; g.fillText(scheme ?? '', textX, y + 70, W - 300); g.direction = rtl ? 'rtl' : 'ltr'; // "4 × 6-12" reads left to right, as in the app
  });
  g.textAlign = 'center';
  if (more > 0) { g.fillStyle = '#8a90ab'; g.font = '400 30px Heebo, system-ui, sans-serif'; g.fillText(t('share.more', { n: more }), W / 2, 380 + rows.length * ROW + 20); }
  const who = store.profile?.name ? `${store.profile.name}` : '';
  g.fillStyle = accent; g.font = '600 32px Heebo, system-ui, sans-serif'; g.fillText(who, W / 2, H - 80, W - 200);
  return c;
}

/** Returns 'shared' | 'saved' (text copied + picture downloaded) | 'copied' (text only) | 'failed'. */
export async function shareWorkout(title, entries) {
  const text = shareText(title, entries);
  let blob = null;
  try { const c = await renderWorkoutCard(title, entries); blob = await new Promise((res) => c.toBlob(res, 'image/png')); } catch { blob = null; }
  const file = blob ? new File([blob], cardFileName(title || 'workout'), { type: 'image/png' }) : null;
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text, title: 'Demigod' }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'shared'; }
  }
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch { /* no clipboard */ }
  if (file) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: file.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return copied ? 'saved' : 'downloaded';
  }
  return copied ? 'copied' : 'failed';
}

/** The "Share" button used on a saved workout and on a plan day. */
export function shareButton(getTitle, getEntries, { block = true, variant = 'secondary' } = {}) {
  return button({ label: t('share.button'), icon: 'share', variant, block, onClick: async () => {
    const entries = getEntries();
    if (!entries?.length) { showToast({ message: t('share.empty') }); return; }
    const r = await shareWorkout(getTitle(), entries);
    if (r !== 'shared') showToast({ message: t(`share.${r}`) });
  } });
}
