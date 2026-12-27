// Uma única função de céu em GLSL usada pelo domo, pela névoa e pela água: horizonte, neblina e reflexo sempre combinam.
import * as THREE from '../vendor/three.module.min.js';
import { WATER_TOP } from '../world/blocks.js';
import { noiseTex } from './textures.js';

const C = h => ({ value: new THREE.Color(h) });
export const atmo = {
  uZenith: C('#2a5f9e'), uHorizon: C('#b8d4ea'), uGlow: C('#ffd9a0'), uSunCol: C('#ffffff'),
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
  uDay: { value: 1 }, uTime: { value: 0 }, uFogDist: { value: 420 }, uFar: { value: 640 },
  uUnder: { value: 0 }, uWaterY: { value: WATER_TOP }, uNoise: { value: noiseTex }, uCloud: { value: .5 }, uVision: { value: 0 },
};
export const ATMO_PARS = /* glsl */`
uniform vec3 uZenith, uHorizon, uGlow, uSunCol, uSunDir, uMoonDir;
uniform float uDay, uTime, uFogDist, uFar, uUnder, uWaterY, uCloud, uVision;
uniform sampler2D uNoise;
vec3 atmosphere(vec3 d) {
  float h = max(d.y, 0.), s = max(dot(d, uSunDir), 0.), low = exp(-h * 5.);
  vec3 c = mix(uZenith, uHorizon, exp(-h * 2.7));
  c += uGlow * (pow(s, 5.) * .30 * low + pow(s, 28.) * .35 + pow(s, 300.) * .6);
  c += vec3(.10, .13, .2) * pow(max(dot(d, uMoonDir), 0.), 60.) * (1. - uDay);
  return c;
}
float cloudShadow(vec2 p) {
  float n = texture2D(uNoise, p * .0011 + uTime * vec2(.0006, .0002)).r;
  return 1. - smoothstep(1. - uCloud, 1.25 - uCloud, n + .12) * .55 * uDay;
}
const vec3 WATER_K = vec3(.42, .115, .085);
vec3 waterScatter() { return vec3(.022, .066, .062) * (uDay * 1.6 + .03); }
vec3 applyFog(vec3 col, vec3 wpos) {
  vec3 v = wpos - cameraPosition;
  float d = length(v);
  if (uUnder > .5) return mix(waterScatter() * 1.6, col, exp(-d * WATER_K * .5));
  vec3 dir = v / max(d, .001);
  // neblina mais densa perto do chão; satura antes do fim do relevo distante para o horizonte nunca ter borda
  float f = 1. - exp(-pow(d / uFogDist, 1.6) * (1. + .5 * exp(-max(wpos.y - 34., 0.) * .06)));
  f = max(f, smoothstep(uFar * .74, uFar * .97, d));
  return mix(col, atmosphere(normalize(vec3(dir.x, max(dir.y, .0) * .6 + .015, dir.z))), f);
}`;

// Acrescenta a névoa a qualquer material embutido do Three.js.
export function withAtmosphere(mat, extra) {
  mat.onBeforeCompile = (sh, r) => {
    Object.assign(sh.uniforms, atmo);
    extra?.(sh, r);   // antes das declarações abaixo: elas entram logo após <common>, acima do código do `extra`
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <fog_vertex>', `{ vec4 wp = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
        #endif
        vWPos = (modelMatrix * wp).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${ATMO_PARS}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWPos);');
  };
  mat.customProgramCacheKey = () => 'atmo' + (extra ? extra.toString() : '');
  return mat;
}
