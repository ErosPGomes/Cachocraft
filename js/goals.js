// Objetivos curtos que apresentam as mecânicas. Podem ser cumpridos em qualquer ordem.
import { save, dogName } from './shared/state.js';
import { addCoins, toast, showGoal } from './ui/hud.js';
import { Sfx } from './shared/audio.js';

export const GOALS = [
  ['carinho', () => `Faça carinho em ${dogName()}`, 3],
  ['graveto', () => `Jogue um graveto e espere ${dogName()} trazer`, 4],
  ['agua', () => 'Encha o potinho de água (jarra na torneira)', 3],
  ['poder', () => 'Ache um kit de poder no campo (facho de luz) e use quando quiser', 5],
  ['lago', () => 'Nade no lago, seguindo a trilha até o píer', 5],
  ['arvore', () => 'Derrube uma árvore cortando a base do tronco', 5],
  ['osso', () => 'Ache um fóssil de osso cavando fundo ou numa caverna', 6],
  ['racao', () => 'Crie ração com palha e osso', 5],
  ['lanterna', () => 'Crie e coloque uma lanterna', 5],
  ['dormir', () => 'Durma no tapete de pelo durante a noite', 5],
  ['acampamento', () => 'Encontre um acampamento abandonado (⛺ na bússola)', 15],
];
export const currentGoal = () => GOALS.find(([id]) => !save.goals.includes(id));
export const goalText = () => { const g = currentGoal(); return g ? g[1]() : null; };
export const refreshGoal = () => showGoal(goalText(), save.goals.length, GOALS.length);
export function achieve(id) {
  if (save.goals.includes(id)) return;
  const g = GOALS.find(([k]) => k === id);
  save.goals.push(id);
  addCoins(g[2]); Sfx.good();
  toast(`Objetivo cumprido: ${g[1]()}. +${g[2]} ossinhos!`, 'good', 4500);
  refreshGoal();
}
