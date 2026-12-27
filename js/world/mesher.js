// Luz e malha de um pedaço. Roda no worker: nada aqui toca DOM ou Three.js.
import { BLOCKS, B, CS, H, LAYER, WIDE, SOLID, OPAQUE, WATER, LEAF, vox } from './blocks.js';
import { ihash } from '../shared/math.js';
import { column } from './worldgen.js';

// ---------- luz ----------
// A luz perde 2 níveis por bloco na horizontal, então 8 blocos de margem bastam para o resultado ser exato.
const PAD = 8, S = CS + PAD * 2, STRIDE_X = S * H, STRIDE_Z = H;
const vol = new Uint8Array(S * S * H), sky = new Uint8Array(S * S * H), lamp = new Uint8Array(S * S * H);
let queue = new Int32Array(S * S * H);
const at = (x, y, z) => ((x + PAD) * S + (z + PAD)) * H + y;
const EMIT = Uint8Array.from(BLOCKS, b => b.light || 0);

function loadVolume(getChunk, cx, cz) {
  let top = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const c = getChunk(cx + i, cz + j);
    const x0 = Math.max(-PAD, i * CS), x1 = Math.min(CS + PAD, (i + 1) * CS), z0 = Math.max(-PAD, j * CS), z1 = Math.min(CS + PAD, (j + 1) * CS);
    for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) {
      const o = vox(x - i * CS, 0, z - j * CS);
      vol.set(c.subarray(o, o + H), at(x, 0, z));
    }
  }
  for (let k = 0; k < S * S; k++) for (let y = H - 1; y > top; y--) if (vol[k * H + y]) { top = y; break; }
  return Math.min(H - 1, top + 2);
}
function spread(field, n) {
  for (let q = 0; q < n; q++) {
    const i = queue[q], l = field[i] - 2;
    if (l <= 0) continue;
    const y = i % H, k = (i - y) / H, z = k % S, x = (k - z) / S;
    const go = (j, v) => { if (!OPAQUE[vol[j]] && field[j] < v) { field[j] = v; queue[n++] = j; if (n === queue.length) { const q2 = new Int32Array(n * 2); q2.set(queue); queue = q2; } } };
    if (x > 0) go(i - STRIDE_X, l); if (x < S - 1) go(i + STRIDE_X, l);
    if (z > 0) go(i - STRIDE_Z, l); if (z < S - 1) go(i + STRIDE_Z, l);
    if (y > 0) go(i - 1, l); if (y < H - 1) go(i + 1, l);
  }
}
function computeLight(top) {
  sky.fill(0); lamp.fill(0);
  let n = 0;
  for (let k = 0; k < S * S; k++) {
    const o = k * H;
    let l = 15;
    for (let y = H - 1; y >= 0; y--) {
      const b = vol[o + y];
      if (OPAQUE[b]) break;
      if (LEAF[b]) l = Math.max(8, l - 1);
      sky[o + y] = l;
    }
  }
  // só entram na fila as células claras vizinhas de uma mais escura: a fronteira, não o céu inteiro
  for (let x = 0; x < S; x++) for (let z = 0; z < S; z++) for (let y = 0, i = (x * S + z) * H; y <= top; y++, i++) {
    const l = sky[i];
    if (EMIT[vol[i]]) lamp[i] = EMIT[vol[i]];
    if (l < 3) continue;
    const d = l - 2;
    if ((x > 0 && sky[i - STRIDE_X] < d) || (x < S - 1 && sky[i + STRIDE_X] < d) || (z > 0 && sky[i - H] < d) || (z < S - 1 && sky[i + H] < d)) queue[n++] = i;
  }
  spread(sky, n);
  n = 0;
  for (let i = 0; i < lamp.length; i++) if (lamp[i]) queue[n++] = i;
  spread(lamp, n);
}

// ---------- malha ----------
// Buffers tipados que crescem por duplicação: O(1) amortizado, sem o custo de Array.push com spread.
class Geo {
  constructor(quads = 512) { this.q = 0; this.cap = quads; this.pos = new Float32Array(quads * 12); this.uv = new Float32Array(quads * 8); this.nor = new Int8Array(quads * 16); this.dat = new Uint8Array(quads * 16); this.ext = new Uint8Array(quads * 16); this.flip = new Uint8Array(quads); }
  grow() {
    this.cap *= 2;
    for (const k of ['pos', 'uv', 'nor', 'dat', 'ext', 'flip']) { const a = new this[k].constructor(this[k].length * 2); a.set(this[k]); this[k] = a; }
  }
  vert(k, x, y, z, u, v, nx, ny, nz, layer, sl, bl, ao, tint, wind, wet = 0) {
    if (this.q >= this.cap) this.grow();
    const n = this.q * 4 + k, p = n * 3, d = n * 4;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.uv[n * 2] = u; this.uv[n * 2 + 1] = v;
    this.nor[d] = nx; this.nor[d + 1] = ny; this.nor[d + 2] = nz;
    this.dat[d] = layer; this.dat[d + 1] = sl; this.dat[d + 2] = bl; this.dat[d + 3] = ao;
    this.ext[d] = tint; this.ext[d + 1] = wind; this.ext[d + 2] = wet;
  }
  end(flip) { this.flip[this.q++] = flip ? 1 : 0; }
  build() {
    const q = this.q, idx = q * 4 > 65535 ? new Uint32Array(q * 6) : new Uint16Array(q * 6);
    for (let i = 0; i < q; i++) { const b = i * 4, o = this.flip[i]; idx.set([b + o, b + 1 + o, b + 2 + o, b + o, b + 2 + o, b + (3 + o) % 4], i * 6); }
    let y0 = H, y1 = 0;
    for (let i = 1; i < q * 12; i += 3) { const y = this.pos[i]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { pos: this.pos.slice(0, q * 12), uv: this.uv.slice(0, q * 8), nor: this.nor.slice(0, q * 16), dat: this.dat.slice(0, q * 16), ext: this.ext.slice(0, q * 16), idx, y0, y1 };
  }
}
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
// deslocamentos lineares das 3 células que tocam cada vértice de cada face, resolvidos uma única vez
const STEP = [STRIDE_X, 1, H];
for (const F of FACES) {
  F.off = F.n[0] * STEP[0] + F.n[1] + F.n[2] * STEP[2];
  const ax = [0, 1, 2].filter(a => F.n[a] === 0);
  F.d = F.c.map(c => ax.map(a => (c[a] ? 1 : -1) * STEP[a]));
}
const AO = [110, 160, 208, 255];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const layerOf = BLOCKS.map(b => b.tiles ? [b.tiles.side, b.tiles.side, b.tiles.top, b.tiles.bottom, b.tiles.side, b.tiles.side].map(t => LAYER[t]) : null);
const wideOf = BLOCKS.map(b => b.tiles ? [b.tiles.side, b.tiles.side, b.tiles.top, b.tiles.bottom, b.tiles.side, b.tiles.side].map(t => WIDE.has(t)) : null);

// Placa vertical de vegetação girada em `ang`, com vento só nos vértices de cima.
function card(g, x, y, z, ang, w, h, layer, sl, bl, tint, wind, lean = 0, wet = 0) {
  const ny = 127;
  const c = Math.cos(ang) * w / 2, s = Math.sin(ang) * w / 2, lx = -Math.sin(ang) * lean, lz = Math.cos(ang) * lean;
  // v e u param antes da borda: com repetição ligada, o filtro linear traria a base densa para o topo
  g.vert(0, x - c, y, z - s, .01, .01, 0, ny, 0, layer, sl, bl, 150, tint, 0, wet);
  g.vert(1, x + c, y, z + s, .99, .01, 0, ny, 0, layer, sl, bl, 150, tint, 0, wet);
  g.vert(2, x + c + lx, y + h, z + s + lz, .99, .985, 0, ny, 0, layer, sl, bl, 255, tint, wind, wet);
  g.vert(3, x - c + lx, y + h, z - s + lz, .01, .985, 0, ny, 0, layer, sl, bl, 255, tint, wind, wet);
  g.end(false);
}
const PLANT_SIZE = { tallgrass: [1, .95], reed: [.95, 2.5], seaweed: [.9, 1.7], dry_bush: [1, .8] };

export function meshChunk(getChunk, cx, cz) {
  const X0 = cx * CS, Z0 = cz * CS, top = loadVolume(getChunk, cx, cz);
  computeLight(top);
  const solid = new Geo(1024), leaves = new Geo(256), grass = new Geo(512), water = new Geo(256), col = {};
  for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) {
    const wx = X0 + x, wz = Z0 + z;
    column(wx, wz, col);
    const tint = Math.max(0, Math.min(255, (col.biome === 3 ? 230 : 128 + (.5 - col.wet) * 700 + (col.h - 40) * 2) | 0));
    for (let y = 0, i = at(x, 0, z); y <= top; y++, i++) {
      const b = vol[i];
      if (!b) continue;
      const def = BLOCKS[b], sl = sky[i] * 17, bl = lamp[i] * 17;
      if (WATER[b]) {
        for (let f = 0; f < 6; f++) {
          const F = FACES[f], nb = vol[i + F.off];
          if (y === 0 && f === 3) continue;
          if (WATER[nb] || (f !== 2 && OPAQUE[nb])) continue;
          const covered = WATER[vol[i + 1]];
          for (let k = 0; k < 4; k++) { const c = F.c[k]; water.vert(k, x + c[0], y + (c[1] && !covered ? .875 : c[1]), z + c[2], c[0], c[2], F.n[0] * 127, F.n[1] * 127, F.n[2] * 127, 0, Math.max(sl, sky[i + 1] * 17), bl, 255, 0, 0); }
          water.end(false);
        }
        if (b === B.agua) continue;
      }
      if (def.plant) {
        const h1 = ihash(wx, 401, wz), h2 = ihash(wx, 402, wz), L = LAYER[def.plant];
        if (def.flat) {
          const a = h1 * 6.28, r = .42 + h2 * .16, px = x + .5, pz = z + .5;
          for (let k = 0; k < 4; k++) { const t = a + (k + .5) * Math.PI / 2; grass.vert(k, px + Math.cos(t) * r * 1.41, y - .06, pz - Math.sin(t) * r * 1.41, UV[k][0], UV[k][1], 0, 127, 0, L, sl, bl, 255, tint, 0); }
          grass.end(false);
          continue;
        }
        const [w, h] = PLANT_SIZE[def.plant] || [.62, .72], px = x + .5 + (h1 - .5) * .3, pz = z + .5 + (h2 - .5) * .3, n = def.plant === 'tallgrass' || def.plant === 'reed' ? 3 : 2;
        for (let k = 0; k < n; k++) card(grass, px, y, pz, h1 * 6.28 + k * Math.PI / n, w, h * (.85 + h2 * .3), L, sl, bl, tint, def.aquatic ? 120 : 200, (h2 - .5) * .15, def.aquatic ? 255 : 0);
        continue;
      }
      if (def.shape === 'lantern') { lanternBox(solid, x, y, z, sl); continue; }

      let exposed = 0, ex = 0, ey = 0, ez = 0;
      for (let f = 0; f < 6; f++) {
        const F = FACES[f];
        if (y === 0 && f === 3) continue;
        const ni = i + F.off, nb = vol[ni];
        if (OPAQUE[nb] || (nb === b && def.see)) continue;
        exposed++; ex += F.n[0]; ey += F.n[1]; ez += F.n[2];
        const L = layerOf[b][f], wide = wideOf[b][f];
        let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
        for (let k = 0; k < 4; k++) {
          const [d1, d2] = F.d[k], i1 = ni + d1, i2 = ni + d2, i3 = i1 + d2;
          const s1 = SOLID[vol[i1]], s2 = SOLID[vol[i2]], s3 = SOLID[vol[i3]];
          const ao = AO[s1 && s2 ? 0 : 3 - s1 - s2 - s3];
          // luz suave: média das células livres ao redor do vértice
          let ls = sky[ni], lb = lamp[ni], n = 1;
          if (!OPAQUE[vol[i1]]) { ls += sky[i1]; lb += lamp[i1]; n++; }
          if (!OPAQUE[vol[i2]]) { ls += sky[i2]; lb += lamp[i2]; n++; }
          if (!OPAQUE[vol[i3]] && !(s1 && s2)) { ls += sky[i3]; lb += lamp[i3]; n++; }
          const l = ls / n * 17 + lb / n * 17;
          if (k === 0) a0 = ao + l; else if (k === 1) a1 = ao + l; else if (k === 2) a2 = ao + l; else a3 = ao + l;
          const c = F.c[k];
          let u, v;
          if (!wide) { u = UV[k][0]; v = UV[k][1]; }
          else { u = (f < 2 ? z + c[2] : x + c[0]) * .5; v = (f === 2 || f === 3 ? z + c[2] : y + c[1]) * .5; }
          solid.vert(k, x + c[0], y + c[1], z + c[2], u, v, F.n[0] * 127, F.n[1] * 127, F.n[2] * 127, L, ls / n * 17, lb / n * 17, ao, tint, 0, WATER[nb] ? 255 : 0);
        }
        solid.end(a0 + a2 < a1 + a3);
      }
      if (def.leaf && exposed) {
        // folhagem fora da grade quebra a silhueta cúbica da copa
        const L = LAYER[def.key === 'folhas_pinheiro' ? 'pine_card' : 'leaf_card'], l = Math.hypot(ex, ey, ez) || 1, a = ihash(wx, y, wz) * 6.28;
        const nx = ex / l * 100, ny = ey / l * 100 + 60, nz = ez / l * 100, sk = Math.max(sl, 60);
        for (let k = 0; k < 2; k++) {
          const t = a + k * 1.57, c = Math.cos(t) * .98, s = Math.sin(t) * .98, tilt = (ihash(wx + k, y, wz) - .5) * .7, ox = -Math.sin(t) * tilt, oz = Math.cos(t) * tilt;
          const V = [[-c - ox, -.92, -s - oz], [c - ox, -.92, s - oz], [c + ox, .98, s + oz], [-c + ox, .98, -s + oz]];
          for (let q = 0; q < 4; q++) leaves.vert(q, x + .5 + V[q][0], y + .5 + V[q][1], z + .5 + V[q][2], UV[q][0] * .98 + .01, UV[q][1] * .98 + .01, nx, ny, nz, L, sk, bl, q < 2 ? 175 : 255, tint, 90);
          leaves.end(false);
        }
      }
      if (b === B.grama && !vol[i + 1]) {
        const s1 = sky[i + 1] * 17, b1 = lamp[i + 1] * 17;
        if (s1 > 60) for (let k = 0; k < 3; k++) {
          const r = ihash(wx, 410 + k, wz), q = ihash(wx, 420 + k, wz);
          card(grass, x + .2 + r * .6, y + 1, z + .2 + q * .6, r * 17, .95, .22 + q * .26, LAYER.blades, s1, b1, tint, 130, (r - .5) * .3);
        }
      }
    }
  }
  const light = new Uint8Array(CS * CS * H);
  for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) for (let y = 0, i = at(x, 0, z), o = vox(x, 0, z); y < H; y++) light[o + y] = sky[i + y] << 4 | lamp[i + y];
  return { solid: solid.build(), leaves: leaves.build(), grass: grass.build(), water: water.build(), light };
}
function lanternBox(g, x, y, z, sl) {
  for (const [x0, x1, y0, y1] of [[.3, .7, 0, .58], [.42, .58, .58, .74]]) for (const F of FACES) {
    for (let k = 0; k < 4; k++) { const c = F.c[k]; g.vert(k, x + (c[0] ? x1 : x0), y + (c[1] ? y1 : y0), z + (c[2] ? x1 : x0), y0 ? .02 + UV[k][0] * .06 : UV[k][0], y0 ? .02 + UV[k][1] * .06 : UV[k][1], F.n[0] * 127, F.n[1] * 127, F.n[2] * 127, LAYER.lantern, sl, 255, 255, 0, 0); }
    g.end(false);
  }
}
