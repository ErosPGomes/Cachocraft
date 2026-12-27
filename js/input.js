// Teclado, mouse e toque. Só traduz entrada em intenção; quem age são os handlers registrados por game.js.
import { touchMode } from './scene.js';
import { save } from './shared/state.js';
import { clamp } from './shared/math.js';

const $ = s => document.querySelector(s), canvas = $('#game');
const keys = {}, joy = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 }, look = { id: null, x: 0, y: 0, t0: 0, moved: 0, hold: null };
export const view = { yaw: save.pos?.yaw ?? -2.25, pitch: -.16, mode: 1 };   // modos: 0 primeira pessoa, 1 atrás, 2 frente
export const input = {
  mouseDown: false, rightDown: false, aiming: false, locked: false, touch: touchMode, keys,
  get sneak() { return !!keys.shift; }, get jump() { return !!keys[' ']; }, get sprintKey() { return !!keys.control || input.dash; }, dash: false,
  move() {
    let f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0), s = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), push = false;
    if (joy.id !== null) { f = -joy.dy; s = joy.dx; push = Math.hypot(f, s) > .95 && f > .5; }
    return { f, s, push };
  },
  clear() { for (const k in keys) keys[k] = false; input.mouseDown = input.rightDown = input.dash = false; },
};
const turn = (dx, dy, k) => { k *= save.settings.sens; view.yaw -= dx * k; view.pitch = clamp(view.pitch - dy * k * .85, -1.45, 1.45); };

// h: { active(), use(), pick(), scroll(d), key(k, e), pointer(locked), eat(on) }
export function bindInput(h) {
  document.addEventListener('pointerlockchange', () => {
    input.locked = document.pointerLockElement === canvas;
    if (!input.locked) input.clear();
    h.pointer(input.locked);
  });
  document.addEventListener('pointerlockerror', () => h.pointer(false));
  canvas.addEventListener('click', () => { if (!input.locked && !touchMode) h.relock(); });
  addEventListener('mousemove', e => { if (input.locked) turn(e.movementX, e.movementY, .0026); });
  addEventListener('mousedown', e => {
    if (!input.locked) return;
    if (e.button === 0) input.mouseDown = true;
    if (e.button === 1) { e.preventDefault(); h.pick(); }
    if (e.button === 2) { input.rightDown = true; h.use(); }
  });
  addEventListener('mouseup', e => { if (e.button === 0) input.mouseDown = false; if (e.button === 2) input.rightDown = false; });
  addEventListener('contextmenu', e => { if (input.locked || touchMode) e.preventDefault(); });
  addEventListener('wheel', e => { if (input.locked) h.scroll(e.deltaY > 0 ? 1 : -1); }, { passive: true });
  let lastW = 0;
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (h.modalKey(k, e) || !h.active()) return;
    if ([' ', 'tab', 'f5', 'f1', 'control', '/', 'enter', 't'].includes(k)) e.preventDefault();
    if (!e.repeat && k === 'w') { if (performance.now() - lastW < 300) input.dash = true; lastW = performance.now(); }
    keys[k] = true;
    if (!e.repeat) h.key(k, e);
  });
  addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'w') input.dash = false; });
  addEventListener('blur', () => input.clear());
  if (touchMode) bindTouch(h);
}
function bindTouch(h) {
  document.body.classList.add('touch');
  const stick = $('#tStick'), knob = $('#tKnob');
  canvas.addEventListener('touchstart', e => {
    if (!h.active()) return;
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * .4 && joy.id === null) {
        Object.assign(joy, { id: t.identifier, ox: t.clientX, oy: t.clientY, dx: 0, dy: 0 });
        stick.style.display = 'block'; stick.style.transform = `translate(${t.clientX - 60}px, ${t.clientY - 60}px)`; knob.style.transform = '';
      } else if (look.id === null) {
        Object.assign(look, { id: t.identifier, x: t.clientX, y: t.clientY, t0: performance.now(), moved: 0 });
        look.hold = setTimeout(() => { if (look.moved < 12) input.mouseDown = true; }, 300);   // segurar parado = cavar
      }
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        const dx = t.clientX - joy.ox, dy = t.clientY - joy.oy, d = Math.hypot(dx, dy) || 1, k = Math.min(d, 50) / d;
        joy.dx = dx * k / 50; joy.dy = dy * k / 50; knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      } else if (t.identifier === look.id) {
        const dx = t.clientX - look.x, dy = t.clientY - look.y;
        look.moved += Math.abs(dx) + Math.abs(dy); look.x = t.clientX; look.y = t.clientY; turn(dx, dy, .006);
      }
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) { joy.id = null; joy.dx = joy.dy = 0; stick.style.display = 'none'; }
      else if (t.identifier === look.id) {
        clearTimeout(look.hold);
        if (!input.mouseDown && look.moved < 12 && performance.now() - look.t0 < 300) h.use();   // toque rápido = usar
        input.mouseDown = false; look.id = null;
      }
    }
  };
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
  const hold = (id, on, off) => { const el = $(id); el.addEventListener('touchstart', e => { e.preventDefault(); if (h.active()) on(); }, { passive: false }); el.addEventListener('touchend', e => { e.preventDefault(); off?.(); }, { passive: false }); };
  hold('#tJump', () => { keys[' '] = true; }, () => { keys[' '] = false; });
  hold('#tSneak', () => { keys.shift = !keys.shift; $('#tSneak').classList.toggle('on', keys.shift); });
  hold('#tEat', () => { input.rightDown = true; h.eat(); }, () => { input.rightDown = false; });
  hold('#tThrow', () => h.key('q', {})); hold('#tInv', () => h.key('e', {})); hold('#tChat', () => h.key('t', {})); hold('#tCam', () => h.key('v', {}));
}
