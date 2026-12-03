// The workout length shown in the app (OUR DESIGN, 03.12): the estimate of src/core/estimate.mjs with your gym's busyness
// (Settings) and your personal factor (how long your own workouts really took). The factor is cached until a workout is added.
import { estimateMinutes, personalFactor } from '../core/estimate.mjs';
import { store } from './store.js';
import { data } from './data.js';
import { getSettings } from './storage.js';

let cache = { key: null, factor: 1 };
export function myFactor() {
  const busy = getSettings().gymBusy ?? 'normal';
  const last = store.workouts[store.workouts.length - 1];
  const key = `${store.workouts.length}:${last?.id ?? ''}:${busy}`;
  if (cache.key !== key) cache = { key, factor: personalFactor(store.workouts, { byId: data().byId, busy }) };
  return cache.factor;
}
/** Minutes (rounded to 5) or null for an empty workout. */
export const workoutMinutes = (entries) => estimateMinutes(entries, { byId: data().byId, busy: getSettings().gymBusy ?? 'normal', factor: myFactor() });
