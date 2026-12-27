// Regras do protocolo da sala, sem DOM nem rede. Tudo que chega de outro navegador passa por aqui antes de tocar no jogo.
import { BLOCKS, H } from '../world/blocks.js';
import { ITEMS, COATS, COLLARS, ACCESSORIES, HUMANS } from '../shared/data.js';

export const PROTO = 1, MAX_PLAYERS = 4, MAX_EDITS = 600;
// sem 0/O, 1/I/L: o código é ditado em voz alta
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = (rnd = n => crypto.getRandomValues(new Uint8Array(n))) => {
  let s = '';
  while (s.length < 6) for (const b of rnd(8)) if (b < 248 && s.length < 6) s += ALPHABET[b % 31];   // 248 = 8×31: descarta o resto para não enviesar
  return s;
};
export const cleanCode = v => { const s = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length === 6 && [...s].every(c => ALPHABET.includes(c)) ? s : null; };

// Prova de senha: a senha nunca trafega; o nonce muda a cada conexão, então a prova não pode ser reaproveitada.
export async function proof(nonce, code, password) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${nonce}\n${code}\n${password}`));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
export const num = (v, a, b, def = 0) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : def);
export const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ').trim().slice(0, max) : '');
export const itemKey = k => (k === 'coin' || own(ITEMS, k) || (typeof k === 'string' && k !== 'ar' && k !== 'agua' && BLOCKS.some(b => b.key === k)) ? k : null);
export function skin(s) {
  const o = s && typeof s === 'object' ? s : {}, get = (cat, k, def) => (own(cat, o[k]) ? o[k] : def);
  return { coat: get(COATS, 'coat', 'caramelo'), collar: get(COLLARS, 'collar', 'azul'), acc: get(ACCESSORIES, 'acc', 'nenhum'), human: get(HUMANS, 'human', 'tutora'), body: o.body === 'humano' ? 'humano' : 'cachorro' };
}
export const profile = p => ({ name: text(p?.name, 14) || 'Visitante', skin: skin(p?.skin) });
const LIM = 1e7;
export const pos = p => p && [p.x, p.y, p.z].every(Number.isFinite) && Math.abs(p.x) < LIM && Math.abs(p.z) < LIM && p.y > -50 && p.y < 400;
// near: { x, z } do autor; blocos longe demais dele são descartados
export function edits(list, near, max = MAX_EDITS) {
  if (!Array.isArray(list) || list.length > max) return [];
  return list.filter(e => Array.isArray(e) && e.length === 4 && e.every(Number.isInteger) && Math.abs(e[0]) < LIM && Math.abs(e[2]) < LIM && e[1] > 0 && e[1] < H && e[3] >= 0 && e[3] < BLOCKS.length
    && (!near || Math.hypot(e[0] - near.x, e[2] - near.z) < 48));
}
export const POSES = ['stand', 'sick', 'swim', 'shake', 'lie'];
export function playerState(m) {
  if (!pos(m)) return null;
  return { x: m.x, y: m.y, z: m.z, yaw: num(m.yaw, -1e4, 1e4), pitch: num(m.pitch, -1.6, 1.6), speed: num(m.speed, 0, 40), pose: POSES.includes(m.pose) ? m.pose : 'stand', fl: num(m.fl, 0, 63) | 0, key: m.key ? itemKey(m.key) : null };
}
