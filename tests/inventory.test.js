import test from 'node:test';
import assert from 'node:assert/strict';
import { createInventory, STACK } from '../js/shared/inventory.js';
import { RECIPES, ITEMS } from '../js/shared/data.js';
import { B } from '../js/world/blocks.js';
import { DogBrain } from '../js/entities/dogbrain.js';

const inv = (n = 4) => createInventory(Array(n).fill(null));
test('empilha até o limite e recusa por inteiro quando não cabe', () => {
  const i = inv(2);
  assert.ok(i.add('terra', STACK + 6)); assert.deepEqual(i.slots.map(s => s.n), [64, 6]);
  assert.equal(i.add('pedra', 1), false); assert.equal(i.add('terra', 59), false); assert.equal(i.count('terra'), 70);
});
test('criação consome ingredientes; sem espaço, devolve tudo', () => {
  const i = inv(2), r = RECIPES.find(x => x.out === 'racao');
  i.add('palha', 2); i.add('osso', 2);
  assert.equal(i.craft(r), false); assert.deepEqual([i.count('palha'), i.count('osso')], [2, 2]);
  const j = inv(3); j.add('palha', 1); j.add('osso', 1); assert.ok(j.craft(r)); assert.deepEqual([j.count('racao'), j.count('osso')], [3, 0]);
});
test('mover junta pilhas iguais e troca diferentes', () => {
  const i = inv(3); i.slots[0] = { key: 'terra', n: 60 }; i.slots[1] = { key: 'terra', n: 10 }; i.slots[2] = { key: 'areia', n: 1 };
  i.move(1, 0); assert.deepEqual([i.slots[0].n, i.slots[1].n], [64, 6]); i.move(1, 2); assert.equal(i.slots[1].key, 'areia');
});
test('toda receita usa e produz itens que existem', () => { for (const r of RECIPES) for (const k of [r.out, ...Object.keys(r.need)]) assert.ok(k in B || k in ITEMS, k); });
test('conversa continua entendendo comandos', () => {
  const c = { dogName: 'Paçoca', playerName: '', learned: [], hunger: 80, thirst: 80, health: 100, happy: 60, coatName: 'x' };
  assert.equal(DogBrain.respond('senta!', c).action, 'sit'); assert.equal(DogBrain.respond('posso te dar chocolate?', c).learn, 'chocolate');
});
