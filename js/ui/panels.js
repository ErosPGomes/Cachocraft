// Janelas: inventário/criação, guarda-roupa e configurações.
import * as THREE from '../vendor/three.module.min.js';
import { $, toast, refreshNames } from './hud.js';
import { inventory, onInventory, slotEl, renderHotbar } from './hotbar.js';
import { itemName } from '../models/items.js';
import { RECIPES, CATALOG, COATS, COLLARS, HUMANS } from '../shared/data.js';
import { save, dogName, isUnlocked, isHuman } from '../shared/state.js';
import { Sfx, syncMute } from '../shared/audio.js';
import { makeDog } from '../models/dog.js';
import { makeHuman } from '../models/human.js';
import { simple } from '../render/materials.js';
import { applyQuality, quality } from '../scene.js';
import { buildPlayerModel, setProbes, model } from '../entities/player.js';
import { dog, dogModel, setDogHeld } from '../entities/dog.js';
import { net } from '../net/bus.js';
import { achieve, refreshGoal } from '../goals.js';

const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let onClose = () => {}, held = null;
export const modalOpen = () => !$('#inventory').hidden || !$('#wardrobe').hidden || !$('#rooms').hidden;

// ---------- inventário ----------
export function openInventory() { document.exitPointerLock?.(); $('#inventory').hidden = false; $('#lock').hidden = true; held = null; renderInventory(); }
function renderInventory() {
  if ($('#inventory').hidden) return;
  $('#invGrid').replaceChildren(...inventory.slots.map((it, i) => {
    const e = slotEl(it);
    if (i < 9) e.classList.add('hot');
    if (i === held) e.classList.add('picked');
    e.addEventListener('click', () => { if (held === null) { if (it) held = i; renderInventory(); } else { const from = held; held = null; if (from === i) renderInventory(); else inventory.move(from, i); } });
    return e;
  }));
  // receitas possíveis primeiro
  const list = RECIPES.map(r => [r, inventory.canCraft(r)]).sort((a, b) => b[1] - a[1]);
  $('#recipes').replaceChildren(...list.map(([r, ok]) => {
    const row = make('div', `recipe${ok ? '' : ' missing'}`), info = make('div', 'rinfo'), btn = make('button', 'btn small', 'Criar');
    info.append(make('b', '', `${itemName(r.out)}${r.n > 1 ? ' ×' + r.n : ''}`), make('small', '', Object.entries(r.need).map(([k, n]) => `${n} ${itemName(k).toLowerCase()} (${inventory.count(k)})`).join(' + ')));
    btn.disabled = !ok;
    btn.addEventListener('click', () => { if (inventory.craft(r)) { Sfx.good(); if (r.out === 'racao') achieve('racao'); } else toast('Sem espaço no inventário.', 'info', 2500); });
    row.append(slotEl({ key: r.out, n: r.n }), info, btn);
    return row;
  }));
}
onInventory(renderInventory);

// ---------- guarda-roupa ----------
let who = 'player', raf = 0;
// a vitrine fica bem acima do nível do lago: os materiais escurecem o que está abaixo dele
const PV_Y = 80;
const pv = { renderer: null, scene: new THREE.Scene(), stage: new THREE.Group(), cam: new THREE.PerspectiveCamera(32, 300 / 240, .1, 50), model: null };
pv.scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x9a8a70, 1.7));
{ const l = new THREE.DirectionalLight(0xfff2dc, 2.6); l.position.set(2, 3, 2.5); const g = new THREE.Mesh(new THREE.CylinderGeometry(.75, .8, .06, 48), simple('#8a9a6a', .95)); g.position.y = -.03; pv.stage.position.y = PV_Y; pv.stage.add(g); pv.scene.add(l, pv.stage); }
export function openWardrobe() {
  document.exitPointerLock?.();
  $('#wardrobe').hidden = false; $('#lock').hidden = true;
  if (!pv.renderer) {
    pv.renderer = new THREE.WebGLRenderer({ canvas: $('#preview'), antialias: true, alpha: true });
    pv.renderer.toneMapping = THREE.ACESFilmicToneMapping; pv.renderer.toneMappingExposure = 1.1;
    pv.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); pv.renderer.setSize(300, 240, false);
  }
  renderWardrobe();
  let last = performance.now();
  const loop = now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (pv.model) { pv.model.root.rotation.y += dt * .7; pv.model.animate(dt, { moving: false, wag: 12, pant: true, pose: 'stand' }); }
    pv.renderer.render(pv.scene, pv.cam);
    raf = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
}
function swatch(kind, key) {
  if (kind === 'human') { const h = HUMANS[key]; return `linear-gradient(${h.skin} 0 34%, ${h.shirt} 34% 70%, ${h.pants} 70%)`; }
  if (kind === 'coat') { const c = COATS[key]; return `linear-gradient(135deg, ${c.base} 55%, ${c.ear} 55%)`; }
  if (kind === 'collar') { const c = COLLARS[key]; return c.rainbow ? 'linear-gradient(90deg,#e84a4a,#f2d83a,#4cc06a,#3a8ef2,#9a5bd6)' : c.color; }
  return null;
}
function wear(kind, key, def) {
  const skin = who === 'player' ? save.playerSkin : save.dogSkin;
  if (!isUnlocked(kind, key)) {
    if (save.coins < def.price) return toast(`Faltam ${def.price - save.coins} ossinhos para ${def.name}. Brinque com ${dogName()} para ganhar!`, 'info', 3500);
    save.coins -= def.price; save.unlocked.push(`${kind}:${key}`); Sfx.good();
    toast(`Você comprou ${def.name}!`, 'good', 2500);
  }
  skin[kind] = key;
  if (who === 'dog') { dogModel.setSkin(skin); setDogHeld(dog.held); }
  else if (kind === 'body' || kind === 'human') buildPlayerModel();
  else { model.setSkin(skin); setProbes(); }
  refreshNames(); renderWardrobe();
}
function renderWardrobe() {
  const mine = who === 'player', skin = mine ? save.playerSkin : save.dogSkin, human = mine && isHuman();
  if (pv.model) pv.stage.remove(pv.model.root);
  pv.model = human ? makeHuman(skin, .58) : makeDog(skin, 1.05);
  pv.stage.add(pv.model.root);
  pv.cam.position.set(1.4, PV_Y + (human ? .95 : .8), 1.95); pv.cam.lookAt(0, PV_Y + (human ? .52 : .42), 0);
  const show = { body: mine, human, coat: !human, collar: !human, acc: true };
  document.querySelectorAll('[data-sec]').forEach(e => { e.hidden = !show[e.dataset.sec]; });
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.who === who));
  $('#nameLabel').textContent = mine ? 'Seu nome' : 'Nome do cachorro';
  $('#nameInput').value = mine ? save.playerName : save.dogName;
  $('#wrCoins').textContent = save.coins;
  document.querySelectorAll('.grid[data-kind]').forEach(grid => {
    const kind = grid.dataset.kind;
    grid.replaceChildren(...Object.entries(CATALOG[kind]).map(([key, def]) => {
      const owned = isUnlocked(kind, key), on = skin[kind] === key, b = make('button', `opt${on ? ' on' : ''}${owned ? '' : ' locked'}`), sw = make('span', 'sw'), bg = swatch(kind, key);
      if (bg) sw.style.background = bg; else sw.textContent = def.icon;
      b.append(sw, make('span', 'nm', def.name), make('span', 'pr', on ? 'usando' : owned ? 'seu' : `🦴 ${def.price}`));
      b.addEventListener('click', () => wear(kind, key, def));
      return b;
    }));
  });
}
export function closeModals() { $('#inventory').hidden = $('#wardrobe').hidden = $('#rooms').hidden = $('#lock').hidden = true; cancelAnimationFrame(raf); onClose(); }

// ---------- configurações ----------
function initSettings() {
  const q = $('#setQuality'), v = $('#setView'), s = $('#setSens'), st = save.settings;
  q.value = st.quality; v.value = st.view; s.value = st.sens;
  const label = () => { $('#viewLabel').textContent = +v.value ? `${v.value * 16} m` : 'automática'; };
  label();
  q.addEventListener('change', () => { st.quality = q.value; applyQuality(); toast(`Gráficos: ${q.selectedOptions[0].textContent}${quality.auto ? ` (agora ${quality.key})` : ''}`, 'info', 2000); });
  v.addEventListener('input', label); v.addEventListener('change', () => { st.view = +v.value; applyQuality(); });
  s.addEventListener('input', () => { st.sens = +s.value; });
}
export function initPanels(close) {
  onClose = close;
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { if (net.guest && b.dataset.who === 'dog') return toast(`Só o dono da sala pode vestir ${dogName()}.`, 'info', 2500); who = b.dataset.who; renderWardrobe(); }));
  $('#nameInput').addEventListener('change', e => { const v = e.target.value.trim().slice(0, 14); if (who === 'player') save.playerName = v; else if (v) save.dogName = v; refreshNames(); refreshGoal(); });
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModals));
  $('#btnInv').addEventListener('click', openInventory); $('#btnWardrobe').addEventListener('click', openWardrobe);
  $('#btnHelp').addEventListener('click', () => { document.exitPointerLock?.(); $('#lock').hidden = false; });
  const mute = $('#btnMute'), sync = () => { mute.textContent = save.muted ? '🔇' : '🔊'; mute.title = save.muted ? 'Ligar som' : 'Desligar som'; syncMute(); };
  mute.addEventListener('click', () => { save.muted = !save.muted; sync(); }); sync();
  initSettings(); renderHotbar();
}
