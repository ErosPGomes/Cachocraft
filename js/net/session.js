// Sala. O navegador do dono simula o mundo (Paçoca, itens, carrapatos, hora) e é a palavra final;
// convidados movem o próprio personagem e mandam intenções. Blocos aparecem na hora para quem mexe e o eco do dono resolve conflitos.
import { net } from './bus.js';
import * as P from './protocol.js';
import { openRoom, joinRoom } from './transport.js';
import { addRemote, removeRemote, pushState, updateRemotes, dress, say, FL } from './remotes.js';
import * as World from '../world/world.js';
import { CS } from '../world/world.js';
import { save } from '../shared/state.js';
import { isEdible } from '../shared/data.js';
import { view } from '../input.js';
import { hotbar, inventory } from '../ui/hotbar.js';
import { toast, logMsg, addCoins, refreshNames, floatText } from '../ui/hud.js';
import { Sfx } from '../shared/audio.js';
import { player, animState } from '../entities/player.js';
import * as Dog from '../entities/dog.js';
import { items, spawnItem, removeItemEntity, syncItems } from '../entities/items.js';
import { ticks, hitTick, syncTicks } from '../entities/ticks.js';
import { foodBowl, waterBowl } from '../entities/props.js';
import { achieve, refreshGoal } from '../goals.js';
import { talkToDog } from '../ui/chat.js';

const { dog } = Dog, RATE = 1 / 15;
export const room = { code: null, password: '', status: '', onchange() {}, onwake() {}, onend() {}, joined: false };
const changed = () => room.onchange();
const r2 = v => Math.round(v * 100) / 100;
const me = () => ({ name: save.playerName || (net.guest ? 'Visitante' : 'Dono da sala'), skin: save.playerSkin });
export const link = () => `${location.origin}${location.pathname}?sala=${room.code}`;

function myState() {
  const a = animState();
  return { x: r2(player.x), y: r2(player.y), z: r2(player.z), yaw: r2(player.yaw), pitch: r2(view.pitch), speed: r2(a.speed), pose: a.pose, key: hotbar.key,
    fl: (a.eat ? FL.eat : 0) | (a.swing ? FL.swing : 0) | (a.sneak ? FL.sneak : 0) | (player.downT > 0 ? FL.down : 0) | (player.sub > .3 ? FL.water : 0) | (a.moving ? FL.moving : 0) };
}

// ---------- dono ----------
const guests = new Map();   // id → { link, e, ... }
let handle = null, nextId = 1, fails = [], sleepers = new Map();
export async function hostRoom(password) {
  if (net.online) return;
  room.password = password;
  for (let i = 0; ; i++) {
    room.code = P.newCode();
    try { handle = await openRoom(room.code, onGuest); break; } catch (e) { if (e.message !== 'ocupado' || i > 3) { room.code = null; throw e; } }
  }
  net.role = 'host';
  net.all = m => { for (const g of guests.values()) if (g.ready) g.link.send(m); };
  net.to = (id, m) => guests.get(id)?.link.send(m);
  World.setEditHook(l => sendEdits(net.all, l));
  Dog.setNotify((...a) => net.all({ t: 'toast', a }));
  changed();
}
function sendEdits(send, list) { for (let i = 0; i < list.length; i += 400) send({ t: 'set', l: list.slice(i, i + 400) }); }
export function closeRoom() {
  net.all({ t: 'bye' });
  for (const id of [...guests.keys()]) dropGuest(id, true);
  handle?.close(); handle = null; net.role = null; net.all = net.to = () => {}; room.code = null; sleepers.clear();
  World.setEditHook(null); Dog.setNotify(null); changed();
}
export const kick = id => { net.to(id, { t: 'deny', why: 'O dono da sala removeu você.' }); dropGuest(id); };
function dropGuest(id, quiet) {
  const g = guests.get(id);
  if (!g) return;
  guests.delete(id); sleepers.delete(id); g.link.close();
  if (g.e) { Dog.releaseBoss(g.e); removeRemote(g.e); net.all({ t: 'left', id }); if (!quiet) toast(`${g.e.name} saiu da sala.`, 'info', 3000); }
  changed();
}
function onGuest(l) {
  const id = nextId++, g = { link: l, e: null, ready: false, t0: performance.now() }, bytes = crypto.getRandomValues(new Uint8Array(16)), nonce = [...bytes].join('.');
  const deny = why => { l.send({ t: 'deny', why }); dropGuest(id); };
  guests.set(id, g);
  l.onclose = () => dropGuest(id);
  l.send({ t: 'hello', v: P.PROTO, nonce, pw: !!room.password });
  l.onmessage = async m => {
    if (g.ready) { try { if (Object.hasOwn(FROM_GUEST, m.t)) FROM_GUEST[m.t](m, g.e, id); } catch (e) { console.warn('mensagem ignorada', m.t, e); } return; }
    if (m.t !== 'join' || g.checking) return;
    g.checking = true;
    if (m.v !== P.PROTO) return deny('Versões diferentes do jogo. Recarreguem a página os dois.');
    const now = performance.now(); fails = fails.filter(t => now - t < 60000);
    if (fails.length >= 8) return deny('Muitas senhas erradas. Espere um minuto.');   // freia quem tenta adivinhar
    if (room.password && m.proof !== await P.proof(nonce, room.code, room.password)) { fails.push(now); return deny('Senha incorreta.'); }
    if (!guests.has(id)) return;
    if (net.players.length + 1 >= P.MAX_PLAYERS) return deny('A sala está cheia.');
    const prof = P.profile(m.profile);
    l.send({ t: 'welcome', id, host: me(), players: net.players.map(e => ({ id: e.id, name: e.name, skin: e.skin })), dayT: save.dayT, meta: meta() });
    let batch = [];
    for (const [key, blocks] of World.storage.edits) {
      const [cx, cz] = key.split(',').map(Number);
      for (const [i, b] of blocks) { const y = i % World.H, k = (i - y) / World.H; batch.push([cx * CS + Math.floor(k / CS), y, cz * CS + k % CS, b]); if (batch.length === 400) { l.send({ t: 'set', l: batch }); batch = []; } }
    }
    if (batch.length) l.send({ t: 'set', l: batch });
    l.send({ t: 'ready' });
    net.all({ t: 'came', id, ...prof });
    g.e = addRemote(id, prof); g.e.seen = performance.now(); g.ready = true;
    toast(`${prof.name} entrou na sala!`, 'good', 3500); logMsg('sys', `${prof.name} entrou.`); Sfx.good(); changed();
  };
}
const meta = () => ({ dogName: save.dogName, dogSkin: save.dogSkin });
const close = (e, x, z, d) => e.tgt && Math.hypot(e.x - x, e.z - z) < d;
const FROM_GUEST = {
  p(m, e) { const s = P.playerState(m); if (s) pushState(e, s); },
  set(m, e) { const l = P.edits(m.l, e); if (l.length) { World.applyRemote(l); net.all({ t: 'set', l }); } },   // eco para todos, inclusive o autor: a ordem do dono vale
  profile(m, e, id) { const prof = P.profile(m.profile); dress(e, prof); net.all({ t: 'came', id, ...prof }); changed(); },
  take(m, e, id) {
    const it = items.find(i => i.id === m.id);
    if (!it || it.pickDelay > 0 || !close(e, it.x, it.z, 4)) return;
    removeItemEntity(it); net.to(id, { t: 'got', key: it.key, n: it.n });
  },
  drop(m, e) {
    const key = P.itemKey(m.key);
    if (!key || !P.pos(m) || !close(e, m.x, m.z, 24) || items.length > 200) return;
    const it = spawnItem(key, m.x, m.y, m.z, { n: P.num(m.n, 1, 200, 1) | 0, vx: P.num(m.vx, -25, 25), vy: P.num(m.vy, -25, 25), vz: P.num(m.vz, -25, 25), pickDelay: P.num(m.pd, 0, 3, .3), byPlayer: !!m.thrown });
    if (m.thrown) { Dog.setBoss(e); Dog.dogReactToThrow(it); }
  },
  hit(m, e) { const k = ticks.find(t => t.id === m.id); if (k && close(e, k.x, k.z, 6)) hitTick(k, e, P.num(m.dmg, 1, 9, 1)); },
  chat(m, e, id) {
    const text = P.text(m.text, 140), now = performance.now();
    if (!text || now - (e.chatT || 0) < 300) return;
    e.chatT = now; say(e, text); logMsg('peer', text, e.name); net.all({ t: 'chat', id, text });
    if (m.dog) { Dog.setBoss(e); talkToDog(text, e.name); }
  },
  sleep(m, e, id) { wantSleep(id, e.name); },
  bye(m, e, id) { dropGuest(id); },
  act(m, e, id) {
    const near = close(e, dog.x, dog.z, 6);
    if (m.a === 'pet' && near) { Dog.setBoss(e); Dog.petDog(); }
    else if (m.a === 'feed' && isEdible(m.key)) { if (!near) return net.to(id, { t: 'got', key: m.key, n: 1 }); Dog.setBoss(e); if (!Dog.offerToDog(m.key)) net.to(id, { t: 'got', key: m.key, n: 1 }); }
    else if (m.a === 'near') { if (Dog.isBoss(e)) Dog.teleportDogNear(e); }
    else if (m.a === 'bowl') { const b = m.food ? foodBowl : waterBowl; if (close(e, b.x, b.z, 6)) b.level = m.fill ? 1 : Math.max(0, b.level - .35); }
    else if (m.a === 'heal') { dog.health = Math.min(100, dog.health + 60); dog.poisonT = 0; }
    else if (m.a === 'vet' && close(e, World.VET_DOOR.x, World.VET_DOOR.z, 7)) Dog.healDog(e);
  },
};
function wantSleep(id, name) {
  sleepers.set(id, performance.now());
  for (const [k, t] of sleepers) if (performance.now() - t > 40000) sleepers.delete(k);
  const total = net.players.length + 1;
  if (sleepers.size >= total) { sleepers.clear(); net.all({ t: 'wake' }); room.onwake(); return; }
  const msg = `${name} quer dormir (${sleepers.size}/${total}). Todos precisam deitar no tapete.`;
  toast(msg, 'info', 5000); net.all({ t: 'toast', a: [msg, 'info', 5000] });
}
export const askSleep = () => { if (net.guest) net.send({ t: 'sleep' }); else wantSleep(0, me().name); };

// ---------- convidado ----------
let up = null, lastSnap = 0;
// Resolve quando o mundo do dono já chegou. `needPassword()` → Promise com a senha digitada.
export async function enterRoom(code, needPassword) {
  room.code = code;
  const l = await joinRoom(code);
  return new Promise((ok, fail) => {
    let open = false, why = 'A conexão com a sala caiu.';
    const wait = setTimeout(() => { if (!open) { why = 'A sala não respondeu.'; l.close(); } }, 90000);
    l.onclose = () => { clearTimeout(wait); if (open) end(why); else fail(new Error(why)); };
    l.onmessage = async m => {
      if (m.t === 'deny') { why = P.text(m.why, 120) || 'Entrada recusada.'; l.close(); return; }
      if (m.t === 'bye') { why = 'O dono fechou a sala.'; l.close(); return; }
      if (open || ['set', 'came', 'left'].includes(m.t)) { try { if (Object.hasOwn(FROM_HOST, m.t)) FROM_HOST[m.t](m); } catch (e) { console.warn('mensagem ignorada', m.t, e); } return; }
      if (m.t === 'hello') { const pw = m.pw ? await needPassword() : ''; l.send({ t: 'join', v: P.PROTO, proof: m.pw ? await P.proof(m.nonce, code, pw) : '', profile: me() }); }
      if (m.t === 'welcome') {
        up = l; room.id = m.id; net.role = 'guest'; net.send = x => l.send(x);
        applyMeta(m.meta); save.dayT = P.num(m.dayT, 0, 1);
        addRemote(0, P.profile(m.host)); for (const p of (m.players || []).slice(0, P.MAX_PLAYERS)) addRemote(p.id | 0, P.profile(p));
        World.setEditHook(x => sendEdits(net.send, x));
      }
      if (m.t === 'ready') { open = room.joined = true; clearTimeout(wait); lastSnap = performance.now(); changed(); ok(); }
    };
  });
}
function end(why) { room.joined = false; up = null; net.send = () => {}; World.setEditHook(null); for (const e of [...net.players]) removeRemote(e); room.onend(why); }
export const leaveRoom = () => { up?.close(); };
function applyMeta(m) {
  save.dogName = P.text(m?.dogName, 14) || 'Paçoca'; const s = P.skin(m?.dogSkin); save.dogSkin = { coat: s.coat, collar: s.collar, acc: s.acc };
  Dog.dogModel.setSkin(save.dogSkin); Dog.setDogHeld(dog.held); refreshNames(); refreshGoal();
}
const byId = id => net.players.find(e => e.id === id);
const FROM_HOST = {
  s(m) {
    lastSnap = performance.now();
    if (Number.isFinite(m.T) && Math.abs(m.T - save.dayT) > .001) save.dayT = P.num(m.T, 0, 1);
    for (const [id, s] of m.p) { const e = byId(id), st = P.playerState(s); if (e && st) pushState(e, st); }
    Dog.syncFromHost(m.d); syncTicks(m.k); foodBowl.level = P.num(m.b[0], 0, 1); waterBowl.level = P.num(m.b[1], 0, 1);
    if (m.i) syncItems(m.i);
  },
  set(m) { const l = P.edits(m.l); if (l.length) World.applyRemote(l); },
  came(m) { const e = byId(m.id), prof = P.profile(m); if (m.id === room.id) return; if (e) dress(e, prof); else { addRemote(m.id | 0, prof); if (room.joined) toast(`${prof.name} entrou na sala!`, 'good', 3000); } changed(); },
  left(m) { const e = byId(m.id); if (e) { toast(`${e.name} saiu da sala.`, 'info', 3000); removeRemote(e); changed(); } },
  got(m) {
    const key = P.itemKey(m.key), n = P.num(m.n, 1, 200, 1) | 0;
    if (key === 'coin') addCoins(n, player); else if (key && inventory.add(key, n)) Sfx.place(key); else if (key) spawnItem(key, player.x, player.y + .5, player.z, { n, pickDelay: 3 });
  },
  chat(m) { if (m.id === room.id) return; const e = byId(m.id), t = P.text(m.text, 140); if (e && t) { say(e, t); logMsg('peer', t, e.name); } },
  say(m) { Dog.dogSay(P.text(m.text, 300), !!m.log); },
  toast(m) { toast(P.text(m.a?.[0], 300), ['good', 'bad', 'warn'].includes(m.a?.[1]) ? m.a[1] : 'info', P.num(m.a?.[2], 1000, 9000, 4000)); },
  meta(m) { applyMeta(m.meta); },
  hurt(m) { const d = P.num(m.dmg, 0, 20); player.hp -= d; player.hurtT = .4; floatText(player, `−${d} coceira!`, '#ff9d92'); Sfx.bad(); },
  reward(m) { if (m.goal === 'graveto' || m.goal === 'carinho') achieve(m.goal); if (m.n) addCoins(P.num(m.n, 0, 5) | 0, player); },
  wake() { room.onwake(); },
};

// ---------- a cada quadro ----------
let acc = 0, beat = 0, slow = 0, sentMeta = '', sentMe = '';
export function updateNet(dt) {
  if (!net.online) return;
  updateRemotes(dt);
  if ((acc += dt) < RATE) return;
  acc = 0; beat++;
  if (net.guest) { if (room.joined) up.send({ t: 'p', ...myState() }); }
  else if (guests.size) {
    const s = { t: 's', T: Math.round(save.dayT * 1e5) / 1e5, p: [[0, myState()], ...net.players.filter(e => e.tgt).map(e => [e.id, e.tgt])], d: Dog.snapshot(), b: [r2(foodBowl.level), r2(waterBowl.level)],
      k: ticks.map(k => [k.id, r2(k.x), r2(k.y), r2(k.z), r2(k.yaw), k.hurtT > 0 ? 1 : 0]) };
    if (beat % 3 === 0) s.i = items.map(i => [i.id, i.key, r2(i.x), r2(i.y), r2(i.z), (i.rest ? 1 : 0) | (i.floating ? 2 : 0) | (i.pickDelay > 0 ? 4 : 0), i.n]);
    for (const g of guests.values()) if (g.ready && !g.link.busy) g.link.send(s);   // estado completo: pular um quadro não acumula erro
  }
  if ((slow += RATE) < 1) return;
  slow = 0;
  const now = performance.now();
  if (net.host) {
    for (const [id, g] of guests) if (g.ready ? now - g.e.seen > 20000 : now - g.t0 > 120000) dropGuest(id);
    const j = JSON.stringify(meta()); if (j !== sentMeta) { sentMeta = j; net.all({ t: 'meta', meta: meta() }); }
  } else if (room.joined && now - lastSnap > 20000) up.close();
  const j = JSON.stringify(me());
  if (j !== sentMe) { if (sentMe) { if (net.guest) net.send({ t: 'profile', profile: me() }); else net.all({ t: 'came', id: 0, ...P.profile(me()) }); } sentMe = j; }
}
// fechar a aba avisa na hora; sem isso a queda só seria notada pelo tempo limite
addEventListener('pagehide', () => { if (net.guest) net.send({ t: 'bye' }); else if (net.host) net.all({ t: 'bye' }); });
export const roster = () => net.players.map(e => ({ id: e.id, name: e.name }));
