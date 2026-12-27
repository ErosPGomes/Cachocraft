// Campos de distância → malha suave (surface nets). Formas orgânicas sem arquivos de modelo externos.
import * as THREE from '../vendor/three.module.min.js';

export const len = Math.hypot;
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const X = x - cx, Y = y - cy, Z = z - cz, k0 = len(X / rx, Y / ry, Z / rz), k1 = len(X / (rx * rx), Y / (ry * ry), Z / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
};
// cápsula com raio variando de r1 a r2
export const cap = (x, y, z, ax, ay, az, bx, by, bz, r1, r2 = r1) => {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return len(px - dx * t, py - dy * t, pz - dz * t) - (r1 + (r2 - r1) * t);
};
export const rbox = (x, y, z, cx, cy, cz, hx, hy, hz, r) => {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};
const srgb = c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
export const rgb = hex => { const c = parseInt(hex.slice(1), 16); return [c >> 16 & 255, c >> 8 & 255, c & 255].map(v => srgb(v / 255)); };
export const mixc = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };

// box: [x0,y0,z0,x1,y1,z1] · color(x,y,z) → rgb linear · fur(x,y,z) → multiplicador do comprimento do pelo
export function sdfGeometry(f, box, cell, color, fur) {
  const [x0, y0, z0, x1, y1, z1] = box, nx = Math.ceil((x1 - x0) / cell) + 2, ny = Math.ceil((y1 - y0) / cell) + 2, nz = Math.ceil((z1 - z0) / cell) + 2;
  const d = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => (i * ny + j) * nz + k;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) d[at(i, j, k)] = f(x0 + (i - .5) * cell, y0 + (j - .5) * cell, z0 + (k - .5) * cell);
  const pos = [], idx = [], E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const c8 = new Float32Array(8);
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    let m = 0;
    for (let c = 0; c < 8; c++) { c8[c] = d[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; if (c8[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((m >> a & 1) === (m >> b & 1)) continue;
      const t = c8[a] / (c8[a] - c8[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    id[at(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i - .5 + sx / n) * cell, y0 + (j - .5 + sy / n) * cell, z0 + (k - .5 + sz / n) * cell);
  }
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const a = d[at(i, j, k)] < 0, q = (A, B, C, D, flip) => idx.push(...(flip ? [A, B, C, A, C, D] : [A, C, B, A, D, C]));
    if (a !== d[at(i + 1, j, k)] < 0) q(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], a);
    if (a !== d[at(i, j + 1, k)] < 0) q(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], a);
    if (a !== d[at(i, j, k + 1)] < 0) q(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], a);
  }
  const nor = new Float32Array(pos.length), col = new Float32Array(pos.length), len1 = new Float32Array(pos.length / 3), e = cell * .5;
  for (let p = 0; p < pos.length; p += 3) {
    const x = pos[p], y = pos[p + 1], z = pos[p + 2];
    const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = len(gx, gy, gz) || 1;
    nor.set([gx / l, gy / l, gz / l], p); col.set(color(x, y, z), p); len1[p / 3] = fur ? fur(x, y, z) : 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aFur', new THREE.BufferAttribute(len1, 1));
  g.setIndex(idx);
  return g;
}
// Cascas de pelo: a mesma malha repetida N vezes por instância, cada uma um pouco mais afastada da pele.
export function furShells(g, n) {
  const s = new THREE.InstancedBufferGeometry();
  s.index = g.index; Object.assign(s.attributes, g.attributes);
  s.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => (i + 1) / n), 1));
  s.instanceCount = n;
  g.computeBoundingSphere(); s.boundingSphere = g.boundingSphere;
  return s;
}
