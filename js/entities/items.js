// Itens soltos no mundo: física simples, flutuação e reposição de comida e ossinhos em volta do jogador.
import * as THREE from '../vendor/three.module.min.js';
import { scene } from '../scene.js';
import * as World from '../world/world.js';
import { B, isSolid, isWater } from '../world/world.js';
import { itemModel } from '../models/items.js';
import { splash } from '../render/effects.js';
import { Sfx } from '../shared/audio.js';
import { SPAWN_WEIGHTS, POWERS, ITEMS, isEdible } from '../shared/data.js';
import { itemKey, pos } from '../net/protocol.js';
import { HOME, GROUND } from '../world/worldgen.js';
import { rand, pick, lerp } from '../shared/math.js';
import { net } from '../net/bus.js';

export const items = [];
// facho de luz que mostra de longe onde há um kit
const beamGeo = new THREE.CylinderGeometry(.07, .12, 9, 12, 1, true);
const beacon = color => { const b = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .17, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); b.position.y = 4.5; return b; };
const FLOATS = new Set(['graveto', 'maca', 'cenoura', 'folhas', 'tabuas', 'tronco', 'palha', 'petisco', 'racao']);

let nextId = 1;
// Na sala, só o dono cria itens: o convidado pede, e o item volta para ele na próxima lista. Por isso aqui pode voltar null.
export function spawnItem(key, x, y, z, extra) {
  if (net.guest) { net.send({ t: 'drop', key, x, y, z, n: extra?.n, vx: extra?.vx, vy: extra?.vy, vz: extra?.vz, pd: extra?.pickDelay, thrown: !!extra?.byPlayer }); return null; }
  return addEntity(key, x, y, z, extra);
}
function addEntity(key, x, y, z, extra) {
  const it = { id: nextId++, key, n: 1, x, y, z, vx: 0, vy: 0, vz: 0, rest: false, floating: false, byPlayer: false, ignoreUntil: 0, pickDelay: 0, phase: Math.random() * 6, ...extra };
  it.mesh = itemModel(key);
  if (ITEMS[key]?.power) it.mesh.add(beacon(POWERS[ITEMS[key].power].color));
  scene.add(it.mesh);
  items.push(it);
  return it;
}
export function removeItemEntity(it) {
  scene.remove(it.mesh);
  const i = items.indexOf(it);
  if (i >= 0) items.splice(i, 1);
}
export function surfaceSpot(cx, cz, rMin, rMax) {
  for (let i = 0; i < 30; i++) {
    const a = rand(0, Math.PI * 2), r = rand(rMin, rMax), x = Math.floor(cx + Math.cos(a) * r), z = Math.floor(cz + Math.sin(a) * r);
    const y = World.topSolid(x, z), b = World.get(x, y, z);
    if (y < 1 || ![B.grama, B.areia, B.trilha, B.terra, B.neve].includes(b)) continue;
    const up = World.get(x, y + 1, z);
    if (isSolid(up) || isWater(up)) continue;
    return { x: x + .5, y: y + 1, z: z + .5 };
  }
  return null;
}
function weightedFood() {
  const e = Object.entries(SPAWN_WEIGHTS);
  let r = Math.random() * e.reduce((s, [, w]) => s + w, 0);
  for (const [id, w] of e) if ((r -= w) <= 0) return id;
  return e[0][0];
}
export function seedItems(firstKit) {
  if (firstKit) spawnItem('kit_voar', HOME.x + 4.5, GROUND, HOME.z + 9.5);
  spawnItem('chocolate', HOME.x + 5.5, GROUND, HOME.z + 6.5);
  spawnItem('cenoura', HOME.x - 4.5, GROUND, HOME.z + 5.5);
}
let foodT = 1, coinT = 1, kitT = 6;
const isKit = it => !!ITEMS[it.key]?.power;
// Convidado: recebe a lista completa do dono e acerta a local por id.
export function syncItems(list) {
  if (!Array.isArray(list) || list.length > 400) return;
  const seen = new Set();
  for (const [id, key, x, y, z, fl, n] of list) {
    if (!itemKey(key) || !pos({ x, y, z })) continue;
    seen.add(id);
    let it = items.find(i => i.id === id);
    if (!it) { it = addEntity(key, x, y, z, { id, n: n | 0 || 1 }); }
    Object.assign(it, { tx: x, ty: y, tz: z, rest: !!(fl & 1), floating: !!(fl & 2), pickDelay: fl & 4 ? 1 : 0 });
  }
  for (const it of [...items]) if (!seen.has(it.id)) removeItemEntity(it);
}
function show(it, dt, time) {
  it.mesh.position.set(it.x, it.y + .16 + (it.floating ? Math.sin(time * 1.8 + it.phase) * .03 : it.rest ? Math.sin(time * 2 + it.phase) * .025 : 0), it.z);
  if (it.key === 'coin' || isKit(it) || !it.rest) it.mesh.rotation.y += dt * (it.rest ? 1.6 : 9);
}
export function updateItems(dt, time, me) {
  if (net.guest) { const k = 1 - Math.exp(-dt * 10); for (const it of items) { it.x = lerp(it.x, it.tx, k); it.y = lerp(it.y, it.ty, k); it.z = lerp(it.z, it.tz, k); show(it, dt, time); } return; }
  // cada sorteio serve um jogador, e a contagem é só do que está perto dele
  const all = [me, ...net.players.filter(e => e.tgt)], player = pick(all), near = items.filter(i => Math.hypot(i.x - player.x, i.z - player.z) < 60);
  if ((foodT -= dt) <= 0) {
    const n = near.filter(i => isEdible(i.key)).length;
    foodT = n < 6 ? 1 : rand(8, 14) / all.length;
    if (n < 12) { const p = surfaceSpot(player.x, player.z, 8, 30); if (p) spawnItem(weightedFood(), p.x, p.y, p.z, { wild: true }); }
  }
  if ((coinT -= dt) <= 0) {
    const n = near.filter(i => i.key === 'coin').length;
    coinT = n < 4 ? 1 : rand(6, 11) / all.length;
    if (n < 8) { const p = surfaceSpot(player.x, player.z, 5, 28); if (p) spawnItem('coin', p.x, p.y, p.z, { wild: true }); }
  }
  if ((kitT -= dt) <= 0) {   // no máximo 2 por perto, longe o bastante para valer a caminhada
    kitT = rand(25, 45);
    const p = near.filter(isKit).length < 2 && surfaceSpot(player.x, player.z, 16, 42);
    if (p) spawnItem('kit_' + pick(Object.keys(POWERS)), p.x, p.y, p.z, { wild: true });
  }
  for (const it of [...items]) {
    it.pickDelay -= dt;
    const far = Math.min(...all.map(p => Math.hypot(it.x - p.x, it.z - p.z)));
    if (it.y < -5 || far > (it.wild ? 60 : 140)) { removeItemEntity(it); continue; }
    if (!World.loaded(it.x, it.z)) continue;
    step(it, dt);
    show(it, dt, time);
  }
}
function step(it, dt) {
  const cell = World.get(Math.floor(it.x), Math.floor(it.y + .05), Math.floor(it.z));
  if (isWater(cell)) {
    if (!it.wet) { it.wet = true; splash(it.x, World.waterSurface(it.x, it.y, it.z), it.z, .45); Sfx.splash(.4); }
    it.vx *= Math.exp(-dt * 2.2); it.vz *= Math.exp(-dt * 2.2);
    if (FLOATS.has(it.key)) {
      const s = World.waterSurface(it.x, it.y, it.z) - .16;
      it.y += (s - it.y) * Math.min(1, dt * 5); it.vy = 0; it.floating = true;
      it.rest = Math.abs(s - it.y) < .15;
      const nx = it.x + it.vx * dt, nz = it.z + it.vz * dt;
      if (!isSolid(World.get(Math.floor(nx), Math.floor(it.y), Math.floor(nz)))) { it.x = nx; it.z = nz; }
      return;
    }
  } else it.wet = it.floating = false;
  if (it.rest) { if (!isSolid(World.get(Math.floor(it.x), Math.floor(it.y - .05), Math.floor(it.z)))) it.rest = false; return; }
  it.vy = Math.max(it.vy - 22 * dt, isWater(cell) ? -1.4 : -40);
  let nx = it.x + it.vx * dt, ny = it.y + it.vy * dt, nz = it.z + it.vz * dt;
  if (isSolid(World.get(Math.floor(nx), Math.floor(it.y + .1), Math.floor(nz)))) { it.vx *= -.2; it.vz *= -.2; nx = it.x; nz = it.z; }
  if (isSolid(World.get(Math.floor(nx), Math.floor(ny), Math.floor(nz)))) {
    if (it.vy < 0) { ny = Math.floor(ny) + 1; it.rest = true; it.vx = it.vz = it.vy = 0; } else { it.vy = 0; ny = it.y; }
  }
  it.x = nx; it.y = ny; it.z = nz;
}
