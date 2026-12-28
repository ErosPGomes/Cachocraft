// Paçoca: máquina de estados, necessidades, truques, busca (inclusive na água) e defesa contra carrapatos.
import { scene } from '../scene.js';
import * as World from '../world/world.js';
import { SEA } from '../world/world.js';
import { GROUND } from '../world/worldgen.js';
import { makeDog } from '../models/dog.js';
import { itemKey } from '../net/protocol.js';
import { itemModel } from '../models/items.js';
import { ITEMS, isEdible } from '../shared/data.js';
import { save, game, dogName, learned, learn, SPAWN } from '../shared/state.js';
import { clamp, lerp, lerpAngle, rand, pick, dist2 } from '../shared/math.js';
import { Sfx } from '../shared/audio.js';
import { heart, splash, ripple, droplets } from '../render/effects.js';
import { items, spawnItem, removeItemEntity } from './items.js';
import { foodBowl, waterBowl } from './props.js';
import { player as me } from './player.js';
import { net } from '../net/bus.js';
import { ticks, hitTick } from './ticks.js';
import { view } from '../input.js';
import { toast as localToast, addCoins as localCoins, floatText, logMsg } from '../ui/hud.js';
import { achieve as localAchieve } from '../goals.js';

// `player` é quem o cachorro está acompanhando: o último que o chamou, fez carinho ou jogou algo para ele.
// Definido no primeiro quadro: na carga dos módulos (importação circular) `me` ainda não existe.
let player = null, notify = null;
export const setBoss = e => { player = e; };
export const isBoss = e => player === e;
export const releaseBoss = e => { if (player === e) { player = me; if (dog.state === 'come' || dog.state === 'fetchBack') dogIdle(); } };
export const setNotify = fn => { notify = fn; };
const toast = (...a) => { localToast(...a); notify?.(...a); };
// recompensas vão para quem interagiu
const addCoins = (n, at) => { if (player === me) localCoins(n, at); else net.to(player.id, { t: 'reward', n }); };
const achieve = id => { if (player === me) localAchieve(id); else net.to(player.id, { t: 'reward', goal: id }); };

export const dog = {
  x: (save.pos?.x ?? SPAWN.x) - 1.6, y: save.pos?.y ?? GROUND, z: (save.pos?.z ?? SPAWN.z) - .6, vx: 0, vy: 0, vz: 0, hw: .26, h: .8, yaw: 0, onGround: false,
  state: 'idle', mode: 'free', poseName: 'stand', timer: 0, target: null, held: null, eating: null,
  health: 100, hunger: 80, thirst: 80, happy: 70, poisonT: 0, bubble: null,
  wanderT: 1, sniffT: 25, lastObey: -99, lastPet: -99, sickWarned: false, hop: 0, moving: false, speed: 0, stuckT: 0, sub: 0, surf: null, wetT: 0, wantJump: false, biteCd: 0, ...(save.dogStats || {}),
};
export const dogModel = makeDog(save.dogSkin, .9);
scene.add(dogModel.root);

export function dogSay(text, log = true) {
  if (!text) return;
  dog.bubble = { text, t: 2.8 + text.length / 22 };
  if (net.host) net.all({ t: 'say', text, log });
  if (log) logMsg('dog', text);
}
export function dogIdle() { dog.state = 'idle'; dog.target = null; }
function setPose(name, dur) { dog.state = 'pose'; dog.poseName = name; dog.timer = dur; dog.target = null; }
export const dogBusy = () => ['eating', 'bowlUse', 'sick'].includes(dog.state);
const drop = (key, extra) => spawnItem(key, dog.x + Math.sin(dog.yaw) * .6, dog.y + .3, dog.z + Math.cos(dog.yaw) * .6, extra);
export function setDogHeld(key) { dog.held = key; dogModel.setHeld(key ? itemModel(key) : null); }

export function teleportDogNear(e) {
  if (net.guest) return net.send({ t: 'act', a: 'near' });
  Object.assign(dog, { vx: 0, vy: 0, vz: 0, stuckT: 0 });
  for (let i = 0; i < 16; i++) {
    const a = rand(0, Math.PI * 2), x = e.x + Math.cos(a) * 1.5, z = e.z + Math.sin(a) * 1.5;
    for (const y of [e.y, e.y + 1, e.y - 1]) if (!World.boxHits(x, y, z, dog.hw, dog.h) && World.boxHits(x, y - .6, z, dog.hw, .5)) { Object.assign(dog, { x, y, z }); return; }
  }
  Object.assign(dog, { x: e.x, y: e.y, z: e.z });
}
// Vai até (tx, tz) pulando degraus e nadando quando precisa. Retorna true ao chegar.
function moveTo(tx, tz, speed, arrive) {
  const dx = tx - dog.x, dz = tz - dog.z, d = Math.hypot(dx, dz);
  if (d <= arrive) return true;
  const sp = dog.inWater ? Math.min(3.2, speed * .6) : speed;
  dog.vx = dx / d * sp; dog.vz = dz / d * sp;
  dog.yaw = Math.atan2(dx, dz);
  dog.moving = true; dog.speed = sp;
  if (dog.wantJump && dog.onGround) { dog.vy = 8.5; dog.wantJump = false; }
  return false;
}
const facePlayer = () => { dog.yaw = Math.atan2(player.x - dog.x, player.z - dog.z); };

// ---------- interações ----------
export function dogReactToThrow(it) {
  if (!it) return;   // convidado: a reação acontece no dono da sala
  if (dogBusy() || dog.state === 'fetchBack') return;
  if (dog.mode === 'stay') { if (it.key === 'graveto') dogSay('*treme de vontade* ...mas você mandou eu ficar!'); return; }
  if (dog.state === 'pose' && dog.poseName === 'sleep') return dogSay('*ronc* ...zzz', false);
  if (it.key === 'graveto' || it.key === 'osso') {
    dog.state = 'fetchGo'; dog.target = it;
    return dogSay(pick(['GRAVETO! *dispara*', 'Eu pego! Eu pego!', '*sai em disparada*']), false);
  }
  if (!isEdible(it.key)) return;
  const food = ITEMS[it.key];
  if (food.toxic && learned(it.key)) return dogSay(`*cheira de longe* ${food.name}? Você me ensinou que isso faz mal. Não vou!`);
  dog.state = 'eatGo'; dog.target = it;
  dogSay('Comida voando?! É pra mim?!', false);
  if (food.toxic) toast(`${dogName()} está correndo atrás de ${food.name.toLowerCase()}! Diga "larga!" ou "não!" (Enter abre o chat).`, 'warn', 6000);
}
function dropIt() {
  const d = dog, n = dogName();
  const teach = (id, coins, msg) => { addCoins(coins, d); toast(`${msg} ${ITEMS[id].fact}`, 'good', 6500); learn(id); };
  if (d.state === 'eating' && d.eating) {
    const id = d.eating.id, food = ITEMS[id];
    drop(id, { ignoreUntil: game.time + 30, pickDelay: .5 });
    d.eating = null; dogIdle();
    if (!food.toxic) return 'Tá bom… larguei. *olhar de pidão*';
    teach(id, 3, `Boa! Você impediu ${n} de comer ${food.name.toLowerCase()}.`);
    return `*cospe* Tá bom... ${food.name}? Entendi, faz mal. Vou lembrar!`;
  }
  if (d.state === 'eatGo' && d.target) {
    const id = d.target.key, food = ITEMS[id];
    d.target.ignoreUntil = game.time + 30; dogIdle();
    if (!food.toxic) return 'Ok, ok, não vou comer...';
    teach(id, 2, `Boa! ${n} deixou ${food.name.toLowerCase()} pra lá.`);
    return `Ok, não vou comer! ${food.name} faz mal, né? Vou lembrar.`;
  }
  if (d.held) { drop(d.held, { pickDelay: .3 }); setDogHeld(null); dogIdle(); return '*solta o graveto* Pronto! Joga de novo?'; }
  return 'Larguei o quê? Não tô com nada na boca!';
}
const TRICKS = new Set(['sit', 'lie', 'roll', 'paw', 'come', 'bark', 'jump', 'fetch']);
export function dogCommand(a) {
  if (net.guest) return null;
  const d = dog;
  if (a === 'drop') return dropIt();
  if (d.state === 'sick') return '*ganido* Tô doente… me leva no veterinário? É o prédio branco com a cruz vermelha.';
  if (d.state === 'eating') return '*continua mastigando* Hmpf… só um segundo…';
  if (d.state === 'bowlUse') return '*com a cara no potinho* Já vou!';
  if (d.state === 'fetchBack' && a !== 'fetch') return '*com o graveto na boca* Mmmf! Já tô levando!';
  switch (a) {
    case 'sit': facePlayer(); setPose('sit', 6); break;
    case 'lie': setPose('lie', 7); break;
    case 'roll': setPose('roll', 1.4); break;
    case 'paw': facePlayer(); setPose('paw', 2.5); break;
    case 'jump': setPose('jump', 1.2); break;
    case 'sleep': setPose('sleep', 14); break;
    case 'bark': Sfx.bark(); setPose('jump', .4); break;
    case 'come': if (d.mode === 'stay') d.mode = 'free'; d.state = 'come'; break;
    case 'stay': d.mode = 'stay'; dogIdle(); break;
    case 'follow': d.mode = 'follow'; dogIdle(); break;
    case 'free': d.mode = 'free'; dogIdle(); break;
    case 'fetch': {
      const s = items.filter(i => i.key === 'graveto' || i.key === 'osso').sort((x, y) => dist2(x, d) - dist2(y, d))[0];
      if (!s || dist2(s, d) > 30) return 'Cadê o graveto? Joga um pra mim! (clique direito com o graveto na barra)';
      if (d.mode === 'stay') d.mode = 'free';
      d.state = 'fetchGo'; d.target = s;
    }
  }
  d.happy = clamp(d.happy + 3, 0, 100);
  if (TRICKS.has(a) && game.time - d.lastObey > 12) { d.lastObey = game.time; addCoins(1, d); }
  return null;
}
export function petDog() {
  if (net.guest) { heart(dog); localAchieve('carinho'); return net.send({ t: 'act', a: 'pet' }); }
  const d = dog;
  if (d.state === 'pose' && d.poseName === 'sleep') { dogIdle(); dogSay('*boceja* Hmm? Ah, é você! Carinho?'); }
  d.happy = clamp(d.happy + 10, 0, 100);
  facePlayer(); heart(d); achieve('carinho');
  if (!dogBusy() && d.state !== 'fetchGo' && d.state !== 'eatGo') setPose('sit', 1.6);
  if (game.time - d.lastPet > 15) { d.lastPet = game.time; addCoins(1, d); }
  dogSay(pick(['*fecha os olhinhos* Aaah, aí mesmo...', 'Atrás da orelha! ATRÁS DA ORELHA!', '*perna de trás chuta sozinha*', '*encosta em você* Melhor amigo.', 'Mais! Mais um pouquinho!']), false);
}
// Retorna true se o cachorro aceitou (o chamador consome o item).
export function offerToDog(key) {
  if (net.guest) { net.send({ t: 'act', a: 'feed', key }); return true; }   // se ele recusar, o dono devolve o item
  const food = ITEMS[key], d = dog;
  if (d.state === 'sick' && food.toxic) { dogSay('*vira o focinho* Já tô mal... não quero isso.'); return false; }
  if (food.toxic && learned(key)) { d.happy = clamp(d.happy + 2, 0, 100); dogSay(`*cheira* ${food.name}... Você me ensinou que faz mal. Não vou comer, mas obrigado por pensar em mim!`); return false; }
  if (dogBusy()) { dogSay('Agora não, tô ocupado!'); return false; }
  startEating(key);
  if (food.toxic) toast(`${dogName()} confiou em você e está comendo ${food.name.toLowerCase()}! Rápido: diga "larga!" (Enter)`, 'warn', 6000);
  return true;
}
function startEating(id) {
  dog.eating = { id, t: 2.6 }; dog.state = 'eating'; dog.target = null;
  dogSay('*nhac nhac nhac*', false); Sfx.chomp();
}
function finishEating() {
  const d = dog, id = d.eating.id, food = ITEMS[id];
  d.eating = null; dogIdle();
  if (food.toxic) {
    d.health = clamp(d.health - food.dmg, 1, 100); d.poisonT = 25; d.happy = clamp(d.happy - 10, 0, 100);
    Sfx.bad(); floatText(d, `−${food.dmg}`, '#ff9d92');
    toast(`${dogName()} comeu ${food.name.toLowerCase()}! −${food.dmg} de saúde. ${food.fact}`, 'bad', 7500);
    return dogSay('*ganido* Ai... minha barriga... não tô me sentindo bem.');
  }
  d.hunger = clamp(d.hunger + food.food, 0, 100); d.health = clamp(d.health + food.heal, 0, 100); d.happy = clamp(d.happy + 6, 0, 100);
  dogSay(pick(['Delícia!', 'Hmm, que bom! Obrigado!', '*lambe o focinho* Tem mais?']), false);
}

// ---------- decisões ----------
// Margem mais próxima: procura em anéis, então para no primeiro raio com água.
function nearestWater(x, z, max) {
  for (let r = 1; r <= max; r += 1.5) for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.283, wx = x + Math.cos(a) * r, wz = z + Math.sin(a) * r;
    if (World.isWater(World.get(Math.floor(wx), SEA, Math.floor(wz)))) return { x: wx, z: wz };
  }
  return null;
}
function needs(dt) {
  const d = dog;
  // só volta aos potinhos se você estiver por perto: num passeio (ex.: até o veterinário), ele fica com você
  const bowls = d.mode !== 'follow' && dist2(d, foodBowl) < 40 && dist2(player, foodBowl) < 14;
  if (bowls && d.hunger < 45 && foodBowl.level > .05) { d.state = 'bowlGo'; d.target = foodBowl; return true; }
  if (bowls && d.thirst < 45 && waterBowl.level > .05) { d.state = 'bowlGo'; d.target = waterBowl; return true; }
  if (d.mode !== 'follow' && dist2(d, player) < 14 && d.thirst < 40 && (d.lookWater = (d.lookWater || 0) - dt) <= 0) {
    d.lookWater = 4;
    const w = nearestWater(d.x, d.z, 22);
    if (w) { d.state = 'lakeGo'; d.target = w; return true; }
  }
  return false;
}
function think(dt) {
  const d = dog;
  if (d.mode === 'stay' || needs(dt)) return;
  if (d.mode !== 'follow' && dist2(d, player) < 8 && (d.sniffT -= dt) <= 0) {
    d.sniffT = rand(9, 16);
    const near = d.hunger < 80 && items.filter(it => isEdible(it.key) && it.rest && it.ignoreUntil < game.time && dist2(it, d) < 9 && Math.abs(it.y - d.y) < 3 && !(ITEMS[it.key].toxic && learned(it.key))).sort((a, b) => dist2(a, d) - dist2(b, d))[0];
    if (near) {
      const food = ITEMS[near.key];
      d.state = 'eatGo'; d.target = near;
      dogSay(`*fareja* Hmm... cheiro de ${food.name.toLowerCase()}...`, false);
      if (food.toxic) toast(`${dogName()} farejou ${food.name.toLowerCase()} e está indo comer! Diga "não!" ou "larga!" (Enter)`, 'warn', 6000);
      return;
    }
  }
  const dp = dist2(d, player);
  // na água, só quer voltar para perto de você (ou para a margem)
  if (dp > 5.5) d.catching = true; else if (dp < 3) d.catching = false;
  if (d.mode === 'follow' || d.inWater || d.catching) {
    if (dp > 2.6) moveTo(player.x - Math.sin(player.yaw) * 1.4, player.z - Math.cos(player.yaw) * 1.4, dp > 7 ? 7.4 : 4.5, 1);
    return;
  }
  if ((d.wanderT -= dt) <= 0) {
    d.wanderT = rand(2, 6);
    const t = { x: player.x + rand(-6, 6), z: player.z + rand(-6, 6) };
    if (Math.random() < .6 && !World.isWater(World.get(Math.floor(t.x), SEA, Math.floor(t.z)))) { d.state = 'wander'; d.target = t; }
  }
}
const NO_CHASE = new Set(['sick', 'eating', 'bowlUse', 'fetchBack', 'chaseTick']), NO_SICK = new Set(['sick', 'eating', 'bowlGo', 'bowlUse', 'lakeGo']);
const STATES = {
  idle: think,
  chaseTick(dt) {
    const d = dog, k = d.target;
    if (!ticks.includes(k) || dist2(k, d) > 12) return dogIdle();
    if (moveTo(k.x, k.z, 6.5, .6) && (d.biteCd -= dt) <= 0) {
      d.biteCd = .6;
      if (hitTick(k, d)) { dogSay('Pegueeei! Ninguém mexe com a minha família!', false); d.happy = clamp(d.happy + 8, 0, 100); dogIdle(); }
    }
  },
  // doente ele fica deitado, mas levanta e vai devagar atrás de você: é assim que chega ao veterinário
  sick() {
    const d = dog, dp = dist2(d, player);
    if (d.health >= 35) { d.sickWarned = false; return dogIdle(); }
    if (dp > 3.2) d.limping = true; else if (dp < 2) d.limping = false;
    if (d.limping) moveTo(player.x, player.z, dp > 7 ? 5 : 3.2, 1.6);
  },
  wander(dt) { if (dist2(dog, player) > 9) return dogIdle(); if (moveTo(dog.target.x, dog.target.z, 2.4, .4)) dogIdle(); needs(dt); },
  come() { if (moveTo(player.x + Math.sin(player === me ? view.yaw : player.yaw) * 1.3, player.z + Math.cos(player === me ? view.yaw : player.yaw) * 1.3, 7, .6)) { facePlayer(); if (dog.inWater) dogIdle(); else setPose('sit', 3); } },
  fetchGo() {
    const d = dog, it = d.target;
    if (!items.includes(it)) return dogIdle();
    if (moveTo(it.x, it.z, 7.6, .55) && it.rest) { removeItemEntity(it); setDogHeld(it.key); d.state = 'fetchBack'; }
  },
  fetchBack() {
    const d = dog;
    if (!moveTo(player.x, player.z, 7, 1.3)) return;
    spawnItem(d.held, d.x, d.y + .3, d.z, { pickDelay: .2 }); setDogHeld(null);
    d.happy = clamp(d.happy + 15, 0, 100); facePlayer(); heart(d, 2); addCoins(2, d); setPose('jump', .8); achieve('graveto');
    dogSay(d.wetT > 2 ? pick(['Trouxe! Tava na água e eu fui MESMO ASSIM!', '*pinga tudo* De novo! No lago de novo!']) : pick(['Trouxe! De novo! DE NOVO!', '*solta o graveto e encara* Joga!', 'Peguei! Sou rápido, né?']), false);
  },
  eatGo() {
    const it = dog.target;
    if (!items.includes(it)) return dogIdle();
    if (moveTo(it.x, it.z, it.byPlayer ? 6 : 3.4, .5) && it.rest) { removeItemEntity(it); startEating(it.key); }
  },
  eating(dt) { if ((dog.eating.t -= dt) <= 0) finishEating(); },
  bowlGo() {
    const d = dog, b = d.target;
    if (b.level <= .05 || dist2(player, b) > 14) return dogIdle();   // você foi embora: larga o potinho e vai junto
    if (moveTo(b.x, b.z + .62, 4, .22)) { d.yaw = Math.PI; d.state = 'bowlUse'; d.timer = 2.5; if (b.kind === 'food') Sfx.chomp(); else Sfx.drink(); }
  },
  bowlUse(dt) {
    const d = dog, b = d.target;
    if ((d.timer -= dt) > 0) return;
    if (b.lake) { d.thirst = clamp(d.thirst + 55, 0, 100); dogSay('*slurp slurp* Água do lago! Tem gosto de aventura.', false); }
    else if (b.kind === 'food') { d.hunger = clamp(d.hunger + 55 * b.level, 0, 100); d.health = clamp(d.health + 8, 0, 100); dogSay('Ração de osso e palha é a melhor! *arroto*', false); }
    else { d.thirst = clamp(d.thirst + 60 * b.level, 0, 100); dogSay('*slurp slurp* Ahhh, que água boa!', false); }
    if (!b.lake) b.level = 0;
    d.happy = clamp(d.happy + 5, 0, 100); dogIdle();
  },
  lakeGo() {
    const d = dog;
    if (dist2(player, d) > 14) return dogIdle();
    if (d.sub > .08 || moveTo(d.target.x, d.target.z, 4, .5)) { d.yaw = Math.atan2(d.target.x - d.x, d.target.z - d.z); d.state = 'bowlUse'; d.timer = 2.5; d.target = { lake: true }; Sfx.drink(); }
  },
  pose(dt) {
    const d = dog;
    if (d.poseName === 'jump') d.hop = Math.abs(Math.sin(game.time * 9)) * .3;
    if (d.poseName === 'sleep') d.happy = clamp(d.happy + dt * .5, 0, 100);
    if ((d.timer -= dt) <= 0) dogIdle();
  },
};
export function healDog(e) {
  if (net.guest) return net.send({ t: 'act', a: 'vet' });
  Object.assign(dog, { health: 100, poisonT: 0, hunger: Math.max(dog.hunger, 60), thirst: Math.max(dog.thirst, 60), sickWarned: false });
  if (dog.state === 'sick') dogIdle();
  teleportDogNear(e);
  dogSay('O doutor me deu um petisco! Tô novinho em folha!');
}
const NUMS = ['x', 'y', 'z', 'yaw', 'speed', 'hop', 'health', 'hunger', 'thirst', 'happy', 'wetT', 'shakeT'], WORDS = ['state', 'mode', 'poseName', 'held'];
export const snapshot = () => [...NUMS.map(k => Math.round((dog[k] || 0) * 100) / 100), ...WORDS.map(k => dog[k]), dog.moving ? 1 : 0, dog.inWater ? 1 : 0];
let goal = null;
export function syncFromHost(a) {
  if (!Array.isArray(a) || !a.slice(0, NUMS.length).every(Number.isFinite)) return;
  const s = Object.fromEntries(NUMS.map((k, i) => [k, a[i]])), w = WORDS.map((_, i) => a[NUMS.length + i]);
  goal = { x: s.x, y: s.y, z: s.z };
  if (Math.hypot(s.x - dog.x, s.y - dog.y, s.z - dog.z) < 8) { delete s.x; delete s.y; delete s.z; }
  if (Object.hasOwn(STATES, w[0])) dog.state = w[0];
  if (w[3] !== dog.held) setDogHeld(itemKey(w[3]));
  Object.assign(dog, s, { mode: String(w[1]), poseName: String(w[2]), moving: !!a[16], inWater: !!a[17], sub: a[17] ? .7 : 0 });
}
export function updateDog(dt) {
  player ||= me;
  if (net.guest) {
    if (dog.bubble && (dog.bubble.t -= dt) <= 0) dog.bubble = null;
    if (goal) { const k = 1 - Math.exp(-dt * 12); dog.x = lerp(dog.x, goal.x, k); dog.y = lerp(dog.y, goal.y, k); dog.z = lerp(dog.z, goal.z, k); }
    return;
  }
  const d = dog;
  d.moving = false; d.speed = 0; d.hop = 0; d.vx = d.vz = 0;
  d.hunger = clamp(d.hunger - dt * .16, 0, 100); d.thirst = clamp(d.thirst - dt * .22, 0, 100); d.happy = clamp(d.happy - dt * .1, 0, 100);
  d.poisonT -= dt;
  if (d.hunger <= 0 || d.thirst <= 0) d.health -= dt * .8;
  else if (d.hunger > 50 && d.thirst > 50 && d.poisonT <= 0) d.health += dt * .4;
  d.health = clamp(d.health, 1, 100);
  if (d.bubble && (d.bubble.t -= dt) <= 0) d.bubble = null;

  if (d.health < 20 && !NO_SICK.has(d.state)) {
    d.state = 'sick'; d.target = null;
    if (d.held) setDogHeld(null);
    if (!d.sickWarned) {
      d.sickWarned = true;
      dogSay('*ganido* Não tô bem... me leva no veterinário?');
      toast(`${dogName()} está doente! Leve ao veterinário: siga a cruz na bússola.`, 'bad', 7000);
    }
  }
  if (ticks.length && !NO_CHASE.has(d.state) && d.mode !== 'stay') {
    const k = ticks.find(t => dist2(t, d) < 7);
    if (k) { d.state = 'chaseTick'; d.target = k; Sfx.bark(); dogSay('AU AU AU! Sai daqui, carrapato!', false); }
  }
  STATES[d.state](dt);

  const surf0 = d.surf, fall = -d.vy;
  if (d.inWater) {
    d.vy -= 1.5 * dt; World.buoyancy(d, dt, .62);
    if (d.moving && d.hitWall) d.vy = 10.6;
  } else d.vy -= 26 * dt;
  // você e ele não ocupam o mesmo lugar
  const sx = d.x - player.x, sz = d.z - player.z, sd = Math.hypot(sx, sz);
  if (sd < .62 && sd > .01 && Math.abs(d.y - player.y) < .8) { d.vx += sx / sd * 2.5; d.vz += sz / sd * 2.5; }
  d.face = dogModel.root.rotation.y; d.probes = [{ d: dogModel.nose - .24, r: .24 }, { d: -(dogModel.nose - .48), r: .2 }];
  const px = d.x, pz = d.z;
  World.moveBody(d, dt);
  if (surf0 === null && d.surf !== null && fall > 3) { splash(d.x, d.surf, d.z, .7); Sfx.splash(.6); }
  if (d.inWater) { d.wetT = 9; if (d.moving && (d.wake = (d.wake || 0) - dt) < 0) { d.wake = .55; ripple(d.x, d.z, .45); } }
  else d.wetT -= dt;
  // sacode a água do pelo depois de sair do lago
  if (d.sub === 0 && d.wetT > 3 && d.wetT < 8.2 && !d.moving) { d.wetT = 2.6; d.shakeT = .95; Sfx.shake(); }
  if ((d.shakeT = (d.shakeT || 0) - dt) > 0) droplets(d.x, d.y + .45, d.z, 4);
  if (d.moving && d.hitWall && d.onGround) d.wantJump = true;
  const moved = Math.hypot(d.x - px, d.z - pz);
  d.stuckT = d.moving && moved < dt * .5 ? d.stuckT + dt : 0;
  if (d.y < -5 || (d.mode !== 'stay' && (d.stuckT > 2.5 || dist2(d, player) > 38))) { teleportDogNear(player); if (d.state === 'wander' || d.state === 'lakeGo') dogIdle(); }
}
function pose() {
  const d = dog;
  if (d.inWater) return 'swim';
  if (d.shakeT > 0) return 'shake';
  if (d.state === 'pose') return d.poseName === 'jump' ? 'stand' : d.poseName;
  if (d.state === 'sick') return d.moving ? 'stand' : 'sick';
  return d.state === 'idle' && d.mode === 'stay' ? 'sit' : 'stand';
}
export function syncDog(dt) {
  const d = dog, m = dogModel, li = World.lightAt(d.x, d.y + .5, d.z), k = Math.min(1, dt * 6);
  m.light.value.set(lerp(m.light.value.x, li.sky, k), lerp(m.light.value.y, li.lamp, k), d.sub > 0 ? 1 : 0);
  m.wet.value = clamp(d.wetT / 6, 0, 1);
  m.root.position.set(d.x, d.y, d.z);
  m.root.rotation.y = lerpAngle(m.root.rotation.y, d.yaw, Math.min(1, dt * 10));
  m.animate(dt, { moving: d.moving, speed: d.speed, pose: pose(), hop: d.hop, eat: d.state === 'eating' || d.state === 'bowlUse', pant: d.speed > 5 || d.happy > 80, wag: d.happy > 60 ? 15 : d.happy > 30 ? 9 : 3 });
}
