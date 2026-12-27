// Texturas procedurais 128×128 em sampler2DArray: cor (sRGB) + normal/rugosidade.
// Array em vez de atlas: cada camada repete e tem mipmaps próprios, sem sangramento entre blocos vizinhos.
import * as THREE from '../vendor/three.module.min.js';
import { TILES, LAYER } from '../world/blocks.js';
import { clamp, lerp, smooth, ihash } from '../shared/math.js';

const N = 128;
// ruído periódico (período em células) para a textura emendar sem costura
const wrap = (i, p) => ((i % p) + p) % p;
function pn(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, U = u * u * (3 - 2 * u), V = v * v * (3 - 2 * v);
  const x0 = wrap(xi, p), x1 = wrap(xi + 1, p), y0 = wrap(yi, p), y1 = wrap(yi + 1, p);
  return lerp(lerp(ihash(x0, s, y0), ihash(x1, s, y0), U), lerp(ihash(x0, s, y1), ihash(x1, s, y1), U), V);
}
function pf(x, y, p, s, o = 4) { let r = 0, a = .5, n = 0; for (let i = 0; i < o; i++) { r += a * pn(x * p, y * p, p, s + i * 13); n += a; a *= .5; p *= 2; } return r / n; }
// células de Voronoi periódicas: [distância ao centro, distância à borda, id da célula]
const vo = [0, 0, 0];
function vor(x, y, p, s, jit = .9) {
  x *= p; y *= p;
  const xi = Math.floor(x), yi = Math.floor(y);
  let a = 9, b = 9, id = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const cx = wrap(xi + i, p), cy = wrap(yi + j, p), h = ihash(cx, s, cy);
    const dx = xi + i + .5 + (h - .5) * jit - x, dy = yi + j + .5 + (ihash(cx, s + 7, cy) - .5) * jit - y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < a) { b = a; a = d; id = h; } else if (d < b) b = d;
  }
  vo[0] = a; vo[1] = b - a; vo[2] = id;
  return vo;
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// Cada pintor recebe (u, v) em 0..1 com v para CIMA e devolve [r, g, b, altura 0..1, rugosidade, alfa].
const out = (c, h, r = .92, a = 1) => [c[0], c[1], c[2], h, r, a];
const soil = (u, v) => {
  const n = pf(u, v, 6, 11, 5), [d, , id] = vor(u, v, 11, 21), peb = id > .72 ? smooth(.08 + (id - .72) * .8, .02, d) : 0;
  return out(mul(mix3(mix3([92, 66, 44], [138, 102, 70], n), [132, 118, 102], peb * .6), .82 + pf(u, v, 24, 31, 2) * .36), n * .7 + peb * .2);
};
const loam = (u, v) => { const n = pf(u, v, 4, 15, 5); return out(mul(mix3([92, 66, 44], [134, 99, 68], n), .82 + pf(u, v, 14, 31, 2) * .36), n, .95); };
const rock = (u, v, s = 41) => {
  const n = pf(u, v, 4, s, 6), cr = Math.abs(pf(u + n * .1, v, 5, s + 60, 4) - .5), crack = smooth(.022, 0, cr) * smooth(.4, .6, pf(u, v, 3, s + 75, 2)), lay = pf(u * 1, v * 1, 3, s + 90, 3);
  return out(mul(mix3([104, 101, 97], [146, 142, 134], n), (1 - crack * .2) * (.86 + lay * .26)), n * .9 - crack * .18 + .1, .82);
};
const turf = (u, v) => {
  const n = pf(u, v, 5, 51, 4), f = pn(u * 64, v * 22, 0x40, 61) * .5 + pn(u * 22, v * 64, 0x40, 62) * .5, t = pf(u, v, 16, 63, 3);
  return out(mul(mix3([66, 92, 30], [112, 134, 56], n * .5 + f * .5), .62 + t * .7), f * .7 + t * .5, .95);
};
const edge = (u, v, w) => Math.min(smooth(0, w, u), smooth(0, w, 1 - u), smooth(0, w, v), smooth(0, w, 1 - v));
const boneSDF = (x, y, L) => { let d = Math.max(Math.abs(x) - L, Math.abs(y) - .045); for (const i of [-L, L]) for (const j of [-.05, .05]) d = Math.min(d, Math.hypot(x - i, y - j) - .075); return d; };
const bark = (r, g, b, s, k = 1) => (u, v) => {
  const w = pf(u, v * 1, 4, s, 3) * .14, ridge = Math.abs(((u + w) * 7 * k % 1 + 1) % 1 - .5) * 2, brk = pn(u * 14, v * 5, 14 * 5, s + 5), n = pf(u, v, 16, s + 9, 3);
  const h = clamp(ridge * .8 + brk * .25 - .1, 0, 1);
  return out(mul([r, g, b], .42 + h * .55 + n * .3), h, .95);
};
const frond = (cols, cell, seed, extra) => (u, v) => {
  // folhas sobrepostas: três camadas de elipses orientadas ao acaso
  let best = -1, c = null, h = 0;
  for (let l = 0; l < 3; l++) {
    const p = cell + l, x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = wrap(xi + i, p), b = wrap(yi + j, p), r = ihash(a, seed + l * 9, b), r2 = ihash(a, seed + 3 + l * 9, b);
      if (r2 < .12) continue;
      const dx = x - xi - i - .2 - r * .6, dy = y - yi - j - .2 - r2 * .6, t = r * 6.28, X = dx * Math.cos(t) + dy * Math.sin(t), Y = -dx * Math.sin(t) + dy * Math.cos(t);
      if (Math.abs(X) > .66) continue;
      const e = 1 - (X * X / .42 + Y * Y / (.075 * (1.2 - X)));
      if (e > 0 && l + r > best) { best = l + r; h = .3 + l * .2 + e * .2; c = mul(mix3(cols[0], cols[1], r2), (.5 + l * .24) * (Math.abs(Y) < .035 ? 1.18 : .92 + e * .12)); if (extra && l === 2 && r > .72) c = extra(X, Y, c); }
    }
  }
  return c ? out(c, h, .7) : out(mul(cols[0], .4), 0, .9, 0);
};
// Ramo de folhas/agulhas recortado num disco irregular, para as placas em volta da copa.
const spray = (base, R) => (u, v) => { const x = u - .5, y = v - .5, a = Math.atan2(y, x), c = base(u, v); c[5] = c[5] && Math.hypot(x, y) < R + .09 * Math.sin(a * 5 + 1) + .05 * Math.sin(a * 11) ? 1 : 0; return c; };
const leafSet = [[46, 82, 24], [104, 146, 48]], pineSet = [[26, 48, 26], [62, 88, 50]];
const needles = (u, v) => {
  let c = null, h = 0;
  for (let l = 0; l < 3; l++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const p = 5, x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y), a = wrap(xi + i, p), b = wrap(yi + j, p), r = ihash(a, 300 + l * 7, b);
    const dx = x - xi - i - .5 - (r - .5) * .8, dy = y - yi - j - .5, t = r * 6.28, X = dx * Math.cos(t) + dy * Math.sin(t), Y = Math.abs(-dx * Math.sin(t) + dy * Math.cos(t));
    if (Math.abs(X) < .8 && Y < .34 * (1 - X * X) && (Y < .05 || ((X * 9 - Y * 7) % 1 + 1) % 1 < .55)) { c = mul(mix3(pineSet[0], pineSet[1], r), .55 + l * .26); h = .3 + l * .3; }
  }
  return c ? out(c, h, .75) : out(mul(pineSet[0], .4), 0, .9, 0);
};
// Lâminas de capim: cada uma é uma curva que afina até a ponta.
const blades = (n, hMin, hMax, w, c0, c1, seed, bend = .16) => (u, v) => {
  let c = null, h = 0, best = -1;
  for (let i = 0; i < n; i++) {
    const r = ihash(i, seed, 1), q = ihash(i, seed, 2), s = ihash(i, seed, 3), top = lerp(hMin, hMax, q);
    if (v > top) continue;
    const t = v / top, x = .08 + r * .84 + (s - .5) * 2 * bend * t * t, d = Math.abs(u - x), W = w * (1 - t * .92) * (.7 + s * .6);
    if (d < W && s > best) { best = s; c = mul(mix3(c0, c1, t * .7 + q * .3), .6 + t * .5 - d / W * .12); h = 1 - d / W; }
  }
  return c ? out(c, h, .8) : out(mix3(c0, c1, .5), 0, .9, 0);
};
const flower = (petal, center, n, R, inner = .3) => (u, v) => {
  const x = u - .5, y = v - .72, d = Math.hypot(x, y), a = Math.atan2(y, x), p = R * (.68 + .32 * Math.abs(Math.cos(a * n / 2)));
  if (d < R * inner) return out(mul(center, .8 + .4 * pn(u * 30, v * 30, 30, 3)), .9, .8);
  if (d < p) return out(mul(petal, .62 + .5 * d / R + .1 * Math.cos(a * n)), .6, .6);
  if (v < .72 && Math.abs(u - .5 - Math.sin(v * 5) * .02) < .018) return out([64, 96, 36], .5, .8);
  const lx = Math.abs(u - .5), ly = v - .12 - lx * 1.1;
  if (lx < .26 && Math.abs(ly) < .05 * (1 - lx / .28)) return out(mul([70, 104, 40], .8 + lx), .5, .8);
  return out([70, 104, 40], 0, .9, 0);
};
const plank = (u, v) => {
  const row = Math.floor(v * 4), x = u + ihash(row, 5, 5) * .7, fy = v * 4 - row, seam = Math.min(smooth(0, .05, fy), smooth(0, .05, 1 - fy)), joint = smooth(0, .012, Math.abs(((x * 1) % 1) - .5));
  const g = pf(u * 1, v * 1, 4, 151 + row, 3), grain = pn(u * 6 + g * 4, v * 64, 64 * 6, 161 + row), tone = ihash(row, 6, 9);
  return out(mul(mix3([126, 90, 54], [172, 130, 82], tone * .5 + grain * .5), (.55 + seam * joint * .45) * (.86 + g * .28)), seam * joint * .8 + grain * .2, .78);
};
const kib = (u, v) => { const [d, , id] = vor(u, v, 6, 171, .55), k = smooth(.5, .3, d); return out(mix3([64, 40, 22], mul(mix3([132, 82, 42], [176, 118, 62], id), .8 + (1 - d) * .3), k), k * (1 - d * d), .85); };
const straw = (u, v) => { const n = pn(u * 5, v * 48, 48 * 5, 181), m = pn(u * 9 + 3, v * 90, 90 * 9, 182), tie = Math.abs(Math.abs(u - .5) - .27) < .025; return tie ? out([112, 60, 34], .2, .9) : out(mul(mix3([148, 112, 44], [222, 186, 98], n * .5 + m * .5), .8 + m * .3), n * .6 + m * .4, .9); };
const grassSide = (top, depth) => (u, v) => { const lim = 1 - depth - pn(u * 14, 1, 14, 191) * .12 - pn(u * 40, 2, 40, 192) * .08; return v > lim ? top(u, v) : (() => { const s = loam(u, v), k = .62 + .38 * smooth(0, .12, lim - v); return [s[0] * k, s[1] * k, s[2] * k, s[3] * .5, s[4], 1]; })(); };
const snowTop = (u, v) => { const n = pf(u, v, 5, 201, 4); return out(mix3([214, 224, 236], [250, 252, 255], n), n, .6); };

const PAINT = {
  grass_top: turf, grass_side: grassSide(turf, .1), dirt: soil, stone: rock,
  sand: (u, v) => { const n = pf(u, v, 5, 71, 3), g = pn(u * 128, v * 128, 128, 72), rip = Math.sin((v * 8 + n * 1.6 + Math.sin(u * 6.283) * .15) * 6.283) * .5 + .5; return out(mul(mix3([186, 160, 116], [218, 196, 152], n * .5 + rip * .18 + g * .3), .9 + g * .14), rip * .45 + g * .25, .93); },
  log_side: bark(116, 86, 58, 81), pine_side: bark(128, 82, 58, 85, .72),
  log_top: (u, v) => { const x = u - .5, y = v - .5, d = Math.max(Math.abs(x), Math.abs(y)) * .35 + Math.hypot(x, y) * .65, n = pf(u, v, 5, 91, 3); if (d > .44) return bark(104, 78, 52, 81)(u, v); const r = Math.sin((d + n * .03) * 95) * .5 + .5; return out(mul(mix3([148, 108, 66], [198, 158, 106], r), .85 + n * .25), r * .4 + .4, .85); },
  leaves: frond(leafSet, 7, 101), leaves_apple: frond(leafSet, 7, 101, (X, Y, c) => Math.hypot(X - .1, Y) < .2 ? mul([196, 34, 30], 1.1 - Math.hypot(X, Y - .06) * 2) : c),
  leaves_pine: needles, leaf_card: spray(frond(leafSet, 7, 111), .38), pine_card: spray(needles, .4),
  planks: plank, white: (u, v) => { const n = pf(u, v, 6, 121, 5); return out(mul([226, 221, 210], .93 + n * .1), n * .5, .9); },
  cobble: (u, v) => { const [d, e, id] = vor(u, v, 7, 131), k = smooth(.02, .16, e), n = pf(u, v, 12, 132, 3); return out(mul(mix3([70, 66, 60], mul([142, 137, 128], .76 + id * .42), k), .82 + n * .3), k * (.75 - d * .4) + n * .15, .85); },
  path: (u, v) => { const n = pf(u, v, 5, 141, 4), [d, , id] = vor(u, v, 15, 142), p = id > .7 ? smooth(.12 + (id - .7) * .9, .05, d) : 0; return out(mul(mix3(mix3([116, 94, 66], [152, 126, 92], n), [146, 138, 126], p * .7), .86 + pf(u, v, 32, 143, 2) * .26), n * .45 + p * .35, .92); },
  roof: (u, v) => { const row = Math.floor(v * 4), fy = v * 4 - row, x = u * 4 + (row % 2) * .5, fx = x - Math.floor(x), id = ihash(wrap(Math.floor(x), 4), 145, row), arc = Math.sqrt(Math.max(0, 1 - (fx * 2 - 1) ** 2)), n = pf(u, v, 10, 146, 3); return out(mul(mix3([118, 48, 32], [170, 84, 56], id * .6 + n * .4), (.5 + arc * .5) * (.55 + .45 * smooth(0, .22, 1 - fy + .1)) * (.6 + .4 * smooth(0, .1, fy))), arc * .6 + (1 - fy) * .4, .8); },
  glass: (u, v) => { const e = edge(u, v, .05); return e < .9 ? out(mul([206, 214, 214], .8 + e * .2), 1, .5) : out([176, 206, 214], .4, .06, Math.abs((u + v) % .5 - .1) < .02 ? 1 : 0); },
  hay: straw, hay_top: (u, v) => { const [d, , id] = vor(u, v, 22, 185), k = smooth(.46, .3, d); return out(mix3([104, 76, 32], mul([222, 188, 104], .72 + id * .4), k), k * .8, .92); },
  kibble: kib, kibble_top: (u, v) => { const d = boneSDF(u - .5, v - .5, .22); return d < 0 ? out(mul([238, 228, 200], .82 + smooth(0, -.04, d) * .2), 1, .6) : kib(u, v); },
  bone_block: (u, v) => { const [, e] = vor(u, v, 9, 155), n = pf(u, v, 8, 156, 4), p = smooth(.0, .1, e); return out(mul([232, 222, 194], (.76 + p * .2) * (.9 + n * .16)), p * .6 + n * .2, .6); },
  fossil: (u, v) => { const r = rock(u / 2, v / 2), x = (u - .5) * .92 + (v - .5) * .38, y = -(u - .5) * .38 + (v - .5) * .92, d = boneSDF(x, y, .24); if (d > .03) return r; if (d > 0) return [r[0] * .55, r[1] * .55, r[2] * .55, r[3] * .3, .9, 1]; return out(mul([226, 214, 184], .72 + smooth(0, -.05, d) * .3), .7 + smooth(0, -.05, d) * .3, .65); },
  plush: (u, v) => { const f = pn(u * 60, v * 26, 60 * 26, 165), n = pf(u, v, 8, 166, 3); return out(mul(mix3([176, 96, 110], [226, 158, 166], f), .8 + n * .3), f * .7 + n * .4, 1); },
  vet_sign: (u, v) => { const x = Math.abs(u - .5), y = Math.abs(v - .5); if (edge(u, v, .06) < .95) return out([42, 98, 146], .8, .4); return (x < .11 && y < .32) || (y < .11 && x < .32) ? out([200, 38, 40], .7, .4) : out([244, 244, 240], .5, .4); },
  snow: snowTop, snow_side: grassSide(snowTop, .22),
  gravel: (u, v) => { const [d, e, id] = vor(u, v, 13, 175), k = smooth(.02, .2, e); return out(mul(mix3([74, 70, 64], mix3([118, 112, 104], [170, 158, 142], id), k), 1.05 - d * .3), k * (1 - d * .7), .8); },
  clay: (u, v) => { const n = pf(u, v, 4, 177, 4); return out(mul(mix3([122, 112, 104], [154, 142, 130], n), .95 + pn(u * 60, v * 60, 60, 178) * .1), n * .5, .7); },
  lantern: (u, v) => { const e = edge(u, v, .16), bar = Math.abs(u - .5) < .035; if (e < .8 || bar) return out(mul([52, 42, 34], .7 + e * .4), .8, .5); const d = Math.hypot(u - .5, (v - .42) * .8); return out(mix3([255, 236, 170], [255, 168, 66], smooth(0, .4, d)), .3, .3); },
  flower_red: flower([206, 38, 30], [44, 30, 24], 5, .2, .28), flower_yel: flower([240, 192, 34], [146, 88, 26], 10, .19, .34),
  flower_lil: (u, v) => { for (let i = 0; i < 5; i++) { const x0 = .2 + i * .15, top = .7 + ihash(i, 3, 3) * .28, x = u - x0 - Math.sin(v * 4 + i) * .02; if (v > top) continue; if (v > top - .36) { const w = .036 * (1 - (v - top + .36) / .5), dot = Math.sin(v * 90 + i) * .3 + .7; if (Math.abs(x) < w * (.75 + dot * .4)) return out(mul([132, 98, 190], .6 + dot * .5), .8, .8); } else if (Math.abs(x) < .011) return out([88, 110, 62], .4, .8); } return out([110, 100, 130], 0, .9, 0); },
  tallgrass: blades(30, .4, .98, .026, [52, 78, 26], [142, 160, 72], 211), blades: blades(46, .3, .98, .019, [58, 84, 28], [128, 152, 64], 221, .12),
  reed: (u, v) => { for (let i = 0; i < 4; i++) { const x = u - .2 - i * .2 - Math.sin(v * 2 + i) * .02, t = .78 + ihash(i, 8, 8) * .16; if (v > t - .17 && v < t && Math.abs(x) < .03) return out(mul([84, 56, 36], .75 + ihash(Math.floor(u * 90), 1, Math.floor(v * 90)) * .4), 1, .95); if (v < t + .06 && Math.abs(x) < .009) return out([112, 128, 66], .6, .8); } return blades(12, .5, .95, .02, [66, 90, 38], [138, 154, 80], 231, .14)(u, v); },
  seaweed: (u, v) => { for (let i = 0; i < 5; i++) { const x = u - .14 - i * .18 - Math.sin(v * 9 + i * 2) * .05 * v; if (v < .6 + ihash(i, 4, 4) * .38 && Math.abs(x) < .035 * (1 - v * .6) * (.7 + .5 * Math.abs(Math.sin(v * 40)))) return out(mul([54, 92, 44], .6 + v * .6), .5, .7); } return out([54, 92, 44], 0, .9, 0); },
  lily: (u, v) => { const x = u - .5, y = v - .5, d = Math.hypot(x, y), a = Math.atan2(y, x), notch = Math.abs(a - .6) < .16 * smooth(0, .2, d); if (d > .48 || notch) return out([58, 98, 44], 0, .5, 0); const vein = smooth(.05, 0, Math.abs(Math.sin(a * 7)) * d); return out(mul(mix3([50, 92, 40], [112, 142, 66], vein * .6 + d * .5), .85 + pf(u, v, 6, 241, 3) * .25), .5 + vein * .3, .35); },
  dry_bush: (u, v) => { let m = 9; for (let i = 0; i < 9; i++) { const s = ihash(i, 251, 1) - .5, top = .5 + ihash(i, 252, 1) * .45; if (v < top) m = Math.min(m, Math.abs(u - .5 - s * 1.1 * Math.pow(v, .8)) / (.016 * (1.2 - v))); if (v > .3 && v < top) m = Math.min(m, Math.abs(u - .5 - s * .6 * v - (v - .3) * (i % 2 ? .7 : -.7)) / .008); } return m < 1 ? out(mul([124, 98, 66], .7 + v * .5), 1 - m, .9) : out([124, 98, 66], 0, .9, 0); },
};
// força do relevo por material (0 = liso)
const BUMP = { grass_top: 1.6, sand: 1.1, stone: 2.6, cobble: 4, planks: 2, white: .8, plush: 1.5, roof: 4, clay: .8, snow: .9, glass: .6, gravel: 3.4, vet_sign: .5, lantern: 1.5 };

const albedo = new Uint8Array(N * N * 4 * TILES.length), detail = new Uint8Array(N * N * 4 * TILES.length);
{
  const h = new Float32Array(N * N);
  TILES.forEach((name, L) => {
    const f = PAINT[name], o = L * N * N * 4, k = (BUMP[name] ?? 2.4) * 2.2;
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const c = f((x + .5) / N, (y + .5) / N), p = o + i * 4;
      albedo[p] = clamp(c[0], 0, 255); albedo[p + 1] = clamp(c[1], 0, 255); albedo[p + 2] = clamp(c[2], 0, 255); albedo[p + 3] = c[5] * 255;
      h[i] = c[3]; detail[p + 2] = c[4] * 255;
    }
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const dx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * k, dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * k, l = Math.hypot(dx, dy, 1), p = o + i * 4;
      detail[p] = (-dx / l * .5 + .5) * 255; detail[p + 1] = (-dy / l * .5 + .5) * 255; detail[p + 3] = clamp(h[i], 0, 1) * 255;
    }
  });
}
function arrayTex(data, srgb) {
  const t = new THREE.DataArrayTexture(data, N, N, TILES.length);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
export const albedoTex = arrayTex(albedo, true), detailTex = arrayTex(detail, false);

// Ruído periódico RGBA: r = fbm (nuvens), g = fbm deslocado, ba = normal de ondas (água).
export const noiseTex = (() => {
  const S = 256, d = new Uint8Array(S * S * 4), h = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const u = x / S, v = y / S;
    d[i * 4] = pf(u, v, 8, 401, 5) * 255; d[i * 4 + 1] = pf(u, v, 8, 501, 5) * 255;
    // cristas de onda: |ruído| invertido dá picos finos e vales largos
    h[i] = (1 - Math.abs(pf(u, v, 7, 601, 3) * 2 - 1)) * .7 + pf(u, v, 16, 701, 3) * .5;
  }
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const k = 9, dx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * k, dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * k, l = Math.hypot(dx, dy, 1);
    d[i * 4 + 2] = (-dx / l * .5 + .5) * 255; d[i * 4 + 3] = (-dy / l * .5 + .5) * 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
})();

// ---------- ícones da barra ----------
const TINT = { grass_top: [1, 1.12, .9], tallgrass: [1, 1.1, .9] };
const tileCanvas = {};
export function tileImage(name) {
  if (tileCanvas[name]) return tileCanvas[name];
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), o = LAYER[name] * N * N * 4, t = TINT[name] || [1, 1, 1];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const s = o + ((N - 1 - y) * N + x) * 4, d = (y * N + x) * 4;
    for (let k = 0; k < 3; k++) img.data[d + k] = albedo[s + k] * t[k] * 1.1;
    img.data[d + 3] = albedo[s + 3];
  }
  g.putImageData(img, 0, 0);
  return (tileCanvas[name] = c);
}
export function blockIcon(def, size = 96) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), s = size / 2;
  if (def.plant || def.shape) { const m = size * .08; g.drawImage(tileImage(def.plant || def.tiles.side), m, m, size - 2 * m, size - 2 * m); return c; }
  const k = s * .92 / N;
  const face = (name, a, b, cc, d, e, f, shade) => {
    g.setTransform(a, b, cc, d, e, f);
    g.drawImage(tileImage(name), 0, 0);
    if (shade) { g.fillStyle = `rgba(0,0,0,${shade})`; g.globalCompositeOperation = 'source-atop'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'source-over'; }
  };
  face(def.tiles.top, k, k * .5, -k, k * .5, s, s * .08, 0);
  face(def.tiles.side, k, k * .5, 0, k, s - N * k, s * .08 + N / 2 * k, .18);
  face(def.tiles.side, k, -k * .5, 0, k, s, s * .08 + N * k, .4);
  return c;
}
