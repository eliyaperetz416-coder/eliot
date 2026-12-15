import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateGame, newGame } from '../src/core/gamestate.mjs';

test('a hostile inventory from the cloud is cleaned to the right shapes', () => {
  const g = migrateGame({ inventory: { owned: 5, equipped: [], super: 'x', mega: -4, xpshake: 1e30, dboost: NaN, shakeActive: 'yes', boostActive: 1 } });
  assert.ok(Array.isArray(g.inventory.owned) && g.inventory.owned.length === 0);
  assert.equal(typeof g.inventory.equipped, 'object');
  assert.equal(g.inventory.super, 0); assert.equal(g.inventory.mega, 0);
  assert.equal(g.inventory.xpshake, 9999); assert.equal(g.inventory.dboost, 0);
  assert.equal(g.inventory.shakeActive, false); assert.equal(g.inventory.boostActive, false);
});
test('a good inventory is kept', () => {
  const inv = { ...newGame().inventory, super: 2, owned: ['a', 'b'], shakeActive: true };
  inv.equipped = { ...inv.equipped, theme: 'a' };
  const g = migrateGame({ inventory: inv });
  assert.deepEqual(g.inventory, inv);
});
test('owned drops non-text, long and repeated ids', () => {
  const g = migrateGame({ inventory: { owned: ['a', 'a', 7, null, 'x'.repeat(41), {}] } });
  assert.deepEqual(g.inventory.owned, ['a']);
});
