import test from 'node:test';
import assert from 'node:assert/strict';
import { B, BLOCKS, CS, H, SEA, vox, isWater, isSolid, TILES } from '../js/world/blocks.js';
import { genChunk, column, heightAt, legacyHeight, lakeK, LAKE, PIER, HOME, GROUND, LEGACY_OFF, nearestCamp } from '../js/world/worldgen.js';
import { meshChunk } from '../js/world/mesher.js';
import { createStorage } from '../js/world/storage.js';

const cache = new Map();
const chunk = (cx, cz) => { const k = cx + ',' + cz; if (!cache.has(k)) cache.set(k, genChunk(cx, cz)); return cache.get(k); };
const get = (x, y, z) => { const cx = Math.floor(x / CS), cz = Math.floor(z / CS); return chunk(cx, cz)[vox(x - cx * CS, y, z - cz * CS)]; };
const memory = init => { const m = new Map(Object.entries(init || {})); return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('pedaços são determinísticos, inclusive muito longe da origem', () => {
  for (const [x, z] of [[0, 0], [-7, 12], [62500, -62500], [-1e6, 1e6]]) {
    const a = genChunk(x, z);
    genChunk(x + 3, z - 1);   // gerar outro no meio não pode vazar estado
    assert.deepEqual(a, genChunk(x, z));
    assert.ok(a.some(isSolid), `sem chão em ${x},${z}`);
  }
});
test('ids antigos dos blocos não mudaram (saves dependem deles)', () => {
  assert.deepEqual([B.grama, B.agua, B.fossil, B.capim, B.placa_vet], [1, 10, 13, 18, 23]);
  for (const b of BLOCKS) for (const t of [...Object.values(b.tiles || {}), ...(b.plant ? [b.plant] : [])]) assert.ok(TILES.includes(t), `${b.key}: textura ${t}`);
});
test('o relevo não tem emendas entre pedaços vizinhos', () => {
  for (let z = 0; z < 64; z++) for (const x of [-16, 0, 160]) assert.ok(Math.abs(heightAt(x - 1, z) - heightAt(x, z)) <= 4);
});
test('o lago é fundo, tem margem rasa e está cheio até o nível', () => {
  assert.ok(heightAt(LAKE.x, LAKE.z) <= SEA - 9);
  let water = 0;
  for (let x = LAKE.x - 45; x < LAKE.x + 45; x++) for (let z = LAKE.z - 45; z < LAKE.z + 45; z++) if (lakeK(x, z) > .05 && heightAt(x, z) < SEA) {
    water++;
    for (let y = heightAt(x, z) + 1; y <= SEA; y++) { const b = get(x, y, z); assert.ok(isWater(b) || b === B.tronco, `bolha de ar em ${x},${y},${z}: ${BLOCKS[b].key}`); }
  }
  assert.ok(water > 2000, `só ${water} colunas de água`);
  for (let x = PIER.x0; x <= PIER.x1; x++) assert.equal(get(x, SEA + 1, 73), B.tabuas);
});
test('casa e ponto de partida livres', () => {
  for (let y = GROUND; y < GROUND + 3; y++) assert.equal(isSolid(get(HOME.x, y, HOME.z + 2)), false);
  assert.ok(isSolid(get(HOME.x, GROUND - 1, HOME.z + 2)));
});
test('sempre há um acampamento alcançável por perto', () => { for (const p of [[64, 64], [9000, -4000], [-20000, 300]]) assert.ok(nearestCamp(...p)); });
test('malha: índices válidos e a luz não vaza por paredes', () => {
  const m = meshChunk(chunk, 3, 3);
  for (const k of ['solid', 'leaves', 'grass', 'water']) { const n = m[k].pos.length / 3; assert.ok(m[k].idx.every(i => i < n)); assert.ok(m[k].pos.every(Number.isFinite)); }
  const sky = (x, y, z) => m.light[vox(x - 48, y, z - 48)] >> 4;
  assert.equal(sky(60, 60, 62), 15);
  assert.equal(sky(50, 5, 50) > 0 && !get(50, 6, 50), false);
  assert.ok(sky(60, GROUND, 58) < 15 && sky(60, GROUND, 58) > 5, 'dentro da casa é penumbra');
});
test('malha não depende da ordem em que os pedaços foram gerados', () => { const a = meshChunk(chunk, 0, 4); meshChunk(chunk, 9, 9); assert.deepEqual(a.solid.idx.length, meshChunk(genChunk, 0, 4).solid.idx.length); });

test('edições: gravam só o pedaço alterado e voltam iguais', () => {
  const mem = memory(), a = createStorage(mem);
  a.load(); a.record(-1, 40, 5, B.tabuas); a.record(100000, 33, -7, 0); assert.ok(a.save());
  const b = createStorage(mem); b.load();
  assert.equal(b.edits.get('-1,0').get(vox(15, 40, 5)), B.tabuas);
  assert.equal(b.edits.get('6250,-1').get(vox(0, 33, 9)), 0);
});
test('cota cheia: avisa e tenta de novo depois', () => {
  const mem = memory(), s = createStorage(mem); s.load(); s.record(1, 40, 1, 2);
  const set = mem.setItem; mem.setItem = () => { throw new Error('QuotaExceeded'); }; assert.equal(s.save(), false);
  mem.setItem = set; assert.ok(s.save()); assert.ok(mem.getItem('cachocraft3d-v2:0,0'));
});
test('migra o mundo fixo antigo sem abrir bolhas no lago', () => {
  const old = (x, y, z) => (x * 48 + y) * 128 + z;
  let same; for (let x = 40; x < 90 && !same; x++) if (heightAt(x, 64) === legacyHeight(x, 64) + LEGACY_OFF) same = x;
  const mem = memory({ 'cachocraft3d-world-v1': JSON.stringify({ [old(70, 13, 60)]: B.tabuas, [old(same, 11, 64)]: 0, [old(10, 8, 74)]: 0 }) });
  const s = createStorage(mem);
  assert.equal(s.load(), 2);
  assert.equal(s.edits.get('4,3').get(vox(6, 33, 12)), B.tabuas);
  assert.equal(s.edits.has('0,4'), false, 'escavação antiga dentro do lago deve ser ignorada');
  assert.ok(mem.getItem('cachocraft3d-world-v1'), 'o save original é preservado');
  assert.equal(createStorage(mem).load(), 0, 'migra uma única vez');
});
