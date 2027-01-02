import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WAR_PERIODS, WAR_SITE, warOn, setWarPeriods, frozenBetween } from '../src/core/war.mjs';
import { view, restore, recordWorkout, newStreak } from '../src/core/streak.mjs';
import { rankBonus } from '../src/core/bonus.mjs';
import { historyStreak } from '../src/core/gamestate.mjs';
import { autoClaimPast, dailyQuests } from '../src/core/quests.mjs';

const dict = (l) => JSON.parse(readFileSync(`src/data/i18n/${l}.json`, 'utf8'));
const OPEN = [{ from: '2027-01-02', to: null }];
const CLOSED = [{ from: '2027-01-02', to: '2027-01-20' }];
setWarPeriods([]); // the checks below pretend their own periods, whatever the file holds today
const during = (list, fn) => { setWarPeriods(list); try { return fn(); } finally { setWarPeriods([]); } };

test('the switch: an open period closes the app; the file holds only well formed periods', () => {
  assert.equal(during([], warOn), false);
  assert.equal(during(OPEN, warOn), true);
  assert.equal(during(CLOSED, warOn), false);
  during(undefined, () => assert.equal(warOn(), WAR_PERIODS.some((p) => p.to === null)));
  for (const p of WAR_PERIODS) { assert.match(p.from, /^\d{4}-\d{2}-\d{2}$/); assert.ok(p.to === null || p.to >= p.from); }
  assert.equal(new URL(WAR_SITE).hostname, 'www.oref.org.il');
});

test('wartime days are counted once, after the first day given and up to the second', () => {
  during(CLOSED, () => {
    assert.equal(frozenBetween('2026-12-30', '2027-01-02'), 1);
    assert.equal(frozenBetween('2027-01-02', '2027-01-10'), 8);
    assert.equal(frozenBetween('2027-01-20', '2027-01-25'), 0);
    assert.equal(frozenBetween('2026-12-01', '2027-02-01'), 19);
  });
  during([...CLOSED, ...CLOSED], () => assert.equal(frozenBetween('2027-01-01', '2027-01-20'), 19));
});

test('a streak that was alive when the war began is still alive when it ends, with the same days left', () => {
  let s = newStreak();
  for (const d of ['2026-12-27', '2026-12-30']) s = recordWorkout(s, d).streak;
  assert.equal(view(s, '2027-01-03').current, 0, 'without wartime it breaks after three days');
  during(OPEN, () => assert.equal(view(s, '2027-03-01').current, 2));
  during(CLOSED, () => {
    assert.equal(view(s, '2027-01-21').current, 2, 'first day after');
    assert.equal(view(s, '2027-01-22').current, 0, 'then the usual rule');
  });
});

test('a broken streak keeps the days it had left to be bought back', () => {
  let s = newStreak();
  s = recordWorkout(s, '2026-12-20').streak;
  s = { ...s, current: 5 };
  const before = view(s, '2027-01-01').broken;
  assert.equal(before, null, 'an old break has expired');
  s = { ...s, current: 0, lastWorkoutDate: '2026-12-27', broken: { lostLength: 5, brokenOn: '2026-12-31', expiresOn: '2027-01-06', milestonesPaid: [] } };
  during(CLOSED, () => {
    assert.equal(view(s, '2027-01-21').broken?.daysLeft, 5);
    assert.ok(restore(s, 'super', '2027-01-21'));
    assert.equal(view(s, '2027-01-26').broken, null);
  });
});

test('the history streak bridges wartime', () => {
  const w = (d) => ({ dateKey: d, startedMs: Date.parse(`${d}T12:00:00`), endedMs: Date.parse(`${d}T13:00:00`), entries: [{ sets: Array.from({ length: 6 }, () => ({ done: true, type: 'normal', reps: 5, weight: 50 })) }], stats: { sets: 1 } });
  const list = [w('2026-12-30'), w('2027-01-21')];
  const plain = historyStreak(list, '2027-01-21').current;
  during(CLOSED, () => assert.equal(historyStreak(list, '2027-01-21').current, plain + 1));
});

test('the fading rank bonus stands still, and nothing drops on the first day after', () => {
  const at = (d, h = 12) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00`);
  const workouts = ['2026-12-22', '2026-12-24', '2026-12-26', '2026-12-28', '2026-12-30', '2027-01-01'].map((d) => ({ dateKey: d, startedMs: at(d, 10), endedMs: at(d, 11), entries: [], stats: { volume: 1000 } }));
  const claims = { 'w:2026-12-21:x': at('2026-12-27') };
  const bonus = (now) => rankBonus({ workouts, claims, byId: {}, ratings: {}, now }).total;
  const start = bonus(at('2027-01-02', 0));
  assert.ok(bonus(at('2027-03-01')) < start, 'without wartime it fades');
  during(OPEN, () => assert.equal(bonus(at('2027-03-01')), start));
  during(CLOSED, () => assert.equal(bonus(at('2027-01-21', 0)), start));
});

test('a quest finished just before the war is still collected after it', () => {
  const pool = { daily: [{ id: 'a', metric: 'workouts', target: 1 }, { id: 'b', metric: 'workouts', target: 1 }, { id: 'c', metric: 'workouts', target: 1 }], weekly: [{ id: 'w', metric: 'workouts', target: 99 }], reward: { daily: 1, weekly: 1 } };
  const w = { dateKey: '2027-01-01', startedMs: Date.parse('2027-01-01T10:00:00'), endedMs: Date.parse('2027-01-01T11:00:00'), entries: [{ sets: Array.from({ length: 6 }, () => ({ done: true, type: 'normal', reps: 5, weight: 50 })) }], stats: { sets: 1 } };
  const collect = () => autoClaimPast({ quests: { claimed: {} } }, pool, '2027-01-22', Date.parse('2027-01-22T09:00:00'), [w], {});
  assert.equal(collect(), null, 'three weeks later it is gone');
  const keys = dailyQuests(pool, '2027-01-01').map((q) => q.claimKey);
  during(CLOSED, () => assert.deepEqual(collect()?.claimed.sort(), keys.sort()));
});

test('every wartime text exists in both languages', () => {
  const keys = Object.keys(dict('he')).filter((k) => k.startsWith('war.'));
  assert.equal(keys.length, 5);
  assert.deepEqual(Object.keys(dict('en')).filter((k) => k.startsWith('war.')), keys);
});
