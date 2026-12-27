// Câmera, mira e ações do jogador: cavar, colocar, usar, comer, jogar.
import * as THREE from './vendor/three.module.min.js';
import { scene, camera, touchMode } from './scene.js';
import * as World from './world/world.js';
import { BLOCKS, B, SEA, isSolid, isWater, targetable } from './world/world.js';
import { GROUND, VET_DOOR } from './world/worldgen.js';
import { player, headPos, eyeH, model } from './entities/player.js';
import { dog, dogSay, petDog, offerToDog, dogReactToThrow, dogIdle, teleportDogNear } from './entities/dog.js';
import { ticks, hitTick } from './entities/ticks.js';
import { spawnItem } from './entities/items.js';
import { foodBowl, waterBowl, faucet, bag } from './entities/props.js';
import { input, view } from './input.js';
import { inventory, hotbar, select } from './ui/hotbar.js';
import { $, toast, floatText, addCoins } from './ui/hud.js';
import { itemModel, itemName, isBlockKey } from './models/items.js';
import { ITEMS, isEdible } from './shared/data.js';
import { save, dogName, isHuman } from './shared/state.js';
import { clamp, dist3, lerp } from './shared/math.js';
import { Sfx } from './shared/audio.js';
import { burst } from './render/effects.js';
import { day } from './render/sky.js';
import { achieve } from './goals.js';
import { powers, usePower } from './powers.js';

// ---------- câmera ----------
const CAM_NAMES = ['Primeira pessoa', 'Terceira pessoa (atrás)', 'Terceira pessoa (frente)'], CAM_DIST = 4.2;
const target = new THREE.Vector3(), dir = new THREE.Vector3(), away = new THREE.Vector3(), rayO = new THREE.Vector3(), lookAt = new THREE.Vector3();
let camD = CAM_DIST, camY = null, bobT = 0, fov = 70;
export function cycleCamera() { view.mode = (view.mode + 1) % 3; toast(`Câmera: ${CAM_NAMES[view.mode]}`, 'info', 1500); }
export let playerVisible = true;
export function updateCamera(dt) {
  dir.set(Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch));
  const p = player, speed = Math.hypot(p.vx, p.vz);
  // suaviza só a altura: subir um degrau não dá tranco, e a mira horizontal continua imediata
  if (camY === null || Math.abs(camY - p.y) > 3) camY = p.y; else camY = lerp(camY, p.y, 1 - Math.exp(-dt * 16));
  const wantFov = 70 + (p.sprinting && speed > 5 ? 7 : 0);
  if (Math.abs(fov - wantFov) > .05) { fov = lerp(fov, wantFov, 1 - Math.exp(-dt * 8)); camera.fov = fov; camera.updateProjectionMatrix(); }
  if (view.mode === 0) {
    const fwd = isHuman() ? .06 : .42;
    if (p.onGround) bobT += dt * speed * 1.7;
    camera.position.set(p.x + Math.sin(view.yaw) * fwd, camY + eyeH() + Math.sin(bobT * 2) * Math.min(.03, speed * .006), p.z + Math.cos(view.yaw) * fwd);
    camera.lookAt(lookAt.copy(camera.position).add(dir));
    rayO.copy(camera.position);
    playerVisible = p.downT > 0;
  } else {
    target.set(p.x, camY + (isHuman() ? 1.62 : 1.02), p.z);
    away.copy(dir).multiplyScalar(view.mode === 1 ? -1 : 1);
    const hit = World.raycast(target, away, CAM_DIST + .3, isSolid), want = hit ? Math.max(.5, hit.t - .3) : CAM_DIST;
    camD = want < camD ? want : lerp(camD, want, 1 - Math.exp(-dt * 6));   // aproxima na hora, afasta devagar
    camera.position.copy(target).addScaledVector(away, camD);
    // com a cabeça fora d'água, a câmera não mergulha
    if (!p.headUnder && isWater(World.get(Math.floor(camera.position.x), SEA, Math.floor(camera.position.z))) && camera.position.y > SEA - 3) camera.position.y = Math.max(camera.position.y, SEA + 1.2);
    camera.lookAt(view.mode === 1 ? lookAt.copy(target).addScaledVector(dir, 3) : target);
    // em terceira pessoa o raio parte da altura do jogador: nada entre a câmera e ele vira alvo
    if (view.mode === 1) rayO.copy(camera.position).addScaledVector(dir, Math.max(0, camD - .5)); else rayO.copy(target);
    playerVisible = camD > 1 || p.downT > 0;
  }
  model.root.visible = playerVisible;
  hand.visible = view.mode === 0 && p.downT <= 0;
}
export const cameraUnder = () => { const s = World.waterSurface(camera.position.x, camera.position.y, camera.position.z); return s !== null && camera.position.y < s; };

// item na mão: visível em primeira pessoa e no modelo em terceira
const hand = new THREE.Group(); hand.position.set(.3, -.25, -.55); hand.rotation.set(.2, -.5, .15); camera.add(hand);
let shown;
export function refreshHand() {
  const key = hotbar.key;
  if (key === shown && model.heldFor === model.skin) return;
  shown = key; model.heldFor = model.skin;
  hand.clear();
  if (key) { const m = itemModel(key); m.scale.setScalar(isBlockKey(key) ? .7 : .8); hand.add(m); }
  const inMouth = key && (isHuman() || key === 'graveto' || key === 'osso');
  if (!inMouth) return model.setHeld(null);
  const h = itemModel(key); h.scale.setScalar(isHuman() ? .95 : .7); model.setHeld(h);
}

// ---------- mira ----------
const REACH = 5.5, REACH_USE = 3.8;
let aim = null, use = null, foe = null, water = null;
const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x0c0a08, transparent: true, opacity: .55 }));
outline.visible = false; scene.add(outline);
const crack = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false })); crack.visible = false; scene.add(crack);
// alvo mais próximo cujo volume cruza a linha da mira
function rayPick(list, maxT) {
  const head = headPos();
  let best = null;
  for (const c of list) {
    const vx = c.x - rayO.x, vy = c.y - rayO.y, vz = c.z - rayO.z, t = vx * dir.x + vy * dir.y + vz * dir.z;
    if (t < 0 || t > maxT || (best && t >= best.t)) continue;
    if (Math.hypot(rayO.x + dir.x * t - c.x, rayO.y + dir.y * t - c.y, rayO.z + dir.z * t - c.z) > c.r || dist3(head, c) > REACH_USE) continue;
    best = c; best.t = t;
  }
  return best;
}
export function updateAim(blocked) {
  const maxT = REACH + 1, head = headPos(), hit = World.raycast(rayO, dir, maxT);
  aim = hit && dist3(head, { x: hit.x + .5, y: hit.y + .5, z: hit.z + .5 }) <= REACH ? hit : null;
  const t = aim ? aim.t + .3 : Infinity;
  use = rayPick(candidates(), maxT); if (use && use.t > t) use = null;
  foe = rayPick(ticks.map(k => ({ x: k.x, y: k.y + .25, z: k.z, r: .55, tick: k })), maxT); if (foe && foe.t > t) foe = null;
  const w = World.raycast(rayO, dir, maxT, b => isWater(b) || targetable(b));
  water = w && isWater(w.b) && Math.hypot(w.x + .5 - player.x, w.y + .5 - player.y, w.z + .5 - player.z) < 3.4 && !player.headUnder ? w : null;
  if (player.swimming && !player.headUnder) water ||= { x: player.x, y: SEA, z: player.z };
  input.aiming = !!aim;
  outline.visible = !!aim && !use && !foe && !blocked;
  if (aim) outline.position.set(aim.x + .5, aim.y + .5, aim.z + .5);
}
const canSleep = () => aim?.b === B.pelucia && day.night;
export function prompt() {
  if (player.downT > 0) return null;
  const L = touchMode ? 'Segure' : 'Clique esq.', R = touchMode ? 'Toque' : 'Clique dir.';
  if (foe) return { btn: L, label: 'Espantar o carrapato' };
  if (use) return { btn: R, label: use.label };
  if (canSleep()) return { btn: R, label: 'Dormir até amanhecer' };
  if (water && player.thirst < 90) return { btn: touchMode ? '🍽️' : 'F', label: 'Beber água do lago' };
  return null;
}
function candidates() {
  const key = hotbar.key, n = dogName(), out = [], add = (x, y, z, r, label, fn) => out.push({ x, y, z, r, label, fn, t: 0 });
  if (key && isEdible(key)) add(dog.x, dog.y + .45, dog.z, .7, `Dar ${itemName(key).toLowerCase()} para ${n}`, () => { if (offerToDog(key)) inventory.take(hotbar.sel); });
  else add(dog.x, dog.y + .45, dog.z, .7, `Fazer carinho em ${n}`, petDog);
  if (Math.hypot(player.x - faucet.position.x, player.z - faucet.position.z) < 9) {
    add(faucet.position.x, GROUND + .7, faucet.position.z, .6, "Pegar jarra d'água", () => give('jarra', "+1 jarra d'água"));
    add(bag.position.x, GROUND + .4, bag.position.z, .6, 'Pegar ração de osso e palha', () => give('racao', '+1 ração'));
    for (const [b, item, fill, eat] of [[waterBowl, 'jarra', 'Encher potinho de água', 'Beber do potinho'], [foodBowl, 'racao', 'Colocar ração no potinho', 'Comer do potinho']])
      add(b.x, GROUND + .15, b.z, .5, inventory.count(item) ? fill : b.level > .1 ? eat : `Potinho vazio (${b.kind === 'water' ? 'pegue água na torneira' : 'pegue ração no saco'})`, () => useBowl(b, item));
  }
  add(VET_DOOR.x, GROUND + 1, VET_DOOR.z - .6, 1.1, `Veterinário (${save.coins >= 5 ? '5 ossinhos' : 'grátis hoje'})`, visitVet);
  return out;
}
function give(key, text) { if (!inventory.add(key)) return toast('Inventário cheio.', 'info', 2000); if (key === 'jarra') Sfx.drink(); else Sfx.place('areia'); floatText(player, text, '#ffe0a8'); }
function useBowl(b, item) {
  const isWaterBowl = b.kind === 'water';
  if (inventory.remove(item)) {
    if (b.level < .15) addCoins(2, b);
    b.level = 1; if (isWaterBowl) { Sfx.drink(); achieve('agua'); } else Sfx.chomp();
    floatText(b, isWaterBowl ? 'potinho cheio!' : 'ração servida!', '#ffe0a8');
    if (dog.state !== 'eating') dogSay(isWaterBowl ? 'Água fresquinha! Obrigado!' : 'RAÇÃO DE OSSO E PALHA! *baba*');
  } else if (b.level > .1) {
    b.level = Math.max(0, b.level - .35);
    if (isWaterBowl) { player.thirst = clamp(player.thirst + 25, 0, 100); Sfx.drink(); dogSay('Ei! Esse potinho é meu! ...tá bom, pode beber um pouco.'); }
    else { player.hunger = clamp(player.hunger + 20, 0, 100); Sfx.chomp(); dogSay('Hmm... você tá comendo a MINHA ração?'); }
  }
}
function visitVet() {
  if (save.coins >= 5) addCoins(-5);
  Object.assign(player, { hp: 100, hunger: Math.max(player.hunger, 70), thirst: Math.max(player.thirst, 70) });
  Object.assign(dog, { health: 100, poisonT: 0, hunger: Math.max(dog.hunger, 60), thirst: Math.max(dog.thirst, 60), sickWarned: false });
  if (dog.state === 'sick') dogIdle();
  teleportDogNear(player); Sfx.good();
  toast(`O veterinário cuidou de você e de ${dogName()}. Tudo 100%!`, 'good');
  dogSay('O doutor me deu um petisco! Tô novinho em folha!');
}
let lakeFact = false, sipT = 0;
export function drinkLake(now) {
  if (!water || player.thirst >= 98 || now < sipT) return false;
  sipT = now + .7; player.thirst = clamp(player.thirst + 14, 0, 100); player.hp = Math.max(5, player.hp - 1); player.swingT = 0;
  Sfx.drink(); floatText(player, 'glub glub', '#a8dcf5');
  if (!lakeFact) { lakeFact = true; toast('Água de lago mata a sede, mas pode ter giárdia e leptospira: tira um pouquinho de vida. A da torneira é sempre melhor.', 'warn', 6500); }
  return true;
}

// ---------- cavar ----------
let mining = null, hitCd = 0, warnedWater = false;
export function mineTick(dt) {
  const ring = $('#mineRing'), show = p => { ring.style.opacity = p === null ? 0 : 1; if (p !== null) ring.style.setProperty('--p', `${Math.min(1, p) * 360}deg`); };
  hitCd -= dt; crack.visible = false;
  if (input.mouseDown && foe && player.downT <= 0) {
    if (hitCd <= 0) { hitCd = .4; player.swingT = .25; hitTick(foe.tick, player, powers.forca > 0 ? 9 : 1); }
    mining = null; return show(null);
  }
  if (player.eating) return show(player.eating.p);
  if (!input.mouseDown || !aim || player.downT > 0) { mining = null; return show(null); }
  player.swingT = .2;
  const def = BLOCKS[aim.b];
  if (aim.y <= 0 || def.hard >= 99) return show(null);
  if (!mining || mining.x !== aim.x || mining.y !== aim.y || mining.z !== aim.z) mining = { x: aim.x, y: aim.y, z: aim.z, p: 0, t: 0 };
  mining.p += dt / Math.max(.05, def.hard) * (player.headUnder ? .45 : 1) * (powers.forca > 0 ? 5 : 1);
  if ((mining.t -= dt) <= 0) { mining.t = .24; Sfx.dig(def.key); burst(aim.x + aim.n[0] * .5, aim.y + aim.n[1] * .5, aim.z + aim.n[2] * .5, aim.b, 2, .6); }
  crack.visible = !def.plant; crack.position.set(aim.x + .5, aim.y + .5, aim.z + .5); crack.material.opacity = mining.p * .38;
  show(mining.p);
  if (mining.p >= 1) { breakBlock(aim.x, aim.y, aim.z, aim.b); mining = null; show(null); }
}
function breakBlock(x, y, z, b) {
  const def = BLOCKS[b], pos = { x: x + .5, y, z: z + .5 };
  burst(x, y, z, b, 18);
  World.setBlock(x, y, z, def.aquatic ? B.agua : 0);
  Sfx.pop(def.key);
  if (!def.aquatic && World.seep(x, y, z) && !warnedWater && y < SEA) { warnedWater = true; toast('Brotou água! Em baixadas, cavando abaixo do nível do lago você chega no lençol freático.', 'info', 5000); }
  if (b === B.fossil) achieve('osso');
  if (World.LOG[b]) fell(x, y, z);
  if (b === B.pedra && y <= GROUND - 8 && Math.random() < .12) give('osso', '+1 osso!');
  if (World.LEAF[b]) { if (Math.random() < .3) spawnItem('graveto', pos.x, y + .3, pos.z, { pickDelay: .3 }); if (b === B.folhas_maca && Math.random() < .35) spawnItem('maca', pos.x, y + .3, pos.z, { pickDelay: .3 }); return; }
  if (b === B.capim) { if (Math.random() < .6) give('capim', '+1 capim'); return; }
  const drop = def.drop === undefined ? def.key : def.drop, n = def.dropN || 1;
  if (!drop) return;
  if (inventory.add(drop, n)) floatText(pos, `+${n} ${itemName(drop).toLowerCase()}`, '#fff'); else spawnItem(drop, pos.x, y + .3, pos.z, { n, pickDelay: .5 });
}
function fell(x, y, z) {
  const blocks = World.fellTree(x, y, z);
  if (!blocks.length) return;
  Sfx.crash(); achieve('arvore');
  let logs = 0;
  blocks.forEach(([bx, by, bz, id], i) => {
    if (World.LOG[id]) logs++;
    else if (Math.random() < .05) spawnItem(id === B.folhas_maca && Math.random() < .5 ? 'maca' : 'graveto', bx + .5, by, bz + .5, { pickDelay: .6 });
    if (i % Math.ceil(blocks.length / 45) === 0) burst(bx, by, bz, id, 4, 1.4);
  });
  if (logs) spawnItem('tronco', x + .5, y + 1, z + .5, { n: logs, pickDelay: .4 });
}

// ---------- usar / colocar / jogar ----------
const overlaps = (x, y, z, e) => x + 1 > e.x - e.hw && x < e.x + e.hw && z + 1 > e.z - e.hw && z < e.z + e.hw && y + 1 > e.y && y < e.y + e.h;
export function useRight(sleep) {
  if (player.downT > 0) return;
  player.swingT = .25;
  if (use) return use.fn();
  if (canSleep()) return sleep();
  const key = hotbar.key;
  if (!key) return;
  if (isBlockKey(key)) return placeBlock(key);
  if (ITEMS[key].power) { if (usePower(ITEMS[key].power)) inventory.take(hotbar.sel); return; }
  if (key === 'kit_casinha') return buildDoghouse();
  if (key === 'graveto' || key === 'osso') return throwSelected(powers.forca > 0 ? 20 : 12);
  startEating();   // comida e água: segure o botão
}
export function startEating() { const key = hotbar.key; if (key && (isEdible(key) || key === 'jarra')) player.eating = { key, p: 0, t: 0 }; }
function placeBlock(key) {
  if (!aim) return;
  let x = aim.x, y = aim.y, z = aim.z;
  if (!BLOCKS[aim.b].plant) { x += aim.n[0]; y += aim.n[1]; z += aim.n[2]; }
  const cur = World.get(x, y, z), id = B[key], def = BLOCKS[id];
  if (!World.inb(x, y, z) || (cur && !BLOCKS[cur].plant && !isWater(cur))) return;
  if (isSolid(id) && (overlaps(x, y, z, player) || overlaps(x, y, z, dog))) return;
  if (def.plant && ![B.grama, B.terra].includes(World.get(x, y - 1, z))) return toast('Plantas só pegam em grama ou terra.', 'info', 2500);
  World.setBlock(x, y, z, id); World.settle(x, y, z);
  inventory.take(hotbar.sel); Sfx.place(key);
  if (key === 'lanterna') achieve('lanterna');
}
export function throwSelected(power) {
  const key = inventory.take(hotbar.sel);
  if (!key) return;
  const d = dir.clone(); d.y = Math.max(d.y, -.2); d.normalize();
  const it = spawnItem(key, player.x + d.x * .5, player.y + eyeH() * .85, player.z + d.z * .5, { vx: d.x * power, vy: d.y * power + 4, vz: d.z * power, byPlayer: true, pickDelay: 1.2 });
  player.yaw = Math.atan2(d.x, d.z);
  Sfx.toss(); dogReactToThrow(it);
}
function buildDoghouse() {
  if (!aim) return toast('Mire no chão onde quer a casinha.', 'info', 2500);
  const bx = aim.x + aim.n[0], by = aim.y + aim.n[1], bz = aim.z + aim.n[2], fx = Math.abs(dir.x) > Math.abs(dir.z) ? Math.sign(dir.x) : 0, fz = fx ? 0 : Math.sign(dir.z) || 1, cells = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy < 3; dy++) {
    const wall = Math.abs(dx) === 1 || Math.abs(dz) === 1, door = dx === -fx && dz === -fz;
    cells.push([bx + dx + fx * 2, by + dy, bz + dz + fz * 2, dy === 2 ? B.telhas : wall ? (door ? 0 : B.tabuas) : dy ? 0 : B.pelucia]);
  }
  if (cells.some(([x, y, z]) => isSolid(World.get(x, y, z)) || !World.inb(x, y, z) || overlaps(x, y, z, player) || overlaps(x, y, z, dog))) return toast('Não cabe aqui: precisa de um espaço livre 3×3×3 à sua frente.', 'info', 3500);
  for (const [x, y, z, b] of cells) if (b) World.setBlock(x, y, z, b);
  inventory.take(hotbar.sel); Sfx.good();
  toast('Casinha construída! 🏠', 'good', 2500); dogSay('Uma casinha nova?! Pra MIM?!');
}
export function eatTick(dt) {
  const p = player, e = p.eating;
  if (!e) return;
  if (!input.rightDown || hotbar.key !== e.key || p.downT > 0) { p.eating = null; return; }
  e.p += dt / 1.1;
  if ((e.t -= dt) <= 0) { e.t = .28; if (e.key === 'jarra') Sfx.drink(); else Sfx.chomp(); }
  if (e.p < 1) return;
  p.eating = null;
  const it = ITEMS[inventory.take(hotbar.sel)];
  if (it.drink) { p.thirst = clamp(p.thirst + it.drink, 0, 100); p.hp = clamp(p.hp + 3, 0, 100); return floatText(p, 'glub glub', '#a8dcf5'); }
  if (it.toxic) {
    p.hp -= it.dmg; p.hurtT = .6; Sfx.bad(); floatText(p, `−${it.dmg}`, '#ff9d92');
    return toast(`Você comeu ${it.name.toLowerCase()}! −${it.dmg} de vida. ${it.fact}`, 'bad', 7000);
  }
  p.hunger = clamp(p.hunger + it.food, 0, 100); p.hp = clamp(p.hp + it.heal, 0, 100); floatText(p, 'nhac nhac', '#b8f0b0');
}
// botão do meio: traz para a mão um bloco igual ao da mira, se houver no inventário
export function pickBlock() {
  if (!aim) return;
  const i = inventory.slots.findIndex(it => it?.key === BLOCKS[aim.b].key);
  if (i < 0) return;
  if (i < 9) select(i); else inventory.move(i, hotbar.sel);
}
export const debugAim = () => ({ aim, use, foe, water, rayO, dir });
