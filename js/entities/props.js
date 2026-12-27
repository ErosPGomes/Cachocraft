// Adereços do quintal: potinhos, torneira e saco de ração.
import * as THREE from '../vendor/three.module.min.js';
import { scene } from '../scene.js';
import { simple } from '../render/materials.js';
import { BOWLS, GROUND } from '../world/worldgen.js';

const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
function bowl(kind, color, fill, rough) {
  const { x, z } = BOWLS[kind], g = new THREE.Group();
  const profile = [[0, .02], [.2, .02], [.24, .13], [.265, .145], [.29, .13], [.32, 0], [0, 0]].map(p => new THREE.Vector2(...p));
  const inner = mesh(new THREE.CylinderGeometry(.235, .205, .02, 28), simple(fill, rough));
  g.add(mesh(new THREE.LatheGeometry(profile, 36), simple(color, .35)), inner);
  if (kind === 'food') for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * .19, k = mesh(new THREE.SphereGeometry(.03, 8, 6), simple(i % 2 ? '#8e5a30' : '#a9713f', .95), Math.cos(a) * r, .012, Math.sin(a) * r); k.scale.y = .7; inner.add(k); }
  g.position.set(x, GROUND, z); scene.add(g);
  return { g, inner, x, y: GROUND, z, level: .6, kind };
}
export const foodBowl = bowl('food', '#b8322f', '#6b4426', .95), waterBowl = bowl('water', '#2b69ad', '#5d93a8', .04);
export function updateBowls() { for (const b of [foodBowl, waterBowl]) { b.inner.visible = b.level > .05; b.inner.position.y = .03 + b.level * .085; } }

export const faucet = new THREE.Group(), bag = new THREE.Group();
{
  const brass = simple('#b08d4a', .3, 1), steel = simple('#8d959c', .35, 1);
  const pipe = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0, .7, 0], [0, .86, .03], [0, .9, .13], [0, .86, .22], [0, .78, .235]].map(p => new THREE.Vector3(...p))), 32, .032, 12);
  faucet.add(mesh(pipe, steel), mesh(new THREE.TorusGeometry(.06, .013, 8, 22), brass, 0, .97, .06), mesh(new THREE.CylinderGeometry(.012, .012, .09, 8), brass, 0, .93, .06), mesh(new THREE.CylinderGeometry(.09, .11, .06, 20), simple('#77736c', .9), 0, .03, 0));
  faucet.children[1].rotation.x = Math.PI / 2;
  faucet.position.set(BOWLS.faucet.x, GROUND, BOWLS.faucet.z);
  const burlap = simple('#b99a68', 1), s = mesh(new THREE.SphereGeometry(.34, 24, 18), burlap, 0, .34, 0); s.scale.set(1, 1.12, .72);
  const neck = mesh(new THREE.CylinderGeometry(.2, .1, .16, 20), burlap, 0, .76, 0), tie = mesh(new THREE.TorusGeometry(.115, .018, 8, 22), simple('#6d4a2c', .9), 0, .7, 0); tie.rotation.x = Math.PI / 2;
  const label = mesh(new THREE.BoxGeometry(.3, .2, .02), simple('#a83c2c', .8), 0, .36, .238), bone = mesh(new THREE.CapsuleGeometry(.018, .13, 4, 10), simple('#efe3c6'), 0, .36, .252); bone.rotation.z = Math.PI / 2;
  bag.add(s, neck, tie, label, bone);
  bag.position.set(BOWLS.bag.x, GROUND, BOWLS.bag.z);
  scene.add(faucet, bag);
}
