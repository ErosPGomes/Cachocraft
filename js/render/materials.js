// Materiais do mundo (terreno, folhagem, relevo distante) e fábrica de materiais das entidades.
import * as THREE from '../vendor/three.module.min.js';
import { LAYER } from '../world/blocks.js';
import { withAtmosphere } from './atmosphere.js';
import { waterMaterial } from './water.js';
import { albedoTex, detailTex } from './textures.js';

const tex = { uAlb: { value: albedoTex }, uDet: { value: detailTex } };
export const lampColor = { value: new THREE.Color(1, .52, .2).multiplyScalar(2.6) };

const VERT_PARS = /* glsl */`#include <common>
attribute vec4 aData, aExtra;
varying vec2 vTUv; varying vec4 vLit; varying float vTint; flat varying float vLayer;
uniform float uTime, uGrassR;`;
export const grassRange = { value: 60 };
const WIND = /* glsl */`#include <begin_vertex>
vTUv = uv; vLayer = aData.x; vLit = vec4(aData.yzw / 255., aExtra.z); vTint = aExtra.x;
if (aExtra.y > 0.) {
  vec3 w = (modelMatrix * vec4(position, 1.)).xyz;
  float g = sin(uTime * .7 + w.x * .06 + w.z * .04) * .5 + .7;
  transformed.x += (sin(uTime * 1.9 + w.x * .9 + w.y * .7) * .11 + sin(uTime * 4.3 + w.z * 2.1) * .03) * aExtra.y * g;
  // tufos baixos afundam no chão com a distância: somem sem estalo e sem serrilhar no horizonte
  if (abs(aData.x - BLADES) < .5) transformed.y -= .5 * smoothstep(uGrassR * .5, uGrassR * .95, distance(w.xz, cameraPosition.xz));
  transformed.z += (cos(uTime * 1.6 + w.z * .8 + w.y * .5) * .09) * aExtra.y * g;
}`.replace('BLADES', LAYER.blades.toFixed(1));
// alfa reforçado por nível de mip: sem isso as copas "derretem" à distância, porque a média dos texels cai abaixo do corte
const SAMPLE = /* glsl */`
vec4 texA = texture(uAlb, vec3(vTUv, vLayer));
vec2 texel = fwidth(vTUv * 128.);
float lod = max(0., log2(max(texel.x, texel.y)));
if (texA.a * (1. + lod * .28) < .5) discard;`;

function terrain(sh, foliage) {
  Object.assign(sh.uniforms, tex, { uLamp: lampColor, uGrassR: grassRange });
  sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <begin_vertex>', WIND);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', /* glsl */`#include <common>
uniform highp sampler2DArray uAlb, uDet; uniform vec3 uLamp;
varying vec2 vTUv; varying vec4 vLit; varying float vTint; flat varying float vLayer;
float caustic(vec2 p) {
  vec2 a = texture2D(uNoise, p * .11 + uTime * vec2(.013, .009)).ba, b = texture2D(uNoise, p * .087 - uTime * vec2(.011, .014)).ba;
  return pow(clamp(1. - length(a + b - 1.) * 2.6, 0., 1.), 3.);
}`)
    .replace('#include <map_fragment>', /* glsl */`${SAMPLE}
vec4 texN = texture(uDet, vec3(vTUv, vLayer));
diffuseColor.rgb = texA.rgb;
float macro = texture2D(uNoise, vWPos.xz * .012).r, macro2 = texture2D(uNoise, vWPos.xz * .045 + .3).g;
${foliage ? '' : 'diffuseColor.rgb *= .84 + macro2 * .32;'}
// verdes variam com a umidade da região e com manchas largas, como num pasto real
if (texA.g > texA.r * 1.08 && texA.g > texA.b * 1.15) {
  float dry = clamp(vTint + (macro - .5) * .9, 0., 1.);
  diffuseColor.rgb *= mix(vec3(.88, 1.0, .82), vec3(1.46, 1.16, .88), dry);
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .55, .15))), diffuseColor.rgb, .82);
}`)
    .replace('#include <roughnessmap_fragment>', foliage ? 'float roughnessFactor = 1.;' : 'float roughnessFactor = texN.b;')
    .replace('#include <normal_fragment_maps>', foliage ? 'normal = normalize(vNormal);' : /* glsl */`{
  vec3 wn = inverseTransformDirection(vNormal, viewMatrix), wt, wb;
  if (abs(wn.y) > .5) { wt = vec3(1., 0., 0.); wb = vec3(0., 0., 1.); }
  else { wt = vec3(abs(wn.z) , 0., abs(wn.x)); wb = vec3(0., 1., 0.); }
  vec2 nm = (texN.xy * 2. - 1.) * exp(-length(vWPos - cameraPosition) * .02);
  normal = normalize(mat3(viewMatrix) * normalize(wn + wt * nm.x + wb * nm.y));
}`)
    .replace('#include <aomap_fragment>', /* glsl */`
float skyL = max(pow(vLit.x, 1.6), uVision * .7), ao = vLit.z;
// só o que toca a água absorve luz: buracos e cavernas secas abaixo do nível do lago não ficam azuis
float under = max(0., uWaterY - vWPos.y) * vLit.w;
vec3 absorb = exp(-under * WATER_K * .9);
float direct = smoothstep(.1, .55, vLit.x) * cloudShadow(vWPos.xz) * mix(1., ao, .45);
if (under > 0. && vLit.x > .2) direct *= .55 + caustic(vWPos.xz + vWPos.y * .4) * 2.6 * exp(-under * .12);
reflectedLight.directDiffuse *= direct * absorb;
reflectedLight.directSpecular *= direct * (under > 0. ? 0. : 1.);
reflectedLight.indirectDiffuse *= (skyL * .97 + .014) * mix(1., ao, .85) * absorb;
reflectedLight.indirectSpecular *= skyL * ao;
reflectedLight.indirectDiffuse += diffuseColor.rgb * uLamp * vLit.y * vLit.y * ao;
${foliage ? `// luz do sol atravessando a folha
vec3 vd = normalize(vWPos - cameraPosition);
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., 1.1, .5) * uSunCol * pow(max(dot(vd, uSunDir), 0.), 4.) * direct * .35 * vLit.z;` : `
if (vLayer > ${'LANTERN'} - .5 && vLayer < ${'LANTERN'} + .5 && texA.r > .7) totalEmissiveRadiance += texA.rgb * vec3(4.5, 2.8, 1.2);`}`);
}
const make = (foliage, opts) => {
  const m = new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, ...opts });
  withAtmosphere(m, sh => { terrain(sh, foliage); sh.fragmentShader = sh.fragmentShader.replaceAll('LANTERN', LAYER.lantern.toFixed(1)); });
  m.customProgramCacheKey = () => 'terrain' + foliage;
  return m;
};
const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
depth.onBeforeCompile = sh => {
  Object.assign(sh.uniforms, tex, { uTime: { value: 0 }, uGrassR: grassRange });
  depth.userData.time = sh.uniforms.uTime;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <begin_vertex>', WIND);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uAlb;\nvarying vec2 vTUv; flat varying float vLayer;')
    .replace('#include <map_fragment>', SAMPLE);
};
export const chunkMaterials = {
  solid: make(false, { side: THREE.FrontSide }), leaves: make(true, { side: THREE.DoubleSide }), grass: make(true, { side: THREE.DoubleSide }),
  water: waterMaterial, depth,
};

// Relevo distante: recortado onde já existem blocos de verdade.
const hole = { value: new THREE.Vector3() };
export const farMaterial = withAtmosphere(new THREE.MeshLambertMaterial({ color: 0xffffff }), sh => {
  sh.uniforms.uHole = hole;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; varying vec4 vCol; uniform vec3 uHole;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCol = aCol;
      { vec2 q = (modelMatrix * vec4(position, 1.)).xz; transformed.y -= 3.5 * (1. - smoothstep(uHole.z, uHole.z + 50., distance(q, uHole.xy))) * (1. - aCol.a); }`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vCol; uniform vec3 uHole;')
    .replace('#include <map_fragment>', `if (distance(vWPos.xz, uHole.xy) < uHole.z) discard;
      diffuseColor.rgb = pow(vCol.rgb, vec3(2.2)) * (.7 + .6 * texture2D(uNoise, vWPos.xz * .021).r) * (.8 + .4 * texture2D(uNoise, vWPos.xz * .11).g);`)
    .replace('#include <aomap_fragment>', `reflectedLight.directDiffuse *= cloudShadow(vWPos.xz);
      if (vCol.a > .5) { vec3 v = normalize(vWPos - cameraPosition); float fr = .02 + .55 * pow(1. - abs(v.y), 5.); totalEmissiveRadiance += atmosphere(normalize(vec3(v.x, abs(v.y) + .22, v.z))) * fr; }`);
});
farMaterial.customProgramCacheKey = () => 'far';
farMaterial.userData.hole = hole;

// ---------- entidades ----------
// `light` é um uniform por entidade (x = céu, y = lâmpada, z = 1 se está na água): o cachorro escurece dentro da caverna e brilha perto da lanterna.
export const entityLight = () => ({ value: new THREE.Vector3(1, 0, 0) });
// Itens, adereços e carrapatos ficam sempre perto do jogador, então acompanham a luz dele.
export const defaultLight = entityLight();
export function entityMaterial(opts, light = defaultLight, extra) {
  const m = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, ...opts });
  // sem mapa de ambiente, metal puro só reflete preto: limita para manter a cor do ouro e do latão
  m.metalness = Math.min(m.metalness, .35);
  withAtmosphere(m, sh => {
    sh.uniforms.uLit = light; sh.uniforms.uLamp = lampColor;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLit; uniform vec3 uLamp;')
      .replace('#include <aomap_fragment>', `float sk = max(uLit.x * uLit.x, uVision * .7), dl = smoothstep(.1, .55, uLit.x) * cloudShadow(vWPos.xz);
        vec3 absorb = exp(-max(0., uWaterY - vWPos.y) * uLit.z * WATER_K * .9);
        reflectedLight.directDiffuse *= dl * absorb; reflectedLight.directSpecular *= dl;
        reflectedLight.indirectDiffuse *= (sk * .97 + .03) * absorb; reflectedLight.indirectSpecular *= sk;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uLamp * uLit.y * uLit.y;`);
    extra?.(sh);
  });
  m.customProgramCacheKey = () => 'entity' + (extra ? extra.toString() : '');
  return m;
}
const simpleCache = new Map();
export function simple(color, roughness = .8, metalness = 0) {
  const k = color + '|' + roughness + '|' + metalness;
  if (!simpleCache.has(k)) simpleCache.set(k, entityMaterial({ color, roughness, metalness }));
  return simpleCache.get(k);
}
