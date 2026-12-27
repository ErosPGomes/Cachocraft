// Jogador: movimento em terra, nado, fôlego, queda, necessidades e coleta de itens.
import { scene } from '../scene.js';
import * as World from '../world/world.js';
import { BLOCKS } from '../world/world.js';
import { VET_DOOR, GROUND } from '../world/worldgen.js';
import { defaultLight } from '../render/materials.js';
import { makeDog } from '../models/dog.js';
import { makeHuman } from '../models/human.js';
import { net } from '../net/bus.js';
import { save, game, SPAWN, isHuman, dogName } from '../shared/state.js';
import { clamp, lerp, lerpAngle, dist3 } from '../shared/math.js';
import { Sfx } from '../shared/audio.js';
import { splash, ripple, droplets } from '../render/effects.js';
import { items, removeItemEntity } from './items.js';
import { input, view } from '../input.js';
import { toast, addCoins, floatText } from '../ui/hud.js';
import { inventory } from '../ui/hotbar.js';
import { achieve } from '../goals.js';
import { powers } from '../powers.js';
import { teleportDogNear, dogIdle } from './dog.js';

export const player = {
  ...SPAWN, ...(save.pos || {}), vx: 0, vy: 0, vz: 0, hw: .3, h: .9, yaw: view.yaw, onGround: false, hp: 100, hunger: 90, thirst: 90, air: 100,
  hurtT: 0, downT: 0, sneaking: false, sprinting: false, swimming: false, swingT: 0, eating: null, bubble: null, surf: null, sub: 0, wetT: 0, strideT: 0, shakeT: 0,
};
if (Number.isFinite(save.stats?.hp)) Object.assign(player, save.stats);
export let model = null;
export function buildPlayerModel() {
  if (model) scene.remove(model.root);
  model = isHuman() ? makeHuman(save.playerSkin, .9) : makeDog(save.playerSkin, 1.1);
  player.h = isHuman() ? 1.72 : .9;
  setProbes();
  scene.add(model.root);
}
export function setProbes() {
  player.hw = isHuman() ? .36 : .3;
  player.probes = isHuman() ? null : [{ d: model.nose - .28, r: .28 }, { d: -(model.nose - .55), r: .24 }];
}
export const eyeH = () => (isHuman() ? 1.52 : .95) - (player.sneaking ? .25 : 0);
export const headPos = () => ({ x: player.x, y: player.y + eyeH() - .1, z: player.z });
export function teleport(p) { Object.assign(player, { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, impact: 0 }); }

let pitHint = false;
export function updatePlayer(dt) {
  const p = player;
  p.hurtT -= dt; p.swingT -= dt;
  if (p.bubble && (p.bubble.t -= dt) <= 0) p.bubble = null;
  const effort = p.sprinting || p.swimming ? 1.7 : 1;
  p.hunger = clamp(p.hunger - dt * .13 * effort, 0, 100);
  p.thirst = clamp(p.thirst - dt * .19 * effort, 0, 100);
  if (p.hunger <= 0 || p.thirst <= 0) p.hp -= dt * 1.5;
  else if (p.hunger > 40 && p.thirst > 40) p.hp = Math.min(100, p.hp + dt * .6);

  if (p.downT > 0) {
    if ((p.downT -= dt) <= 0) {
      teleport({ x: VET_DOOR.x, y: GROUND, z: VET_DOOR.z + 1.5 });
      Object.assign(p, { hp: 60, hunger: 60, thirst: 60, air: 100 });
      teleportDogNear(p); dogIdle();
      toast(`Você acordou no veterinário, com ${dogName()} do lado.`, 'info');
    }
    return;
  }
  if (p.hp <= 0) {
    p.hp = 0; p.downT = 1.8;
    addCoins(-Math.min(5, save.coins));
    toast('Você passou mal e desmaiou! Perdeu até 5 ossinhos.', 'bad', 6000);
    return;
  }

  const m = input.move(), fx = Math.sin(view.yaw), fz = Math.cos(view.yaw);
  let mx = fx * m.f - fz * m.s, mz = fz * m.f + fx * m.s;
  const l = Math.hypot(mx, mz), len = Math.min(1, l);
  if (l > .05) { mx = mx / l * len; mz = mz / l * len; }
  const fly = powers.voar > 0;
  p.swimming = p.inWater && !fly && !(p.onGround && p.sub < .62);
  p.flying = fly && !p.onGround;
  p.sneaking = input.sneak && !p.swimming && !p.flying;
  if (input.sprintKey && m.f > 0) p.sprinting = true;
  if (m.f <= 0 || p.sneaking || p.hunger < 6) p.sprinting = false;
  if (m.push) p.sprinting = true;
  const wade = 1 - Math.min(.5, p.sub * .7);
  const sp = (p.sneaking ? 1.4 : p.sprinting ? 6.8 : 4.3) * (p.flying ? 1.8 : 1) * (p.swimming ? (isHuman() ? .55 : .62) : wade) * (p.eating ? .4 : 1);
  if (view.mode === 0 || input.mouseDown || p.eating || p.swingT > 0) p.yaw = lerpAngle(p.yaw, view.yaw, Math.min(1, dt * 14));
  else if (len > .05) p.yaw = lerpAngle(p.yaw, Math.atan2(mx, mz), Math.min(1, dt * 11));
  const accel = p.swimming ? 3 : p.onGround ? 13 : 4;
  p.vx = lerp(p.vx, mx * sp, 1 - Math.exp(-dt * accel));
  p.vz = lerp(p.vz, mz * sp, 1 - Math.exp(-dt * accel));

  if (p.swimming) {
    p.vy -= 1.5 * dt;
    if (input.sneak) p.vy -= 9 * dt;
    else if (input.jump) p.vy += 13 * dt;
    // olhar para baixo ou para cima enquanto nada submerso controla a profundidade
    if (p.sub > .95 && m.f > 0 && Math.abs(view.pitch) > .35) p.vy += Math.sin(view.pitch) * 11 * dt;
    World.buoyancy(p, dt, input.sneak ? 1.12 : p.sub > .95 && m.f > 0 && view.pitch < -.35 ? 1 : isHuman() ? .84 : .66);
    if ((input.jump || len > .5) && p.hitWall && p.surf - p.y < p.h) p.vy = 10.6;   // sai da água subindo na margem
  } else if (fly && (p.flying || input.jump)) {
    p.vy = lerp(p.vy, input.jump ? 6.5 : input.sneak ? -6.5 : 0, 1 - Math.exp(-dt * 6));
    p.softLand = true;   // o pouso depois do voo não machuca, mesmo se o tempo acabar no alto
  } else {
    p.vy -= 26 * dt;
    if (p.sub > 0) p.vy *= Math.exp(-dt * 2 * p.sub);
    if ((input.jump || (input.touch && p.hitWall && len > .4)) && p.onGround) p.vy = powers.forca > 0 ? 11 : 8.6;
  }
  const ox = p.x, oz = p.z, wasGround = p.onGround, surf0 = p.surf, fall = -p.vy;
  p.impact = 0;
  World.moveBody(p, dt);
  if (p.sneaking && wasGround && !p.onGround && p.vy <= 0) {   // agachado não cai da beirada
    const ground = (x, z) => World.boxHits(x, p.y - .08, z, p.hw, .06);
    if (!ground(p.x, oz)) p.x = ox;
    if (!ground(p.x, p.z)) p.z = oz;
    if (ground(p.x, p.z)) { p.onGround = true; p.vy = 0; }
  }
  if (p.softLand && !fly && (p.onGround || p.sub > 0)) { p.softLand = false; p.impact = 0; }
  if (p.impact > 17 && !p.sub && !fly) {
    const dmg = Math.round((p.impact - 17) * 6);
    p.hp -= dmg; p.hurtT = .5; Sfx.bad(); floatText(p, `−${dmg} queda`, '#ff9d92');
  }
  p.moving = len > .05;

  // água: entrada, fôlego, sair pingando
  if (surf0 === null && p.surf !== null && fall > 3) { splash(p.x, p.surf, p.z, clamp(fall / 11, .3, 1.5)); Sfx.splash(clamp(fall / 11, .4, 1.3)); }
  const headUnder = p.surf !== null && p.y + eyeH() * .97 < p.surf;
  p.air = headUnder ? Math.max(0, p.air - dt * 5) : Math.min(100, p.air + dt * 45);
  if (p.air <= 0) { p.hp -= dt * 9; p.hurtT = .3; }
  p.headUnder = headUnder;
  if (p.sub > .3) p.wetT = 9; else p.wetT -= dt;
  model.wet.value = clamp(p.wetT / 6, 0, 1);
  if (p.wetT > 6 && p.sub === 0 && Math.random() < dt * 14) droplets(p.x, p.y + .2, p.z, 1);
  if (!isHuman() && p.wetT > 0 && p.wetT < 7.6 && p.sub === 0 && !p.moving && !p.shook) { p.shook = true; p.shakeT = .8; p.wetT = 2.5; Sfx.shake(); }
  if (p.sub > .3) p.shook = false;
  if ((p.shakeT -= dt) > 0) droplets(p.x, p.y + .4, p.z, 3);
  if (p.swimming) achieve('lago');

  const sp2 = Math.hypot(p.vx, p.vz);
  if (p.moving && (p.strideT -= dt * sp2) <= 0) {
    p.strideT = p.swimming ? 1.6 : p.sprinting ? 2 : 1.35;
    if (p.swimming) { Sfx.paddle(); if (!headUnder) ripple(p.x, p.z, .5); }
    else if (p.sub > 0) { Sfx.splash(.25); ripple(p.x, p.z, .5); }
    else if (p.onGround && !p.sneaking) Sfx.step(BLOCKS[World.get(Math.floor(p.x), Math.floor(p.y - .1), Math.floor(p.z))].key, isHuman() ? 1 : .55);
  }
  if (p.y < -10) teleport(SPAWN);
  if (!pitHint && p.onGround && p.y < 28 && p.hitWall && World.lightAt(p.x, p.y + 1, p.z).sky > .5) {
    pitHint = true;
    toast('Buraco fundo! Para sair: pule e coloque um bloco embaixo de você, cave degraus na parede ou digite /casa no chat.', 'info', 9000);
  }
  for (const it of [...items]) {
    if (it.pickDelay > 0 || !it.rest || dist3(it, { x: p.x, y: p.y + .3, z: p.z }) > 1.35) continue;
    if (net.guest) {   // quem decide de quem é o item é o dono da sala
      if (game.time > (it.askT || 0) && (it.key === 'coin' || inventory.room(it.key) >= it.n)) { it.askT = game.time + .6; net.send({ t: 'take', id: it.id }); }
      continue;
    }
    if (it.key === 'coin') { addCoins(1, it); removeItemEntity(it); }
    else if (inventory.add(it.key, it.n)) { Sfx.place(it.key); removeItemEntity(it); }
  }
}
let shine = 1;
export function syncPlayer(dt) {
  const p = player, r = model.root, li = World.lightAt(p.x, p.y + p.h * .6, p.z);
  shine += (li.sky - shine) * Math.min(1, dt * 6);
  model.light.value.set(shine, lerp(model.light.value.y, li.lamp, Math.min(1, dt * 6)), p.sub > 0 ? 1 : 0);
  defaultLight.value.set(shine, model.light.value.y, 0);
  r.position.set(p.x, p.y, p.z);
  r.rotation.y = p.yaw;
  model.animate(dt, animState());
}
// Também é o que os outros jogadores da sala recebem para desenhar você.
export function animState() {
  const p = player, speed = Math.hypot(p.vx, p.vz);
  return {
    moving: speed > .5, speed, wag: 9, pant: speed > 5, swing: p.swingT > 0 || (input.mouseDown && input.aiming), eat: !!p.eating, sneak: p.sneaking,
    pose: p.downT > 0 ? 'sick' : p.flying ? 'swim' : p.swimming ? 'swim' : p.shakeT > 0 ? 'shake' : p.sneaking && !isHuman() ? 'lie' : 'stand',
    lookX: view.mode === 2 ? 0 : -view.pitch * .7,
  };
}
