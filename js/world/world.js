// Mundo infinito do lado da página: carrega e descarta pedaços em volta do jogador, edita, faz raycast e colisão.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS, B, CS, H, SEA, WATER_TOP, SOLID, WATER, OPAQUE, PLANT, LOG, LEAF, isSolid, targetable, vox } from './blocks.js';
import { heightAt } from './worldgen.js';
import { ROOM } from '../shared/state.js';
import { createStorage } from './storage.js';
import { chunkMaterials, farMaterial, grassRange } from '../render/materials.js';
export * from './blocks.js';
export * from './worldgen.js';

const chunks = new Map();
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
// convidado: o mundo é o do dono da sala e nada dele é gravado aqui
const NOWHERE = { length: 0, key: () => null, getItem: () => null, setItem() {} };
export const storage = createStorage(ROOM ? NOWHERE : localStorage);
export const migrated = (() => { try { return storage.load(); } catch (e) { console.warn('save do mundo ilegível', e); return 0; } })();
worker.postMessage({ t: 'init', edits: [...storage.edits].map(([k, m]) => [k, [...m]]) });
worker.onerror = e => { document.dispatchEvent(new CustomEvent('world-error', { detail: e.message })); };

// ---------- acesso a blocos ----------
let lastKey = NaN, lastKeyZ = NaN, lastChunk = null;   // consultas vizinhas caem quase sempre no mesmo pedaço
function chunkAt(cx, cz) {
  if (cx === lastKey && cz === lastKeyZ) return lastChunk;
  const c = chunks.get(cx + ',' + cz);
  if (c?.blocks) { lastKey = cx; lastKeyZ = cz; lastChunk = c; return c; }
  return null;
}
export const loaded = (x, z) => chunkAt(Math.floor(x / CS), Math.floor(z / CS)) !== null;
export function get(x, y, z) {
  if (y < 0) return B.pedra;
  if (y >= H) return 0;
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS), c = chunkAt(cx, cz);
  return c ? c.blocks[vox(x - cx * CS, y, z - cz * CS)] : 0;
}
export const inb = (x, y, z) => y >= 0 && y < H && loaded(x, z);
export function topSolid(x, z) {
  for (let y = H - 1; y >= 0; y--) if (SOLID[get(x, y, z)] && !LEAF[get(x, y, z)]) return y;
  return -1;
}
export function lightAt(x, y, z) {
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS), c = chunkAt(cx, cz);
  y = Math.floor(y);
  if (!c?.light || y < 0 || y >= H) return { sky: 1, lamp: 0 };
  const l = c.light[vox(Math.floor(x) - cx * CS, y, Math.floor(z) - cz * CS)];
  return { sky: (l >> 4) / 15, lamp: (l & 15) / 15 };
}
// Altura da superfície da água na coluna, ou null se o ponto não está na água.
export function waterSurface(x, y, z) {
  x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
  if (!WATER[get(x, y, z)]) return null;
  while (WATER[get(x, y + 1, z)]) y++;
  return y + .875;
}

// ---------- streaming ----------
let scene = null, radius = 7, wanted = [], center = null, inflight = 0, farMesh = null, farCenter = null, farOn = true, readyR = 0;
const MAX_INFLIGHT = 8;
export function init(sc) { scene = sc; }
export function setRadius(r, far = true) { radius = r; farOn = far; center = null; if (farMesh) farMesh.visible = far; }
export const getRadius = () => radius;
export const stats = () => ({ chunks: chunks.size, inflight, radius, readyR });

let extras = [], extraKey = '';   // pedaços em volta dos outros jogadores: o dono precisa deles para simular itens e carrapatos lá
const EXTRA_R = 3, inRange = (cx, cz) => Math.hypot(cx - center.cx, cz - center.cz) <= radius + 2 || extras.some(e => Math.hypot(cx - e[0], cz - e[1]) <= EXTRA_R + 2);
function replan(cx, cz) {
  center = { cx, cz };
  wanted = [];
  for (let i = -radius; i <= radius; i++) for (let j = -radius; j <= radius; j++) if (i * i + j * j <= (radius + .5) ** 2) wanted.push([cx + i, cz + j, i * i + j * j]);
  wanted.sort((a, b) => a[2] - b[2]);
  for (const [ex, ez] of extras) for (let i = -EXTRA_R; i <= EXTRA_R; i++) for (let j = -EXTRA_R; j <= EXTRA_R; j++) if (i * i + j * j <= EXTRA_R * EXTRA_R + 1) wanted.push([ex + i, ez + j, -1]);
  const drop = [];
  for (const [k, c] of chunks) if (!inRange(c.cx, c.cz) && c.blocks) { dispose(c); chunks.delete(k); drop.push(k); }
  lastKey = NaN;
  if (drop.length) worker.postMessage({ t: 'drop', keys: drop });
}
export function stream(x, z, others = []) {
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
  const list = others.map(o => [Math.floor(o.x / CS), Math.floor(o.z / CS)]), ek = list.join(';');
  if (!center || center.cx !== cx || center.cz !== cz || ek !== extraKey) { extras = list; extraKey = ek; replan(cx, cz); }
  readyR = radius * CS;
  for (const [i, j, d] of wanted) {
    const key = i + ',' + j, c = chunks.get(key);
    if (c?.blocks) continue;
    if (d >= 0) readyR = Math.min(readyR, Math.max(0, (Math.sqrt(d) - 1.2) * CS));
    if (c) continue;
    if (inflight >= MAX_INFLIGHT) break;
    chunks.set(key, { cx: i, cz: j, blocks: null });
    inflight++;
    worker.postMessage({ t: 'load', cx: i, cz: j });
  }
  farMaterial.userData.hole.value.set(x, z, readyR);
  if (farOn && (!farCenter || Math.hypot(farCenter.x - x, farCenter.z - z) > 96)) {
    farCenter = { x: Math.round(x / 10) * 10, z: Math.round(z / 10) * 10 };
    worker.postMessage({ t: 'far', cx: farCenter.x, cz: farCenter.z, n: 132, step: 10 });
  }
  // capim é o item mais caro por pixel: só perto da câmera
  for (const c of chunks.values()) if (c.grass) c.grass.visible = Math.hypot(c.cx * CS + 8 - x, c.cz * CS + 8 - z) < grassDist + 10;
}
let grassDist = 60;
export const setGrassDistance = d => { grassDist = d; grassRange.value = d; };
export const ready = (x, z, r = 1) => {
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (!chunks.get((cx + i) + ',' + (cz + j))?.solid) return false;
  return true;
};

function geometry(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 4, true));
  g.setAttribute('aData', new THREE.BufferAttribute(d.dat, 4, false));
  g.setAttribute('aExtra', new THREE.BufferAttribute(d.ext, 4, true));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  const hy = (d.y1 - d.y0) / 2;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CS / 2, d.y0 + hy, CS / 2), Math.hypot(CS * .75, hy + 1, CS * .75));
  return g;
}
const PARTS = ['solid', 'leaves', 'grass', 'water'];
function dispose(c) {
  for (const p of PARTS) if (c[p]) { scene.remove(c[p]); c[p].geometry.dispose(); }
}
export const LAYER_WATER = 1, LAYER_DETAIL = 2;   // camadas de câmera: água à parte; detalhe fica fora do reflexo
worker.onmessage = ({ data: m }) => {
  if (m.t === 'far') return setFar(m);
  const key = m.cx + ',' + m.cz;
  let c = chunks.get(key);
  if (m.blocks) inflight--;
  if (!c) return;   // descartado enquanto era gerado
  if (m.blocks) {
    // edições feitas entre o pedido e a resposta já estão no worker; estas são as locais ainda não enviadas
    c.blocks = m.blocks;
    // edições que chegaram pela rede enquanto o pedaço era gerado
    const late = storage.edits.get(key);
    if (late) for (const [i, b] of late) c.blocks[i] = b;
    lastKey = NaN;
    if (!inRange(m.cx, m.cz)) { chunks.delete(key); worker.postMessage({ t: 'drop', keys: [key] }); return; }
  }
  c.light = m.light;
  for (const p of PARTS) {
    const old = c[p], empty = m[p].idx.length === 0;
    if (old) { old.geometry.dispose(); if (empty) { scene.remove(old); c[p] = null; } else old.geometry = geometry(m[p]); continue; }
    if (empty && p !== 'solid') continue;
    const mesh = new THREE.Mesh(geometry(m[p]), chunkMaterials[p]);
    mesh.position.set(m.cx * CS, 0, m.cz * CS);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.updateMatrixWorld();
    mesh.receiveShadow = p !== 'water';
    mesh.castShadow = p === 'solid' || p === 'leaves';
    if (p !== 'water') mesh.customDepthMaterial = chunkMaterials.depth;
    if (p === 'water') mesh.layers.set(LAYER_WATER);
    if (p === 'grass') mesh.layers.set(LAYER_DETAIL);
    scene.add(mesh);
    c[p] = mesh;
  }
};
function setFar(m) {
  const g = new THREE.BufferGeometry(), n = m.n, idx = new Uint32Array(n * n * 6);
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(m.col, 4, true));
  for (let i = 0, k = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; idx.set([a, a + 1, a + n + 2, a, a + n + 2, a + n + 1], k); k += 6; }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (farMesh) { farMesh.geometry.dispose(); farMesh.geometry = g; }
  else { farMesh = new THREE.Mesh(g, farMaterial); farMesh.frustumCulled = false; farMesh.visible = farOn; scene.add(farMesh); }
  farMesh.position.set(m.cx, 0, m.cz);
}

// ---------- edição ----------
let pending = [];
export function setBlock(x, y, z, b) {
  if (!inb(x, y, z) || get(x, y, z) === b) return;
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
  chunkAt(cx, cz).blocks[vox(x - cx * CS, y, z - cz * CS)] = b;
  storage.record(x, y, z, b);
  pending.push([x, y, z, b]);
  const up = get(x, y + 1, z), def = BLOCKS[up];
  // planta sem chão some; areia e cascalho sem apoio caem
  if (PLANT[up] && !isSolid(b) && !(def.flat && WATER[b])) setBlock(x, y + 1, z, def.aquatic ? B.agua : 0);
  else if (!isSolid(b) && def.falls) dropColumn(x, y + 1, z);
}
export function flush() {
  if (!pending.length) return;
  worker.postMessage({ t: 'edit', list: pending });
  editHook?.(pending);
  pending = [];
}
let editHook = null;
export const setEditHook = fn => { editHook = fn; };
// Blocos vindos de outro jogador: não repassa para a rede e vale também para pedaços ainda não carregados.
export function applyRemote(list) {
  for (const [x, y, z, b] of list) {
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), c = chunks.get(cx + ',' + cz);
    if (c?.blocks) c.blocks[vox(x - cx * CS, y, z - cz * CS)] = b;
    storage.record(x, y, z, b);
  }
  worker.postMessage({ t: 'edit', list });
}
function dropColumn(x, y, z) {
  const b = get(x, y, z);
  let to = y;
  while (to > 1 && !isSolid(get(x, to - 1, z))) to--;
  if (to === y) return;
  setBlock(x, to, z, b);
  setBlock(x, y, z, y <= SEA && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => WATER[get(x + dx, y, z + dz)]) ? B.agua : 0);
}
export const settle = (x, y, z) => { if (BLOCKS[get(x, y, z)].falls) dropColumn(x, y, z); };

// Lençol freático: em baixadas, buraco abaixo do nível do lago enche de água; ao lado da água, inunda.
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];
export function seep(x, y, z) {
  const q = [[x, y, z]];
  let n = 0;
  for (let i = 0; i < q.length && n < 400; i++) {
    const [cx, cy, cz] = q[i];
    if (!inb(cx, cy, cz) || get(cx, cy, cz) !== 0) continue;
    if (!SIDES.some(([dx, dy, dz]) => WATER[get(cx + dx, cy + dy, cz + dz)]) && !(cy <= SEA && heightAt(cx, cz) <= SEA + 3)) continue;
    setBlock(cx, cy, cz, B.agua);
    n++;
    q.push([cx, cy - 1, cz]);
    if (cy <= SEA) for (let k = 0; k < 4; k++) q.push([cx + SIDES[k][0], cy, cz + SIDES[k][2]]);
  }
  return n;
}

// Derruba o que sobrou de uma árvore cortada: troncos sem ligação com o chão e as folhas que dependiam deles.
// Retorna os blocos removidos, ou [] se a estrutura ainda está apoiada (ex.: uma cabana de troncos).
export function fellTree(x, y, z) {
  const logs = [], seen = new Set(), push = (a, b, c) => { const k = a + ',' + b + ',' + c; if (!seen.has(k) && LOG[get(a, b, c)]) { seen.add(k); logs.push([a, b, c]); } };
  const around = (a, b, c, f) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (i || j || k) f(a + i, b + j, c + k); };
  around(x, y, z, push);
  for (let i = 0; i < logs.length; i++) {
    if (logs.length > 160) return [];
    const [a, b, c] = logs[i], under = get(a, b - 1, c);
    if (isSolid(under) && !LOG[under] && !LEAF[under]) return [];
    around(a, b, c, push);
  }
  if (!logs.length) return [];
  const out = logs.map(p => [...p, get(...p)]), lseen = new Set();
  for (const p of logs) setBlock(...p, 0);
  for (const [a, b, c] of logs) for (let i = -4; i <= 4; i++) for (let j = -3; j <= 4; j++) for (let k = -4; k <= 4; k++) {
    const X = a + i, Y = b + j, Z = c + k, key = X + ',' + Y + ',' + Z;
    if (lseen.has(key) || !LEAF[get(X, Y, Z)]) continue;
    lseen.add(key);
    if (!logNear(X, Y, Z)) { out.push([X, Y, Z, get(X, Y, Z)]); setBlock(X, Y, Z, 0); }
  }
  return out;
}
function logNear(x, y, z) {
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) if (LOG[get(x + i, y + j, z + k)]) return true;
  return false;
}

// ---------- raycast (DDA) ----------
export function raycast(o, d, maxDist, pred = targetable) {
  let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
  const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
  const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
  let tx = d.x ? ((sx > 0 ? x + 1 - o.x : o.x - x) * tdx) : Infinity;
  let ty = d.y ? ((sy > 0 ? y + 1 - o.y : o.y - y) * tdy) : Infinity;
  let tz = d.z ? ((sz > 0 ? z + 1 - o.z : o.z - z) * tdz) : Infinity;
  let t = 0, n = [0, 0, 0];
  while (t <= maxDist) {
    const b = get(x, y, z);
    if (pred(b) && inb(x, y, z)) return { x, y, z, n, t, b };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; n = [-sx, 0, 0]; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; n = [0, -sy, 0]; }
    else { z += sz; t = tz; tz += tdz; n = [0, 0, -sz]; }
  }
  return null;
}

// ---------- física (caixa alinhada aos eixos) ----------
export function boxHits(px, py, pz, hw, h) {
  for (let x = Math.floor(px - hw); x <= Math.floor(px + hw - 1e-4); x++)
    for (let z = Math.floor(pz - hw); z <= Math.floor(pz + hw - 1e-4); z++) {
      if (!loaded(x, z)) return true;   // pedaço ainda não gerado segura o corpo em vez de deixá-lo cair no vazio
      for (let y = Math.floor(py); y <= Math.floor(py + h - 1e-4); y++) if (SOLID[get(x, y, z)]) return true;
    }
  return false;
}
// O corpo do cachorro é comprido, e a caixa alinhada aos eixos não gira: um círculo no focinho e outro na garupa,
// na direção em que ele olha, empurram o corpo para fora da parede. e.probes: [{ d: distância, r: raio }]
function pushOut(e) {
  const yaw = e.face ?? e.yaw, sx = Math.sin(yaw), sz = Math.cos(yaw), y0 = Math.floor(e.y + .3), y1 = Math.floor(e.y + e.h * .95);
  for (let pass = 0; pass < 2; pass++) for (const { d, r } of e.probes) {
    const cx = e.x + sx * d, cz = e.z + sz * d;
    let px = 0, pz = 0;
    for (let x = Math.floor(cx - r); x <= Math.floor(cx + r); x++) for (let z = Math.floor(cz - r); z <= Math.floor(cz + r); z++) {
      let hit = false;
      for (let y = y0; y <= y1 && !hit; y++) hit = SOLID[get(x, y, z)] === 1;
      if (!hit) continue;
      let dx = cx - Math.max(x, Math.min(x + 1, cx)), dz = cz - Math.max(z, Math.min(z + 1, cz)), l = Math.hypot(dx, dz), k = r - l;
      if (k <= 1e-4) continue;
      if (l < 1e-6) { dx = -sx * Math.sign(d); dz = -sz * Math.sign(d); l = 1; k = .2; }   // centro já dentro do bloco: recua pelo próprio corpo
      dx = dx / l * k; dz = dz / l * k;
      if (Math.abs(dx) > Math.abs(px)) px = dx;
      if (Math.abs(dz) > Math.abs(pz)) pz = dz;
    }
    if (px && !boxHits(e.x + px, e.y, e.z, e.hw, e.h)) { e.x += px; if (e.vx * px < 0) { e.vx = 0; e.hitWall = true; } }
    if (pz && !boxHits(e.x, e.y, e.z + pz, e.hw, e.h)) { e.z += pz; if (e.vz * pz < 0) { e.vz = 0; e.hitWall = true; } }
  }
}
// Move e resolve colisão por eixo. e: {x,y,z,vx,vy,vz,hw,h} → atualiza onGround, hitWall, inWater, sub (fração submersa)
export function moveBody(e, dt) {
  e.onGround = false;
  e.hitWall = false;
  const steps = Math.ceil(Math.max(Math.abs(e.vx), Math.abs(e.vy), Math.abs(e.vz)) * dt / .4) || 1, sdt = dt / steps;
  for (let s = 0; s < steps; s++) {
    const nx = e.x + e.vx * sdt;
    if (boxHits(nx, e.y, e.z, e.hw, e.h)) { e.vx = 0; e.hitWall = true; } else e.x = nx;
    const nz = e.z + e.vz * sdt;
    if (boxHits(e.x, e.y, nz, e.hw, e.h)) { e.vz = 0; e.hitWall = true; } else e.z = nz;
    const ny = e.y + e.vy * sdt;
    if (boxHits(e.x, ny, e.z, e.hw, e.h)) {
      if (e.vy < 0) { e.onGround = true; e.impact = -e.vy; e.y = Math.floor(ny) + 1; }
      else e.y = Math.floor(ny + e.h) - e.h - 1e-3;
      e.vy = 0;
    } else e.y = ny;
    if (e.probes) pushOut(e);
  }
  e.surf = waterSurface(e.x, e.y + .05, e.z);
  e.sub = e.surf === null ? 0 : Math.min(1, (e.surf - e.y) / e.h);
  e.wasIn = e.inWater;
  e.inWater = e.sub > .38;
}
// Empuxo: o corpo procura a linha d'água `rest` (fração submersa em repouso); o arrasto amortece a oscilação.
export function buoyancy(e, dt, rest) {
  e.vy += (Math.min(e.sub - rest, .5) * 34) * dt;
  e.vy *= Math.exp(-dt * 3.2);
  e.vy = Math.max(-5, Math.min(5, e.vy));
}
export { SEA, WATER_TOP, OPAQUE };
