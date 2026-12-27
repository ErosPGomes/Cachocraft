// Ponto de entrada: liga entrada, simulação e desenho. As regras ficam nos módulos; aqui só a ordem do quadro.
import { scene, camera, pipeline, renderer, touchMode, autoTune, quality, applyQuality } from './scene.js';
import * as World from './world/world.js';
import { net } from './net/bus.js';
import { updateNet, askSleep, room } from './net/session.js';
import { initRooms } from './ui/rooms.js';
import { save, writeSave, game, dogName, ROOM } from './shared/state.js';
import { unlockAudio, ambience, Sfx } from './shared/audio.js';
import { clamp } from './shared/math.js';
import { atmo } from './render/atmosphere.js';
import { day, updateSky } from './render/sky.js';
import { updateEffects } from './render/effects.js';
import { bindInput, input, view } from './input.js';
import * as Player from './entities/player.js';
import { dog, dogSay, dogCommand, updateDog, syncDog, teleportDogNear } from './entities/dog.js';
import { ticks, updateTicks, isSafe } from './entities/ticks.js';
import { items, spawnItem, seedItems, updateItems } from './entities/items.js';
import { updateBowls } from './entities/props.js';
import { updateWildlife, lakeLife } from './entities/wildlife.js';
import * as Act from './interact.js';
import { $, toast, logMsg, updateHud, refreshNames, setText } from './ui/hud.js';
import { inventory, hotbar, select, onInventory } from './ui/hotbar.js';
import { modalOpen, openInventory, openWardrobe, closeModals, initPanels } from './ui/panels.js';
import { chat, openChat, initChat, chatKey, sendChat } from './ui/chat.js';
import { powers, updatePowers, usePower } from './powers.js';
import { achieve, refreshGoal } from './goals.js';

const { player } = Player;
const { HOME, VET_DOOR, LAKE, PIER, BIOMES } = World;

// ---------- salvar ----------
let warnedQuota = false;
function persist() {
  save.pos = { x: player.x, y: player.y, z: player.z, yaw: view.yaw };
  const keep = (o, ...k) => Object.fromEntries(k.map(n => [n, o[n]]));
  save.stats = keep(player, 'hp', 'hunger', 'thirst'); save.dogStats = keep(dog, 'health', 'hunger', 'thirst', 'happy');
  if ((!World.storage.save() || !writeSave()) && !warnedQuota) { warnedQuota = true; toast('O navegador não deixou salvar (armazenamento cheio ou bloqueado). O progresso desta sessão pode se perder.', 'bad', 9000); }
}
addEventListener('beforeunload', e => { persist(); if (input.locked) { e.preventDefault(); e.returnValue = ''; } });   // Ctrl+W ao correr não fecha a aba sem querer
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

// ---------- pausa e ponteiro ----------
const paused = () => modalOpen() || !$('#lock').hidden;
const showLock = () => { if (!modalOpen() && !chat.open && !input.locked && !touchMode) $('#lock').hidden = false; };
function relock() {
  unlockAudio();
  if (modalOpen()) return;
  $('#lock').hidden = true;
  if (touchMode) return;
  try { $('#game').requestPointerLock?.()?.catch?.(showLock); } catch { showLock(); }
}
$('#btnPlay').addEventListener('click', e => { e.stopPropagation(); relock(); });
initPanels(relock); initChat(relock); initRooms();

const KEYS = {
  e: openInventory, i: openInventory, tab: openInventory, c: openWardrobe, q: () => Act.throwSelected(6), v: Act.cycleCamera, f5: Act.cycleCamera,
  f: () => Act.drinkLake(game.time), t: () => openChat(), enter: () => openChat(), '/': () => openChat('/'), f1: () => document.body.classList.toggle('nohud'),
};
bindInput({
  active: () => input.locked || (touchMode && !paused() && !chat.open),
  relock: () => { if (!modalOpen()) relock(); },
  pointer: locked => { if (locked) $('#lock').hidden = true; else showLock(); },
  use: () => { input.rightDown = true; Act.useRight(sleep); if (touchMode && !player.eating) input.rightDown = false; },
  eat: () => { Act.startEating(); if (!player.eating) Act.drinkLake(game.time); },
  pick: Act.pickBlock, scroll: d => select(hotbar.sel + d),
  key: k => { if (k >= '1' && k <= '9') select(+k - 1); else KEYS[k]?.(); },
  modalKey: (k, e) => {
    if (chatKey(k, e)) return true;
    if (document.activeElement?.tagName === 'INPUT' && document.activeElement.type !== 'range') return true;
    if (!modalOpen()) return false;
    if (k === 'escape' || (k === 'e' && !$('#inventory').hidden) || (k === 'c' && !$('#wardrobe').hidden)) { e.preventDefault(); closeModals(); }
    return true;
  },
});

// ---------- dormir ----------
let sleepT = 0;
function sleep() {
  if (ticks.some(k => Math.hypot(k.x - player.x, k.z - player.z) < 9) && !isSafe(player)) return toast('Tem carrapato por perto! Espante-os ou acenda uma lanterna antes de dormir.', 'warn', 3500);
  if (net.online) return askSleep();   // na sala, a noite só passa quando todos deitam
  startSleep();
}
function startSleep() { sleepT = 2.4; if (net.guest) return; if (!net.online) teleportDogNear(player); dogCommand('sleep'); }
room.onwake = startSleep;
function sleepTick(dt) {
  if (sleepT <= 0) return;
  const before = sleepT; sleepT -= dt;
  if (before > 1.2 && sleepT <= 1.2) {
    save.dayT = .035;
    player.hp = Math.min(100, player.hp + 40); player.hunger = Math.max(8, player.hunger - 12); player.thirst = Math.max(8, player.thirst - 12); dog.health = Math.min(100, dog.health + 25);
    achieve('dormir');
    setTimeout(() => dogSay('*boceja* Bom dia! Sonhei que corria atrás de um pato.'), 1500);
  }
}

// ---------- simulação ----------
let saveT = 5, slowT = 0, camp = null, biome = 'Campo', lakeNear = 0, booted = false;
function update(dt) {
  game.time += dt;
  updatePowers(dt);
  Player.updatePlayer(dt);
  updateDog(dt);
  updateTicks(dt, game.time);
  updateItems(dt, game.time, player);
  updateWildlife(dt, game.time, player, dog);
  updateEffects(dt, game.time, player, day.night, (x, z) => World.topSolid(Math.floor(x), Math.floor(z)));
  Act.updateCamera(dt);
  Act.updateAim(false);
  Act.eatTick(dt); Act.mineTick(dt); sleepTick(dt);
  updateBowls(); Act.refreshHand();
  World.flush();
  if ((slowT -= dt) <= 0) {   // consultas caras de baixa frequência
    slowT = .5;
    const c = World.column(Math.floor(player.x), Math.floor(player.z), {});
    biome = c.lake > 0 ? 'Lago' : World.lightAt(player.x, player.y + 1, player.z).sky < .3 ? 'Caverna' : BIOMES[c.biome];
    lakeNear = 0;
    for (const r of [3, 8, 15]) for (let a = 0; a < 6; a++) if (!lakeNear && World.isWater(World.get(Math.floor(player.x + Math.cos(a) * r), World.SEA, Math.floor(player.z + Math.sin(a) * r)))) lakeNear = 1 - r / 20;
    camp = World.nearestCamp(player.x, player.z);
    if (camp && Math.hypot(camp.x - player.x, camp.z - player.z) < 7) achieve('acampamento');
  }
  if ((saveT -= dt) <= 0) { saveT = 5; persist(); }
}
const targets = () => {
  const t = [{ id: 'casa', icon: '🏠', x: HOME.x, z: HOME.z }, { id: 'lago', icon: '🌊', x: PIER.x0, z: 73 }, { id: 'vet', icon: '➕', x: VET_DOOR.x, z: VET_DOOR.z }];
  if (camp && save.goals.length >= 3) t.push({ id: 'acampamento', icon: '⛺', x: camp.x, z: camp.z });
  for (const e of net.players) if (e.tgt) t.push({ id: 'p' + e.id + '-', icon: '🙂', x: e.x, z: e.z });
  return t;
};
function present(dt) {
  if (dt) { Player.syncPlayer(dt); syncDog(dt); }
  else Act.updateCamera(1 / 60);
  const under = Act.cameraUnder(), skyL = World.lightAt(player.x, player.y + 1, player.z).sky;
  atmo.uUnder.value = under ? 1 : 0;
  updateSky(dt, save, player, camera, skyL);
  pipeline.fx.hurt += ((player.hurtT > 0 ? 1 : 0) - pipeline.fx.hurt) * .2;
  pipeline.fx.down += ((player.downT > 0 || sleepT > .4 ? 1 : 0) - pipeline.fx.down) * .08;
  ambience({ dt, dayK: day.k, night: day.night, lake: lakeNear, height: player.y, under, cave: clamp(1 - skyL * 1.6, 0, 1) });
  updateHud(dt, { cam: camera, player, dog, playerVisible: Act.playerVisible, human: save.playerSkin.body === 'humano', prompt: paused() ? null : Act.prompt(), yaw: view.yaw, targets: targets(), hour: day.hour, night: day.night, biome });
  pipeline.render(scene, lakeNear > 0 || camera.position.y > World.SEA + 6 || Math.hypot(camera.position.x - LAKE.x, camera.position.z - LAKE.z) < 130);
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last, dt = Math.min(.05, ms / 1000);
  last = now;
  World.stream(player.x, player.z, net.host ? net.players.filter(e => e.tgt) : []);
  const ready = World.ready(player.x, player.z);   // espera o chão existir antes de simular (início e teletransporte)
  $('#loading').hidden = ready;
  if (!ready && !booted) return;
  if (ROOM && !room.joined && !booted) return;   // convidado: espera o mundo do dono chegar
  if (!booted) boot();
  const run = ready && (!paused() || net.online);   // com amigos o mundo não para quando alguém abre o menu
  if (run) { update(dt); if (!document.hidden && autoTune(ms)) toast(`Gráficos reduzidos para "${quality.key}" para manter a fluidez. Dá para mudar em "?".`, 'info', 5000); }
  updateNet(dt);   // mesmo carregando terreno: ficar mudo faria o outro lado achar que a conexão caiu
  present(run ? dt : 0);
}
// Aba em segundo plano: o navegador pausa requestAnimationFrame. Na sala, um relógio em worker mantém o mundo andando para os outros.
let bg = null;
document.addEventListener('visibilitychange', () => {
  bg?.terminate(); bg = null;
  if (!document.hidden || !net.online || !booted) return;
  bg = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
  bg.onmessage = () => { World.stream(player.x, player.z, net.host ? net.players.filter(e => e.tgt) : []); if (World.ready(player.x, player.z)) { update(.05); updateNet(.05); Player.syncPlayer(.05); syncDog(.05); } };
});
function boot() {
  booted = true;
  if (!ROOM) { teleportDogNear(player); seedItems(!save.goals.includes('poder')); } Player.buildPlayerModel(); refreshNames(); refreshGoal(); select(0, false);
  if (World.boxHits(player.x, player.y, player.z, player.hw, player.h)) player.y = World.topSolid(Math.floor(player.x), Math.floor(player.z)) + 1;
  if (World.migrated) toast('Seu mundo antigo foi trazido para o novo mundo infinito. O save original continua guardado.', 'good', 8000);
  logMsg('sys', `${dogName()} está te esperando! Aperte T ou Enter para conversar: "oi", "senta", "busca" ou "posso te dar chocolate?"`);
  document.body.classList.add('ready');
}
document.addEventListener('world-error', e => { $('#loading').hidden = false; setText($('#loadingText'), `Não deu para gerar o mundo (${e.detail || 'erro no worker'}). Recarregue a página.`); });
requestAnimationFrame(frame);
onInventory(() => { if (booted) Act.refreshHand(); });

// Ganchos de depuração e dos testes automatizados.
window.__cachocraft = { World, player, dog, save, input, view, camera, renderer, scene, items, ticks, inventory, hotbar, select, sendChat, spawnItem, day, lakeLife, Act, applyQuality, sleep, net, room, Sfx, game, powers, usePower,
  get ready() { return booted && World.ready(player.x, player.z); },
  step(n = 60, dt = 1 / 60) { for (let i = 0; i < n; i++) { World.stream(player.x, player.z); update(dt); updateSky(dt, save, player, camera, 1); Player.syncPlayer(dt); syncDog(dt); } } };
