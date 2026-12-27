// Janela "Jogar com amigos": criar sala, convidar, entrar com código e tela de entrada pelo link.
import { $, toast } from './hud.js';
import { net } from '../net/bus.js';
import { room, hostRoom, closeRoom, enterRoom, leaveRoom, link, kick, roster } from '../net/session.js';
import { cleanCode } from '../net/protocol.js';
import { save, ROOM } from '../shared/state.js';
import { unlockAudio } from '../shared/audio.js';

const home = () => { location.href = location.pathname; };
const show = (sel, on) => { $(sel).hidden = !on; };
function render() {
  show('#roomNew', !net.online); show('#roomOn', net.online);
  $('#btnRoom').classList.toggle('live', net.online);
  $('#btnRoom').textContent = net.online ? `👥 ${net.players.length + 1}` : '👥';
  if (!net.online) return;
  $('#roomCode').textContent = room.code; $('#roomLink').value = link();
  $('#roomPwInfo').textContent = net.guest ? '' : room.password ? 'Esta sala tem senha: mande a senha separada do link.' : 'Sala sem senha: entra quem tiver o link ou o código.';
  $('#roomLeave').textContent = net.guest ? 'Sair da sala' : 'Fechar a sala';
  const you = document.createElement('li'); you.textContent = `${save.playerName || 'Você'} (você)`;
  $('#roomList').replaceChildren(you, ...roster().map(p => {
    const li = document.createElement('li'); li.textContent = p.name;
    if (net.host) { const b = document.createElement('button'); b.className = 'btn small ghost'; b.textContent = 'Remover'; b.addEventListener('click', () => kick(p.id)); li.append(b); }
    return li;
  }));
}
export function openRooms() { document.exitPointerLock?.(); $('#lock').hidden = true; $('#rooms').hidden = false; render(); }

async function create() {
  const b = $('#roomCreate'); b.disabled = true; b.textContent = 'Criando…';
  try { await hostRoom($('#roomPw').value.trim()); } catch (e) { toast(e.message, 'bad', 6000); $('#roomErr').textContent = e.message; }
  b.disabled = false; b.textContent = 'Criar sala'; render();
}
async function copy() {
  try { await navigator.clipboard.writeText(link()); toast('Link copiado! Mande para seus amigos.', 'good', 2500); }
  catch { $('#roomLink').select(); toast('Selecione e copie o link.', 'info', 2500); }
}
function guestGate() {
  show('#join', true); $('#lock').hidden = true;
  $('#joinCode').textContent = ROOM; $('#joinName').value = save.playerName;
  const msg = (t, bad) => { $('#joinMsg').textContent = t; $('#joinMsg').classList.toggle('bad', !!bad); };
  $('#joinForm').addEventListener('submit', async e => {
    e.preventDefault(); unlockAudio();
    save.playerName = $('#joinName').value.trim().slice(0, 14);
    const go = $('#joinGo'); go.disabled = true; msg('Conectando…');
    try {
      await enterRoom(ROOM, () => {   // a sala tem senha: usa a já digitada ou pede agora
        const f = $('#joinPw'), v = f.value;
        if (v) return Promise.resolve(v);
        show('#joinPwRow', true); msg('Esta sala tem senha.'); go.disabled = false; go.textContent = 'Confirmar'; f.focus();
        return new Promise(ok => { const h = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); if (!f.value) return; $('#joinForm').removeEventListener('submit', h, true); go.disabled = true; msg('Entrando…'); ok(f.value); }; $('#joinForm').addEventListener('submit', h, true); });
      });
      show('#join', false); $('#lock').hidden = false; render();
    } catch (err) { msg(err.message, true); $('#joinPw').value = ''; go.disabled = false; go.textContent = 'Tentar de novo'; }
  });
  $('#joinHome').addEventListener('click', home);
  room.onend = why => { document.exitPointerLock?.(); show('#rooms', false); show('#join', true); show('#joinForm', false); msg(why, true); };
}
export function initRooms() {
  room.onchange = render;
  $('#btnRoom').addEventListener('click', openRooms); $('#btnRoom2').addEventListener('click', openRooms);
  $('#roomCreate').addEventListener('click', create); $('#roomCopy').addEventListener('click', copy);
  $('#roomLeave').addEventListener('click', () => { if (net.guest) { leaveRoom(); home(); } else { closeRoom(); toast('Sala fechada.', 'info', 2500); } });
  $('#roomJoin').addEventListener('submit', e => { e.preventDefault(); const c = cleanCode($('#roomIn').value); if (c) location.href = `${location.pathname}?sala=${c}`; else $('#roomErr').textContent = 'O código tem 6 letras e números.'; });
  if (ROOM) guestGate();
  render();
}
