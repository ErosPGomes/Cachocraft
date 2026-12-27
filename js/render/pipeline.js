// Quadro completo: reflexo → cena opaca (HDR + profundidade) → água → brilho/raios → tonemap → FXAA.
import * as THREE from '../vendor/three.module.min.js';
import { waterUni } from './water.js';
import { atmo } from './atmosphere.js';
import { day, setShadow } from './sky.js';
import { WATER_TOP } from '../world/blocks.js';
import { LAYER_WATER, LAYER_DETAIL } from '../world/world.js';

export const QUALITY = {
  baixa: { name: 'Baixa', scale: .75, msaa: 0, reflect: 0, bloom: false, shadow: 1024, range: 36, radius: 5, grass: 24, far: true },
  media: { name: 'Média', scale: 1, msaa: 0, reflect: .4, bloom: true, shadow: 2048, range: 48, radius: 7, grass: 48, far: true },
  alta: { name: 'Alta', scale: 1, msaa: 4, reflect: .6, bloom: true, shadow: 3072, range: 64, radius: 9, grass: 80, far: true },
};
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadScene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false; quadScene.add(quad);
const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, depthTest: false, depthWrite: false });
const T = () => ({ value: null }), V2 = () => ({ value: new THREE.Vector2() });

const copy = pass({ t: T() }, 'uniform sampler2D t; void main() { gl_FragColor = texture2D(t, vUv); }');
const down = pass({ t: T(), px: V2(), first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first;
void main() { vec3 c = texture2D(t, vUv).rgb * .5; for (int i = 0; i < 4; i++) c += texture2D(t, vUv + px * vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.)).rgb * .125;
  if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.1, 3., l); c = min(c, 12.); }
  gl_FragColor = vec4(c, 1.); }`);
const up = pass({ t: T(), px: V2() }, `uniform sampler2D t; uniform vec2 px;
void main() { vec3 c = vec3(0.); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(t, vUv + px * vec2(i, j)).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16., 1.); }`);
up.blending = THREE.AdditiveBlending; up.transparent = true;
const rays = pass({ t: T(), d: T(), sun: V2(), k: { value: 0 } }, `uniform sampler2D t, d; uniform vec2 sun; uniform float k;
void main() { vec2 s = (sun - vUv) / 28.; vec2 p = vUv + s * fract(sin(dot(gl_FragCoord.xy, vec2(12.98, 78.23))) * 43758.5); vec3 c = vec3(0.); float w = 1.;
  for (int i = 0; i < 28; i++) { if (texture2D(d, p).x > .99998) c += min(texture2D(t, p).rgb, 6.) * w; w *= .955; p += s; }
  gl_FragColor = vec4(c / 28. * k, 1.); }`);
const final = pass({ t: T(), bloom: T(), ray: T(), bk: { value: 0 }, rk: { value: 0 }, expo: { value: 1 }, under: { value: 0 }, time: { value: 0 }, hurt: { value: 0 }, down: { value: 0 } }, `
uniform sampler2D t, bloom, ray; uniform float bk, rk, expo, under, time, hurt, down;
vec3 aces(vec3 v) {
  v = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * v;
  v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081);
  return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * v, 0., 1.);
}
void main() {
  vec2 uv = vUv;
  if (under > .5) uv += vec2(sin(uv.y * 22. + time * 1.8), cos(uv.x * 18. + time * 1.5)) * .0022;
  vec3 c = texture2D(t, uv).rgb + texture2D(bloom, uv).rgb * bk + texture2D(ray, uv).rgb * rk;
  c = aces(c * expo);
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, 1.02);
  vec2 q = vUv - .5; float v = dot(q, q);
  c *= 1. - v * .42;
  c = mix(c, vec3(l * .9, l * .12, l * .1), hurt * smoothstep(.05, .5, v) * .8);
  c *= 1. - down * .8;
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;   // dithering: evita faixas no céu
  gl_FragColor = vec4(c, dot(c, vec3(.299, .587, .114)));
}`);
const fxaa = pass({ t: T(), px: V2() }, `uniform sampler2D t; uniform vec2 px;
void main() {
  vec4 M = texture2D(t, vUv); float nw = texture2D(t, vUv - px).a, ne = texture2D(t, vUv + vec2(px.x, -px.y)).a, sw = texture2D(t, vUv + vec2(-px.x, px.y)).a, se = texture2D(t, vUv + px).a;
  float lo = min(M.a, min(min(nw, ne), min(sw, se))), hi = max(M.a, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(.04, hi * .11)) { gl_FragColor = vec4(M.rgb, 1.); return; }
  vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * .03125, .0078)), -8., 8.) * px;
  vec3 a = .5 * (texture2D(t, vUv + dir * (1. / 3. - .5)).rgb + texture2D(t, vUv + dir * (2. / 3. - .5)).rgb);
  vec4 b0 = texture2D(t, vUv - dir * .5), b1 = texture2D(t, vUv + dir * .5); vec4 b = vec4(a, 0.) * .5 + .25 * (b0 + b1); float lb = .5 * (texture2D(t, vUv + dir * (1. / 3. - .5)).a + texture2D(t, vUv + dir * (2. / 3. - .5)).a) * .5 + .25 * (b0.a + b1.a);
  gl_FragColor = vec4(lb < lo || lb > hi ? a : b.rgb, 1.);
}`);

export function createPipeline(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) throw new Error('sem WebGL2');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const camera = new THREE.PerspectiveCamera(70, 1, .08, 1200);
  let q = QUALITY.media, rt = {}, w = 1, h = 1;
  const HALF = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };

  function allocate() {
    for (const r of Object.values(rt)) (Array.isArray(r) ? r : [r]).forEach(x => x?.dispose());
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * q.scale);
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    ({ x: w, y: h } = renderer.getDrawingBufferSize(new THREE.Vector2()));
    const R = (k, o) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), { ...HALF, ...o });
    rt = {
      scene: R(1, { depthBuffer: true, samples: q.msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }),
      water: R(1), ldr: new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }),
      refl: q.reflect ? R(q.reflect, { depthBuffer: true }) : null,
      bloom: q.bloom ? [2, 4, 8, 16, 32].map(k => R(1 / k)) : [], rays: q.bloom ? R(.25) : null,
    };
    waterUni.uScene.value = rt.scene.texture; waterUni.uDepth.value = rt.scene.depthTexture; waterUni.uRefl.value = rt.refl?.texture || null;
    waterUni.uRes.value.set(w, h); waterUni.uNF.value.set(camera.near, camera.far);
  }
  function setQuality(key) { q = QUALITY[key] || QUALITY.media; setShadow(q.shadow, q.range); allocate(); return q; }
  const blit = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };

  // Câmera espelhada no plano da água, com plano de corte oblíquo para não refletir o que está submerso.
  const vcam = new THREE.PerspectiveCamera(), rot = new THREE.Matrix4(), look = new THREE.Vector3(), upv = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4(), N = new THREE.Vector3(0, 1, 0), P0 = new THREE.Vector3(0, WATER_TOP, 0);
  function renderReflection(scene) {
    camera.updateMatrixWorld();
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camera.position);
    vcam.position.copy(camera.position); vcam.position.y = 2 * WATER_TOP - vcam.position.y;
    look.y = 2 * WATER_TOP - look.y;
    upv.set(0, 1, 0).applyMatrix4(rot); upv.y *= -1;
    vcam.up.copy(upv); vcam.lookAt(look);
    vcam.near = camera.near; vcam.far = camera.far;
    vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(camera.projectionMatrix);
    // projeta um ponto do mundo na textura de reflexo
    waterUni.uReflM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(N, P0).applyMatrix4(vcam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = vcam.projectionMatrix.elements;
    qv.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(qv));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - .003; e[14] = clip.w;
    vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();
    vcam.layers.set(0);
    renderer.setRenderTarget(rt.refl); renderer.clear(); renderer.render(scene, vcam);
  }
  const sunP = new THREE.Vector3(), fx = { hurt: 0, down: 0 };
  function render(scene, waterNear) {
    renderer.info.reset();
    const under = atmo.uUnder.value > .5;
    const refl = rt.refl && waterNear && !under;
    waterUni.uReflOn.value = refl ? 1 : 0;
    renderer.shadowMap.autoUpdate = true;
    if (refl) { renderReflection(scene); renderer.shadowMap.autoUpdate = false; }
    camera.layers.set(0); camera.layers.enable(LAYER_DETAIL);
    renderer.setRenderTarget(rt.scene); renderer.clear(); renderer.render(scene, camera);
    copy.uniforms.t.value = rt.scene.texture; blit(copy, rt.water);
    camera.layers.set(LAYER_WATER);
    renderer.setRenderTarget(rt.water); renderer.render(scene, camera);
    camera.layers.set(0);

    final.uniforms.bk.value = final.uniforms.rk.value = 0;
    if (rt.bloom.length) {
      let src = rt.water;
      rt.bloom.forEach((b, i) => { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.first.value = i ? 0 : 1; blit(down, b); src = b; });
      for (let i = rt.bloom.length - 1; i > 0; i--) { up.uniforms.t.value = rt.bloom[i].texture; up.uniforms.px.value.set(1 / rt.bloom[i].width, 1 / rt.bloom[i].height); blit(up, rt.bloom[i - 1]); }
      final.uniforms.bloom.value = rt.bloom[0].texture; final.uniforms.bk.value = .09;
      sunP.copy(atmo.uSunDir.value).multiplyScalar(500).add(camera.position).project(camera);
      const facing = camera.getWorldDirection(look).dot(atmo.uSunDir.value), k = Math.max(0, facing - .2) * day.k;
      if (k > .02 && !under) {
        rays.uniforms.t.value = rt.scene.texture; rays.uniforms.d.value = rt.scene.depthTexture; rays.uniforms.sun.value.set(sunP.x * .5 + .5, sunP.y * .5 + .5); rays.uniforms.k.value = k;
        blit(rays, rt.rays); final.uniforms.ray.value = rt.rays.texture; final.uniforms.rk.value = .16;
      }
    }
    Object.assign(final.uniforms.t, { value: rt.water.texture });
    final.uniforms.expo.value = day.exposure; final.uniforms.under.value = under ? 1 : 0; final.uniforms.time.value = atmo.uTime.value;
    final.uniforms.hurt.value = fx.hurt; final.uniforms.down.value = fx.down;
    blit(final, rt.ldr);
    fxaa.uniforms.t.value = rt.ldr.texture; fxaa.uniforms.px.value.set(1 / w, 1 / h);
    blit(fxaa, null);
  }
  addEventListener('resize', allocate);
  return { renderer, camera, setQuality, render, fx, get quality() { return q; } };
}
