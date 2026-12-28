// Carrapatos gigantes: saem no escuro e evitam luz. Casinha e lanternas são zonas seguras.
import * as THREE from '../vendor/three.module.min.js';
import { scene } from '../scene.js';
import * as World from '../world/world.js';
import { HOME } from '../world/worldgen.js';
import { simple } from '../render/materials.js';
import { puff } from '../render/effects.js';
import { Sfx } from '../shared/audio.js';
import { day } from '../render/sky.js';
import { net } from '../net/bus.js';
import { rand, clamp, lerp, dist2, dist3 } from '../shared/math.js';
import { player } from './player.js';
import { dog, dogSay } from './dog.js';
import { surfaceSpot, spawnItem } from './items.js';
import { toast, floatText } from '../ui/hud.js';

export const ticks = [];
let factShown = false, warned = false;
const M = { body: simple('#5d2a1c', .25), back: simple('#2c1610', .3), leg: simple('#1f100b', .5), eye: simple('#0a0807', .1), hit: simple('#d8a08c', .4) };
const ball = new THREE.SphereGeometry(1, 20, 14);
const part = (g, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; return o; };
function makeMesh() {
  const g = new THREE.Group();
  g.add(part(ball, M.body, 0, .2, -.05, .24, .15, .29), part(ball, M.back, 0, .27, .06, .16, .08, .15), part(ball, M.back, 0, .17, .26, .07, .045, .08));
  for (const x of [-.03, .03]) g.add(part(ball, M.eye, x, .2, .31, .014, .014, .014), part(new THREE.CylinderGeometry(.008, .003, .09, 6), M.leg, x * .6, .14, .34, 1, 1, 1));
  g.legs = [];
  for (let i = 0; i < 8; i++) {
    const s = i < 4 ? -1 : 1, k = i % 4, leg = new THREE.Group(); leg.position.set(s * .13, .17, .16 - k * .1); leg.rotation.y = (k - 1.5) * .35 * s;
    const a = part(new THREE.CapsuleGeometry(.014, .15, 4, 8), M.leg, s * .08, .045, 0, 1, 1, 1), b = part(new THREE.CapsuleGeometry(.01, .19, 4, 8), M.leg, s * .2, -.02, 0, 1, 1, 1); a.rotation.z = -s * 1.05; b.rotation.z = s * .5;
    leg.add(a, b); g.add(leg); g.legs.push(leg);
  }
  scene.add(g);
  return g;
}
const nearHome = e => Math.hypot(e.x - HOME.x, e.z - HOME.z + 4) < 8;
const lit = e => World.lightAt(e.x, e.y + .5, e.z).lamp > .3;
export const isSafe = e => nearHome(e) || lit(e);

export function hitTick(k, from = player, dmg = 1) {
  if (net.guest) { k.hurtT = .22; Sfx.pop('folhas'); net.send({ t: 'hit', id: k.id, dmg }); return false; }
  k.hp -= dmg; k.hurtT = .22;
  const d = dist2(k, from) || 1;
  k.vx = (k.x - from.x) / d * 6; k.vz = (k.z - from.z) / d * 6; k.vy = 4;
  Sfx.pop('folhas');
  if (k.hp > 0) return false;
  puff(k.x, k.y, k.z, .16, .05, .03, 14);
  remove(k);
  if (Math.random() < .6) spawnItem('coin', k.x, k.y + .3, k.z, { pickDelay: .3 });
  return true;
}
const remove = k => { scene.remove(k.mesh); const i = ticks.indexOf(k); if (i >= 0) ticks.splice(i, 1); };

function nightToast() {
  if (day.night && !warned) { warned = true; toast('Anoiteceu! Carrapatos gigantes saem do mato, mas fogem da luz: fique perto da casinha ou coloque lanternas. Dormir no tapete de pelo passa a noite.', 'warn', 7500); }
  if (!day.night) warned = false;
}
let nextId = 1;
export function syncTicks(list) {
  if (!Array.isArray(list) || list.length > 60) return;
  const seen = new Set();
  for (const [id, x, y, z, yaw, hurt] of list) {
    if (![x, y, z, yaw].every(Number.isFinite)) continue;
    seen.add(id);
    let k = ticks.find(t => t.id === id);
    if (!k) ticks.push(k = { id, x, y, z, yaw, hurtT: 0, mesh: makeMesh() });
    Object.assign(k, { tx: x, ty: y, tz: z, yaw }); if (hurt) k.hurtT = .15;
  }
  for (const k of [...ticks]) if (!seen.has(k.id)) { puff(k.x, k.y, k.z, .16, .05, .03, 6); remove(k); }
}
function draw(k, time, jump) {
  k.mesh.position.set(k.x, k.y, k.z); k.mesh.rotation.y = k.yaw;
  k.mesh.children[0].material = k.hurtT > 0 ? M.hit : M.body;
  k.mesh.legs.forEach((l, i) => { l.rotation.x = Math.sin(time * 14 + i * 2) * (jump ? .35 : .08); });
}
export function updateTicks(dt, time) {
  if (net.guest) { const q = 1 - Math.exp(-dt * 12); for (const k of ticks) { const up = Math.abs(k.ty - k.y) > .05; k.hurtT -= dt; k.x = lerp(k.x, k.tx, q); k.y = lerp(k.y, k.ty, q); k.z = lerp(k.z, k.tz, q); draw(k, time, up); } nightToast(); return; }
  const crew = [player, ...net.players.filter(e => e.tgt)];
  nightToast();
  if (day.night && ticks.length < 3 + 2 * crew.length && Math.random() < dt / 6 * crew.length) {
    const c = crew[Math.floor(Math.random() * crew.length)], p = surfaceSpot(c.x, c.z, 14, 26);
    if (p && !isSafe(p)) ticks.push({ id: nextId++, ...p, vx: 0, vy: 0, vz: 0, hw: .25, h: .4, hp: 3, cd: 0, hopT: rand(.4, 1), hurtT: 0, mesh: makeMesh(), yaw: 0 });
  }
  for (const k of [...ticks]) {
    if (day.k > .55) {   // amanheceu: se enterra
      k.y -= dt * .5; k.mesh.position.y = k.y;
      if ((k.burrow = (k.burrow || 0) + dt) > 1.2) remove(k);
      continue;
    }
    const tgt = [...crew, dog].filter(t => !isSafe(t) && !t.inWater && !(t.downT > 0)).sort((a, b) => dist2(a, k) - dist2(b, k))[0];
    k.cd -= dt; k.hurtT -= dt;
    if (k.onGround) { k.vx *= Math.exp(-dt * 12); k.vz *= Math.exp(-dt * 12); }
    if (k.onGround && (k.hopT -= dt) <= 0) {
      k.hopT = rand(.5, 1.1);
      const flee = lit(k) || nearHome(k), aim = flee ? crew.reduce((a, b) => (dist2(a, k) < dist2(b, k) ? a : b)) : tgt;
      if (aim && dist2(aim, k) < 17) {
        const d = dist2(aim, k) || 1, s = flee ? -3.6 : 3.6;
        k.vx = (aim.x - k.x) / d * s; k.vz = (aim.z - k.z) / d * s; k.vy = 5.5; k.yaw = Math.atan2(k.vx, k.vz);
      }
    }
    k.vy -= 22 * dt;
    if (k.inWater) k.vy = Math.max(k.vy, -1);
    World.moveBody(k, dt);
    if (tgt && k.cd <= 0 && dist3(tgt, k) < .95) {
      k.cd = 1.4;
      if (tgt === player) { player.hp -= 6; player.hurtT = .4; floatText(player, '−6 coceira!', '#ff9d92'); Sfx.bad(); }
      else if (tgt !== dog) net.to(tgt.id, { t: 'hurt', dmg: 6 });
      else { dog.health = clamp(dog.health - 5, 1, 100); dog.happy = clamp(dog.happy - 4, 0, 100); dogSay('Ai! Um carrapato! *coça coça*', false); }
      if (!factShown) { factShown = true; toast('Carrapato! Na vida real eles transmitem doenças como a erliquiose (a "doença do carrapato"). Mantenha o antiparasitário do seu cão em dia!', 'warn', 8000); }
    }
    draw(k, time, !k.onGround);
    if (k.y < -5 || crew.every(p => dist2(k, p) > 60)) remove(k);
  }
}
