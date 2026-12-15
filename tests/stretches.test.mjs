import test from 'node:test';
import assert from 'node:assert/strict';
import { STRETCHES, groupsWorked, stretchPlan, planSeconds } from '../src/core/stretches.mjs';
import { MAIN_GROUPS } from '../src/core/bonus.mjs';

const byId = { bench: { muscleGroup: 'chest' }, row: { muscleGroup: 'back' }, curl: { muscleGroup: 'biceps' }, jog: { muscleGroup: 'other' }, squat: { muscleGroup: 'quads' } };
const set = (o = {}) => ({ done: true, type: 'normal', ...o });
const w = (entries) => ({ entries });

test('every main group has two stretches with both languages and a sensible time', () => {
  for (const g of MAIN_GROUPS) {
    assert.equal(STRETCHES[g].length, 2, g);
    for (const s of STRETCHES[g]) { assert.ok(s.nameEn && s.nameHe && s.stepEn && s.stepHe, s.id); assert.ok(s.sec >= 30 && s.sec <= 60, s.id); }
  }
  const ids = Object.values(STRETCHES).flat().map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});

test('the groups worked, most sets first; warm-ups, undone sets and "other" do not count', () => {
  const g = groupsWorked(w([
    { exerciseId: 'bench', sets: [set(), set(), set({ type: 'warmup' })] },
    { exerciseId: 'row', sets: [set(), set(), set(), set({ done: false })] },
    { exerciseId: 'jog', sets: [set()] }, { exerciseId: 'ghost', sets: [set()] },
    { exerciseId: 'curl', sets: [set({ type: 'warmup' })] },
  ]), byId);
  assert.deepEqual(g, ['back', 'chest']);
});

test('the plan: at most 3 groups x 2 stretches; nothing for a workout with no working sets', () => {
  const p = stretchPlan(w([{ exerciseId: 'bench', sets: [set()] }, { exerciseId: 'row', sets: [set()] }, { exerciseId: 'curl', sets: [set()] }, { exerciseId: 'squat', sets: [set()] }]), byId);
  assert.equal(p.length, 6); assert.equal(new Set(p.map((s) => s.group)).size, 3);
  assert.ok(planSeconds(p) <= 6 * 60);
  assert.deepEqual(stretchPlan(w([{ exerciseId: 'bench', sets: [set({ done: false })] }]), byId), []);
  assert.deepEqual(stretchPlan(null, byId), []);
});
