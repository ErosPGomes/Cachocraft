// HUD: barras, avisos, balões, bússola e objetivo atual. Só escreve no DOM quando o valor muda.
import * as THREE from '../vendor/three.module.min.js';
import { save, dogName } from '../shared/state.js';
import { clamp } from '../shared/math.js';
import { Sfx } from '../shared/audio.js';

export const $ = s => document.querySelector(s);
const el = (cls, parent) => { const d = document.createElement('div'); d.className = cls; parent?.append(d); return d; };
export const setText = (node, t) => { if (node.textContent !== t) node.textContent = t; };

export function toast(msg, type = 'info', ms = 5000) {
  const box = $('#toasts');
  if (box.firstChild?.textContent === msg) return;   // não empilha o mesmo aviso
  const t = el(`toast ${type}`); t.textContent = msg; box.prepend(t);
  while (box.children.length > 3) box.lastChild.remove();
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, ms);
}
const floaters = [];
export function floatText(pos, text, color = '#fff') {
  const e = el('floater', $('#labels')); e.textContent = text; e.style.color = color;
  floaters.push({ el: e, x: pos.x, y: pos.y + 1.2, z: pos.z, life: 1.4 });
}
export function addCoins(n, pos) {
  save.coins = Math.max(0, save.coins + n);
  if (n > 0) { Sfx.coin(); if (pos) floatText(pos, `+${n} ossinho${n > 1 ? 's' : ''}`, '#ffd873'); }
  setText($('#coins'), String(save.coins));
}
export function logMsg(who, text, from) {
  const log = $('#chatLog'), e = el(`msg ${who}`), name = from || (who === 'you' ? (save.playerName || 'Você') : who === 'dog' ? dogName() : '');
  if (name) { const b = document.createElement('b'); b.textContent = name + ': '; e.append(b); }
  e.append(text); log.append(e);
  while (log.children.length > 40) log.firstChild.remove();
  log.scrollTop = log.scrollHeight; e.dataset.t = performance.now();
}
export function showGoal(text, done, total) { $('#goal').hidden = !text; if (text) { setText($('#goalText'), text); setText($('#goalN'), `${done}/${total}`); } }
export function refreshNames() {
  document.querySelectorAll('[data-dogname]').forEach(e => { e.textContent = dogName(); });
  setText($('#coins'), String(save.coins));
  $('#chatInput').placeholder = `Fale com ${dogName()}… (Enter envia, Esc fecha)`;
}

const bars = {};
document.querySelectorAll('[data-bar]').forEach(e => { bars[e.dataset.bar] = { el: e, i: e.querySelector('i'), v: -1 }; });
function setBar(key, v) {
  const b = bars[key], r = Math.round(clamp(v, 0, 100));
  if (b.v === r) return;
  b.v = r; b.i.style.width = `${r}%`; b.el.classList.toggle('low', r < 25);
}
const labels = $('#labels'), dogTag = el('nametag dog', labels), youTag = el('nametag you', labels), dogBub = el('bubble', labels), youBub = el('bubble you', labels);
const v3 = new THREE.Vector3();
function place(e, cam, x, y, z, show) {
  if (show) { v3.set(x, y, z).project(cam); show = v3.z < 1; }
  if (!show) { if (e.style.display !== 'none') e.style.display = 'none'; return; }
  e.style.display = ''; e.style.transform = `translate(-50%, -100%) translate(${((v3.x * .5 + .5) * innerWidth).toFixed(1)}px, ${((-v3.y * .5 + .5) * innerHeight).toFixed(1)}px)`;
}

// Nome e balão de outro jogador da sala.
export function addTag() {
  const t = el('nametag peer', labels), b = el('bubble you', labels);
  return { remove() { t.remove(); b.remove(); }, place(cam, e, dy, name, text) { const near = cam.position.distanceToSquared(v3.set(e.x, e.y, e.z)) < 3600; setText(t, name); if (text) setText(b, text); place(t, cam, e.x, e.y + dy, e.z, near && !text); place(b, cam, e.x, e.y + dy, e.z, near && !!text); } };
}

// Bússola: num mundo sem fim, é o que permite voltar para casa.
const strip = $('#compass'), marks = new Map();
function mark(id, label, cls) { if (!marks.has(id)) { const e = el('cmark ' + cls, strip); e.append(document.createElement('span'), document.createElement('small')); marks.set(id, e); } const m = marks.get(id); setText(m.firstChild, label); return m; }
function placeMark(e, bearing, yaw, dist) {
  const d = ((bearing - yaw + Math.PI) % 6.28319 + 6.28319) % 6.28319 - Math.PI, k = -d / 1.25;
  // alvos fora do campo de visão ficam presos na borda, indicando para que lado virar
  const x = dist === undefined ? k : clamp(k, -.84, .84);
  e.style.display = Math.abs(x) > 1 ? 'none' : ''; e.style.left = `${50 + x * 50}%`; e.classList.toggle('edge', Math.abs(k) > .84);
  if (dist !== undefined) setText(e.lastChild, dist < 1000 ? `${Math.round(dist)} m` : `${(dist / 1000).toFixed(1)} km`);
}
function compass(player, yaw, targets) {
  for (const [n, a] of [['N', Math.PI], ['S', 0], ['L', Math.PI / 2], ['O', -Math.PI / 2]]) placeMark(mark(n, n, 'card'), a, yaw);
  const seen = new Set();
  for (const t of targets) { seen.add(t.id); placeMark(mark(t.id, t.icon, 'poi'), Math.atan2(t.x - player.x, t.z - player.z), yaw, Math.hypot(t.x - player.x, t.z - player.z)); }
  for (const [id, e] of marks) if (id.length > 1 && !seen.has(id)) e.style.display = 'none';
}

let slow = 0;
// s: { cam, player, dog, playerVisible, human, prompt, yaw, targets, hour, night, biome }
export function updateHud(dt, s) {
  const { cam, player: p, dog: d } = s, near = cam.position.distanceToSquared(v3.set(d.x, d.y, d.z)) < 700;
  if (d.bubble) setText(dogBub, d.bubble.text);
  place(dogBub, cam, d.x, d.y + 1.1, d.z, near && !!d.bubble);
  setText(dogTag, dogName() + (d.mode === 'stay' ? ' · parado' : d.mode === 'follow' ? ' · seguindo' : ''));
  place(dogTag, cam, d.x, d.y + 1.05, d.z, near && !d.bubble);
  if (p.bubble) setText(youBub, p.bubble.text);
  place(youBub, cam, p.x, p.y + (s.human ? 2 : 1.25), p.z, !!p.bubble && s.playerVisible);
  setText(youTag, save.playerName || 'Você');
  place(youTag, cam, p.x, p.y + (s.human ? 2 : 1.25), p.z, !!save.playerName && !p.bubble && s.playerVisible);
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.life -= dt; f.y += dt * .8;
    if (f.life <= 0) { f.el.remove(); floaters.splice(i, 1); continue; }
    place(f.el, cam, f.x, f.y, f.z, true); f.el.style.opacity = Math.min(1, f.life);
  }
  const pr = $('#prompt');
  pr.style.display = s.prompt ? '' : 'none';
  if (s.prompt) { setText(pr.firstElementChild, s.prompt.btn); setText(pr.lastElementChild, s.prompt.label); }
  compass(p, s.yaw, s.targets);

  if ((slow -= dt) > 0) return;
  slow = .15;
  setBar('p-hp', p.hp); setBar('p-hunger', p.hunger); setBar('p-thirst', p.thirst); setBar('p-air', p.air); bars['p-air'].el.hidden = p.air >= 100;
  setBar('d-health', d.health); setBar('d-hunger', d.hunger); setBar('d-thirst', d.thirst); setBar('d-happy', d.happy);
  setText($('#dogMood'), d.state === 'sick' ? 'doente' : d.state === 'eating' ? 'comendo' : d.inWater ? 'nadando' : d.state === 'pose' && d.poseName === 'sleep' ? 'dormindo' : d.happy > 70 ? 'muito feliz' : d.happy > 35 ? 'tranquilo' : 'entediado');
  const m = Math.floor((s.hour % 1) * 6) * 10;
  setText($('#clock'), `${s.night ? '🌙' : '☀️'} ${String(Math.floor(s.hour)).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  setText($('#biome'), s.biome);
  const now = performance.now();
  for (const e of $('#chatLog').children) e.classList.toggle('old', now - e.dataset.t > 12000);
}
