// Modelos 3D dos itens soltos no mundo e na mão. Cada chave é montada uma vez e clonada (geometria e material compartilhados).
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS, B } from '../world/blocks.js';
import { blockIcon, tileImage } from '../render/textures.js';
import { simple, entityMaterial } from '../render/materials.js';
import { Draw } from '../ui/draw.js';
import { ITEMS, POWERS } from '../shared/data.js';
import { boneMesh } from './dog.js';

const ball = new THREE.SphereGeometry(1, 18, 12), cyl = new THREE.CylinderGeometry(1, 1, 1, 18), cube = new THREE.BoxGeometry(1, 1, 1);
const m = (g, mat, p, s, r = [0, 0, 0]) => { const o = new THREE.Mesh(g, mat); o.position.set(...p); o.scale.set(...(Array.isArray(s) ? s : [s, s, s])); o.rotation.set(...r); o.castShadow = true; return o; };
const G = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };
const green = '#5d8a3a', wood = '#6d4a2c';
const MAKE = {
  graveto: () => G(m(cyl, simple(wood, .95), [0, 0, 0], [.018, .46, .018], [0, 0, 1.5]), m(cyl, simple(wood, .95), [.09, .045, 0], [.011, .13, .011], [0, 0, .75]), m(cyl, simple('#c9a273', .9), [.23, .016, 0], [.017, .006, .017], [0, 0, 1.5])),
  osso: () => boneMesh(1.3), petisco: () => boneMesh(.95, '#b9824c'), coin: () => boneMesh(1.1, '#f0bf3c', 1),
  racao: () => G(...[[-.06, 0, 0], [.05, 0, .03], [0, 0, -.06], [0, .045, 0], [.06, .01, -.05], [-.03, .01, .06]].map((p, i) => m(ball, simple(i % 2 ? '#8e5a30' : '#a9713f', .95), p, [.043, .03, .043]))),
  cenoura: () => {
    const skin = simple('#ee7f22', .55), ring = simple('#c95f12', .7), g = new THREE.Group();
    // raiz gordinha de ponta arredondada, sulcos finos e um tufo de folhas
    const p = [[0, -.15], [.012, -.146], [.03, -.1], [.047, -.03], [.058, .04], [.06, .075], [.048, .098], [.02, .106], [0, .106]].map(q => new THREE.Vector2(...q));
    g.add(m(new THREE.LatheGeometry(p, 24), skin, [0, 0, 0], 1));
    for (const [y, r] of [[-.07, .0385], [-.01, .0505], [.045, .0585]]) g.add(m(new THREE.TorusGeometry(r, .0022, 6, 24, 2.2), ring, [0, y, 0], 1, [Math.PI / 2, 0, y * 60]));
    for (let i = 0; i < 6; i++) { const a = i * 1.047, t = i ? .42 : 0; g.add(m(ball, simple(i % 2 ? '#4f9a35' : '#6cb845', .8), [Math.cos(a) * t * .08, .155, Math.sin(a) * t * .08], [.014, .062, .014], [Math.sin(a) * t, 0, -Math.cos(a) * t])); }
    g.rotation.z = .5; g.scale.setScalar(1.25);
    return new THREE.Group().add(g);
  },
  maca: () => G(m(ball, simple('#b8252a', .3), [0, 0, 0], [.085, .078, .085]), m(cyl, simple(wood), [0, .09, 0], [.006, .05, .006]), m(ball, simple(green), [.03, .1, 0], [.032, .005, .016], [0, 0, .4])),
  chocolate: () => G(...[0, 1, 2, 3, 4, 5].map(i => m(cube, simple('#3e2114', .4), [(i % 3 - 1) * .068, 0, (Math.floor(i / 3) - .5) * .068], [.06, .03, .06])), m(cube, simple('#3e2114', .4), [0, -.01, 0], [.21, .018, .14]), m(cube, simple('#a92a26', .4), [-.09, 0, 0], [.09, .044, .15])),
  uva: () => G(...Array.from({ length: 15 }, (_, i) => { const l = Math.floor(i / 5), a = i * 1.257 + l * .6, r = .062 - l * .02; return m(ball, simple('#4b1f55', .3), [Math.cos(a) * r, .05 - l * .058, Math.sin(a) * r], .034); }), m(cyl, simple(wood), [0, .11, 0], [.007, .07, .007])),
  cebola: () => G(m(ball, simple('#b0705f', .35), [0, 0, 0], [.09, .082, .09]), m(new THREE.ConeGeometry(.03, .09, 12), simple('#b98a62', .6), [0, .1, 0], 1)),
  biscoito: () => G(m(cyl, simple('#2f1c14', .9), [0, .022, 0], [.085, .024, .085]), m(cyl, simple('#efe6d2', .8), [0, 0, 0], [.078, .022, .078]), m(cyl, simple('#2f1c14', .9), [0, -.022, 0], [.085, .024, .085])),
  cafe: () => G(m(cyl, simple('#efece6', .25), [0, 0, 0], [.065, .13, .065]), m(cyl, simple('#2a140a', .1), [0, .064, 0], [.057, .006, .057]), m(new THREE.TorusGeometry(.036, .011, 8, 18), simple('#efece6', .25), [.075, 0, 0], 1)),
  abacate: () => G(m(ball, simple('#2f4a22', .7), [0, 0, 0], [.075, .1, .07]), m(ball, simple('#c5cf74', .5), [0, 0, .014], [.066, .09, .062]), m(ball, simple('#6e4122', .4), [0, -.018, .056], .034)),
  chiclete: () => G(m(cube, simple('#e06aa6', .4), [0, 0, 0], [.17, .035, .07]), m(cube, simple('#f4f2ee', .4), [0, 0, 0], [.07, .037, .072])),
  jarra: () => G(m(cyl, entityMaterial({ color: '#cfe6f2', roughness: .05, transparent: true, opacity: .35 }), [0, 0, 0], [.07, .19, .07]), m(cyl, simple('#4a97c9', .05), [0, -.02, 0], [.062, .13, .062]), m(new THREE.TorusGeometry(.045, .01, 8, 18), simple('#cfe6f2', .1), [.085, 0, 0], 1)),
  kit_casinha: () => G(m(cube, simple('#a9763f', .8), [0, 0, 0], [.2, .15, .2]), m(new THREE.ConeGeometry(.18, .12, 4), simple('#94402c', .8), [0, .13, 0], 1, [0, .785, 0]), m(ball, simple('#1c120c'), [0, -.02, .09], [.045, .055, .02])),
};
for (const [k, p] of Object.entries(POWERS)) MAKE['kit_' + k] = () => {
  const c = document.createElement('canvas'); c.width = c.height = 128; Draw.power(c.getContext('2d'), k, p.color, 128);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const face = entityMaterial({ map, roughness: .45, emissive: p.color, emissiveIntensity: .25 }), side = entityMaterial({ color: p.color, roughness: .45, emissive: p.color, emissiveIntensity: .25 });
  const box = new THREE.Mesh(cube, [side, side, side, side, face, face]); box.scale.set(.34, .28, .18); box.castShadow = true;
  return G(box, m(new THREE.TorusGeometry(.06, .014, 8, 18, Math.PI), simple('#f4f1ea', .4), [0, .14, 0], 1), m(cube, simple('#f4f1ea', .4), [0, .075, 0], [.346, .02, .186]));
};
function blockModel(key) {
  const def = BLOCKS[B[key]];
  const tex = n => { const t = new THREE.CanvasTexture(tileImage(n)); t.colorSpace = THREE.SRGBColorSpace; return t; };
  if (def.plant || def.shape) return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(def.plant || def.tiles.side), alphaTest: .4 }));
  const mk = n => entityMaterial({ map: tex(n), roughness: .9, alphaTest: def.see ? .4 : 0 }), s = mk(def.tiles.side), t = def.tiles.top === def.tiles.side ? s : mk(def.tiles.top), b = def.tiles.bottom === def.tiles.side ? s : mk(def.tiles.bottom);
  return new THREE.Mesh(cube, [s, s, t, b, s, s]);
}
export const isBlockKey = key => B[key] !== undefined && key !== 'ar' && key !== 'agua';
export const itemName = key => key === 'coin' ? 'Ossinho dourado' : B[key] !== undefined ? BLOCKS[B[key]].name : ITEMS[key]?.name || key;
const cache = new Map();
export function itemModel(key) {
  if (!cache.has(key)) {
    const o = isBlockKey(key) ? blockModel(key) : (MAKE[key] || MAKE.osso)();
    if (isBlockKey(key)) { o.scale.setScalar(o.isSprite ? .42 : .26); o.castShadow = true; }
    cache.set(key, new THREE.Group().add(o));
  }
  return cache.get(key).clone();
}
const icons = new Map();
export function itemIcon(key) {
  if (icons.has(key)) return icons.get(key);
  let c;
  if (B[key] !== undefined) c = blockIcon(BLOCKS[B[key]]);
  else { c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'), pw = ITEMS[key]?.power; if (pw) Draw.power(g, pw, POWERS[pw].color, 96, true); else Draw.item(g, key, 48, 52, 4); }
  icons.set(key, c);
  return c;
}
