// Poderes temporários dos kits: tempo restante, ativação e efeitos contínuos.
import { save } from './shared/state.js';
import { POWERS } from './shared/data.js';
import { clamp } from './shared/math.js';
import { Sfx } from './shared/audio.js';
import { atmo } from './render/atmosphere.js';
import { puff } from './render/effects.js';
import { $, toast, setText } from './ui/hud.js';
import { player } from './entities/player.js';
import { net } from './net/bus.js';
import { dog, dogSay } from './entities/dog.js';
import { achieve } from './goals.js';

// segundos restantes de cada poder (0 = inativo); fica no save para não perder o efeito ao recarregar
export const powers = Object.fromEntries(Object.keys(POWERS).map(k => [k, clamp(+save.powers?.[k] || 0, 0, POWERS[k].dur)]));
save.powers = powers;

// Retorna true se o kit foi gasto. Com o poder ainda cheio, recusa para não desperdiçar.
export function usePower(id) {
  const P = POWERS[id];
  if (powers[id] > P.dur * .8) { toast(`${P.name} ainda está ativo. Guarde o kit para depois!`, 'info', 2500); return false; }
  powers[id] = P.dur;
  if (id === 'cura') { player.hp = Math.min(100, player.hp + 25); dog.health = Math.min(100, dog.health + 25); dog.poisonT = 0; if (net.guest) net.send({ t: 'act', a: 'heal' }); }
  Sfx.good(); puff(player.x, player.y + .5, player.z, .9, .9, .6, 16);
  toast(`${P.icon} ${P.name} por ${P.dur} s! ${P.tip}`, 'good', 5000);
  dogSay({ voar: 'VOCÊ TÁ VOANDO?! Eu vou pelo chão mesmo!', forca: 'Uau, que fortão!', cura: 'Ahhh, que quentinho bom...', visao: 'Agora você enxerga igual a mim no escuro!' }[id], false);
  achieve('poder');
  return true;
}
const chips = {};
export function updatePowers(dt) {
  for (const [id, P] of Object.entries(POWERS)) {
    const before = powers[id], t = powers[id] = Math.max(0, before - dt);
    if (before > 5 && t <= 5) toast(`${P.name} acaba em 5 segundos.${id === 'voar' ? ' Pode descer tranquilo: o pouso não machuca.' : ''}`, 'warn', 3000);
    if (before > 0 && t === 0) toast(`${P.name} acabou.`, 'info', 2000);
    let c = chips[id];
    if (!c && t > 0) { c = chips[id] = document.createElement('div'); c.className = 'pill power'; c.style.setProperty('--c', P.color); $('#powers').append(c); }
    if (c) { c.hidden = t <= 0; if (t > 0) { setText(c, `${P.icon} ${P.name} ${Math.ceil(t)}s`); c.style.setProperty('--p', `${t / P.dur * 100}%`); } }
  }
  if (powers.cura > 0 && player.downT <= 0) { player.hp = Math.min(100, player.hp + dt * 4); dog.health = Math.min(100, dog.health + dt * 4); dog.poisonT = 0; }
  atmo.uVision.value += ((powers.visao > 0 ? 1 : 0) - atmo.uVision.value) * Math.min(1, dt * 3);
}
