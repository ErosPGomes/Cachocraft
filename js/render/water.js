// Água do lago: refração do fundo com absorção por profundidade (Beer-Lambert), reflexo planar, espuma na margem e ondulações.
import * as THREE from '../vendor/three.module.min.js';
import { atmo, ATMO_PARS } from './atmosphere.js';

const RIPPLES = 12;
export const waterUni = {
  uScene: { value: null }, uDepth: { value: null }, uRefl: { value: null }, uReflOn: { value: 0 }, uReflM: { value: new THREE.Matrix4() },
  uRes: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(.08, 1200) },
  uRip: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0)) },
};
let ripI = 0;
// Anel de onda que se abre a partir de (x, z): nado, mergulho, objetos caindo na água.
export function ripple(x, z, force = 1) { waterUni.uRip.value[ripI++ % RIPPLES].set(x, z, atmo.uTime.value, force); }

export const waterMaterial = new THREE.ShaderMaterial({
  uniforms: { ...atmo, ...waterUni }, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
  vertexShader: /* glsl */`
attribute vec4 aData;
varying vec3 vP, vN; varying float vZ, vSky; varying vec4 vRefl;
uniform float uTime; uniform mat4 uReflM;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  if (normal.y > .5) w.y += (sin(w.x * .55 + uTime * 1.3) + sin(w.z * .7 + uTime * 1.05) + sin((w.x + w.z) * .31 - uTime * .8)) * .016;
  vP = w.xyz; vN = normal; vSky = aData.y / 255.;
  vRefl = uReflM * w;
  vec4 v = viewMatrix * w; vZ = -v.z;
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: /* glsl */`
varying vec3 vP, vN; varying float vZ, vSky; varying vec4 vRefl;
uniform sampler2D uScene, uDepth, uRefl; uniform float uReflOn; uniform vec2 uRes, uNF; uniform vec4 uRip[${RIPPLES}];
${ATMO_PARS}
float dist(vec2 uv) { float d = texture2D(uDepth, uv).x; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
void main() {
  vec2 suv = gl_FragCoord.xy / uRes;
  float bed = dist(suv);
  if (bed < vZ - .02) discard;                       // teste de profundidade manual contra a cena opaca
  vec3 v = normalize(vP - cameraPosition);
  float d = distance(vP, cameraPosition), perZ = d / max(vZ, .01);
  vec3 n = vN;
  vec2 slope = vec2(0.);
  if (abs(vN.y) > .5) {
    vec2 p = vP.xz;
    vec2 a = texture2D(uNoise, p * .035 + uTime * vec2(.010, .006)).ba - .5, b = texture2D(uNoise, p * .083 - uTime * vec2(.012, .017)).ba - .5, c = texture2D(uNoise, p * .29 + uTime * vec2(-.03, .035)).ba - .5;
    float gust = .55 + .9 * texture2D(uNoise, p * .006 + uTime * .004).r;   // rajadas: trechos lisos e trechos arrepiados
    slope = (a * .5 + b * .42 + c * .3 * exp(-d * .03)) * gust * .55;
    for (int i = 0; i < ${RIPPLES}; i++) {
      float t = uTime - uRip[i].z;
      if (t > 3.5) continue;
      vec2 q = p - uRip[i].xy; float r = length(q), w = r - t * 1.6;
      slope += q / max(r, .05) * cos(w * 9.) * exp(-w * w * 5.) * exp(-t * 1.3) * uRip[i].w * .35 * smoothstep(0., .25, r);
    }
    n = normalize(vec3(-slope.x, 1., -slope.y));
  }
  if (uUnder > .5) {                                  // superfície vista de baixo: janela de Snell
    n = -n;
    float c = max(dot(-v, n), 0.), tir = 1. - smoothstep(.5, .72, c);
    vec3 up = texture2D(uScene, clamp(suv + slope * .12, .001, .999)).rgb;
    gl_FragColor = vec4(applyFog(mix(up, waterScatter() * 2.2, tir * .85), vP), 1.);
    return;
  }
  float thick = max(0., bed - vZ) * perZ;
  vec2 off = slope * .16 * min(thick * .6, 1.) * min(1., 9. / d);
  vec2 ruv = clamp(suv + off, .001, .999);
  float bed2 = dist(ruv);
  if (bed2 < vZ) ruv = suv; else thick = (bed2 - vZ) * perZ;   // não refrata objetos que estão na frente da água
  vec3 refr = texture2D(uScene, ruv).rgb * exp(-thick * WATER_K * .8);
  refr += waterScatter() * (1. - exp(-thick * .3)) * vSky;
  vec3 r = reflect(v, n); r.y = abs(r.y);
  vec3 skyC = atmosphere(normalize(r + vec3(0., .02, 0.)));
  vec3 refl = mix(skyC, texture2D(uRefl, vRefl.xy / vRefl.w + slope * vec2(.1, .14)).rgb, uReflOn * step(.5, vN.y) * smoothstep(3., 1., abs(vP.y - uWaterY)));
  float fr = .02 + .98 * pow(1. - max(dot(-v, n), 0.), 5.);
  vec3 col = mix(refr, refl * mix(.15, 1., vSky), clamp(fr, 0., 1.));
  vec3 l = uDay > .1 ? uSunDir : uMoonDir;
  col += uSunCol * (pow(max(dot(r, l), 0.), 900.) * 5. + pow(max(dot(r, l), 0.), 120.) * .12) * vSky * cloudShadow(vP.xz);
  float deep = thick * max(abs(v.y), .15), fo = texture2D(uNoise, vP.xz * .21 + uTime * .012).r;
  float foam = smoothstep(.34 + sin(uTime * 1.1 + vP.x * .7 + vP.z * .5) * .08, .0, deep) * smoothstep(.42, .62, fo);
  col = mix(col, (uHorizon * .55 + uSunCol * .1) * vSky, foam * .55 * step(.5, vN.y));
  gl_FragColor = vec4(applyFog(col, vP), 1.);
}`,
});
