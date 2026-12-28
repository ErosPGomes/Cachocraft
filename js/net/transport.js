// Conexão entre navegadores (WebRTC) usando PeerJS só para um encontrar o outro.
// Para trocar por um servidor próprio, basta reimplementar openRoom/joinRoom com a mesma interface de `link`.
const PREFIX = 'cachocraft-v1-';
let lib = null;
const load = () => lib ||= new Promise((ok, fail) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
  s.onload = () => ok(window.Peer); s.onerror = () => { lib = null; fail(new Error('offline')); };
  document.head.append(s);
});
const options = () => ({ debug: 0, ...(window.__cachocraftPeer || {}) });   // sobrescrito pelos testes para usar um servidor local
const MESSAGES = {
  'peer-unavailable': 'Sala não encontrada. Confira o código e se o dono está com o jogo aberto.',
  'browser-incompatible': 'Este navegador não suporta jogar em rede.', 'unavailable-id': 'ocupado',
};
const explain = e => MESSAGES[e?.type] || 'Não deu para conectar. Verifique a internet; algumas redes bloqueiam conexão direta.';

function wrap(conn, peer) {
  const link = { onmessage: null, onclose: null, closed: false,
    send(m) { if (conn.open) try { conn.send(JSON.stringify(m)); } catch { /* o fechamento chega por 'close' */ } },
    get busy() { return (conn.dataChannel?.bufferedAmount || 0) > 256 * 1024; },   // convidado lento: quem envia pula quadros
    close() { setTimeout(() => { conn.close(); peer?.destroy(); }, 150); done(); },   // folga para a última mensagem sair
  };
  const done = () => { if (link.closed) return; link.closed = true; link.onclose?.(); };
  conn.on('data', d => {
    if (link.closed || typeof d !== 'string' || d.length > 262144) return;
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m && typeof m === 'object' && typeof m.t === 'string') link.onmessage?.(m);
  });
  conn.on('close', done); conn.on('error', done);
  conn.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') done(); });
  return link;
}
export async function openRoom(code, onlink) {
  const Peer = await load();
  return new Promise((ok, fail) => {
    const peer = new Peer(PREFIX + code, options());
    let open = false, closed = false;
    peer.on('open', () => { if (open) return; open = true; ok({ close() { closed = true; peer.destroy(); } }); });
    peer.on('connection', c => { const l = wrap(c); c.on('open', () => onlink(l)); });
    peer.on('error', e => { if (!open) { peer.destroy(); fail(new Error(explain(e))); } });
    // cair do servidor de encontro não derruba quem já está jogando; só reconecta para novos entrarem
    peer.on('disconnected', () => { if (!closed && open) setTimeout(() => { if (!closed && !peer.destroyed) peer.reconnect(); }, 3000); });
  });
}
export async function joinRoom(code) {
  const Peer = await load();
  return new Promise((ok, fail) => {
    const peer = new Peer(options());
    const bad = e => { clearTimeout(timer); peer.destroy(); fail(new Error(explain(e))); }, timer = setTimeout(bad, 20000);
    peer.on('error', bad);
    peer.on('open', () => { const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' }), l = wrap(c, peer); c.on('open', () => { clearTimeout(timer); ok(l); }); });
  });
}
