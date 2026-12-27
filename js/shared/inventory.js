// Regras do inventário, sem DOM: a interface só observa via onChange.
import { RECIPES } from './data.js';
export const INV_SIZE = 36, STACK = 64, HOTBAR = 9;

export function createInventory(slots, onChange = () => {}) {
  const count = key => slots.reduce((s, it) => s + (it?.key === key ? it.n : 0), 0);
  // Quanto cabe é calculado antes de mexer: ou entra tudo, ou nada entra (evita perder parte de uma pilha).
  const room = key => slots.reduce((s, it) => s + (!it ? STACK : it.key === key ? STACK - it.n : 0), 0);
  function add(key, n = 1) {
    if (room(key) < n) return false;
    for (const it of slots) if (n && it?.key === key && it.n < STACK) { const k = Math.min(n, STACK - it.n); it.n += k; n -= k; }
    for (let i = 0; i < slots.length && n; i++) if (!slots[i]) { const k = Math.min(n, STACK); slots[i] = { key, n: k }; n -= k; }
    onChange();
    return true;
  }
  function remove(key, n = 1) {
    if (count(key) < n) return false;
    for (let i = slots.length - 1; i >= 0 && n; i--) if (slots[i]?.key === key) { const k = Math.min(n, slots[i].n); slots[i].n -= k; n -= k; if (!slots[i].n) slots[i] = null; }
    onChange();
    return true;
  }
  function take(i) {
    const it = slots[i];
    if (!it) return null;
    if (!--it.n) slots[i] = null;
    onChange();
    return it.key;
  }
  function move(a, b) {
    if (a === b) return;
    const A = slots[a], B = slots[b];
    if (A && B && A.key === B.key) { const k = Math.min(A.n, STACK - B.n); B.n += k; A.n -= k; if (!A.n) slots[a] = null; }
    else { slots[a] = B; slots[b] = A; }
    onChange();
  }
  const canCraft = r => Object.entries(r.need).every(([k, n]) => count(k) >= n);
  function craft(r) {
    if (!RECIPES.includes(r) || !canCraft(r)) return false;
    const before = slots.map(s => s && { ...s });
    for (const [k, n] of Object.entries(r.need)) remove(k, n);
    if (add(r.out, r.n)) return true;
    before.forEach((s, i) => { slots[i] = s; });   // sem espaço para o resultado: devolve os ingredientes
    onChange();
    return false;
  }
  return { slots, count, room, add, remove, take, move, canCraft, craft };
}
