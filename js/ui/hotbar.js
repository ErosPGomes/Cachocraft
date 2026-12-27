// Barra de itens e o inventário do jogador (instância única, com o DOM observando as mudanças).
import { save } from '../shared/state.js';
import { createInventory, INV_SIZE, HOTBAR } from '../shared/inventory.js';
import { ITEMS, isEdible } from '../shared/data.js';
import { itemIcon, itemName, isBlockKey } from '../models/items.js';
import { $ } from './hud.js';

const fresh = !(save.inv?.length === INV_SIZE);
if (fresh) save.inv = Object.assign(Array(INV_SIZE).fill(null), [{ key: 'graveto', n: 3 }, { key: 'racao', n: 4 }, { key: 'tabuas', n: 16 }, { key: 'lanterna', n: 2 }, { key: 'pelucia', n: 2 }]);
const listeners = [];
export const onInventory = fn => listeners.push(fn);
export const inventory = createInventory(save.inv, () => { renderHotbar(); for (const f of listeners) f(); });
export const hotbar = { sel: 0, get key() { return inventory.slots[hotbar.sel]?.key || null; } };

export function slotEl(it) {
  const e = document.createElement('div');
  e.className = 'slot';
  if (!it) return e;
  const c = document.createElement('canvas'); c.width = c.height = 96; c.getContext('2d').drawImage(itemIcon(it.key), 0, 0);
  e.append(c);
  if (it.n > 1) { const n = document.createElement('b'); n.textContent = it.n; e.append(n); }
  e.title = itemName(it.key);
  return e;
}
let timer = 0;
export function select(i, label = true) { hotbar.sel = (i + HOTBAR) % HOTBAR; renderHotbar(label); for (const f of listeners) f(); }
export function renderHotbar(label) {
  const bar = $('#hotbar');
  bar.replaceChildren(...Array.from({ length: HOTBAR }, (_, i) => {
    const e = slotEl(inventory.slots[i]);
    if (i === hotbar.sel) e.classList.add('sel');
    const k = document.createElement('i'); k.textContent = i + 1; e.append(k);
    e.addEventListener('click', () => select(i));
    return e;
  }));
  if (!label) return;
  const key = hotbar.key, l = $('#heldLabel');
  l.textContent = !key ? '' : itemName(key) + (isEdible(key) ? ' · segure clique dir. para comer · Q joga' : isBlockKey(key) ? ' · clique dir. coloca' : ITEMS[key]?.power ? ' · clique dir. usa o poder' : key === 'jarra' ? ' · segure clique dir. para beber · mire no potinho' : ' · clique dir. joga');
  l.classList.toggle('show', !!key);
  clearTimeout(timer); timer = setTimeout(() => l.classList.remove('show'), 2500);
}
