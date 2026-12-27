// Cachorro com anatomia contínua (SDF), pelo em cascas e articulações em ombro/cotovelo e quadril/joelho. Olha para +Z.
import * as THREE from '../vendor/three.module.min.js';
import { COATS, COLLARS } from '../shared/data.js';
import { ihash, clamp, lerp, smooth } from '../shared/math.js';
import { sdfGeometry, furShells, smin, smax, ell, cap, rgb, mixc, len } from './sdf.js';
import { entityMaterial, entityLight, simple } from '../render/materials.js';

let shells = 12;
export const setFurQuality = n => { shells = n; geoCache.clear(); };

const spotsAt = (x, y, z, s = 11) => {   // manchas irregulares: células 3D com raio sorteado
  let m = 9; const X = x * s, Y = y * s, Z = z * s, xi = Math.floor(X), yi = Math.floor(Y), zi = Math.floor(Z);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const h = ihash(xi + i, (yi + j) * 57 + 3, zi + k), h2 = ihash(xi + i, (yi + j) * 57 + 4, zi + k);
    if (h > .3) m = Math.min(m, len(xi + i + h2 - X, yi + j + h - Y, zi + k + (h2 * 7 % 1) - Z) - (.18 + h2 * .3));
  }
  return m < 0;
};
const geoCache = new Map();
function build(coat) {
  if (geoCache.has(coat)) return geoCache.get(coat);
  const C = COATS[coat] || COATS.caramelo, L = C.long || 1, S = C.short || 1, sn = C.snout ?? 1, up = C.ears === 'up';
  const base = rgb(C.base), belly = rgb(C.belly), earC = rgb(C.ear), headC = rgb(C.head || C.base), pat = C.patternColor ? rgb(C.patternColor) : base, dark = mixc(base, [.01, .008, .006], .55), nose = rgb('#1a1412');
  const legH = .4 * S, hl = .3 * L, cy = legH + .13;   // hl: meia distância entre as patas da frente e as de trás
  const tone = (c, x, y, z) => { const n = .86 + .28 * ihash(Math.floor(x * 70), Math.floor(y * 70), Math.floor(z * 70)); return [c[0] * n, c[1] * n, c[2] * n]; };

  // tronco: peito fundo, cintura mais estreita, garupa e pescoço num só volume
  const torso = (x, y, z) => {
    let d = ell(x, y, z, 0, cy + .005, hl - .05, .135, .165, .2);
    d = smin(d, ell(x, y, z, 0, cy + .035, 0, .115, .118, hl * .95), .09);
    d = smin(d, ell(x, y, z, 0, cy + .03, -hl + .04, .118, .13, .16), .09);
    for (const s of [-1, 1]) { d = smin(d, ell(x, y, z, s * .085, cy - .035, hl - .04, .06, .13, .09), .05); d = smin(d, ell(x, y, z, s * .08, cy - .02, -hl + .03, .062, .13, .105), .05); }
    return smin(d, cap(x, y, z, 0, cy + .06, hl + .02, 0, cy + .25, hl + .17, .1, .082), .08);
  };
  const torsoC = (x, y, z) => {
    let c = mixc(base, belly, smooth(cy - .03, cy - .12, y) * .9);
    if (C.pattern === 'spots') c = spotsAt(x, y, z) ? pat : base;
    else if (C.pattern === 'saddle') c = mixc(base, pat, smooth(cy + .0, cy + .05, y + Math.sin(z * 14) * .02) * smooth(hl + .12, hl + .02, z) * smooth(-hl - .16, -hl - .04, z));
    else if (C.pattern === 'mask') c = mixc(mixc(base, dark, smooth(cy + .05, cy + .15, y) * .7), pat, Math.max(smooth(cy + .02, cy - .05, y), smooth(hl + .02, hl + .1, z) * smooth(cy + .2, cy + .12, y)));
    else if (C.pattern !== 'muzzle') c = mixc(c, dark, smooth(cy + .1, cy + .17, y) * .22);
    return tone(c, x, y, z);
  };
  // cabeça com origem na nuca; focinho regulado por `snout`
  const sl = .055 + .115 * sn, mz = .16 + sl;
  const head = (x, y, z) => {
    let d = ell(x, y, z, 0, .075, .06, .108, .1, .118);
    d = smin(d, ell(x, y, z, 0, .04, .13, .078, .07, .07), .05);
    d = smin(d, cap(x, y, z, 0, .035, .12, 0, .022, mz, .062, .044 + (1 - sn) * .012), .035);
    d = smin(d, cap(x, y, z, 0, -.012, .1, 0, -.014, mz - .025, .04, .026), .018);
    for (const s of [-1, 1]) { d = smin(d, ell(x, y, z, s * .034, .012, mz - .02, .026, .026, .036), .015); d = smin(d, ell(x, y, z, s * .052, .118, .115, .032, .018, .035), .03); d = smax(d, -ell(x, y, z, s * .056, .082, .163, .021, .02, .024), .012); }
    return smax(d, -ell(x, y, z, 0, -.004, mz + .01, .05, .0045, .1), .006);
  };
  const headCol = (x, y, z) => {
    let c = headC;
    const muzzle = smooth(.13, .2, z) * smooth(.075, .045, y);
    if (C.pattern === 'spots') c = spotsAt(x + 3, y, z, 12) ? pat : base;
    else if (C.pattern === 'mask') { c = mixc(base, dark, .5); c = mixc(c, pat, Math.max(smooth(.075, .045, y), smooth(.045, .025, len(Math.abs(x) - .05, y - .125)), smooth(.02, .008, Math.abs(x)) * smooth(.06, .1, z) * .8)); }
    else if (C.pattern === 'saddle') c = mixc(headC, belly, Math.max(muzzle, smooth(.026, .014, Math.abs(x)) * smooth(.05, .1, z)));
    else if (C.pattern === 'muzzle') c = mixc(headC, pat, Math.max(muzzle, smooth(.05, .028, len(Math.abs(x) - .056, y - .083, z - .15))));
    else c = mixc(headC, coat === 'caramelo' ? dark : belly, muzzle * (coat === 'caramelo' ? .75 : .8));
    if (Math.abs(y + .004) < .012 && z > .14) c = mixc(c, nose, .75);
    if (len(Math.abs(x) - .056, y - .082, z - .163) < .029) c = nose;
    return tone(c, x, y, z);
  };
  const headFur = (x, y, z) => lerp(.95, .2, smooth(.1, .19, z)) * smooth(.03, .05, len(Math.abs(x) - .056, y - .082, z - .163)) + .02;
  const ear = up
    ? (x, y, z) => smax(cap(x, y, z, 0, 0, 0, .012, .12, .004, .046, .008), -ell(x, y, z, 0, .045, .05, .026, .06, .032), .012)
    : (x, y, z) => smin(ell(x, y, z, .022, -.05, .008, .017, .072, .05), cap(x, y, z, 0, .008, 0, .018, -.02, 0, .018, .02), .03);
  const earCol = (x, y, z) => tone(up && z > .018 ? mixc(earC, rgb('#c9938a'), .6) : earC, x, y, z);
  // perna: parte de cima com músculo, canela fina e pata com dedos
  const kneeF = legH * .52, kneeB = legH * .5;
  const legC = sock => (x, y, z) => tone(C.pattern === 'spots' ? (spotsAt(x + 5, y, z, 13) ? pat : base) : C.pattern === 'mask' ? mixc(base, pat, sock + smooth(.02, -.08, y)) : mixc(base, belly, sock * smooth(-legH * .22, -legH * .4, y) * (coat === 'pretinho' ? .4 : .85)), x, y, z);
  const thighC = legC(0), pawC = legC(1);
  const upF = (x, y, z) => cap(x, y, z, 0, .02, 0, 0, -kneeF, -.012, .056, .032);
  const upB = (x, y, z) => smin(ell(x, y, z, 0, -.01, .005, .052, .095, .085), cap(x, y, z, 0, -.05, .015, 0, -kneeB, .03, .055, .03), .05);
  const loLen = (k) => legH - k - .012;
  const lower = (k, back) => (x, y, z) => {
    const l = loLen(k); let d = back
      ? smin(cap(x, y, z, 0, 0, 0, 0, -l * .42, -.075, .031, .021), cap(x, y, z, 0, -l * .42, -.075, 0, -l + .02, -.055, .022, .021), .02)
      : cap(x, y, z, 0, 0, 0, 0, -l + .025, .004, .031, .024);
    const oz = back ? -.05 : .012;
    d = smin(d, ell(x, y, z, 0, -l + .018, oz + .018, .034, .024, .046), .02);
    for (const t of [-.021, -.007, .007, .021]) d = smin(d, ell(x, y, z, t, -l + .012, oz + .052 - Math.abs(t) * .35, .0095, .015, .018), .006);
    return smax(d, -(y + l + .004), .008);
  };
  const tailR = C.fur > .02 ? .032 : .022;
  const tail = (x, y, z) => cap(x, y, z, 0, 0, 0, 0, .015, -.13, tailR, tailR * .82);
  const tail2 = (x, y, z) => cap(x, y, z, 0, 0, 0, 0, .02, -.13, tailR * .85, tailR * .3);
  const tc = tip => (x, y, z) => tone(C.pattern === 'saddle' || C.pattern === 'mask' ? (tip && z < -.06 ? belly : pat === belly ? base : pat) : C.pattern === 'spots' ? (spotsAt(x, y, z, 12) ? pat : base) : base, x, y, z);

  const c = .02, G = {
    torso: sdfGeometry(torso, [-.2, legH - .1, -hl - .2, .2, cy + .38, hl + .3], c, torsoC, (x, y, z) => .75 + .5 * smooth(hl, hl + .1, z)),
    head: sdfGeometry(head, [-.14, -.08, -.08, .14, .2, mz + .07], .0115, headCol, headFur),
    ear: sdfGeometry(ear, [-.07, -.14, -.07, .07, .15, .07], .0115, earCol, () => .55),
    upF: sdfGeometry(upF, [-.08, -kneeF - .05, -.09, .08, .1, .09], .016, thighC, () => .7), upB: sdfGeometry(upB, [-.08, -kneeB - .05, -.11, .08, .12, .12], .016, thighC, () => .8),
    loF: sdfGeometry(lower(kneeF, false), [-.06, -loLen(kneeF) - .02, -.06, .06, .05, .1], .0095, pawC, () => .35), loB: sdfGeometry(lower(kneeB, true), [-.06, -loLen(kneeB) - .02, -.12, .06, .05, .06], .0095, pawC, () => .35),
    tail: sdfGeometry(tail, [-.05, -.05, -.19, .05, .07, .05], .014, tc(false), () => 1.4), tail2: sdfGeometry(tail2, [-.05, -.05, -.19, .05, .07, .05], .014, tc(true), () => 1.4),
  };
  const out = { G, F: shells ? Object.fromEntries(Object.entries(G).map(([k, g]) => [k, furShells(g, shells)])) : null, C, legH, hl, cy, kneeF, kneeB, mz, up, sn };
  geoCache.set(coat, out);
  return out;
}

function furMaterial(light, fur, wet) {
  const m = entityMaterial({ vertexColors: true, roughness: .92 }, light, sh => {
    sh.uniforms.uFur = fur; sh.uniforms.uWet = wet;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aShell, aFur; uniform float uFur, uWet; varying float vSh; varying vec3 vO;')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vSh = aShell; vO = position * 260.;
        { float l = uFur * aFur * aShell * (1. - uWet * .75);
          vec3 g = normalize(normal + vec3(0., -.35 - uWet * .4, -.3) * aShell); transformed += g * l; vSh += step(l, .0006) * 9.; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vSh; varying vec3 vO; uniform float uWet;
      float fh(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cell = floor(vO); float r = fh(cell);
        if (vSh > 1.5 || r < vSh * .92 || length(fract(vO) - .5) > .74 - vSh * .3) discard;
        diffuseColor.rgb *= (.42 + vSh * .72) * (.85 + r * .3) * (1. - uWet * .45);`);
  });
  m.customProgramCacheKey = () => 'fur';
  return m;
}
function skinMaterial(light, wet) {
  const m = entityMaterial({ vertexColors: true, roughness: .85 }, light, sh => {
    sh.uniforms.uWet = wet;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .62 - uWet * .25;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .35, uWet);');
  });
  m.customProgramCacheKey = () => 'furskin';
  return m;
}
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const G1 = { ball: new THREE.SphereGeometry(1, 20, 14), tor: new THREE.TorusGeometry(1, .12, 10, 36) };

export function boneMesh(k = 1, color = '#f0e6cf', metal = 0) {
  const g = new THREE.Group(), m = simple(color, metal ? .28 : .6, metal);
  const s = mesh(new THREE.CylinderGeometry(.022 * k, .022 * k, .2 * k, 10), m); s.rotation.z = Math.PI / 2; g.add(s);
  for (const x of [-.1, .1]) for (const y of [-.02, .02]) { const b = mesh(G1.ball, m, x * k, y * k, 0); b.scale.setScalar(.03 * k); g.add(b); }
  return g;
}

export function makeDog(skin, scale = 1) {
  const root = new THREE.Group(), rig = new THREE.Group();
  root.add(rig); root.scale.setScalar(scale);
  const light = entityLight(), furLen = { value: .02 }, wet = { value: 0 }, skinM = skinMaterial(light, wet), furM = furMaterial(light, furLen, wet);
  const mat = (color, roughness = .6, metalness = 0) => entityMaterial({ color, roughness, metalness }, light);
  const dog = { root, rig, light, wet, legs: [], t: Math.random() * 10, blink: 2, mouth: new THREE.Group(), boneAcc: null };
  const part = (D, k, parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.add(mesh(D.G[k], skinM));
    if (D.F) { const f = new THREE.Mesh(D.F[k], furM); f.receiveShadow = true; g.add(f); }
    parent.add(g); return g;
  };

  dog.setSkin = s => {
    dog.skin = { ...s };
    rig.clear();
    const D = build(COATS[s.coat] ? s.coat : 'caramelo'), col = COLLARS[s.collar] || COLLARS.vermelha, acc = s.acc || 'nenhum';
    dog.D = D; furLen.value = D.C.fur ?? .016;
    dog.torso = part(D, 'torso', rig);
    dog.legs = [];
    for (const [x, back] of [[-.078, 0], [.078, 0], [-.078, 1], [.078, 1]]) {
      const hip = part(D, back ? 'upB' : 'upF', rig, x, D.legH, back ? -D.hl + .03 : D.hl - .03), k = back ? D.kneeB : D.kneeF;
      hip.knee = part(D, back ? 'loB' : 'loF', hip, 0, -k, back ? .03 : -.012);
      dog.legs.push(hip);
    }
    const tl = new THREE.Group(); tl.position.set(0, D.cy + .11, -D.hl - .08); rig.add(tl);
    dog.tail = part(D, 'tail', tl); dog.tail2 = part(D, 'tail2', dog.tail, 0, .015, -.125);

    const hg = dog.head = new THREE.Group(); hg.position.set(0, D.cy + .25, D.hl + .16); rig.add(hg);
    part(D, 'head', hg);
    dog.ears = [-1, 1].map(sx => { const e = part(D, 'ear', hg, sx * (D.up ? .062 : .088), D.up ? .13 : .125, D.up ? .035 : .04); e.scale.x = sx; e.rotation.z = D.up ? -sx * .12 : sx * .1; return e; });
    const wm = mat('#120d0b', .04), iris = mat(D.C.pattern === 'mask' ? '#5b8fb8' : '#4a2a14', .08), nm = mat('#141010', .22);
    dog.eyes = [-1, 1].map(sx => {
      const g = new THREE.Group(); g.position.set(sx * .054, .083, .148); hg.add(g);
      const ball = mesh(G1.ball, iris); ball.scale.setScalar(.0225); const pupil = mesh(G1.ball, wm, sx * .002, 0, .008); pupil.scale.setScalar(.0165);
      const glint = mesh(G1.ball, new THREE.MeshBasicMaterial({ color: 0xffffff }), .006, .009, .0205); glint.scale.setScalar(.0035); glint.castShadow = false;
      g.add(ball, pupil, glint); return g;
    });
    const nose = mesh(G1.ball, nm, 0, .036, D.mz + .037); nose.scale.set(.027, .02, .018); hg.add(nose);
    dog.tongue = mesh(G1.ball, mat('#c9566a', .35), 0, -.02, D.mz + .008); dog.tongue.rotation.x = .45; dog.tongue.scale.set(.018, .005, .036); hg.add(dog.tongue);
    dog.mouth = new THREE.Group(); dog.mouth.position.set(0, -.012, D.mz + .02); hg.add(dog.mouth);

    // coleira presa ao pescoço, inclinada com ele
    const neck = new THREE.Group(); neck.position.set(0, D.cy + .175, D.hl + .115); neck.rotation.x = .62; rig.add(neck);
    const bands = col.rainbow ? ['#e84a4a', '#f2a33a', '#f2d83a', '#4cc06a', '#3a8ef2'] : [col.color];
    bands.forEach((c, i) => { const r = mesh(G1.tor, mat(c, .55), 0, (i - (bands.length - 1) / 2) * .011, 0); r.rotation.x = Math.PI / 2; r.scale.set(.099, .105, bands.length > 1 ? .055 : .13); neck.add(r); });
    const tag = acc === 'pingente' ? boneMesh(.42, '#e8b93a', 1) : mesh(new THREE.CylinderGeometry(.02, .02, .006, 16), mat('#e2b340', .3, 1));
    tag.position.set(0, -.03, .112); if (acc !== 'pingente') tag.rotation.x = Math.PI / 2; neck.add(tag);

    if (acc === 'bandana') { const b = mesh(new THREE.ConeGeometry(.12, .17, 24, 1, false, -1.1, 2.2), mat('#c43c3c', .9), 0, -.07, .035); b.rotation.x = Math.PI + .1; neck.add(b); const r = mesh(G1.tor, mat('#c43c3c', .9), 0, .01, 0); r.rotation.x = Math.PI / 2; r.scale.set(.104, .11, .2); neck.add(r); }
    if (acc === 'laco') for (const sx of [-1, 1]) { const w = mesh(G1.ball, mat('#e05c9a', .5), sx * .036, .2, .05); w.scale.set(.036, .024, .012); w.rotation.z = sx * .35; hg.add(w); if (sx > 0) { const k = mesh(G1.ball, mat('#b83d78', .5), 0, .2, .055); k.scale.setScalar(.013); hg.add(k); } }
    if (acc === 'chapeu') { const h = mesh(new THREE.ConeGeometry(.066, .19, 28), mat('#2f7fd6', .6), 0, .26, .045), p = mesh(G1.ball, mat('#e05c9a', 1), 0, .36, .045); p.scale.setScalar(.024); hg.add(h, p); }
    if (acc === 'coroa') { const gm = mat('#e8b93a', .25, 1), r = mesh(new THREE.CylinderGeometry(.07, .064, .034, 28, 1, true), gm, 0, .19, .045); gm.side = THREE.DoubleSide; hg.add(r); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, p = mesh(new THREE.ConeGeometry(.013, .04, 8), gm, Math.cos(a) * .066, .222, .045 + Math.sin(a) * .066); hg.add(p); } }
    if (acc === 'oculos') { const gm = mat('#0c0c0e', .08); for (const sx of [-1, 1]) { const l = mesh(G1.ball, gm, sx * .056, .085, .166); l.scale.set(.038, .03, .012); l.rotation.y = sx * .35; hg.add(l); const t = mesh(new THREE.BoxGeometry(.006, .008, .13), gm, sx * .1, .09, .1); hg.add(t); } hg.add(mesh(new THREE.BoxGeometry(.04, .008, .008), gm, 0, .092, .178)); }
    dog.boneAcc = acc === 'osso' ? boneMesh(.8) : null;
    if (dog.boneAcc) dog.mouth.add(dog.boneAcc);
  };
  dog.setSkin(skin);

  const setLeg = (leg, hip, knee, side = 0) => { leg.rotation.set(hip, 0, side); leg.knee.rotation.x = knee; };
  dog.animate = (dt, s) => {
    dog.t += dt;
    const t = dog.t, legH = dog.D.legH, [fl, fr, bl, br] = dog.legs, breathe = Math.sin(t * (s.pant ? 9 : 2.4)) * (s.pant ? .012 : .008);
    rig.rotation.set(0, 0, 0); rig.position.set(0, 0, 0); dog.head.rotation.set(0, 0, 0); dog.torso.scale.set(1 + breathe, 1 + breathe * .5, 1);
    for (const l of dog.legs) setLeg(l, 0, 0);
    if (s.moving && s.pose !== 'swim') {
      const run = s.speed > 5, f = run ? 15 : 7 + s.speed * 1.1;
      dog.phase = (dog.phase || 0) + dt * f;
      const p = dog.phase, A = run ? .85 : .42;
      // trote: diagonais juntas · galope: par da frente e par de trás alternando
      const ph = run ? [0, .5, Math.PI, Math.PI + .5] : [0, Math.PI, Math.PI, 0];
      [fl, fr, bl, br].forEach((l, i) => { const sw = Math.sin(p + ph[i]), lift = Math.max(0, Math.cos(p + ph[i])); setLeg(l, -sw * A, (i < 2 ? 1 : -1) * lift * A * (i < 2 ? 1.1 : .9)); });
      rig.position.y = run ? Math.abs(Math.sin(p)) * .06 : Math.abs(Math.sin(p)) * .014;
      rig.rotation.x = run ? Math.sin(p) * .09 : 0; rig.rotation.z = run ? 0 : Math.sin(p) * .02;
      dog.head.rotation.x = run ? -Math.sin(p) * .1 : Math.sin(p * 2) * .025;
    } else if (s.pose === 'stand') { dog.head.rotation.y = Math.sin(t * .43) * Math.sin(t * .21) * .45; dog.head.rotation.x = Math.sin(t * .6) * .04; dog.head.rotation.z = Math.max(0, Math.sin(t * .17) - .8) * 1.2; }
    switch (s.pose) {
      case 'sit': case 'paw':
        rig.rotation.x = -.62; rig.position.set(0, -legH * .36, -.05);
        setLeg(fl, .62, 0); setLeg(fr, .62, 0); setLeg(bl, -.95, 1.35, -.12); setLeg(br, -.95, 1.35, .12);
        if (s.pose === 'paw') setLeg(fr, -.75 + Math.sin(t * 6) * .15, .75);
        dog.head.rotation.x = .52; break;
      case 'lie': case 'sleep': case 'sick':
        rig.position.y = -legH * .74;
        setLeg(fl, -1.38, .1, -.05); setLeg(fr, -1.38, .1, .05); setLeg(bl, -1.15, 1.9, -.2); setLeg(br, -1.15, 1.9, .2);
        if (s.pose !== 'lie') { dog.head.rotation.x = .55; dog.head.rotation.z = .25; } break;
      case 'roll': rig.position.y = .16; rig.rotation.z = t * 9; for (const l of dog.legs) setLeg(l, .4, -.8); break;
      case 'swim':
        rig.rotation.x = -.16 + Math.sin(t * 2.2) * .03; dog.head.rotation.x = -.12;
        [fl, fr, bl, br].forEach((l, i) => { const p = t * (s.moving ? 11 : 6) + (i % 3 ? Math.PI : 0); setLeg(l, -.35 + Math.sin(p) * .65, (i < 2 ? 1 : -1) * (.5 + Math.cos(p) * .5)); }); break;
      case 'shake': { const k = Math.sin(t * 42); rig.rotation.z = k * .22; dog.head.rotation.z = -Math.sin(t * 42 + .8) * .6; break; }
    }
    if (s.lookX !== undefined && s.pose !== 'sleep') dog.head.rotation.x += clamp(s.lookX, -.5, .5);
    if (s.hop) rig.position.y += s.hop;
    if (s.eat) { dog.head.rotation.x = .95 + Math.sin(t * 14) * .1; dog.head.position.z = dog.D.hl + .2; } else dog.head.position.z = dog.D.hl + .16;
    const wag = s.wag ?? 8, sad = s.pose === 'sick', amp = s.pose === 'sleep' ? .04 : sad ? .05 : Math.min(.75, wag * .05);
    dog.tail.rotation.set(sad ? -.7 : s.pose === 'swim' ? .1 : .55 + (dog.D.up ? .5 : 0), Math.sin(t * wag) * amp, 0);
    dog.tail2.rotation.set(sad ? -.2 : dog.D.up ? .9 : .4, Math.sin(t * wag - .7) * amp * .8, 0);
    const flap = s.moving ? Math.abs(Math.sin((dog.phase || 0))) * (s.speed > 5 ? .7 : .2) : 0;
    dog.ears.forEach((e, i) => { const sx = i ? 1 : -1; e.rotation.z = dog.D.up ? -sx * .12 : sx * (.1 + flap); });
    dog.blink -= dt; if (dog.blink < 0) dog.blink = 1.5 + Math.random() * 4;
    const shut = s.pose === 'sleep' ? .1 : dog.blink < .12 ? .12 : sad ? .55 : 1;
    for (const e of dog.eyes) e.scale.y = shut;
    dog.tongue.visible = !!s.pant && s.pose !== 'sleep'; dog.tongue.position.y = -.022 + breathe * .3;
  };
  dog.setHeld = node => {
    for (const ch of [...dog.mouth.children]) if (ch !== dog.boneAcc) dog.mouth.remove(ch);
    if (dog.boneAcc) dog.boneAcc.visible = !node;
    if (node) dog.mouth.add(node);
  };
  return dog;
}
