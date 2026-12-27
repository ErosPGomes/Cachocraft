import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/net/protocol.js';

test('código: 6 caracteres legíveis, aceito com espaço e minúsculas', () => {
  for (let i = 0; i < 200; i++) assert.equal(P.cleanCode(P.newCode())?.length, 6);
  assert.equal(P.cleanCode(' k7p-2qx '), 'K7P2QX');
  for (const bad of ['', 'ABC', 'ABCDEFG', 'O0I1LL', null, '<img>']) assert.equal(P.cleanCode(bad), null);
});
test('prova de senha muda com nonce, sala e senha', async () => {
  const a = await P.proof('1', 'AAAAAA', 'x');
  assert.equal(a, await P.proof('1', 'AAAAAA', 'x'));
  for (const o of [['2', 'AAAAAA', 'x'], ['1', 'BBBBBB', 'x'], ['1', 'AAAAAA', 'y']]) assert.notEqual(a, await P.proof(...o));
});
test('edições: rejeita tipos errados, fora do mundo, longe demais e listas gigantes', () => {
  const near = { x: 0, z: 0 };
  assert.deepEqual(P.edits([[1, 40, 1, 7], [1, 40, 1, 999], [1, -1, 1, 7], [1.5, 40, 1, 7], ['1', 40, 1, 7], [900, 40, 0, 7], null, [1, 2]], near), [[1, 40, 1, 7]]);
  assert.deepEqual(P.edits(Array(601).fill([1, 40, 1, 7]), near), []); assert.deepEqual(P.edits('x', near), []);
});
test('perfil e estado: só valores conhecidos passam', () => {
  const p = P.profile({ name: '  Ana\u202e\n<b>muito comprido demais', skin: { coat: '__proto__', body: 'humano', human: 'constructor', acc: 'coroa' } });
  assert.ok(p.name.length <= 14 && !/[\n\u202e]/.test(p.name)); assert.deepEqual(p.skin, { coat: 'caramelo', collar: 'azul', acc: 'coroa', human: 'tutora', body: 'humano' });
  assert.equal(P.playerState({ x: NaN, y: 1, z: 1 }), null); assert.equal(P.playerState({ x: 1, y: 30, z: 1, pose: 'x', key: 'toString', speed: 1e9 }).pose, 'stand');
  assert.equal(P.playerState({ x: 1, y: 30, z: 1, key: 'toString' }).key, null); assert.equal(P.itemKey('agua'), null); assert.equal(P.itemKey('kit_voar'), 'kit_voar');
});
