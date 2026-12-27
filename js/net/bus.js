// Ponto de contato entre o jogo e a rede. Não importa nada do jogo, então qualquer módulo pode usar sem criar ciclo.
export const net = {
  role: null,              // null (sozinho) · 'host' (dono da sala) · 'guest' (convidado)
  players: [],             // outros jogadores, com x/y/z como as demais entidades
  send() {},               // convidado → dono
  all() {},                // dono → todos os convidados
  to() {},                 // dono → um convidado (id)
  get guest() { return net.role === 'guest'; }, get host() { return net.role === 'host'; }, get online() { return net.role !== null; },
};
