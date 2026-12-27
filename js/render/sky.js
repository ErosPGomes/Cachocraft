// Céu, sol, lua, nuvens e ciclo do dia. Cores em espaço linear (HDR), interpoladas pela altura do sol.
import * as THREE from '../vendor/three.module.min.js';
import { atmo, ATMO_PARS } from './atmosphere.js';
import { lampColor, chunkMaterials } from './materials.js';
import { clamp, lerp, smooth } from '../shared/math.js';

export const DAY_LEN = 720;   // segundos por dia
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
  uniforms: atmo, side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position * 900. + cameraPosition, 1.); gl_Position.z = gl_Position.w * .99999; }',
  fragmentShader: /* glsl */`varying vec3 vD;
${ATMO_PARS}
float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float dens(vec2 p) {
  vec4 a = texture2D(uNoise, p * .16), b = texture2D(uNoise, p * .53 + .37), c = texture2D(uNoise, p * 1.7 + .11);
  return a.r * .6 + b.g * .28 + c.r * .12;
}
void main() {
  vec3 d = normalize(vD);
  vec3 c = atmosphere(d);
  float night = 1. - uDay;
  if (night > .02 && d.y > 0.) {
    vec3 q = d * 190.; vec3 id = floor(q); float r = h3(id);
    if (r > .985) { float s = smoothstep(.34, .0, length(fract(q) - .5)); c += mix(vec3(.7, .8, 1.), vec3(1., .85, .7), fract(r * 77.)) * s * (r - .985) * 90. * night * night * smoothstep(0., .25, d.y) * (.75 + .25 * sin(uTime * 2. + r * 900.)); }
    vec3 g = normalize(vec3(.5, .35, .8)); float band = exp(-pow(dot(d, g) * 4., 2.));
    c += vec3(.010, .012, .020) * band * (dens(d.xz * 2.) * 2.) * night;
  }
  float s = dot(d, uSunDir);
  c += uSunCol * smoothstep(.99955, .99975, s) * 14. * smoothstep(-.03, .01, d.y);
  float m = dot(d, uMoonDir);
  if (m > .9993 && night > .05) { vec3 u = normalize(cross(uMoonDir, vec3(0., 1., 0.))), w = cross(u, uMoonDir); vec2 p = vec2(dot(d, u), dot(d, w)) * 26.; c += vec3(.85, .9, 1.) * (.55 + .6 * texture2D(uNoise, p * .22 + .4).r) * smoothstep(.9993, .99945, m) * night * 1.4; }
  if (d.y > .015) {
    vec2 p = d.xz / (d.y + .09) * .62 + uTime * vec2(.0022, .0009) + cameraPosition.xz * .0004;
    float cov = 1. - uCloud, n = dens(p), a = smoothstep(cov, cov + .2, n);
    if (a > 0.) {
      vec2 toSun = normalize(uSunDir.xz + 1e-4) * .055 * (1. - uSunDir.y * .6);
      float sh = smoothstep(cov - .02, cov + .34, dens(p + toSun)), sil = pow(max(s, 0.), 12.);
      vec3 lit = uSunCol * .30 + uHorizon * .55 + uZenith * .3, dark = uHorizon * .42 + uZenith * .35 + uSunCol * .03;
      vec3 cc = mix(lit, dark, sh) + uSunCol * sil * (1. - a) * .5;
      c = mix(c, cc, a * smoothstep(.015, .16, d.y) * .94);
    }
  }
  gl_FragColor = vec4(c, 1.);
}`,
}));
sky.frustumCulled = false;
sky.renderOrder = 10;   // desenhado por último entre os opacos: o teste de profundidade descarta o que o terreno já cobriu

export const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
sun.shadow.bias = -.0004; sun.shadow.normalBias = .05;
const hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1);
export function initSky(scene) { scene.add(sky, sun, sun.target, hemi); }
export function setShadow(size, range) {
  sun.castShadow = size > 0;
  if (!size) return;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.map?.dispose(); sun.shadow.map = null;
  Object.assign(sun.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: 260 });
  sun.shadow.camera.updateProjectionMatrix();
}

//      altura     zênite              horizonte           halo do sol        luz direta          céu ambiente        chão ambiente
const KEYS = [
  [-.22, [.0030, .0056, .0150], [.0095, .0150, .0310], [.000, .000, .000], [.170, .240, .420], [.075, .110, .200], [.030, .038, .055]],
  [-.07, [.0110, .0190, .0520], [.0750, .0600, .0800], [.250, .080, .030], [.110, .120, .190], [.120, .140, .230], [.040, .042, .055]],
  [ .02, [.0420, .0850, .2100], [.5200, .3000, .1900], [1.10, .420, .110], [1.90, .800, .260], [.300, .300, .420], [.090, .075, .060]],
  [ .16, [.0700, .1700, .4200], [.6600, .6000, .5400], [.850, .480, .200], [4.20, 2.90, 1.70], [.520, .640, .860], [.200, .180, .120]],
  [ .42, [.0820, .2150, .5200], [.6600, .8200, .9800], [.400, .310, .200], [5.60, 4.90, 3.90], [.660, .850, 1.12], [.270, .260, .170]],
  [ .95, [.0750, .2050, .5200], [.6400, .8300, 1.020], [.300, .270, .210], [6.20, 5.70, 4.90], [.720, .920, 1.20], [.300, .300, .200]],
];
const cur = KEYS[0].slice(1).map(a => [...a]);
function palette(sy) {
  let i = 0;
  while (i < KEYS.length - 2 && sy > KEYS[i + 1][0]) i++;
  const t = smooth(KEYS[i][0], KEYS[i + 1][0], sy);
  for (let k = 0; k < 6; k++) for (let c = 0; c < 3; c++) cur[k][c] = lerp(KEYS[i][k + 1][c], KEYS[i + 1][k + 1][c], t);
  return cur;
}
export const day = { k: 1, night: false, hour: 12, exposure: 1 };
const lightDir = new THREE.Vector3(), right = new THREE.Vector3(), upv = new THREE.Vector3(), snap = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
export function updateSky(dt, state, focus, cam, indoor) {
  state.dayT = (state.dayT + dt / DAY_LEN) % 1;
  // o dia ocupa ~60% do ciclo: a noite existe, mas não domina a sessão
  const a = state.dayT < .6 ? state.dayT / .6 * Math.PI : Math.PI + (state.dayT - .6) / .4 * Math.PI, sy = Math.sin(a);
  atmo.uTime.value = (atmo.uTime.value + dt) % 3600;
  atmo.uSunDir.value.set(Math.cos(a) * .86, sy, .42).normalize();
  atmo.uMoonDir.value.set(-Math.cos(a) * .8, -sy, .5).normalize();
  day.k = smooth(-.12, .12, sy); day.night = day.k < .25; day.hour = (6 + (state.dayT < .6 ? state.dayT / .6 * 12 : 12 + (state.dayT - .6) / .4 * 12)) % 24;
  atmo.uDay.value = day.k;
  atmo.uCloud.value = .44 + .1 * Math.sin(state.dayT * 12.566 + 1);
  const p = palette(sy), sunUp = sy > -.05;
  atmo.uZenith.value.setRGB(...p[0]); atmo.uHorizon.value.setRGB(...p[1]); atmo.uGlow.value.setRGB(...p[2]); atmo.uSunCol.value.setRGB(...p[3]);
  const vis = atmo.uVision.value * .5;   // visão noturna: piso de luz ambiente
  hemi.color.setRGB(...p[4].map(v => Math.max(v, vis))); hemi.groundColor.setRGB(...p[5].map(v => Math.max(v, vis * .6))); hemi.intensity = 2.7;
  sun.color.setRGB(...p[3]);
  lightDir.copy(sunUp ? atmo.uSunDir.value : atmo.uMoonDir.value);
  lightDir.y = Math.max(lightDir.y, .12); lightDir.normalize();
  // centro da sombra preso à grade de texels: sem isso as bordas cintilam ao andar
  const range = sun.shadow.camera.right, texel = range * 2 / sun.shadow.mapSize.x;
  right.crossVectors(Y, lightDir).normalize(); upv.crossVectors(lightDir, right);
  snap.set(focus.x, focus.y, focus.z);
  const r = snap.dot(right), u = snap.dot(upv);
  snap.addScaledVector(right, Math.round(r / texel) * texel - r).addScaledVector(upv, Math.round(u / texel) * texel - u);
  sun.target.position.copy(snap); sun.position.copy(snap).addScaledVector(lightDir, 130);
  if (chunkMaterials.depth.userData.time) chunkMaterials.depth.userData.time.value = atmo.uTime.value;
  lampColor.value.setRGB(1, .5, .19).multiplyScalar(2.2 + Math.sin(atmo.uTime.value * 11) * .04);
  // adaptação do olho: abre no escuro e em ambientes fechados
  const want = lerp(3.6, 1, day.k) * lerp(1, 1.7, clamp(1 - indoor, 0, 1) * day.k);
  day.exposure += (want - day.exposure) * Math.min(1, dt * 1.5);
}
