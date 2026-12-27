// Vida do lago: cardumes (um InstancedMesh) e patos que voam quando alguém chega perto.
import * as THREE from '../vendor/three.module.min.js';
import { scene } from '../scene.js';
import * as World from '../world/world.js';
import { isWater, SEA, WATER_TOP } from '../world/world.js';
import { sdfGeometry, smin, ell, cap, rgb, mixc } from '../models/sdf.js';
import { entityMaterial, entityLight } from '../render/materials.js';
import { ripple, splash } from '../render/effects.js';
import { Sfx } from '../shared/audio.js';
import { rand, clamp, lerpAngle, smooth } from '../shared/math.js';

const FISH = 36, silver = rgb('#c9cdbf'), backC = rgb('#4f5a38'), fin = rgb('#a8542c');
const fishGeo = sdfGeometry((x, y, z) => { const s = Math.abs(x); let d = ell(x, y, z, 0, 0, .02, .028, .055, .13); d = smin(d, Math.max(Math.hypot(Math.max(0, Math.abs(y) - (.012 + (-z - .1) * .75)), Math.max(0, -z - .2, z + .1)) - .004, s - .005), .02); return smin(d, Math.max(ell(x, y, z, 0, .055, .0, .01, .03, .05), s - .004), .015); },
  [-.05, -.1, -.23, .05, .11, .17], .0105, (x, y, z) => z < -.12 ? fin : Math.hypot(y - .012, z - .105) < .011 && Math.abs(x) > .012 ? [.01, .01, .01] : mixc(silver, backC, smooth(0, .035, y)));
const fishLight = entityLight(); fishLight.value.z = 1;
const fishMat = entityMaterial({ vertexColors: true, roughness: .35 }, fishLight, sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uTime * 9. + position.z * 14. + instanceMatrix[3].x * 3.) * .03 * smoothstep(.1, -.2, position.z);');
});
fishMat.side = THREE.DoubleSide;
const school = new THREE.InstancedMesh(fishGeo, fishMat, FISH); school.frustumCulled = false; scene.add(school);
const fish = Array.from({ length: FISH }, () => ({ x: 1e6, y: 0, z: 1e6, yaw: 0, sp: .7, s: rand(.7, 1.7), t: 0 }));
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3();
const depthAt = (x, z) => { x = Math.floor(x); z = Math.floor(z); if (!isWater(World.get(x, SEA, z))) return 0; let d = 1; while (d < 20 && isWater(World.get(x, SEA - d, z))) d++; return d; };

function updateFish(dt, player, dog) {
  let respawn = 3;
  fish.forEach((f, i) => {
    if (Math.hypot(f.x - player.x, f.z - player.z) > 42) {
      if (respawn-- > 0) { const a = rand(0, 6.283), r = rand(6, 36), x = player.x + Math.cos(a) * r, z = player.z + Math.sin(a) * r, d = depthAt(x, z); if (d >= 2) Object.assign(f, { x, z, y: SEA + .4 - rand(.5, Math.min(d - .8, 5)), yaw: a }); }
      if (f.x > 1e5) { M.makeScale(0, 0, 0); school.setMatrixAt(i, M); return; }
    }
    const threat = [player, dog].find(e => e.sub > .2 && Math.hypot(e.x - f.x, e.z - f.z) < 3.2);
    if (threat) { f.want = Math.atan2(f.x - threat.x, f.z - threat.z); f.sp = 3.4; f.t = 1; }
    else if ((f.t -= dt) < 0) { f.t = rand(1.5, 5); f.want = f.yaw + rand(-1.1, 1.1); f.wy = SEA - rand(.3, 4); }
    f.sp += ((threat ? 3.4 : .75) - f.sp) * Math.min(1, dt * 1.4);
    f.yaw = lerpAngle(f.yaw, f.want ?? f.yaw, Math.min(1, dt * 3));
    const ax = f.x + Math.sin(f.yaw) * .9, az = f.z + Math.cos(f.yaw) * .9;
    if (depthAt(ax, az) < 2) f.want = f.yaw + 2.2;
    else { f.x += Math.sin(f.yaw) * f.sp * dt; f.z += Math.cos(f.yaw) * f.sp * dt; }
    f.y += (clamp(f.wy ?? f.y, SEA + 1.4 - depthAt(f.x, f.z), SEA + .4) - f.y) * Math.min(1, dt * .5);
    school.setMatrixAt(i, M.compose(V.set(f.x, f.y, f.z), Q.setFromAxisAngle(U, f.yaw), S.setScalar(f.s)));
  });
  school.instanceMatrix.needsUpdate = true;
}

const brown = rgb('#6d5237'), cream = rgb('#cdbd9b'), head = rgb('#1c4a34'), white = rgb('#ece8dc'), bill = rgb('#c98f2a'), grey = rgb('#9a958a');
const duckGeo = sdfGeometry((x, y, z) => { let d = ell(x, y, z, 0, .05, 0, .115, .095, .2); d = smin(d, ell(x, y, z, 0, .1, -.2, .045, .03, .08), .07); d = smin(d, cap(x, y, z, 0, .1, .13, 0, .25, .17, .045, .034), .05); d = smin(d, ell(x, y, z, 0, .285, .185, .046, .046, .056), .02); return smin(d, ell(x, y, z, 0, .27, .255, .021, .0085, .042), .012); },
  [-.15, -.07, -.31, .15, .36, .32], .0135, (x, y, z) => z > .225 && y > .2 ? bill : y > .2 ? (Math.hypot(y - .295, z - .205) < .009 ? [.005, .005, .005] : head) : y > .175 ? white : z > .1 ? brown : z < -.2 ? white : mixc(grey, cream, smooth(.05, -.02, y)));
const wingGeo = sdfGeometry((x, y, z) => ell(x, y, z, .1, 0, 0, .13, .012, .085), [-.05, -.03, -.1, .25, .03, .1], .013, (x, y, z) => z < -.03 ? rgb('#2f4f8a') : brown), duckMat = entityMaterial({ vertexColors: true, roughness: .7 });
const ducks = Array.from({ length: 6 }, () => {
  const g = new THREE.Group(), b = new THREE.Mesh(duckGeo, duckMat), wings = [-1, 1].map(s => { const w = new THREE.Mesh(wingGeo, duckMat); w.position.set(s * .08, .1, 0); w.scale.x = s; g.add(w); return w; });
  duckMat.side = THREE.DoubleSide; b.castShadow = true; g.add(b); g.visible = false; scene.add(g);
  return { g, wings, x: 1e6, y: WATER_TOP, z: 1e6, yaw: 0, want: 0, t: 0, fly: 0, vy: 0, wake: 0 };
});
function updateDucks(dt, time, player, dog) {
  for (const d of ducks) {
    if (Math.hypot(d.x - player.x, d.z - player.z) > 70) {
      const a = rand(0, 6.283), r = rand(14, 48), x = player.x + Math.cos(a) * r, z = player.z + Math.sin(a) * r;
      d.g.visible = depthAt(x, z) >= 2;
      if (!d.g.visible) { d.x = 1e6; continue; }
      Object.assign(d, { x, z, y: WATER_TOP, fly: 0 });
    }
    const near = [player, dog].find(e => Math.hypot(e.x - d.x, e.z - d.z) < 5.5);
    if (near && d.fly <= 0) { d.fly = 3.2; d.want = d.yaw = Math.atan2(d.x - near.x, d.z - near.z) + rand(-.4, .4); Sfx.quack(); splash(d.x, WATER_TOP, d.z, .5); }
    let sp = .35;
    if (d.fly > 0) {
      sp = 6.5; d.fly -= dt;
      const over = depthAt(d.x, d.z) >= 1;
      if (d.fly < .2 && !over) { d.fly = .5; d.want += dt * 2.5; }   // só pousa na água
      const floor = over ? WATER_TOP : World.topSolid(Math.floor(d.x), Math.floor(d.z)) + 2, goal = d.fly > .9 || !over ? Math.max(floor, WATER_TOP) + 3 : WATER_TOP;
      d.y += (goal - d.y) * Math.min(1, dt * 2.2);
      if (d.fly <= 0) { d.y = WATER_TOP; splash(d.x, WATER_TOP, d.z, .6); Sfx.splash(.3); }
    } else {
      d.y = WATER_TOP + Math.sin(time * 1.6 + d.x) * .015;
      if ((d.t -= dt) < 0) { d.t = rand(3, 8); d.want = d.yaw + rand(-1.2, 1.2); if (Math.random() < .12) Sfx.quack(); }
      if (depthAt(d.x + Math.sin(d.yaw) * 1.4, d.z + Math.cos(d.yaw) * 1.4) < 1) { d.want = d.yaw + 1.8; sp = .05; }
      if ((d.wake -= dt) < 0) { d.wake = 1.4; if (Math.hypot(d.x - player.x, d.z - player.z) < 24) ripple(d.x, d.z, .16); }
    }
    d.yaw = lerpAngle(d.yaw, d.want, Math.min(1, dt * 1.6));
    d.x += Math.sin(d.yaw) * sp * dt; d.z += Math.cos(d.yaw) * sp * dt;
    d.g.position.set(d.x, d.y - .03, d.z); d.g.rotation.set(d.fly > 0 ? -.2 : 0, d.yaw, 0);
    d.wings.forEach((w, i) => { const s = i ? 1 : -1; w.rotation.z = d.fly > 0 ? s * Math.sin(time * 26) * .9 : -s * 1.15; w.rotation.y = d.fly > 0 ? 0 : s * .15; });
  }
}
export function updateWildlife(dt, time, player, dog) { updateFish(dt, player, dog); updateDucks(dt, time, player, dog); }
export const lakeLife = { fish, ducks };
