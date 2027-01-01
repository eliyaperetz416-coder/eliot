import { getLanguage } from '../core/i18n.mjs';
import { formatClock } from '../core/timer.mjs';

const loc = () => (getLanguage() === 'he' ? 'he-IL' : 'en-GB');
// Security nightly 2026-12-19 (OUR DESIGN): Intl.DateTimeFormat throws on NaN or |ms| > 8.64e15, which blanked whole screens. A bad time shows a dash.
export const fmtTime = (opts, ms) => (typeof ms === 'number' && Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? new Intl.DateTimeFormat(loc(), opts).format(ms) : '—');
export const formatDate = (ms, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => fmtTime(opts, ms);
export const formatDateTime = (ms) => fmtTime({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, ms);
export const formatNum = (n, max = 1) => new Intl.NumberFormat(loc(), { maximumFractionDigits: max }).format(n);
export function formatDuration(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}` : formatClock(sec);
}
/** One decimal, except quarter kilos: a 1.25 plate must not read as "1.3", nor a side of 36.25 as "36.3". */
export const formatKg = (kg) => {
  const q = Math.round(kg * 100) / 100;
  return Number.isInteger(q * 4) ? formatNum(q, 2) : formatNum(Math.round(kg * 10) / 10);
};
