// Pessoa com formas contínuas (SDF), roupas e articulações em cotovelo e joelho. Olha para +Z.
// Mesma interface do cachorro (root, setSkin, animate, setHeld), então o jogador troca de um para o outro sem casos especiais.
import * as THREE from '../vendor/three.module.min.js';
import { HUMANS } from '../shared/data.js';
import { smooth, clamp } from '../shared/math.js';
import { sdfGeometry, smin, smax, ell, cap, rbox, rgb, mixc, len } from './sdf.js';
import { entityMaterial, entityLight } from '../render/materials.js';
import { boneMesh } from './dog.js';

const cache = new Map(), HIP = .88, KNEE = .43, SHOULDER = 1.38, ELBOW = .27;
function build(key) {
  if (cache.has(key)) return cache.get(key);
  const P = HUMANS[key], skin = rgb(P.skin), shirt = rgb(P.shirt), pants = rgb(P.pants), shoes = rgb(P.shoes), hair = rgb(P.hair), sole = rgb('#e6e2d8'), belt = rgb('#3a2a1e');
  const k = (c, m) => [c[0] * m, c[1] * m, c[2] * m], fold = (x, y, z, f) => 1 + Math.sin(y * f + Math.sin(x * 21) * 1.3 + z * 9) * .07;
  const torso = (x, y, z) => {
    let d = ell(x, y, z, 0, 1.24, 0, .165, .17, .105);
    d = smin(d, ell(x, y, z, 0, 1.03, 0, .14, .2, .098), .1); d = smin(d, ell(x, y, z, 0, .91, -.005, .148, .1, .105), .09);
    for (const s of [-1, 1]) d = smin(d, ell(x, y, z, s * .135, 1.352, -.005, .062, .05, .058), .09);
    if (P.coat) d = Math.min(d, Math.max(rbox(x, y, z, 0, .9, 0, .175, .2, .128, .07), -rbox(x, y, z, 0, .84, .12, .02, .2, .05, .01)));
    return smin(d, cap(x, y, z, 0, 1.38, -.005, 0, 1.5, .01, .056, .05), .03);
  };
  const torsoC = (x, y, z) => {
    if (y > 1.425 + z * .35 && Math.abs(x) < .1) return skin;
    if (P.coat && z > .06 && Math.abs(x) < .035 + Math.max(0, y - 1.15) * .25) return y > 1.0 ? rgb('#5fa9a6') : pants;
    if (!P.coat && y < .965) return y > .935 ? belt : k(pants, fold(x, y, z, 40));
    if (P.straw && z > .02 && ((y < 1.2 && Math.abs(x) < .11) || (Math.abs(Math.abs(x) - .09) < .02))) return k(pants, .95);
    return k(shirt, fold(x, y, z, 34));
  };
  const upArm = (x, y, z) => cap(x, y, z, 0, -.012, 0, 0, -ELBOW, 0, .05, .041), loArm = (x, y, z) => {
    let d = cap(x, y, z, 0, 0, 0, 0, -.22, .008, .042, .027);
    d = smin(d, ell(x, y, z, 0, -.275, .012, .021, .045, .036), .025);
    for (let i = 0; i < 4; i++) d = smin(d, cap(x, y, z, .002, -.3, -.012 + i * .017, 0, -.352 + Math.abs(i - 1.4) * .008, -.008 + i * .017, .0095, .0075), .008);
    return smin(d, cap(x, y, z, 0, -.255, .035, .002, -.3, .058, .011, .009), .014);
  };
  const thigh = (x, y, z) => cap(x, y, z, 0, .02, 0, 0, -KNEE + .02, .004, .082, .06), shin = (x, y, z) => {
    let d = cap(x, y, z, 0, 0, 0, 0, -.38, -.006, .06, .046); d = smin(d, ell(x, y, z, 0, -.13, -.022, .05, .11, .05), .04);
    const s = Math.max(smin(ell(x, y, z, 0, -.395, .07, .045, .048, .105), ell(x, y, z, 0, -.375, -.01, .044, .065, .055), .05), -(y + .443));
    return Math.min(smin(d, s, .012), rbox(x, y, z, 0, -.437, .05, .044, .012, .112, .011));
  };
  const head = (x, y, z) => {
    let d = ell(x, y, z, 0, .165, -.008, .078, .098, .094); d = smin(d, ell(x, y, z, 0, .095, .022, .058, .07, .066), .05);
    d = smin(d, ell(x, y, z, 0, .042, .06, .026, .02, .022), .035);
    d = smin(d, cap(x, y, z, 0, .15, .082, 0, .115, .1, .007, .0125), .014); for (const s of [-1, 1]) { d = smin(d, ell(x, y, z, s * .079, .128, -.008, .012, .03, .02), .01); d = smin(d, ell(x, y, z, s * .036, .1, .055, .028, .025, .025), .03); d = smax(d, -ell(x, y, z, s * .031, .147, .097, .018, .013, .02), .014); }
    d = smin(d, ell(x, y, z, 0, .068, .08, .021, .009, .01), .008); return smax(d, -ell(x, y, z, 0, .0675, .092, .024, .0014, .014), .004);
  };
  const headC = (x, y, z) => {
    let c = skin; const lip = smooth(.013, .006, len(x * .55, (y - .068) * 1.3)) * smooth(.06, .08, z);
    c = mixc(c, [skin[0] * .72, skin[1] * .38, skin[2] * .36], lip * .8);
    c = mixc(c, [skin[0] * 1.02, skin[1] * .72, skin[2] * .68], smooth(.032, .01, len(Math.abs(x) - .042, y - .105)) * .5);
    if (z > .05 && Math.abs(y - .171 + (Math.abs(x) - .032) ** 2 * 9) < .0055 && Math.abs(Math.abs(x) - .033) < .021) c = hair;
    return c;
  };
  const strand = (x, y, z) => Math.sin(Math.atan2(x, z) * 42 + Math.sin(y * 40) * 1.2) * .0022;
  const hairF = (x, y, z) => {
    let d = smax(ell(x, y, z, 0, .172, -.016, .09, .108, .104), -ell(x, y, z, 0, .088, .11, .085, .105, .098), .02);
    d = smax(d, -(y - .06), .02);
    if (P.hairStyle === 'long') d = smin(d, smax(ell(x, y, z, 0, .02, -.062, .095, .2, .055), -(y + .15), .02), .04);
    if (P.hairStyle === 'bun') d = smin(d, ell(x, y, z, 0, .225, -.105, .044, .044, .044), .015);
    return d + strand(x, y, z);
  };
  const hc = (x, y, z) => k(hair, .8 + .35 * Math.sin(Math.atan2(x, z) * 30 + y * 12) ** 2);
  const out = { P, G: {
    torso: sdfGeometry(torso, [-.24, .68, -.17, .24, 1.54, .17], .018, torsoC),
    upArm: sdfGeometry(upArm, [-.08, -.34, -.08, .08, .08, .08], .015, (x, y, z) => k(shirt, fold(x, y, z, 45))), loArm: sdfGeometry(loArm, [-.06, -.38, -.06, .06, .06, .09], .0085, (x, y, z) => (P.coat || P.hairStyle === 'long') && y > -.19 ? k(shirt, fold(x, y, z, 50)) : skin),
    thigh: sdfGeometry(thigh, [-.1, -.51, -.1, .1, .12, .1], .018, (x, y, z) => k(pants, fold(x, y, z, 36))), shin: sdfGeometry(shin, [-.08, -.47, -.1, .08, .08, .19], .012, (x, y, z) => y < -.43 ? sole : y < -.345 ? shoes : k(pants, fold(x, y, z, 40))),
    head: sdfGeometry(head, [-.11, -.01, -.13, .11, .28, .13], .0072, headC), hair: sdfGeometry(hairF, [-.13, -.18, -.18, .13, .3, .12], .0088, hc),
  } };
  cache.set(key, out);
  return out;
}

export function makeHuman(skin, scale = 1) {
  const root = new THREE.Group(), rig = new THREE.Group(); root.add(rig); root.scale.setScalar(scale);
  const light = entityLight(), body = entityMaterial({ vertexColors: true, roughness: .78 }, light), hairM = entityMaterial({ vertexColors: true, roughness: .5 }, light);
  const mat = (color, roughness = .6, metalness = 0) => entityMaterial({ color, roughness, metalness }, light);
  const h = { root, rig, light, wet: { value: 0 }, t: Math.random() * 10, arms: [], legs: [], hand: null, human: true, blink: 2, phase: 0 };
  const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
  const part = (g, parent, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); o.add(mesh(g, body)); parent.add(o); return o; };
  const ball = new THREE.SphereGeometry(1, 20, 14);

  h.setSkin = s => {
    h.skin = { ...s }; rig.clear();
    const { P, G } = build(HUMANS[s.human] ? s.human : 'tutora'), acc = s.acc || 'nenhum';
    h.upper = new THREE.Group(); h.upper.position.y = HIP; rig.add(h.upper);
    part(G.torso, h.upper, 0, -HIP, 0);
    h.legs = [-1, 1].map(x => { const g = part(G.thigh, rig, x * .082, HIP, 0); g.knee = part(G.shin, g, 0, -KNEE, 0); return g; });
    h.arms = [-1, 1].map(x => { const g = part(G.upArm, h.upper, x * .182, SHOULDER - HIP - .015, -.005); g.elbow = part(G.loArm, g, 0, -ELBOW, 0); if (x < 0) g.elbow.scale.x = -1; return g; });
    h.hand = new THREE.Group(); h.hand.position.set(0, -.3, .05); h.arms[1].elbow.add(h.hand);
    const hg = h.head = part(G.head, h.upper, 0, 1.46 - HIP, .01); hg.scale.setScalar(1.1); hg.add(mesh(G.hair, hairM));
    const eyeW = mat('#eeeae4', .15), iris = mat('#4a2f1c', .1), pup = mat('#0a0807', .05);
    h.eyes = [-1, 1].map(x => { const g = new THREE.Group(); g.position.set(x * .031, .147, .073); const w = mesh(ball, eyeW), i = mesh(ball, iris, 0, 0, .0075), p = mesh(ball, pup, 0, 0, .0105); w.scale.setScalar(.0145); i.scale.setScalar(.0082); p.scale.setScalar(.0058); g.add(w, i, p); hg.add(g); return g; });
    if (P.cap) { const c = mesh(new THREE.SphereGeometry(.105, 28, 12, 0, 6.283, 0, 1.5), mat(P.cap, .85), 0, .178, -.014); c.scale.set(.93, 1.02, 1.04); const b = mesh(new THREE.CylinderGeometry(.095, .1, .008, 24, 1, false, -1.25, 2.5), mat(P.cap, .85), 0, .185, .055); b.rotation.x = .12; hg.add(c, b); }
    if (P.straw) { const sm = mat('#d8bd83', .95); const b = mesh(new THREE.CylinderGeometry(.2, .205, .012, 32), sm, 0, .215, -.01), c = mesh(new THREE.SphereGeometry(.1, 24, 10, 0, 6.283, 0, 1.57), sm, 0, .215, -.012), r = mesh(new THREE.TorusGeometry(.099, .009, 8, 28), mat('#7a3b22', .8), 0, .226, -.012); r.rotation.x = Math.PI / 2; hg.add(b, c, r); }
    if (acc === 'bandana' || acc === 'pingente') { const r = mesh(new THREE.TorusGeometry(.066, acc === 'bandana' ? .02 : .005, 10, 28), acc === 'bandana' ? mat('#c43c3c', .9) : mat('#e8b93a', .25, 1), 0, 1.455 - HIP, .008); r.rotation.x = Math.PI / 2 - .25; h.upper.add(r); if (acc === 'pingente') { const b = boneMesh(.35, '#e8b93a', 1); b.position.set(0, 1.35 - HIP, .098); h.upper.add(b); } }
    if (acc === 'laco') for (const x of [-1, 1]) { const w = mesh(ball, mat('#e05c9a', .5), x * .034, .285, .01); w.scale.set(.034, .022, .012); w.rotation.z = x * .35; hg.add(w); }
    if (acc === 'oculos') { const gm = mat('#0c0c0e', .08); for (const x of [-1, 1]) { const l = mesh(ball, gm, x * .033, .147, .092); l.scale.set(.027, .021, .007); const t = mesh(new THREE.BoxGeometry(.004, .006, .1), gm, x * .07, .152, .045); hg.add(l, t); } hg.add(mesh(new THREE.BoxGeometry(.025, .005, .005), gm, 0, .152, .097)); }
    if (acc === 'chapeu') { const c = mesh(new THREE.ConeGeometry(.068, .19, 28), mat('#2f7fd6', .6), 0, .36, -.01); hg.add(c); const p = mesh(ball, mat('#e05c9a', 1), 0, .46, -.01); p.scale.setScalar(.022); hg.add(p); }
    if (acc === 'coroa') { const gm = mat('#e8b93a', .25, 1); gm.side = THREE.DoubleSide; hg.add(mesh(new THREE.CylinderGeometry(.094, .088, .04, 28, 1, true), gm, 0, .262, -.012)); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; hg.add(mesh(new THREE.ConeGeometry(.014, .045, 8), gm, Math.cos(a) * .091, .3, -.012 + Math.sin(a) * .091)); } }
    h.boneAcc = acc === 'osso' ? boneMesh(1) : null;
    if (h.boneAcc) { h.boneAcc.rotation.y = Math.PI / 2; h.hand.add(h.boneAcc); }
  };
  h.setSkin(skin);

  h.animate = (dt, s) => {
    h.t += dt;
    const t = h.t, run = s.speed > 5, [l0, l1] = h.legs, [a0, a1] = h.arms;
    rig.rotation.set(0, 0, 0); rig.position.set(0, 0, 0); h.upper.rotation.set(0, 0, 0); h.head.rotation.set(0, 0, 0);
    if (s.moving) {
      h.phase += dt * (run ? 11.5 : 5.2 + s.speed * .75);
      const p = h.phase, A = run ? .85 : .5, sw = Math.sin(p);
      l0.rotation.x = -sw * A; l1.rotation.x = sw * A;
      l0.knee.rotation.x = Math.max(0, Math.cos(p)) * A * 1.5 + .08; l1.knee.rotation.x = Math.max(0, -Math.cos(p)) * A * 1.5 + .08;
      a0.rotation.set(sw * A * .8, 0, -.07); a1.rotation.set(-sw * A * .8, 0, .07);
      a0.elbow.rotation.x = a1.elbow.rotation.x = run ? -1.35 : -.3;
      rig.position.y = Math.abs(Math.cos(p)) * (run ? .05 : .022) - .02;
      h.upper.rotation.set(run ? .16 : .04, -sw * .08, 0);
    } else {
      const b = Math.sin(t * 1.7) * .012;
      l0.rotation.x = l1.rotation.x = 0; l0.knee.rotation.x = l1.knee.rotation.x = .02;
      a0.rotation.set(b, 0, -.09 - b); a1.rotation.set(b, 0, .09 + b); a0.elbow.rotation.x = a1.elbow.rotation.x = -.16;
      h.head.rotation.y = Math.sin(t * .4) * Math.sin(t * .17) * .3;
    }
    if (s.pose === 'swim') {
      const p = t * (s.moving ? 6 : 3); rig.rotation.x = s.moving ? 1.05 : .12; rig.position.y = s.moving ? .55 : 0; if (s.moving) rig.position.z = -.7;
      l0.rotation.x = Math.sin(p * 1.6) * .3; l1.rotation.x = -l0.rotation.x; l0.knee.rotation.x = l1.knee.rotation.x = .25;
      a0.rotation.set(s.moving ? -2.4 + Math.sin(p) * .9 : -.5, 0, -.5 - Math.cos(p) * .4); a1.rotation.set(s.moving ? -2.4 + Math.sin(p) * .9 : -.5, 0, .5 + Math.cos(p) * .4); if (s.moving) h.head.rotation.x = -.85;
    }
    if (s.swing) { a1.rotation.x = -1.25 + Math.sin(t * 16) * .55; a1.elbow.rotation.x = -.5; }
    if (s.eat) { a1.rotation.set(-1.15, 0, -.25); a1.elbow.rotation.x = -1.75; h.head.rotation.x = Math.sin(t * 14) * .05; }
    if (s.lookX !== undefined && s.pose !== 'swim') h.head.rotation.x += clamp(s.lookX, -.7, .7);
    if (s.sneak) { h.upper.rotation.x = .5; h.head.rotation.x -= .35; for (const l of h.legs) { l.rotation.x -= .55; l.knee.rotation.x += .95; } rig.position.y = -.13; }
    if (s.pose === 'sick') { rig.rotation.x = -Math.PI / 2; rig.position.set(0, .12, .8); }
    h.blink -= dt; if (h.blink < 0) h.blink = 2 + Math.random() * 4;
    for (const e of h.eyes) e.scale.y = h.blink < .11 ? .1 : 1;
  };
  h.setHeld = node => {
    for (const ch of [...h.hand.children]) if (ch !== h.boneAcc) h.hand.remove(ch);
    if (h.boneAcc) h.boneAcc.visible = !node;
    if (node) h.hand.add(node);
  };
  return h;
}
