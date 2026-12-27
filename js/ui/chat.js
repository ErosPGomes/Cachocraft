// Conversa com o cachorro e comandos com barra.
import { $, logMsg, refreshNames } from './hud.js';
import { DogBrain } from '../entities/dogbrain.js';
import { net } from '../net/bus.js';
import { dog, dogSay, dogCommand, dogIdle, teleportDogNear, setBoss, isBoss } from '../entities/dog.js';
import { player, teleport } from '../entities/player.js';
import { save, dogName, learn, SPAWN } from '../shared/state.js';
import { COATS } from '../shared/data.js';
import { PIER, SEA } from '../world/world.js';
import { clamp } from '../shared/math.js';
import { refreshGoal } from '../goals.js';

const field = $('#chatInput');
export const chat = { open: false };
const PLACES = {
  casa: [SPAWN, 'Você voltou para a casinha.'],
  lago: [{ x: PIER.x1 + 1.5, y: SEA + 3, z: 73.5 }, 'Você foi para o píer do lago.'],
};
function runCommand(cmd) {
  const alias = { spawn: 'casa', inicio: 'casa', início: 'casa', home: 'casa', píer: 'lago', pier: 'lago' }, p = PLACES[alias[cmd] || cmd];
  if (!p) return logMsg('sys', 'Comando desconhecido. Disponíveis: /casa e /lago.');
  teleport(p[0]); if (!net.online) dogIdle(); if (!net.host) teleportDogNear(player); else if (isBoss(player)) { teleportDogNear(player); dogIdle(); } logMsg('sys', p[1]);
}
export function sendChat(text, toDog) {
  text = text.trim();
  if (!text) return;
  if (text.startsWith('/')) return runCommand(text.slice(1).trim().toLowerCase());
  logMsg('you', text);
  player.bubble = { text, t: 2.5 + text.length / 30 };
  // na sala, a conversa entre pessoas não vira ordem para o cachorro: ele só atende se for chamado pelo nome ou pelos botões
  const forDog = !net.online || toDog || DogBrain.norm(text).includes(DogBrain.norm(dogName()));
  const mine = forDog && DogBrain.respond(text, brain(save.playerName)).playerName;
  if (mine) { save.playerName = mine; refreshNames(); }
  if (net.guest) return net.send({ t: 'chat', text, dog: forDog });
  net.all({ t: 'chat', id: 0, text });
  if (forDog) { setBoss(player); talkToDog(text); }
}
const brain = name => ({ dogName: dogName(), playerName: name, coatName: COATS[save.dogSkin.coat].name, hunger: dog.hunger, thirst: dog.thirst, health: dog.health, happy: dog.happy, sick: dog.state === 'sick', learned: save.learned });
// Só roda onde o cachorro é simulado. `guest`: nome do convidado que falou.
export function talkToDog(text, guest) {
  const r = DogBrain.respond(text, brain(guest ?? save.playerName));
  if (r.dogName && guest) return setTimeout(() => dogSay('Só o dono da casa pode mudar meu nome!'), 250);
  if (r.dogName) { save.dogName = r.dogName; refreshNames(); refreshGoal(); }
  if (r.learn) learn(r.learn);
  if (r.happy) dog.happy = clamp(dog.happy + r.happy, 0, 100);
  const refusal = r.action && dogCommand(r.action);
  setTimeout(() => dogSay(refusal || r.text), 250);
}
let relock = () => {};
export function openChat(prefix = '') {
  chat.open = true; $('#chat').classList.add('open');
  document.exitPointerLock?.();
  field.value = prefix; field.focus();   // síncrono: adiar o foco perdia as primeiras letras em quadros lentos
}
export function closeChat() { chat.open = false; $('#chat').classList.remove('open'); field.blur(); relock(); }
export function initChat(onClose) {
  relock = onClose;
  $('#chatForm').addEventListener('submit', e => { e.preventDefault(); const v = field.value; field.value = ''; closeChat(); sendChat(v); });
  document.querySelectorAll('[data-say]').forEach(b => b.addEventListener('click', () => { closeChat(); sendChat(b.dataset.say, true); }));
}
export const chatKey = (k, e) => { if (document.activeElement !== field) return false; if (k === 'escape') { e.preventDefault(); closeChat(); } return true; };
