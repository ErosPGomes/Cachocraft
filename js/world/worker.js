// Gera terreno, luz e malhas fora da thread principal: andar pelo mundo não trava o quadro.
// Mensagens → { t:'init', edits } · { t:'load', cx, cz } · { t:'edit', list } · { t:'far', ... } · { t:'cancel', keys }
import { CS, vox } from './blocks.js';
import { genChunk, genFar } from './worldgen.js';
import { meshChunk } from './mesher.js';

const chunks = new Map(), edits = new Map(), sent = new Set();
const jobs = { edit: [], load: [], far: null };
const CACHE = 1400;   // ~34 MB de blocos; além disso, descarta o menos usado (Map preserva a ordem de inserção)

function getChunk(cx, cz) {
  const key = cx + ',' + cz;
  let c = chunks.get(key);
  if (c) { chunks.delete(key); chunks.set(key, c); return c; }
  c = genChunk(cx, cz);
  const e = edits.get(key);
  if (e) for (const [i, b] of e) c[i] = b;
  chunks.set(key, c);
  if (chunks.size > CACHE) chunks.delete(chunks.keys().next().value);
  return c;
}
function send(cx, cz, first) {
  const m = meshChunk(getChunk, cx, cz), tr = [m.light.buffer];
  for (const k of ['solid', 'leaves', 'grass', 'water']) for (const a of Object.values(m[k])) if (a.buffer) tr.push(a.buffer);
  const msg = { t: 'chunk', cx, cz, ...m };
  if (first) { msg.blocks = getChunk(cx, cz).slice(); tr.push(msg.blocks.buffer); }
  postMessage(msg, tr);
}
function applyEdits(list) {
  const touch = new Map();
  for (const [x, y, z, b] of list) {
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), key = cx + ',' + cz, i = vox(x - cx * CS, y, z - cz * CS);
    if (!edits.has(key)) edits.set(key, new Map());
    edits.get(key).set(i, b);
    getChunk(cx, cz)[i] = b;
    // a luz alcança 8 blocos: refaz também os vizinhos dentro desse raio, com o pedaço editado primeiro
    for (let i2 = -1; i2 <= 1; i2++) for (let j = -1; j <= 1; j++) {
      const lx = x - cx * CS, lz = z - cz * CS;
      const near = (i2 === 0 || (i2 < 0 ? lx < 8 : lx >= CS - 8)) && (j === 0 || (j < 0 ? lz < 8 : lz >= CS - 8));
      if (!near) continue;
      const k = (cx + i2) + ',' + (cz + j), edge = (i2 < 0 && lx === 0) || (i2 > 0 && lx === CS - 1) || (j < 0 && lz === 0) || (j > 0 && lz === CS - 1);
      const p = i2 === 0 && j === 0 ? 0 : edge ? 1 : 2;
      if (sent.has(k)) touch.set(k, Math.min(p, touch.get(k) ?? 9));
    }
  }
  for (const [k, p] of [...touch].sort((a, b) => a[1] - b[1])) {
    if (p < 2) { const [cx, cz] = k.split(',').map(Number); jobs.edit = jobs.edit.filter(q => q !== k); send(cx, cz); }
    else if (!jobs.edit.includes(k)) jobs.edit.push(k);
  }
}

// Um trabalho por volta do laço de eventos: edições novas passam na frente da fila de carregamento.
const pump = new MessageChannel();
let pumping = false;
const kick = () => { if (!pumping) { pumping = true; pump.port2.postMessage(0); } };
pump.port1.onmessage = () => {
  pumping = false;
  if (jobs.edit.length) { const [cx, cz] = jobs.edit.shift().split(',').map(Number); send(cx, cz); }
  else if (jobs.load.length) { const [cx, cz] = jobs.load.shift(); sent.add(cx + ',' + cz); send(cx, cz, true); }
  else if (jobs.far) { const j = jobs.far; jobs.far = null; const g = genFar(j.cx, j.cz, j.n, j.step); postMessage({ t: 'far', cx: j.cx, cz: j.cz, n: j.n, ...g }, [g.pos.buffer, g.col.buffer, g.nor.buffer]); }
  else return;
  kick();
};
onmessage = ({ data: m }) => {
  if (m.t === 'init') for (const [k, list] of m.edits) edits.set(k, new Map(list));
  else if (m.t === 'load') jobs.load.push([m.cx, m.cz]);
  else if (m.t === 'edit') applyEdits(m.list);
  else if (m.t === 'far') jobs.far = m;
  else if (m.t === 'drop') for (const k of m.keys) sent.delete(k);
  kick();
};
