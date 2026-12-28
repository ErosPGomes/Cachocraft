// Outros jogadores: modelo 3D, interpolação entre pacotes, nome e balão de fala.
import { scene, camera } from '../scene.js';
import * as World from '../world/world.js';
import { makeDog } from '../models/dog.js';
import { makeHuman } from '../models/human.js';
import { itemModel } from '../models/items.js';
import { lerp, lerpAngle } from '../shared/math.js';
import { net } from './bus.js';
import { addTag } from '../ui/hud.js';

export const FL = { eat: 1, swing: 2, sneak: 4, down: 8, water: 16, moving: 32 };
export function addRemote(id, prof) {
  const e = { id, name: prof.name, x: 0, y: -99, z: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, speed: 0, pose: 'stand', fl: 0, key: null, h: .9, hw: .3, sub: 0, downT: 0, inWater: false, moving: false, tgt: null, bubble: null, tag: addTag(), seen: performance.now() };
  net.players.push(e);
  dress(e, prof);
  return e;
}
export function dress(e, prof) {
  e.name = prof.name; e.skin = prof.skin; e.human = prof.skin.body === 'humano';
  if (e.model) scene.remove(e.model.root);
  e.model = e.human ? makeHuman(e.skin, .9) : makeDog(e.skin, 1.1);
  e.h = e.human ? 1.72 : .9; e.shown = undefined;
  e.model.root.visible = !!e.tgt; scene.add(e.model.root);
}
export function removeRemote(e) {
  scene.remove(e.model.root); e.tag.remove();
  const i = net.players.indexOf(e);
  if (i >= 0) net.players.splice(i, 1);
}
export function pushState(e, s) {
  if (!e.tgt || Math.hypot(s.x - e.x, s.y - e.y, s.z - e.z) > 9) Object.assign(e, { x: s.x, y: s.y, z: s.z, yaw: s.yaw });   // primeira vez ou teletransporte
  e.tgt = s; e.seen = performance.now();
  Object.assign(e, { speed: s.speed, pose: s.pose, fl: s.fl, key: s.key, pitch: s.pitch, moving: !!(s.fl & FL.moving), inWater: !!(s.fl & FL.water), sub: s.fl & FL.water ? .7 : 0, downT: s.fl & FL.down ? 1 : 0 });
  e.model.root.visible = true;
}
export function updateRemotes(dt) {
  for (const e of net.players) {
    if (!e.tgt) continue;
    const k = 1 - Math.exp(-dt * 12), m = e.model;
    e.x = lerp(e.x, e.tgt.x, k); e.y = lerp(e.y, e.tgt.y, k); e.z = lerp(e.z, e.tgt.z, k); e.yaw = lerpAngle(e.yaw, e.tgt.yaw, k);
    const li = World.lightAt(e.x, e.y + .5, e.z);
    m.light.value.set(li.sky, li.lamp, e.inWater ? 1 : 0); m.wet.value = lerp(m.wet.value, e.inWater ? 1 : 0, dt);
    m.root.position.set(e.x, e.y, e.z); m.root.rotation.y = e.yaw;
    m.animate(dt, { moving: e.moving, speed: e.speed, pose: e.pose, wag: 9, pant: e.speed > 5, eat: !!(e.fl & FL.eat), swing: !!(e.fl & FL.swing), sneak: !!(e.fl & FL.sneak), lookX: -e.pitch * .7 });
    if (e.key !== e.shown) {
      e.shown = e.key;
      const hold = e.key && (e.human || e.key === 'graveto' || e.key === 'osso') ? itemModel(e.key) : null;
      hold?.scale.setScalar(e.human ? .95 : .7); m.setHeld(hold);
    }
    if (e.bubble && (e.bubble.t -= dt) <= 0) e.bubble = null;
    e.tag.place(camera, e, e.human ? 2 : 1.25, e.name, e.bubble?.text);
  }
}
export const say = (e, text) => { e.bubble = { text, t: 2.5 + text.length / 25 }; };
