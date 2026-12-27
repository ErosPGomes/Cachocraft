// Partículas em um único InstancedMesh (1 draw call para todas), corações, vagalumes e respingos.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS } from '../world/blocks.js';
import { tileImage } from './textures.js';
import { entityMaterial } from './materials.js';
import { ripple } from './water.js';
import { Draw } from '../ui/draw.js';
import { rand } from '../shared/math.js';

const MAX = 320, P = Array.from({ length: MAX }, () => ({ life: 0 }));
let next = 0, scene = null;
const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), entityMaterial({ color: 0xffffff }), MAX);
cubes.frustumCulled = false; cubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cubes.castShadow = true;
const zero = new THREE.Matrix4().makeScale(0, 0, 0), mtx = new THREE.Matrix4(), col = new THREE.Color(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
for (let i = 0; i < MAX; i++) { cubes.setMatrixAt(i, zero); cubes.setColorAt(i, col.set(1, 1, 1)); }
const FLIES = 26, flies = new THREE.InstancedMesh(new THREE.SphereGeometry(.022, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 6, 1.4) }), FLIES), flyPos = Array.from({ length: FLIES }, () => ({ x: 1e6, y: 0, z: 0, p: Math.random() * 9 }));
flies.frustumCulled = false; flies.visible = false;
const hearts = [];
const heartTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; Draw.heart(c.getContext('2d'), 32, 36, 5.6, '#ef5a7c'); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
export function initEffects(s) { scene = s; scene.add(cubes, flies); }

function emit(x, y, z, vx, vy, vz, size, life, r, g, b, drag = 0) {
  const i = next++ % MAX;
  Object.assign(P[i], { x, y, z, vx, vy, vz, size, life, max: life, rot: Math.random() * 6, drag });
  cubes.setColorAt(i, col.setRGB(r, g, b)); cubes.instanceColor.needsUpdate = true;
}
const colors = new Map();
function blockColors(id) {   // amostra a própria textura para os cacos terem as cores do bloco
  if (!colors.has(id)) {
    const def = BLOCKS[id], d = tileImage(def.plant || def.tiles?.side || 'dirt').getContext('2d').getImageData(0, 0, 128, 128).data, a = [];
    for (let i = 0; i < 400 && a.length < 10; i++) { const p = Math.floor(Math.random() * 16384) * 4; if (d[p + 3] > 128) a.push(new THREE.Color().setRGB(d[p] / 255, d[p + 1] / 255, d[p + 2] / 255, THREE.SRGBColorSpace)); }
    colors.set(id, a.length ? a : [new THREE.Color(.3, .3, .3)]);
  }
  return colors.get(id);
}
export function burst(x, y, z, id, n = 16, spread = 1) {
  const c = blockColors(id);
  for (let i = 0; i < n; i++) { const k = c[i % c.length]; emit(x + .5 + rand(-.4, .4) * spread, y + .5 + rand(-.4, .4) * spread, z + .5 + rand(-.4, .4) * spread, rand(-1.8, 1.8), rand(.5, 3.6), rand(-1.8, 1.8), rand(.03, .1), rand(.4, .9), k.r, k.g, k.b); }
}
export function puff(x, y, z, r, g, b, n = 12) { for (let i = 0; i < n; i++) emit(x + rand(-.2, .2), y + rand(0, .3), z + rand(-.2, .2), rand(-2, 2), rand(1, 4), rand(-2, 2), rand(.04, .09), rand(.4, .8), r, g, b); }
export function splash(x, y, z, k = 1) {
  ripple(x, z, Math.min(1.6, .5 + k));
  for (let i = 0; i < 10 + k * 22; i++) { const a = Math.random() * 6.283, s = rand(.4, 2) * k; emit(x + Math.cos(a) * .25, y + .05, z + Math.sin(a) * .25, Math.cos(a) * s, rand(1.5, 4.4) * Math.min(1.3, k + .2), Math.sin(a) * s, rand(.015, .045), rand(.4, .8), .55, .68, .74); }
}
export function droplets(x, y, z, n = 3) { for (let i = 0; i < n; i++) emit(x + rand(-.25, .25), y + rand(0, .3), z + rand(-.35, .35), rand(-3, 3), rand(.5, 2.6), rand(-3, 3), rand(.012, .03), rand(.3, .6), .5, .62, .7); }
export function heart(pos, n = 3) {
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, alphaTest: .4 }));
    s.scale.setScalar(.2); s.position.set(pos.x + rand(-.3, .3), pos.y + .7, pos.z + rand(-.3, .3)); scene.add(s);
    hearts.push({ s, vy: rand(.6, 1.1), life: 1.3 });
  }
}
export function updateEffects(dt, time, player, night, groundAt) {
  let live = false;
  for (let i = 0; i < MAX; i++) {
    const p = P[i];
    if (p.life <= 0) continue;
    live = true; p.life -= dt; p.vy -= 13 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += dt * 7;
    if (p.life <= 0) { cubes.setMatrixAt(i, zero); continue; }
    cubes.setMatrixAt(i, mtx.compose(ps.set(p.x, p.y, p.z), qt.setFromEuler(eu.set(p.rot, p.rot * .7, 0)), sc.setScalar(p.size * Math.min(1, p.life / p.max * 2.5))));
  }
  if (live) cubes.instanceMatrix.needsUpdate = true;
  for (let i = hearts.length - 1; i >= 0; i--) {
    const h = hearts[i]; h.life -= dt; h.s.position.y += h.vy * dt; h.s.scale.setScalar(.2 * Math.min(1, h.life * 2));
    if (h.life <= 0) { scene.remove(h.s); h.s.material.dispose(); hearts.splice(i, 1); }
  }
  flies.visible = night;
  if (night) {
    flyPos.forEach((f, i) => {
      if (Math.hypot(f.x - player.x, f.z - player.z) > 26) { f.x = player.x + rand(-24, 24); f.z = player.z + rand(-24, 24); f.y = groundAt(f.x, f.z) + rand(1.3, 2.6); }
      f.x += Math.sin(time * .5 + f.p * 5) * dt * .6; f.z += Math.cos(time * .43 + f.p * 3) * dt * .6;
      const k = Math.max(0, Math.sin(time * 1.3 + f.p * 4)) ** 2;
      flies.setMatrixAt(i, mtx.compose(ps.set(f.x, f.y + Math.sin(time + f.p) * .3, f.z), qt.identity(), sc.setScalar(k)));
    });
    flies.instanceMatrix.needsUpdate = true;
  }
}
export { ripple };
