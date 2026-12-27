// Geração procedural infinita. Cada pedaço depende só das próprias coordenadas (determinístico),
// então pode ser descartado e recriado a qualquer momento: a memória não cresce com a distância percorrida.
import { B, CS, H, SEA, LOG, vox } from './blocks.js';
import { clamp, lerp, smooth, legacyFbm, ihash, noise2, fbm2 } from '../shared/math.js';

export const LEGACY_OFF = 20;            // a versão de mundo fixo tinha o lago em y=10; agora ele fica em y=30
export const BASE = 12 + LEGACY_OFF;     // chão em volta da casa
export const GROUND = BASE + 1;
export const HOME = { x: 64, z: 64 };
export const HOUSE = { x0: 58, x1: 62, z0: 56, z1: 59 };
export const VET = { x0: 82, x1: 90, z0: 70, z1: 76 };
export const BOWLS = { food: { x: 61.5, z: 62.5 }, water: { x: 63.5, z: 62.5 }, faucet: { x: 65.5, z: 60.5 }, bag: { x: 57.5, z: 61.5 } };
export const VET_DOOR = { x: 86.5, z: 77.6 };
export const LAKE = { x: 8, z: 74, r: 34 };
export const BIOMES = ['Campo', 'Floresta', 'Pinhal', 'Dunas', 'Montanha'];
const CAMPO = 0, FLORESTA = 1, PINHAL = 2, DUNAS = 3, MONTANHA = 4;

// ---------- relevo ----------
export function legacyHeight(x, z) {
  const n = legacyFbm(x * .035 + 3.1, z * .035 - 7.7);
  let h = 12 + Math.round((n - .45) * 14);
  const edge = Math.max(Math.abs(x - 64), Math.abs(z - 64));
  h += Math.round(clamp((edge - 42) / 20, 0, 1) * (6 + legacyFbm(x * .07, z * .07) * 14));
  return clamp(Math.round(lerp(h, 12, flatness(x, z))), 2, 36);
}
const flatness = (x, z) => Math.max(clamp(1 - (Math.hypot(x - HOME.x, z - HOME.z) - 12) / 10, 0, 1), clamp(1 - (Math.hypot(x - 86, z - 73) - 8) / 6, 0, 1));

// Quanto o ponto está dentro do lago principal: >0 na água, 0 na margem, <0 em terra.
export function lakeK(x, z) {
  const dx = (x - LAKE.x) / 1.15, dz = z - LAKE.z, d = Math.hypot(dx, dz);
  if (d > LAKE.r * 2.4) return -9;
  const a = Math.atan2(dz, dx), nx = Math.cos(a) * 1.7, nz = Math.sin(a) * 1.7;
  return 1 - d / (LAKE.r * (.78 + .5 * fbm2(nx + 40, nz + 40, 3, 71)));
}

// Preenche `o` em vez de alocar um objeto: é chamada centenas de vezes por pedaço.
export function column(x, z, o = {}) {
  const dc = Math.hypot(x - 64, z - 64), core = 1 - smooth(36, 78, dc);
  const temp = fbm2(x / 620, z / 620, 3, 11), wet = lerp(fbm2(x / 330, z / 330, 3, 23), .5, core);
  let h = 0, mount = 0;
  if (core < 1) {
    const cont = fbm2(x / 360, z / 360, 4, 1), hills = fbm2(x / 74, z / 74, 4, 5);
    mount = smooth(.55, .72, fbm2(x / 520, z / 520, 3, 31)) * smooth(70, 190, dc);
    h = SEA + 2.5 + (cont - .4) * 30 + (hills - .5) * 15;
    if (mount > 0) {
      const r = 1 - Math.abs(fbm2(x / 130, z / 130, 5, 41) * 2 - 1);
      h += mount * (r * r * 52 - 6);
    }
    // rios: vale largo e leito estreito ao longo da isolinha 0,5 de um ruído suave
    const river = Math.abs(fbm2(x / 300, z / 300, 3, 53) - .5) + core * .2;
    h = lerp(h, SEA + 2, 1 - smooth(.02, .085, river));
    h = lerp(h, SEA - 4, 1 - smooth(.006, .026, river));
  }
  if (core > 0) {
    const n = legacyFbm(x * .035 + 3.1, z * .035 - 7.7);
    h = lerp(h, Math.round(lerp(BASE + Math.round((n - .45) * 14), BASE, flatness(x, z))), core);
  }
  const k = lakeK(x, z);
  if (k > -.45) {
    if (k <= 0) h = lerp(lerp(h, SEA + 2.4, smooth(-.45, -.2, k)), SEA + 1.2, smooth(-.16, -.05, k));
    else {
      h = SEA + 1.3 - 16 * smooth(-.12, .85, k) + (fbm2(x / 9, z / 9, 2, 77) - .5) * 3 * smooth(.1, .5, k);
      const isl = Math.hypot(x - LAKE.x + 12, (z - LAKE.z + 9) * 1.2);   // ilhota
      h = lerp(h, SEA + 4, 1 - smooth(5, 12, isl));
    }
  }
  o.h = clamp(Math.round(h), 3, H - 14);
  o.wet = wet; o.core = core; o.lake = k;
  o.biome = core > .35 || k > -.45 ? CAMPO : o.h > SEA + 27 ? MONTANHA : temp > .555 && wet < .5 ? DUNAS : temp < .46 ? PINHAL : wet > .5 ? FLORESTA : CAMPO;
  o.snow = o.h + (temp - .5) * -40 + noise2(x / 5, z / 5, 9) * 4 > SEA + 36;
  return o;
}
export const heightAt = (x, z) => column(x, z, tmpCol).h;
const tmpCol = {};

// ---------- trilhas, píer e estruturas ----------
const pierZ = 73;
export const PIER = (() => {
  // procura a margem andando da casa para o lago: o píer continua certo se o formato do lago mudar
  let x = 56;
  while (x > LAKE.x && heightAt(x, pierZ) > SEA) x--;
  return { shore: x, x0: x - 11, x1: x + 2, z0: pierZ - 1, z1: pierZ + 1 };
})();
const PATHS = [
  [[60, 60], [64, 66], [72, 70], [80, 76], [86, 78]],
  [[62, 64], [54, 69], [PIER.x1 + 6, 72], [PIER.x1, pierZ]],
];
function onPath(x, z) {
  if (x < PIER.x1 || x > 92 || z < 56 || z > 84) return false;
  const w = 1.1 + noise2(x / 3, z / 3, 88) * .8;
  for (const pts of PATHS) for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x + .5 - ax) * dx + (z + .5 - az) * dz) / (dx * dx + dz * dz), 0, 1);
    if (Math.hypot(x + .5 - ax - dx * t, z + .5 - az - dz * t) < w) return true;
  }
  return false;
}
const inHomeYard = (x, z) => Math.hypot(x - HOME.x, z - HOME.z) < 9 || (x > 52 && x < 66 && z > 52 && z < 64);
const inVetYard = (x, z) => x >= VET.x0 - 3 && x <= VET.x1 + 3 && z >= VET.z0 - 3 && z <= VET.z1 + 5;

function putHouse(put) {
  const { x0, x1, z0, z1 } = HOUSE, y0 = GROUND;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    put(x, BASE, z, B.tabuas);
    for (let y = y0; y <= y0 + 1; y++) {
      const ex = x === x0 || x === x1, ez = z === z0 || z === z1, door = z === z1 && x === 60;
      put(x, y, z, (!ex && !ez) || door ? 0 : ex && ez ? B.tronco : B.tabuas);
    }
  }
  for (let l = 0; l < 3; l++) for (let x = x0 - 1 + l; x <= x1 + 1 - l; x++) for (let z = z0 - 1; z <= z1 + 1; z++) put(x, y0 + 2 + l, z, B.telhas);
  for (const x of [59, 60, 61]) put(x, y0, 57, B.pelucia);
  for (const [x, z] of [[55, 58], [55, 59], [56, 58]]) put(x, y0, z, B.palha);
  put(55, y0 + 1, 58, B.palha);
  put(58, y0, 61, B.lanterna); put(62, y0, 61, B.lanterna);
}
function putVet(put) {
  const { x0, x1, z0, z1 } = VET, y0 = GROUND;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    put(x, BASE, z, B.pedregulho);
    for (let y = y0; y <= y0 + 3; y++) {
      const ex = x === x0 || x === x1, ez = z === z0 || z === z1;
      const door = z === z1 && x === 86 && y <= y0 + 1;
      const win = y === y0 + 1 && ((z === z1 && (x === 83 || x === 89)) || (ex && z === 73));
      put(x, y, z, (!ex && !ez) || door ? 0 : win ? B.vidro : B.parede);
    }
    put(x, y0 + 4, z, B.pedregulho);
  }
  put(86, y0 + 3, z1 + 1, B.placa_vet); put(85, y0 + 3, z1 + 1, B.parede); put(87, y0 + 3, z1 + 1, B.parede);
  put(84, y0, z1 + 1, B.lanterna); put(88, y0, z1 + 1, B.lanterna); put(86, y0, 72, B.lanterna);
}
function putPier(put) {
  for (let x = PIER.x0; x <= PIER.x1; x++) for (let z = PIER.z0; z <= PIER.z1; z++) {
    put(x, SEA + 1, z, B.tabuas);
    for (let y = SEA + 2; y < SEA + 5; y++) put(x, y, z, 0);
    if ((PIER.x1 - x) % 4 === 1 && z !== pierZ) for (let y = SEA; y > 3 && y > heightAt(x, z); y--) put(x, y, z, B.tronco);
  }
  put(PIER.x0, SEA + 2, PIER.z0, B.lanterna); put(PIER.x0, SEA + 2, PIER.z1, B.lanterna);
}
// Acampamentos abandonados: um possível a cada 128×128, como motivo para explorar.
const CAMP = 128;
function campIn(gx, gz) {
  if (ihash(gx, 901, gz) > .6) return null;
  const x = gx * CAMP + 20 + Math.floor(ihash(gx, 902, gz) * (CAMP - 40)), z = gz * CAMP + 20 + Math.floor(ihash(gx, 903, gz) * (CAMP - 40));
  if (Math.hypot(x - 64, z - 64) < 110) return null;
  const c = column(x, z);
  return c.h > SEA + 1 && c.h < SEA + 26 ? { x, z, y: c.h } : null;
}
export function nearestCamp(x, z) {
  const gx = Math.floor(x / CAMP), gz = Math.floor(z / CAMP);
  let best = null, bd = Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const c = campIn(gx + i, gz + j), d = c ? Math.hypot(c.x - x, c.z - z) : Infinity;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function putCamp(put, c) {
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    const x = c.x + dx, z = c.z + dz, a = Math.abs(dx), b = Math.abs(dz), hut = a <= 2 && b <= 2;
    for (let y = c.y - 6; y < c.y; y++) put(x, y, z, B.terra);
    put(x, c.y, z, hut ? B.tabuas : B.trilha);
    for (let y = 1; y <= 6; y++) put(x, c.y + y, z, 0);
    if (!hut) continue;
    if (a === 2 && b === 2) { put(x, c.y + 1, z, B.tronco); put(x, c.y + 2, z, B.tronco); }
    else if (dz === -2 || (a === 2 && dz < 1)) { put(x, c.y + 1, z, B.tabuas); if (ihash(x, 7, z) < .6) put(x, c.y + 2, z, B.tabuas); }
    if (ihash(x, 8, z) < .85) put(x, c.y + 3, z, B.telhas);
  }
  put(c.x - 1, c.y + 1, c.z - 1, B.palha); put(c.x, c.y + 1, c.z - 1, B.pelucia); put(c.x + 1, c.y + 1, c.z - 1, B.bloco_osso);
  put(c.x + 1, c.y + 1, c.z + 3, B.lanterna);
}

// ---------- árvores ----------
const CELL = 6, CANOPY = 6;
function treeIn(gx, gz, col) {
  const x = gx * CELL + Math.floor(ihash(gx, 201, gz) * CELL), z = gz * CELL + Math.floor(ihash(gx, 202, gz) * CELL);
  if (inHomeYard(x, z) || inVetYard(x, z)) return null;
  const c = column(x, z, col);
  if (c.h <= SEA + 1 || c.biome === DUNAS || onPath(x, z)) return null;
  const p = c.lake > -.45 ? (c.lake > 0 ? .8 : .3) : c.core > .35 ? .45 : [.16, .9, .8, 0, .25][c.biome];
  if (ihash(gx, 203, gz) > p) return null;
  const s = ihash(gx, 204, gz);
  if (c.biome === PINHAL || c.biome === MONTANHA) return { x, z, y: c.h, kind: 'pine', s };
  return { x, z, y: c.h, kind: s < .16 ? 'apple' : s > (c.biome === FLORESTA ? .5 : .72) ? 'big' : 'oak', s };
}
function blob(put, x, y, z, r, ry, leaf) {
  const R = Math.ceil(r);
  for (let dx = -R; dx <= R; dx++) for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) for (let dz = -R; dz <= R; dz++) {
    const d = (dx * dx + dz * dz) / (r * r) + dy * dy / (ry * ry);
    if (d < .72 + ihash(x + dx, y + dy, z + dz) * .42) put(x + dx, y + dy, z + dz, leaf, true);
  }
}
function putTree(put, t) {
  const { x, z, y, kind, s } = t, log = kind === 'pine' ? B.tronco_pinheiro : B.tronco;
  if (kind === 'pine') {
    const h = 9 + Math.floor(s * 6);
    for (let i = 1; i <= h; i++) put(x, y + i, z, log);
    for (let i = 3; i <= h + 2; i++) {
      const k = (h + 2 - i) / h, r = (i % 2 ? 1 : .62) * (.5 + k * 3.4);
      for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) if (Math.hypot(dx, dz) <= r + ihash(x + dx, y + i, z + dz) * .35) put(x + dx, y + i, z + dz, B.folhas_pinheiro, true);
    }
    return;
  }
  const leaf = kind === 'apple' ? B.folhas_maca : B.folhas;
  if (kind === 'big') {
    const h = 7 + Math.floor(s * 4), a0 = s * 40;
    for (let i = 1; i <= h; i++) put(x, y + i, z, log);
    blob(put, x, y + h + 1, z, 3.1, 2.4, leaf);
    for (let i = 0; i < 3; i++) {
      const a = a0 + i * 2.1, bx = Math.round(x + Math.cos(a) * 2.6), bz = Math.round(z + Math.sin(a) * 2.6), by = y + h - 2 + (i % 2);
      put(Math.round(x + Math.cos(a)), by - 1, Math.round(z + Math.sin(a)), log);
      put(Math.round(x + Math.cos(a) * 1.8), by, Math.round(z + Math.sin(a) * 1.8), log);
      blob(put, bx, by + 1, bz, 2.3, 1.7, leaf);
    }
    return;
  }
  const h = 4 + Math.floor(s * 3);
  for (let i = 1; i <= h; i++) put(x, y + i, z, log);
  blob(put, x, y + h, z, 2.6, 2.1, leaf);
}

// ---------- cavernas ----------
// O ruído 3D é avaliado numa grade 4×4×4 e interpolado: 64× menos avaliações que por bloco.
const G = CS / 4 + 1, GY = H / 4 + 1, caveA = new Float32Array(G * G * GY), caveB = new Float32Array(G * G * GY);
function noise3(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = x - xi, v = y - yi, w = z - zi;
  const s = (a, b, c) => ihash(xi + a, (yi + b) * 131 + seed, zi + c), m = t => t * t * (3 - 2 * t), U = m(u), V = m(v), W = m(w);
  return lerp(lerp(lerp(s(0, 0, 0), s(1, 0, 0), U), lerp(s(0, 1, 0), s(1, 1, 0), U), V), lerp(lerp(s(0, 0, 1), s(1, 0, 1), U), lerp(s(0, 1, 1), s(1, 1, 1), U), V), W);
}
function carveCaves(out, X0, Z0, hs, maxH) {
  const top = Math.min(GY - 1, Math.ceil(maxH / 4) + 1);
  for (let i = 0; i < G; i++) for (let k = 0; k < G; k++) for (let j = 0; j <= top; j++) {
    const x = X0 + i * 4, y = j * 4, z = Z0 + k * 4, n = (i * G + k) * GY + j;
    caveA[n] = noise3(x / 26, y / 15, z / 26, 5001) - .5; caveB[n] = noise3(x / 26, y / 15, z / 26, 7003) - .5;
  }
  const at = (a, i, j, k, u, v, w) => {
    const n = (i * G + k) * GY + j, ni = n + G * GY, nk = n + GY;
    return lerp(lerp(lerp(a[n], a[ni], u), lerp(a[n + 1], a[ni + 1], u), v), lerp(lerp(a[nk], a[ni + GY], u), lerp(a[nk + 1], a[ni + GY + 1], u), v), w);
  };
  for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) {
    const h = hs[x * CS + z], wx = X0 + x, wz = Z0 + z;
    // teto protegido sob água, casas e lago; em morros a caverna pode abrir na superfície
    const guard = h <= SEA + 3 || Math.hypot(wx - 64, wz - 64) < 46 ? 6 : h > SEA + 7 ? 0 : 4;
    for (let y = 3; y <= h - guard; y++) {
      const i = x >> 2, j = y >> 2, k = z >> 2, u = (x & 3) / 4, v = (y & 3) / 4, w = (z & 3) / 4;
      const a = at(caveA, i, j, k, u, v, w), b = at(caveB, i, j, k, u, v, w);
      if (a * a + b * b < .0042) { const n = vox(x, y, z); if (out[n] !== B.agua) out[n] = 0; }
    }
  }
}

// ---------- pedaço ----------
const hs = new Int16Array(CS * CS), info = Array.from({ length: CS * CS }, () => ({}));
export function genChunk(cx, cz, out = new Uint8Array(CS * CS * H)) {
  const X0 = cx * CS, Z0 = cz * CS;
  let maxH = 0;
  for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) {
    const wx = X0 + x, wz = Z0 + z, c = column(wx, wz, info[x * CS + z]), h = c.h, o = vox(x, 0, z);
    hs[x * CS + z] = h; if (h > maxH) maxH = h;
    const beach = h <= SEA + 1, dune = c.biome === DUNAS, deep = SEA - h;
    const bed = deep > 6 ? (noise2(wx / 7, wz / 7, 91) > .52 ? B.argila : B.cascalho) : deep > 2 && noise2(wx / 5, wz / 5, 92) > .6 ? B.cascalho : B.areia;
    const cliff = c.biome === MONTANHA && !c.snow && noise2(wx / 6, wz / 6, 93) > .45;
    for (let y = 0; y <= h; y++) {
      const d = h - y;
      let b = d > 3 ? B.pedra : beach ? bed : dune ? B.areia : cliff ? B.pedra : d ? B.terra : c.snow ? B.neve : B.grama;
      // quanto mais fundo, mais fósseis de osso
      if (b === B.pedra && d > 3 && ihash(wx, y, wz) < Math.min(.055, .006 + (d - 3) * .003)) b = B.fossil;
      out[o + y] = b;
    }
    for (let y = h + 1; y < H; y++) out[o + y] = y <= SEA ? B.agua : 0;
    if (!beach && onPath(wx, wz) && out[o + h] === B.grama) out[o + h] = B.trilha;
  }
  carveCaves(out, X0, Z0, hs, maxH);

  const put = (x, y, z, b, soft) => {
    x -= X0; z -= Z0;
    if (x < 0 || z < 0 || x >= CS || z >= CS || y < 1 || y >= H) return;
    const i = vox(x, y, z);
    if (soft && out[i] !== 0) return;
    out[i] = b;
  };
  const hits = (x0, x1, z0, z1) => X0 <= x1 && X0 + CS > x0 && Z0 <= z1 && Z0 + CS > z0;
  const col = {};
  for (let gx = Math.floor((X0 - CANOPY) / CELL); gx <= Math.floor((X0 + CS + CANOPY) / CELL); gx++)
    for (let gz = Math.floor((Z0 - CANOPY) / CELL); gz <= Math.floor((Z0 + CS + CANOPY) / CELL); gz++) {
      const t = treeIn(gx, gz, col);
      if (t && hits(t.x - CANOPY, t.x + CANOPY, t.z - CANOPY, t.z + CANOPY)) putTree(put, t);
    }
  if (hits(HOUSE.x0 - 4, HOUSE.x1 + 2, HOUSE.z0 - 2, HOUSE.z1 + 3)) putHouse(put);
  if (hits(VET.x0, VET.x1, VET.z0, VET.z1 + 2)) putVet(put);
  if (hits(PIER.x0, PIER.x1, PIER.z0, PIER.z1)) putPier(put);
  for (const gx of new Set([Math.floor((X0 - 4) / CAMP), Math.floor((X0 + CS + 4) / CAMP)])) for (const gz of new Set([Math.floor((Z0 - 4) / CAMP), Math.floor((Z0 + CS + 4) / CAMP)])) {
    const c = campIn(gx, gz);
    if (c && hits(c.x - 3, c.x + 3, c.z - 3, c.z + 3)) putCamp(put, c);
  }

  // vegetação rasteira e aquática
  for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) {
    const wx = X0 + x, wz = Z0 + z, h = hs[x * CS + z], c = info[x * CS + z], i = vox(x, h, z), r = ihash(wx, 301, wz);
    if (h < SEA) {
      const deep = SEA - h;
      if (out[i + 1] !== B.agua) continue;
      if (deep === 1 && r < .34 && noise2(wx / 6, wz / 6, 95) > .5) out[i + 1] = B.junco;
      else if (deep >= 2 && deep < 9 && r < .16) out[i + 1] = B.alga;
      if (deep >= 1 && deep < 5 && noise2(wx / 8, wz / 8, 96) > .62 && ihash(wx, 302, wz) < .22 && !out[vox(x, SEA + 1, z)]) out[vox(x, SEA + 1, z)] = B.vitoria_regia;
      continue;
    }
    if (out[i + 1]) continue;
    if (out[i] === B.areia && c.biome === DUNAS && r < .012) out[i + 1] = B.arbusto_seco;
    if (out[i] !== B.grama) continue;
    const meadow = noise2(wx / 11, wz / 11, 97);
    if (r < .02 * meadow) out[i + 1] = B.flor_vermelha;
    else if (r < .05 * meadow) out[i + 1] = B.flor_amarela;
    else if (r < .05 * meadow + (meadow > .68 ? .1 : .004)) out[i + 1] = B.flor_lilas;
    else if (r < .2) out[i + 1] = B.capim;
    else if (r > .9985 && !inHomeYard(wx, wz)) out[i + 1] = B.palha;
  }
  return out;
}
export const isLog = id => LOG[id] === 1;

// ---------- horizonte ----------
// Relevo distante de baixa resolução: dá continuidade visual além dos pedaços carregados.
export function genFar(cx, cz, n, step) {
  const pos = new Float32Array((n + 1) * (n + 1) * 3), col = new Uint8Array((n + 1) * (n + 1) * 4), nor = new Int8Array((n + 1) * (n + 1) * 4);
  const hh = new Float32Array((n + 3) * (n + 3)), c = {}, half = n * step / 2;
  for (let i = -1; i <= n + 1; i++) for (let j = -1; j <= n + 1; j++) {
    const x = cx - half + i * step, z = cz - half + j * step;
    column(x, z, c);
    const water = c.h < SEA, forest = c.biome === FLORESTA || c.biome === PINHAL;
    const y = water ? WATER_Y : c.h + 1 + (forest ? 4 + noise2(x / 9, z / 9, 98) * 6 : 0);
    hh[(i + 1) * (n + 3) + j + 1] = y;
    if (i < 0 || j < 0 || i > n || j > n) continue;
    const k = i * (n + 1) + j;
    pos[k * 3] = x - cx; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z - cz;
    const rgb = water ? [20, 44, 48] : c.snow ? [225, 230, 236] : c.h <= SEA + 1 || c.biome === DUNAS ? [188, 170, 128] : c.biome === MONTANHA ? [112, 110, 104] : c.biome === PINHAL ? [38, 58, 36] : c.biome === FLORESTA ? [52, 78, 32] : [86, 112, 46];
    col.set([...rgb, water ? 255 : 0], k * 4);
  }
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const a = (i + 1) * (n + 3) + j + 1, nx = hh[a - n - 3] - hh[a + n + 3], nz = hh[a - 1] - hh[a + 1], ny = 2 * step, l = Math.hypot(nx, ny, nz);
    nor.set([nx / l * 127, ny / l * 127, nz / l * 127, 0], (i * (n + 1) + j) * 4);
  }
  return { pos, col, nor };
}
const WATER_Y = SEA + .8;
