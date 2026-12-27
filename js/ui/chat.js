// Conversa com o cachorro e comandos com barra.
import { $, logMsg, refreshNames } from './hud.js';
import { DogBrain } from '../entities/dogbrain.js';
import { dog, dogSay, dogCommand, dogIdle, teleportDogNear } from '../entities/dog.js';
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
  teleport(p[0]); teleportDogNear(player); dogIdle(); logMsg('sys', p[1]);
}
export function sendChat(text) {
  text = text.trim();
  if (!text) return;
  if (text.startsWith('/')) return runCommand(text.slice(1).trim().toLowerCase());
  logMsg('you', text);
  player.bubble = { text, t: 2.5 + text.length / 30 };
  const r = DogBrain.respond(text, { dogName: dogName(), playerName: save.playerName, coatName: COATS[save.dogSkin.coat].name, hunger: dog.hunger, thirst: dog.thirst, health: dog.health, happy: dog.happy, sick: dog.state === 'sick', learned: save.learned });
  if (r.dogName) save.dogName = r.dogName;
  if (r.playerName) save.playerName = r.playerName;
  if (r.dogName || r.playerName) { refreshNames(); refreshGoal(); }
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
  document.querySelectorAll('[data-say]').forEach(b => b.addEventListener('click', () => { closeChat(); sendChat(b.dataset.say); }));
}
export const chatKey = (k, e) => { if (document.activeElement !== field) return false; if (k === 'escape') { e.preventDefault(); closeChat(); } return true; };
