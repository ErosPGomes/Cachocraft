// Cena, câmera e pipeline: um único ponto de criação do WebGL.
import * as THREE from './vendor/three.module.min.js';
import { createPipeline, QUALITY } from './render/pipeline.js';
import { initSky } from './render/sky.js';
import { initEffects } from './render/effects.js';
import * as World from './world/world.js';
import { setFurQuality } from './models/dog.js';
import { save } from './shared/state.js';

const $ = s => document.querySelector(s);
export let pipeline;
try { pipeline = createPipeline($('#game')); }
catch (e) { $('#nogl').hidden = false; $('#lock').hidden = true; throw e; }
export const scene = new THREE.Scene();
export const { camera, renderer } = pipeline;
scene.add(camera);
initSky(scene); initEffects(scene); World.init(scene);
export const touchMode = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;

export const quality = { key: 'media', auto: false };
export function applyQuality(key = save.settings.quality) {
  quality.auto = key === 'auto';
  quality.key = quality.auto ? (touchMode ? 'baixa' : 'media') : key;
  apply();
}
function apply() {
  const q = pipeline.setQuality(quality.key);
  World.setGrassDistance(q.grass);
  World.setRadius(save.settings.view || q.radius, q.far);
}
setFurQuality(touchMode || save.settings.quality === 'baixa' ? 6 : 12);
applyQuality();
// No modo automático, desce um degrau se a média ficar abaixo de ~34 fps por 4 s. Nunca sobe sozinho: evita oscilar.
let slow = 0;
export function autoTune(ms) {
  if (!quality.auto || quality.key === 'baixa') return false;
  slow = ms > 29 ? slow + ms : Math.max(0, slow - ms * 2);
  if (slow < 4000) return false;
  slow = 0; quality.key = quality.key === 'alta' ? 'media' : 'baixa'; apply();
  return true;
}
export { QUALITY };
