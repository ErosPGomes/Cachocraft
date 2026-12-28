// Estado salvo do jogador e relógio da simulação, compartilhados pelos módulos.
import { CATALOG } from './data.js';
import { GROUND, HOME } from '../world/worldgen.js';
import { cleanCode } from '../net/protocol.js';

const SAVE_KEY = 'cachocraft3d-save-v1';
const DEFAULTS = {
  coins: 10, unlocked: [],
  playerSkin: { coat: 'pretinho', collar: 'azul', acc: 'nenhum', body: 'cachorro', human: 'tutora' },
  dogSkin: { coat: 'caramelo', collar: 'vermelha', acc: 'nenhum' },
  dogName: 'Paçoca', playerName: '', learned: [], muted: false,
  inv: null, dayT: .14, pos: null, goals: [],
  settings: { quality: 'auto', view: 0, sens: 1 },
};
function read() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    const out = { ...structuredClone(DEFAULTS), ...s };
    for (const k of ['playerSkin', 'dogSkin', 'settings']) out[k] = { ...DEFAULTS[k], ...s[k] };   // saves antigos não têm todos os campos
    if (!Number.isFinite(out.dayT)) out.dayT = DEFAULTS.dayT;
    return out;
  } catch { return structuredClone(DEFAULTS); }
}
export const save = read();
// Convidado (?sala=CÓDIGO): leva inventário e personagem, mas posição, hora e cachorro são do mundo do dono.
// Os valores do próprio mundo ficam guardados aqui e voltam para o save sem alteração.
export const ROOM = cleanCode(new URLSearchParams(location.search).get('sala'));
const mine = ROOM ? structuredClone({ pos: save.pos, dayT: save.dayT, dogName: save.dogName, dogSkin: save.dogSkin, dogStats: save.dogStats, learned: save.learned }) : null;
if (ROOM) Object.assign(save, { pos: null, dogStats: null });
export function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(mine ? { ...save, ...mine } : save)); return true; } catch { return false; } }

export const game = { time: 0 };
export const SPAWN = { x: HOME.x + .5, y: GROUND, z: HOME.z + 2.5 };
export const dogName = () => save.dogName;
export const learned = id => save.learned.includes(id);
export const learn = id => { if (!learned(id)) save.learned.push(id); };
export const isHuman = () => save.playerSkin.body === 'humano';
export const isUnlocked = (kind, key) => CATALOG[kind][key].price === 0 || save.unlocked.includes(`${kind}:${key}`);
